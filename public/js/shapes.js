// Shapes: whatever a scene draws straight on the canvas (axes, curves, bars, boxes, arrows, dots …).
// They have no text to be recognised by, so a shape is recognised by what its first stroke or fill looks like: operation,
// colour, line width, size and place. Everything painted between one g.save() and its g.restore() is one shape (an axis
// with its grid, an arrow with its head); outside of save / restore every paint call is a shape of its own.
//   edit = {id, kind: 'shape', s: signature, hide, dx, dy, sx, sy, ln, lw}
//   sx, sy = stretched, measured from its first point; lines keep their width and round corners their radius. ln = a straight line or an arrow
//   with another length and direction (see setLine). lw = its lines are this many times as thick.
//   signature = {o: operation, c: [colours] | null, l: line width, t: [[x, y], …] path of its first point (null = a jump), w: [min, max],
//                h: [min, max], p: [from, to] progress}; instead of t: r = region [x0, y0, x1, y1] of a swarm of moving dots,
//                q = [x, y, x, y, …] many equal dots that were changed in one go
// Cost for viewers: nothing on pages without edits; on edited pages one comparison per shape and edit.

const C2 = globalThis.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype, ID = {a: 1, b: 0, c: 0, d: 1, e: 0, f: 0};
const sameM = (p, q) => p === q || (p.a === q.a && p.b === q.b && p.c === q.c && p.d === q.d && p.e === q.e && p.f === q.f);
const PATH = ['moveTo', 'lineTo', 'closePath', 'rect', 'roundRect', 'arc', 'arcTo', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo'];
const TURN = ['translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform'];

// path commands → lines in stage units: {subs: [[[x, y], …], …], box, at}
export function flatten(runs, unit = 1) {
  const subs = []; let cur = null, box = [1e9, 1e9, -1e9, -1e9], at = null;
  for (const {m, c} of runs) {
    const pt = (x, y) => { const q = [(m.a * x + m.c * y + m.e) / unit, (m.b * x + m.d * y + m.f) / unit]; if (q[0] < box[0]) box[0] = q[0]; if (q[1] < box[1]) box[1] = q[1]; if (q[0] > box[2]) box[2] = q[0]; if (q[1] > box[3]) box[3] = q[1]; return q; };
    const start = q => { subs.push(cur = [q]); at = at || q; }, to = q => { if (cur) cur.push(q); else start(q); };
    const curve = (n, f) => { for (let i = 1; i <= n; i++) to(pt(...f(i / n))); };
    let lx = 0, ly = 0;
    for (const [n, a] of c) {
      if (n === 'moveTo') start(pt(a[0], a[1]));
      else if (n === 'lineTo') to(pt(a[0], a[1]));
      else if (n === 'closePath') { if (cur) cur.push(cur[0]); continue; }
      else if (n === 'rect' || n === 'roundRect') { const [x, y, w, h] = a; start(pt(x, y)); cur.push(pt(x + w, y), pt(x + w, y + h), pt(x, y + h), cur[0]); cur = null; }
      else if (n === 'arc' || n === 'ellipse') {
        const e = n === 'ellipse', [x, y] = a, rx = a[2], ry = e ? a[3] : rx, rot = e ? a[4] : 0, a0 = e ? a[5] : a[3]; let d = (e ? a[6] : a[4]) - a0; const ccw = e ? a[7] : a[5], full = Math.PI * 2;
        if (Math.abs(d) >= full) d = full; else if (ccw && d > 0) d -= full; else if (!ccw && d < 0) d += full;
        const k = Math.max(4, Math.ceil(Math.abs(d) / .4)), on = t => { const u = rx * Math.cos(a0 + d * t), v = ry * Math.sin(a0 + d * t); return [x + u * Math.cos(rot) - v * Math.sin(rot), y + u * Math.sin(rot) + v * Math.cos(rot)]; };
        if (!at) at = [(m.a * x + m.c * y + m.e) / unit, (m.b * x + m.d * y + m.f) / unit];                  // a circle is placed by its centre
        to(pt(...on(0))); curve(k, on);
      } else if (n === 'arcTo') { to(pt(a[0], a[1])); to(pt(a[2], a[3])); }
      else if (n === 'quadraticCurveTo') { const x0 = lx, y0 = ly; curve(8, t => [0, 1].map(i => (1 - t) ** 2 * [x0, y0][i] + 2 * t * (1 - t) * a[i] + t * t * a[i + 2])); }
      else if (n === 'bezierCurveTo') { const x0 = lx, y0 = ly; curve(12, t => [0, 1].map(i => (1 - t) ** 3 * [x0, y0][i] + 3 * t * (1 - t) ** 2 * a[i] + 3 * t * t * (1 - t) * a[i + 2] + t ** 3 * a[i + 4])); }
      if (a.length >= 2 && n !== 'arc' && n !== 'ellipse' && n !== 'rect' && n !== 'roundRect') [lx, ly] = a.slice(-2);
    }
  }
  return subs.length ? {subs, box, at} : null;
}

// ---------- a new form for a shape ----------
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div = (a, b) => { const q = b[0] * b[0] + b[1] * b[1] || 1; return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q]; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
// Where the parts of a line or an arrow from a to b go when it runs from A to B. → (points, main) → points: of the line itself (main) each end follows
// its own; a head goes with the end it is at, without being stretched. w = how much larger the heads get.
export function bend(a, b, A, B, w = 1) {
  const v = sub(b, a), V = sub(B, A), n = Math.hypot(...v), N = Math.hypot(...V), q = n && N ? div([V[0] / N, V[1] / N], [v[0] / n, v[1] / n]) : [1, 0], far = (L, p) => Math.min(...L.map(k => Math.hypot(...sub(k, p))));
  const go = (p, tip) => { const d = mul(sub(p, tip ? b : a), q), o = tip ? B : A; return [o[0] + d[0] * w, o[1] + d[1] * w]; };
  return (L, main) => { const tip = !main && far(L, b) < far(L, a); return L.map((p, i) => go(p, main ? i > 0 : tip)); };
}
// Is this a straight line, with or without heads? ink = [{fill, subs, dx, dy}] as in a hit. → {a, b, h, plain} or null: a, b = its two ends, the
// tips of the heads included; h = how far the heads stand out over the line itself at each end; plain = no heads. k = how much larger the heads were made
export function lineOf(ink, k = 1) {
  const first = ink && ink[0]; if (!first || first.fill || !first.subs.length || first.subs[0].length !== 2) return null;
  const on = (k, p) => [p[0] + k.dx, p[1] + k.dy], [a, b] = first.subs[0].map(p => on(first, p)), v = sub(b, a), n = Math.hypot(...v); if (n < 1) return null;
  const e = [v[0] / n, v[1] / n]; let h0 = 0, h1 = 0, more = 0;
  for (const i of ink) for (const L of i.subs) {
    if (L === first.subs[0]) continue; more++;
    const P = L.map(q => on(i, q)), at = P.map(p => { const [x, y] = sub(p, a); return [x * e[0] + y * e[1], Math.abs(y * e[0] - x * e[1])]; });      // along the line, away from it
    const tip = at.some(([u, w]) => w < 3 && u > n - 2), tail = at.some(([u, w]) => w < 3 && u < 2); if (!tip && !tail) return null;      // a head has a point on the line, at or beyond its end
    if (P.some(p => Math.hypot(...sub(p, tip ? b : a)) > 80 * k)) return null;
    for (const [u] of at) { h0 = Math.max(h0, tip ? 0 : -u); h1 = Math.max(h1, tip ? u - n : 0); }
  }
  return {a: [a[0] - e[0] * h0, a[1] - e[1] * h0], b: [b[0] + e[0] * h1, b[1] + e[1] * h1], h: [h0, h1], plain: !more};
}
// The edit that makes a line or an arrow, drawn by scenes.js from a0 to b0, run from A to B. Its length and direction are kept in proportion to
// what is drawn, so that one that grows or turns with the animation still does.
export function setLine(e, a0, b0, A, B, h) {
  const r = (v, k) => Math.round(v * k) / k; e.dx = r(A[0] - a0[0], 10); e.dy = r(A[1] - a0[1], 10); e.ln = {m: div(sub(B, A), sub(b0, a0)).map(v => r(v, 1e5)), h: h.map(v => r(v, 100))};
}
// where scenes.js draws the line that is seen from a to b with edit e (the reverse of setLine)
export function unLine(e, a, b) { const a0 = sub(a, [e && e.dx || 0, e && e.dy || 0]), v = e && e.ln ? div(sub(b, a), e.ln.m) : sub(b, a); return [a0, [a0[0] + v[0], a0[1] + v[1]]]; }
// how an edit changes the points of a shape; q = the geometry of its first paint call. → null: it is only moved; {line}: see bend; {to: point → point, box: [sx, sy, tx, ty]}
export function warpOf(e, q) {
  if (!e) return null; const dx = e.dx || 0, dy = e.dy || 0;
  if (e.ln) {
    const L = q.subs[0]; if (L.length !== 2) return null; const [a, b] = L, v = sub(b, a), n = Math.hypot(...v); if (!n) return null;
    const [h0, h1] = e.ln.h, u = [v[0] / n, v[1] / n], a0 = [a[0] - u[0] * h0, a[1] - u[1] * h0], b0 = [b[0] + u[0] * h1, b[1] + u[1] * h1], A = [a0[0] + dx, a0[1] + dy], V = mul(sub(b0, a0), e.ln.m);
    return {line: bend(a0, b0, A, [A[0] + V[0], A[1] + V[1]], e.lw || 1), box: null};
  }
  const sx = e.sx || 1, sy = e.sy || 1; if (sx === 1 && sy === 1) return null;
  const tx = q.at[0] * (1 - sx) + dx, ty = q.at[1] * (1 - sy) + dy; return {to: p => [p[0] * sx + tx, p[1] * sy + ty], box: [sx, sy, tx, ty]};
}
const around = subs => { const b = [1e9, 1e9, -1e9, -1e9]; for (const L of subs) for (const [x, y] of L) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } return b; };
// the box around a drawn shape as it is seen, without the width of its lines
export const frameBox = h => around(h.ink.flatMap(k => k.subs.map(L => k.dx || k.dy ? L.map(p => [p[0] + k.dx, p[1] + k.dy]) : L)));

