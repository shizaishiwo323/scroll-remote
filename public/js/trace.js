// Records what a page draws on its 2D canvas as a list of items (texts, formulas, pictures, shapes), for the PowerPoint export (pptx.js).
// While trace(g, fn) runs, the methods of CanvasRenderingContext2D are replaced; calls on `g` are written down instead of painted.
// Everything reaches the canvas through these methods, also what the editor changed, so scenes need no extra code for the export.
//   item = {t: 'text' | 'math' | 'img' | 'path' | 'ras', key, a, box: [x0, y0, x1, y1], …}
//   key  = what it looks like, without its place and opacity a: equal keys at two moments = the same item
//   ras  = PowerPoint has no object for it (gradients, blur, odd clips …); paint(q) draws it, to be exported as a picture
// All coordinates are stage units (1920 × 1080).
const C2 = CanvasRenderingContext2D.prototype, PP = Path2D.prototype, GP = CanvasGradient.prototype;
const PATH = ['moveTo', 'lineTo', 'closePath', 'rect', 'roundRect', 'arc', 'arcTo', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo'], TURN = ['translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform'];
const I = {a: 1, b: 0, c: 0, d: 1, e: 0, f: 0}, near = (a, b, e = .01) => Math.abs(a - b) < e;
const P2 = new WeakMap(), GR = new WeakMap(), ids = new WeakMap(); let nid = 0, R = null, O = null, OP = null;       // R = the recording that is on; O, OP = the original methods
const idOf = o => { let i = ids.get(o); if (!i) ids.set(o, i = ++nid); return i; };
export const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };

