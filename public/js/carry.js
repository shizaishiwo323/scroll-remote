// Pages that travel to another deck: copy them in the page overview of one deck, paste them in another one.
// A page of scenes.js is drawn by code that only its own deck has, so it is taken along as what it shows: at the end of each step
// (讲解页) its drawing becomes a picture, and its texts and formulas become items that can still be edited. The narration comes along
// step by step. Animations inside a step do not; from step to step the picture fades over. Pages added on the web travel as they are.
// Everything, pictures included, goes through the system clipboard, so the two decks need not know each other:
//   pack = {v: 1, id, from: address of the deck, bg: its stage colour, own: clipPages(…) for pasting in the same deck,
//           pages: [{page, ed}] as in clipPages, files: [data URL, …]}                 a picture is written '#<index in files>'
import {buildView, clipPages, editText} from './doc.js';
import {STAGE, W, H} from './engine.js';

const ATTR = 'data-scroll-remote', PIC = /^data:image\/(png|jpeg|webp);base64,/, MOST = 1.4e6;                 // bytes per picture; the Worker takes 1.5 MB
export const HERE = location.origin + location.pathname;
const clone = o => JSON.parse(JSON.stringify(o)), pause = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }), sleep = ms => new Promise(r => setTimeout(r, ms));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: w, height: h}), blobOf = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('no picture')), 'image/webp', q));
const urlOf = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error); f.readAsDataURL(b); });
const rgb = c => { const g = canvas(1, 1).getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
async function small(c) {                                                      // a picture the Worker accepts: as sharp as possible
  let b; for (const [k, q] of [[1, .92], [1, .8], [.75, .8], [.5, .8], [.5, .5]]) {
    let d = c; if (k < 1) { d = canvas(Math.round(c.width * k), Math.round(c.height * k)); const g = d.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, d.width, d.height); }
    b = await blobOf(d, q); if (b.size <= MOST) break;
  }
  return b;
}

// ---------- a page of scenes.js → items ----------
const words = (o, f) => o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(String(v))])) : f(String(o));
const MID = {top: .5, bottom: .5, alphabetic: .63};                            // from the top of the box of a text to the middle of its first line, in font sizes
function itemOf(h, lang) {                                                     // a text or formula as it was drawn → an item of the same look
  const s = h.size * h.zoom, text = h.e ? editText(h.e, h.raw, lang) : words(h.raw, t => t.replace(/\s*\n\s*/g, ' ')), r = v => +v.toFixed(1);
  if (h.kind === 'math') return {type: 'math', text, x: Math.round(h.box[0]), y: Math.round(h.box[1]), s: r(s), c: h.color};
  return {type: 'text', text, x: r(h.box[0]), y: r(h.box[1] + ((MID[h.base] ?? .6) - .7) * s), w: h.wide ? Math.round(h.wide * h.zoom) + 2 : 0, s: r(s), c: h.color,
    ...(h.fw >= 800 ? {b: true} : h.fw === 500 ? {} : {fw: h.fw}), ...(h.font ? {f: h.font} : {}), ...(h.al === 'left' ? {} : {al: h.al})};
}
// can become an item: upright, fully visible, on the stage, and not just a number (the ticks of an axis stay with the axis)
const free = h => (h.kind === 'text' || h.kind === 'math') && h.flat && h.a > .97 && h.src.trim() && h.box[0] >= 0 && h.box[1] >= 0 && h.box[2] <= W && h.box[3] <= H && !(h.kind === 'text' && /^[\d.,%×·\s−+-]+$/.test(h.src));
function equal(A, B, box) {                                                    // the same picture inside this box?
  const x0 = Math.floor(box[0]), y0 = Math.floor(box[1]), x1 = Math.min(W, Math.ceil(box[2])), y1 = Math.min(H, Math.ceil(box[3])); let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 90) n++; }
  return n <= (x1 - x0) * (y1 - y0) * .01;
}
function ink(D, bg) {                                                          // the box around everything that is not background, or null
  let x0 = W, y0 = H, x1 = -1, y1 = -1; const on = i => Math.abs(D[i] - bg[0]) + Math.abs(D[i + 1] - bg[1]) + Math.abs(D[i + 2] - bg[2]) > 9;
  for (let y = 0; y < H; y++) {
    const r = y * W * 4; let a = 0, b = W - 1; while (a < W && !on(r + a * 4)) a++; if (a === W) continue; while (!on(r + b * 4)) b--;
    x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, y); y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}
