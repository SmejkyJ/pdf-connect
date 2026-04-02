#!/usr/bin/env node
/**
 * build.js – PDF Connect cross-platform builder
 *
 * Builds a standalone executable for every target defined in TARGETS[].
 * Static files (HTML/CSS/JS) are embedded directly into the binary —
 * no separate 'public/' folder needed on the target machine.
 *
 * Usage:
 *   node build.js               ← build all targets
 *   node build.js --linux       ← Linux only
 *   node build.js --windows     ← Windows only
 */

const fs   = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// ── Config ─────────────────────────────────────────────────────
const ROOT   = __dirname;
const DIST   = path.join(ROOT, 'dist');
const bunBin = process.env.BUN_BIN
    || path.join(process.env.HOME || process.env.USERPROFILE || '~', '.bun', 'bin', 'bun');

const TARGETS = [
    { id: 'linux',   flag: '--linux',   bunTarget: 'bun-linux-x64',   out: 'pdf-connect',     emoji: '🐧' },
    { id: 'windows', flag: '--windows', bunTarget: 'bun-windows-x64', out: 'pdf-connect.exe',  emoji: '🪟' },
];

// ── CLI filter ─────────────────────────────────────────────────
const args = process.argv.slice(2);
const targets = args.length === 0
    ? TARGETS
    : TARGETS.filter(t => args.includes(t.flag));

if (targets.length === 0) {
    console.error('❌ Unknown flag. Use: --linux  --windows  (or nothing = both)');
    process.exit(1);
}

// ── Read static files (embed only once) ───────────────────────
console.log('\n📦 Loading static files…');
const html  = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const css   = fs.readFileSync(path.join(ROOT, 'public', 'style.css'),  'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'),     'utf8');

// ── Patch server.js: replace express.static with embedded data ─
const STATIC_PLACEHOLDER = `app.use(express.static(path.join(__dirname, 'public')));`;
let server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

if (!server.includes(STATIC_PLACEHOLDER)) {
    console.error('❌ Could not find express.static line in server.js');
    process.exit(1);
}

const embeddedMiddleware = `
// ── EMBEDDED STATIC FILES (bun compile) ──────────────────────
const _EMBEDDED_STATIC = {
  '/':           { ct: 'text/html; charset=utf-8',              data: ${JSON.stringify(html)}  },
  '/index.html': { ct: 'text/html; charset=utf-8',              data: ${JSON.stringify(html)}  },
  '/style.css':  { ct: 'text/css; charset=utf-8',               data: ${JSON.stringify(css)}   },
  '/app.js':     { ct: 'application/javascript; charset=utf-8', data: ${JSON.stringify(appJs)} },
};
app.use((req, res, next) => {
  const hit = _EMBEDDED_STATIC[req.path === '/' ? '/' : req.path];
  if (hit) { res.setHeader('Content-Type', hit.ct); return res.send(hit.data); }
  next();
});
`;

const bundled = server.replace(STATIC_PLACEHOLDER, embeddedMiddleware);

// ── Ensure dist/ exists ────────────────────────────────────────
fs.mkdirSync(DIST, { recursive: true });

// ── Write shared temp entry ────────────────────────────────────
const tmpEntry = path.join(DIST, '_bundle_entry.js');
fs.writeFileSync(tmpEntry, bundled, 'utf8');

// ── Build each target ─────────────────────────────────────────
const results = [];
let anyFailed = false;

for (const target of targets) {
    const outFile = path.join(DIST, target.out);
    console.log(`\n${target.emoji}  Compiling for ${target.id} (${target.bunTarget})…`);

    try {
        execSync(
            `"${bunBin}" build --compile --target=${target.bunTarget} "${tmpEntry}" --outfile "${outFile}"`,
            { stdio: 'inherit', cwd: ROOT }
        );
        const size = fs.statSync(outFile).size;
        const sizeStr = size > 1024 * 1024
            ? (size / 1024 / 1024).toFixed(1) + ' MB'
            : Math.round(size / 1024) + ' KB';
        results.push({ target, outFile, sizeStr, ok: true });
        console.log(`   ✅ ${outFile}  (${sizeStr})`);
    } catch (err) {
        results.push({ target, outFile, ok: false, err: err.message });
        console.error(`   ❌ Build failed for ${target.id}:`, err.message);
        anyFailed = true;
    }
}

// ── Clean up temp file ─────────────────────────────────────────
try { fs.unlinkSync(tmpEntry); } catch {}

// ── Summary ────────────────────────────────────────────────────
console.log('─'.repeat(56));
console.log('  BUILD RESULTS');
console.log('─'.repeat(56));
for (const r of results) {
    if (r.ok) {
        console.log(`  ${r.target.emoji}  ${r.target.out.padEnd(22)} ${r.sizeStr}`);
        console.log(`     └─ ${r.outFile}`);
    } else {
        console.log(`  ❌  ${r.target.out.padEnd(22)} FAILED`);
    }
}
console.log('─'.repeat(56));

if (!anyFailed) {
    console.log('\n🚀 Done! Launching:');
    for (const r of results.filter(r => r.ok)) {
        if (r.target.id === 'linux')   console.log(`   Linux:    ./dist/${r.target.out}`);
        if (r.target.id === 'windows') console.log(`   Windows:  dist\\${r.target.out}`);
    }
    console.log();
} else {
    process.exit(1);
}
