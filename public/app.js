/* ========================================================
   PDF Connect – Frontend Logic  (v2)
   + File colour tagging
   + File summary bar
   + Insertion-line drag & drop
   + Full-page preview lightbox
======================================================== */

'use strict';

// ── COLOUR PALETTE (per source file) ──────────────────────────
const FILE_COLORS = [
    { solid: '#7c3aed', light: 'rgba(124,58,237,.18)', border: 'rgba(124,58,237,.55)', name: 'Purple' },
    { solid: '#0ea5e9', light: 'rgba(14,165,233,.18)', border: 'rgba(14,165,233,.55)', name: 'Blue' },
    { solid: '#10b981', light: 'rgba(16,185,129,.18)', border: 'rgba(16,185,129,.55)', name: 'Green' },
    { solid: '#f59e0b', light: 'rgba(245,158,11,.18)', border: 'rgba(245,158,11,.55)', name: 'Orange' },
    { solid: '#ef4444', light: 'rgba(239,68,68,.18)', border: 'rgba(239,68,68,.55)', name: 'Red' },
    { solid: '#ec4899', light: 'rgba(236,72,153,.18)', border: 'rgba(236,72,153,.55)', name: 'Pink' },
    { solid: '#14b8a6', light: 'rgba(20,184,166,.18)', border: 'rgba(20,184,166,.55)', name: 'Teal' },
    { solid: '#a855f7', light: 'rgba(168,85,247,.18)', border: 'rgba(168,85,247,.55)', name: 'Magenta' },
];

// ── STATE ──────────────────────────────────────────────────────
const state = {
    pages: [],          // { id, fileKey, filename, pdfBase64, pageIndex, rotation, pdfDoc, colorIdx }
    files: {},          // fileKey → { filename, colorIdx, pageCount }
    dragSrc: null,
    dragOverIdx: null,
    dragSide: 'before', // 'before' | 'after'
    nextId: 0,
    nextColorIdx: 0,
    preview: null,      // { pageIndex } into state.pages currently previewed
};

// ── DOM REFS ───────────────────────────────────────────────────
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const canvasArea = document.getElementById('canvasArea');
const pageGrid = document.getElementById('pageGrid');
const exportBtn = document.getElementById('exportBtn');
const pageCountBadge = document.getElementById('pageCount');
const loadingOverlay = document.getElementById('loadingOverlay');
const loadingMsg = document.getElementById('loadingMsg');
const addMoreBtn = document.getElementById('addMoreBtn');
const clearAllBtn = document.getElementById('clearAllBtn');
const rotateAllLeft = document.getElementById('rotateAllLeft');
const rotateAllRight = document.getElementById('rotateAllRight');
const fileBar = document.getElementById('fileBar');
const insertLine = document.getElementById('insertLine');

const exportModal = document.getElementById('exportModal');
const modalClose = document.getElementById('modalClose');
const cancelExport = document.getElementById('cancelExportBtn');
const confirmExport = document.getElementById('confirmExportBtn');
const passwordInput = document.getElementById('passwordInput');
const qpdfWarning = document.getElementById('qpdfWarning');
const filenameInput = document.getElementById('filenameInput');
const togglePw = document.getElementById('togglePw');
const exportProgress = document.getElementById('exportProgress');
const progressFill = document.getElementById('progressFill');
const progressLabel = document.getElementById('progressLabel');

const previewModal = document.getElementById('previewModal');
const previewCanvas = document.getElementById('previewCanvas');
const previewClose = document.getElementById('previewClose');
const previewPrev = document.getElementById('previewPrev');
const previewNext = document.getElementById('previewNext');
const previewLabel = document.getElementById('previewLabel');
const previewRotate = document.getElementById('previewRotate');

const toast = document.getElementById('toast');

// ── FILE DROP ZONE ─────────────────────────────────────────────
['dragenter', 'dragover'].forEach(ev =>
    dropZone.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.add('drag-over'); }));
['dragleave', 'drop'].forEach(ev =>
    dropZone.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.remove('drag-over'); }));
dropZone.addEventListener('drop', e => handleFiles([...e.dataTransfer.files]));
dropZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => { handleFiles([...fileInput.files]); fileInput.value = ''; });

addMoreBtn.addEventListener('click', () => fileInput.click());
clearAllBtn.addEventListener('click', () => {
    state.pages = [];
    state.files = {};
    state.nextColorIdx = 0;
    renderAll();
    showCanvasArea(false);
});

