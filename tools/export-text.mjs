// Writes public/content.json: what scenes.js says and draws, step by step, as plain data.
// The Worker turns it (plus the edits made on the page) into text that can be read without JavaScript.
//   node tools/export-text.mjs [--public <dir>] [--md]      --md prints the resulting text instead
// Runs scenes.js in Node (≥ 20.6) with a stand-in canvas that only records d.text, d.math and pictures. wrangler.jsonc calls it
// before every deployment. A drawing has no text: describe it with `alt: 'text'` or `alt: ['step 1', …]` in the
// scene, or take screenshots with tools/shots.mjs.
import * as mod from 'node:module';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; };
const PUB = resolve(arg('public') || resolve(dirname(fileURLToPath(import.meta.url)), '../public')), url = p => pathToFileURL(resolve(PUB, p)).href;

// three is a bare name in the browser's import map; the files use ES modules without a package.json
const THREE = url('vendor/three.module.min.js');
if (mod.registerHooks) mod.registerHooks({resolve: (s, c, next) => s === 'three' ? {url: THREE, format: 'module', shortCircuit: true} : next(s, c), load: (u, c, next) => next(u, u.startsWith(url('')) && u.endsWith('.js') ? {...c, format: 'module'} : c)});
else mod.register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, n) => s === 'three' ? {url: ${JSON.stringify(THREE)}, format: 'module', shortCircuit: true} : n(s, c); export const load = (u, c, n) => n(u, u.startsWith(${JSON.stringify(url(''))}) && u.endsWith('.js') ? {...c, format: 'module'} : c);`));

// ---------- stand-in browser ----------
class Pic { constructor() { this.width = this.naturalWidth = 1000; this.height = this.naturalHeight = 600; this.complete = true; } set src(v) { this._src = v; } get src() { return this._src; } addEventListener() {} decode() { return Promise.resolve(); } }
const nothing = () => new Proxy(function () {}, {get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : nothing(), apply: () => nothing(), construct: () => nothing(), set: () => true});
const em = s => [...String(s)].reduce((a, c) => a + (/[⺀-￯]/.test(c) ? 1 : .55), 0);
function canvas2d(onImage) {                                        // keeps the transform, forgets everything drawn
  let m = [1, 0, 0, 1, 0, 0]; const st = [], mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const g = {font: '', globalAlpha: 1, canvas: {width: 1920, height: 1080},
    save() { st.push([m, g.globalAlpha]); }, restore() { if (st.length) [m, g.globalAlpha] = st.pop(); },
    translate(x, y) { m = mul(m, [1, 0, 0, 1, x, y]); }, scale(x, y) { m = mul(m, [x, 0, 0, y, 0, 0]); }, rotate(t) { const c = Math.cos(t), s = Math.sin(t); m = mul(m, [c, s, -s, c, 0, 0]); },
    transform(...a) { m = mul(m, a); }, setTransform(a, ...r) { m = typeof a === 'number' ? [a, ...r] : [1, 0, 0, 1, 0, 0]; }, resetTransform() { m = [1, 0, 0, 1, 0, 0]; },
    getTransform: () => ({a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5]}), measureText: s => { const w = em(s) * (parseFloat((/([\d.]+)px/.exec(g.font) || [])[1]) || 40); return {width: w, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 4, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w}; },
    drawImage(im, ...r) { if (im instanceof Pic && im.src && !im.src.startsWith('data:')) onImage(im.src, r.length === 8 ? r.slice(4) : r); },
    getImageData: (x, y, w, h) => ({data: new Uint8ClampedArray(4 * w * h), width: w, height: h}), createImageData: (w, h) => ({data: new Uint8ClampedArray(4 * w * h), width: w, height: h}), createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}), isPointInPath: () => false};
  g.at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; g.reset = () => { m = [1, 0, 0, 1, 0, 0]; st.length = 0; g.globalAlpha = 1; };
  return new Proxy(g, {get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; }});
}
const noEl = tag => tag === 'canvas' ? {width: 300, height: 150, style: {}, getContext: k => k === '2d' ? canvas2d(() => {}) : nothing(), toDataURL: () => 'data:,'} : tag === 'img' ? new Pic() : nothing();
const set = (k, v) => { if (!(k in globalThis)) Object.defineProperty(globalThis, k, {value: v, writable: true, configurable: true}); };
set('Image', Pic); set('HTMLImageElement', Pic); set('window', globalThis); set('document', {createElement: noEl, createElementNS: (_, t) => noEl(t), getElementById: () => null, querySelector: () => null, addEventListener() {}, body: nothing(), documentElement: nothing()});
set('location', {search: '', hash: '', hostname: 'localhost', href: 'http://localhost/', origin: 'http://localhost', pathname: '/'}); set('Path2D', class { constructor() { return nothing(); } }); set('devicePixelRatio', 1); set('innerWidth', 1920); set('innerHeight', 1080); set('addEventListener', () => {});

const {scenes, i18n} = await import(url('js/scenes.js')), {L, norm, outline, outlineMd, sceneKeys} = await import(url('js/doc.js'));
const langs = i18n.langs || ['en', 'zh'], T = o => L(o, 'zh');

// ---------- record ----------
let seen = []; const num = v => Math.round(v);
const put = (t, s, x, y, a) => { if (a > .35 && String(T(s)).trim()) { const [X, Y] = g.at(x, y); seen.push({t, s: typeof s === 'object' ? s : String(s), x: num(X), y: num(Y)}); } };
const g = canvas2d((src, [x, y]) => put('img', src, x, y, g.globalAlpha));
const d = {g, W: 1920, H: 1080, T, text: (s, x, y, o = {}) => put('text', s, x, y, o.alpha ?? 1), width: (s, w, sz = 40) => em(T(s)) * sz,
  math(s, x, y, o = {}) { put('math', s, x, y, o.alpha ?? 1); return d.mathW(s, o.s); }, mathW: (s, sz = 40) => String(s).replace(/\\[a-z]+|[{}^_\\ ]/gi, 'x').length * sz * .4, toScreen: () => [960, 540]};
const warned = new Set(), fake = nothing();
function frame(sc, si, p) {
  seen = []; g.reset();
  try { sc.draw.call(sc, d, p, {clock: 1.3, dt: .016, step: Math.min(sc.steps.length - 1, Math.floor(p * sc.steps.length))}); } catch (e) { if (!warned.has(si)) { warned.add(si); console.warn(`! page ${si + 1} "${T(sc.title)}": draw() stopped early (${e.message}); its text may be incomplete`); } }
  return seen;
}
const id = i => i.t + '|' + JSON.stringify(i.s), slot = i => `${i.t}|${norm(T(i.s))}|${i.x}|${i.y}`;
const out = scenes.map((sc, si) => {
  const n = sc.steps.length, items = []; let before = new Set(), shown = new Set();                       // shown = everything listed so far on this page
  for (let j = 0; j < n; j++) {
    const end = sc.draw ? frame(sc, si, (j + .97) / n) : [], now = new Set(end.map(id)), slots = new Set(end.map(slot)), list = end.filter(i => !before.has(id(i)));
    const extra = new Map();                                                                              // texts that come and go within the step
    if (sc.draw) for (const f of [.15, .3, .45, .6, .75, .88]) for (const i of frame(sc, si, (j + f) / n)) if (!now.has(id(i)) && !shown.has(id(i)) && !slots.has(slot(i))) extra.set(slot(i), i);               // a running number keeps its last value
    const uniq = new Map(); for (const i of [...extra.values(), ...list]) uniq.set(id(i) + '|' + i.x + '|' + i.y, i);
    items.push([...uniq.values()]); before = now; for (const i of items[j]) shown.add(id(i));
  }
  const o = {title: sc.title, steps: sc.steps, items}; if (sc.id) o.id = sc.id; if (sc.part) o.part = sc.part; if (sc.alt) o.alt = sc.alt; if (sc.links) o.links = sc.links;
  return o;
});
// screenshots of tools/shots.mjs, as long as the step still says and shows the same
const hash = (sc, j) => createHash('sha256').update(JSON.stringify([sc.title, sc.steps[j], sc.items.slice(0, j + 1)])).digest('hex').slice(0, 12);
const idx = resolve(PUB, 'shots/index.json'), shots = existsSync(idx) ? JSON.parse(readFileSync(idx, 'utf8')) : {}, keys = sceneKeys(scenes); let ok = 0, stale = 0;
out.forEach((sc, si) => { sc.key = keys[si]; sc.hash = sc.steps.map((_, j) => hash(sc, j)); sc.shots = sc.hash.map((h, j) => { const s = shots[`${keys[si]}|b${j}`]; if (!s) return null; if (s.h !== h) { stale++; return null; } ok++; return 'shots/' + s.f; }); if (!sc.shots.some(Boolean)) delete sc.shots; });
const content = {langs, title: i18n.title, h1: i18n.h1, sub: i18n.sub, end: i18n.end, parts: i18n.parts, scenes: out};
if (process.argv.includes('--md')) console.log(outlineMd(outline(content, null, {lang: arg('lang') || langs[0]})));
else {
  const s = JSON.stringify(content); writeFileSync(resolve(PUB, 'content.json'), s);
  console.log(`content.json: ${scenes.length} pages, ${out.reduce((a, s) => a + s.steps.length, 0)} steps, ${(s.length / 1024).toFixed(0)} KB${ok || stale ? `; screenshots: ${ok} in use, ${stale} outdated (run tools/shots.mjs)` : ''}`);
}
