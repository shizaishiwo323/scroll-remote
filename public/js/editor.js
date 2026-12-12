// The on-page editor. Loaded by edit.js when the presenter presses "Edit".
// Stage: click selects, drag moves, double click edits the text, Delete removes; new items come from the toolbar or a
// pasted picture. Narration column: click a sentence or a title and type. Nothing is sent until "Save".
// Every change goes through commit() / touch(), which mutate a copy of the edit document (format: see doc.js).
import {pageOrder, blockRange, setL, sameSrc, norm, toDyn} from './doc.js';

const COLORS = ['#EEF2F8', '#F2C14E', '#7CC4FF', '#7EE0A1', '#FF8A7A', '#B794F6', '#8E9AAE'];
const TX = {
  zh: {text: '文字', math: '公式', img: '图片', box: '方框', arrow: '箭头', mask: '遮挡', step: '讲稿步', page: '新页', undo: '撤销', redo: '重做', log: '改动记录', exp: '导出', save: '保存', saved: '已保存', dirty: '有未保存的改动',
    hint: '点大屏上的文字选中，双击改字，拖动移位，Delete 删除；左边的讲稿和标题直接点开就能改。', draw: n => `在大屏上拖出${n}的范围`, newText: '双击改这段文字', newStep: '在这里写这一步的讲稿。', newPage: '新的一页',
    del: '删除', reset: '恢复原样', same: '本页相同文字一起改', dyn: '这段文字里的数字会随动画变化，用 {1} {2} 表示，请保留', from: '从', until: '到', stepN: n => `第 ${n} 步`, width: '换行宽度', auto: '不换行',
    addStep: '＋ 下面加一步', delStep: '删除这步', addPage: '＋ 后面加一页', delPage: '删除本页', up: '上移本页', down: '下移本页', undone: '已删除，可以撤销', last: '至少要留一页', noChange: '还没有改动', restore: '恢复', go: '查看', gone: '原文已变，未生效',
    hist: '历史版本', load: '载入', loaded: r => `已载入第 ${r} 版，保存后生效`, conflict: '别的设备已经保存了新版本', theirs: '载入新版本', mine: '用我的覆盖', draft: '已恢复上次没保存的草稿', leave: '还有改动没保存', saveExit: '保存并退出', drop: '放弃改动', fail: e => '保存失败：' + e, up1: '正在上传图片…', upFail: e => '图片上传失败：' + e,
    k: {text: '改大屏文字', math: '改公式', img: '改图片', hide: '删除大屏内容', steps: '改讲稿', stepHide: '删除讲稿步', add: '新增讲稿步', title: '改标题', page: '新增页面', pageHide: '删除页面', block: '新增', intro: '改开头 / 结尾', order: '调整页面顺序'}, all: '所有页', localNote: '本机模式：只存在这个浏览器里，用“导出”得到 doc.json'},
  en: {text: 'Text', math: 'Formula', img: 'Picture', box: 'Box', arrow: 'Arrow', mask: 'Cover', step: 'Step', page: 'Page', undo: 'Undo', redo: 'Redo', log: 'Changes', exp: 'Export', save: 'Save', saved: 'Saved', dirty: 'Unsaved changes',
    hint: 'Stage: click a text to select it, double-click to edit, drag to move, Delete to remove. Narration and titles on the left: click and type.', draw: n => `Drag on the stage to draw: ${n}`, newText: 'Double-click to edit this text', newStep: 'Narration of this step.', newPage: 'New page',
    del: 'Delete', reset: 'Restore', same: 'Change all equal texts on this page', dyn: 'Numbers in this text change with the animation; they are written {1} {2}, keep them', from: 'From', until: 'to', stepN: n => `step ${n}`, width: 'Wrap width', auto: 'no wrap',
    addStep: '+ Add a step below', delStep: 'Delete step', addPage: '+ Add a page after', delPage: 'Delete page', up: 'Move page up', down: 'Move page down', undone: 'Deleted; Undo brings it back', last: 'At least one page has to stay', noChange: 'No changes yet', restore: 'Restore', go: 'Show', gone: 'source text changed, not applied',
    hist: 'Earlier versions', load: 'Load', loaded: r => `Version ${r} loaded; save to publish it`, conflict: 'Another device saved a newer version', theirs: 'Load the newer one', mine: 'Overwrite with mine', draft: 'Unsaved draft restored', leave: 'There are unsaved changes', saveExit: 'Save and exit', drop: 'Discard', fail: e => 'Could not save: ' + e, up1: 'Uploading the picture…', upFail: e => 'Upload failed: ' + e,
    k: {text: 'Stage text', math: 'Formula', img: 'Picture', hide: 'Deleted stage item', steps: 'Narration', stepHide: 'Deleted step', add: 'Added step', title: 'Title', page: 'Added page', pageHide: 'Deleted page', block: 'Added', intro: 'Opening / ending', order: 'Page order'}, all: 'all pages', localNote: 'Local mode: kept in this browser only; “Export” gives doc.json'},
};
const el = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) k === 'class' ? e.className = v : k.startsWith('on') ? e[k] = v : v === false || v == null ? 0 : e.setAttribute(k, v === true ? '' : v); e.append(...kids.filter(k => k != null)); return e; };
const rid = p => p + [...crypto.getRandomValues(new Uint32Array(2))].map(v => v.toString(36)).join('').slice(0, 9);
const clone = o => JSON.parse(JSON.stringify(o));
let close = null;
export const closeEditor = () => close && close();