rotateAllLeft.addEventListener('click', () => {
    state.pages.forEach(p => p.rotation = (p.rotation + 270) % 360);
    renderGrid();
});
rotateAllRight.addEventListener('click', () => {
    state.pages.forEach(p => p.rotation = (p.rotation + 90) % 360);
    renderGrid();
});

// ── SERVER INFO (QPDF Check) ──────────────────────────────────
let serverInfo = { hasQpdf: true };
async function fetchInfo() {
    try {
        const r = await fetch('/api/info');
        serverInfo = await r.json();
    } catch (e) { }
}
fetchInfo();

const quitBtn = document.getElementById('quitBtn');
if (quitBtn) {
    quitBtn.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to shut down the PDF Connect server?')) return;
        try {
            await fetch('/api/quit', { method: 'POST' });
            document.body.innerHTML = `
                <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; font-family:Inter,sans-serif; text-align:center; background:#0f172a; color:#f8fafc;">
                    <h1 style="font-size:3rem; margin-bottom:1rem;">👋 Server Stopped</h1>
                    <p style="font-size:1.2rem; color:#94a3b8;">PDF Connect has been shut down. You can now close this window.</p>
                </div>`;
        } catch (e) {
            showToast('Failed to shut down server.', 'error');
        }
    });
}

// ── FILE HANDLING ──────────────────────────────────────────────
async function handleFiles(files) {
    const pdfs = files.filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!pdfs.length) { showToast('Please select PDF files.', 'error'); return; }

    showLoading('Uploading and processing PDF…');

    const formData = new FormData();
    pdfs.forEach(f => formData.append('pdfs', f));

    try {
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Server error');

        for (const file of data.files) {
            // Assign a stable key per unique filename
            const fileKey = file.filename + '_' + Date.now() + '_' + Math.random();
            const colorIdx = state.nextColorIdx % FILE_COLORS.length;
            state.nextColorIdx++;

            state.files[fileKey] = {
                filename: file.filename,
                colorIdx,
                pageCount: file.pageCount,
            };

            // Build pdfjs doc
            const raw = atob(file.pdfBase64);
            const arr = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
            const pdfDoc = await pdfjsLib.getDocument({ data: arr }).promise;

            for (const pg of file.pages) {
                state.pages.push({
                    id: state.nextId++,
                    fileKey,
                    filename: file.filename,
                    pdfBase64: file.pdfBase64,
                    pageIndex: pg.pageIndex,
                    rotation: 0,
                    pdfDoc,
                    colorIdx,
                });
            }
        }

        hideLoading();
        showCanvasArea(true);
        renderAll();
        showToast(`✅ Loaded ${data.files.reduce((a, f) => a + f.pageCount, 0)} pages`, 'success');
    } catch (err) {
        hideLoading();
        showToast('Error: ' + err.message, 'error');
    }
}

// ── RENDER ALL ────────────────────────────────────────────────
function renderAll() {
    renderFileBar();
    renderGrid();
}

// ── FILE BAR ──────────────────────────────────────────────────
function renderFileBar() {
    fileBar.innerHTML = '';
    const keys = [...new Set(state.pages.map(p => p.fileKey))];

    if (keys.length === 0) { fileBar.classList.add('hidden'); return; }
    fileBar.classList.remove('hidden');

    keys.forEach(key => {
        const info = state.files[key];
        if (!info) return;
        const color = FILE_COLORS[info.colorIdx];
        const count = state.pages.filter(p => p.fileKey === key).length;

        const pill = document.createElement('div');
        pill.className = 'file-pill';
        pill.style.setProperty('--fc', color.solid);
        pill.style.setProperty('--fl', color.light);
        pill.style.setProperty('--fb', color.border);

        pill.innerHTML = `
            <span class="file-pill-dot"></span>
            <span class="file-pill-name" title="${info.filename}">${info.filename}</span>
            <span class="file-pill-count">${count} ${count === 1 ? 'pg.' : 'pgs.'}</span>
            <button class="file-pill-del" data-key="${key}" title="Remove all pages from this file">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>`;
        fileBar.appendChild(pill);
    });

    // Delete-file buttons
    fileBar.querySelectorAll('.file-pill-del').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            const key = btn.dataset.key;
            state.pages = state.pages.filter(p => p.fileKey !== key);
            delete state.files[key];
            renderAll();
            if (state.pages.length === 0) showCanvasArea(false);
        });
    });
}

