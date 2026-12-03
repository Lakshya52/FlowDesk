/**
 * Repair UTF-8 text that was previously mangled into Windows-1252 mojibake
 * (e.g. "…" -> "â€¦", "—" -> "—", "·" -> "·") inside source files.
 *
 * Usage:
 *   node scripts/fix-mojibake-files.cjs <repoRoot>
 *
 * Scans text-like source/doc files (excluding node_modules, dist, build, .git)
 * and rewrites any file containing mojibake. Idempotent.
 */
const fs = require('fs');
const path = require('path');

const CP1252 = {
    0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
    0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
    0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
    0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
    0x017e: 0x9e, 0x0178: 0x9f,
};

const SEQUENCES = [
    ['\u00E2\u20AC\u201D', '\u2014'],
    ['\u00E2\u2013', '\u2013'],
    ['\u00E2\u2026', '\u2026'],
    ['\u00E2\u20AC\u0153', '\u201C'],
    ['\u00E2\u20AC\u017E', '\u201D'],
    ['\u00E2\u201A', '\u2018'],
    ['\u00E2\u2018', '\u2019'],
    ['\u00E2\u2192', '\u2192'],
    ['\u00C2\u00B7', '\u00B7'],
];

const MOJIBAKE = /[\u00E2\u00C3\u00C2\u00F0]/;
const utf8 = new TextDecoder('utf-8', { fatal: true });

function repairText(input) {
    if (typeof input !== 'string' || !MOJIBAKE.test(input)) return input;

    const bytes = [];
    let convertible = true;
    for (const ch of input) {
        const cp = ch.codePointAt(0);
        if (cp <= 0xff) bytes.push(cp);
        else if (CP1252[cp] !== undefined) bytes.push(CP1252[cp]);
        else { convertible = false; break; }
    }
    if (convertible) {
        try {
            const fixed = utf8.decode(Uint8Array.from(bytes));
            if (fixed && !MOJIBAKE.test(fixed)) return fixed;
        } catch { /* fall through */ }
    }
    let out = input;
    for (const [from, to] of SEQUENCES) out = out.split(from).join(to);
    return out;
}

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', 'dist', 'build', '.git', 'coverage'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (entry.isFile()) {
            const ext = path.extname(entry.name).toLowerCase();
            const okExt = ['.ts', '.tsx', '.js', '.jsx', '.cjs', '.mjs', '.md', '.markdown', '.json', '.html', '.css', '.conf', '.config', '.txt', '.yml', '.yaml', '.sh', '.svg'];
            if (!okExt.includes(ext)) continue;
            if (['package-lock.json', '.env'].includes(entry.name)) continue;
            out.push(full);
        }
    }
    return out;
}

const root = process.argv[2];
if (!root) { console.error('Usage: node scripts/fix-mojibake-files.cjs <repoRoot>'); process.exit(1); }

const files = walk(root);
let changed = 0;
for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const fixed = repairText(src);
    if (fixed !== src) {
        fs.writeFileSync(f, fixed, 'utf8');
        changed++;
        console.log('FIXED', f);
    }
}
console.log(`Mojibake file repair complete. Files changed: ${changed}`);
