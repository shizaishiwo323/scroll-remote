// Phone remote + projector screen.
//   Control (phone / laptop): scrolls the deck; its state {k, f, az, el, z, lang, r} goes to the relay.
//   r = revision of the edit document: a device that has another revision reloads the document first.
//   Screen  (?s=ROOM-TOKEN):  stage only, follows the state. The token has an expiry set by the control side.
// Server: /ws/<ROOM> (one Durable Object per room), /api/config, /api/check — see worker/src/worker.js.
// Public demo mode: anyone may create a room; the room code is derived from a hash of this device's
// fingerprint (computed locally, never sent), so every device gets its own links without collisions.
// Private mode: creating rooms needs the admin key (open the page once with ?key=<ADMIN_KEY>).
import {clamp} from './engine.js';
const $ = id => document.getElementById(id);
const AL = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rid = (n, al) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(v => al[v % al.length]).join(''); };
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const two = n => String(n).padStart(2, '0');
const fmtD = ms => { const d = new Date(ms); return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };

const TX = {
  zh: {present: '放映', title: '在另一块屏幕上放映', fp: '本机设备指纹', room: '房间码', screen: '放映链接：大屏 / 投影电脑打开（只显示舞台）', remote: '控制链接：手机打开（滚动即可控制）',
    copy: '复制', copied: '已复制', open: '新窗口打开', valid: '放映链接有效期', units: ['天', '时', '分'], set: '按此时长生效', kill: '立即失效', renew: '换新链接',
    to: d => `→ 到期 ${d}`, expAt: (d, l) => `到期 <b>${d}</b> · 剩余 ${l}`, dead: '<b>已失效</b>，放映链接已打不开', gen: '正在生成链接…', conn: '正在连接…', on: '已连接',
    views: n => n ? `${n} 个放映端在跟随` : '还没有放映端', tip: '在这一页滚动，放映端同步翻页；拖动或双指缩放三维模型，放映端同步转动。',
    end: '结束放映（链接失效）', close: '关闭', taken: '房间被占用，正在换一个…', denied: '这个站点需要管理密钥才能放映。',
    sOk: '放映端 · 已连接 · 双击全屏', sWait: '放映端 · 等待连接 · 双击全屏', sLocal: '放映端 · ← → 或翻页笔切换 · 双击全屏', lost: '连接断开，正在重连…', sDead: ['放映链接已失效', '请向演讲者索取新的链接']},
  en: {present: 'Present', title: 'Present on another screen', fp: 'This device’s fingerprint', room: 'Room code', screen: 'Screen link — open on the big screen / projector computer (stage only)', remote: 'Control link — open on your phone (scroll to control)',
    copy: 'Copy', copied: 'Copied', open: 'Open window', valid: 'Screen link validity', units: ['d', 'h', 'min'], set: 'Apply duration', kill: 'Expire now', renew: 'New link',
    to: d => `→ expires ${d}`, expAt: (d, l) => `Expires <b>${d}</b> · ${l} left`, dead: '<b>Expired</b> — the screen link no longer opens', gen: 'Generating link…', conn: 'Connecting…', on: 'Connected',
    views: n => n ? `${n} screen${n > 1 ? 's' : ''} following` : 'No screen yet', tip: 'Scroll here and every screen follows; drag or pinch the 3D model and the screen turns with it.',
    end: 'Stop presenting (link expires)', close: 'Close', taken: 'Room taken, trying another…', denied: 'This site needs the admin key to present.',
    sOk: 'Screen · connected · double-click for full screen', sWait: 'Screen · waiting for connection · double-click for full screen', sLocal: 'Screen · ← → or a clicker · double-click for full screen', lost: 'Connection lost, reconnecting…', sDead: ['This screen link has expired', 'Ask the presenter for a new link']},
};