// ── GRID RENDERER ─────────────────────────────────────────────
function renderGrid() {
    pageGrid.innerHTML = '';

    state.pages.forEach((pg, idx) => {
        const color = FILE_COLORS[pg.colorIdx];
        const card = document.createElement('div');
        card.className = 'page-card';
        card.dataset.idx = idx;
        card.draggable = true;
        card.style.setProperty('--fc', color.solid);
        card.style.setProperty('--fl', color.light);
        card.style.setProperty('--fb', color.border);

        // ── Colour stripe at top ──
        const stripe = document.createElement('div');
        stripe.className = 'card-stripe';
        card.appendChild(stripe);

        // ── Canvas wrapper (click = preview) ──
        const wrap = document.createElement('div');
        wrap.className = 'card-canvas-wrap';

        const canvas = document.createElement('canvas');
        canvas.id = `canvas-${pg.id}`;
        wrap.appendChild(canvas);

        // Overlay with two actions: preview & rotate
        const overlay = document.createElement('div');
        overlay.className = 'card-overlay';
        overlay.innerHTML = `
            <button class="overlay-btn" data-action="preview" title="Preview">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                </svg>
                <span>Preview</span>
            </button>
            <div class="overlay-divider"></div>
            <button class="overlay-btn" data-action="rotate" title="Rotate">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="23 4 23 10 17 10"/>
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                </svg>
                <span>Rotate</span>
            </button>`;
        overlay.querySelector('[data-action="preview"]').addEventListener('click', e => { e.stopPropagation(); openPreview(idx); });
        overlay.querySelector('[data-action="rotate"]').addEventListener('click', e => { e.stopPropagation(); rotatePage(idx); });
        wrap.appendChild(overlay);

        card.appendChild(wrap);

        // ── Footer ──
        const footer = document.createElement('div');
        footer.className = 'card-footer';

        const label = document.createElement('div');
        label.className = 'card-label';
        label.textContent = pg.filename;

        const meta = document.createElement('div');
        meta.className = 'card-meta';

        const pageNum = document.createElement('span');
        pageNum.className = 'card-page';
        pageNum.textContent = `pg. ${pg.pageIndex + 1}`;

        const rotBadge = document.createElement('span');
        rotBadge.className = `card-rotation${pg.rotation === 0 ? ' rot-hidden' : ''}`;
        rotBadge.textContent = `${pg.rotation}°`;

        meta.appendChild(pageNum);
        meta.appendChild(rotBadge);
        footer.appendChild(label);
        footer.appendChild(meta);
        card.appendChild(footer);

        // ── Delete button ──
        const del = document.createElement('button');
        del.className = 'card-del';
        del.title = 'Remove page';
        del.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
        del.addEventListener('click', e => { e.stopPropagation(); deletePage(idx); });
        card.appendChild(del);

        // ── Index badge (order number) ──
        const orderBadge = document.createElement('div');
        orderBadge.className = 'card-order';
        orderBadge.textContent = idx + 1;
        card.appendChild(orderBadge);

        // ── Drag & drop ──
        setupDragDrop(card, idx);

        pageGrid.appendChild(card);
        renderThumbnail(canvas, pg);
    });

    // Update header badge & export button
    const n = state.pages.length;
    pageCountBadge.textContent = `${n} ${n === 1 ? 'page' : 'pages'}`;
    pageCountBadge.classList.toggle('hidden', n === 0);
    exportBtn.disabled = n === 0;
}

// ── DRAG & DROP (insertion-line style) ────────────────────────
function setupDragDrop(card, idx) {
    card.addEventListener('dragstart', e => {
        state.dragSrc = idx;
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        // Tiny delay so the dragging ghost captures the original look
        setTimeout(() => card.classList.add('drag-ghost'), 0);
    });

    card.addEventListener('dragend', () => {
        state.dragSrc = null;
        state.dragOverIdx = null;
        card.classList.remove('dragging', 'drag-ghost');
        hideInsertLine();
    });

    card.addEventListener('dragover', e => {
        e.preventDefault();
        if (state.dragSrc === null || state.dragSrc === idx) return;
        e.dataTransfer.dropEffect = 'move';

        // Determine left or right half
        const rect = card.getBoundingClientRect();
        const mid = rect.left + rect.width / 2;
        const side = e.clientX < mid ? 'before' : 'after';

        state.dragOverIdx = idx;
        state.dragSide = side;

        showInsertLine(card, side);
    });

    card.addEventListener('dragleave', e => {
        // Only hide if leaving to outside this card
        if (!card.contains(e.relatedTarget)) {
            if (state.dragOverIdx === idx) hideInsertLine();
        }
    });

    card.addEventListener('drop', e => {
        e.preventDefault();
        if (state.dragSrc === null) return;
        const src = state.dragSrc;
        let dest = idx;
        const side = state.dragSide;

        hideInsertLine();

        if (src === dest) return;

        const moved = state.pages.splice(src, 1)[0];
        // Recalculate dest after removal
        if (src < dest) dest--;
        const insertAt = side === 'after' ? dest + 1 : dest;
        state.pages.splice(insertAt, 0, moved);
        state.dragSrc = null;
        state.dragOverIdx = null;
        renderAll();
    });
}