// ---------- paths: every command → segments ['M', x, y] ['L', x, y] ['C', x1, y1, x2, y2, x, y] ['Z'], in stage units ----------
export class Trail {
  constructor() { this.s = []; this.cur = this.first = null; this.n = 0; this.prim = null; }        // prim: the whole path is one rectangle or ellipse
  M(q) { this.s.push(['M', ...q]); this.cur = this.first = q; }
  L(q) { if (!this.cur) return this.M(q); this.s.push(['L', ...q]); this.cur = q; }
  C(a, b, c) { this.s.push(['C', ...a, ...b, ...c]); this.cur = c; }
  Z() { if (this.cur) { this.s.push(['Z']); this.cur = this.first; } }
  add(n, a, m) {
    if (a.some(v => typeof v === 'number' && !Number.isFinite(v))) return;                         // the canvas ignores these too
    const p = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f], even = near(m.b, 0, 1e-6) && near(m.c, 0, 1e-6), one = this.n++ === 0; if (!one) this.prim = null;
    const prim = (k, x, y, w, h, r = 0) => { if (one && even) { const [u, v] = p(x, y), [U, V] = p(x + w, y + h); this.prim = {k, x: Math.min(u, U), y: Math.min(v, V), w: Math.abs(U - u), h: Math.abs(V - v), r: r * Math.abs(m.a)}; } };
    const oval = (x, y, rx, ry, rot, a0, a1, ccw) => {
      let d = a1 - a0; const T = Math.PI * 2; if (!ccw && d >= T) d = T; else if (ccw && d <= -T) d = -T; else { d %= T; if (!ccw && d < 0) d += T; if (ccw && d > 0) d -= T; }
      const c = Math.cos(rot), s = Math.sin(rot), at = (u, v) => p(x + rx * u * c - ry * v * s, y + rx * u * s + ry * v * c), k = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2) - 1e-9)), h = d / k, q = 4 / 3 * Math.tan(h / 4);
      this.L(at(Math.cos(a0), Math.sin(a0)));
      for (let i = 0; i < k; i++) { const u = a0 + i * h, w = u + h; this.C(at(Math.cos(u) - q * Math.sin(u), Math.sin(u) + q * Math.cos(u)), at(Math.cos(w) + q * Math.sin(w), Math.sin(w) - q * Math.cos(w)), at(Math.cos(w), Math.sin(w))); }
      if (near(Math.abs(d), T, 1e-6) && !rot) prim('ellipse', x - rx, y - ry, 2 * rx, 2 * ry);
    };
    if (n === 'moveTo') this.M(p(a[0], a[1]));
    else if (n === 'lineTo') this.L(p(a[0], a[1]));
    else if (n === 'closePath') this.Z();
    else if (n === 'bezierCurveTo') { if (!this.cur) this.M(p(a[0], a[1])); this.C(p(a[0], a[1]), p(a[2], a[3]), p(a[4], a[5])); }
    else if (n === 'quadraticCurveTo') { const q = p(a[0], a[1]), e = p(a[2], a[3]); if (!this.cur) this.M(q); const o = this.cur, t = (u, v) => [u[0] + (v[0] - u[0]) * 2 / 3, u[1] + (v[1] - u[1]) * 2 / 3]; this.C(t(o, q), t(e, q), e); }
    else if (n === 'rect') { const [x, y, w, h] = a; this.M(p(x, y)); this.L(p(x + w, y)); this.L(p(x + w, y + h)); this.L(p(x, y + h)); this.Z(); prim('rect', x, y, w, h); }
    else if (n === 'roundRect') {
      const [x, y, w, h] = a, q = [].concat(a[4] ?? 0).map(v => typeof v === 'object' ? v.x : v), l = Math.min(Math.abs(w), Math.abs(h)) / 2, r = (q.length === 1 ? [q[0], q[0], q[0], q[0]] : q.length === 2 ? [q[0], q[1], q[0], q[1]] : q.length === 3 ? [q[0], q[1], q[2], q[1]] : q).map(v => Math.min(v, l)), H = Math.PI / 2;
      this.M(p(x + r[0], y)); this.L(p(x + w - r[1], y)); if (r[1]) oval(x + w - r[1], y + r[1], r[1], r[1], 0, -H, 0); this.L(p(x + w, y + h - r[2])); if (r[2]) oval(x + w - r[2], y + h - r[2], r[2], r[2], 0, 0, H);
      this.L(p(x + r[3], y + h)); if (r[3]) oval(x + r[3], y + h - r[3], r[3], r[3], 0, H, 2 * H); this.L(p(x, y + r[0])); if (r[0]) oval(x + r[0], y + r[0], r[0], r[0], 0, 2 * H, 3 * H); this.Z(); if (r.every(v => v === r[0])) prim('round', x, y, w, h, r[0]);
    } else if (n === 'arc') oval(a[0], a[1], a[2], a[2], 0, a[3], a[4], a[5]);
    else if (n === 'ellipse') oval(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]);
    else if (n === 'arcTo') {
      const v = new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]).inverse(), [x1, y1, x2, y2, r] = a; if (!this.cur) this.M(p(x1, y1));
      const o = [v.a * this.cur[0] + v.c * this.cur[1] + v.e, v.b * this.cur[0] + v.d * this.cur[1] + v.f], u = [o[0] - x1, o[1] - y1], w = [x2 - x1, y2 - y1], lu = Math.hypot(...u), lw = Math.hypot(...w), cr = u[0] * w[1] - u[1] * w[0];
      if (!r || !lu || !lw || near(cr, 0, 1e-9)) return this.L(p(x1, y1));
      const half = Math.acos((u[0] * w[0] + u[1] * w[1]) / lu / lw) / 2, t = r / Math.tan(half), A = [x1 + u[0] / lu * t, y1 + u[1] / lu * t], B = [x1 + w[0] / lw * t, y1 + w[1] / lw * t], b = [u[0] / lu + w[0] / lw, u[1] / lu + w[1] / lw], lb = Math.hypot(...b), e = r / Math.sin(half), c = [x1 + b[0] / lb * e, y1 + b[1] / lb * e];
      oval(c[0], c[1], r, r, 0, Math.atan2(A[1] - c[1], A[0] - c[0]), Math.atan2(B[1] - c[1], B[0] - c[0]), cr > 0);
    }
  }
  join(t, m) {                                                                 // appends another path, transformed by m
    const p = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f], first = !this.n;
    for (const [c, ...v] of t.s) { const q = []; for (let i = 0; i < v.length; i += 2) q.push(p(v[i], v[i + 1])); if (c === 'M') this.M(q[0]); else if (c === 'L') this.L(q[0]); else if (c === 'C') this.C(...q); else this.Z(); }
    this.n += t.n; this.prim = first && t.prim && near(m.a, 1, 1e-9) && near(m.d, 1, 1e-9) && near(m.b, 0, 1e-9) && near(m.c, 0, 1e-9) ? {...t.prim, x: t.prim.x + m.e, y: t.prim.y + m.f} : null;
  }
}
const cubic = (x, y, s, t) => { const q = 1 - t, a = q * q * q, b = 3 * q * q * t, c = 3 * q * t * t, d = t * t * t; return [a * x + b * s[1] + c * s[3] + d * s[5], a * y + b * s[2] + c * s[4] + d * s[6]]; };
export function boxOf(S) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, u = 0, v = 0; const at = ([x, y]) => { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
  for (const s of S) { if (s[0] === 'Z') continue; if (s[0] === 'C') for (let t = .125; t < 1; t += .125) at(cubic(u, v, s, t)); u = s[s.length - 2]; v = s[s.length - 1]; at([u, v]); }
  return [x0, y0, x1, y1];
}
export const lines = S => {                                                    // → polylines [{P: [[x, y], …], z: closed}]
  const out = []; let c = null;
  for (const s of S) {
    if (s[0] === 'M') out.push(c = {P: [[s[1], s[2]]], z: false});
    else if (s[0] === 'Z') { c.z = true; out.push(c = {P: [c.P[0]], z: false}); }
    else if (s[0] === 'L') c.P.push([s[1], s[2]]); else { const [x, y] = c.P[c.P.length - 1]; for (let i = 1; i <= 12; i++) c.P.push(cubic(x, y, s, i / 12)); }
  }
  return out.filter(q => q.P.length > 1);
};
const segs = L => L.flatMap(({P, z}) => [...P.map((p, i) => [i ? 'L' : 'M', ...p]), ...(z ? [['Z']] : [])]);
export function cutLine(S, [x0, y0, x1, y1]) {                                 // the part of a line inside a rectangle
  const out = [];
  for (const {P, z} of lines(S)) {
    let c = null; const Q = z ? [...P, P[0]] : P;
    for (let i = 1; i < Q.length; i++) {
      const [ax, ay] = Q[i - 1], [bx, by] = Q[i], dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1, ok = true;
      for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (!p) { if (q < 0) ok = false; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p); }
      if (!ok || t0 > t1) { c = null; continue; }
      if (!c || t0 > 0) out.push(c = {P: [[ax + t0 * dx, ay + t0 * dy]], z: false});
      c.P.push([ax + t1 * dx, ay + t1 * dy]); if (t1 < 1) c = null;
    }
  }
  return segs(out);
}
export function cutArea(S, [x0, y0, x1, y1]) {                                 // the part of an area inside a rectangle
  const out = [];
  for (const {P} of lines(S)) {
    let Q = P;
    for (const [i, v, s] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
      const N = []; for (let k = 0; k < Q.length; k++) { const a = Q[k], b = Q[(k + 1) % Q.length], u = (a[i] - v) * s >= 0, w = (b[i] - v) * s >= 0; if (u) N.push(a); if (u !== w) { const t = (v - a[i]) / (b[i] - a[i]); N.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); } }
      Q = N; if (!Q.length) break;
    }
    if (Q.length > 2) out.push({P: Q, z: true});
  }
  return segs(out);
}
function asRect(t) {
  if (t.prim && t.prim.k === 'rect') { const p = t.prim; return [p.x, p.y, p.x + p.w, p.y + p.h]; }
  const F = lines(t.s); if (F.length !== 1) return null; const P = F[0].P.filter((p, i, a) => !i || !near(p[0], a[0][0]) || !near(p[1], a[0][1]));
  return P.length === 4 && P.every((p, i) => { const q = P[(i + 1) % 4]; return near(p[0], q[0]) !== near(p[1], q[1]); }) ? boxOf(t.s) : null;
}