async function flatten(deck, v, ids, put, step) {
  const pixels = g => g.getImageData(0, 0, W, H).data, bg = rgb(STAGE.bg), n = v.steps.length, texts = [], left = []; let box = null;
  for (let t0 = performance.now(), was = -1; performance.now() - t0 < 8000;) {  // photos and formulas load in the background: until two rounds show as much
    let sum = 0; for (let i = 0; i < n; i++) sum += deck.layer(v, i, {k: .25}).hits.length; if (sum === was && !deck.loading()) break; was = sum; await sleep(150);
  }
  for (let i = 0; i < n; i++) {
    const a = deck.layer(v, i), A = pixels(a.g), L = a.hits.filter(free), B = pixels(deck.layer(v, i, {ids: new Set(L.map(deck.lateId)), last: true}).g);
    const good = L.filter(h => equal(A, B, h.box));                            // painted last it looks the same: nothing covers or cuts it
    left.push(new Set(good.map(deck.lateId))); texts.push(new Map(good.map(h => { const o = itemOf(h, deck.lang); return [JSON.stringify(o), o]; })));
    const b = ink(pixels(deck.layer(v, i, {ids: left[i]}).g), bg); if (b) box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
    await pause();
  }
  const out = [];
  if (box) {                                                                   // one picture item for the whole page, with a picture for each step
    const [x, y, x1, y1] = [Math.max(0, box[0] - 4), Math.max(0, box[1] - 4), Math.min(W, box[2] + 4), Math.min(H, box[3] + 4)], w = x1 - x, h = y1 - y, pics = {};
    for (let i = 0; i < n; i++) {
      const c = canvas(w * 2, h * 2); c.getContext('2d').drawImage(deck.layer(v, i, {k: 2, ids: left[i]}).g.canvas, -x * 2, -y * 2);
      pics[ids[i]] = put(await urlOf(await small(c))); step(); await pause();
    }
    const src = pics[ids[0]]; out.push({type: 'img', x, y, w, h, src, ...(Object.values(pics).some(p => p !== src) ? {pics} : {})});
  } else for (let i = 0; i < n; i++) step();
  for (let i = 0; i < n; i++) for (const [sig, o] of texts[i]) {               // equal in steps that follow each other: one item
    if (i && texts[i - 1].has(sig)) continue; let j = i; while (j + 1 < n && texts[j + 1].has(sig)) j++;
    out.push({...o, ...(i ? {from: ids[i]} : {}), ...(j < n - 1 ? {until: ids[j]} : {})});
  }
  return out;
}

// ---------- copy ----------
// the pages `keys` of the edit document `doc`. onStep(k, n): steps done; stop(): true = not needed any more
export async function pack(deck, doc, keys, id, onStep = () => {}, stop = () => false) {
  doc = clone(doc); const V = buildView(deck.scenes, doc).filter(v => keys.includes(v.key)), files = [], at = new Map(), got = new Map(), total = V.reduce((s, v) => s + v.steps.length, 0), pages = []; let done = 0;
  const put = url => { if (!at.has(url)) { at.set(url, files.length); files.push(url); } return '#' + at.get(url); };
  const step = () => { if (stop()) throw new Error('stopped'); onStep(++done, total); };
  const load = async src => {                                                  // an uploaded picture
    const r = await fetch(src); if (!r.ok) throw new Error(`${r.status} ${src}`); let b = await r.blob();
    if (!/^image\/(png|jpeg|webp)$/.test(b.type) || b.size > MOST) { const im = await createImageBitmap(b), c = canvas(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); b = await small(c); }
    return put(await urlOf(b));
  };
  const take = src => { if (!got.has(src)) got.set(src, load(src)); return got.get(src); };
  onStep(0, total);
  for (const v of V) {
    const ids = v.steps.map((s, i) => 's' + i), of = new Map(v.steps.map((s, i) => [s.uid, ids[i]])), blocks = [];
    if (v.custom) v.steps.forEach(step); else blocks.push(...await flatten(deck, v, ids, put, step));
    for (const b of v.ed.blocks || []) {
      if (b.type === 'mask' && !v.custom) continue;                            // is in the picture
      for (const k of ['from', 'until']) if (b[k]) { if (of.has(b[k])) b[k] = of.get(b[k]); else delete b[k]; }
      if (b.type === 'text' || b.type === 'math') b.c = b.c || STAGE.ink;
      if (b.src) b.src = await take(b.src);
      if (b.pics) { const p = {}; for (const [u, s] of Object.entries(b.pics)) if (of.has(u)) p[of.get(u)] = await take(s); b.pics = p; }
      blocks.push(b);
    }
    pages.push({page: {title: v.title, steps: v.steps.map((s, i) => ({id: ids[i], text: s.txt}))}, ed: {blocks: blocks.map((b, i) => ({...b, id: 'c' + i, own: 1}))}});
  }
  return {v: 1, id, from: HERE, bg: STAGE.bg, own: clipPages(deck.scenes, doc, keys), pages, files};
}