function showInsertLine(card, side) {
    const rect = card.getBoundingClientRect();
    const gridRect = pageGrid.getBoundingClientRect();

    insertLine.style.height = rect.height + 'px';
    insertLine.style.top = (rect.top - gridRect.top) + 'px';

    if (side === 'before') {
        insertLine.style.left = (rect.left - gridRect.left - 2) + 'px';
    } else {
        insertLine.style.left = (rect.right - gridRect.left - 2) + 'px';
    }
    insertLine.classList.remove('hidden');
}
function hideInsertLine() {
    insertLine.classList.add('hidden');
}

// ── THUMBNAIL RENDERING ────────────────────────────────────────
async function renderThumbnail(canvas, pg, targetWidth = 180) {
    try {
        const page = await pg.pdfDoc.getPage(pg.pageIndex + 1);
        const naturalRot = page.rotate || 0;
        const totalRot = (naturalRot + pg.rotation) % 360;
        const origVP = page.getViewport({ scale: 1, rotation: naturalRot });
        const scale = targetWidth / origVP.width;
        const viewport = page.getViewport({ scale, rotation: totalRot });

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
    } catch (err) {
        console.warn('Thumbnail error', err);
    }
}

// ── ROTATE ────────────────────────────────────────────────────
function rotatePage(idx) {
    state.pages[idx].rotation = (state.pages[idx].rotation + 90) % 360;
    const pg = state.pages[idx];
    const canvas = document.getElementById(`canvas-${pg.id}`);
    if (canvas) renderThumbnail(canvas, pg);

    const cards = pageGrid.querySelectorAll('.page-card');
    const rotBadge = cards[idx]?.querySelector('.card-rotation');
    if (rotBadge) {
        rotBadge.textContent = `${pg.rotation}°`;
        rotBadge.classList.toggle('rot-hidden', pg.rotation === 0);
    }

    // If preview is open on same page, re-render it
    if (state.preview === idx) renderPreview();
}

// ── DELETE ────────────────────────────────────────────────────
function deletePage(idx) {
    state.pages.splice(idx, 1);
    renderAll();
    if (state.pages.length === 0) showCanvasArea(false);
}

// ── PREVIEW LIGHTBOX ──────────────────────────────────────────
function openPreview(idx) {
    state.preview = idx;
    previewModal.classList.remove('hidden');
    renderPreview();
    document.addEventListener('keydown', onPreviewKey);
}

function closePreview() {
    previewModal.classList.add('hidden');
    state.preview = null;
    document.removeEventListener('keydown', onPreviewKey);
}

function onPreviewKey(e) {
    if (e.key === 'Escape') closePreview();
    if (e.key === 'ArrowRight') navigatePreview(1);
    if (e.key === 'ArrowLeft') navigatePreview(-1);
    if (e.key === 'r') { rotatePage(state.preview); }
}

function navigatePreview(dir) {
    if (state.preview === null) return;
    const next = state.preview + dir;
    if (next >= 0 && next < state.pages.length) {
        state.preview = next;
        renderPreview();
    }
}

async function renderPreview() {
    const idx = state.preview;
    const pg = state.pages[idx];
    if (!pg) return;

    const color = FILE_COLORS[pg.colorIdx];
    previewLabel.innerHTML = `
        <span class="preview-dot" style="background:${color.solid}"></span>
        <strong>${pg.filename}</strong>
        <span style="color:var(--text-3)">·</span>
        page ${pg.pageIndex + 1}
        ${pg.rotation ? `<span class="preview-rot">${pg.rotation}°</span>` : ''}
    `;

    previewPrev.disabled = idx === 0;
    previewNext.disabled = idx === state.pages.length - 1;

    // Render high-res
    try {
        const page = await pg.pdfDoc.getPage(pg.pageIndex + 1);
        const naturalRot = page.rotate || 0;
        const totalRot = (naturalRot + pg.rotation) % 360;
        const origVP = page.getViewport({ scale: 1, rotation: naturalRot });

        // Fit to modal content area (~90vh)
        const maxH = window.innerHeight * 0.75;
        const maxW = Math.min(window.innerWidth * 0.85, 900);
        const scaleH = maxH / origVP.height;
        const scaleW = maxW / origVP.width;
        const scale = Math.min(scaleH, scaleW, 3);

        const viewport = page.getViewport({ scale, rotation: totalRot });
        previewCanvas.width = viewport.width;
        previewCanvas.height = viewport.height;

        const ctx = previewCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
    } catch (err) {
        console.warn('Preview render error', err);
    }
}

