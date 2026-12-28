// npm run extension: puts the app and the extension's own files together in build/, as a folder to load and a zip to upload
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
process.chdir(new URL('..', import.meta.url).pathname);
const out = 'build/handwriter-extension';
rmSync('build', { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'style.css', 'app.js', 'hand.js', 'forms.js', 'vendor.js', 'icons', 'LICENSE', 'THIRD-PARTY.md']) cpSync(f, `${out}/${f}`, { recursive: true });
for (const f of ['manifest.json', 'background.js']) cpSync(`extension/${f}`, `${out}/${f}`);
execFileSync('zip', ['-qrX', '../handwriter-extension.zip', '.', '-x', '*.DS_Store'], { cwd: out });
console.log('build/handwriter-extension      load this folder in chrome://extensions\nbuild/handwriter-extension.zip  upload this to the Chrome Web Store');
