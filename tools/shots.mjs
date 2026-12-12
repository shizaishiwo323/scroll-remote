// Screenshot of the stage at the end of every narration step → public/shots/*.webp, linked from the plain-text version,
// so that a reader without JavaScript also gets the curves and drawings. Needs Chrome and Node ≥ 22. Run it after
// changing scenes.js, then deploy.
//   node tools/shots.mjs                 the files in public/, without web edits; only steps whose content changed
//   node tools/shots.mjs --all           every step
//   node tools/shots.mjs --url <link>    every step of a running site, with its web edits (private site: the link with ?k=…)
import {createServer} from 'node:http';
import {existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {open} from './chrome.mjs';

const here = dirname(fileURLToPath(import.meta.url)), PUB = resolve(here, '../public'), OUT = join(PUB, 'shots');
const at = process.argv.indexOf('--url'), all = process.argv.includes('--all') || at > 0;
const exportText = () => execFileSync(process.execPath, [join(here, 'export-text.mjs')], {stdio: 'inherit'});
const MIME = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'};

exportText();
const content = JSON.parse(readFileSync(join(PUB, 'content.json'), 'utf8'));
let server = null, url = process.argv[at + 1];
if (at < 0) {
  server = createServer((q, r) => {
    const f = resolve(PUB, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(PUB + sep) || !existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, {'content-type': MIME[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${server.address().port}/`;
}
const page = await open(url, {width: 1920, height: 1080});
try {
  await page.until('!!window.deck && !!window.deck.cur');
  const idx = join(OUT, 'index.json'), old = existsSync(idx) ? JSON.parse(readFileSync(idx, 'utf8')) : {}, now = {}; mkdirSync(OUT, {recursive: true});
  const steps = await page.evaluate('deck.STEPS.map(s => [deck.VIEW[s.scene].key, s.uid, s.add || deck.VIEW[s.scene].custom])'); let n = 0;
  for (const [k, [key, uid, added]] of steps.entries()) {
    const sc = content.scenes.find(s => s.key === key), h = sc && !added ? sc.hash[+uid.slice(1)] : null; if (!h) continue;      // steps added on the web are text only
    const id = `${key}|${uid}`, f = createHash('sha256').update(id).digest('hex').slice(0, 10) + '.webp';
    if (all || !old[id] || old[id].h !== h || !existsSync(join(OUT, f))) { writeFileSync(join(OUT, f), Buffer.from((await page.evaluate(`deck.snapshot(${k})`)).split(',')[1], 'base64')); n++; }
    now[id] = {f, h};
  }
  if (at > 0) for (const id in old) if (!now[id]) now[id] = old[id];                  // pages deleted on the web keep their picture, they can be restored
  const keep = new Set(Object.values(now).map(s => s.f)); readdirSync(OUT).forEach(f => { if (f.endsWith('.webp') && !keep.has(f)) rmSync(join(OUT, f)); });
  writeFileSync(idx, JSON.stringify(now, null, 1)); console.log(`screenshots: ${n} taken, ${keep.size} in total`); if (page.logs.length) console.warn('page errors:\n' + page.logs.join('\n'));
} finally { await page.close(); server && server.close(); }
exportText();
