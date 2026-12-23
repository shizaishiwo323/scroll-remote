// Export to PowerPoint: one slide per page, one click per narration step, the narration as speaker notes.
// Each step is recorded at its end and at moments on the way (trace.js). What is new, gone or moved from one step to the next becomes
// an entrance, an exit or a motion path; the moments on the way tell when it happens and whether a line is drawn or fades in.
// Texts stay text, formulas and shapes stay vector shapes. The 3D part becomes one short film per step (a picture where the browser
// cannot encode H.264). What only moves with the clock stands still. Only loaded when somebody exports (export.js).
import {trace, boxOf, Trail, css} from './trace.js';
import {pack, notesOf} from './ooxml.js';
import {zipSync, strToU8} from '../vendor/fflate.min.js';
import {W, H, STAGE} from './engine.js';

const SUB = 12, STEP = 3000, CLOCK = 6, FPS = 30;                              // moments per step, ms a whole step takes, where the clock stands, film
const pause = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });      // timers are slowed down in a tab in the background
const sleep = ms => new Promise(r => setTimeout(r, ms)), hex = c => { const g = document.createElement('canvas').getContext('2d'); g.fillStyle = c; return (css(g.fillStyle) || ['FFFFFF'])[0]; };
const bytes = async (c, type, q) => { const b = await new Promise(r => c.toBlob(r, type, q)); return new Uint8Array(await b.arrayBuffer()); };
const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h))});
const area = b => (b[2] - b[0]) * (b[3] - b[1]), union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], touch = (a, b, m = 14) => a[2] + m > b[0] && b[2] + m > a[0] && a[3] + m > b[1] && b[3] + m > a[1];

// ---------- recording ----------
function record(deck, vi, i, f, real) {
  const g = deck.sheet(), {items, odd} = trace(g, () => deck.render(vi, i, f, {clock: CLOCK, d3: false})); let L = items;
  if (odd) {                                                                   // blend modes and the like: the whole overlay as one picture
    if (!real) return []; const c = canvas(W, H); deck.render(vi, i, f, {clock: CLOCK, d3: false}); c.getContext('2d').drawImage(g.canvas, 0, 0);
    L = [{t: 'ras', key: 'odd' + vi + '.' + i, a: 1, box: [0, 0, W, H], paint: q => q.drawImage(c, 0, 0, W, H)}];
  }
  const bg = L[0]; if (bg && bg.prim && bg.fill && bg.fill.c === hex(STAGE.bg) && bg.box[0] <= 0 && bg.box[1] <= 0 && bg.box[2] >= W && bg.box[3] >= H) L = L.slice(1);
  return L;
}
const same = (p, q) => p.key === q.key && Math.abs(p.box[0] - q.box[0]) < .8 && Math.abs(p.box[1] - q.box[1]) < .8, alike = (p, q) => Math.abs(p.a - q.a) < .03;
// one-to-one: pairs(A, B, test) → Map(index in B → index in A), candidates looked up by key
function pairs(A, B, ok, best = null) {
  const by = new Map(), used = new Set(), out = new Map(); A.forEach((a, i) => { if (a) { const l = by.get(a.key); l ? l.push(i) : by.set(a.key, [i]); } });
  B.forEach((b, j) => { if (!b) return; let hit = -1, d = 1e9; for (const i of by.get(b.key) || []) if (!used.has(i) && ok(A[i], b)) { const c = best ? best(A[i], b) : 0; if (c < d) { d = c; hit = i; } if (!best) break; } if (hit >= 0) { used.add(hit); out.set(j, hit); } });
  return out;
}
// is `p` an earlier state of the line or area `q`, which grows? → the side it grows from
const first = o => o.S[0].slice(1, 3);
function grows(p, q) {
  if (p.t !== 'path' || q.t !== 'path' || p.style !== q.style) return null; const a = p.box, b = q.box, e = 2.5; if (a[0] < b[0] - e || a[1] < b[1] - e || a[2] > b[2] + e || a[3] > b[3] + e) return null;
  const gap = {left: b[2] - a[2], right: a[0] - b[0], up: b[3] - a[3], down: a[1] - b[1]}, S = Object.entries(gap).sort((u, v) => v[1] - u[1]), [u, v] = [first(p), first(q)]; if (S[0][1] < e) return null;
  const start = Math.hypot(u[0] - v[0], u[1] - v[1]) < e || Math.hypot(p.S[0][1] - q.box[0], 0) < e && Math.abs(gap.right) < e; if (!start && S.filter(s => s[1] < e).length < 3) return null; return S[0][0];
}

