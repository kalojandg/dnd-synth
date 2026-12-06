import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Локален преглед — НЕ е част от деплоя (GitHub Pages сервира репото както е).
 * Слуша на 127.0.0.1 нарочно: Spotify приема http само за loopback IP (не „localhost"),
 * и redirect URI-то http://127.0.0.1:45276/ трябва да е регистрирано в Dashboard-а.
 * ⚠ Портът е ЕКСКЛУЗИВЕН за този проект (флотът дели машината): 45279 inventory/hero/spells,
 * 45278 combat, 45277 landing, 45280/45281 party-up. Тук е 45276.
 */
const PORT = Number(process.env.PORT ?? 45276);
const ROOT = fileURLToPath(new URL('../', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

createServer((request, response) => {
  const requested = decodeURIComponent((request.url ?? '/').split('?')[0]);
  const relative = normalize(requested === '/' ? 'index.html' : requested.replace(/^\/+/, ''));
  const file = join(ROOT, relative);

  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Няма такъв файл: ' + relative);
    return;
  }

  response.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(response);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`D&D Synth: http://127.0.0.1:${PORT}/`);
});