// ---------- recognising ----------
const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / q)) : 0; return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
export const lineDist = (x, y, L) => { if (L.length === 1) return Math.hypot(x - L[0][0], y - L[0][1]); let r = 1e9; for (let i = 1; i < L.length; i++) if (L[i] && L[i - 1]) r = Math.min(r, segDist(x, y, L[i - 1], L[i])); return r; };
const SETS = new WeakMap(), inSet = (q, x, y) => {
  let s = SETS.get(q); if (!s) { s = new Set(); for (let i = 0; i < q.length; i += 2) s.add(q[i] * 8192 + q[i + 1]); SETS.set(q, s); }
  x = Math.round(x); y = Math.round(y); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (s.has((x + i) * 8192 + y + j)) return true; return false;
};
// f = {o, c, l, x, y, w, h}: the first paint call of a shape, as drawn by scenes.js
export function matches(s, f, p) {
  if (s.o !== f.o || (s.c && !s.c.includes(f.c)) || Math.abs(s.l - f.l) > Math.max(.6, s.l * .1)) return false;
  if (s.p && p != null && (p < s.p[0] || p > s.p[1])) return false;
  const tw = Math.max(5, s.w[1] * .08), th = Math.max(5, s.h[1] * .03);                                     // a box around a text is a little wider in another font
  if (f.w < s.w[0] - tw || f.w > s.w[1] + tw || f.h < s.h[0] - th || f.h > s.h[1] + th) return false;
  if (s.r) return f.x > s.r[0] && f.x < s.r[2] && f.y > s.r[1] && f.y < s.r[3];
  if (s.q) return inSet(s.q, f.x, f.y);
  if (lineDist(f.x, f.y, s.t) < (s.t.length > 1 ? 7 : 1.5)) return true;
  if (s.t.length > 1 || f.o !== 'f' || Math.abs(f.y - s.t[0][1]) > 5) return false;
  const wide = (s.w[0] + s.w[1]) / 2; return Math.abs(f.x + f.w / 2 - s.t[0][0] - wide / 2) < 5 || Math.abs(f.x + f.w - s.t[0][0] - wide) < 5;
}
const findShape = (ed, f, p) => { for (const e of ed) if (e.kind === 'shape' && matches(e.s, f, p)) return e; return null; };

