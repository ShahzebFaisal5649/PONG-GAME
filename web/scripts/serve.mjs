// Serves public/ and the API from one Node process, for local work.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeHandler } from '../server/app.js';

const root = fileURLToPath(new URL('../public', import.meta.url));
const port = Number(process.env.PORT) || 3000;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.json': 'application/json',
};

createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) return nodeHandler(req, res);
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\]|\.\.)+/, '');
    const data = await readFile(join(root, path && path !== '.' ? path : 'index.html'));
    res.setHeader('Content-Type', types[extname(path)] || (path && path !== '.' ? 'application/octet-stream' : types['.html']));
    res.end(data);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Running on http://localhost:${port}`));
