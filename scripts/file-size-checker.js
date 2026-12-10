/**
 * file-size-checker.js
 * Fails when any project script grows past MAX_LINES. Large files are a signal
 * that a module owns too many responsibilities: split it into focused,
 * reusable modules (see docs/architecture.md) instead of raising the limit.
 */

import fs from 'fs';
import path from 'path';

const MAX_LINES = 700;
const ROOTS = ['js', 'scripts', 'tests'];
const EXTENSIONS = ['.js', '.mjs', '.cjs'];
const IGNORE_DIRS = ['node_modules', 'libs', '.git', 'test-results', 'playwright-report'];
// Kept for reference only; not imported by any page.
const IGNORE_FILES = ['AudioSystem.backup.js'];

const offenders = [];
let scanned = 0;

function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!IGNORE_DIRS.includes(entry.name)) walk(fullPath);
            continue;
        }
        if (!EXTENSIONS.includes(path.extname(entry.name)) || IGNORE_FILES.includes(entry.name)) continue;
        scanned++;
        const lineCount = fs.readFileSync(fullPath, 'utf8').split('\n').length;
        if (lineCount > MAX_LINES) offenders.push({ file: fullPath, lineCount });
    }
}

console.log('\n=== File Size Validation ===\n');
ROOTS.forEach(walk);

if (offenders.length > 0) {
    offenders.sort((a, b) => b.lineCount - a.lineCount).forEach(({ file, lineCount }) => {
        console.error(`\x1b[31m[TOO LARGE]\x1b[0m ${file}: ${lineCount} lines (max ${MAX_LINES})`);
    });
    console.error(`\n${offenders.length} file(s) exceed ${MAX_LINES} lines. Split them into focused modules.`);
    process.exit(1);
}

console.log(`✓ All ${scanned} scripts are within ${MAX_LINES} lines.`);