// Device fingerprint → hex SHA-256. Only a short hash prefix is ever used (as the room code).
async function fingerprint() {
  const n = navigator, parts = [n.userAgent, n.platform, n.language, (n.languages || []).join(','), `${screen.width}x${screen.height}x${devicePixelRatio}`, screen.colorDepth,
    Intl.DateTimeFormat().resolvedOptions().timeZone, n.hardwareConcurrency, n.deviceMemory || '', n.maxTouchPoints];
  try { const c = document.createElement('canvas'); c.width = 240; c.height = 60; const x = c.getContext('2d'); x.textBaseline = 'top'; x.font = '16px Arial'; x.fillStyle = '#f60'; x.fillRect(100, 1, 62, 20); x.fillStyle = '#069'; x.fillText('Scroll Remote ✦ fp', 2, 15); parts.push(c.toDataURL()); } catch (e) {}
  try { const g = document.createElement('canvas').getContext('webgl'), d = g && g.getExtension('WEBGL_debug_renderer_info'); parts.push(d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : ''); } catch (e) {}
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|'))));
}
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const hex = b => [...new Uint8Array(b)].map(v => v.toString(16).padStart(2, '0')).join('');
async function roomFrom(fp, attempt) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fp + ':' + attempt))); return [...h.slice(0, 6)].map(v => CODE[v % CODE.length]).join(''); }