// ---------- one page: the objects on it and when they come, go and move ----------
function plan(deck, vi) {
  const n = deck.VIEW[vi].steps.length, objs = [], clicks = Array.from({length: n}, () => []); let live = [], serial = 0;       // objs is in drawing order
  const E = (i, o, e) => { e.o = o; clicks[i].push(e); return e; };
  const subs = Array.from({length: n}, (_, i) => Array.from({length: SUB}, (_, j) => record(deck, vi, i, j / SUB, false))), ends = Array.from({length: n}, (_, i) => record(deck, vi, i, .97, true));
  // something that is only half faded in when a step ends: it belongs to the next step, or is there already when little is missing
  for (let i = n - 2; i >= 0; i--) ends[i] = ends[i].filter(q => { const l = subs[i + 1][1].find(p => same(p, q)), z = l && l.a > q.a + .01 && ends[i + 1].find(p => same(p, q)); if (!z || z.a < q.a + .03) return true; if (q.a < z.a * .6) return false; q.a = z.a; return true; });
  for (let i = 0; i < n; i++) {
    const sub = subs[i], end = ends[i];
    const was = live.map(o => o.now), stay = pairs(was, end, (a, b) => same(a, b) && alike(a, b)), restOld = was.map((a, k) => [...stay.values()].includes(k) ? null : a), restNew = end.map((b, j) => stay.has(j) ? null : b);
    let move = i || live.length ? pairs(restOld, restNew, alike, (a, b) => Math.hypot(a.box[0] - b.box[0], a.box[1] - b.box[1])) : new Map(); if (move.size > 60) move = new Map();       // a swarm: fades over
    const place = end.map((b, j) => stay.has(j) ? live[stay.get(j)] : move.has(j) ? live[move.get(j)] : null), next = [...place], fresh = [];
    // new objects go right below the next one that stays, so that they cover what they replace
    let at = objs.length; for (let j = end.length - 1; j >= 0; j--) {
      if (place[j]) { const k = objs.indexOf(place[j]); if (k < at || at === objs.length) at = k; continue; }
      const back = objs.find(o => !live.includes(o) && !next.includes(o) && !o.moved && same(o.now, end[j]) && alike(o.now, end[j])); if (back && i) { next[j] = back; fresh.push(j); continue; }      // was here before
      const o = {n: ++serial, now: end[j], op: end[j], first: false, moved: false}; objs.splice(at, 0, o); next[j] = o; fresh.push(j);
    }
    // how the new ones come in: look at the moments on the way
    const known = sub.map(L => { const all = [...was, ...end], hit = pairs(all, L, (a, b) => same(a, b)); return L.map((q, k) => hit.has(k) ? null : q); });      // what is neither the old nor the new state
    const T = [];
    for (const j of fresh.reverse()) {
      const q = end[j]; let t0 = SUB, t1 = 0, side = null, stop = false;
      for (let s = SUB - 1; s >= 0 && !stop; s--) {
        const full = sub[s].find(p => same(p, q)); let g = null;
        if (full) { t0 = s; if (full.a < q.a - .03) t1 = Math.max(t1, s + 1); }
        else if (q.t === 'path' && known[s].some(p => p && (g = grows(p, q)))) { t0 = s; side = side || g; t1 = Math.max(t1, s + 1); }
        else if (known[s].some(p => p && p.key === q.key)) { t0 = s; t1 = Math.max(t1, s + 1); }
        else stop = true;
      }
      if (i === 0 && t0 === 0 && t1 === 0) { next[j].first = true; continue; }                                                                     // there when the page opens
      t1 = Math.max(t1, Math.min(t0, SUB)); let grown = null; if (q.t === 'path') for (const o of live) if (!next.includes(o) && (grown = grows(o.now, q))) { side = side || grown; break; }
      T.push(E(i, next[j], {do: 'in', fx: side ? 'wipe' : 'fade', side, t0: Math.max(0, t0 - .5), t1}));
    }
    for (const [j, k] of move) {
      const o = live[k], a = was[k].box, b = end[j].box, key = end[j].key, pts = [[a[0], a[1]]]; let t0 = SUB, t1 = 0;
      sub.forEach((L, s) => { const near = pts[pts.length - 1], q = L.filter(p => p.key === key).sort((u, v) => Math.hypot(u.box[0] - near[0], u.box[1] - near[1]) - Math.hypot(v.box[0] - near[0], v.box[1] - near[1]))[0]; if (!q) return; const d = Math.hypot(q.box[0] - near[0], q.box[1] - near[1]); if (d > 1) { pts.push([q.box[0], q.box[1]]); t0 = Math.min(t0, s - 1); t1 = s; } });
      if (Math.hypot(pts[pts.length - 1][0] - b[0], pts[pts.length - 1][1] - b[1]) > .5) { pts.push([b[0], b[1]]); t1 = Math.min(SUB, t1 + 1); if (t0 === SUB) { t0 = 0; t1 = 3; } }
      T.push(E(i, o, {do: 'move', path: pts.map(p => [p[0] - o.op.box[0], p[1] - o.op.box[1]]), t0: Math.max(0, t0), t1})); o.now = end[j]; o.moved = true;
    }
    for (const o of live) if (!next.includes(o)) {
      let t = 0; while (t < SUB && sub[t].some(p => same(p, o.now) && alike(p, o.now))) t++;                                                       // the last moment it is there in full
      const over = clicks[i].find(e => e.do === 'in' && e.fx === 'wipe' && grows(o.now, e.o.now));
      T.push(E(i, o, over ? {do: 'out', fx: 'cut', after: over, t0: 0, t1: 0} : {do: 'out', fx: 'fade', t0: t >= SUB ? 0 : Math.max(0, t - 1), t1: t >= SUB ? 0 : t + 1}));
    }
    // moments → milliseconds; the first thing happens right at the click
    const zero = Math.min(...T.filter(e => !e.after).map(e => e.t0)), ms = SUB > 0 ? STEP / SUB : 0;
    for (const e of T) if (!e.after) { e.delay = Math.round((e.t0 - zero) * ms / 50) * 50; e.dur = Math.round(Math.max(e.do === 'move' ? 500 : e.fx === 'wipe' ? 600 : 400, Math.min(2500, (e.t1 - e.t0) * ms)) / 50) * 50; }
    for (const e of T) if (e.after) { e.delay = e.after.delay + e.after.dur; e.dur = 1; delete e.after; }
    live = next;
  }
  return {objs, clicks};
}