// ---------- writing down ----------
const r1 = v => Math.round(v * 2) / 2, hit = (a, b) => a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3], within = (a, b, e = 1.5) => a[0] >= b[0] - e && a[1] >= b[1] - e && a[2] <= b[2] + e && a[3] <= b[3] + e;
const keyOf = (S, b) => hash(S.map(s => s[0] + s.slice(1).map((v, i) => r1(v - b[i % 2]))).join(' '));
export const css = c => { const m = /^#([0-9a-f]{6})$/i.exec(c); if (m) return [m[1].toUpperCase(), 1]; const q = /^rgba?\(([\d.]+), ?([\d.]+), ?([\d.]+)(?:, ?([\d.]+))?\)$/.exec(c); return q ? [q.slice(1, 4).map(v => Math.round(+v).toString(16).padStart(2, '0')).join('').toUpperCase(), q[4] == null ? 1 : +q[4]] : null; };
const describe = s => typeof s === 'string' ? s : GR.has(s) ? 'g' + GR.get(s).join(';') : 'g?' + idOf(s);
const mat = () => { if (R.stale) { const m = O.getTransform.call(R.g); R.m = {a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f}; R.stale = false; } return R.m; };
const special = g => (g.filter && g.filter !== 'none') || (g.shadowColor && !/, 0\)$/.test(g.shadowColor) && (g.shadowBlur || g.shadowOffsetX || g.shadowOffsetY));
const clips = () => R.stack.flat(), moved = (t, m) => { const q = new Trail(); q.join(t, m); return q; };
const STATE = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'globalAlpha', 'font', 'textAlign', 'textBaseline', 'filter', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY'];
const path2d = S => { const p = new Path2D(); for (const [c, ...v] of S) c === 'M' ? p.moveTo(...v) : c === 'L' ? p.lineTo(...v) : c === 'C' ? p.bezierCurveTo(...v) : p.closePath(); return p; };
const fontPx = g => parseFloat((/([\d.]+)px/.exec(g.font) || [0, 16])[1]);

