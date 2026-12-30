// Renders the cloud panorama and wool noise with headless Chromium. Needs `pnpm dev --port 5180` running. Writes raw/sky/*.
import { createRequire } from 'node:module'; import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright'), W = 4096, H = 348, T = 256, out = new URL('../../raw/sky/', import.meta.url).pathname, t0 = Date.now(); mkdirSync(out, { recursive: true });
const jobs = []; for (let y = 0; y < H; y += 87) for (let x = 0; x < W; x += T) jobs.push([x, y]);
const px = Buffer.alloc(W * H * 4), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); p.on('console', (m) => /GPU stall|vite/.test(m.text()) || console.log(m.text().slice(0, 1500))); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5180/tools/sky/bake.html'); await p.waitForFunction('window.ready', null, { timeout: 30000 });
writeFileSync(out + 'noise.png', Buffer.from((await p.evaluate(() => noise())).split(',')[1], 'base64')); console.log(await p.evaluate(() => prepare()), Date.now() - t0);
for (const [x, y] of jobs) { const d = Buffer.from(await p.evaluate((a) => tile(...a), [x, y, T, 87, W, H]), 'base64'); for (let j = 0; j < 87; j++) d.copy(px, ((H - 87 - y + j) * W + x) * 4, j * T * 4, (j + 1) * T * 4); }
writeFileSync(out + 'clouds.rgba', px); console.log('clouds', W, H, ((Date.now() - t0) / 1e3).toFixed(0) + 's'); await b.close();