// Puts a pack (a promise) on the system clipboard. To be called in the key or click event itself: browsers only allow it then.
export function toClipboard(p) {
  const as = (type, f) => Promise.resolve(p).then(q => new Blob([f(q)], {type}));
  const titles = q => q.pages.map(({page}) => page.title && typeof page.title === 'object' ? page.title.zh ?? Object.values(page.title)[0] : page.title).join('\n');
  const html = q => { const n = document.createElement('div'); n.setAttribute(ATTR, JSON.stringify(q)); n.textContent = titles(q); return n.outerHTML; };
  return navigator.clipboard.write([new ClipboardItem({'text/plain': as('text/plain', titles), 'text/html': as('text/html', html)})]);
}

// ---------- paste ----------
export function read(html) {                                                   // what was copied → pack, or null when it is something else
  if (!html || !html.includes(ATTR)) return null; const n = new DOMParser().parseFromString(html, 'text/html').querySelector(`[${ATTR}]`);
  try { const q = JSON.parse(n.getAttribute(ATTR)); return q && q.v === 1 && Array.isArray(q.pages) && q.pages.length && Array.isArray(q.files) ? q : null; } catch (e) { return null; }
}
export async function fromClipboard() {
  for (const it of await navigator.clipboard.read()) if (it.types.includes('text/html')) return read(await (await it.getType('text/html')).text());
  return null;
}
// uploads the pictures of a pack → pages for pastePages (doc.js). Whatever is not a page of items is left out: a clipboard can hold anything.
const KINDS = ['text', 'math', 'img', 'box', 'arrow', 'mask'];
export async function unpack(q, upload) {
  const url = new Array(q.files.length), todo = q.files.map((_, i) => i), color = JSON.stringify(rgb(q.bg)) === JSON.stringify(rgb(STAGE.bg)) ? null : q.bg;
  await Promise.all(Array.from({length: 4}, async () => { while (todo.length) { const i = todo.shift(), f = q.files[i]; if (PIC.test(f)) url[i] = await upload(await (await fetch(f)).blob()); } }));
  let sheet = null;                                                            // the colour of the stage, when this deck has another one
  if (color) { const c = canvas(32, 18), g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 32, 18); sheet = await upload(await blobOf(c, 1)); }
  const src = s => /^#\d+$/.test(s) ? url[+s.slice(1)] : null, text = o => words(o ?? '', t => t);
  return q.pages.map(({page, ed}) => {
    const blocks = (ed && Array.isArray(ed.blocks) ? ed.blocks : []).filter(b => b && KINDS.includes(b.type)).map(b => {
      const o = {...b}; for (const k of ['x', 'y', 'w', 'h', 's']) if (k in o) o[k] = +o[k] || 0; if ('text' in o) o.text = text(o.text); if (color && o.type === 'mask') o.c = color;
      if (o.type === 'img') { o.src = src(o.src); if (o.pics) o.pics = Object.fromEntries(Object.entries(o.pics).map(([u, s]) => [u, src(s)]).filter(([, s]) => s)); }
      return o;
    }).filter(b => b.type !== 'img' || b.src);
    if (sheet) blocks.unshift({id: 'bg', own: 1, type: 'img', x: 0, y: 0, w: W, h: H, src: sheet});
    return {page: {title: text(page.title), steps: page.steps.map(s => ({id: String(s.id), text: text(s.text)}))}, ed: blocks.length ? {blocks} : null};
  });
}
export const picturesOf = list => [...new Set(list.flatMap(({ed}) => (ed && ed.blocks || []).flatMap(b => b.type === 'img' ? [b.src, ...Object.values(b.pics || {})] : [])))];
