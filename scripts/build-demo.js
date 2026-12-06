// Builds dist/: the browser-only live demo (public/ and src/ side by side, no server needed).
// Host the dist/ folder on any static web host, or open it with a local static server.
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(new URL('public/', root), dist, { recursive: true });
fs.cpSync(new URL('src/', root), new URL('src/', dist), { recursive: true });
const index = new URL('index.html', dist);
fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('<html lang="en">', '<html lang="en" data-mode="demo">'));
console.log('dist/ written: host it on any static web host');