export async function openEditor(deck, api, onToggle) {
  if (deck.editing) return;
  const t = () => TX[deck.lang] || TX.en, stage = deck.stage, {draw} = deck, body = document.body;
  let doc = clone(deck.doc || {}), base = doc.rev || 0, dirty = false, undo = [], redo = [], sel = null, tool = null;
  doc.v = 1; doc.scenes = doc.scenes || {};
  deck.editing = true; body.classList.add('editing'); draw.hits = [];

  // ---------------------------------------------------------------- changing the document
  const cur = () => deck.cur || {v: deck.VIEW[0], st: deck.STEPS[0], k: 0, p: 0};
  const ed = key => doc.scenes[key] = doc.scenes[key] || {};
  const list = (key, name) => { const e = ed(key); return e[name] = e[name] || []; };
  let draftT = 0;
  const mark = () => { dirty = true; clearTimeout(draftT); draftT = setTimeout(() => api.ls.set('sr-draft', JSON.stringify({base, doc})), 400); status(); };
  const snap = () => { undo.push(JSON.stringify(doc)); if (undo.length > 100) undo.shift(); redo = []; };
  const touch = () => { deck.setDoc(doc, {dom: false}); mark(); };                             // during a gesture: the caller has called snap()
  const commit = (fn, {dom = true} = {}) => { snap(); fn(); deck.setDoc(doc, {dom}); mark(); };
  const travel = (a, b) => { if (!a.length) return; b.push(JSON.stringify(doc)); doc = JSON.parse(a.pop()); select(null); deck.setDoc(doc); mark(); };
  const prune = () => {                                                                         // drop edits that change nothing
    for (const [k, e] of Object.entries(doc.scenes)) {
      if (e.edits) e.edits = e.edits.filter(x => x.hide || x.text != null || x.dx || x.dy || (x.k && x.k !== 1) || x.c);
      if (e.steps) e.steps = e.steps.filter(x => x.hide || x.text != null);
      for (const n of ['edits', 'steps', 'add', 'blocks']) if (e[n] && !e[n].length) delete e[n];
      if (!Object.keys(e).length) delete doc.scenes[k];
    }
  };

  // ---------------------------------------------------------------- toolbar, message line, overlay
  const layer = el('div', {class: 'edlayer'}), hov = el('div', {class: 'edbox hov', hidden: true}), box = el('div', {class: 'edbox', hidden: true}, el('i')), pop = el('div', {class: 'edpop', hidden: true}), log = el('div', {class: 'edlog', hidden: true});
  layer.append(hov, box); stage.append(layer);
  const B = (name, label, onclick, o = {}) => el('button', {type: 'button', class: 'tbtn ' + (o.class || ''), onclick, title: o.title, 'data-b': name}, label);
  const bar = el('div', {class: 'edbar'}), msg = el('div', {class: 'edmsg', role: 'status'});
  let msgT = 0;
  const say = (s, acts = [], keep = false) => { clearTimeout(msgT); msg.textContent = ''; msg.append(el('span', {}, s), ...acts.map(([l, f]) => B('', l, () => { status(); f(); }))); if (!keep) msgT = setTimeout(status, 5000); };
  const status = () => { clearTimeout(msgT); msg.textContent = tool ? t().draw(t()[tool]) : dirty ? t().dirty : api.local ? t().localNote : t().hint; const s = bar.querySelector('[data-b=save]'); if (s) { s.disabled = !dirty; bar.querySelector('[data-b=undo]').disabled = !undo.length; bar.querySelector('[data-b=redo]').disabled = !redo.length; } };
  const file = el('input', {type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: () => { if (file.files[0]) addImage(file.files[0]); file.value = ''; }});
  function buildToolbar() {
    const x = t(), hasMath = !!(window.MathJax && window.MathJax.tex2svg); bar.textContent = '';
    bar.append(
      el('div', {class: 'grp'}, B('text', '＋ ' + x.text, () => addBlock({type: 'text', text: x.newText, s: 44, w: 0})), hasMath ? B('math', '＋ ' + x.math, () => addBlock({type: 'math', text: 'y = \\frac{a}{b}', s: 56})) : null, B('img', '＋ ' + x.img, () => file.click()),
        ...['box', 'arrow', 'mask'].map(n => B(n, '＋ ' + x[n], () => { tool = tool === n ? null : n; select(null); layer.classList.toggle('cross', !!tool); status(); }))),
      el('div', {class: 'grp'}, B('step', '＋ ' + x.step, () => addStep(cur().k)), B('page', '＋ ' + x.page, () => addPage(cur().v.key))),
      el('div', {class: 'grp'}, B('undo', x.undo, () => travel(undo, redo)), B('redo', x.redo, () => travel(redo, undo)), B('log', x.log, toggleLog), B('export', x.exp, exportDoc)),
      el('div', {class: 'grp'}, B('save', x.save, () => save(), {class: 'pri'})), file);
    status();
  }
  stage.before(bar, msg); body.append(pop, log);

  // ---------------------------------------------------------------- stage items
  const unit = e => { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 1920, (e.clientY - r.top) / r.height * 1080]; };
  const near = (a, b, d = 14) => Math.abs(a[0] - b[0]) < d && Math.abs(a[1] - b[1]) < d;
  const pickAt = ([x, y]) => {
    const c = draw.hits.filter(h => h.a > .25 && x > h.box[0] - 6 && x < h.box[2] + 6 && y > h.box[1] - 6 && y < h.box[3] + 6);
    return c.sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0] || null;
  };
  const same = (h, s) => h.kind === s.kind && h.scope === s.scope && (h.src === s.src || (s.dyn && norm(h.src) === norm(s.src)));
  const find = s => {                                                                           // where the selected item is in this frame
    if (s.block) return draw.hits.find(h => h.block === s.block);
    const c = draw.hits.filter(h => same(h, s)); return c.sort((a, b) => Math.hypot(a.at[0] - s.at[0], a.at[1] - s.at[1]) - Math.hypot(b.at[0] - s.at[0], b.at[1] - s.at[1]))[0];
  };
  const keyOf = h => h.block ? {block: h.block, key: cur().v.key} : {kind: h.kind, src: h.src, raw: h.raw, at: h.at, scope: h.scope, key: h.scope};
  const blockOf = s => (doc.scenes[s.key] && doc.scenes[s.key].blocks || []).find(b => b.id === s.block);
  const editOf = s => (doc.scenes[s.key] && doc.scenes[s.key].edits || []).find(e => e.id === s.eid);
  // the edit record of a source item, created on first change
  function record(s) {
    let e = editOf(s); if (e) return e;
    e = {id: rid('e'), kind: s.kind, src: s.src}; if (s.dyn) e.dyn = true; if (s.at1) e.at = s.at.map(Math.round);
    list(s.key, 'edits').push(e); s.eid = e.id; return e;
  }
  // numbers that run with the animation; and is the same text on the page more than once?
  function study(s, h) {
    s.eid = h.e ? h.e.id : null; s.dyn = h.e ? !!h.e.dyn : false;
    if (!h.e && s.kind === 'text' && s.scope !== '*' && norm(s.src) !== s.src) {
      const vi = deck.VIEW.findIndex(v => v.key === s.key), seen = new Set([s.src]);
      for (let i = 0; i <= 60; i++) for (const q of deck.probe(vi, i / 60, i * .37)) if (q.kind === 'text' && norm(q.src) === norm(s.src) && near(q.at, s.at)) seen.add(q.src);
      s.dyn = seen.size > 3;                                                                     // a few values = different labels at the same place
    }
    const twins = draw.hits.filter(q => same(q, s) && !near(q.at, s.at)); s.twins = twins.length; s.at1 = h.e ? !!h.e.at : twins.length > 0;
  }
  function select(h) {
    if (document.activeElement && pop.contains(document.activeElement)) document.activeElement.blur();
    sel = h ? keyOf(h) : null; if (sel && !sel.block) study(sel, h); buildPop();
  }
  let live = null;                                                                              // snapshot state of the current gesture
  const begin = () => { if (!live) { live = true; snap(); } }, end = () => { live = null; };
  function nudge(dx, dy) { const b = sel.block && blockOf(sel); const e = b || record(sel); if (b) { b.x = Math.round(b.x + dx); b.y = Math.round(b.y + dy); } else { e.dx = Math.round((e.dx || 0) + dx); e.dy = Math.round((e.dy || 0) + dy); } touch(); }
  function remove() {
    if (!sel) return; const s = sel;
    commit(() => { if (s.block) { const L = list(s.key, 'blocks'); L.splice(L.findIndex(b => b.id === s.block), 1); } else record(s).hide = true; }, {dom: false});
    select(null); say(t().undone, [[t().undo, () => travel(undo, redo)]]);
  }

  // pointer: hover, select, drag, resize, draw
  let drag = null;
  layer.onpointermove = e => {
    const p = unit(e);
    if (drag) {
      const dx = p[0] - drag.p[0], dy = p[1] - drag.p[1]; if (!drag.on && Math.hypot(dx, dy) < 5) return;
      if (!drag.on) { drag.on = true; if (drag.mode !== 'draw') begin(); }
      if (drag.mode === 'draw') { place(hov, [Math.min(drag.p[0], p[0]), Math.min(drag.p[1], p[1]), Math.max(drag.p[0], p[0]), Math.max(drag.p[1], p[1])]); drag.q = p; return; }
      if (drag.mode === 'size') { const b = blockOf(sel), o = drag.o; if (b.type === 'text') b.w = Math.max(60, Math.round(o.w0 + dx)); else if (b.type === 'math') b.s = Math.max(14, Math.round(o.s * Math.max(.2, 1 + dx / o.w0))); else { b.w = Math.round(o.w + dx); b.h = Math.round(o.h + dy); if (b.type !== 'arrow') { b.w = Math.max(16, b.w); b.h = Math.max(16, b.h); } } touch(); return; }
      nudge(dx, dy); drag.p = p; return;
    }
    const h = tool ? null : pickAt(p); hov.hidden = !h; if (h) place(hov, h.box); layer.classList.toggle('over', !!h);
  };
  layer.onpointerdown = e => {
    e.stopPropagation(); if (e.button) return; e.preventDefault(); if (document.activeElement && document.activeElement !== body) document.activeElement.blur();
    layer.setPointerCapture(e.pointerId); const p = unit(e);
    if (tool) { drag = {mode: 'draw', p}; return; }
    if (e.target.tagName === 'I' && sel && sel.block) { const b = blockOf(sel), h = find(sel); drag = {mode: 'size', p, o: {...b, w0: h.box[2] - h.box[0]}}; return; }
    const h = pickAt(p), k = h && keyOf(h), again = k && sel && (k.block ? k.block === sel.block : !sel.block && same(h, sel) && near(h.at, sel.at));
    if (!again) select(h); if (h) drag = {mode: 'move', p};
  };
  layer.onpointerup = layer.onpointercancel = e => {
    if (drag && drag.mode === 'draw') {
      const n = tool; let [x, y] = drag.p, [u, v] = drag.q || [x + 400, y + (n === 'arrow' ? 0 : 200)]; tool = null; layer.classList.remove('cross'); hov.hidden = true;
      const r = n === 'arrow' ? {x, y, w: u - x, h: v - y} : {x: Math.min(x, u), y: Math.min(y, v), w: Math.max(16, Math.abs(u - x)), h: Math.max(16, Math.abs(v - y))};
      for (const k in r) r[k] = Math.round(r[k]); addBlock({type: n, c: n === 'mask' ? undefined : COLORS[1], ...r});
    }
    drag = null; end();
  };
  layer.onpointerleave = () => { if (!drag) hov.hidden = true; };
  layer.ondblclick = e => { e.stopPropagation(); const i = pop.querySelector('textarea'); if (i) { i.focus(); i.select(); } };
  const place = (d, b) => { d.hidden = false; d.style.left = b[0] / 19.2 + '%'; d.style.top = b[1] / 10.8 + '%'; d.style.width = (b[2] - b[0]) / 19.2 + '%'; d.style.height = (b[3] - b[1]) / 10.8 + '%'; };

  // follows the selected item every frame
  let popOf = null;
  const onFrame = () => {
    if (sel && sel.key !== '*' && cur().v.key !== sel.key) select(null);
    const h = sel && find(sel), vis = !!h && h.a > .05; box.hidden = pop.hidden = !vis; if (!vis) return;
    place(box, h.box); box.classList.toggle('size', !!sel.block);
    const typing = pop.contains(document.activeElement); if (drag || (typing && popOf === sel)) return;         // keep the panel still while typing in it
    popOf = sel; const r = stage.getBoundingClientRect(), px = b => [r.left + b[0] / 1920 * r.width, r.top + b[1] / 1080 * r.height, r.left + b[2] / 1920 * r.width, r.top + b[3] / 1080 * r.height];
    const b = px(h.box), w = pop.offsetWidth, q = pop.offsetHeight, g = 12, in1 = (v, a, z) => Math.max(a, Math.min(z, v)), over = (a, c) => Math.max(0, Math.min(a[2], c[2]) - Math.max(a[0], c[0])) * Math.max(0, Math.min(a[3], c[3]) - Math.max(a[1], c[1]));
    const others = draw.hits.filter(o => o !== h && o.a > .25).map(o => px(o.box));                          // the side that covers the least of the other items
    const best = [[b[0], b[3] + g], [b[2] + g, b[1]], [b[0], b[1] - q - g], [b[0] - w - g, b[1]]].map(([x, y]) => { x = in1(x, 8, innerWidth - w - 8); y = in1(y, 8, innerHeight - q - 8); const a = [x, y, x + w, y + q]; return {x, y, cost: over(a, b) * 20 + others.reduce((n, o) => n + over(a, o), 0)}; }).sort((a, c) => a.cost - c.cost)[0];
    pop.style.left = best.x + 'px'; pop.style.top = best.y + 'px';
  };
  deck.onFrames.push(onFrame);

  // the panel next to the selected item
  function buildPop() {
    pop.textContent = ''; if (!sel) { pop.hidden = true; return; }
    const x = t(), b = sel.block && blockOf(sel), e = () => b || editOf(sel), h = find(sel), raw = b ? b.text : sel.raw, type = b ? b.type : sel.kind;
    if (type === 'text' || type === 'math') {
      const now = b ? deck.T(b.text) : (() => { const r = editOf(sel), v = r && r.text != null ? (typeof r.text === 'object' ? r.text[deck.lang] : r.text) : null; return v ?? (sel.dyn ? toDyn(sel.src) : sel.src); })();
      const ta = el('textarea', {rows: Math.min(6, Math.max(type === 'math' ? 2 : 1, String(now).split('\n').length, Math.ceil(String(now).length / 34))), spellcheck: 'false', 'aria-label': x[type], oninput: () => {
        begin(); if (b) b.text = setL(b.text, b.text, deck.lang, ta.value);
        else { const r = record(sel), orig = sel.dyn ? toDyn(sel.src) : sel.src; if (ta.value === orig && typeof sel.raw !== 'object') delete r.text; else r.text = setL(sel.raw, r.text, deck.lang, ta.value); }
        touch();
      }, onblur: end});
      ta.value = now; pop.append(ta); if (sel.dyn) pop.append(el('div', {class: 'note'}, x.dyn));
      if (sel.twins) pop.append(el('label', {class: 'note'}, el('input', {type: 'checkbox', checked: !sel.at1, onchange: ev => { sel.at1 = !ev.target.checked; const r = editOf(sel); if (r) commit(() => { if (sel.at1) r.at = sel.at.map(Math.round); else delete r.at; }, {dom: false}); }}), ' ' + x.same));
    }
    const row = el('div', {class: 'row'});
    if (type !== 'mask' && type !== 'box' && type !== 'arrow') {
      const scale = q => commit(() => { if (b) { if (b.type === 'img') { b.w = Math.round(b.w * q); b.h = Math.round(b.h * q); } else b.s = Math.max(10, Math.round((b.s || 40) * q)); } else { const r = record(sel); r.k = +((r.k || 1) * q).toFixed(3); } }, {dom: false});
      row.append(B('', 'A−', () => scale(1 / 1.1)), B('', 'A＋', () => scale(1.1)));
    }
    if (b && type === 'text') row.append(B('', 'B', () => commit(() => b.b = !b.b, {dom: false}), {class: 'bold'}));
    if (type !== 'mask' && type !== 'img') row.append(...COLORS.map(c => el('button', {type: 'button', class: 'sw', style: 'background:' + c, 'aria-label': c, onclick: () => commit(() => { (b || record(sel)).c = c; }, {dom: false})})));
    if (b && type === 'text' && b.w) row.append(B('', x.auto, () => commit(() => b.w = 0, {dom: false})));
    pop.append(row);
    if (b) {                                                                                    // on which steps of this page
      const st = cur().v.steps, [i0, i1] = blockRange(b, st), opt = (i, on) => el('option', {value: i, selected: i === on}, x.stepN(i + 1));
      if (st.length > 1) pop.append(el('div', {class: 'row note'}, x.from, el('select', {onchange: ev => commit(() => { const i = +ev.target.value; if (i) b.from = st[i].uid; else delete b.from; }, {dom: false})}, ...st.map((_, i) => opt(i, i0))),
        x.until, el('select', {onchange: ev => commit(() => { const i = +ev.target.value; if (i < st.length - 1) b.until = st[i].uid; else delete b.until; }, {dom: false})}, ...st.map((_, i) => opt(i, i1)))));
    }
    pop.append(el('div', {class: 'row foot'}, !b && editOf(sel) ? B('', x.reset, () => { commit(() => { const L = list(sel.key, 'edits'); L.splice(L.indexOf(editOf(sel)), 1); }, {dom: false}); select(null); }) : null, B('', x.del, remove, {class: 'warn'})));
    if (h) pop.hidden = false;
  }

  function addBlock(o) {
    const {v, st} = cur(), b = {id: rid('b'), ...o}; if (st.i > 0) b.from = st.uid;
    if (b.x == null) { const n = (v.ed.blocks || []).length; b.x = 560 + n % 5 * 30; b.y = 420 + n % 5 * 40; }
    commit(() => list(v.key, 'blocks').push(b), {dom: false});
    sel = {block: b.id, key: v.key}; requestAnimationFrame(() => requestAnimationFrame(() => { if (sel && sel.block === b.id) { buildPop(); const ta = pop.querySelector('textarea'); if (ta) { onFrame(); ta.focus(); ta.select(); } } }));
  }
  async function addImage(blob) {
    say(t().up1, [], true);
    try {
      const im = await createImageBitmap(blob), k = Math.min(1, 1920 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const out = await new Promise(r => c.toBlob(r, 'image/webp', .9)), src = await api.upload(out), q = Math.min(1, 900 / c.width, 700 / c.height);
      addBlock({type: 'img', src, w: Math.round(c.width * q), h: Math.round(c.height * q), x: Math.round(960 - c.width * q / 2), y: Math.round(540 - c.height * q / 2)}); status();
    } catch (e) { say(t().upFail(e.message || e), [], true); }
  }

  // ---------------------------------------------------------------- narration, titles, pages
  function setStep(k, text) {
    const st = deck.STEPS[k], v = deck.VIEW[st.scene];
    if (text === deck.T(st.txt)) return false;
    commit(() => {
      if (v.custom) { const s = doc.pages[v.key].steps.find(s => s.id === st.uid); s.text = setL(s.text, s.text, deck.lang, text); }
      else if (st.add) { const s = list(v.key, 'add').find(s => s.id === st.uid); s.text = setL(s.text, s.text, deck.lang, text); }
      else { const s = stepRec(v.key, st); if (text === deck.T(st.src) && typeof st.src !== 'object') delete s.text; else s.text = setL(st.src, s.text, deck.lang, text); }
    }, {dom: false});
    return true;
  }
  const stepRec = (key, st) => { const L = list(key, 'steps'); let s = L.find(s => sameSrc(s.src, st.src)); if (!s) L.push(s = {j: st.j, src: st.src}); return s; };
  function setTitle(vi, text) { const v = deck.VIEW[vi]; if (!text || text === deck.T(v.title)) return; commit(() => { if (v.custom) doc.pages[v.key].title = setL(v.src, v.src, deck.lang, text); else ed(v.key).title = setL(v.src, ed(v.key).title, deck.lang, text); }, {dom: false}); }
  function addStep(k) {
    const st = deck.STEPS[k], v = deck.VIEW[st.scene], id = rid('s');
    commit(() => { const s = {id, text: t().newStep}; if (v.custom) { const L = doc.pages[v.key].steps; L.splice(st.i + 1, 0, s); } else list(v.key, 'add').unshift({...s, after: st.uid}); });
    focusStep(k + 1);
  }
  function delStep(k) {
    const st = deck.STEPS[k], v = deck.VIEW[st.scene]; if (v.steps.length < 2) return delPage(st.scene);
    const prev = v.steps[st.i - 1], next = v.steps[st.i + 1];
    commit(() => {
      (ed(v.key).blocks || []).forEach(b => { if (b.from === st.uid) b.from = (next || prev).uid; if (b.until === st.uid) b.until = (prev || next).uid; });
      if (v.custom) { const L = doc.pages[v.key].steps; L.splice(L.findIndex(s => s.id === st.uid), 1); }
      else if (st.add) { const L = list(v.key, 'add'), s = L.find(s => s.id === st.uid); L.forEach(q => { if (q.after === s.id) q.after = s.after; }); L.splice(L.indexOf(s), 1); }
      else stepRec(v.key, st).hide = true;
    });
    say(t().undone, [[t().undo, () => travel(undo, redo)]]);
  }
  function delPage(vi) {
    if (deck.VIEW.length < 2) return say(t().last); const v = deck.VIEW[vi];
    commit(() => { ed(v.key).hide = true; }); say(t().undone, [[t().undo, () => travel(undo, redo)]]);
  }
  function addPage(after) {
    const id = rid('p'), s = rid('s');
    commit(() => { const o = pageOrder(deck.scenes, doc); o.splice(o.indexOf(after) + 1, 0, id); doc.order = o; doc.pages = doc.pages || {}; doc.pages[id] = {title: t().newPage, steps: [{id: s, text: t().newStep}]}; ed(id).blocks = [{id: rid('b'), type: 'text', x: 200, y: 110, w: 0, text: t().newPage, s: 60, b: true}]; });
    focusStep(deck.STEPS.findIndex(q => q.uid === s));
  }
  function movePage(vi, d) {
    const a = deck.VIEW[vi], b = deck.VIEW[vi + d]; if (!b) return;
    commit(() => { const o = pageOrder(deck.scenes, doc); o.splice(o.indexOf(a.key), 1); o.splice(o.indexOf(b.key) + (d > 0 ? 1 : 0), 0, a.key); doc.order = o; });
  }
  const focusStep = k => { if (k < 0) return; deck.jump(k + 1); requestAnimationFrame(() => { const p = deck.stepEls[k] && deck.stepEls[k].querySelector('p'); if (p) { p.focus({preventScroll: true}); getSelection().selectAllChildren(p); } }); };
  const editable = (n, get, set, tex) => {
    n.contentEditable = 'plaintext-only'; n.spellcheck = false;
    n.onfocus = () => { if (tex && /\\\(/.test(get())) n.textContent = get(); };                 // show the source of typeset formulas
    n.onblur = () => { const s = n.innerText.replace(/ /g, ' ').trim(); if (s) set(s); n.textContent = get(); if (tex && /\\\(/.test(get())) deck.typeset(n); };
    n.onkeydown = e => { if (e.key === 'Escape') { n.textContent = get(); n.blur(); } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); n.blur(); } };
  };
  const INTRO = ['h1', 'sub', 'end'];
  function decorate() {                                                                         // after every rebuild of the narration column
    if (!deck.editing) return; const x = t();
    deck.stepEls.forEach((a, k) => {
      const vi = deck.STEPS[k].scene, at = () => deck.STEPS[k];
      editable(a.querySelector('p'), () => deck.T(at().txt), s => setStep(k, s), true);
      const h = a.querySelector('.chap');
      if (h) {
        editable(h.querySelector('h2'), () => deck.T(deck.VIEW[vi].title), s => setTitle(vi, s), true);
        h.after(el('div', {class: 'edtools'}, B('', '↑', () => movePage(vi, -1), {title: x.up}), B('', '↓', () => movePage(vi, 1), {title: x.down}), B('', x.addPage, () => addPage(deck.VIEW[vi].key)), B('', x.delPage, () => delPage(vi), {class: 'warn'})));
      }
      a.append(el('div', {class: 'edtools'}, B('', x.addStep, () => addStep(k)), B('', x.delStep, () => delStep(k), {class: 'warn'})));
    });
    INTRO.forEach(id => { const n = document.getElementById(id), get = () => { const v = doc.intro && doc.intro[id]; return v == null ? deck.T(deck.i18n[id]) || '' : deck.T(v); }; editable(n, get, s => { if (s !== get()) commit(() => { doc.intro = doc.intro || {}; doc.intro[id] = setL(deck.i18n[id], doc.intro[id], deck.lang, s); }, {dom: false}); }); });
  }

  // ---------------------------------------------------------------- list of changes, versions, save
  function changes() {
    const x = t(), out = [], title = k => { if (k === '*') return x.all; const v = deck.VIEW.find(v => v.key === k); return v ? deck.T(v.title) : doc.pages && doc.pages[k] ? deck.T(doc.pages[k].title) : k; }, cut = s => { s = String(deck.T(s) ?? '').replace(/\s+/g, ' '); return s.length > 46 ? s.slice(0, 45) + '…' : s; };
    const drop = (L, i) => () => commit(() => L.splice(L.indexOf(i), 1));
    Object.keys(doc.intro || {}).forEach(k => out.push({k: x.k.intro, s: cut(doc.intro[k]), undo: () => commit(() => delete doc.intro[k])}));
    if (doc.order) out.push({k: x.k.order, s: '', undo: () => commit(() => delete doc.order)});
    Object.entries(doc.pages || {}).forEach(([k, p]) => { if (!(doc.scenes[k] || {}).hide) out.push({key: k, k: x.k.page, s: cut(p.title), del: true, undo: () => commit(() => { delete doc.pages[k]; delete doc.scenes[k]; if (doc.order) doc.order = doc.order.filter(q => q !== k); })}); });
    for (const [key, e] of Object.entries(doc.scenes)) {
      const at = title(key), vi = deck.VIEW.findIndex(v => v.key === key), v = deck.VIEW[vi], seen = new Set();
      if (e.hide) { out.push({k: x.k.pageHide, at, s: '', undo: () => commit(() => delete e.hide)}); continue; }
      if (e.title != null) out.push({key, at, k: x.k.title, s: cut(e.title), undo: () => commit(() => delete e.title)});
      (e.steps || []).forEach(s => out.push({key, at, k: s.hide ? x.k.stepHide : x.k.steps, s: cut(s.hide ? s.src : s.text), gone: v && !v.custom && !v.sc.steps.some(q => sameSrc(q, s.src)), undo: drop(e.steps, s)}));
      (e.add || []).forEach(s => out.push({key, at, k: x.k.add, s: cut(s.text), del: true, undo: drop(e.add, s)}));
      if (e.edits && e.edits.length && v && !v.custom) for (let i = 0; i <= 80; i++) for (const q of deck.probe(vi, i / 80)) { seen.add(q.kind + q.src); seen.add(q.kind + norm(q.src)); }
      (e.edits || []).forEach(s => out.push({key, at, k: s.hide ? x.k.hide : x.k[s.kind], s: cut(s.hide || s.text == null ? s.src : s.text), gone: key !== '*' && v && !seen.has(s.kind + (s.dyn ? norm(s.src) : s.src)), undo: drop(e.edits, s)}));
      (e.blocks || []).forEach(s => out.push({key, at, k: x.k.block + ' · ' + x[s.type], s: cut(s.text || ''), del: true, undo: drop(e.blocks, s)}));
    }
    return out;
  }
  async function toggleLog() { if (!log.hidden) { log.hidden = true; return; } log.hidden = false; await fillLog(); }
  async function fillLog() {
    const x = t(), L = changes(); log.textContent = '';
    log.append(el('div', {class: 'hd'}, el('b', {}, `${x.log} (${L.length})`), B('', '✕', () => log.hidden = true)));
    if (!L.length) log.append(el('p', {class: 'note'}, x.noChange));
    L.forEach(c => log.append(el('div', {class: 'it'}, el('div', {}, el('b', {}, c.k), c.at ? el('span', {class: 'note'}, ' · ' + c.at) : null, c.s ? el('div', {class: 's'}, c.s) : null, c.gone ? el('div', {class: 'gone'}, x.gone) : null),
      c.key && deck.VIEW.some(v => v.key === c.key) ? B('', x.go, () => deck.jump(deck.firstOf[deck.VIEW.findIndex(v => v.key === c.key)] + 1)) : null, B('', c.del ? x.del : x.restore, () => { select(null); c.undo(); fillLog(); }))));
    const H = await api.history().catch(() => []); if (!H.length) return;
    log.append(el('div', {class: 'hd'}, el('b', {}, x.hist)));
    H.forEach(h => log.append(el('div', {class: 'it'}, el('div', {}, `#${h.rev} · ${new Date(h.at).toLocaleString()}`), h.rev === base ? null : B('', x.load, async () => { const d = await api.load(h.rev); if (!d) return; commit(() => { doc = {scenes: {}, ...d, rev: base}; }); fillLog(); say(x.loaded(h.rev)); }))));
  }
  function exportDoc() { prune(); const a = el('a', {href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], {type: 'application/json'})), download: 'doc.json'}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
  let saving = false;
  async function save(force) {
    if (saving) return false; if (document.activeElement && document.activeElement !== body) document.activeElement.blur();      // takes over the text being typed
    if (!dirty && force == null) return true; saving = true;
    try {
      prune(); const r = await api.save(doc, force ?? base);
      if (r.conflict) {
        const newer = await api.load();
        say(t().conflict, [[t().theirs, () => { undo.push(JSON.stringify(doc)); doc = {scenes: {}, ...newer}; base = doc.rev || 0; select(null); deck.setDoc(doc); dirty = false; api.ls.set('sr-draft', null); status(); }], [t().mine, () => save(newer.rev || 0)]], true);
        return false;
      }
      base = doc.rev = r.rev; dirty = false; clearTimeout(draftT); api.ls.set('sr-draft', null); deck.setDoc(doc, {dom: false}); status(); say(t().saved); if (!log.hidden) fillLog(); return true;
    } catch (e) { say(t().fail(e.message || e), [], true); return false; } finally { saving = false; }
  }

  // ---------------------------------------------------------------- keys, paste, leaving
  const typing = e => e.target.closest && e.target.closest('input,textarea,select,[contenteditable]');
  const onKey = e => {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (mod && k === 's') { stop(); save(); return; }
    if (typing(e)) { if (pop.contains(e.target) && !e.isComposing && (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'TEXTAREA'))) { stop(); e.target.blur(); } return; }
    if (mod && k === 'z') { stop(); e.shiftKey ? travel(redo, undo) : travel(undo, redo); return; }
    if (mod && k === 'y') { stop(); travel(redo, undo); return; }
    if (e.key === 'Escape' && (tool || sel)) { stop(); tool = null; layer.classList.remove('cross'); select(null); status(); return; }
    if (!sel) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { stop(); remove(); return; }
    const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (d && !e.target.closest('.bar')) { stop(); if (!e.repeat) snap(); const q = e.shiftKey ? 20 : 2; nudge(d[0] * q, d[1] * q); }
  };
  const onPaste = e => { if (typing(e)) return; const f = [...(e.clipboardData && e.clipboardData.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); addImage(f); } };
  addEventListener('keydown', onKey, true); addEventListener('paste', onPaste);
  deck.onLang(() => { if (deck.editing && close === leave) { buildToolbar(); select(null); if (!log.hidden) fillLog(); } });
  deck.onBuild = decorate;

  function leave(force) {
    if (document.activeElement && document.activeElement !== body) document.activeElement.blur();
    if (dirty && force !== true) { say(t().leave, [[t().saveExit, async () => { if (await save()) leave(true); }], [t().drop, async () => { clearTimeout(draftT); api.ls.set('sr-draft', null); doc = await api.load().catch(() => null) || {v: 1, scenes: {}}; dirty = false; leave(true); }]], true); return; }
    deck.editing = false; close = null; body.classList.remove('editing'); draw.hits = null; deck.onBuild = null; deck.onFrames.splice(deck.onFrames.indexOf(onFrame), 1);
    removeEventListener('keydown', onKey, true); removeEventListener('paste', onPaste); [bar, msg, layer, pop, log].forEach(n => n.remove());
    INTRO.forEach(id => { const n = document.getElementById(id); n.removeAttribute('contenteditable'); n.onfocus = n.onblur = n.onkeydown = null; });
    deck.setDoc(doc); onToggle && onToggle();
  }
  close = leave;

  let restored = false; try { const d = JSON.parse(api.ls.get('sr-draft') || 'null'); if (d && d.doc) { doc = d.doc; base = d.base || 0; doc.scenes = doc.scenes || {}; dirty = restored = true; } } catch (e) {}
  buildToolbar(); deck.setDoc(doc); if (restored) say(t().draft);
}
