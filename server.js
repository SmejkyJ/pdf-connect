const express    = require('express');
const multer     = require('multer');
const { PDFDocument, degrees } = require('pdf-lib');
const { execSync, exec } = require('child_process');
const fs         = require('fs');
const path       = require('path');
const os         = require('os');

const app  = express();
const PORT = 3000;
const URL  = `http://localhost:${PORT}`;

// Multer – store uploads in memory
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });

// Check if qpdf is installed
let hasQpdf = false;
try {
    execSync('qpdf --version', { stdio: 'ignore' });
    hasQpdf = true;
} catch (e) {
    hasQpdf = false;
}

app.use(express.json({ limit: '1024mb' }));
app.use(express.raw({ limit: '1024mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/info', (req, res) => {
    res.json({ hasQpdf, platform: os.platform() });
});

app.post('/api/quit', (req, res) => {
    res.json({ success: true });
    console.log('🛑 Quit requested via UI');
    setTimeout(() => process.exit(0), 500);
});

// ─── Upload one or more PDFs ────────────────────────────────────
app.post('/api/upload', upload.array('pdfs'), async (req, res) => {
    try {
        const results = [];
        for (const file of req.files) {
            const doc       = await PDFDocument.load(file.buffer);
            const pageCount = doc.getPageCount();
            const pages     = [];
            for (let i = 0; i < pageCount; i++) pages.push({ pageIndex: i });
            results.push({
                filename:  file.originalname,
                pageCount,
                pdfBase64: file.buffer.toString('base64'),
                pages,
            });
        }
        res.json({ success: true, files: results });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ─── Merge & export ─────────────────────────────────────────────
app.post('/api/export', async (req, res) => {
    // New optimized structure: { files: [base64_1, base64_2], pages: [{fileIdx, pageIndex, rotation}], password }
    const { files, pages, password } = req.body;
    if (!pages?.length) return res.status(400).json({ error: 'No pages provided' });

    const tmpUnlocked = path.join(os.tmpdir(), `pdf-connect-unlocked-${Date.now()}.pdf`);
    const tmpFinal    = path.join(os.tmpdir(), `pdf-connect-final-${Date.now()}.pdf`);

    try {
        console.log(`📦 Merging ${pages.length} pages...`);
        const mergedPdf = await PDFDocument.create();

        // Cache loaded PDF documents to avoid re-loading same bytes
        const docCache = [];
        if (!Array.isArray(files)) throw new Error('No file data received.');

        for (let i = 0; i < files.length; i++) {
            const fBase64 = files[i];
            if (!fBase64) {
                console.error(`❌ File at index ${i} is undefined!`);
                continue;
            }
            try {
                const bytes = Buffer.from(fBase64, 'base64');
                const doc   = await PDFDocument.load(bytes);
                docCache.push(doc);
            } catch (loadErr) {
                console.error(`❌ Failed to load PDF at index ${i}:`, loadErr.message);
                docCache.push(null); // Keep index alignment
            }
        }

        for (const p of pages) {
            const srcDoc = docCache[p.fileIdx];
            if (!srcDoc) continue;
            const [copiedPage] = await mergedPdf.copyPages(srcDoc, [p.pageIndex]);
            copiedPage.setRotation(degrees(p.rotation || 0));
            mergedPdf.addPage(copiedPage);
        }

        const resultBytes = await mergedPdf.save();
        fs.writeFileSync(tmpUnlocked, resultBytes);

        if (password?.trim()) {
            console.log(`🔒 Encrypting output file...`);
            // Escape double quotes in password for shell safety
            const escapedPw = password.replace(/"/g, '\\"');
            const cmd = `qpdf --encrypt "${escapedPw}" "${escapedPw}" 256 -- "${tmpUnlocked}" "${tmpFinal}"`;
            
            try {
                execSync(cmd);
                fs.unlinkSync(tmpUnlocked);
                const finalBytes = fs.readFileSync(tmpFinal);
                fs.unlinkSync(tmpFinal);
                res.setHeader('Content-Type', 'application/pdf');
                res.setHeader('Content-Disposition', 'attachment; filename="result.pdf"');
                console.log(`✅ Export finished (with password)`);
                return res.send(finalBytes);
            } catch (qerr) {
                console.error('❌ QPDF Error:', qerr.message);
                throw new Error('Error encrypting PDF. Check if QPDF is installed.');
            }
        } else {
            const finalBytes = fs.readFileSync(tmpUnlocked);
            fs.unlinkSync(tmpUnlocked);
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', 'attachment; filename="result.pdf"');
            console.log(`✅ Export finished (no password)`);
            return res.send(finalBytes);
        }
    } catch (err) {
        console.error('❌ Export error:', err.message);
        [tmpUnlocked, tmpFinal].forEach(f => { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {} });
        res.status(500).json({ error: err.message });
    }
});

// ─── Start server & open browser ───────────────────────────────
// ─── Shutdown logic ───────────────────────────────────────────
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

app.listen(PORT, () => {
    console.log(`\n🚀 PDF Connect is running on ${URL}`);
    console.log(`────────────────────────────────────────────────────────`);
    console.log(`  Close the browser tab and press [ENTER] here to quit.`);
    console.log(`────────────────────────────────────────────────────────\n`);
    openBrowser(URL);
});

rl.on('line', () => {
    console.log('👋 Shutting down PDF Connect...');
    process.exit(0);
});

function openBrowser(url) {
    const platform = os.platform();
    let cmd;
    if (platform === 'win32')       cmd = `start "" "${url}"`;
    else if (platform === 'darwin') cmd = `open "${url}"`;
    else                            cmd = `xdg-open "${url}"`;

    exec(cmd, err => {
        if (err) console.warn('⚠️  Could not open browser automatically.', err.message);
    });
}