export async function initRemote(deck, {reload} = {}) {
  const QS = new URLSearchParams(location.search), t = () => TX[deck.lang] || TX.en;
  const CFG = await fetch('/api/config', {cache: 'no-store'}).then(r => r.ok ? r.json() : null).catch(() => null) || {public: false, maxHours: 744, screenHosts: []};
  const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  const S = {room: null, key: null, role: null, ws: null, ok: false, opened: false, views: 0, retry: 1000, tok: null, exp: 0, host: null, dead: false, attempt: 0, fp: null, lastSent: '', lastSendT: 0, lastApply: 0, note: ''};
  let ADMIN = null; try { ADMIN = localStorage.getItem('sr-admin'); } catch (e) {}
  const DEF_MS = Math.min(2 * 36e5, CFG.maxHours * 36e5);

  const wsURL = () => (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/ws/' + S.room + '?role=' + S.role +
    (S.role === 'ctrl' ? '&key=' + S.key + (ADMIN ? '&admin=' + encodeURIComponent(ADMIN) : '') : '&tok=' + S.tok);
  function connect() {
    if (!S.room || S.dead) return; let ws; try { ws = new WebSocket(wsURL()); } catch (e) { return; } S.ws = ws; S.opened = false;
    ws.onopen = () => { S.ok = S.opened = true; S.retry = 1000; S.note = ''; if (S.role === 'ctrl') sendState(true); ui(); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; }
      if (m.t === 's') applyRemote(m); else if (m.t === 'join') sendState(true); else if (m.t === 'peers') { S.views = m.view | 0; ui(); }
      else if (m.t === 'cfg') onCfg(m); else if (m.t === 'expired' && S.role === 'view') markDead(); };
    ws.onclose = () => {
      S.ok = false; ui(); if (S.ws !== ws || !S.room || S.dead) return;
      const again = () => { setTimeout(connect, S.retry); S.retry = Math.min(S.retry * 1.6, 10000); };
      if (S.role === 'view') fetch(`/api/check?s=${S.room}-${S.tok}`, {cache: 'no-store'}).then(r => r.status === 410 ? markDead() : again(), again);
      else if (!S.opened && CFG.public && S.fp && S.attempt < 6) { S.attempt++; S.note = t().taken; claimRoom(); }   // fingerprint room owned by another key
      else again();
    };
  }
  const sendCfg = o => { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({t: 'cfg', ...o})); };
  const pickHost = () => (CFG.screenHosts && CFG.screenHosts.length) ? CFG.screenHosts[Math.floor(Math.random() * CFG.screenHosts.length)] : null;
  function onCfg(m) {
    if (S.role !== 'ctrl') return;
    if (!m.tok) { sendCfg({tok: rid(16, AL), exp: Date.now() + DEF_MS, host: pickHost()}); return; }   // new room: token + default duration
    S.tok = m.tok; S.exp = +m.exp || 0; S.host = m.host || null; ui();
  }
  function markDead() {
    S.dead = true; deck.remotePos = null; const ws = S.ws; S.ws = null; if (ws) try { ws.close(); } catch (e) {}
    let el = $('sdead'); if (!el) { el = document.createElement('div'); el.id = 'sdead'; el.className = 'sdead'; document.body.appendChild(el); }
    el.innerHTML = `<div><b>${esc(t().sDead[0])}</b>${esc(t().sDead[1])}</div>`; $('sstat').hidden = true;
  }
  let asked = 0;
  function applyRemote(m) {
    if (reload && Number.isInteger(m.r) && m.r > deck.rev && m.r !== asked && !deck.editing) { asked = m.r; reload(m.r); }
    if ((m.lang === 'zh' || m.lang === 'en') && m.lang !== deck.lang) deck.setLang(m.lang, deck.MODE === 'normal');
    if (isFinite(m.az)) deck.U.az = m.az; if (isFinite(m.el)) deck.U.el = m.el; if (isFinite(m.z)) deck.U.zoom = clamp(m.z, .35, 2.5);
    const k = clamp(m.k | 0, 0, deck.STEPS.length - 1), f = clamp(+m.f || 0);
    if (deck.MODE === 'screen') { deck.remotePos = {k, f}; deck.followRemote = true; }
    else { S.lastApply = performance.now(); deck.scrollToPos(k, f); }      // a second control device mirrors the first
  }
  function sendState(force) {
    if (S.role !== 'ctrl' || !S.ws || S.ws.readyState !== 1) return; const now = performance.now(); if (!force && now - S.lastApply < 500) return;
    const {k, f} = deck.posFromScroll(), U = deck.U, m = JSON.stringify({t: 's', k, f: +f.toFixed(3), az: +U.az.toFixed(3), el: +U.el.toFixed(3), z: +U.zoom.toFixed(3), lang: deck.lang, r: deck.rev});
    if (!force && (m === S.lastSent || now - S.lastSendT < 66)) return; S.lastSent = m; S.lastSendT = now; try { S.ws.send(m); } catch (e) {}
  }
  deck.onFrame = () => sendState(false);
  deck.onLang(() => { PANEL.sig = ''; ui(); sendState(true); });

  const base = () => location.pathname;
  const linkScreen = () => S.tok ? `${S.host && !LOCAL ? 'https://' + S.host : location.origin}${base()}?s=${S.room}-${S.tok}` : '';
  const linkRemote = () => `${location.origin}${base()}?room=${S.room}&key=${S.key}`;
  function setURL(on) { const q = new URL(location.href); if (on) { q.searchParams.set('room', S.room); q.searchParams.set('key', S.key); } else { q.searchParams.delete('room'); q.searchParams.delete('key'); } history.replaceState(null, '', q); }
  async function claimRoom() {
    S.room = await roomFrom(S.fp, S.attempt); S.role = 'ctrl';
    try { localStorage.setItem('sr-room', JSON.stringify({room: S.room, key: S.key, fp: S.fp, attempt: S.attempt})); } catch (e) {}
    setURL(true); connect(); PANEL.sig = ''; ui();
  }
  async function startPresent() {
    if (!S.room) {
      if (!CFG.public && !ADMIN) { $('ppanel').hidden = false; $('ppanel').innerHTML = `<h3>${esc(t().title)}</h3><div class="st">${esc(t().denied)}</div>`; return; }
      let r = null; try { r = JSON.parse(localStorage.getItem('sr-room') || 'null'); } catch (e) {}
      if (CFG.public) {   // same device → same room and same control key, in any tab or after clearing storage
        S.fp = await fingerprint(); S.key = (await sha('key:' + S.fp)).slice(0, 24); S.attempt = r && r.fp === S.fp ? r.attempt | 0 : 0; $('ppanel').hidden = false; await claimRoom(); return; }
      S.key = r && r.key || rid(20, AL);
      S.room = r && r.room || rid(5, CODE); S.role = 'ctrl'; try { localStorage.setItem('sr-room', JSON.stringify({room: S.room, key: S.key})); } catch (e) {} setURL(true); connect();
    }
    $('ppanel').hidden = false; PANEL.sig = ''; ui();
  }
  function endPresent() {
    sendCfg({exp: 0});
    setTimeout(() => { const ws = S.ws; Object.assign(S, {room: null, role: null, ws: null, ok: false, tok: null, exp: 0}); if (ws) try { ws.close(); } catch (e) {} try { localStorage.removeItem('sr-room'); } catch (e) {} setURL(false); $('ppanel').hidden = true; ui(); }, 250);
  }

  // ---------- panel with an iPhone-style wheel picker for the link's lifetime ----------
  const PANEL = {sig: '', W: null};
  function wheelCol(vals, unit, init, onChange) {
    const col = document.createElement('div'), Hh = 36; col.className = 'wcol';
    col.innerHTML = '<div class="wpad"></div>' + vals.map(v => `<div class="wit">${v} ${esc(unit)}</div>`).join('') + '<div class="wpad"></div>';
    const idx = () => clamp(Math.round(col.scrollTop / Hh), 0, vals.length - 1), mark = () => { const i = idx(); col.querySelectorAll('.wit').forEach((d, j) => d.classList.toggle('on', j === i)); };
    requestAnimationFrame(() => { col.scrollTop = Math.max(0, vals.indexOf(init)) * Hh; mark(); });
    let h = 0; col.addEventListener('scroll', () => { clearTimeout(h); h = setTimeout(() => { mark(); onChange(); }, 90); });
    col.addEventListener('click', e => { const it = e.target.closest('.wit'); if (it) col.scrollTo({top: [...col.querySelectorAll('.wit')].indexOf(it) * Hh, behavior: 'smooth'}); });
    return {el: col, get: () => vals[idx()]};
  }
  const wheelMs = () => PANEL.W ? PANEL.W.reduce((a, w) => a + w.get() * w.ms, 0) : DEF_MS;
  const fmtLeft = ms => { const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? `${d}${t().units[0]} ${h}${t().units[1]}` : `${h}:${two(m)}:${two(s % 60)}`; };
  function renderPanel() {
    const x = t(), pn = $('ppanel');
    pn.innerHTML = `<h3>${esc(x.title)}</h3>
      ${S.fp ? `<div><div class="lb">${esc(x.fp)}</div><div class="fp">${esc(S.fp.slice(0, 12))}…${esc(S.fp.slice(-6))}</div></div>` : ''}
      <div><div class="lb">${esc(x.room)}</div><div class="code">${esc(S.room || '…')}</div></div>
      <div><div class="lb">${esc(x.screen)}</div><div class="row"><input id="pLink" readonly aria-label="${esc(x.screen)}"><button data-c="s">${esc(x.copy)}</button><button data-o="1">${esc(x.open)}</button></div></div>
      <div><div class="lb">${esc(x.valid)}</div><div class="exps" id="pExp"></div><div class="wheel" id="pWheel"></div><div class="exps" id="pTo"></div>
        <div class="btns"><button class="pri" data-set="1">${esc(x.set)}</button><button data-kill="1">${esc(x.kill)}</button><button data-renew="1">${esc(x.renew)}</button></div></div>
      <div><div class="lb">${esc(x.remote)}</div><div class="row"><input id="pRem" readonly aria-label="${esc(x.remote)}"><button data-c="r">${esc(x.copy)}</button></div></div>
      <div class="st" id="pSt"></div>
      <div class="foot"><button data-e="1">${esc(x.end)}</button><button data-x="1" aria-label="${esc(x.close)}">✕</button></div>`;
    const left = S.exp > Date.now() ? S.exp - Date.now() : DEF_MS, maxH = CFG.maxHours, tick = () => updatePanel();
    const cols = [];
    if (maxH > 24) cols.push([[...Array(Math.min(31, Math.floor(maxH / 24)) + 1).keys()], x.units[0], Math.floor(left / 864e5), 864e5]);
    cols.push([[...Array(maxH > 24 ? 24 : maxH + 1).keys()], x.units[1], maxH > 24 ? Math.floor(left % 864e5 / 36e5) : Math.floor(left / 36e5), 36e5]);
    cols.push([[...Array(12).keys()].map(i => i * 5), x.units[2], Math.round(left % 36e5 / 3e5) * 5 % 60, 6e4]);
    PANEL.W = cols.map(([v, u, i, ms]) => Object.assign(wheelCol(v, u, i, tick), {ms}));
    PANEL.W.forEach(w => $('pWheel').appendChild(w.el)); updatePanel();
  }
  function updatePanel() {
    const pn = $('ppanel'); if (pn.hidden || !$('pExp')) return; const x = t(), now = Date.now(), live = S.tok && S.exp > now;
    $('pLink').value = S.tok ? (live ? linkScreen() : '—') : x.gen; $('pRem').value = S.room ? linkRemote() : '';
    const e = $('pExp'); e.className = 'exps' + (live || !S.tok ? '' : ' dead'); e.innerHTML = S.tok ? (live ? x.expAt(esc(fmtD(S.exp)), esc(fmtLeft(S.exp - now))) : x.dead) : '';
    const ms = Math.min(wheelMs(), CFG.maxHours * 36e5); $('pTo').textContent = ms > 0 ? x.to(fmtD(now + ms)) : '';
    $('pSt').innerHTML = `${S.note ? esc(S.note) + '<br>' : ''}${S.ok ? `<b>${esc(x.on)}</b> · ${esc(x.views(S.views))}` : esc(x.conn)}<br>${esc(x.tip)}`;
  }
  setInterval(updatePanel, 1000);
  function ui() {
    const x = t();
    if (deck.MODE === 'screen') { if (S.dead) return; const el = $('sstat'); el.hidden = false; el.textContent = S.room ? (S.ok ? x.sOk : (S.retry > 1000 ? x.lost : x.sWait)) : x.sLocal; el.style.opacity = 1; clearTimeout(ui.h); if (!S.room || S.ok) ui.h = setTimeout(() => el.style.opacity = 0, 4000); return; }
    const b = $('bPresent'); b.hidden = !(CFG.public || ADMIN || S.room); b.textContent = S.room ? `● ${S.room}` : x.present; b.classList.toggle('on', !!S.room);
    const pn = $('ppanel'); pn.setAttribute('aria-label', x.title); if (pn.hidden || !S.room) return;
    const sig = [x.title, S.room, !!S.fp].join('|'); if (PANEL.sig !== sig) { PANEL.sig = sig; renderPanel(); } else updatePanel();
  }
  $('ppanel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const x = t();
    if (b.dataset.c) { const v = b.dataset.c === 's' ? linkScreen() : linkRemote(); if (!v) return; const inp = b.parentElement.querySelector('input'), done = () => { b.textContent = x.copied; setTimeout(() => b.textContent = x.copy, 1400); };
      const fb = () => { inp.select(); try { document.execCommand('copy'); } catch (_) {} done(); }; navigator.clipboard ? navigator.clipboard.writeText(v).then(done, fb) : fb(); }
    else if (b.dataset.o) { const v = linkScreen(); if (v) window.open(v, 'sr-screen'); }
    else if (b.dataset.set) { const ms = Math.min(wheelMs(), CFG.maxHours * 36e5); sendCfg({exp: ms > 0 ? Date.now() + ms : 0}); }
    else if (b.dataset.kill) sendCfg({exp: 0});
    else if (b.dataset.renew) sendCfg({tok: rid(16, AL), host: pickHost(), exp: Date.now() + Math.max(Math.min(wheelMs(), CFG.maxHours * 36e5), 6e4)});
    else if (b.dataset.e) endPresent(); else if (b.dataset.x) { $('ppanel').hidden = true; ui(); }
  });
  $('bPresent').onclick = () => { if (S.room && !$('ppanel').hidden) { $('ppanel').hidden = true; ui(); } else startPresent(); };

  // ---------- start ----------
  if (deck.MODE === 'screen') {
    const m = /^([A-Za-z0-9]{4,16})-([A-Za-z0-9]{10,40})$/.exec(QS.get('s') || '');
    if (m) { S.room = m[1].toUpperCase(); S.tok = m[2]; S.role = 'view'; connect(); }
    let idle = 0; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2500); }; addEventListener('mousemove', wake); wake();
  } else {
    const r = (QS.get('room') || '').toUpperCase(), k = QS.get('key') || '';
    if (/^[A-Z0-9]{4,16}$/.test(r) && /^[A-Za-z0-9]{8,64}$/.test(k)) { S.room = r; S.key = k; S.role = 'ctrl'; connect(); }    // control link
    else if (k || ADMIN) {                                                                                                  // admin link (private mode)
      if (QS.has('key')) { const q = new URL(location.href); q.searchParams.delete('key'); history.replaceState(null, '', q); }
      fetch('/api/admin?key=' + encodeURIComponent(k || ADMIN), {cache: 'no-store'}).then(res => { if (res.status === 204) { ADMIN = k || ADMIN; try { localStorage.setItem('sr-admin', ADMIN); } catch (e) {} } else if (res.status === 403) { ADMIN = null; try { localStorage.removeItem('sr-admin'); } catch (e) {} } ui(); }, () => {});
    }
  }
  ui();
}