// ---------- objects → slide nodes ----------
const FORMULAS = new Map();
function formula(o) {                                                          // the SVG MathJax made → outlines by colour, or null when it holds more than outlines
  let F = FORMULAS.get(o.src);
  if (F === undefined) {
    F = null; const doc = new DOMParser().parseFromString(decodeURIComponent(o.src.slice(o.src.indexOf(',') + 1)), 'image/svg+xml').documentElement, vb = (doc.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), out = new Map(); let ok = vb.length === 4;
    const walk = (el, m, fill) => {
      const f = el.getAttribute && el.getAttribute('fill'); if (f && f !== 'currentColor') fill = f; if (fill === 'none') return;
      for (const t of ((el.getAttribute && el.getAttribute('transform')) || '').matchAll(/(\w+)\(([^)]*)\)/g)) { const v = t[2].trim().split(/[\s,]+/).map(Number); if (t[1] === 'translate') m = m.translate(v[0], v[1] || 0); else if (t[1] === 'scale') m = m.scale(v[0], v[1] ?? v[0]); else if (t[1] === 'matrix') m = m.multiply(new DOMMatrix(v)); else if (t[1] === 'rotate') m = m.translate(v[1] || 0, v[2] || 0).rotate(v[0]).translate(-v[1] || 0, -v[2] || 0); else ok = false; }
      const put = t => { if (t.s.length) { const l = out.get(fill) || []; l.push(t.s); out.set(fill, l); } }, tag = el.tagName;
      if (tag === 'path') { const t = new Trail(); if (outlinePath(el.getAttribute('d') || '', t, m)) put(t); else ok = false; }
      else if (tag === 'rect') { const t = new Trail(), a = n => +el.getAttribute(n) || 0; if (a('width') && a('height')) { t.add('rect', [a('x'), a('y'), a('width'), a('height')], m); put(t); } }
      else if (tag === 'use') { const id = (el.getAttribute('href') || el.getAttribute('xlink:href') || '').slice(1), q = id && doc.querySelector('#' + CSS.escape(id)); if (q) walk(q, m.translate(+el.getAttribute('x') || 0, +el.getAttribute('y') || 0), fill); }
      else if ((tag === 'svg' && el !== doc) || ['text', 'image', 'foreignObject', 'line', 'ellipse', 'polygon'].includes(tag)) ok = false;
      else if (tag !== 'defs' && tag !== 'title') for (const c of el.children || []) walk(c, m, fill);
    };
    if (ok) for (const c of doc.children) walk(c, new DOMMatrix(), doc.style && doc.style.color || o.tint || '#000000');
    if (ok && out.size) F = {vb, out: [...out].map(([c, L]) => [css(paint(c)) || ['000000', 1], L])};
    FORMULAS.set(o.src, F);
  }
  if (!F) return null; const [x, y, w, h] = F.vb, b = o.box, kx = (b[2] - b[0]) / w, ky = (b[3] - b[1]) / h, at = S => S.map(([c, ...v]) => [c, ...v.map((q, i) => i % 2 ? b[1] + (q - y) * ky : b[0] + (q - x) * kx)]);
  return F.out.map(([c, L]) => { const glyphs = L.map(at); return {c: c[0], a: c[1], glyphs, box: glyphs.map(boxOf).reduce(union)}; });
}
const paint = c => { const g = canvas(1, 1).getContext('2d'); g.fillStyle = c; return g.fillStyle; };
function outlinePath(d, t, m) {                                                // SVG path data → Trail
  const N = {M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, Z: 0}; let x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, was = '';
  for (const [, C, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    let c = C.toUpperCase(); const rel = C !== c, v = (rest.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number), k = N[c]; if (k === undefined) return false;
    if (!k) { t.add('closePath', [], m); x = sx; y = sy; was = 'Z'; continue; }
    for (let i = 0; i + k <= v.length; i += k) {
      const a = v.slice(i, i + k).map((q, j) => rel ? q + (c === 'V' || (c !== 'H' && j % 2) ? y : x) : q);
      if (c === 'M') { t.add('moveTo', a, m); [sx, sy] = a; } else if (c === 'L') t.add('lineTo', a, m); else if (c === 'H') t.add('lineTo', [a[0], y], m); else if (c === 'V') t.add('lineTo', [x, a[0]], m);
      else if (c === 'Q' || c === 'T') { const q = c === 'Q' ? a.slice(0, 2) : 'QT'.includes(was) && was ? [2 * x - px, 2 * y - py] : [x, y]; t.add('quadraticCurveTo', [...q, ...a.slice(-2)], m); [px, py] = q; }
      else { const q = c === 'C' ? a.slice(0, 2) : 'CS'.includes(was) && was ? [2 * x - px, 2 * y - py] : [x, y]; t.add('bezierCurveTo', [...q, ...a.slice(-4)], m); [px, py] = a.slice(-4, -2); }
      if (c === 'H') x = a[0]; else if (c === 'V') y = a[0]; else [x, y] = a.slice(-2); was = c; if (c === 'M') c = 'L';
    }
  }
  return true;
}

export async function exportPptx(deck, {onProgress = () => {}, flat = false, film = true} = {}) {      // flat: a slide for every step, without animations (to compare or print)
  const zh = deck.lang === 'zh', X = zh ? {text: '文字', path: '图形', math: '公式', pic: '图片', video: '三维动画', group: '组合'} : {text: 'Text', path: 'Shape', math: 'Formula', pic: 'Picture', video: '3D film', group: 'Group'};
  const media = [], seen = new Map(), total = deck.STEPS.length, bg = hex(STAGE.bg);
  const store = (data, ext) => { const name = `media${media.length + 1}.${ext}`; media.push({name, data}); return name; };
  const file = async (key, make) => { if (!seen.has(key)) seen.set(key, make()); return seen.get(key); };
  const photo = async (c, opaque = null) => {                                  // PNG, or JPEG when that is much smaller and nothing is transparent
    const png = await bytes(c, 'image/png'); if (png.length < 3e5) return store(png, 'png');
    if (opaque == null) { const t = canvas(Math.min(400, c.width), Math.min(400, c.height)), q = t.getContext('2d', {willReadFrequently: true}); q.drawImage(c, 0, 0, t.width, t.height); const d = q.getImageData(0, 0, t.width, t.height).data; opaque = true; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { opaque = false; break; } }
    if (opaque) { const jpg = await bytes(c, 'image/jpeg', .92); if (jpg.length < png.length * .7) return store(jpg, 'jpg'); } return store(png, 'png');
  };
  const drawn = async (box, fn, k = 2) => { const b = [Math.floor(box[0]), Math.floor(box[1]), Math.ceil(box[2]), Math.ceil(box[3])], c = canvas((b[2] - b[0]) * k, (b[3] - b[1]) * k), q = c.getContext('2d'); q.setTransform(k, 0, 0, k, -b[0] * k, -b[1] * k); fn(q); return {box: b, media: await photo(c, false)}; };
  // item of trace.js → node (without id)
  async function node(o) {
    if (o.t === 'text') return {k: 'text', name: o.s.length > 24 ? o.s.slice(0, 24) + '…' : o.s, ...o, lines: [o.s]};
    if (o.t === 'path') return {k: 'path', name: X.path, box: o.box, a: o.a, S: o.S, prim: o.prim, fill: o.fill, line: o.line, rule: o.rule};
    if (o.t === 'math') { const parts = formula(o); if (parts) return {k: 'math', name: X.math, alt: o.alt, box: parts.map(q => q.box).reduce(union), a: o.a, parts}; const r = await file('m' + o.key, () => drawn([0, 0, o.box[2] - o.box[0], o.box[3] - o.box[1]], q => q.drawImage(o.im, 0, 0, o.box[2] - o.box[0], o.box[3] - o.box[1]), 4)); return {k: 'pic', name: X.math, alt: o.alt, a: o.a, media: r.media, box: [o.box[0], o.box[1], o.box[0] + r.box[2], o.box[1] + r.box[3]]}; }
    if (o.t === 'img') {
      const need = Math.min(1, 2.5 * Math.max((o.box[2] - o.box[0]) / (o.nw * o.crop[2]), (o.box[3] - o.box[1]) / (o.nh * o.crop[3]))), m = await file(o.src, () => { const k = Math.min(1, Math.max(need, Math.min(1, 1600 / Math.max(o.nw, o.nh)))), c = canvas(o.nw * k, o.nh * k), q = c.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(o.im, 0, 0, c.width, c.height); return photo(c); });
      return {k: 'pic', name: X.pic, alt: o.alt, box: o.box, a: o.a, media: m, crop: o.crop};
    }
    const r = await drawn(o.box, q => o.paint(q)); return {k: 'pic', name: X.pic, box: r.box, a: o.a, media: r.media};
  }

  // ---------- 3D: what the WebGL canvas shows, as films ----------
  const codec = film && await (async () => { if (!globalThis.VideoEncoder) return null; for (const c of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) { const cfg = {codec: c, width: W, height: H, bitrate: 8e6, framerate: FPS, avc: {format: 'avc'}}; try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) {} } return null; })();
  async function stage3d(vi) {                                                 // → [per step: {media, video?, dur} or null = looks as before]
    const n = deck.VIEW[vi].steps.length, out = [], tiny = canvas(96, 54), q = tiny.getContext('2d', {willReadFrequently: true}); let clock = CLOCK, before = null;
    const shot = (i, f, dt) => deck.render(vi, i, f, {clock, dt, d2: false}).gl, look = gl => { q.drawImage(gl, 0, 0, 96, 54); return q.getImageData(0, 0, 96, 54).data; }, diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 6) s++; return s / a.length; };
    const keep = async gl => { const c = canvas(W, H); c.getContext('2d').drawImage(gl, 0, 0, W, H); return photo(c, true); };
    deck.size3d(W, H);
    try {
      for (let i = 0; i < n; i++) {
        const hold = deck.VIEW[vi].steps[i].add, N = Math.round(STEP / 1000 * FPS); let c = canvas(W, H), poster = null, moving = false; const x = c.getContext('2d');
        if (flat || !codec) { const gl = shot(i, .97, 0); const now = look(gl); x.drawImage(gl, 0, 0); if (!before || diff(before, now) > .002) out.push({media: await photo(c, true)}); else out.push(null); before = now; await pause(); continue; }
        if (hold) { out.push(null); continue; }
        const {Muxer, ArrayBufferTarget} = await import('../vendor/mp4-muxer.min.js'), mux = new Muxer({target: new ArrayBufferTarget(), video: {codec: 'avc', width: W, height: H, frameRate: FPS}, fastStart: 'in-memory'}); let bad = null;
        const enc = new VideoEncoder({output: (chunk, meta) => mux.addVideoChunk(chunk, meta), error: e => { bad = e; }}); enc.configure(codec); let start = null;
        for (let j = 0; j < N && !bad; j++) {
          const gl = shot(i, .97 * j / (N - 1), 1 / FPS), frame = new VideoFrame(gl, {timestamp: Math.round(j * 1e6 / FPS), duration: Math.round(1e6 / FPS)});
          if (!j) { x.drawImage(gl, 0, 0); start = look(gl); } else if (!moving && (j % 15 === 0 || j === N - 1)) moving = diff(start, look(gl)) > .001;
          enc.encode(frame, {keyFrame: j % FPS === 0}); frame.close(); clock += 1 / FPS; while (enc.encodeQueueSize > 8 && !bad) await sleep(4); if (j % 6 === 0) await pause();
        }
        if (!bad) await enc.flush().catch(e => { bad = e; }); if (enc.state !== 'closed') enc.close();
        if (!moving) { out.push(before && diff(before, start) <= .002 ? null : {media: await photo(c, true)}); before = start; continue; }
        poster = await photo(c, true); if (bad) { console.warn('film', bad); out.push({media: poster}); continue; }
        mux.finalize(); out.push({media: poster, video: store(new Uint8Array(mux.target.buffer), 'mp4'), dur: Math.round(N / FPS * 1000)}); before = null;
      }
    } finally { deck.size3d(); }
    return out;
  }

  // pictures and formulas load in the background: draw everything until nothing is missing and two rounds are equal
  for (let last = null, t0 = performance.now(); performance.now() - t0 < 20000;) {
    let sum = ''; for (let k = 0; k < total; k++) { const s = deck.STEPS[k]; sum += record(deck, s.scene, s.i, .97, false).length + ','; if (k % 4 === 0) await pause(); }
    if (sum === last && !deck.loading()) break; last = sum; await sleep(300);
  }

  const slides = []; let done = 0;
  for (let vi = 0; vi < deck.VIEW.length; vi++) {
    const v = deck.VIEW[vi], title = deck.T(v.title), texts = v.steps.map(s => deck.T(s.txt)), is3d = !!(v.sc.group && v.sc.cam) && !(v.ed.edits || []).some(e => e.kind === 'gl' && e.hide), last = vi === deck.VIEW.length - 1; onProgress(done, total); await pause();
    const films = is3d ? await stage3d(vi) : [];
    const {objs, clicks} = plan(deck, vi), life = new Map(objs.map(o => [o, []])); clicks.forEach((C, i) => C.forEach(e => life.get(e.o).push([i, e]))); await pause();
    const sig = o => JSON.stringify(life.get(o).map(([i, e]) => [i, e.do, e.fx, e.delay, e.dur])), calm = o => life.get(o).every(([, e]) => e.do !== 'move' && e.fx !== 'wipe'), size = o => o.op.S ? o.op.S.length : 0;
    // neighbours in drawing order that share their fate become one: lines of text one text box, small shapes a group, very many shapes a picture
    for (let i = 0, j; i < objs.length; i = j + 1) {                          // dots of a scatter plot drawn in turns (red, blue, red …): first those that come together
      const dot = o => o && o.op.t === 'path' && calm(o) && area(o.op.box) < 4e3; for (j = i; dot(objs[j]);) j++; if (j - i < 20) continue;
      const by = new Map(); for (const o of objs.slice(i, j)) { const k = sig(o); by.has(k) ? by.get(k).push(o) : by.set(k, [o]); } objs.splice(i, j - i, ...[...by.values()].flat());
    }
    const runs = []; for (const o of objs) {
      const r = runs[runs.length - 1], p = r && r.L[r.L.length - 1], a = p && p.op, b = o.op; let fits = false;
      if (r && calm(o) && calm(p) && r.sig === sig(o) && a.t === b.t) {
        if (b.t === 'text') { const d = b.ay - a.ay; fits = !a.rot && !b.rot && a.al === b.al && Math.abs(a.ax - b.ax) < 1 && a.size === b.size && a.bold === b.bold && a.fam === b.fam && a.c === b.c && alike(a, b) && d > b.size * 1.1 && d < b.size * 2.1 && (r.L.length < 2 || Math.abs(d - r.lead) < 1); if (fits) r.lead = d; }
        else if (b.t === 'path') fits = touch(r.box, b.box) || area(a.box) < 4e3 && area(b.box) < 4e3;
      }
      if (fits) { r.L.push(o); r.box = union(r.box, b.box); } else runs.push({L: [o], sig: sig(o), box: b.box});
    }
    const nodes = [], of = new Map(); let id = 1;
    films.forEach((f, i) => { if (!f) return; const q = {id: ++id, k: f.video ? 'video' : 'pic', name: X.video, box: [0, 0, W, H], a: 1, media: f.media, video: f.video}; nodes.push(q); const C = []; if (i) C.push({id: q.id, do: 'in', fx: f.video ? 'cut' : 'fade', delay: 0, dur: 600}); if (f.video) C.push({id: q.id, do: 'play', delay: 0, dur: f.dur}); clicks[i].unshift(...C); });
    for (const r of runs) {
      let q; const ops = r.L.map(o => o.op);
      if (r.L.length === 1) q = await node(ops[0]);
      else if (ops[0].t === 'text') { q = await node(ops[0]); q.lines = ops.map(o => o.s); q.lead = r.lead; q.w = Math.max(...ops.map(o => o.w)); q.box = r.box; }
      else q = {k: 'group', name: X.group, box: r.box, a: 1, kids: await Promise.all(ops.map(node))};
      q.id = ++id; if (q.kids) { if (q.kids.length > 400 || r.L.reduce((s, o) => s + size(o), 0) > 25000) { const p = await drawn(pad(q.box, q.kids), g => q.kids.forEach(k => brush(g, k))); q = {id: q.id, k: 'pic', name: X.pic, box: p.box, a: 1, media: p.media}; } else q.kids.forEach(k => k.id = ++id); }
      nodes.push(q); for (const o of r.L) of.set(o, r.L[0] === o ? q.id : 0);
    }
    const E = clicks.map(C => C.filter(e => !e.o || of.get(e.o)).map(({o, t0, t1, ...e}) => o ? {id: of.get(o), ...e} : e));
    // the title of the slide (outline view, list of slides): the large text at the top that is there from the start
    const still = new Set(runs.filter(r => !life.get(r.L[0]).length).map(r => of.get(r.L[0]))), head = nodes.filter(q => q.k === 'text' && q.lines.length === 1 && !q.rot && still.has(q.id) && q.size >= 44 && q.ay < 200 && !nodes.some(r => r !== q && r.k === 'text' && Math.abs(r.ay - q.ay) < 40)).sort((a, b) => b.size - a.size || a.ay - b.ay)[0]; if (head) head.title = true;
    if (flat) {                                                                 // the animations played up to the end of each step
      const seen = new Set(nodes.map(q => q.id)), off = new Map(); for (const e of E.flat()) if (e.do === 'in' && !off.has(e.id)) { seen.delete(e.id); off.set(e.id, null); } else if (!off.has(e.id)) off.set(e.id, null);
      E.forEach((C, i) => {
        for (const e of C) if (e.do === 'in') seen.add(e.id); else if (e.do === 'out') seen.delete(e.id); else if (e.do === 'move') off.set(e.id, e.path[e.path.length - 1]);
        slides.push({title, nodes: nodes.filter(q => seen.has(q.id)).map(q => off.get(q.id) ? shift(q, ...off.get(q.id)) : q).map(q => q.k === 'video' ? {...q, k: 'pic'} : q), clicks: [], notes: notesOf([texts[i]], [], last && i === texts.length - 1, deck.lang)});
      });
    } else slides.push({title, nodes, clicks: E, notes: notesOf(texts, E.map(C => C.length > 0), last, deck.lang)});
    done += v.steps.length; onProgress(done, total); await pause();
  }
  const title = deck.doc && deck.doc.intro && deck.T(deck.doc.intro.h1) || deck.T(deck.i18n.h1) || deck.T(deck.i18n.title), parts = pack({title, bg, ink: hex(STAGE.ink), slides, media});
  const zip = {}; for (const [name, data] of Object.entries(parts)) zip[name] = typeof data === 'string' ? strToU8(data) : [data, {level: 0}];
  return {name: title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 80) + '.pptx', blob: new Blob([zipSync(zip, {level: 6})], {type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'}), slides: slides.length, clicks: slides.map(s => s.clicks.filter((C, i) => i && C.length).length), films: media.filter(m => m.name.endsWith('mp4')).length};
}
const shift = (q, x, y) => {                                                    // a node at another place
  const b = v => [v[0] + x, v[1] + y, v[2] + x, v[3] + y], S = L => L.map(([c, ...v]) => [c, ...v.map((u, i) => u + (i % 2 ? y : x))]);
  return {...q, box: b(q.box), ...(q.k === 'text' ? {ax: q.ax + x, ay: q.ay + y} : {}), ...(q.S ? {S: S(q.S), prim: q.prim && {...q.prim, x: q.prim.x + x, y: q.prim.y + y}} : {}), ...(q.parts ? {parts: q.parts.map(r => ({...r, box: b(r.box), glyphs: r.glyphs.map(S)}))} : {}), ...(q.kids ? {kids: q.kids.map(k => shift(k, x, y))} : {})};
};
const pad = (b, L) => { const w = Math.max(2, ...L.map(k => k.line ? k.line.w : 0)); return [b[0] - w, b[1] - w, b[2] + w, b[3] + w]; };
function brush(g, k) {                                                         // paints a shape node on a canvas
  g.beginPath(); for (const [c, ...v] of k.S) c === 'M' ? g.moveTo(...v) : c === 'L' ? g.lineTo(...v) : c === 'C' ? g.bezierCurveTo(...v) : g.closePath();
  if (k.fill) { g.globalAlpha = k.a * k.fill.a; g.fillStyle = '#' + k.fill.c; g.fill(k.rule); }
  if (k.line) { g.globalAlpha = k.a * k.line.a; g.strokeStyle = '#' + k.line.c; g.lineWidth = k.line.w; g.lineCap = k.line.cap; g.lineJoin = k.line.join; g.setLineDash(k.line.dash); g.stroke(); } g.globalAlpha = 1;
}
