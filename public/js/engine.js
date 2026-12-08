// Scroll-driven deck engine.
// Every narration sentence is a "step". The scroll position maps to (k, f): step index k and the
// fraction f through that step. A scene draws itself from its own progress p ∈ [0,1]
// (p = (step-in-scene + f) / steps-in-scene), so authors only think in "how far into this scene".
// The stage is always 16:9: a WebGL canvas (three.js) plus a 2D overlay drawn in 1920×1080 units.
import * as THREE from 'three';
import {RoomEnvironment} from '../vendor/RoomEnvironment.js';

export const W = 1920, H = 1080;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const ease = k => { k = clamp(k); return k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
export const ramp = (p, a, b) => clamp((p - a) / (b - a));   // 0 before a, 1 after b
const $ = id => document.getElementById(id);

export function createDeck({scenes, i18n}) {
  const QS = new URLSearchParams(location.search);
  const MODE = QS.has('s') || QS.has('screen') ? 'screen' : 'normal';
  if (MODE === 'screen') document.body.classList.add('screen');
  let LANG = (() => { const q = QS.get('lang'); if (q === 'zh' || q === 'en') return q; try { const v = localStorage.getItem('sr-lang'); if (v) return v; } catch (e) {} return (navigator.language || '').startsWith('zh') ? 'zh' : 'en'; })();
  const T = o => (o && typeof o === 'object') ? (o[LANG] ?? o.en) : o;
  const langCbs = [];

  // ---------- steps ----------
  const STEPS = [];
  scenes.forEach((sc, si) => sc.steps.forEach((txt, j) => STEPS.push({scene: si, j, n: sc.steps.length, txt})));
  const firstOf = scenes.map((_, si) => STEPS.findIndex(s => s.scene === si));
  const stepsEl = $('steps');
  STEPS.forEach((st, k) => {
    const a = document.createElement('article'); a.className = 'step'; a.dataset.k = k;
    if (st.j === 0) { const h = document.createElement('div'); h.className = 'chap'; h.id = 'ch' + (st.scene + 1); h.innerHTML = `<span class="n">${String(st.scene + 1).padStart(2, '0')}</span><h2></h2>`; a.appendChild(h); }
    a.appendChild(document.createElement('p')); stepsEl.appendChild(a);
  });
  const stepEls = [...stepsEl.children];

  // ---------- three.js ----------
  const stage = $('stage'), gl = $('gl'), ov = $('ov'), g = ov.getContext('2d');
  const R3 = new THREE.WebGLRenderer({canvas: gl, antialias: true, powerPreference: 'high-performance'});
  R3.toneMapping = THREE.ACESFilmicToneMapping; R3.outputColorSpace = THREE.SRGBColorSpace;
  const cam = new THREE.PerspectiveCamera(32, W / H, .05, 200);
  const S3 = new THREE.Scene(); S3.background = new THREE.Color('#05080D');
  S3.environment = new THREE.PMREMGenerator(R3).fromScene(new RoomEnvironment(), .04).texture;
  S3.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b0e16, .55));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 3, 2.5); S3.add(key);
  const ctx3 = {THREE, scene: S3, renderer: R3, camera: cam};
  scenes.forEach(sc => { if (sc.setup) { sc.group = new THREE.Group(); sc.group.visible = false; S3.add(sc.group); sc.setup(sc.group, ctx3); } });

  // ---------- 2D overlay helpers (1920×1080 units) ----------
  const draw = {
    g, W, H, T,
    text(s, x, y, o = {}) { s = T(s); g.font = `${o.w || 600} ${o.s || 40}px ${o.f || 'system-ui,"PingFang SC","Microsoft YaHei",sans-serif'}`; g.fillStyle = o.c || '#EEF2F8'; g.textAlign = o.a || 'left'; g.textBaseline = o.b || 'middle'; g.globalAlpha = clamp(o.alpha ?? 1); g.fillText(s, Math.round(x), Math.round(y)); g.globalAlpha = 1; },
    width(s, w = 600, sz = 40) { g.font = `${w} ${sz}px system-ui,"PingFang SC","Microsoft YaHei",sans-serif`; return g.measureText(T(s)).width; },
    toScreen(v3) { const p = v3.clone().project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; },
  };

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
  const deck = {MODE, STEPS, scenes, U, stage, firstOf, get lang() { return LANG; }, T, posFromScroll, scrollToPos, stepTop,
    remotePos: null, followRemote: false, local: {k: 0, t0: -1}, onLang: cb => langCbs.push(cb)};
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
  deck.jump = n => {
    n = Math.round(+n); if (!Number.isFinite(n)) return;
    const k = clamp(n, 0, STEPS.length) - 1;
    if (MODE === 'screen') { deck.local = k < 0 ? {k: 0, t0: -1} : {k, t0: performance.now()}; deck.remotePos = null; return; }
    snap = true; if (k < 0) scrollTo({top: 0, behavior: 'instant'}); else scrollToPos(k, .6);
  };

  function applyLang() {
    document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
    document.title = T(i18n.title);
    $('h1').textContent = T(i18n.h1); $('sub').textContent = T(i18n.sub); $('howto').innerHTML = T(i18n.howto); $('end').textContent = T(i18n.end);
    $('bLang').textContent = LANG === 'zh' ? 'EN' : '中文';
    STEPS.forEach((st, k) => { stepEls[k].querySelector('p').textContent = T(st.txt); const h = stepEls[k].querySelector('h2'); if (h) h.textContent = T(scenes[st.scene].title); });
    segEls.forEach((b, i) => b.title = T(scenes[i].title));
    cntEls.forEach(el => el.title = LANG === 'zh' ? '点击输入页码跳转' : 'Click to type a page number');
    prevK = -1;
  }

  // ---------- timeline ----------
  // The whole bar is one slider: press anywhere (segments included) and drag to scrub; a tap lands where it was pressed.
  // A bubble above the pointer names the page and scene; arrow keys step one page when the bar has focus.
  const bar = $('bar'), head = $('head'), segEls = [], tip = document.createElement('div');
  tip.className = 'bartip'; tip.setAttribute('aria-hidden', 'true');
  scenes.forEach(sc => { const b = document.createElement('span'); b.className = 'seg'; b.style.flexGrow = sc.steps.length; bar.appendChild(b); segEls.push(b); });
  bar.appendChild(tip);
  bar.setAttribute('aria-valuemin', 1); bar.setAttribute('aria-valuemax', STEPS.length);
  const barAt = x => { const r = bar.getBoundingClientRect(), G = clamp((x - r.left) / r.width) * STEPS.length; return {r, G, k: Math.min(STEPS.length - 1, Math.floor(G))}; };
  const scrubAt = x => { const {G, k} = barAt(x); snap = true; scrollToPos(k, G - k); };
  const showTip = x => {
    const {r, k} = barAt(x); tip.textContent = `${k + 1} / ${STEPS.length} · ${T(scenes[STEPS[k].scene].title)}`;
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
    if (e.target.closest && e.target.closest('input,textarea')) return;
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

  // ---------- render loop ----------
  let cssW = 0, dpr = 1;
  function resize() { const r = stage.getBoundingClientRect(); cssW = r.width; dpr = Math.min(devicePixelRatio || 1, 2); R3.setPixelRatio(dpr); R3.setSize(r.width, r.height, false); ov.width = Math.round(r.width * dpr); ov.height = Math.round(r.height * dpr); }
  new ResizeObserver(resize).observe(stage); resize();
  let Gcur = 0, snap = true, prevK = -1, lastScene = -1, last = performance.now(), clock = 0, fadeT = 1;
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now; clock += dt;
    // target position: scroll (presenter) · remote state (screen following a phone) · local auto-play (screen with a clicker)
    let pos;
    if (MODE === 'screen') {
      if (deck.remotePos) pos = deck.remotePos;
      else { const L = deck.local; pos = L.t0 < 0 ? {k: 0, f: 0} : {k: L.k, f: Math.min(.95, (now - L.t0) / 4500)}; }
    } else pos = posFromScroll();
    const Gt = pos.k + pos.f;
    if (snap || Math.abs(Gt - Gcur) > 6) { Gcur = Gt; snap = false; } else Gcur += (Gt - Gcur) * (1 - Math.exp(-dt * 7));
    const k = Math.min(STEPS.length - 1, Math.floor(Gcur)), st = STEPS[k], sc = scenes[st.scene];
    const p = clamp((st.j + (Gcur - k)) / st.n);
    if (st.scene !== lastScene) { lastScene = st.scene; fadeT = 0; if (!(MODE === 'screen' && deck.followRemote)) resetView(); }
    fadeT = Math.min(1, fadeT + dt / .35);
    // 3D
    scenes.forEach(s => s.group && (s.group.visible = s === sc));
    has3d = !!(sc.group && sc.cam);
    if (has3d) {
      sc.update && sc.update(p, {clock, dt, U, THREE});
      const c = sc.cam(p), az = c.az + U.az, el = clamp(c.el + U.el, -1.35, 1.35), d = c.d * U.zoom, tg = new THREE.Vector3(...(c.target || [0, 0, 0]));
      cam.position.set(tg.x + Math.sin(az) * Math.cos(el) * d, tg.y + Math.sin(el) * d, tg.z + Math.cos(az) * Math.cos(el) * d); cam.lookAt(tg);
      cam.setViewOffset(W, H, -(c.shift || 0) * W, 0, W, H); cam.updateMatrixWorld(); R3.render(S3, cam);
    } else { R3.setClearColor('#05080D'); R3.clear(); }
    // 2D overlay
    const s2 = ov.width / W; g.setTransform(s2, 0, 0, s2, 0, 0); g.clearRect(0, 0, W, H);
    sc.draw && sc.draw(draw, p, {clock, dt, step: st.j});
    if (fadeT < 1) { g.globalAlpha = 1 - fadeT; g.fillStyle = '#05080D'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    stage.classList.toggle('grab', has3d); for (const b of ['bReset', 'bIn', 'bOut']) $(b).hidden = !has3d;
    // narration / timeline
    if (pos.k !== prevK) {
      prevK = pos.k; stepEls.forEach((el, i) => el.classList.toggle('on', i === pos.k));
      const v = STEPS[pos.k], t = T(scenes[v.scene].title), n = String(v.scene + 1).padStart(2, '0'), cnt = `${pos.k + 1} / ${STEPS.length}`;
      $('tlNow').textContent = `${n}  ${t}`; $('pN').textContent = n; $('pT').textContent = t; setCnt(cnt);
      segEls.forEach((b, i) => { b.classList.toggle('cur', i === v.scene); b.classList.toggle('done', i < v.scene); });
      bar.setAttribute('aria-valuenow', pos.k + 1); bar.setAttribute('aria-valuetext', `${cnt} ${t}`);
    }
    head.style.left = `${clamp(Gcur / STEPS.length) * bar.getBoundingClientRect().width}px`;
    deck.onFrame && deck.onFrame();
    requestAnimationFrame(frame);
  }
  applyLang();
  const h = /^#ch(\d+)$/.exec(location.hash);
  if (h && firstOf[+h[1] - 1] >= 0) { if (MODE === 'screen') deck.local = {k: firstOf[+h[1] - 1], t0: performance.now()}; else requestAnimationFrame(() => { snap = true; scrollToPos(firstOf[+h[1] - 1], .5); }); }
  $('loading').style.opacity = 0; setTimeout(() => $('loading').hidden = true, 500);
  requestAnimationFrame(frame);
  return deck;
}
