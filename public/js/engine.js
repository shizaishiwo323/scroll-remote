// Scroll-driven deck engine.
// Every narration sentence is a "step". The scroll position maps to (k, f): step index k and the
// fraction f through that step. A scene draws itself from its own progress p ∈ [0,1]
// (p = (step-in-scene + f) / steps-in-scene), so authors only think in "how far into this scene".
// The stage is always 16:9: a WebGL canvas (three.js) plus a 2D overlay drawn in 1920×1080 units.
import * as THREE from 'three';
import {RoomEnvironment} from '../vendor/RoomEnvironment.js';
import {buildView, blockRange, findEdit, editText, pick, L} from './doc.js';
import {watch} from './shapes.js';

export const W = 1920, H = 1080;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// colours of the stage come from the style sheet (--stage, --stage-ink, --stage-mark; see white.css), so that a theme never touches the scripts
const css = (n, or) => (typeof getComputedStyle === 'function' && getComputedStyle(document.documentElement).getPropertyValue(n).trim()) || or;
export const STAGE = {bg: css('--stage', '#05080D'), ink: css('--stage-ink', '#EEF2F8'), mark: css('--stage-mark', '#F2C14E')};
export const lerp = (a, b, k) => a + (b - a) * k;
export const ease = k => { k = clamp(k); return k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
export const ramp = (p, a, b) => clamp((p - a) / (b - a));   // 0 before a, 1 after b
const $ = id => document.getElementById(id);

// LaTeX on the stage needs MathJax (tex-svg) loaded by index.html; without it d.math draws nothing.
const MATH = new Map();
function mathImg(tex, color) {
  const key = color + '|' + tex; let e = MATH.get(key); if (e) return e;
  const MJ = window.MathJax; if (!MJ || !MJ.tex2svg) return null;          // not loaded yet: try again next frame
  e = {img: Object.assign(new Image(), {alt: tex}), w: 0, h: 0, ok: false};
  try {
    const svg = MJ.tex2svg(tex, {display: true}).querySelector('svg');
    e.w = parseFloat(svg.getAttribute('width')); e.h = parseFloat(svg.getAttribute('height'));   // in ex
    svg.setAttribute('width', e.w * 48 + 'px'); svg.setAttribute('height', e.h * 48 + 'px');
    let str = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, color);
    if (!/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(str)) str = str.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    e.img.onload = () => e.ok = true; e.img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
  } catch (err) { console.error('math', tex, err); }
  MATH.set(key, e); return e;
}