function put(it) {
  const b = it.box; if (!(it.a > .02) || !(b[2] >= b[0]) || !hit([b[0] - .1, b[1] - .1, b[2] + .1, b[3] + .1], [0, 0, 1920, 1080])) return null;
  R.out.push(it); return it;
}
// Something PowerPoint has no object for: draw(q, m) paints it in the units the scene used (m = its transform). S = its outline, for the key.
function raster(what, box, draw, S = null) {
  const g = R.g, st = {}, m = {...mat()}, dash = O.getLineDash.call(g), C = clips(), a = g.globalAlpha; for (const k of STATE) st[k] = g[k]; st.globalAlpha = 1;
  const pad = 2 + (special(g) ? g.shadowBlur * 2 + Math.abs(g.shadowOffsetX) + Math.abs(g.shadowOffsetY) + (/blur\(([\d.]+)/.exec(g.filter) || [0, 0])[1] * 3 : 0); let b = box ? [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad] : [0, 0, 1920, 1080];
  for (const c of C) if (c.box) b = [Math.max(b[0], c.box[0]), Math.max(b[1], c.box[1]), Math.min(b[2], c.box[2]), Math.min(b[3], c.box[3])];
  b = [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(1920, b[2]), Math.min(1080, b[3])]; if (b[2] <= b[0] || b[3] <= b[1]) return;
  const key = 'r' + hash([what, describe(st.fillStyle), describe(st.strokeStyle), st.lineWidth, dash, st.filter, st.shadowBlur, S ? keyOf(S, b) : '', C.map(c => c.id).join()].join('|'));
  put({t: 'ras', key, a, box: b, paint(q) {                                    // q: a canvas whose transform maps stage units to its pixels
    q.save(); const base = q.getTransform(); for (const c of C) q.clip(c.t ? path2d(c.t.s) : c.raw, c.rule);
    Object.assign(q, st); q.setLineDash(dash); q.setTransform(base.multiply(new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]))); draw(q, m); q.restore();
  }});
}
function shape(t, mode, rule, raw) {                                           // t: Trail, or null for a Path2D that was made elsewhere (raw)
  if (t && !t.s.length) return;
  const g = R.g, style = mode === 'fill' ? g.fillStyle : g.strokeStyle, m = mat(), lw = g.lineWidth * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), col = typeof style === 'string' ? css(style) : null; if (col && !col[1]) return;
  const slow = S => {
    let b = null; if (S) { b = boxOf(S); if (mode === 'stroke') b = [b[0] - lw, b[1] - lw, b[2] + lw, b[3] + lw]; }
    raster(mode + rule, b, (q, m) => { let p = raw; if (S) { p = new Path2D(); p.addPath(path2d(S), new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]).inverse()); } mode === 'fill' ? q.fill(p, rule) : q.stroke(p); }, S);
  };
  if (!t || !col || special(g)) return slow(t && [...t.s]);
  let S = t.s, prim = t.prim, b = boxOf(S);
  for (const c of clips()) {
    if (c.box && !hit([b[0] - .01, b[1] - .01, b[2] + .01, b[3] + .01], c.box)) return;
    if (!c.rect) return slow([...t.s]); if (within(b, c.rect)) continue;
    S = mode === 'fill' ? cutArea(S, c.rect) : cutLine(S, c.rect); prim = null; if (!S.length) return; b = boxOf(S);
  }
  if (mode === 'fill' && (b[2] - b[0] < .05 || b[3] - b[1] < .05)) return;
  const last = R.out[R.out.length - 1], a = g.globalAlpha, line = mode === 'stroke' ? {c: col[0], a: col[1], w: lw, dash: O.getLineDash.call(g).map(v => v * lw / g.lineWidth), cap: g.lineCap, join: g.lineJoin} : null;
  const name = o => { o.key = 'p' + keyOf(o.S, o.box) + '|' + (o.fill ? o.fill.c + Math.round(o.fill.a * 100) + o.rule[0] : '') + '|' + (o.line ? [o.line.c, Math.round(o.line.a * 100), Math.round(o.line.w * 10), o.line.dash.map(r1), o.line.cap].join() : ''); };
  if (line && last && last.from === t && last.at === t.n && !last.line && S === t.s) {             // filled, then outlined: one shape
    const top = Math.max(a, last.a); last.fill.a *= last.a / top; line.a *= a / top; last.a = top; last.line = line; last.style += '+' + line.c; name(last); return;
  }
  const it = {t: 'path', S: S === t.s ? [...S] : S, prim, box: b, a, rule, fill: line ? null : {c: col[0], a: col[1]}, line, from: S === t.s ? t : null, at: t.n, style: mode + col[0] + (line ? Math.round(lw * 5) + '|' + line.dash.map(r1) : '')}; name(it); put(it);
}
const DY = new Map();                                                          // from the baseline in use to the alphabetic one, per font
function words(s, x, y) {
  const g = R.g, m = mat(), col = typeof g.fillStyle === 'string' ? css(g.fillStyle) : null, font = g.font, size = fontPx(g), kx = Math.hypot(m.a, m.b), ky = Math.hypot(m.c, m.d);
  s = String(s).replace(/[\t\n\r\f]/g, ' '); if (!s.trim() || (col && !col[1])) return;
  const id = font + g.textBaseline; let d = DY.get(id); if (d == null) { const was = g.textBaseline, u = O.measureText.call(g, 'x').actualBoundingBoxAscent; g.textBaseline = 'alphabetic'; d = O.measureText.call(g, 'x').actualBoundingBoxAscent - u; g.textBaseline = was; DY.set(id, d); }
  const w = O.measureText.call(g, s).width, al = {center: 'ctr', right: 'r', end: 'r'}[g.textAlign] || 'l', x0 = al === 'ctr' ? x - w / 2 : al === 'r' ? x - w : x, yb = y + d, P = [[x0, yb - size * .9], [x0 + w, yb - size * .9], [x0 + w, yb + size * .25], [x0, yb + size * .25]].map(([u, v]) => [m.a * u + m.c * v + m.e, m.b * u + m.d * v + m.f]);
  const box = [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))], slow = () => raster('t' + s + font + g.textAlign, box, q => q.fillText(s, x, y));
  if (!col || special(g) || Math.abs(kx - ky) > .02 * kx || m.a * m.d - m.b * m.c <= 0) return slow();
  for (const c of clips()) if (c.box && !within(box, c.box, size * .3)) { if (hit(box, c.box)) slow(); return; }
  const wt = /\bbold\b/.test(font) ? 700 : +(/\b([1-9]00)\b/.exec(font.split('px')[0]) || [0, 400])[1], fam = font.replace(/^.*?px\s+/, ''), rot = Math.atan2(m.b, m.a), sz = size * kx, bold = wt >= 600;
  put({t: 'text', s, key: ['t', s, r1(sz), bold, fam, g.fillStyle, al, rot.toFixed(3)].join('|'), a: g.globalAlpha, box, ax: m.a * x + m.c * yb + m.e, ay: m.b * x + m.d * yb + m.f, w: w * kx, size: sz, bold, it: /\bitalic\b/.test(font), fam, c: col[0], ca: col[1], al, rot});
}
function picture(im, r) {
  const g = R.g, m = mat(), nw = im.naturalWidth || im.videoWidth || im.displayWidth || im.width, nh = im.naturalHeight || im.videoHeight || im.displayHeight || im.height, file = im instanceof HTMLImageElement; if (!nw || !nh || (file && !im.complete)) return;
  let [sx, sy, sw, sh, x, y, w, h] = r.length >= 8 ? r : [0, 0, nw, nh, r[0], r[1], r[2] ?? nw, r[3] ?? nh]; const p = (u, v) => [m.a * u + m.c * v + m.e, m.b * u + m.d * v + m.f];
  if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } if (!w || !h) return;
  if (sx < 0 || sy < 0 || sx + sw > nw || sy + sh > nh) {                      // a canvas leaves out what lies outside of the picture
    const u0 = Math.max(0, sx), v0 = Math.max(0, sy), u1 = Math.min(nw, sx + sw), v1 = Math.min(nh, sy + sh), kx = w / sw, ky = h / sh; if (u1 <= u0 || v1 <= v0) return;
    x += (u0 - sx) * kx; y += (v0 - sy) * ky; w = (u1 - u0) * kx; h = (v1 - v0) * ky; [sx, sy, sw, sh] = [u0, v0, u1 - u0, v1 - v0];
  }
  const P = [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)], box = [Math.min(...P.map(q => q[0])), Math.min(...P.map(q => q[1])), Math.max(...P.map(q => q[0])), Math.max(...P.map(q => q[1]))];
  let src = file ? im.src : null, copy = im;
  if (!file) {                                                                 // a canvas or video: what it shows now
    const small = document.createElement('canvas'); copy = document.createElement('canvas'); copy.width = nw; copy.height = nh; copy.getContext('2d').drawImage(im, 0, 0, nw, nh);
    small.width = small.height = 64; const u = small.getContext('2d', {willReadFrequently: true}); u.drawImage(copy, 0, 0, 64, 64); src = 'canvas:' + hash(u.getImageData(0, 0, 64, 64).data.join());
  }
  const [cx, cy, cw, ch] = [sx, sy, sw, sh], slow = () => raster('i' + hash(src) + [cx, cy, cw, ch].map(r1), P && [Math.min(...P.map(q => q[0])), Math.min(...P.map(q => q[1])), Math.max(...P.map(q => q[0])), Math.max(...P.map(q => q[1]))], q => q.drawImage(copy, cx, cy, cw, ch, x, y, w, h));
  if (special(g) || !near(m.b, 0, 1e-6) || !near(m.c, 0, 1e-6) || m.a <= 0 || m.d <= 0) return slow();
  const svg = file && im.src.startsWith('data:image/svg');
  for (const c of clips()) {
    if (c.box && !hit(box, c.box)) return; if (!c.rect) return slow(); if (within(box, c.rect)) continue; if (svg) return slow();
    const kx = sw / (box[2] - box[0]), ky = sh / (box[3] - box[1]), b = [Math.max(box[0], c.rect[0]), Math.max(box[1], c.rect[1]), Math.min(box[2], c.rect[2]), Math.min(box[3], c.rect[3])];
    sx += (b[0] - box[0]) * kx; sy += (b[1] - box[1]) * ky; sw = (b[2] - b[0]) * kx; sh = (b[3] - b[1]) * ky; box.splice(0, 4, ...b);
  }
  put({t: svg ? 'math' : 'img', im: copy, src, crop: [sx / nw, sy / nh, sw / nw, sh / nh], nw, nh, alt: im.alt || '', key: (svg ? 'm' : 'i') + hash(src) + '|' + [box[2] - box[0], box[3] - box[1], ...(svg ? [] : [sx, sy, sw, sh])].map(r1), a: g.globalAlpha, box});
}

