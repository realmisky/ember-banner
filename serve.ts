// Ember Banner — local development server (Node 22, stdlib only).
//
// The game is a folder of static files with no build step, so playing
// it locally should be one command: node serve.ts, then open the
// printed address. This server exists for that and nothing else. It
// serves game/ read-only, answers with the handful of MIME types a
// browser game needs, refuses any path that tries to climb out of
// game/, and binds to localhost so a development convenience never
// accidentally becomes a public web server.
//
// Port selection: --port <n> wins, then the PORT environment
// variable, then 8080. The screenshot and verification scripts pass
// their own port so they never fight a human's running copy.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameRoot = fileURLToPath(new URL('./game/', import.meta.url));

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function chosenPort(): number {
  const flag = process.argv.indexOf('--port');
  if (flag >= 0 && process.argv[flag + 1]) {
    const parsed = Number(process.argv[flag + 1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return parsed;
  }
  const fromEnv = Number(process.env.PORT);
  if (Number.isInteger(fromEnv) && fromEnv > 0 && fromEnv < 65536) return fromEnv;
  return 8080;
}

// Resolve a request path inside game/, or return null when it tries
// to escape. Normalise first, then check the prefix: checking the raw
// string would let encoded traversals slip past.
function resolveInside(urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const relative = normalize(decoded.replace(/^\/+/, ''));
  if (relative.startsWith('..')) return null;
  const full = join(gameRoot, relative === '.' ? 'index.html' : relative);
  return full.startsWith(gameRoot) ? full : null;
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const file = resolveInside(url.pathname === '/' ? '/index.html' : url.pathname);
  if (!file) {
    response.writeHead(403, { 'content-type': 'text/plain' });
    response.end('forbidden');
    return;
  }
  let size: number;
  try {
    const info = statSync(file);
    if (!info.isFile()) throw new Error('not a file');
    size = info.size;
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
    return;
  }
  response.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(response);
});

const port = chosenPort();
server.listen(port, '127.0.0.1', () => {
  console.log(`Ember Banner at http://localhost:${port}`);
});
