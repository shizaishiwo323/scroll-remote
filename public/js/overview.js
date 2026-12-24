// The page overview: a column of thumbnails that takes the place of the narration while it is open (button at the top left).
// For everyone: click a thumbnail to go to that page, drag the right edge to change the width.
// While editing (editor.js sets deck.pageTools): click, Shift + click and Ctrl / ⌘ + click select; drag the selection to
// another place; Delete removes; Ctrl / ⌘ + C, X, V, D copy, cut, paste, duplicate. Narration belongs to its page and goes along.
// Copied pages can also be pasted in another deck (carry.js). Ctrl / ⌘ + V is the paste event, which editor.js takes.
// Whoever may edit sees the last round of changes (lastRound in doc.js): an orange frame = changed, a green one = new. What is
// changed while editing is marked at once.
// While editing or annotating, a speech bubble on a thumbnail = the page has annotations not handled yet; a click on it shows them.
import {clamp} from './engine.js';
import {lastRound} from './doc.js';

const TX = {
  zh: {open: '展开缩略图', close: '收起缩略图', list: '页面缩略图', width: '调整缩略图栏宽度', pages: n => `${n} 页`, sel: n => `已选 ${n} 页`, copy: '复制', paste: '粘贴', del: '删除', chg: '上次改动', new: '上次新增', note: '有批注，点气泡查看', cur: {chg: '这次改动', new: '这次新增'}},
  en: {open: 'Show thumbnails', close: 'Hide thumbnails', list: 'Page thumbnails', width: 'Width of the thumbnails', pages: n => `${n} pages`, sel: n => `${n} selected`, copy: 'Copy', paste: 'Paste', del: 'Delete', chg: 'Changed', new: 'New', note: 'Annotated: click the bubble to see', cur: {chg: 'Changed just now', new: 'New, just now'}},
};
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16M5.5 8.5h2M5.5 12h2M5.5 15.5h2"/></svg>';
const BUBBLE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>';
const AGAIN = [300, 1000, 3000, 8000, 20000];      // a new picture is painted again after these times: photos and formulas may still have been loading
const DEF = 300, MIN = 190, mk = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; if (parent) parent.append(e); return e; };
const store = (k, v) => { try { return v == null ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch (e) { return null; } };

export function initOverview(deck) {
  if (deck.MODE !== 'normal') return;
  const t = () => TX[deck.lang] || TX.en, body = document.body, tools = () => deck.pageTools;
  const bt = mk('button', 'ovbt', body), pn = mk('aside', 'ovw', body), hd = mk('div', 'ovhd', pn), cnt = mk('span', 'cnt', hd), list = mk('div', 'ovls', pn), grip = mk('div', 'ovrs', pn), line = mk('div', 'ovln', list);
  bt.type = 'button'; bt.innerHTML = ICON; list.tabIndex = grip.tabIndex = 0; line.hidden = true; pn.id = 'ovw'; bt.setAttribute('aria-controls', 'ovw');
  list.setAttribute('role', 'listbox'); grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical');
  const button = (name, run) => { const b = mk('button', 'tbtn', hd); b.type = 'button'; b.dataset.b = name; b.onclick = () => { run(); list.focus({preventScroll: true}); }; return b; };
  const bCopy = button('copy', () => copy()), bPaste = button('paste', () => tools().button()), bDel = button('del', () => remove()); bDel.classList.add('warn');

  let open = false, items = [], act = null, anchor = null, clip = {id: null, list: [], busy: false}, later = 0; const sel = new Set(), byKey = new Map();      // act = the page on the stage
  const at = key => items.findIndex(i => i.key === key), shown = () => items.map(i => i.key), chosen = () => shown().filter(k => sel.has(k));
  const only = key => { sel.clear(); if (key != null) sel.add(key); anchor = key; };
  const go = key => { const i = at(key); if (i < 0) return; act = key; deck.jump(deck.firstOf[i] + 1); };

  // ---------- which pages were changed ----------
  let last = lastRound(null), start = null;                                                    // start = the pages when editing began
  const look = v => JSON.stringify([v.title, v.ed, v.steps]);
  const fresh = it => body.classList.contains('peeking') ? it.how : it.how = !start || body.classList.contains('noting') ? null : !start.has(it.key) ? 'new' : start.get(it.key) !== it.look ? 'chg' : null;      // a preview changes nothing
  const refresh = async () => {
    if (!open || !deck.readLog) return; const notes = tools() && tools().readNotes().then(mark), L = await deck.readLog().catch(() => null);
    if (L) { last = lastRound(L); mark(); } await notes;
  };
  const day = at => new Date(at).toLocaleString(deck.lang === 'zh' ? 'zh-CN' : 'en', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false});

  // ---------- thumbnails ----------
  const inView = new IntersectionObserver(L => L.forEach(e => { const it = byKey.get(e.target.dataset.key); if (it) it.near = e.isIntersecting; }), {root: list, rootMargin: '400px 0px'});
  const redo = it => { it.next = 0; it.n = 0; };
  const pixels = it => Math.round(clamp(it.cv.clientWidth * Math.min(devicePixelRatio || 1, 2), 160, 800));
  new ResizeObserver(() => items.forEach(it => { if (it.w && pixels(it) > it.w * 1.15) redo(it); })).observe(list);
  function sync() {                                                                            // after every change of the pages
    clearTimeout(later); later = 0; if (!open) return;
    const all = deck.doc && deck.doc.scenes && deck.doc.scenes['*'], had = new Set(byKey.keys());
    items = deck.VIEW.map((v, i) => {
      let it = byKey.get(v.key); had.delete(v.key);
      if (!it) { const el = mk('div', 'ovit'); it = {key: v.key, el, n: 0, next: 0}; it.no = mk('span', 'n', el); it.cv = mk('canvas', '', el); it.nb = mk('span', 'ovnb', el); it.nb.innerHTML = BUBBLE; it.nb.hidden = true; el.dataset.key = v.key; el.setAttribute('role', 'option'); byKey.set(v.key, it); inView.observe(el); }
      it.no.textContent = i + 1; it.el.id = 'ov' + i; it.title = deck.T(v.title); it.look = look(v);
      const sig = JSON.stringify([deck.lang, v.ed, v.part, v.steps.map(s => s.uid), all]); if (sig !== it.sig) { it.sig = sig; redo(it); }
      return it;
    });
    for (const k of had) { const it = byKey.get(k); inView.unobserve(it.el); it.el.remove(); byKey.delete(k); sel.delete(k); }
    items.forEach((it, i) => { if (list.children[i] !== it.el) list.insertBefore(it.el, list.children[i] || null); });       // the insertion line stays last
    if (!tools()) sel.clear(); if (anchor != null && !byKey.has(anchor)) anchor = null;
    if (drag) stop(); mark();
  }
  function mark() {
    const x = t(), n = chosen().length, edit = !!tools(), noted = edit ? tools().noted() : new Set();
    items.forEach((it, i) => { const on = sel.has(it.key), cur = it.key === act; it.el.classList.toggle('sel', on); it.el.classList.toggle('cur', cur); it.el.setAttribute('aria-selected', edit ? on : cur);
      const now = fresh(it), old = last.pages.get(it.key), how = now === 'new' || old === 'new' ? 'new' : now || old, nb = noted.has(it.key), s = [!how ? '' : now ? x.cur[now] : `${x[how]} ${day(last.at)}`, nb ? x.note : ''].filter(Boolean).join('\n'); it.nb.hidden = !nb;
      it.el.classList.toggle('chg', how === 'chg'); it.el.classList.toggle('new', how === 'new'); it.el.title = it.title + (s ? '\n' + s : ''); it.el.setAttribute('aria-label', `${i + 1} ${it.title}${s ? ', ' + s.replace('\n', ', ') : ''}`);
      if (cur) list.setAttribute('aria-activedescendant', 'ov' + i); });
    cnt.textContent = n > 1 ? x.sel(n) : x.pages(items.length); list.setAttribute('aria-multiselectable', edit);
    [bCopy, bPaste, bDel].forEach(b => { b.hidden = !edit; b.textContent = x[b.dataset.b]; }); bCopy.disabled = !n; bDel.disabled = !n || n >= items.length;
  }
  const reveal = key => {                                                                      // scroll the list, and only the list, to this thumbnail
    const it = byKey.get(key); if (!it) return; const a = it.el.offsetTop, b = a + it.el.offsetHeight;
    if (a < list.scrollTop + 4) list.scrollTop = a - 10; else if (b > list.scrollTop + list.clientHeight - 4) list.scrollTop = b - list.clientHeight + 10;
  };

  // ---------- changing the pages ----------
  const copy = () => { if (tools() && sel.size) clip = tools().copy([...sel]); };
  function paste(from = clip.list) {
    if (!tools() || !from.length) return; const last = open && chosen().pop() || deck.cur.v.key, ids = tools().paste(from, last);
    if (!open) { deck.jump(deck.firstOf[deck.VIEW.findIndex(v => v.key === ids[0])] + 1); return; }
    sel.clear(); ids.forEach(k => sel.add(k)); anchor = ids[0]; go(ids[0]); mark(); reveal(ids[ids.length - 1]); reveal(ids[0]);
  }
  function remove() {
    const keys = chosen(); if (!tools() || !keys.length) return;
    const rest = shown(), i = rest.indexOf(keys[keys.length - 1]), next = rest.slice(i + 1).find(k => !sel.has(k)) ?? rest.slice(0, i).reverse().find(k => !sel.has(k));
    if (!tools().remove(keys)) return; only(next); go(next); mark(); reveal(next);
  }

  const openNote = key => { only(key); act = key; mark(); tools().openNote(key); };

  // ---------- mouse: click, drag ----------
  let drag = null;
  function click(key, e) {
    const mod = e.ctrlKey || e.metaKey;
    if (!tools() || !(e.shiftKey || mod)) { if (tools()) only(key); go(key); mark(); return; }
    if (e.shiftKey) { if (anchor == null) anchor = act; const a = at(anchor), b = at(key); if (!mod) sel.clear(); shown().slice(Math.min(a, b), Math.max(a, b) + 1).forEach(k => sel.add(k)); }
    else { sel.has(key) ? sel.delete(key) : sel.add(key); anchor = key; }
    mark();
  }
  function aim() {                                                                             // where the dragged pages would go: next to the nearest thumbnail
    const {x, y} = drag, R = items.map(i => i.el.getBoundingClientRect()), off = r => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    let i = 0; R.forEach((r, j) => { if (off(r) < off(R[i])) i = j; });
    const one = R.length < 2 || R[1].top > R[0].top + 1, r = R[i], el = items[i].el, after = one ? y > (r.top + r.bottom) / 2 : x > (r.left + r.right) / 2;
    drag.before = after ? (items[i + 1] || {}).key : items[i].key; line.hidden = false;
    const s = one ? [el.offsetLeft + 36, el.offsetTop + (after ? el.offsetHeight : -4), el.offsetWidth - 36, 4] : [el.offsetLeft + (after ? el.offsetWidth : -4), el.offsetTop, 4, el.offsetHeight];
    ['left', 'top', 'width', 'height'].forEach((k, j) => line.style[k] = s[j] + 'px');
  }
  function stop() { if (!drag) return; if (drag.ghost) drag.ghost.remove(); items.forEach(i => i.el.classList.remove('mv')); line.hidden = true; drag = null; }
  list.addEventListener('pointerdown', e => {
    const el = e.target.closest('.ovit'); if (e.button || !el) return; e.preventDefault(); if (document.activeElement && document.activeElement !== body) document.activeElement.blur(); list.focus({preventScroll: true});
    drag = {key: el.dataset.key, note: !!e.target.closest('.ovnb'), x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, id: e.pointerId};
  });
  list.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return; drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.ghost) {
      if (!tools() || Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 6) return;
      if (!sel.has(drag.key)) { only(drag.key); mark(); } try { list.setPointerCapture(e.pointerId); } catch (_) {}
      const g = drag.ghost = mk('div', 'ovgh', body), c = mk('canvas', '', g), from = byKey.get(drag.key).cv; c.width = from.width; c.height = from.height; c.getContext('2d').drawImage(from, 0, 0); if (sel.size > 1) mk('b', '', g).textContent = sel.size;
      items.forEach(i => i.el.classList.toggle('mv', sel.has(i.key)));
    }
    drag.ghost.style.left = drag.x + 14 + 'px'; drag.ghost.style.top = drag.y + 10 + 'px'; aim();
  });
  list.addEventListener('pointerup', e => {
    const d = drag; if (!d || e.pointerId !== d.id) return; stop();
    if (!d.ghost) { if (byKey.has(d.key)) d.note && tools() ? openNote(d.key) : click(d.key, e); return; }
    if (tools()) { const keys = chosen(); tools().move(keys, d.before); mark(); reveal(keys[0]); }
  });
  list.addEventListener('pointercancel', stop); addEventListener('blur', stop);

  // ---------- keys, while the overview has the focus ----------
  addEventListener('keydown', e => {
    if (!open || e.isComposing) return; const done = () => { e.preventDefault(); e.stopImmediatePropagation(); }, mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (drag && drag.ghost && k === 'escape') { done(); stop(); return; }
    if (!pn.contains(e.target) || e.target === grip || e.altKey) return;
    if (tools()) {
      const run = mod && !e.shiftKey ? {a: () => { shown().forEach(q => sel.add(q)); mark(); }, c: copy, x: () => { if (sel.size < items.length) { copy(); remove(); } }, d: () => paste(tools().clip([...sel]))}[k] : !mod && (k === 'delete' || k === 'backspace') ? remove : null;
      if (run) { done(); run(); return; }
    }
    const cols = Math.max(1, items.filter(i => i.el.offsetTop === items[0].el.offsetTop).length), i = at(act), d = {arrowup: -cols, arrowdown: cols, arrowleft: -1, arrowright: 1, home: -items.length, end: items.length}[k];
    if (!d || mod) return; done(); const key = items[clamp(i + d, 0, items.length - 1)].key;
    if (tools()) { if (e.shiftKey) { const a = at(anchor ?? act), b = at(key); anchor = items[a].key; sel.clear(); shown().slice(Math.min(a, b), Math.max(a, b) + 1).forEach(q => sel.add(q)); } else only(key); }
    go(key); mark(); reveal(key);
  }, true);

  // ---------- width ----------
  let width = +store('sr-ovw') || DEF;
  const most = () => Math.max(MIN, Math.min(innerWidth * .65, innerWidth - 480)), setW = w => { width = Math.round(clamp(w, MIN, most())); deck.keepPos(() => body.style.setProperty('--ovw', width + 'px')); grip.setAttribute('aria-valuenow', width); };
  grip.onpointerdown = e => { if (e.button) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add('on'); const off = width - e.clientX; grip.onpointermove = q => setW(q.clientX + off); };
  grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; grip.classList.remove('on'); store('sr-ovw', width); };
  grip.ondblclick = () => { setW(DEF); store('sr-ovw', width); };
  grip.onkeydown = e => { const d = {ArrowLeft: -20, ArrowRight: 20}[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); setW(width + d); store('sr-ovw', width); } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && tools()) refresh(); });      // annotations made meanwhile in another window
  addEventListener('resize', () => { if (open && width > most()) setW(width); });

  // ---------- open, close, follow the stage ----------
  const label = () => { const x = t(), s = open ? x.close : x.open; bt.title = s; bt.setAttribute('aria-label', s); bt.setAttribute('aria-expanded', open); list.setAttribute('aria-label', x.list); pn.setAttribute('aria-label', x.list); grip.title = x.width; grip.setAttribute('aria-label', x.width); };
  function toggle(on = !open) {
    if (on === open) return; if (document.activeElement && document.activeElement !== body && document.activeElement !== bt) document.activeElement.blur();      // takes over a sentence that is being typed
    stop(); open = on; deck.keepPos(() => { body.classList.toggle('ovopen', on); if (on) body.style.setProperty('--ovw', clamp(width, MIN, most()) + 'px'); }); label(); if (!on) return;
    act = deck.cur ? deck.cur.v.key : null; if (tools()) only(act); sync(); reveal(act); refresh();
  }
  bt.onclick = () => toggle(); deck.onLang(label); label(); deck.overview = {toggle, refresh, paste, has: n => open && pn.contains(n), get clip() { return clip; }, get open() { return open; }};
  let was = false, seen = null;                                                                // was = editing, seen = the page on the stage in the last frame
  deck.onPages.push(() => {                                                                    // during a gesture on the stage only now and then
    if (!!tools() !== was) { was = !was; start = was ? new Map(deck.VIEW.map(v => [v.key, look(v)])) : null; if (was && open) only(act); sync(); if (was) refresh(); return; }
    if (items.length !== deck.VIEW.length || items.some((it, i) => it.key !== deck.VIEW[i].key)) sync(); else if (!later) later = setTimeout(sync, 200);
  });
  deck.onFrames.push(() => {
    if (!open) return; const now = performance.now(), key = deck.cur.v.key;
    if (key !== seen) { seen = key; if (key !== act) { act = key; if (tools() && sel.size < 2) only(key); mark(); } if (!drag) reveal(key); }
    if (drag && drag.ghost) { const r = list.getBoundingClientRect(), v = drag.y < r.top + 50 ? drag.y - r.top - 50 : drag.y > r.bottom - 50 ? drag.y - r.bottom + 50 : 0; if (v) { list.scrollTop += clamp(v, -60, 60) * .3; aim(); } }
    for (const it of items) if (it.near && now >= it.next) { it.w = pixels(it); deck.thumb(it.key, it.cv, it.w); it.next = it.n < AGAIN.length ? now + AGAIN[it.n++] : Infinity; }
  });
}