previewClose.addEventListener('click', closePreview);
previewModal.addEventListener('click', e => { if (e.target === previewModal) closePreview(); });
previewPrev.addEventListener('click', () => navigatePreview(-1));
previewNext.addEventListener('click', () => navigatePreview(1));
previewRotate.addEventListener('click', () => { rotatePage(state.preview); });

// ── SHOW / HIDE PANELS ─────────────────────────────────────────
function showCanvasArea(show) {
    dropZone.classList.toggle('hidden', show);
    canvasArea.classList.toggle('hidden', !show);
}

// ── LOADING ────────────────────────────────────────────────────
function showLoading(msg) { loadingMsg.textContent = msg || 'Loading…'; loadingOverlay.classList.remove('hidden'); }
function hideLoading() { loadingOverlay.classList.add('hidden'); }

// ── TOAST ──────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, type = '') {
    clearTimeout(toastTimer);
    toast.textContent = msg;
    toast.className = `toast toast-${type}`;
    toast.classList.remove('hidden');
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 3400);
}

// ── EXPORT MODAL ───────────────────────────────────────────────
exportBtn.addEventListener('click', () => {
    passwordInput.value = '';
    filenameInput.value = 'result.pdf';
    exportProgress.classList.add('hidden');
    progressFill.style.width = '0%';
    qpdfWarning.classList.toggle('hidden', serverInfo.hasQpdf);
    exportModal.classList.remove('hidden');
    passwordInput.focus();
});

[modalClose, cancelExport].forEach(btn =>
    btn.addEventListener('click', () => exportModal.classList.add('hidden')));
exportModal.addEventListener('click', e => { if (e.target === exportModal) exportModal.classList.add('hidden'); });

togglePw.addEventListener('click', () => {
    passwordInput.type = passwordInput.type === 'password' ? 'text' : 'password';
});

confirmExport.addEventListener('click', doExport);

async function doExport() {
    const password = passwordInput.value.trim();
    const filename = filenameInput.value.trim() || 'result.pdf';

    // Optimization: collect unique files first
    const uniqueFiles = [];
    const fileToIdx = new Map();

    const pages = state.pages
        .filter(pg => pg && pg.pdfBase64) // Safety check: Skip invalid pages
        .map(pg => {
            if (!fileToIdx.has(pg.pdfBase64)) {
                fileToIdx.set(pg.pdfBase64, uniqueFiles.length);
                uniqueFiles.push(pg.pdfBase64);
            }
            return {
                fileIdx: fileToIdx.get(pg.pdfBase64),
                pageIndex: pg.pageIndex,
                rotation: pg.rotation,
            };
        });

    const payload = { files: uniqueFiles, pages, password };

    exportProgress.classList.remove('hidden');
    confirmExport.disabled = true;
    cancelExport.disabled = true;

    const steps = ['Sending data to server…', 'Merging pages…', 'Generating PDF…', 'Finishing…'];
    let stepIdx = 0;
    progressLabel.textContent = steps[0];
    progressFill.style.width = '15%';

    const iv = setInterval(() => {
        stepIdx = Math.min(stepIdx + 1, steps.length - 1);
        progressLabel.textContent = steps[stepIdx];
        progressFill.style.width = [15, 40, 70, 85][stepIdx] + '%';
    }, 900);

    try {
        const res = await fetch('/api/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        clearInterval(iv);
        if (!res.ok) {
            let errorText = res.statusText;
            try {
                const errData = await res.json();
                errorText = errData.error || errorText;
            } catch (jsonErr) { }
            throw new Error(errorText || `Error ${res.status}`);
        }
        progressFill.style.width = '100%';
        progressLabel.textContent = 'Done! Downloading file…';
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        setTimeout(() => {
            exportModal.classList.add('hidden');
            confirmExport.disabled = false;
            cancelExport.disabled = false;
            showToast('✅ PDF successfully exported!', 'success');
        }, 800);
    } catch (err) {
        clearInterval(iv);
        progressFill.style.width = '0%';
        progressLabel.textContent = 'Error: ' + err.message;
        confirmExport.disabled = false;
        cancelExport.disabled = false;
        showToast('Export error: ' + err.message, 'error');
    }
}
