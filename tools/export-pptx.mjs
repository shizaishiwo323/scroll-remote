// The deck as a PowerPoint file, the same as the "PowerPoint" button gives. Needs Chrome and Node ≥ 22.
//   node tools/export-pptx.mjs [--out deck.pptx]              the files in public/, without web edits
//   node tools/export-pptx.mjs --url "<link>" [--out …]       a running site with its web edits (private site: the link with ?k=…)
//   … --lang en      language        --flat   a slide for every step, without animations (for printing)        --no-film   pictures instead of films for 3D
import {createServer} from 'node:http';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, extname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {open} from './chrome.mjs';

const PUB = resolve(dirname(fileURLToPath(import.meta.url)), '../public'), arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; }, flag = n => process.argv.includes(n);
const MIME = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'};
let server = null, url = arg('--url');
if (!url) {
  server = createServer((q, r) => {
    const f = resolve(PUB, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!f.startsWith(PUB + sep) || !existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, {'content-type': MIME[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${server.address().port}/`;
}
if (arg('--lang')) { const u = new URL(url); u.searchParams.set('lang', arg('--lang')); url = u.href; }
const page = await open(url, {width: 1920, height: 1080});
try {
  await page.until('!!window.deck && !!window.deck.cur', 30000);
  const r = await page.evaluate(`(async () => {
    const m = await import(new URL('./js/pptx.js', document.baseURI)), r = await m.exportPptx(deck, ${JSON.stringify({flat: flag('--flat'), film: !flag('--no-film')})}); window.__out = new Uint8Array(await r.blob.arrayBuffer());
    return {name: r.name, slides: r.slides, clicks: r.clicks, films: r.films, size: window.__out.length}; })()`);
  const N = 3e6, parts = []; for (let i = 0; i < r.size; i += N) parts.push(Buffer.from(await page.evaluate(`(() => { let s = ''; const b = window.__out.subarray(${i}, ${i + N}); for (let j = 0; j < b.length; j += 32768) s += String.fromCharCode(...b.subarray(j, j + 32768)); return btoa(s); })()`), 'base64'));
  const out = arg('--out') || r.name; writeFileSync(out, Buffer.concat(parts)); console.log(`${out}: ${r.slides} slides, ${r.clicks.reduce((a, b) => a + b, 0)} clicks, ${r.films} films, ${(r.size / 1e6).toFixed(1)} MB`);
  if (page.logs.length) console.warn('page errors:\n' + page.logs.join('\n'));
} finally { await page.close(); server && server.close(); }