// ---------- the replaced methods ----------
const own = a => a[0] instanceof Path2D ? {raw: a[0], t: P2.has(a[0]) ? moved(P2.get(a[0]), mat()) : null, rule: a[1]} : {raw: null, t: R.path, rule: a[0]};
const rectTrail = a => { const t = new Trail(); t.add('rect', a, mat()); return t; };
const hooks = {
  save() { R.stack.push([]); O.save.call(R.g); }, restore() { if (R.stack.length > 1) R.stack.pop(); R.stale = true; O.restore.call(R.g); },
  beginPath() { R.path = new Trail(); },
  clip(a) {
    const {raw, t: q, rule = 'nonzero'} = own(a), t = q && {s: [...q.s], prim: q.prim};
    R.stack[R.stack.length - 1].push({t, raw, rule, box: t ? t.s.length ? boxOf(t.s) : [0, 0, 0, 0] : null, rect: t && asRect(t), id: t ? keyOf(t.s, [0, 0]) : 'p' + idOf(raw)});
  },
  fill(a) { const {raw, t, rule = 'nonzero'} = own(a); shape(t, 'fill', rule, raw); }, stroke(a) { const {raw, t} = own(a); shape(t, 'stroke', 'nonzero', raw); },
  fillRect(a) { shape(rectTrail(a), 'fill', 'nonzero'); }, strokeRect(a) { shape(rectTrail(a), 'stroke', 'nonzero'); },
  clearRect() { if (R.out.length) R.odd = true; }, putImageData() { R.odd = true; },
  fillText(a) { words(...a); },
  strokeText(a) { const g = R.g, w = O.measureText.call(g, String(a[0])).width, z = fontPx(g), x = g.textAlign === 'center' ? a[1] - w / 2 : g.textAlign === 'right' ? a[1] - w : a[1]; raster('T' + a[0] + g.font, boxOf(rectTrail([x, a[2] - z * 1.1, w, z * 1.6]).s), q => q.strokeText(...a)); },
  drawImage(a) { picture(a[0], a.slice(1)); },
};
for (const n of PATH) hooks[n] = a => R.path.add(n, a, mat());
for (const n of TURN) hooks[n] = a => { R.stale = true; return O[n].apply(R.g, a); };