// ---------- watching a canvas ----------
// Replaces the path, paint, clip and transform methods of this one context. Clipping is applied per paint call, so a shape
// that was moved takes its clip with it. `d` = the drawing helpers of engine.js (d.ed, d.hits, d.p, d.dry).
export function watch(g, d) {
  let on = false, unit = 1, m = ID, stale = true, runs = [], stack = [{clips: [], G: null}];
  const raw = n => C2[n], mat = () => { if (stale) { m = C2.getTransform.call(g); stale = false; } return m; };
  const top = () => stack[stack.length - 1], clips = () => { const a = []; for (const f of stack) a.push(...f.clips); return a; };
  // runs fn moved by (dx, dy) stage units, inside the clips of the scene
  function put(fn, dx = 0, dy = 0) {
    if (d.dry) return; const C = on ? clips() : []; if (!C.length && !dx && !dy) return fn();
    const t = mat(), ox = dx * unit, oy = dy * unit; raw('save').call(g);
    for (const c of C) { raw('setTransform').call(g, 1, 0, 0, 1, ox, oy); raw('clip').call(g, c.path, c.rule); }
    raw('setTransform').call(g, t.a, t.b, t.c, t.d, t.e + ox, t.f + oy); try { fn(); } finally { raw('restore').call(g); }
  }
  const trim = b => { b = [...b]; for (const c of clips()) if (c.box) { b[0] = Math.max(b[0], c.box[0]); b[1] = Math.max(b[1], c.box[1]); b[2] = Math.min(b[2], c.box[2]); b[3] = Math.min(b[3], c.box[3]); } return b; };
  const M = t => new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]);
  // the current path as a Path2D, in the units of transform `to`; S = stretched by this matrix (in canvas pixels)
  const path = (to, S = null, from = runs) => {
    const P = new Path2D(); let back = null;
    for (const r of from) {
      const same = !S && sameM(r.m, to), q = same ? P : new Path2D(); if (!same) back = back || M(to).inverse();
      for (const [n, a] of r.c) {
        if (S && n === 'roundRect' && !r.m.b && !r.m.c) {                       // round corners stay round
          const k = new Path2D(); k.roundRect(S.a * a[0] + ((S.a - 1) * r.m.e + S.e) / r.m.a, S.d * a[1] + ((S.d - 1) * r.m.f + S.f) / r.m.d, S.a * a[2], S.d * a[3], ...a.slice(4)); P.addPath(k, back.multiply(M(r.m)));
        } else q[n](...a);
      }
      if (!same) P.addPath(q, S ? back.multiply(S).multiply(M(r.m)) : back.multiply(M(r.m)));
    }
    return P;
  };
  // paints a shape in its new form W (warpOf); subs = a line or an arrow as it is now; c = the path as commands, null = something that is not a path: text, picture
  function form(W, subs, o, c, draw, rule) {
    if (d.dry) return; const t = mat(), line = /^[sq]$/.test(o), B = W.box, set = m => raw('setTransform').call(g, m.a, m.b, m.c, m.d, m.e, m.f), ink = P => line ? raw('stroke').call(g, P) : raw('fill').call(g, P, rule || 'nonzero'); raw('save').call(g);
    try {
      if (!B) {                                                                 // a line or an arrow
        const P = new Path2D(), dev = new Path2D(); for (const L of subs) { const z = L.length > 2 && L[0][0] === L[L.length - 1][0] && L[0][1] === L[L.length - 1][1]; (z ? L.slice(0, -1) : L).forEach(([x, y], i) => dev[i ? 'lineTo' : 'moveTo'](x * unit, y * unit)); if (z) dev.closePath(); }
        P.addPath(dev, M(t).inverse()); ink(P); return;
      }
      const S = new DOMMatrix([B[0], 0, 0, B[1], B[2] * unit, B[3] * unit]); for (const k of clips()) { set(S); raw('clip').call(g, k.path, k.rule); }
      if (c && (line || typeof g.fillStyle === 'string')) { set(t); ink(path(t, S, c)); } else { set(S.multiply(M(t))); draw(true); }      // a gradient is stretched along
    } finally { raw('restore').call(g); }
  }
  function paint(o, geo, draw, cmds = null, rule = null) {                      // draw(moved): the real paint call; cmds: its path as commands
    const f = top(), root = stack.length === 1; let G = root ? null : f.G, q = null; const first = !G;
    if (!G) {
      q = geo(); if (!q) return put(() => draw(false));                         // nothing to recognise it by: drawn as it is
      const col = /^[fr]$|^t/.test(o) ? g.fillStyle : g.strokeStyle, line = /^[sq]$/.test(o), mm = mat(), zoom = Math.hypot(mm.a, mm.b) / unit;
      const look = {o, c: typeof col === 'string' ? col : '*', l: line ? +(g.lineWidth * zoom).toFixed(2) : 0, x: q.at[0], y: q.at[1], w: q.box[2] - q.box[0], h: q.box[3] - q.box[1]};
      G = {look, e: d.ed ? findShape(d.ed, look, d.p) : null, hit: null}; G.W = warpOf(G.e, q); if (!root) f.G = G;
    }
    const e = G.e; if (e && e.hide) return;
    const dx = e && e.dx || 0, dy = e && e.dy || 0, line = /^[sq]$/.test(o), was = g.lineWidth, wide = line && e && e.lw ? was * e.lw : was; let W = G.W; if (W) { q = q || geo(); if (!q) W = null; }
    if (wide !== was) g.lineWidth = wide;
    const now = W && !W.box ? q.subs.map((L, i) => W.line(L, first && !i)) : null;
    if (W) form(W, now, o, cmds && cmds(), draw, rule); else put(() => draw(!!(dx || dy)), dx, dy);
    if (wide !== was) g.lineWidth = was;
    if (!d.hits) return;
    q = q || geo(); if (!q) return; const pad = line ? wide * Math.hypot(mat().a, mat().b) / unit / 2 : 0; let b = W && !W.box ? q.box : trim(W ? q.box : [q.box[0] - pad, q.box[1] - pad, q.box[2] + pad, q.box[3] + pad]), subs = q.subs;
    if (b[2] < b[0] || b[3] < b[1]) return;
    if (W) { subs = now || subs.map(L => L.map(W.to)); b = around(W.box ? [[W.to([b[0], b[1]]), W.to([b[2], b[3]])]] : subs); b = [b[0] - pad - dx, b[1] - pad - dy, b[2] + pad - dx, b[3] + pad - dy]; }
    let h = G.hit; if (!h) { h = G.hit = {kind: 'shape', src: o, look: G.look, e, at: [G.look.x, G.look.y], box: [1e9, 1e9, -1e9, -1e9], ink: [], n: 0, a: 0, scope: d.scope}; d.hits.push(h); }
    h.n++; h.a = Math.max(h.a, g.globalAlpha); h.box = [Math.min(h.box[0], b[0] + dx), Math.min(h.box[1], b[1] + dy), Math.max(h.box[2], b[2] + dx), Math.max(h.box[3], b[3] + dy)];
    if (!d.dry) h.ink.push({fill: !line, subs, dx: W ? 0 : dx, dy: W ? 0 : dy, pad});
  }
  const four = (x, y, w, h) => () => flatten([{m: mat(), c: [['rect', [x, y, w, h]]]}], unit), here = () => flatten(runs, unit), P2 = a => a instanceof Path2D;

  const wrap = (n, f) => { g[n] = (...a) => on ? f(a) : raw(n).apply(g, a); };
  g.save = () => { raw('save').call(g); if (on) stack.push({clips: [], G: null}); };
  g.restore = () => { raw('restore').call(g); stale = true; if (on && stack.length > 1) stack.pop(); };
  TURN.forEach(n => { g[n] = (...a) => { stale = true; return raw(n).apply(g, a); }; });
  g.beginPath = () => { runs = []; raw('beginPath').call(g); };
  PATH.forEach(n => wrap(n, a => { const t = mat(), r = runs[runs.length - 1]; if (r && sameM(r.m, t)) r.c.push([n, a]); else runs.push({m: t, c: [[n, a]]}); raw(n).apply(g, a); }));
  wrap('clip', a => {
    const p = P2(a[0]), dev = new Path2D(), t = mat(); let box = null; if (p) dev.addPath(a[0], new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f])); else { dev.addPath(path(ID)); const q = here(); box = q && q.box; }
    top().clips.push({path: dev, rule: (p ? a[1] : a[0]) || 'nonzero', box});
  });
  const ink = (n, o) => wrap(n, a => paint(o, P2(a[0]) ? () => null : here, moved => moved && !P2(a[0]) ? raw(n).call(g, path(mat()), ...a) : raw(n).apply(g, a), () => runs, a[0]));
  ink('fill', 'f'); ink('stroke', 's');
  wrap('fillRect', a => paint('r', four(...a), () => raw('fillRect').apply(g, a), () => [{m: mat(), c: [['rect', a]]}]));
  wrap('strokeRect', a => paint('q', four(...a), () => raw('strokeRect').apply(g, a), () => [{m: mat(), c: [['rect', a]]}]));
  for (const n of ['fillText', 'strokeText']) wrap(n, a => paint('t' + a[0], () => { const w = raw('measureText').call(g, a[0]).width, s = parseFloat((/([\d.]+)px/.exec(g.font) || [])[1]) || 16, x = g.textAlign === 'center' ? a[1] - w / 2 : g.textAlign === 'right' ? a[1] - w : a[1]; return four(x, a[2] - s * .7, w, s * 1.3)(); }, () => raw(n).apply(g, a)));
  return {
    put, unitOf: () => unit,
    begin(u) { unit = u; on = !!(d.hits || (d.ed && d.ed.length)); stale = true; runs = []; stack = [{clips: [], G: null}]; },       // before a page is drawn
    end() { on = false; stack = [{clips: [], G: null}]; },
    picture: (im, r, draw) => on ? paint('i', four(...(r.length === 8 ? r.slice(4) : r.length === 4 ? r : [r[0], r[1], im.naturalWidth || im.videoWidth || im.width || 0, im.naturalHeight || im.videoHeight || im.height || 0])), draw) : draw(),     // video, canvas, data: picture
  };
}

