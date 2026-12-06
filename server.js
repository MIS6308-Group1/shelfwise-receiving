// Shelfwise Intelligence, Use Case 5: a small web server with a real SQLite database (Node 22.13 or later, no packages).
//   npm start            then open http://localhost:3000
//   PORT=4000 npm start  to use another port
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { SqliteStore } from './src/db.js';
import { seed, makeApi } from './src/api.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const dbFile = path.join(root, 'data', 'shelfwise.db');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

let store = new SqliteStore(DatabaseSync, dbFile);
if (!store.get('StoreManager', { 'manager-id': 'SM-0147' })) seed(store);
let api = makeApi(store);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const op = url.pathname.slice(5);
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try {
        const args = body ? JSON.parse(body) : {};
        if (op === 'ping') return send(res, 200, JSON.stringify({ ok: true, mode: 'server', database: 'SQLite', file: path.relative(root, dbFile) }));
        if (op === 'reset') {
          store.db.close();
          fs.rmSync(dbFile, { force: true });
          store = new SqliteStore(DatabaseSync, dbFile); seed(store); api = makeApi(store);
          return send(res, 200, JSON.stringify({ ok: true }));
        }
        if (!api[op]) return send(res, 404, JSON.stringify({ ok: false, error: `Unknown operation ${op}` }));
        send(res, 200, JSON.stringify(api[op](args)));
      } catch (e) {
        send(res, 500, JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }
  // static files: public/ at the root, src/ under /src
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  const base = file.startsWith('/src/') ? root : path.join(root, 'public');
  const full = path.normalize(path.join(base, file));
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
  send(res, 200, fs.readFileSync(full), TYPES[path.extname(full)] || 'application/octet-stream');
});

const port = +process.env.PORT || 3000;
server.listen(port, () => console.log(`Shelfwise receiving app: http://localhost:${port}  (SQLite database: ${path.relative(root, dbFile)})`));
