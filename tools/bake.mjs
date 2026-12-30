// Photographs the scanned grass, flowers and foliage onto cards in headless Chromium.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', gltf: 'application/json', jpg: 'image/jpeg' };
const srv = createServer(async (q, s) => {
  try { const p = decodeURIComponent(q.url.split('?')[0]); const b = await readFile('.' + p); s.writeHead(200, { 'content-type': types[p.split('.').pop()] ?? 'application/octet-stream' }); s.end(b); }
  catch { s.writeHead(404).end(); }
}).listen(8123);
const br = await chromium.launch(), pg = await br.newPage();
pg.on('console', (m) => /GPU stall/.test(m.text()) || console.log(m.text())); pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.goto('http://localhost:8123/tools/bake.html');
await pg.waitForFunction('window.done', null, { timeout: 100000 });
for (const k of ['veg', 'turf', 'turfn', 'leaves']) await writeFile(`raw/bake/${k}.png`, Buffer.from((await pg.evaluate((k) => window.out[k], k)).split(',')[1], 'base64'));
await br.close(); srv.close();
