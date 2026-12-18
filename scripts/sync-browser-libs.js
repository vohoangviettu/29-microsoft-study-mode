// Copies browser-ready builds of marked and DOMPurify from installed packages
// into public/lib so the static site has no build step. Run after upgrading deps.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'lib');
mkdirSync(out, { recursive: true });

const files = [
  ['marked/lib/marked.umd.js', 'marked.umd.js'],
  ['dompurify/dist/purify.min.js', 'purify.min.js'],
];

for (const [from, to] of files) {
  copyFileSync(join(root, 'node_modules', from), join(out, to));
  console.log(`copied ${from} -> public/lib/${to}`);
}