export function createDeck({scenes, i18n, doc}) {
  const QS = new URLSearchParams(location.search);
  const MODE = QS.has('s') || QS.has('screen') ? 'screen' : 'normal';
  if (MODE === 'screen') document.body.classList.add('screen');
  const CONTROL = MODE === 'normal' && !QS.has('k') && /^[A-Za-z0-9]{4,16}$/.test(QS.get('room') || '') && /^[A-Za-z0-9]{8,64}$/.test(QS.get('key') || '');      // the phone's control link: steers the screens, no editing
  if (CONTROL) document.body.classList.add('control');
  const LANGS = i18n.langs || ['en', 'zh'];      // i18n.langs: ['zh'] = a deck in one language
  let LANG = (() => { if (LANGS.length < 2) return LANGS[0]; const ok = v => LANGS.includes(v), q = QS.get('lang'); if (ok(q)) return q; try { const v = localStorage.getItem('sr-lang'); if (ok(v)) return v; } catch (e) {} return (navigator.language || '').startsWith('zh') ? 'zh' : 'en'; })();
  const T = o => L(o, LANG);
  const langCbs = [];

  // ---------- pages and steps: scenes.js + the edits made on the web (doc.js) ----------
  // VIEW = the pages shown, STEPS = all their narration steps. Both arrays keep their identity across rebuilds.
  const VIEW = [], STEPS = [], firstOf = [], stepsEl = $('steps'); let stepEls = [];
  function plan() {
    VIEW.splice(0, VIEW.length, ...buildView(scenes, doc)); STEPS.length = firstOf.length = 0;
    VIEW.forEach((v, vi) => { firstOf.push(STEPS.length); v.steps.forEach((s, i) => STEPS.push({...s, scene: vi, i})); });
  }
  plan();
  function buildSteps() {
    stepsEl.textContent = '';
    STEPS.forEach((st, k) => {
      const a = document.createElement('article'), v = VIEW[st.scene]; a.className = 'step'; a.dataset.k = k;
      if (st.i === 0) { const h = document.createElement('div'); h.className = 'chap'; h.id = 'ch' + (st.scene + 1); h.innerHTML = `<span class="n">${String(st.scene + 1).padStart(2, '0')}</span><h2></h2>`; a.appendChild(h); }
      a.appendChild(document.createElement('p'));
      const ln = !st.add && v.sc.links && v.sc.links[st.j];   // optional link under a step: links: {j: {href, text}}
      if (ln) { const l = document.createElement('a'); l.className = 'slink'; l.href = ln.href; a.appendChild(l); }
      stepsEl.appendChild(a);
    });
    stepEls = [...stepsEl.children];
  }
  buildSteps();

  // ---------- three.js ----------
  const stage = $('stage'), gl = $('gl'), ov = $('ov'), g = ov.getContext('2d');
  const R3 = new THREE.WebGLRenderer({canvas: gl, antialias: true, powerPreference: 'high-performance'});
  R3.toneMapping = THREE.ACESFilmicToneMapping; R3.outputColorSpace = THREE.SRGBColorSpace;
  const cam = new THREE.PerspectiveCamera(32, W / H, .05, 200);
  const S3 = new THREE.Scene(); S3.background = new THREE.Color(STAGE.bg);
  S3.environment = new THREE.PMREMGenerator(R3).fromScene(new RoomEnvironment(), .04).texture;
  S3.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b0e16, .55));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 3, 2.5); S3.add(key);
  const ctx3 = {THREE, scene: S3, renderer: R3, camera: cam};
  scenes.forEach(sc => { if (sc.setup) { sc.group = new THREE.Group(); sc.group.visible = false; S3.add(sc.group); sc.setup(sc.group, ctx3); } });

  // ---------- 2D overlay helpers (1920×1080 units) ----------
  // Every text / formula / picture goes through these functions, which is where edits are applied; shapes drawn straight
  // on d.g are watched by shapes.js. `d.ed` = the edits of the page being drawn; `d.hits` = null, or an array that
  // receives what was drawn and where (used by the editor); `d.p` = progress; `d.dry` = record only, paint nothing.
  const FONT = 'system-ui,"PingFang SC","Microsoft YaHei",sans-serif', C2 = CanvasRenderingContext2D.prototype;
  const rawDraw = function (...a) { return C2.drawImage.apply(this, a); }, rawText = function (...a) { return C2.fillText.apply(this, a); };      // looked up at each call: trace.js replaces them for a moment
  const srcOf = im => im instanceof HTMLImageElement && im.src && !im.src.startsWith('data:') ? im.src.replace(location.origin + location.pathname.replace(/[^/]*$/, ''), '') : null;
  const PAD = 24;                                                                // what is edited keeps this distance from the edge when it has to wrap
  // how far a box has to move to be on the stage (a box larger than the stage: to cover it)
  const inside = b => [[-b[0], W - b[2]], [-b[1], H - b[3]]].map(([p, q]) => clamp(0, Math.min(p, q), Math.max(p, q)));
  function wrap(g, s, w) {
    const out = [];
    for (const para of String(s).split('\n')) {
      let line = [], txt = '';                                                   // line = its words and characters
      for (const t of w > 0 ? para.match(/[\u2e80-\uffef]|\s+|[^\s\u2e80-\uffef]+/g) || [''] : [para]) {
        if (txt && g.measureText(txt + t).width > w) {
          const last = /^[，。、；：！？）》」』”’…,.;:!?)]/.test(t) && line.length > 1 ? line.pop() : '';      // a line does not begin with a closing mark
          out.push(line.join('')); line = last ? [last, t] : t.trimStart() ? [t] : [];
        } else line.push(t);
        txt = line.join('');
      }
      out.push(txt);
    }
    return out;
  }
  // lines, font size and box width of a text: `w` = chosen width or 0, `room` = space up to the edge of the stage. Wraps what does
  // not fit, at most as wide as the stage, and gets smaller when it would be higher than the stage. k = stage units per unit.
  const FITS = new Map();
  function fitText(g, s, font, size, w, room, lead, k = 1) {
    const id = [s, font(size), w, Math.round(room), k].join('|'); let r = FITS.get(id); if (r) { g.font = font(r.s); return r; }
    const most = (W - 2 * PAD) / k, high = (H - 2 * PAD) / k; let q = size, ls, box;
    for (;;) {
      g.font = font(q); const full = Math.max(...String(s).split('\n').map(t => g.measureText(t).width));
      box = w ? Math.min(w, most) : full <= room + PAD / k ? 0 : Math.min(full, most, Math.max(room, 480 / k)); ls = wrap(g, s, box + (box ? .5 : 0));
      if (ls.length * q * lead <= high || q < 12) break; q *= .94;
    }
    if (FITS.size > 300) FITS.clear(); r = {ls, s: q, w: box}; FITS.set(id, r); return r;
  }
  const lateId = (kind, src, at) => [kind, src, Math.round(at[0]), Math.round(at[1])].join('\u0001');
  function makeDraw(g) {
    let unit = 1;                                                              // canvas px per stage unit
    const at = (x, y) => { const m = g.getTransform(); return [(m.a * x + m.c * y + m.e) / unit, (m.b * x + m.d * y + m.f) / unit]; };
    const stageBox = b => { const P = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(p => at(...p)), X = P.map(p => p[0]), Y = P.map(p => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
    const hit = (kind, raw, e, x, y, b, a, o) => {                             // b = local box [x0, y0, x1, y1]; zoom = stage units per unit
      const m = g.getTransform(), q = stageBox(b), dx = o.dx ?? (e && e.dx || 0), dy = o.dy ?? (e && e.dy || 0);
      d.hits.push({kind, raw, src: String(T(raw)), e, at: at(x, y), box: [q[0] + dx, q[1] + dy, q[2] + dx, q[3] + dy], a, scope: d.scope, zoom: Math.hypot(m.a, m.b) / unit, flat: Math.abs(m.b) < 1e-6, ...o});
    };
    // paints a text or a formula. With d.late (deck.layer) those named in late.ids are left out, or painted after everything else when there is a late.run
    const put = (kind, raw, x, y, paint, dx, dy) => {
      const L = d.late; if (!L || !L.ids.has(lateId(kind, String(T(raw)), at(x, y)))) return w2.put(paint, dx, dy); if (!L.run) return;
      const m = g.getTransform(), st = {}; for (const k of ['font', 'fillStyle', 'textAlign', 'textBaseline', 'globalAlpha']) st[k] = g[k];
      L.run.push(() => { g.save(); g.setTransform(m.a, m.b, m.c, m.d, m.e + (dx || 0) * unit, m.f + (dy || 0) * unit); Object.assign(g, st); paint(); g.restore(); });
    };
    const d = {
      g, W, H, T, ed: null, hits: null, late: null, scope: null, p: null, dry: false, begin(u, p) { unit = u; d.p = p; w2.begin(u); }, end() { w2.end(); },
      text(s, x, y, o = {}) {
        const raw = s; let sz = o.s || 40, c = o.c || STAGE.ink, e = null; s = T(s);
        if (d.ed) { e = findEdit(d.ed, 'text', raw, () => at(x, y)); if (e) { if (e.hide) return; s = editText(e, raw, LANG); sz *= e.k || 1; c = e.c || c; } }
        const al = clamp(o.alpha ?? 1), font = q => `${o.w || 600} ${q}px ${o.f || FONT}`; let ls = [s], wide = 0, dx = 0, dy = 0;
        const boxAt = () => { const w = Math.max(wide, ...ls.map(t => g.measureText(t).width)), x0 = o.a === 'center' ? x - w / 2 : o.a === 'right' ? x - w : x, t = o.b === 'top' ? 0 : o.b === 'alphabetic' || o.b === 'bottom' ? -sz : -sz * .6; return [x0, y + t, x0 + w, y + t + sz * 1.2 + (ls.length - 1) * sz * 1.35]; };
        g.font = font(sz);
        if (e) {                                                               // an edited text stays on the stage: long lines wrap, and it is kept inside
          const m = g.getTransform(), k = Math.hypot(m.a, m.b) / unit, flat = Math.abs(m.b) < 1e-6; ls = String(s).split('\n'); dx = e.dx || 0; dy = e.dy || 0;
          if (flat && (e.w || e.text != null || e.k > 1)) {
            const ax = at(x, y)[0] + dx, room = o.a === 'center' ? 2 * Math.min(ax, W - ax) - 2 * PAD : o.a === 'right' ? ax - PAD : W - PAD - ax, f = fitText(g, s, font, sz, e.w ? e.w / k : 0, room / k, 1.35, k); ls = f.ls; sz = f.s; wide = f.w;
          }
          const q = stageBox(boxAt()), [ix, iy] = inside([q[0] + dx, q[1] + dy, q[2] + dx, q[3] + dy]); dx += ix; dy += iy;
        }
        g.fillStyle = c; g.textAlign = o.a || 'left'; g.textBaseline = o.b || 'middle'; g.globalAlpha = al;
        put('text', raw, x, y, () => ls.forEach((t, i) => rawText.call(g, t, Math.round(x), Math.round(y + i * sz * 1.35))), dx, dy); g.globalAlpha = 1;
        if (d.hits) hit('text', raw, e, x, y, boxAt(), al, {size: sz, color: c, al: o.a || 'left', wide, dx, dy, fw: o.w || 600, font: o.f, base: o.b || 'middle'});
      },
      width(s, w = 600, sz = 40) {
        const e = d.ed && findEdit(d.ed, 'text', s, () => [-1e4, -1e4]), t = e && !e.hide ? editText(e, s, LANG) : T(s); if (e && e.k) sz *= e.k;
        g.font = `${w} ${sz}px ${FONT}`; const n = Math.max(...String(t).split('\n').map(l => g.measureText(l).width)); return e ? Math.min(n, W - 2 * PAD - 60) : n;
      },
      // LaTeX on the stage: MathJax renders each formula once to a self-contained SVG image.
      // x, y = anchor; o.s = font size in px, o.a = left | center | right, o.c = colour. Returns the width drawn (0 until ready).
      math(tex, x, y, o = {}) {
        const raw = tex; let k = 1, c = o.c || STAGE.ink, e = null;
        if (d.ed) { e = findEdit(d.ed, 'math', raw, () => at(x, y)); if (e) { if (e.hide) return 0; tex = editText(e, raw, LANG); k = e.k || 1; c = e.c || c; } }
        const m = mathImg(tex, c); if (!m || !m.ok) return 0;
        if (e) k *= Math.min(1, (W - 2 * PAD) / (m.w * .442 * (o.s || 40) * k));
        const ex = .442 * (o.s || 40) * k, w = m.w * ex, h = m.h * ex, a = clamp(o.alpha ?? 1); if (a <= 0) return w;
        const y1 = y, x0 = o.a === 'center' ? x - w / 2 : o.a === 'right' ? x - w : x;
        let dx = e && e.dx || 0, dy = e && e.dy || 0; const b = [x0, y1 - h / 2, x0 + w, y1 + h / 2]; if (e) { const q = stageBox(b), [ix, iy] = inside([q[0] + dx, q[1] + dy, q[2] + dx, q[3] + dy]); dx += ix; dy += iy; }
        g.globalAlpha = a; put('math', raw, x, y, () => rawDraw.call(g, m.img, Math.round(x0), Math.round(y1 - h / 2), w, h), dx, dy); g.globalAlpha = 1;
        if (d.hits) hit('math', raw, e, x, y, b, a, {size: (o.s || 40) * k, color: c, dx, dy});
        return w;
      },
      mathW(tex, s = 40) { const e = d.ed && findEdit(d.ed, 'math', tex, () => [-1e4, -1e4]), m = mathImg(e ? editText(e, tex, LANG) : tex, STAGE.ink); return m && m.ok ? m.w * .442 * s * (e && e.k || 1) : 0; },
      toScreen(v3) { const p = v3.clone().project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; },
    };
    g.drawImage = (im, ...r) => {                                              // pictures from files are editable too
      const src = d.ed || d.hits ? srcOf(im) : null; if (src == null) return w2.picture(im, r, () => rawDraw.call(g, im, ...r));
      const j = r.length === 8 ? 4 : 0, x = r[j], y = r[j + 1], e = d.ed && findEdit(d.ed, 'img', src, () => at(x, y)); if (e && e.hide) return;
      if (e) { const k = e.k || 1; if (r.length === 2) r.push(im.naturalWidth, im.naturalHeight); r[j + 2] *= k; r[j + 3] *= k; }
      w2.put(() => rawDraw.call(g, im, ...r), e && e.dx, e && e.dy);
      if (d.hits) hit('img', src, e, x, y, [r[j], r[j + 1], r[j] + (r[j + 2] || im.naturalWidth), r[j + 1] + (r[j + 3] || im.naturalHeight)], g.globalAlpha, {});
    };
    const w2 = watch(g, d);
    return d;
  }
  const draw = makeDraw(g);

  // Stage items added on the web, drawn over the page: text | math | img | box | arrow | mask (covers what is below it).
  // They fade in at the start of their first step, but not while the page is edited or annotated (d.hits): the step has just been scrolled to, and they would be invisible.
  const PICS = new Map(), BG = STAGE.bg;
  const pic = src => { let im = PICS.get(src); if (!im) { im = new Image(); im.src = src; PICS.set(src, im); } return im; };
  function drawBlocks(d, v, i, f) {
    const list = v.ed.blocks; if (!list || !list.length) return; const g = d.g;
    for (const b of [...list.filter(b => b.type === 'mask'), ...list.filter(b => b.type !== 'mask')]) {
      const [i0, i1] = blockRange(b, v.steps); if (i < i0 || i > i1) continue;
      const still = !!d.hits, a = i === i0 && i0 > 0 && !still ? ease(ramp(f, 0, .18)) : 1; let box = [b.x, b.y, b.x + (b.w || 0), b.y + (b.h || 0)], ox = 0, oy = 0, wide = 0;
      const keep = () => { [ox, oy] = inside(box); g.translate(ox, oy); box = [box[0] + ox, box[1] + oy, box[2] + ox, box[3] + oy]; };       // nothing is drawn out of sight
      g.save(); g.globalAlpha = a; g.setLineDash([]); if (b.type === 'arrow') box = [Math.min(b.x, b.x + b.w), Math.min(b.y, b.y + b.h), Math.max(b.x, b.x + b.w), Math.max(b.y, b.y + b.h)]; if (b.type !== 'math' && b.type !== 'text') keep();
      if (b.type === 'mask') { g.fillStyle = b.c || BG; g.fillRect(b.x, b.y, b.w, b.h); }
      else if (b.type === 'box') { g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 14); g.fillStyle = b.c; g.globalAlpha = a * .1; g.fill(); g.globalAlpha = a; g.strokeStyle = b.c; g.lineWidth = 3 * (b.lw || 1); g.stroke(); }
      else if (b.type === 'arrow') {
        const x1 = b.x + b.w, y1 = b.y + b.h, t = Math.atan2(b.h, b.w), z = b.lw || 1, q = 24 * z; g.strokeStyle = g.fillStyle = b.c; g.lineWidth = 6 * z; g.lineCap = 'round';
        g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(x1 - Math.cos(t) * q * .7, y1 - Math.sin(t) * q * .7); g.stroke();
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - Math.cos(t - .45) * q, y1 - Math.sin(t - .45) * q); g.lineTo(x1 - Math.cos(t + .45) * q, y1 - Math.sin(t + .45) * q); g.fill();
        box = [box[0] - 12 * z, box[1] - 12 * z, box[2] + 12 * z, box[3] + 12 * z];
      } else if (b.type === 'img') {
        const show = (src, q) => { const im = pic(src); if (!im.complete || !im.naturalWidth) return false; const k = Math.min(b.w / im.naturalWidth, b.h / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k; g.globalAlpha = a * q; if (q > 0) rawDraw.call(g, im, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h); return true; };
        if (!b.pics) show(b.src, 1);
        else {                                                                 // a picture for each step: the new one fades in over the one before
          const of = j => { for (; j >= 0; j--) if (b.pics[v.steps[j].uid]) return b.pics[v.steps[j].uid]; return b.src; }, now = of(i), old = i > i0 ? of(i - 1) : now, q = old === now || still ? 1 : ease(ramp(f, 0, .18));
          Object.values(b.pics).forEach(pic); if (q < 1 || !show(now, 0)) show(old, 1); show(now, q);
        }
      } else if (b.type === 'math') {
        const m = mathImg(T(b.text), b.c || STAGE.ink), s = m && m.ok ? Math.min(.442 * (b.s || 48), (W - 2 * PAD) / m.w, (H - 2 * PAD) / m.h) : 0; box = [b.x, b.y, b.x + (s ? m.w * s : 120), b.y + (s ? m.h * s : 60)]; keep(); if (s) rawDraw.call(g, m.img, b.x, b.y, m.w * s, m.h * s);
      } else {
        const txt = T(b.text), f = fitText(g, txt, q => `${b.b ? 800 : b.fw || 500} ${q}px ${b.f || FONT}`, b.s || 40, b.w || 0, W - PAD - Math.max(b.x, PAD), 1.4), lh = f.s * 1.4, ls = f.ls; wide = f.w; g.fillStyle = b.c || STAGE.ink; g.textBaseline = 'middle'; g.textAlign = b.al || 'left';
        const w = wide || Math.max(40, ...ls.map(t => g.measureText(t).width)), ax = b.al === 'center' ? b.x + w / 2 : b.al === 'right' ? b.x + w : b.x;
        box = [b.x, b.y, b.x + w, b.y + lh * ls.length]; keep(); ls.forEach((t, n) => g.fillText(t, ax, b.y + lh * (n + .5)));
      }
      g.restore(); if (d.hits) d.hits.push({block: b.id, b, box, a: 1, ox, oy, wide});
    }
  }

  // ---------- scroll ↔ (k, f) ----------
  const isPhone = () => innerWidth <= 860;
  const mid = () => innerHeight * (isPhone() ? .62 : .5);
  function posFromScroll() {
    const m = mid();
    for (let k = 0; k < stepEls.length; k++) { const r = stepEls[k].getBoundingClientRect(); if (m < r.bottom || k === stepEls.length - 1) return m < r.top && k === 0 ? {k: 0, f: 0} : {k, f: clamp((m - r.top) / r.height)}; }
    return {k: 0, f: 0};
  }
  const stepTop = (k, f = .02) => { const r = stepEls[k].getBoundingClientRect(); return scrollY + r.top + r.height * f - mid(); };
  const scrollToPos = (k, f, smooth) => scrollTo({top: stepTop(k, f), behavior: smooth ? 'smooth' : 'instant'});

  // ---------- state ----------
  const U = {az: 0, el: 0, zoom: 1};           // user camera offsets (drag / pinch), synced to the screen
  const deck = {MODE, CONTROL, STEPS, VIEW, scenes, i18n, U, stage, draw, firstOf, get lang() { return LANG; }, T, posFromScroll, scrollToPos, stepTop,
    remotePos: null, followRemote: false, free: false, local: {k: 0, t0: -1}, onLang: cb => langCbs.push(cb), onFrames: [], onBuild: null, onPages: [],      // onPages: called when pages or their contents changed
    get doc() { return doc; }, get rev() { return doc && doc.rev || 0; }, get stepEls() { return stepEls; }};
  // show another edit document, staying on the same step. {dom: false} = only texts changed and the caller updates them itself.
  deck.setDoc = (next, {dom = true} = {}) => {
    const pos = MODE === 'normal' ? posFromScroll() : null, st = pos && STEPS[pos.k], uid = st && st.uid, key = st && VIEW[st.scene].key, top = scrollY < 40;
    doc = next; plan(); if (!dom) { for (const cb of deck.onPages) cb(); return; }
    buildSteps(); buildBar(); applyLang();
    if (pos && !top) {
      let k = STEPS.findIndex(s => s.uid === uid && VIEW[s.scene].key === key); if (k < 0) k = STEPS.findIndex(s => VIEW[s.scene].key === key); if (k < 0) k = Math.min(pos.k, STEPS.length - 1);
      snap = true; scrollToPos(k, pos.f);
    }
  };
  // run fn, which changes the layout, and stay on the same place of the same step
  deck.keepPos = fn => { const {k, f} = posFromScroll(), top = scrollY < 40; fn(); if (!top) { snap = true; scrollToPos(k, f); } };
  // what page `vi` draws in the course of time, without showing it (the editor tells by it what moves and what stays):
  // {sweep: [{p, H: hits}], runs: [[from, to), …]} — first through the whole page, then 12 s of clock in each step that moves with it
  let dummy = null;
  deck.sweep = vi => {
    const v = VIEW[vi], sc = v.sc, sweep = [], runs = []; if (!sc.draw) return {sweep, runs};
    if (!dummy) { const c = document.createElement('canvas'); c.width = c.height = 8; dummy = makeDraw(c.getContext('2d')); dummy.dry = true; }
    const n = sc.steps.length, N = clamp(n * 30, 90, 360), shot = (p, clk, dt) => {
      dummy.g.setTransform(1, 0, 0, 1, 0, 0); dummy.ed = null; dummy.hits = []; dummy.scope = v.key; dummy.begin(1, p);
      try { sc.draw(dummy, p, {clock: clk, dt, step: Math.min(n - 1, Math.floor(p * n))}); } catch (e) {} dummy.end(); sweep.push({p, H: dummy.hits});
    };
    for (let i = 0; i <= N; i++) shot(Math.min(i / N, .9999), clock, 0); runs.push([0, sweep.length]);
    const looks = () => JSON.stringify(sweep.pop().H.map(h => [h.look || h.src, h.at]));
    for (let j = 0; j < n; j++) {
      const a = sweep.length, p = (j + .6) / n, seen = [0, .7, 1.9].map(t => { shot(p, clock + t, .14); return looks(); }); if (seen[1] === seen[0] && seen[2] === seen[0]) continue;      // the clock moves nothing here
      for (let i = 0; i < 90; i++) shot(p, clock + i * .14, .14); runs.push([a, sweep.length]);
    }
    return {sweep, runs};
  };
  // the texts and formulas page `vi` draws in the course of its steps, as in scenes.js (edits not applied), for find and replace:
  // [{kind, raw, src, ats: [[x, y], …], p}] — one entry per source text, with the places it is drawn at and the progress it first shows at
  deck.scan = vi => {
    const v = VIEW[vi], sc = v.sc, out = new Map(); if (!sc.draw) return [];
    if (!dummy) { const c = document.createElement('canvas'); c.width = c.height = 8; dummy = makeDraw(c.getContext('2d')); dummy.dry = true; }
    const n = sc.steps.length, N = clamp(n * 6, 12, 72);
    for (let i = 0; i <= N; i++) {
      const p = Math.min(i / N, .9999); dummy.g.setTransform(1, 0, 0, 1, 0, 0); dummy.ed = null; dummy.hits = []; dummy.scope = v.key; dummy.begin(1, p);
      try { sc.draw(dummy, p, {clock, dt: 0, step: Math.min(n - 1, Math.floor(p * n))}); } catch (e) {} dummy.end();
      for (const h of dummy.hits) {
        if ((h.kind !== 'text' && h.kind !== 'math') || h.a <= 0 || !h.src.trim()) continue;
        const id = h.kind + '\u0001' + h.src; let o = out.get(id); if (!o) out.set(id, o = {kind: h.kind, raw: h.raw, src: h.src, ats: [], p});
        if (o.ats.length < 24 && !o.ats.some(q => Math.abs(q[0] - h.at[0]) < 6 && Math.abs(q[1] - h.at[1]) < 6)) o.ats.push(h.at);
      }
    }
    return [...out.values()];
  };
  deck.setLang = (l, keepPos = true) => {
    if (l === LANG) return; const pos = keepPos && MODE === 'normal' ? posFromScroll() : null; LANG = l;
    try { localStorage.setItem('sr-lang', l); } catch (e) {}
    applyLang(); langCbs.forEach(cb => cb(l));
    if (pos) requestAnimationFrame(() => { snap = true; scrollToPos(pos.k, pos.f); });
  };
  deck.go = d => {
    if (MODE === 'screen') { const cur = deck.remotePos ? deck.remotePos.k : deck.local.k; deck.local = {k: clamp(cur + d, 0, STEPS.length - 1), t0: performance.now()}; deck.remotePos = null; return; }
    const {k} = posFromScroll(); scrollToPos(clamp(k + d, 0, STEPS.length - 1), .6, true);   // land mid-step so its animation is visible
  };
  // jump to page n: 1..STEPS.length opens that step, 0 goes back to the title; out-of-range numbers are clamped
  deck.jump = (n, f = .6) => {
    n = Math.round(+n); if (!Number.isFinite(n)) return;
    const k = clamp(n, 0, STEPS.length) - 1;
    if (MODE === 'screen') { deck.local = k < 0 ? {k: 0, t0: -1} : {k, t0: performance.now()}; deck.remotePos = null; return; }
    snap = true; if (k < 0) scrollTo({top: 0, behavior: 'instant'}); else scrollToPos(k, f);
  };
  // go to an exact place; a screen stays there (local.f) instead of playing the step
  deck.seek = (k, f) => { if (MODE === 'screen') { deck.local = {k, f, t0: 0}; deck.remotePos = null; } else scrollToPos(k, f); };
  // free roaming: whoever opened the screen link moves on their own, with the progress bar, wheel, swipe or keys (switched by the control side)
  deck.setFree = on => {
    if (MODE !== 'screen' || on === deck.free) return; deck.free = on; document.body.classList.toggle('free', on);
    if (on) { if (deck.remotePos) deck.seek(deck.remotePos.k, deck.remotePos.f); deck.followRemote = false; }
  };
  const localPos = () => { const L = deck.local, k = Math.min(L.k, STEPS.length - 1); return L.t0 < 0 ? {k: 0, f: 0} : {k, f: L.f != null ? L.f : clamp((performance.now() - L.t0) / 4500, 0, .95)}; };
  const slide = d => { const {k, f} = localPos(), G = clamp(k + f + d, 0, STEPS.length - .001), n = Math.floor(G); deck.seek(n, G - n); };      // d in steps
  if (MODE === 'screen') {
    let at = null;
    addEventListener('wheel', e => { if (deck.free && !e.ctrlKey) slide(e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1) / (innerHeight * .72)); }, {passive: true});
    addEventListener('pointerdown', e => { at = deck.free && e.pointerType !== 'mouse' && e.isPrimary && !e.target.closest('.timeline,button') && !(has3d && e.target.closest('.stage')) ? {id: e.pointerId, x: e.clientX, y: e.clientY} : null; });      // on a 3D model a finger turns the model
    addEventListener('pointermove', e => { if (!at || !deck.free || e.pointerId !== at.id) return; const dx = at.x - e.clientX, dy = at.y - e.clientY; at.x = e.clientX; at.y = e.clientY; slide((Math.abs(dx) > Math.abs(dy) ? dx : dy) / clamp(innerHeight * .35, 160, 420)); });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => at = null);
  }
  // picture of the stage at the end of step k, as a data URL (tools/shots.mjs)
  deck.snapshot = (k, w = 1280) => new Promise(done => {
    deck.jump(k + 1, .97); const t0 = performance.now(), cb = () => {
      const t = performance.now() - t0; if (t < 550 || (t < 8000 && [...MATH.values()].some(e => e.w && !e.ok))) return;      // fade-in over, formulas loaded
      deck.onFrames.splice(deck.onFrames.indexOf(cb), 1); const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = Math.round(w * H / W);
      x.fillStyle = STAGE.bg; x.fillRect(0, 0, c.width, c.height); x.drawImage(gl, 0, 0, c.width, c.height); x.drawImage(ov, 0, 0, c.width, c.height); done(c.toDataURL('image/webp', .82));
    };
    deck.onFrames.push(cb);
  });

  function applyLang() {
    document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
    document.title = T(i18n.title);
    const I = doc && doc.intro || {};
    $('h1').textContent = pick(I.h1, i18n.h1, LANG); $('sub').textContent = pick(I.sub, i18n.sub, LANG); $('howto').innerHTML = T(i18n.howto); $('end').textContent = pick(I.end, i18n.end, LANG);
    $('bLang').textContent = LANG === 'zh' ? 'EN' : '中文'; $('bLang').hidden = LANGS.length < 2;
    STEPS.forEach((st, k) => {
      const v = VIEW[st.scene], el = stepEls[k]; el.querySelector('p').textContent = T(st.txt);
      const h = el.querySelector('h2'); if (h) h.textContent = T(v.title); const l = el.querySelector('.slink'); if (l) l.textContent = T(v.sc.links[st.j].text);
    });
    segEls.forEach((b, i) => b.title = T(VIEW[i].title));
    cntEls.forEach(el => el.title = LANG === 'zh' ? '点击输入页码跳转' : 'Click to type a page number');
    prevK = -1;
    deck.onBuild && deck.onBuild(); for (const cb of deck.onPages) cb();
    deck.typeset(stepsEl);
  }
  deck.typeset = el => { const MJ = window.MathJax; if (MJ && MJ.startup && MJ.startup.promise) MJ.startup.promise.then(() => MJ.typesetPromise([el])).catch(() => {}); };   // \\( … \\) in the narration

  // ---------- timeline ----------
  // The whole bar is one slider: press anywhere (segments included) and drag to scrub; a tap lands where it was pressed.
  // A bubble above the pointer names the page and scene; arrow keys step one page when the bar has focus.
  const bar = $('bar'), head = $('head'), tip = document.createElement('div'); let segEls = [];
  tip.className = 'bartip'; tip.setAttribute('aria-hidden', 'true');
  bar.appendChild(tip);
  function buildBar() {
    segEls.forEach(b => b.remove());
    segEls = VIEW.map(v => { const b = document.createElement('span'); b.className = 'seg'; b.style.flexGrow = v.steps.length; bar.insertBefore(b, tip); return b; });
    bar.setAttribute('aria-valuemin', 1); bar.setAttribute('aria-valuemax', STEPS.length);
  }
  buildBar();
  const barAt = x => { const r = bar.getBoundingClientRect(), G = clamp((x - r.left) / r.width) * STEPS.length; return {r, G, k: Math.min(STEPS.length - 1, Math.floor(G))}; };
  const scrubAt = x => { const {G, k} = barAt(x); snap = true; deck.seek(k, G - k); };
  const showTip = x => {
    const {r, k} = barAt(x); tip.textContent = `${k + 1} / ${STEPS.length} · ${T(VIEW[STEPS[k].scene].title)}`;
    const w = tip.offsetWidth; tip.style.left = `${clamp((x - r.left - w / 2) / Math.max(1, r.width - w)) * Math.max(0, r.width - w)}px`; tip.classList.add('on');
  };
  let barDrag = false;
  const endDrag = () => { barDrag = false; bar.classList.remove('drag'); tip.classList.remove('on'); };
  bar.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); barDrag = true; bar.classList.add('drag'); try { bar.setPointerCapture(e.pointerId); } catch (_) {} bar.focus({preventScroll: true}); scrubAt(e.clientX); showTip(e.clientX); });
  bar.addEventListener('pointermove', e => { if (barDrag) scrubAt(e.clientX); if (barDrag || e.pointerType === 'mouse') showTip(e.clientX); });
  bar.addEventListener('pointerup', endDrag); bar.addEventListener('pointercancel', endDrag);
  bar.addEventListener('pointerleave', () => { if (!barDrag) tip.classList.remove('on'); });
  bar.addEventListener('keydown', e => {
    const d = {ArrowRight: 1, ArrowLeft: -1}[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); deck.go(d); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); deck.jump(e.key === 'Home' ? 1 : STEPS.length); }
  });
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
    if (['ArrowDown', 'PageDown'].includes(e.key) || (MODE === 'screen' && [' ', 'ArrowRight', 'Enter'].includes(e.key))) { e.preventDefault(); deck.go(1); }
    else if (['ArrowUp', 'PageUp'].includes(e.key) || (MODE === 'screen' && ['ArrowLeft', 'Backspace'].includes(e.key))) { e.preventDefault(); deck.go(-1); }
    else if (MODE === 'screen' && (e.key === 'f' || e.key === 'F')) toggleFS();
    else if (e.key === 'Escape' && document.body.classList.contains('expand')) setExpand(false);
  });
  $('bLang').onclick = () => deck.setLang(LANG === 'zh' ? 'en' : 'zh');

  // ---------- page counter: click it, type a page number (0 = title), Enter jumps, Esc cancels ----------
  const cntEls = ['tlCnt', 'pC', 'eC'].map($);
  const setCnt = s => cntEls.forEach(el => { if (!el.querySelector('input')) el.textContent = s; });
  function editCnt(el) {
    if (el.querySelector('input')) return;
    const cur = String(Math.max(0, prevK) + 1), inp = document.createElement('input');
    inp.className = 'pgin'; inp.type = 'text'; inp.inputMode = 'numeric'; inp.enterKeyHint = 'go'; inp.autocomplete = 'off'; inp.value = cur;
    inp.setAttribute('aria-label', LANG === 'zh' ? `页码 0–${STEPS.length}` : `Page 0–${STEPS.length}`);
    el.textContent = ''; el.append(inp, ` / ${STEPS.length}`); inp.focus(); inp.select();
    let done = false;
    const finish = go => {
      if (done) return; done = true; const v = inp.value.trim();
      el.textContent = `${cur} / ${STEPS.length}`; prevK = -1;          // the next frame rewrites every counter
      if (go && v !== '' && v !== cur) deck.jump(+v);
    };
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); });
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('blur', () => finish(true));
  }
  cntEls.forEach(el => {
    el.classList.add('pgcnt'); el.tabIndex = 0; el.setAttribute('role', 'button');
    el.addEventListener('click', e => { e.stopPropagation(); editCnt(el); });
    el.addEventListener('keydown', e => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); editCnt(el); } });
  });

  // ---------- stage interaction: drag = rotate, pinch / ctrl+wheel = zoom, double-click = reset ----------
  let has3d = false; const ptrs = new Map(); let pinch0 = 0, zoom0 = 1;
  stage.addEventListener('pointerdown', e => { if (!has3d || e.target.closest('button')) return; ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY}); stage.setPointerCapture(e.pointerId); stage.classList.add('grabbing');
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = U.zoom; } });
  stage.addEventListener('pointermove', e => { const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) U.zoom = clamp(zoom0 * pinch0 / d, .35, 2.5); }
    else { U.az -= dx * .0065; U.el = clamp(U.el + dy * .0065, -1.3, 1.3); } });
  const endPtr = e => { ptrs.delete(e.pointerId); if (!ptrs.size) stage.classList.remove('grabbing'); pinch0 = 0; };
  stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
  stage.addEventListener('wheel', e => { if (!has3d || !e.ctrlKey) return; e.preventDefault(); U.zoom = clamp(U.zoom * Math.exp(e.deltaY * .0025), .35, 2.5); }, {passive: false});
  const resetView = () => { U.az = U.el = 0; U.zoom = 1; };
  stage.addEventListener('dblclick', () => MODE === 'screen' ? toggleFS() : resetView());
  $('bReset').onclick = resetView; $('bIn').onclick = () => U.zoom = clamp(U.zoom / 1.2, .35, 2.5); $('bOut').onclick = () => U.zoom = clamp(U.zoom * 1.2, .35, 2.5);
  function toggleFS() { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => {}); }

  // phone: tap the stage card to enlarge it; drag / pinch there; ‹ › step
  let tapX = 0, tapY = 0, tapT = 0, tapMoved = false;
  stage.addEventListener('pointerdown', e => { tapX = e.clientX; tapY = e.clientY; tapT = performance.now(); tapMoved = false; }, true);
  stage.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - tapX, e.clientY - tapY) > 8) tapMoved = true; }, true);
  function setExpand(on) { const sw = document.querySelector('.stagewrap'); sw.style.minHeight = on ? sw.offsetHeight + 'px' : ''; document.body.classList.toggle('expand', on); }
  stage.addEventListener('click', e => { if (MODE !== 'normal' || !isPhone() || document.body.classList.contains('expand') || e.target.closest('button') || tapMoved || performance.now() - tapT > 450) return; setExpand(true); });
  $('eClose').onclick = () => setExpand(false); $('ePrev').onclick = () => deck.go(-1); $('eNext').onclick = () => deck.go(1);

  // ---------- painting a page ----------
  const progress = (st, f) => st.add ? clamp((st.j + 1) / st.n - 1e-4) : clamp((st.j + f) / st.n);       // a step added on the web holds the stage where the step before it ended
  function show3d(v, p, dt, u) {
    const sc = v.sc, gl3 = (v.ed.edits || []).find(e => e.kind === 'gl'), gone = !!(gl3 && gl3.hide);      // the 3D model can be removed or moved on the web too
    scenes.forEach(s => s.group && (s.group.visible = s === sc && !gone));
    sc.update && sc.update(p, {clock, dt, U: u, THREE});
    const c = sc.cam(p), az = c.az + u.az, el = clamp(c.el + u.el, -1.35, 1.35), d = c.d * u.zoom, tg = new THREE.Vector3(...(c.target || [0, 0, 0]));
    cam.position.set(tg.x + Math.sin(az) * Math.cos(el) * d, tg.y + Math.sin(el) * d, tg.z + Math.cos(az) * Math.cos(el) * d); cam.lookAt(tg);
    cam.setViewOffset(W, H, -(c.shift || 0) * W - (gl3 && gl3.dx || 0), -(gl3 && gl3.dy || 0), W, H); cam.updateMatrixWorld(); R3.render(S3, cam);
    return {gl3, has: !gone};
  }
  function show2d(d, v, st, f, p, s2, dt) {
    const E = doc && doc.scenes || {}, g = d.g; d.ed = v.ed.edits || null; d.scope = v.key;
    d.begin(s2, p); v.sc.draw && v.sc.draw(d, p, {clock, dt, step: Math.max(0, st.j)}); d.end();
    drawBlocks(d, v, st.i, f); d.ed = E['*'] && E['*'].edits || null; d.scope = '*'; d.begin(s2, p);
    if (v.part && i18n.parts && !v.sc.divider) {   // which part of the talk this is, in the stage's top-left corner (scene.part, i18n.parts); editing it changes every page
      g.save(); g.globalAlpha = .9; g.fillStyle = '#F2C14E'; g.beginPath(); g.arc(46, 40, 15, 0, 7); g.fill(); g.restore();
      d.text(String(v.part), 46, 41, {s: 19, w: 800, c: '#0A0E14', a: 'center'});
      d.text(i18n.parts[v.part - 1], 72, 40, {s: 23, w: 700, c: '#8E9AAE'});
    }
    d.end();
  }
  // Small picture of page `key`, as it looks at its end, w pixels wide, painted into `canvas` (overview.js). One per frame, right before the
  // stage itself is painted: 3D models go through the same WebGL canvas.
  const minis = new Map(); let mini = null;
  deck.thumb = (key, canvas, w) => minis.set(canvas, {key, w});
  function paintMini() {
    const [canvas, {key, w}] = minis.entries().next().value; minis.delete(canvas);
    if (canvas.isConnected) drawMini(canvas, key, w);
  }
  // the same picture right now, into a new canvas (null: no such page). For the change history (editor.js, tools/history.mjs):
  // the clock stands still at 6 s, so that a page that did not change gives the same picture. The stage is painted again in the next frame.
  // i = one of its steps (default: the last one).
  deck.picture = (key, w = 960, i) => { const c = document.createElement('canvas'), was = clock; clock = 6; try { return drawMini(c, key, w, i) ? c : null; } finally { clock = was; } };
  // pictures of every step of the pages `keys` (null: all) with the edit document d (undefined: as it is), w pixels wide:
  // {key: {title, text, steps: [{uid, i, n, t, c}]}}, t = its narration, n = the step's number in the whole deck (the counter at the bottom right).
  // The document shown before is put back. For the editor's preview and change history, and tools/site.mjs.
  deck.shots = (d, keys = null, w = 480) => {
    const was = doc; if (d !== undefined) deck.setDoc(d, {dom: false}); const out = {};
    try {
      VIEW.forEach((v, vi) => {
        if (keys && !keys.includes(v.key)) return;
        out[v.key] = {title: T(v.title), text: [T(v.title), ...v.steps.map(s => T(s.txt))].join('\n'), steps: v.steps.map((s, i) => ({uid: s.uid, i, n: firstOf[vi] + i + 1, t: T(s.txt), c: deck.picture(v.key, w, i)}))};
      });
    } finally { if (d !== undefined) deck.setDoc(was, {dom: false}); }
    return out;
  };
  function drawMini(canvas, key, w, at) {
    const v = VIEW.find(v => v.key === key); if (!v) return false;
    mini = mini || makeDraw(document.createElement('canvas').getContext('2d'));
    const g = mini.g, c = g.canvas, i = at == null ? v.steps.length - 1 : clamp(at, 0, v.steps.length - 1), st = {...v.steps[i], i}, f = .97, p = progress(st, f); c.width = w * 2; c.height = Math.round(w * 2 * H / W);      // twice the size, then scaled down: thin lines stay visible
    g.imageSmoothingQuality = 'high'; g.fillStyle = BG; g.fillRect(0, 0, c.width, c.height);
    try { if (v.sc.group && v.sc.cam) { show3d(v, p, 0, {az: 0, el: 0, zoom: 1}); rawDraw.call(g, gl, 0, 0, c.width, c.height); } const s = c.width / W; g.setTransform(s, 0, 0, s, 0, 0); show2d(mini, v, st, f, p, s, 0); } catch (e) { console.error('thumbnail', key, e); }
    canvas.width = w; canvas.height = c.height / 2; const x = canvas.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, canvas.width, canvas.height); return true;
  }

  // For the PowerPoint export (pptx.js): step i of page vi at fraction f, on a canvas of its own in stage units. The 3D part is painted on the
  // WebGL canvas and is only there right after this call. at = the clock. → {g, gl, has3d}
  let sheet = null;
  deck.sheet = () => (sheet = sheet || makeDraw(Object.assign(document.createElement('canvas'), {width: W, height: H}).getContext('2d'))).g;
  deck.render = (vi, i, f, {clock: at = 6, dt = 0, d2 = true, d3 = true} = {}) => {
    const g = deck.sheet(), v = VIEW[vi], st = {...v.steps[i], i}, p = progress(st, f), has3d = !!(v.sc.group && v.sc.cam), was = clock; clock = at;
    try { if (has3d && d3) show3d(v, p, dt, {az: 0, el: 0, zoom: 1}); if (d2) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); show2d(sheet, v, st, f, p, 1, dt); } } finally { clock = was; }
    return {g, gl, has3d};
  };
  // For pages that travel to another deck (carry.js): step i of page v (an entry of buildView) as it is when the step ends, without the items added on
  // the web except covers and without the part label, k canvas pixels per stage unit. ids = texts and formulas (deck.lateId of a hit) to leave out,
  // or, with last, to paint after everything else. → {g, hits}
  let coat = null;
  deck.lateId = h => lateId(h.kind, h.src, h.at);
  deck.layer = (v, i, {k = 1, ids = null, last = false} = {}) => {
    coat = coat || makeDraw(document.createElement('canvas').getContext('2d', {willReadFrequently: true}));
    const g = coat.g, c = g.canvas, st = {...v.steps[i], i}, f = .97, p = progress(st, f), was = clock, masks = (v.ed.blocks || []).filter(b => b.type === 'mask'), hits = [];
    c.width = W * k; c.height = H * k; g.fillStyle = BG; g.fillRect(0, 0, c.width, c.height); clock = 6;
    try {
      if (v.sc.group && v.sc.cam) { show3d(v, p, 0, {az: 0, el: 0, zoom: 1}); rawDraw.call(g, gl, 0, 0, c.width, c.height); }
      g.setTransform(k, 0, 0, k, 0, 0); coat.ed = v.ed.edits || null; coat.scope = v.key; coat.hits = hits; coat.late = ids && {ids, run: last ? [] : null};
      coat.begin(k, p); v.sc.draw && v.sc.draw(coat, p, {clock, dt: 0, step: Math.max(0, st.j)}); coat.end();
      coat.hits = null; drawBlocks(coat, {...v, ed: {blocks: masks}}, i, f); if (last) coat.late.run.forEach(fn => fn());
    } finally { clock = was; coat.hits = coat.late = null; }
    return {g, hits};
  };
  deck.preload = list => Promise.all(list.map(s => pic(s).decode().catch(() => {})));      // pictures of added items
  deck.size3d = (w, h) => { if (!w) return resize(true); R3.setPixelRatio(1); R3.setSize(w, h, false); };       // no size: back to the size of the stage
  deck.loading = () => [...MATH.values()].some(e => e.w && !e.ok);                                           // formulas that are not there yet

  // ---------- render loop ----------
  let cssW = 0, dpr = 1;
  // deck.zoom = how much the editor magnifies the stage; the canvas then gets more pixels, up to those of a 4K screen
  function resize(always = false) {
    const r = stage.getBoundingClientRect(), z = deck.zoom || 1; let q = Math.min(devicePixelRatio || 1, 2); if (z > 1) q = Math.min(q, Math.max(2 * W, r.width / z * q) / r.width);
    if (!always && r.width === cssW && q === dpr && ov.height === Math.round(r.height * q)) return;      // setting the size of a canvas clears it
    cssW = r.width; dpr = q; R3.setPixelRatio(dpr); R3.setSize(r.width, r.height, false); ov.width = Math.round(r.width * dpr); ov.height = Math.round(r.height * dpr);
  }
  deck.resize = () => resize();
  new ResizeObserver(() => resize()).observe(stage); resize(true);
  let Gcur = 0, snap = true, prevK = -1, lastScene = null, last = performance.now(), clock = 0, fadeT = 1;
  const boxOf = o => {                              // where a 3D object is on the stage
    const b = new THREE.Box3().setFromObject(o), q = [1e9, 1e9, -1e9, -1e9]; if (b.isEmpty()) return [0, 0, 0, 0];
    for (let i = 0; i < 8; i++) { const [x, y] = draw.toScreen(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)); q[0] = Math.min(q[0], x); q[1] = Math.min(q[1], y); q[2] = Math.max(q[2], x); q[3] = Math.max(q[3], y); }
    return [Math.max(4, q[0]), Math.max(4, q[1]), Math.min(W - 4, q[2]), Math.min(H - 4, q[3])];
  };
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now; clock += dt; if (minis.size) paintMini();
    // target position: scroll (presenter) · remote state (screen following a phone) · local auto-play (screen with a clicker)
    let pos;
    if (MODE === 'screen') {
      if (deck.remotePos) pos = deck.remotePos;
      else pos = localPos();
    } else pos = posFromScroll();
    const Gt = pos.k + pos.f;
    if (snap || Math.abs(Gt - Gcur) > 6) { Gcur = Gt; snap = false; } else Gcur += (Gt - Gcur) * (1 - Math.exp(-dt * 7));
    const k = Math.min(STEPS.length - 1, Math.floor(Gcur)), st = STEPS[k], v = VIEW[st.scene], sc = v.sc, f = Gcur - k;
    const p = progress(st, f);
    if (v.key !== lastScene) { lastScene = v.key; fadeT = 0; if (!(MODE === 'screen' && deck.followRemote)) resetView(); }
    fadeT = Math.min(1, fadeT + dt / .35);
    // 3D
    let gl3 = null; has3d = false;
    if (sc.group && sc.cam) {
      const r = show3d(v, p, dt, U); gl3 = r.gl3; has3d = r.has;
    } else { R3.setClearColor(STAGE.bg); R3.clear(); }
    // 2D overlay
    const s2 = ov.width / W; g.setTransform(s2, 0, 0, s2, 0, 0); g.clearRect(0, 0, W, H);
    if (draw.hits) { draw.hits = []; if (has3d) draw.hits.push({kind: 'gl', src: '3d', e: gl3, at: [0, 0], box: boxOf(sc.group), a: 1, scope: v.key}); }
    show2d(draw, v, st, f, p, s2, dt);
    if (fadeT < 1) { g.globalAlpha = 1 - fadeT; g.fillStyle = STAGE.bg; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    stage.classList.toggle('grab', has3d); for (const b of ['bReset', 'bIn', 'bOut']) $(b).hidden = !has3d;
    // narration / timeline
    if (pos.k !== prevK) {
      prevK = pos.k; stepEls.forEach((el, i) => el.classList.toggle('on', i === pos.k));
      const c = STEPS[pos.k], t = T(VIEW[c.scene].title), n = String(c.scene + 1).padStart(2, '0'), cnt = `${pos.k + 1} / ${STEPS.length}`;
      $('tlNow').textContent = `${n}  ${t}`; $('pN').textContent = n; $('pT').textContent = t; setCnt(cnt);
      segEls.forEach((b, i) => { b.classList.toggle('cur', i === c.scene); b.classList.toggle('done', i < c.scene); });
      bar.setAttribute('aria-valuenow', pos.k + 1); bar.setAttribute('aria-valuetext', `${cnt} ${t}`);
    }
    head.style.left = `${clamp(Gcur / STEPS.length) * bar.getBoundingClientRect().width}px`;
    deck.cur = {k, st, v, p, f};
    deck.onFrame && deck.onFrame(); for (const cb of [...deck.onFrames]) cb();
    requestAnimationFrame(frame);
  }
  applyLang();
  const hs = /^#s(\d+)$/.exec(location.hash);   // #s<k>: open at the end of step k
  if (hs && +hs[1] < STEPS.length) requestAnimationFrame(() => { snap = true; scrollToPos(+hs[1], .92); });
  const h = /^#ch(\d+)$/.exec(location.hash);
  if (h && firstOf[+h[1] - 1] >= 0) { if (MODE === 'screen') deck.local = {k: firstOf[+h[1] - 1], t0: performance.now()}; else requestAnimationFrame(() => { snap = true; scrollToPos(firstOf[+h[1] - 1], .5); }); }
  $('loading').style.opacity = 0; setTimeout(() => $('loading').hidden = true, 500);
  requestAnimationFrame(frame);
  return deck;
}