// ---------- picking (editor) ----------
// how far (x, y) is from the lines or the filled area of this shape: 0 = on it, Infinity = not near. Large filled areas only count near their edge, so that what is
// inside them can be framed with the mouse.
export function inkDist(h, x, y, tol = 9) {
  let r = Infinity;
  const big = (h.box[2] - h.box[0]) * (h.box[3] - h.box[1]) > 1920 * 1080 * .05;
  for (const {fill, subs, dx, dy, pad} of h.ink) {
    const u = x - dx, v = y - dy; let odd = false;
    for (const L of subs) {
      const q = Math.max(0, lineDist(u, v, L) - pad); if (q < tol && q < r) r = q;
      if (fill && !big) for (let i = 0, j = L.length - 1; i < L.length; j = i++) if (L[i][1] > v !== L[j][1] > v && u < (L[j][0] - L[i][0]) * (v - L[i][1]) / (L[j][1] - L[i][1]) + L[i][0]) odd = !odd;
    }
    if (odd) return 0;
  }
  return r;
}

// ---------- signature of a shape (editor) ----------
// sweep = [{p, H: [hits]}, …]: the page drawn at many moments in order; runs = index ranges [from, to) without a jump in time.
// The shape is followed through these moments, which tells what stays the same about it and what moves.
const cost = (a, b) => {
  const f = a.look, q = b.look; if (f.o !== q.o || Math.abs(f.l - q.l) > Math.max(.6, f.l * .15)) return 1e9;
  const da = Math.hypot(f.x - q.x, f.y - q.y), ds = Math.abs(f.w - q.w) + Math.abs(f.h - q.h), big = (f.w + f.h) * .05; if (da > Math.max(45, big) || ds > Math.max(da < 2 ? 170 : 60, big)) return 1e9;
  return da + ds * .3 + (f.c !== q.c ? 15 : 0) + (a.n !== b.n ? 5 : 0);
};
const nearest = (h, H) => { let best = null, c = 1e9; for (const q of H) if (q.kind === 'shape' && q.scope === h.scope) { const k = cost(h, q); if (k < c) { c = k; best = q; } } return best; };
// the same shape in another moment by the order of drawing, for what moves too far to be found by place
const twin = (h, H0, H) => { const like = q => q.kind === 'shape' && q.scope === h.scope && q.look.o === h.look.o && q.look.l === h.look.l && q.look.c === h.look.c, A = H0.filter(like), B = H.filter(like), i = A.indexOf(h); return i >= 0 && A.length === B.length ? B[i] : null; };
function follow(h, i, step, end, sweep, got) {
  let cur = h, at = sweep[i].H, miss = 0;
  for (i += step; i !== end && miss < 4; i += step) {
    const H = sweep[i].H; let q = nearest(cur, H); const back = q && nearest(q, at);
    if (!q || !(back === cur || !back || cost(q, back) >= cost(q, cur))) q = twin(cur, at, H);
    if (q) { got.push([i, q]); cur = q; at = H; miss = 0; } else miss++;
  }
}
// many equal small shapes that stay where they are (the points of a scatter plot): one signature for all, or null
export function dots(L, p, {sweep, runs}) {
  const F = L[0].look; if (L.length < 12 || F.w > 60 || F.h > 60 || !runs.length) return null;
  let k = 0; for (let i = runs[0][0]; i < runs[0][1]; i++) if (Math.abs(sweep[i].p - p) < Math.abs(sweep[k].p - p)) k = i;
  const there = new Set(sweep[k].H.filter(h => h.kind === 'shape').map(h => Math.round(h.look.x * 4) * 16384 + Math.round(h.look.y * 4))), still = L.filter(({look: f}) => there.has(Math.round(f.x * 4) * 16384 + Math.round(f.y * 4)));
  return still.length < L.length * .7 ? null : {o: F.o, c: [F.c], l: F.l, w: [F.w, F.w], h: [F.h, F.h], q: L.flatMap(({look: f}) => [Math.round(f.x), Math.round(f.y)])};
}
export function signature(hit, p, {sweep, runs}, now = null) {                     // now = all hits of the moment `hit` is from
  const got = [];
  const tries = runs.length > 1 ? [runs[0], runs.slice(1).sort((a, b) => Math.abs(sweep[a[0]].p - p) - Math.abs(sweep[b[0]].p - p))[0]] : runs;
  for (const [a, b] of tries) {                                                  // the whole page, then the clock at this step: start where the page looks like now, go both ways
    let k = a; for (let i = a; i < b; i++) if (Math.abs(sweep[i].p - p) < Math.abs(sweep[k].p - p)) k = i;
    for (const i of [k, k - 1, k + 1]) { const h = i >= a && i < b && ((now && twin(hit, now, sweep[i].H)) || nearest(hit, sweep[i].H)); if (h) { got.push([i, h]); follow(h, i, 1, b, sweep, got); follow(h, i, -1, a - 1, sweep, got); break; } }
  }
  const all = [hit, ...got.map(q => q[1])].map(h => h.look), F = hit.look, r1 = v => Math.round(v * 10) / 10, span = k => [r1(Math.min(...all.map(f => f[k]))), r1(Math.max(...all.map(f => f[k])))];
  const cs = [...new Set(all.map(f => f.c))], s = {o: F.o, l: F.l, w: span('w'), h: span('h')}; if (cs.length <= 4) s.c = cs;
  const [x0, x1] = span('x'), [y0, y1] = span('y'), moving = x1 - x0 > 5 || y1 - y0 > 5;
  // a swarm: many equal small things that move around, e.g. diffusing particles. They are one item.
  const alike = h => h.kind === 'shape' && h.scope === hit.scope && h.look.o === F.o && Math.abs(h.look.w - F.w) < 3 && Math.abs(h.look.h - F.h) < 3 && h.look.l === F.l;
  if (got.length && F.w < 60 && F.h < 60) {
    const i0 = got[0][0], crowd = sweep[i0].H.filter(alike), next = sweep[Math.min(i0 + 1, sweep.length - 1)].H.filter(alike);
    const still = crowd.filter(h => next.some(q => Math.hypot(h.look.x - q.look.x, h.look.y - q.look.y) < .01)).length;
    if (crowd.length >= 8 && still < crowd.length / 3) {
      const r = [1e9, 1e9, -1e9, -1e9], c = new Set(cs), near = (h, q) => Math.hypot(h.look.x - q.look.x, h.look.y - q.look.y) < Math.max(12, F.w);
      for (const [a, b] of runs) for (let i = a + 1; i < b && c.size < 6; i++) {                // particles that change colour on their way
        const A = sweep[i - 1].H.filter(alike), B = sweep[i].H.filter(alike); if (!A.some(h => !c.has(h.look.c)) && !B.some(h => !c.has(h.look.c))) continue;
        for (const h of A) { const q = B.filter(k => near(h, k)); if (q.length === 1 && c.has(h.look.c) !== c.has(q[0].look.c)) { c.add(h.look.c); c.add(q[0].look.c); } }
      }
      for (const f of sweep) for (const h of f.H) if (alike(h) && c.has(h.look.c)) { const {x, y} = h.look; r[0] = Math.min(r[0], x); r[1] = Math.min(r[1], y); r[2] = Math.max(r[2], x); r[3] = Math.max(r[3], y); }
      s.c = [...c]; s.r = [r[0] - 15, r[1] - 15, r[2] + 15, r[3] + 15].map(Math.round); return s;
    }
  }
  if (!moving) s.t = [[r1(F.x), r1(F.y)]];
  else {                                                                         // the way it goes, as few points as describe it within 3 units
    const pts = runs.flatMap(([a, b]) => { const L = got.filter(([i]) => i >= a && i < b).sort((u, v) => u[0] - v[0]).map(([, h]) => [h.look.x, h.look.y]); return L.length ? [L] : []; }).sort((a, b) => b.length - a.length), thin = (L, eps) => {
      if (L.length < 3) return L; let k = 0, far = 0; for (let i = 1; i < L.length - 1; i++) { const v = segDist(L[i][0], L[i][1], L[0], L[L.length - 1]); if (v > far) { far = v; k = i; } }
      return far < eps ? [L[0], L[L.length - 1]] : [...thin(L.slice(0, k + 1), eps).slice(0, -1), ...thin(L.slice(k), eps)];
    };
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > Math.max(60, (F.w + F.h) * .08); s.t = [];
    for (const all of pts) { const cut = []; all.forEach((q, i) => i && !far(q, all[i - 1]) ? cut[cut.length - 1].push(q) : cut.push([q])); for (const L of cut) if (!s.t.length || !L.every(q => lineDist(q[0], q[1], s.t) < 5)) s.t.push(...(s.t.length ? [null] : []), ...(L.length > 1 ? thin(L, 3) : [L[0], L[0]]).map(q => q.map(r1))); }
    s.t = s.t.length ? s.t.slice(0, 120) : [[r1(F.x), r1(F.y)]];
  }
  // something else on this page looks the same at another moment: keep the edit to the moments this one is there
  const mine = new Map(got.map(([i, h]) => [i, h])), ps = got.map(([i]) => sweep[i].p); ps.push(p); const a = Math.min(...ps), b = Math.max(...ps);
  if (sweep.some((f, i) => !mine.has(i) && (f.p < a - .002 || f.p > b + .002) && f.H.some(h => h.kind === 'shape' && h.scope === hit.scope && matches(s, h.look)))) s.p = [+(a - .003).toFixed(4), +(b + .003).toFixed(4)];
  return s;
}