// → {items, odd}; odd = the page uses something that cannot be recorded (blend modes, putImageData): take a picture of the whole page
export function trace(g, fn) {
  const L = {createLinearGradient: 'l', createRadialGradient: 'r', createConicGradient: 'c'}, was = {}, wp = {}, stop = GP.addColorStop;
  for (const n of ['measureText', 'getTransform', 'getLineDash', ...Object.keys(hooks), ...Object.keys(L)]) was[n] = C2[n]; for (const n of [...PATH, 'addPath']) wp[n] = PP[n]; O = was; OP = wp;
  for (const n in hooks) if (was[n]) C2[n] = function (...a) { if (!R || this !== R.g) return was[n].apply(this, a); if (/^(fill|stroke|draw)/.test(n) && this.globalCompositeOperation !== 'source-over') R.odd = true; return hooks[n](a); };
  for (const n in L) if (was[n]) C2[n] = function (...a) { const q = was[n].apply(this, a); GR.set(q, [L[n] + a.map(r1)]); return q; };
  GP.addColorStop = function (...a) { if (GR.has(this)) GR.get(this).push(a.join()); return stop.apply(this, a); };
  for (const n of [...PATH, 'addPath']) PP[n] = function (...a) { let t = P2.get(this); if (!t) P2.set(this, t = new Trail()); if (n !== 'addPath') t.add(n, a, I); else if (P2.has(a[0])) t.join(P2.get(a[0]), a[1] || I); return OP[n].apply(this, a); };
  R = {g, out: [], stack: [[]], path: new Trail(), stale: true, odd: false};
  try { fn(); return {items: R.out, odd: R.odd}; } finally { Object.assign(C2, was); Object.assign(PP, wp); GP.addColorStop = stop; R = null; }
}
