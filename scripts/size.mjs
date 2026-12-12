// Checks the built ad against the common 5 MB playable limit.
import { statSync } from 'node:fs';
const bytes = statSync('dist/index.html').size;
const mb = (bytes / 1024 / 1024).toFixed(2);
const ok = bytes < 5 * 1024 * 1024;
console.log(`dist/index.html: ${mb} MB ${ok ? '(under 5 MB: OK)' : '(OVER 5 MB!)'}`);
if (!ok) process.exit(1);
