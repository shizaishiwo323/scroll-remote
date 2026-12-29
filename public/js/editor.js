// The on-page editor. Loaded by edit.js when the presenter presses "Edit".
// Stage: click selects, a frame drawn from an empty spot selects everything in it, Ctrl / ⌘ or Shift + click adds; drag moves (with
// Shift only sideways or up and down), double click edits the text, Delete removes. Shapes (axes, curves, bars …, see shapes.js) and a
// page's 3D model can be moved and removed. The squares around a shape or a box change its size, see resizeTo(). New items come from the toolbar or a pasted picture. Narration column: click a sentence or a title and type.
// Changes save themselves about a second after the last one (auto); "Save" and leaving also close an entry of the change history.
// doc.trail keeps when and on which step each change was made: ‹ › in the toolbar go through these places, the latest first.
// A new text, formula, box or arrow starts with the look (size, colour, bold) that was last given to one (styleOf).
// Ctrl / ⌘ + C, X, V, D copy, cut, paste and duplicate what is selected on the stage, also onto another page (see copyItems).
// Whole pages are copied in the page overview (overview.js), also into another deck: see carry.js and deck.pageTools below.
// An arrow is drawn as it is dragged; once selected, the dots at its two ends move its start and its tip. So do those of a line or an arrow of scenes.js.
// The view can be magnified up to 8 times (Z, setView): the stage gets larger inside .edview, which shows a part of it.
// "Find & replace" (Ctrl / ⌘ + F or H) searches the narration (steps, titles, opening), the stage (texts and formulas of all pages) or both.
// Annotation mode (opts.note) is the same editor on a second document: nothing done there is shown to viewers, it is what the
// AI assistant is asked to change. Saving in edit mode adds pictures of the changed pages, before and after, to the change history.
// Every change goes through commit() / touch(), which mutate a copy of the edit document (format: see doc.js).
import {idOf, recsOf, notedPages, pageOrder, movePages, hidePages, clipPages, pastePages, sceneKeys, blockRange, setL, sameSrc, norm, toDyn, editText, findEdit} from './doc.js';
import {STAGE} from './engine.js';
import {bend, dots, inkDist, lineOf, matches, frameBox, setLine, signature, unLine} from './shapes.js';
import * as carry from './carry.js';

const COLORS = [STAGE.ink, STAGE.mark, '#7CC4FF', '#7EE0A1', '#FF8A7A', '#B794F6', '#8E9AAE'];
const TX = {
  zh: {text: '文字', math: '公式', img: '图片', box: '方框', arrow: '箭头', mask: '遮挡', step: '讲稿步', page: '新页', undo: '撤销', redo: '重做', log: '改动记录', exp: '导出', save: '保存', saving: '保存中…', saved: '已保存',
    hint: '点一下选一个，按住 Ctrl 逐个多选，或在空白处拖出框来框选，然后一起拖动；拖动时按住 Shift 只走直线。拖选中图形边上的方块改大小，Ctrl + 滚轮放大画面。双击改字，左边的讲稿和标题直接点开就能改。',
    many: n => `已选 ${n} 项，可以一起拖动或删除`, shape: '图形：拖动移位，拖边上的方块改大小', line: '线条 / 箭头：拖两端的圆点改长短和方向', thin: '线条变细', thick: '线条变粗', zin: '放大画面（Ctrl + 滚轮，或 Ctrl + 加号）', zout: '缩小画面（Ctrl + 滚轮，或 Ctrl + 减号）', zfit: '回到完整画面（Ctrl + 0）', gl: '3D 模型：可以拖动移位或删除', chart: '选中整张图', items: n => `${n} 项`, goneN: n => `已删除 ${n} 项，可以撤销`, draw: n => `在大屏上拖出${n}的范围`, newText: '双击改这段文字', newStep: '在这里写这一步的讲稿。', newPage: '新的一页',
    del: '删除', reset: '恢复原样', same: '本页相同文字一起改', dyn: '这段文字里的数字会随动画变化，用 {1} {2} 表示，请保留', from: '从', until: '到', stepN: n => `第 ${n} 步`, auto: '自动宽度',
    addStep: '＋ 下面加一步', delStep: '删除这步', addPage: '＋ 后面加一页', delPage: '删除本页', up: '上移本页', down: '下移本页', undone: '已删除，可以撤销', goneP: n => `已删除 ${n} 页，可以撤销`, last: '至少要留一页', noChange: '还没有改动', restore: '恢复', go: '查看', gone: '原文已变，未生效',
    hist: '历史版本', load: '载入', loaded: r => `已载入第 ${r} 版，会自动保存`, conflict: '别的设备已经保存了新版本', theirs: '载入新版本', mine: '用我的覆盖', draft: '已恢复上次没保存的草稿', leave: '还有改动没保存', saveExit: '保存并退出', drop: '放弃改动', fail: e => '自动保存失败，稍后会再试：' + e, retry: '现在重试',
    prev: '上一处', next: '下一处', prevT: '跳到上一处改动，从最近的往回看（快捷键 [）', nextT: '跳到下一处改动（快捷键 ]）', listT: '列出全部改动', places: n => `${n} 处`, noPlace: '还没有可以跳转的改动', lastAt: (p, w, note) => `上次${note ? '批注' : '编辑'}到${p}（${w}）`, goThere: '回到那里', title0: '开头', up1: '正在上传图片…', upFail: e => '图片上传失败：' + e,
    copy: '复制', cut: '剪切', paste: '粘贴', copied: n => `已复制 ${n} 项，到任何一页按 Ctrl+V 粘贴`, cutN: n => `已剪切 ${n} 项，到任何一页按 Ctrl+V 粘贴`, pasted: n => `已粘贴 ${n} 项`, packing: (k, n) => `正在打包第 ${k} / ${n} 个讲解页，完成前先别切换网页`, packed: n => `已复制 ${n} 页，可以粘贴到这里或别的汇报里`, packBad: e => '只能在本汇报里粘贴，没能放进剪贴板：' + e, early: '切换得太早，页面还没放进剪贴板', putIn: '放进剪贴板', arriving: n => `正在粘贴 ${n} 页…`, arrived: n => `已粘贴 ${n} 页`, noPages: '没有读到页面，请按 Ctrl+V 粘贴', shot: '正在把图形存成图片…',
    noteHint: '批注模式：在这里做的改动和编辑模式一样，但不会生效，只是给 AI 助手的修改要求。AI 助手照着改完后会清掉批注。', noteOld: '这些批注是在汇报的旧版本上做的',
    story: '修改历史', byNote: 'AI 按批注修改', byEdit: '网页编辑', before: '修改前', after: '修改后', pagesN: n => `${n} 页`, asked: '批注要求', none: '（无）', histFail: e => '修改历史没有记下：' + e,
    k: {move: '移动图形', form: '改图形形状', batch: '批量移动 / 修改', batchDel: '批量删除', text: '改大屏文字', math: '改公式', img: '改图片', hide: '删除大屏内容', steps: '改讲稿', stepHide: '删除讲稿步', add: '新增讲稿步', title: '改标题', page: '新增页面', copy: '复制的页面', pageHide: '删除页面', block: '新增', intro: '改开头 / 结尾', order: '调整页面顺序'}, all: '所有页', localNote: '本机模式：只存在这个浏览器里，用“导出”得到 doc.json',
    find: '查找替换', fFind: '查找', fRep: '替换为', fAll: '全部', fNarr: '讲稿', fStage: '放映屏', fCase: '区分大小写', fRepAll: '全部替换', fRepOne: '替换', fN: (n, m) => `${n} 处，在 ${m} 段文字里`, fNone: '没有找到', fBusy: '正在查找…', fDone: n => `已替换 ${n} 处，可以撤销`, fTitle: '标题', fIntro: '开头 / 结尾', fPage: n => `第 ${n} 页`, fMore: n => `只列出前 ${n} 段`,
    arrowHint: '拖动箭头两端的圆点可以改起点和终点，按住 Shift 拖动时按 15° 取整',
    tNow: n => `当前改动 (${n})`, tNote: '批注', tEdit: '编辑', notePending: '待处理的批注', noteRound: '批注', itemsN: n => `${n} 条`, moreN: n => `还有 ${n} 条`, detail: '详情', stepsN: n => `${n} 个讲解页`,
    noNotes: '还没有批注记录', noEdits: '还没有修改记录', noteGone: '这轮批注的原稿已不在保存范围内，只能看文字', cur: '当前',
    pv: '预览', pvExit: '退出预览', pvBefore: '修改前', pvAfter: '修改后', pvNow: '现在', pvNote: '批注', pvPlain: '原样', pvVer: r => `第 ${r} 版`, pvOf: s => '预览：' + s,
    pvStep: n => `讲解页 ${n}`, pvSpot: (i, m) => `第 ${i}/${m} 处`, pvNone: '这一版没有这一讲解页', pvSame: '画面和讲稿上看不出差别', pvBusy: '正在逐个讲解页比较…'},
  en: {text: 'Text', math: 'Formula', img: 'Picture', box: 'Box', arrow: 'Arrow', mask: 'Cover', step: 'Step', page: 'Page', undo: 'Undo', redo: 'Redo', log: 'Changes', exp: 'Export', save: 'Save', saving: 'Saving…', saved: 'Saved',
    hint: 'Click selects one item, Ctrl + click adds more, or drag a frame from an empty spot; then drag them together, with Shift in a straight line. The squares around a shape change its size, Ctrl + wheel magnifies the view. Double-click edits a text; narration and titles on the left: click and type.',
    many: n => `${n} items selected: drag or delete them together`, shape: 'Shape: drag to move it, drag the squares to change its size', line: 'Line / arrow: drag the dots at its ends', thin: 'Thinner lines', thick: 'Thicker lines', zin: 'Magnify the view (Ctrl + wheel, or Ctrl + plus)', zout: 'Smaller view (Ctrl + wheel, or Ctrl + minus)', zfit: 'Back to the whole stage (Ctrl + 0)', gl: '3D model: drag to move, or delete', chart: 'Select the whole chart', items: n => `${n} items`, goneN: n => `${n} items deleted; Undo brings them back`, draw: n => `Drag on the stage to draw: ${n}`, newText: 'Double-click to edit this text', newStep: 'Narration of this step.', newPage: 'New page',
    del: 'Delete', reset: 'Restore', same: 'Change all equal texts on this page', dyn: 'Numbers in this text change with the animation; they are written {1} {2}, keep them', from: 'From', until: 'to', stepN: n => `step ${n}`, auto: 'Auto width',
    addStep: '+ Add a step below', delStep: 'Delete step', addPage: '+ Add a page after', delPage: 'Delete page', up: 'Move page up', down: 'Move page down', undone: 'Deleted; Undo brings it back', goneP: n => `${n} page${n > 1 ? 's' : ''} deleted; Undo brings ${n > 1 ? 'them' : 'it'} back`, last: 'At least one page has to stay', noChange: 'No changes yet', restore: 'Restore', go: 'Show', gone: 'source text changed, not applied',
    hist: 'Earlier versions', load: 'Load', loaded: r => `Version ${r} loaded; it is saved automatically`, conflict: 'Another device saved a newer version', theirs: 'Load the newer one', mine: 'Overwrite with mine', draft: 'Unsaved draft restored', leave: 'There are unsaved changes', saveExit: 'Save and exit', drop: 'Discard', fail: e => 'Could not save, will try again: ' + e, retry: 'Try now',
    prev: 'Previous', next: 'Next', prevT: 'Go to the change before, starting with the latest (key [)', nextT: 'Go to the next change (key ])', listT: 'List all changes', places: n => `${n} place${n === 1 ? '' : 's'}`, noPlace: 'No changes to go to yet', lastAt: (p, w, note) => `Last ${note ? 'annotation' : 'change'}: ${p} (${w})`, goThere: 'Go there', title0: 'opening', up1: 'Uploading the picture…', upFail: e => 'Upload failed: ' + e,
    copy: 'Copy', cut: 'Cut', paste: 'Paste', copied: n => `${n} copied; Ctrl+V pastes them on any page`, cutN: n => `${n} cut; Ctrl+V pastes them on any page`, pasted: n => `${n} pasted`, packing: (k, n) => `Packing step ${k} of ${n}; stay on this page until it is done`, packed: n => `${n} page${n > 1 ? 's' : ''} copied; paste here or in another deck`, packBad: e => 'Can only be pasted in this deck, the clipboard did not take it: ' + e, early: 'You left too early: the pages are not on the clipboard yet', putIn: 'Put them there', arriving: n => `Pasting ${n} page${n > 1 ? 's' : ''}…`, arrived: n => `${n} page${n > 1 ? 's' : ''} pasted`, noPages: 'No pages found; press Ctrl+V to paste', shot: 'Turning the shapes into a picture…',
    noteHint: 'Annotation mode: the same changes as in edit mode, but none of them is published; they tell the AI assistant what to change, and it clears them when done.', noteOld: 'These annotations were made on an older version of the deck',
    story: 'History', byNote: 'AI, after annotations', byEdit: 'Edited on the page', before: 'Before', after: 'After', pagesN: n => `${n} page${n > 1 ? 's' : ''}`, asked: 'Annotations', none: '(none)', histFail: e => 'History not recorded: ' + e,
    k: {move: 'Moved shape', form: 'Reshaped', batch: 'Moved / changed together', batchDel: 'Deleted together', text: 'Stage text', math: 'Formula', img: 'Picture', hide: 'Deleted stage item', steps: 'Narration', stepHide: 'Deleted step', add: 'Added step', title: 'Title', page: 'Added page', copy: 'Copied page', pageHide: 'Deleted page', block: 'Added', intro: 'Opening / ending', order: 'Page order'}, all: 'all pages', localNote: 'Local mode: kept in this browser only; “Export” gives doc.json',
    find: 'Find & replace', fFind: 'Find', fRep: 'Replace with', fAll: 'All', fNarr: 'Narration', fStage: 'Stage', fCase: 'Match case', fRepAll: 'Replace all', fRepOne: 'Replace', fN: (n, m) => `${n} found in ${m} text${m > 1 ? 's' : ''}`, fNone: 'Nothing found', fBusy: 'Searching…', fDone: n => `${n} replaced; Undo brings them back`, fTitle: 'Title', fIntro: 'Opening / ending', fPage: n => `page ${n}`, fMore: n => `only the first ${n} are listed`,
    arrowHint: 'Drag the dots at the two ends to move the start and the tip; with Shift the angle snaps to 15°',
    tNow: n => `Current (${n})`, tNote: 'Annotations', tEdit: 'Edits', notePending: 'Annotations not yet handled', noteRound: 'Annotations', itemsN: n => `${n} item${n > 1 ? 's' : ''}`, moreN: n => `${n} more`, detail: 'Details', stepsN: n => `${n} step${n > 1 ? 's' : ''}`,
    noNotes: 'No annotations recorded yet', noEdits: 'No changes recorded yet', noteGone: 'The annotations of this round are no longer kept; only their words are left', cur: 'current',
    pv: 'Preview', pvExit: 'End preview', pvBefore: 'Before', pvAfter: 'After', pvNow: 'Now', pvNote: 'Annotated', pvPlain: 'Plain', pvVer: r => `version ${r}`, pvOf: s => 'Preview: ' + s,
    pvStep: n => `step ${n}`, pvSpot: (i, m) => `${i} of ${m}`, pvNone: 'this version has no such step', pvSame: 'no difference on the stage or in the narration', pvBusy: 'Comparing step by step…'},
};
const el = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) k === 'class' ? e.className = v : k.startsWith('on') ? e[k] = v : v === false || v == null ? 0 : e.setAttribute(k, v === true ? '' : v); e.append(...kids.filter(k => k != null)); return e; };
const rid = p => p + [...crypto.getRandomValues(new Uint32Array(2))].map(v => v.toString(36)).join('').slice(0, 9);
const clone = o => JSON.parse(JSON.stringify(o));
let close = null;
export const closeEditor = () => close && close();

export async function openEditor(deck, api, onToggle, opts = {}) {
  if (deck.editing) return;
  const t = () => TX[deck.lang] || TX.en, stage = deck.stage, {draw} = deck, body = document.body, NOTE = !!opts.note, DRAFT = NOTE ? 'sr-note-draft' : 'sr-draft', pub = deck.doc;
  let doc = clone(opts.doc || deck.doc || {}), base = doc.rev || 0, dirty = false, undo = [], redo = [], tool = null, made = null;      // made = the text, formula or picture just added with a tool
  let S = [], sel = null, clip = null;                                                          // selected items; sel = the only one, or null; clip = what was copied
  doc.v = 1; doc.scenes = doc.scenes || {};
  deck.editing = true; body.classList.add('editing'); body.classList.toggle('noting', NOTE); draw.hits = [];

  // ---------------------------------------------------------------- changing the document
  const cur = () => deck.cur || {v: deck.VIEW[0], st: deck.STEPS[0], k: 0, p: 0};
  const ed = key => doc.scenes[key] = doc.scenes[key] || {};
  const list = (key, name) => { const e = ed(key); return e[name] = e[name] || []; };
  let draftT = 0, seq = 0, closed = false;                                                      // seq counts the changes: was there one while a save was on its way?
  const mark = ({track = true} = {}) => { dirty = true; seq++; clearTimeout(draftT); draftT = setTimeout(() => dirty && api.ls.set(DRAFT, JSON.stringify({base, doc})), 400); if (track) traceAt(); schedule(); status(); };
  const snap = () => { trace(); undo.push(JSON.stringify(doc)); if (undo.length > 100) undo.shift(); redo = []; };
  const touch = () => { deck.setDoc(doc, {dom: false}); mark(); };                             // during a gesture: the caller has called snap()
  const commit = (fn, {dom = true, track = true} = {}) => { snap(); fn(); deck.setDoc(doc, {dom}); mark({track}); if (!track) retrace(); };
  const travel = (a, b) => { if (!a.length) return; trace(); b.push(JSON.stringify(doc)); doc = JSON.parse(a.pop()); doc.rev = base; select(null); deck.setDoc(doc); retrace(); mark({track: false}); if (!fp.hidden) runFind(); };
  const prune = () => {                                                                         // drop edits that change nothing
    trace();
    for (const [k, e] of Object.entries(doc.scenes)) {
      if (e.edits) e.edits = e.edits.filter(x => x.hide || x.text != null || x.dx || x.dy || x.w || (x.k && x.k !== 1) || x.c || x.sx || x.sy || x.ln || x.lw);
      if (e.steps) e.steps = e.steps.filter(x => x.hide || x.text != null);
      for (const n of ['edits', 'steps', 'add', 'blocks']) if (e[n] && !e[n].length) delete e[n];
      if (!Object.keys(e).length) delete doc.scenes[k];
    }
    known = recsOf(doc); if (doc.trail) for (const id in doc.trail) if (!known.has(id) && !theirs.has(id)) delete doc.trail[id];
  };

  // ---------------------------------------------------------------- where the changes are
  // doc.trail = {<id from recsOf>: [time, page key, step uid]}: when a change was made last, and for a stage item the step that was open then.
  // Annotations start from what viewers saw then (theirs; opts.base when the deck was edited since); that part is not an annotation.
  const theirs = NOTE ? recsOf(opts.base || pub || {}) : new Map();
  let known = recsOf(doc), spot = null, traceT = 0, places = null, at = null;                   // places = cache of placesOf(); at = the place that was visited last
  const traceAt = () => { const c = cur(); spot = [c.v.key, c.st.uid]; clearTimeout(traceT); traceT = setTimeout(() => { trace(); nav(); }, 250); };
  const retrace = () => { clearTimeout(traceT); known = recsOf(doc); spot = null; places = null; at = null; nav(); };      // another document: what differs was not changed just now
  function trace() {
    clearTimeout(traceT); if (!spot) return; const R = recsOf(doc), T = doc.trail = doc.trail || {}, now = Date.now(), here = r => (r.t === 'e' || r.t === 'b') && (r.key === spot[0] || r.key === '*') ? spot : [];
    for (const [id, r] of R) if (!known.has(id) || known.get(id).j !== r.j) T[id] = [now, ...here(r)];
    for (const [id, r] of known) if (!R.has(id)) { if (theirs.has(id)) T[id] = [now, ...here(r)]; else delete T[id]; }
    known = R; spot = null; places = null; at = null; if (!Object.keys(T).length) delete doc.trail;
  }
  const mine = (id, r) => !NOTE || !!(doc.trail && doc.trail[id]) || !theirs.has(id) || theirs.get(id).j !== r.j;
  // the step (index in deck.STEPS; -1 = the opening) where a change is, or null
  function stepOfRec(id, r) {
    if (r.t === 'o') return null; if (r.t === 'i') return r.id === 'end' ? deck.STEPS.length - 1 : -1;
    const [, key, uid] = doc.trail && doc.trail[id] || [], k0 = r.key === '*' ? key || cur().v.key : r.key, vi = deck.VIEW.findIndex(v => v.key === k0); if (vi < 0) return null;
    const st = deck.VIEW[vi].steps; let i = uid ? st.findIndex(s => s.uid === uid) : -1;
    if (r.t === 's') { i = st.findIndex(s => s.uid === r.id || (!s.add && s.src !== undefined && JSON.stringify(s.src) === r.id)); if (i < 0 && r.i != null) i = Math.min(r.i, st.length - 1); }
    if (r.t === 'b') { const b = blockOf({key: r.key, block: r.id}); if (b) { const [a, z] = blockRange(b, st); if (i < a || i > z) i = a; } }      // it may have been given other steps since
    return deck.firstOf[vi] + Math.max(0, i);
  }
  // the places with changes, the oldest first (those from before there was a trail come first of all): [{k, at, recs}], one per step
  function placesOf() {
    if (places) return places; const by = new Map(), T = doc.trail || {}, R = recsOf(doc);
    for (const [id, r] of theirs) if (T[id] && !R.has(id)) R.set(id, r);                        // an item of the deck that an annotation takes away
    for (const [id, r] of R) { if (!mine(id, r)) continue; const k = stepOfRec(id, r); if (k == null) continue; const p = by.get(k) || {k, at: 0, recs: []}; p.recs.push(r); p.at = Math.max(p.at, T[id] ? T[id][0] : 0); by.set(k, p); }
    return places = [...by.values()].sort((a, b) => a.at - b.at || a.k - b.k);
  }
  const whenOf = ms => { const d = new Date(ms), o = {hour: '2-digit', minute: '2-digit'}; return d.toLocaleString(deck.lang === 'zh' ? 'zh-CN' : 'en', d.toDateString() === new Date().toDateString() ? o : {month: 'numeric', day: 'numeric', ...o}); };
  const hereK = () => scrollY < 40 ? -1 : cur().k, placeName = k => k < 0 ? t().title0 : t().pvStep(k + 1);
  const indexNow = L => { const i = L.findIndex(p => p.k === hereK()); return i >= 0 ? i : L.findIndex(p => p.k === at); };
  function nav() {                                                                              // the counter between ‹ and ›
    const c = bar.querySelector('[data-b=places]'); if (!c || closed) return; const L = placesOf(), i = L.findIndex(p => p.k === hereK()), s = i < 0 ? t().places(L.length) : `${i + 1} / ${L.length}`;
    if (c.textContent !== s) c.textContent = s; bar.querySelector('[data-b=prev]').disabled = !L.length || i === 0; bar.querySelector('[data-b=next]').disabled = !L.length || i === L.length - 1;
  }
  function step(d) {                                                                            // -1: the change before, starting with the latest one; 1: the one after
    const L = placesOf(); if (!L.length) { say(t().noPlace); return; }
    const i = indexNow(L), j = i < 0 ? L.length - 1 : Math.max(0, Math.min(L.length - 1, i + d)); goPlace(L[j], j, L.length);
  }
  let goN = 0;
  function goPlace(p, i, n) {                                                                   // go to the step, and select what was changed there
    const me = ++goN, ids = q => new Set(p.recs.filter(r => r.t === q).map(r => r.id)), Bs = ids('b'), E = ids('e'); trace(); at = p.k; select(null); deck.jump(p.k + 1, .9);
    say([n ? `${i + 1} / ${n}` : '', placeName(p.k), p.at ? whenOf(p.at) : ''].filter(Boolean).join(' · '), [], true);
    let tries = 0; const look = () => {
      if (me !== goN || closed || S.length || (!Bs.size && !E.size)) return;
      const H = cur().k !== Math.max(0, p.k) ? [] : draw.hits.filter(h => shown(h) && (h.block ? Bs.has(h.block) : h.e && E.has(h.e.id)));
      if (H.length) { select(H); reveal(); } else if (++tries < 20) setTimeout(look, 80);
    };
    setTimeout(look, 80);
    const e = p.recs.some(r => 'sni'.includes(r.t)) && (p.k < 0 ? document.querySelector('.intro') : deck.stepEls[p.k]);
    if (e) { e.classList.remove('edflash'); void e.offsetWidth; e.classList.add('edflash'); setTimeout(() => e.classList.remove('edflash'), 1800); }
  }

  // ---------------------------------------------------------------- the look of new items: as the last one was left
  const STYLE = NOTE ? 'sr-note-style' : 'sr-style', FIRST = {text: {s: 44}, math: {s: 56}, box: {c: COLORS[1]}, arrow: {c: COLORS[1]}};      // annotations have a look of their own
  let looks = {}; try { looks = JSON.parse(api.ls.get(STYLE) || '{}') || {}; } catch (e) {}
  const styleOf = type => ({...FIRST[type], ...looks[type]});
  const learn = b => {                                                                          // after the size, colour or weight of an added item was changed
    if (!b || !FIRST[b.type]) return; const o = {}; for (const k of {text: ['s', 'c', 'b'], math: ['s', 'c']}[b.type] || ['c', 'lw']) if (b[k] != null) o[k] = b[k];
    looks[b.type] = o; api.ls.set(STYLE, JSON.stringify(looks));
  };

  // ---------------------------------------------------------------- toolbar, message line, overlay
  const layer = el('div', {class: 'edlayer'}), hov = el('div', {class: 'edbox hov', hidden: true}), box = el('div', {class: 'edbox', hidden: true}, el('i')), pop = el('div', {class: 'edpop', hidden: true}), log = el('div', {class: 'edlog', hidden: true});
  const marks = el('div', {}), ends = [0, 1].map(i => el('b', {class: 'edend', hidden: true, 'data-end': i})), grips = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map(g => el('b', {class: 'edgrip', hidden: true, 'data-g': g})); layer.append(hov, marks, box, ...grips, ...ends); stage.append(layer);
  const B = (name, label, onclick, o = {}) => el('button', {type: 'button', class: 'tbtn ' + (o.class || ''), onclick, title: o.title, 'data-b': name}, label);
  const bar = el('div', {class: 'edbar'}), msg = el('div', {class: 'edmsg', role: 'status'});
  let msgT = 0;
  const say = (s, acts = [], keep = false) => { clearTimeout(msgT); msg.textContent = ''; msg.append(el('span', {}, s), ...acts.map(([l, f]) => B('', l, () => { status(); f(); }))); if (!keep) msgT = setTimeout(status, 5000); };
  let trouble = null;                                                                           // [text, buttons]: a save that did not go through; shown until it is settled
  const status = () => {
    clearTimeout(msgT); paintTools(); if (P) { peekMsg(); return; } if (trouble && !tool) say(...trouble, true); else msg.textContent = tool ? t().draw(t()[tool]) : api.local ? t().localNote : NOTE ? t().noteHint : t().hint;
    paintSave();
  };
  const paintSave = () => { const s = bar.querySelector('[data-b=save]'); if (s) { s.textContent = busy ? t().saving : dirty ? t().save : t().saved; s.disabled = !dirty || !!busy; bar.querySelector('[data-b=undo]').disabled = !undo.length; bar.querySelector('[data-b=redo]').disabled = !redo.length; bar.querySelector('[data-b=paste]').disabled = !clip; } };
  const TOOLS = ['text', 'math', 'img', 'box', 'arrow', 'mask'];
  const paintTools = () => {                                                                    // the tool in use is filled: while drawing, and while what was just added with it is selected
    const now = tool || (made && sel && sel.block === made.id ? made.type : null), on = {find: !fp.hidden, log: !log.hidden};
    for (const b of bar.querySelectorAll('[data-b]')) { const n = b.dataset.b, v = n in on ? on[n] : TOOLS.includes(n) ? n === now : null; if (v != null && b.getAttribute('aria-pressed') !== String(v)) { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); } }
  };
  const setTool = n => { tool = n; layer.classList.toggle('cross', !!n); status(); };
  const file = el('input', {type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: () => { if (file.files[0]) addImage(file.files[0]); file.value = ''; }});
  function buildToolbar() {
    const x = t(), hasMath = !!(window.MathJax && window.MathJax.tex2svg); bar.textContent = '';
    bar.append(
      el('div', {class: 'grp'}, B('text', '＋ ' + x.text, () => { setTool(null); addBlock({type: 'text', text: x.newText, w: 0, ...styleOf('text')}); }), hasMath ? B('math', '＋ ' + x.math, () => { setTool(null); addBlock({type: 'math', text: 'y = \\frac{a}{b}', ...styleOf('math')}); }) : null, B('img', '＋ ' + x.img, () => { setTool(null); file.click(); }),
        ...['box', 'arrow', 'mask'].map(n => B(n, '＋ ' + x[n], () => { const on = tool !== n; select(null); setTool(on ? n : null); }))),
      el('div', {class: 'grp'}, B('step', '＋ ' + x.step, () => addStep(cur().k)), B('page', '＋ ' + x.page, () => addPage(cur().v.key))),
      el('div', {class: 'grp'}, B('paste', x.paste, () => pasteItems()), B('undo', x.undo, () => travel(undo, redo)), B('redo', x.redo, () => travel(redo, undo)), B('find', x.find, () => toggleFind()), B('log', x.log, toggleLog), B('export', x.exp, exportDoc)),
      el('div', {class: 'grp'}, B('prev', '‹ ' + x.prev, () => step(-1), {title: x.prevT}), B('places', '', () => { tab = 'now'; log.hidden ? toggleLog() : fillLog(); }, {title: x.listT}), B('next', x.next + ' ›', () => step(1), {title: x.nextT})),
      el('div', {class: 'grp'}, B('zout', '－', () => zoomStep(-1), {title: x.zout}), B('zoom', '', () => setView(1), {title: x.zfit}), B('zin', '＋', () => zoomStep(1), {title: x.zin})),
      el('div', {class: 'grp'}, B('save', x.save, () => save(), {class: 'pri'})), file);
    status(); nav(); paintZoom();
  }
  const tline = stage.parentNode.querySelector('.timeline'), view = el('div', {class: 'edview'}); stage.before(bar, msg, view); view.append(stage); body.append(pop, log);

  // ---------------------------------------------------------------- the magnified view
  const Z = {k: 1, x: 0, y: 0}, MAXZ = 8, clampTo = (v, a, z) => Math.max(a, Math.min(z, v));      // k = how many times larger; x, y = which part of the stage (0 … 1) is at the left and the top of the view
  function setView(k, x = 0, y = 0) {
    k = clampTo(k, 1, MAXZ); if (k < 1.02) k = 1; const m = 1 - 1 / k; Z.k = k; Z.x = clampTo(x, 0, m); Z.y = clampTo(y, 0, m);
    view.classList.toggle('in', k > 1); stage.style.width = k * 100 + '%'; stage.style.left = -Z.x * k * 100 + '%'; stage.style.top = -Z.y * k * 100 + '%'; deck.zoom = k; deck.resize(); paintZoom();
  }
  const paintZoom = () => { const b = n => bar.querySelector(`[data-b=${n}]`); if (!b('zoom')) return; b('zoom').textContent = Math.round(Z.k * 100) + '%'; b('zout').disabled = Z.k === 1; b('zin').disabled = Z.k === MAXZ; b('zoom').classList.toggle('on', Z.k > 1); };
  const zoomAt = (k, u, v) => { k = clampTo(k, 1, MAXZ); setView(k, Z.x + u / Z.k - u / k, Z.y + v / Z.k - v / k); };      // (u, v) = the place in the view (0 … 1) that stays where it is
  const middle = (b, k) => setView(k, (b[0] + b[2]) / 3840 - .5 / k, (b[1] + b[3]) / 2160 - .5 / k), selBox = () => { const L = parts().map(find).filter(Boolean); return L.length ? union(L) : null; };
  function zoomStep(d) {                                                                        // buttons and keys: towards what is selected
    const L = [1, 1.5, 2, 3, 4, 6, MAXZ], k = d > 0 ? L.find(v => v > Z.k * 1.01) || MAXZ : L.filter(v => v < Z.k * .99).pop() || 1, b = selBox(); if (b) middle(b, k); else zoomAt(k, .5, .5);
  }
  const reveal = () => requestAnimationFrame(() => requestAnimationFrame(() => {                // what was selected by the program has to be in the view
    const b = Z.k > 1 && !closed && selBox(); if (!b) return; const x = Z.x * 1920, y = Z.y * 1080, x1 = x + 1920 / Z.k, y1 = y + 1080 / Z.k, u = (b[0] + b[2]) / 2, v = (b[1] + b[3]) / 2; if (u < x || u > x1 || v < y || v > y1) middle(b, Z.k);
  }));
  const pan = (dx, dy) => { const r = view.getBoundingClientRect(); setView(Z.k, Z.x - dx / r.width / Z.k, Z.y - dy / r.height / Z.k); };      // by screen pixels
  layer.addEventListener('wheel', e => {
    const q = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1, r = view.getBoundingClientRect(); let dx = e.deltaX * q, dy = e.deltaY * q;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); zoomAt(Z.k * Math.exp(-clampTo(dy, -50, 50) * .006), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); return; }
    if (Z.k === 1) return; e.preventDefault(); if (e.shiftKey && !dx) { dx = dy; dy = 0; } pan(-dx, -dy);      // magnified: the wheel moves the view, not the narration
  }, {passive: false});
  let space = false; const setSpace = on => { space = on; layer.classList.toggle('pan', on); };
  // the toolbar starts below the buttons at the top right (their size depends on the theme), and the stage takes the height that is left
  const topbar = document.querySelector('.topbar'); let msgH = 0;
  const fit = () => {
    if (!deck.editing) return; const r = topbar && topbar.getBoundingClientRect(), top = Math.ceil(r && r.height ? r.bottom + 10 : 60); msgH = Math.max(msgH, msg.offsetHeight);
    body.style.setProperty('--edtop', top + 'px'); body.style.setProperty('--edh', Math.max(200, innerHeight - top - bar.offsetHeight - msgH - (tline ? tline.offsetHeight : 0) - 3 * 8 - 16) + 'px');
  };
  const refit = () => { msgH = 0; fit(); }, fitObs = new ResizeObserver(fit); [topbar, bar, msg, tline].filter(Boolean).forEach(n => fitObs.observe(n)); addEventListener('resize', refit);

  // ---------------------------------------------------------------- stage items
  const onStage = ([x, y]) => [Math.max(0, Math.min(1920, x)), Math.max(0, Math.min(1080, y))], unit = e => { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 1920, (e.clientY - r.top) / r.height * 1080]; };
  const near = (a, b, d = 14) => Math.abs(a[0] - b[0]) < d && Math.abs(a[1] - b[1]) < d;
  const solid = h => h.kind === 'shape' || h.kind === 'gl', shown = h => h.a > (solid(h) ? .06 : .25), inBox = ([x, y], b, d = 6 / Z.k) => x > b[0] - d && x < b[2] + d && y > b[1] - d && y < b[3] + d;
  const area = h => (h.box[2] - h.box[0] + 12) * (h.box[3] - h.box[1] + 12), small = (a, b) => area(a) - area(b);
  const arrowOf = h => h && h.b && h.b.type === 'arrow' ? [h.b.x + (h.ox || 0), h.b.y + (h.oy || 0), h.b.w, h.b.h] : null;       // start x, y and the way to the tip, as drawn
  const offLine = (h, [x, y]) => { const [ax, ay, dx, dy] = arrowOf(h), t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
  const pickAt = p => {                                                                         // what is drawn right here: the closest line, then the smallest item; an arrow only near its line
    const c = draw.hits.filter(h => shown(h) && inBox(p, h.box)).map(h => [h, solid(h) ? h.ink ? Math.round(inkDist(h, ...p, Math.max(2, 9 / Z.k)) / 3) : Infinity : arrowOf(h) ? offLine(h, p) < Math.max(24 / Z.k, 6 * (h.b.lw || 1)) ? 0 : Infinity : 0]).filter(q => q[1] < Infinity);
    return c.length ? c.sort((a, b) => a[1] - b[1] || small(a[0], b[0]))[0][0] : null;
  };
  const around = p => draw.hits.filter(h => solid(h) && shown(h) && inBox(p, h.box, 0) && area(h) < 1920 * 1080 * .85).sort(small)[0] || null;       // inside an axis, between its lines
  const framed = r => draw.hits.filter(h => shown(h) && h.scope !== '*' && [0, 1].every(i => { const a = h.box[i], b = Math.max(a + 1, h.box[i + 2]); return (Math.min(b, r[i + 2]) - Math.max(a, r[i])) / (b - a) > .7; }));
  const union = L => L.reduce((a, h) => [Math.min(a[0], h.box[0]), Math.min(a[1], h.box[1]), Math.max(a[2], h.box[2]), Math.max(a[3], h.box[3])], [1e9, 1e9, -1e9, -1e9]);
  const same = (h, s) => h.kind === s.kind && h.scope === s.scope && (solid(h) || h.src === s.src || (s.dyn && norm(h.src) === norm(s.src)));
  let ix = {};                                                                                  // the hits of this frame by place and by edit
  const index = () => {
    if (ix.hits === draw.hits) return ix; ix = {hits: draw.hits, at: new Map(), by: new Map()};
    for (const h of draw.hits) if (h.kind === 'shape') { ix.at.set(h.look.o + Math.round(h.look.x * 2) + ',' + Math.round(h.look.y * 2), h); if (h.e) ix.by.has(h.e.id) ? ix.by.get(h.e.id).push(h) : ix.by.set(h.e.id, [h]); }
    return ix;
  };
  const find = s => {                                                                           // where a selected item is in this frame
    if (s.block) return draw.hits.find(h => h.block === s.block);
    if (s.kind === 'shape') {
      const m = s.eid && index().by.get(s.eid); if (m) return m.length === 1 ? m[0] : m.whole = m.whole || {...m[0], box: union(m), many: true};
      const h = index().at.get(s.look.o + Math.round(s.look.x * 2) + ',' + Math.round(s.look.y * 2)); if (h && h.scope === s.scope && h.look.c === s.look.c && Math.abs(h.look.w - s.look.w) + Math.abs(h.look.h - s.look.h) < 4) return h;
    }
    const c = draw.hits.filter(h => same(h, s)); if (s.kind === 'gl') return c[0];
    if (s.kind === 'shape') {
      const q = s.look, far = h => h.look.o !== q.o || Math.abs(h.look.l - q.l) > 1 ? 1e9 : Math.hypot(h.look.x - q.x, h.look.y - q.y) + (Math.abs(h.look.w - q.w) + Math.abs(h.look.h - q.h)) * .2 + (h.look.c === q.c ? 0 : 8);
      const best = c.map(h => [far(h), h]).sort((a, b) => a[0] - b[0])[0]; return best && best[0] < 90 ? best[1] : undefined;
    }
    return c.sort((a, b) => Math.hypot(a.at[0] - s.at[0], a.at[1] - s.at[1]) - Math.hypot(b.at[0] - s.at[0], b.at[1] - s.at[1]))[0];
  };
  const keyOf = h => h.block ? {block: h.block, key: cur().v.key} : {kind: h.kind, src: h.src, raw: h.raw, at: h.at, scope: h.scope, key: h.scope, look: h.look, hit: h, now: draw.hits, eid: h.e ? h.e.id : null};
  const isKey = (h, s) => s.block || h.block ? h.block === s.block : same(h, s) && (s.eid && h.e ? h.e.id === s.eid && (solid(h) || near(h.at, s.at)) : near(h.at, s.at, 3) && (!s.look || (h.look.o === s.look.o && Math.abs(h.look.w - s.look.w) + Math.abs(h.look.h - s.look.h) < 6)));
  const blockOf = s => (doc.scenes[s.key] && doc.scenes[s.key].blocks || []).find(b => b.id === s.block);
  const editOf = s => (doc.scenes[s.key] && doc.scenes[s.key].edits || []).find(e => e.id === s.eid);
  const parts = () => S.flatMap(s => [s, ...(s.mates || [])]);
  // a straight line or an arrow: {a, b, …} = its ends as they are seen (lineOf), or null
  const lineIn = h => h && h.kind === 'shape' && !h.many ? lineOf(h.ink, h.e && h.e.lw || 1) : null;
  const endsOf = h => { if (!h) return null; const a = arrowOf(h), l = a ? null : lineIn(h); return a ? [[a[0], a[1]], [a[0] + a[2], a[1] + a[3]]] : l && [l.a, l.b]; };
  // an arrow can be made of three separate lines: the two short ones of its head go with the long one
  const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), sole = h => { const l = h.kind === 'shape' && h.ink.length === 1 ? lineIn(h) : null; return l && l.plain ? l : null; };
  const twinLook = (o, h) => o !== h && o.kind === 'shape' && o.scope === h.scope && o.look.c === h.look.c && Math.abs(o.look.l - h.look.l) < .1;
  function barbsOf(h) {
    const l = sole(h); if (!l) return []; const n = gap(l.a, l.b), most = Math.min(45 * (h.e && h.e.lw || 1), n * .6), L = draw.hits.filter(o => twinLook(o, h)).map(o => [o, sole(o)]).filter(([, m]) => m && gap(m.a, m.b) <= most);
    return [l.a, l.b].flatMap(p => { const at = L.filter(([, m]) => gap(p, m.a) < 3 || gap(p, m.b) < 3); return at.length === 2 ? at.map(q => q[0]) : []; });
  }
  const shaftOf = h => { const m = !solid(h) || h.block ? null : sole(h); return m && draw.hits.find(o => { const l = twinLook(o, h) && sole(o); return l && gap(l.a, l.b) > gap(m.a, m.b) && [l.a, l.b].some(p => gap(p, m.a) < 3 || gap(p, m.b) < 3) && barbsOf(o).includes(h); }) || h; };
  const stamp = (b, v, st) => { if (st.i > 0) b.from = st.uid; if (NOTE && st.i < v.steps.length - 1) b.until = st.uid; return b; };   // from this step on; an annotation only on this step (讲解页)
  // the page at many moments (deck.sweep), computed once per page and language
  const sweeps = new Map(), sweepOf = key => { const vi = deck.VIEW.findIndex(v => v.key === key), id = deck.lang + key; if (vi < 0) return {sweep: [], runs: []}; if (!sweeps.has(id)) sweeps.set(id, deck.sweep(vi)); return sweeps.get(id); };
  // the edit record of a source item, created on first change
  function record(s) {
    let e = editOf(s); if (e) return e;
    if (s.kind === 'shape') {
      e = (ed(s.key).edits || []).find(q => q.kind === 'shape' && matches(q.s, s.look, cur().p)); if (e) { s.eid = e.id; return e; }      // one of a swarm that was changed already
      e = {id: rid('e'), kind: 'shape', s: signature(s.hit, cur().p, sweepOf(s.key), s.now)};
    } else { e = {id: rid('e'), kind: s.kind, src: s.src}; if (s.dyn) e.dyn = true; if (s.at1) e.at = s.at.map(Math.round); }
    list(s.key, 'edits').push(e); s.eid = e.id; return e;
  }
  // records of everything that is selected; what is changed together gets the same batch number `n`
  function records() {
    const P = parts(), n = P.length > 1 ? rid('n') : null, had = new Set(Object.values(doc.scenes).flatMap(e => e.edits || [])), out = new Set(), alike = new Map();
    for (const s of P) if (s.kind === 'shape' && !s.eid) { const {o, c, l, w, h} = s.look, id = [s.key, o, c, l, Math.round(w), Math.round(h)].join(); alike.has(id) ? alike.get(id).push(s) : alike.set(id, [s]); }
    for (const L of alike.values()) { const q = dots(L, cur().p, sweepOf(L[0].key)); if (q) { const e = {id: rid('e'), kind: 'shape', s: q}; list(L[0].key, 'edits').push(e); L.forEach(s => s.eid = e.id); } }
    for (const s of P) { const r = s.block ? blockOf(s) : record(s); if (!r) continue; if (n && !s.block && !had.has(r)) r.n = n; out.add(r); }
    return [...out];
  }
  // numbers that run with the animation; and is the same text on the page more than once?
  function study(s, h) {
    s.eid = h.e ? h.e.id : null; s.dyn = h.e ? !!h.e.dyn : false;
    if (!h.e && s.kind === 'text' && s.scope !== '*' && norm(s.src) !== s.src) {
      const seen = new Set([s.src]);
      for (const f of sweepOf(s.key).sweep) for (const q of f.H) if (q.kind === 'text' && norm(q.src) === norm(s.src) && near(q.at, s.at)) seen.add(q.src);
      s.dyn = seen.size > 3;                                                                     // a few values = different labels at the same place
    }
    const twins = draw.hits.filter(q => same(q, s) && !near(q.at, s.at)); s.twins = twins.length; s.at1 = h.e ? !!h.e.at : twins.length > 0;
  }
  // a filled box that fits closely around a text or a picture goes with it
  function matesOf(h) {
    if (h.block) return []; if (solid(h)) return barbsOf(h).map(keyOf); const b = h.box, w = b[2] - b[0], q = b[3] - b[1];
    const m = draw.hits.filter(o => o.kind === 'shape' && o.scope === h.scope && shown(o) && o.ink.some(i => i.fill) && o.box[0] <= b[0] + 2 && o.box[1] <= b[1] + 6 && o.box[2] >= b[2] - 2 && o.box[3] >= b[3] - 6 && o.box[2] - o.box[0] < w + 70 && o.box[3] - o.box[1] < q + 50).sort(small)[0];
    if (!m || draw.hits.some(o => o !== h && o !== m && !solid(o) && shown(o) && o.box[0] > m.box[0] && o.box[2] < m.box[2] && o.box[1] > m.box[1] && o.box[3] < m.box[3])) return [];
    return [keyOf(m)];
  }
  function select(h, add = false) {                                                             // h = an item, a list of items, or null
    if (document.activeElement && pop.contains(document.activeElement)) document.activeElement.blur(); made = null;
    const L = Array.isArray(h) ? h : h ? [h] : [], fresh = []; if (L.length === 1) L[0] = shaftOf(L[0]);
    for (const q of L) {
      const i = add ? S.findIndex(s => isKey(q, s)) : -1; if (i >= 0) { if (L.length === 1) S.splice(i, 1); continue; }
      const s = keyOf(q); if (!s.block && !solid(q)) study(s, q); if (L.length === 1) s.mates = matesOf(q); fresh.push(s);
    }
    S = add ? [...S, ...fresh] : fresh; sel = S.length === 1 ? S[0] : null; buildPop();
  }
  const selected = h => S.find(s => isKey(h, s) || (s.mates || []).some(m => isKey(h, m)));
  function toggle(h) { const s = selected(h); if (!s) { select(h, true); return; } S = S.filter(q => q !== s); sel = S.length === 1 ? S[0] : null; buildPop(); }
  let live = null;                                                                              // snapshot state of the current gesture
  const begin = () => { if (!live) { live = true; snap(); } }, end = () => { live = null; };
  // what is stored becomes what is seen: the engine keeps texts on the stage and wraps them, a gesture starts from there
  const settle = o => { const h = draw.hits.find(h => o.kind ? h.e && h.e.id === o.id : h.block === o.id); if (!h) return; if (!o.kind) { o.x = Math.round(o.x + (h.ox || 0)); o.y = Math.round(o.y + (h.oy || 0)); } else if (h.dx != null && h.kind !== 'shape') { o.dx = Math.round(h.dx); o.dy = Math.round(h.dy); } if (h.wide && !o.w) o.w = Math.round(h.wide); };
  const reach = () => {                                                                         // what has to stay on the stage: not the backdrop, and of a 3D model its middle
    const L = parts().map(find).filter(h => h && area(h) < 1920 * 1080 * .85).map(h => { if (h.kind !== 'gl') return h; const [a, b, c, d] = h.box, u = (c - a) / 4, v = (d - b) / 4; return {box: [a + u, b + v, c - u, d - v]}; });
    return L.length ? union(L) : [960, 540, 960, 540];
  };
  const grip = () => { const box = reach(), R = records(); R.forEach(settle); return Object.assign(R.map(o => ({o, b: !o.kind, x: o.kind ? o.dx || 0 : o.x, y: o.kind ? o.dy || 0 : o.y})), {box}); };
  const hold = (v, a, b, size) => Math.max(Math.min(-a, size - b, 0), Math.min(Math.max(-a, size - b, 0), v));           // a drag ends at the edge of the stage
  const shift = (G, dx, dy) => { dx = hold(dx, G.box[0], G.box[2], 1920); dy = hold(dy, G.box[1], G.box[3], 1080); for (const {o, b, x, y} of G) { o[b ? 'x' : 'dx'] = Math.round(x + dx); o[b ? 'y' : 'dy'] = Math.round(y + dy); } touch(); };
  function remove() {
    if (!S.length) return; const n = S.length;
    commit(() => { for (const r of records()) if (r.kind) r.hide = true; else for (const e of Object.values(doc.scenes)) if (e.blocks && e.blocks.includes(r)) e.blocks.splice(e.blocks.indexOf(r), 1); }, {dom: false});
    select(null); say(n > 1 ? t().goneN(n) : t().undone, [[t().undo, () => travel(undo, redo)]]);
  }

  // copy, cut, paste. What is selected becomes items added on the web (blocks), so it can be pasted on any page: texts and
  // formulas stay editable, pictures stay pictures, and the shapes (curves, axes …) and the 3D model become one picture of the
  // place they cover, taken from the stage as it is now; texts inside that place are part of the picture.
  const grab = box => new Promise((done, no) => {                                               // a part of the stage, right after a frame was painted
    const key = cur().v.key, cb = () => {
      deck.onFrames.splice(deck.onFrames.indexOf(cb), 1); if (cur().v.key !== key) return no(new Error('the page changed'));
      const [x0, y0, x1, y1] = [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(1920, box[2]), Math.min(1080, box[3])], w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
      const L = ['gl', 'ov'].map(id => document.getElementById(id)).filter(Boolean), k = Math.min(2, L[L.length - 1].width / 1920), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      for (const s of L) g.drawImage(s, x0 * s.width / 1920, y0 * s.height / 1080, w * s.width / 1920, h * s.height / 1080, 0, 0, c.width, c.height);
      c.toBlob(b => b ? done(b) : no(new Error('no picture')), 'image/webp', .92);
    };
    deck.onFrames.push(cb);
  });
  function copyItems() {
    const P = parts().map(s => [s, find(s)]).filter(([, h]) => h); if (!P.length) return null;
    const S1 = P.filter(([s]) => !s.block && solid(s)).map(([, h]) => h), fore = S1.filter(h => area(h) < 1920 * 1080 * .85), S2 = fore.length ? fore : S1, box =      // not the backdrop, unless it is all
      S2.length ? union(S2).map((v, i) => Math.round(i < 2 ? v - 4 : v + 4)) : null;
    const inPic = h => box && h.box[0] >= box[0] - 2 && h.box[1] >= box[1] - 2 && h.box[2] <= box[2] + 2 && h.box[3] <= box[3] + 2;
    const items = [], c = {id: rid('c'), key: cur().v.key, n: 0, items, count: P.length};
    for (const [s, h] of P) {
      if (solid(s) && !s.block || inPic(h) && !S2.includes(h)) continue;
      if (s.block) { const b = blockOf(s); if (!b) continue; const o = clone(b); if (o.pics) { o.src = o.pics[cur().st.uid] || o.src; delete o.pics; } for (const k of ['id', 'from', 'until', 'own']) delete o[k]; o.x = Math.round(o.x + (h.ox || 0)); o.y = Math.round(o.y + (h.oy || 0)); items.push(o); continue; }
      const text = h.e && !h.e.hide ? editText(h.e, h.raw, deck.lang) : h.src, at = {x: Math.round(h.box[0]), y: Math.round(h.box[1])};
      if (s.kind === 'text') items.push({type: 'text', text, s: Math.round(h.size || 40), c: h.color, w: h.wide ? Math.round(h.wide) + 2 : 0, ...at});
      else if (s.kind === 'math') items.push({type: 'math', text, s: Math.round(h.size || 40), c: h.color, ...at});
      else if (s.kind === 'img') items.push({type: 'img', src: h.src, w: Math.round(h.box[2] - h.box[0]), h: Math.round(h.box[3] - h.box[1]), ...at});
    }
    if (box) { const it = {type: 'img', x: box[0], y: box[1], w: box[2] - box[0], h: box[3] - box[1]}; items.unshift(it); c.shot = grab(box); c.wait = c.shot.then(b => api.upload(b)).then(src => { it.src = src; }); c.wait.catch(() => {}); }      // below the texts
    return c;
  }
  const MARK = 'scroll-remote:';                                                                 // what the system clipboard holds after a copy here
  function copy(e) { const c = copyItems(); if (!c) return null; clip = c; if (e && e.clipboardData) { e.preventDefault(); e.clipboardData.setData('text/plain', MARK + c.id); } else if (navigator.clipboard) navigator.clipboard.writeText(MARK + c.id).catch(() => {}); status(); return c; }
  async function cut(e) { const c = copy(e); if (!c) return; if (c.shot) await c.shot.catch(() => {}); remove(); say(t().cutN(c.count), [[t().undo, () => travel(undo, redo)]]); }
  async function pasteItems(c = clip) {
    if (!c || !c.items.length) return;
    if (c.wait) { say(t().shot, [], true); try { await c.wait; } catch (e) { say(t().upFail(e.message || e), [], true); return; } status(); }
    const {v, st} = cur(), d = c.key === v.key ? 30 * ++c.n : 0, ids = [];                      // on the same page a little to the side, on another one at the same place
    commit(() => { const L = list(v.key, 'blocks'); for (const o of c.items) { if (o.type === 'img' && !o.src) continue; const b = stamp({...clone(o), id: rid('b'), x: o.x + d, y: o.y + d}, v, st); L.push(b); ids.push(b.id); } }, {dom: false});
    S = ids.map(id => ({block: id, key: v.key})); sel = S.length === 1 ? S[0] : null; buildPop(); reveal(); say(t().pasted(ids.length));
  }
  const clipButtons = () => [B('', t().copy, () => { if (copy()) say(t().copied(clip.count)); }), B('', t().cut, () => cut())];

  // ---------------------------------------------------------------- the form of a shape
  // the squares around the selected box, cover, picture or shape: which of them there is room for
  function gripsOf(h) {
    if (!sel || !h || h.many || (sel.mates || []).length || endsOf(h)) return []; const b = h.b; if (h.block ? !['box', 'mask', 'img'].includes(b.type) : h.kind !== 'shape') return [];
    const q = h.block ? h.box : frameBox(h), r = stage.getBoundingClientRect(), w = q[2] - q[0], v = q[3] - q[1], W = w / 1920 * r.width, V = v / 1080 * r.height; if (h.block && b.type === 'img') return ['nw', 'ne', 'sw', 'se'];
    if (W < 14 && V < 14) return ['se']; const across = v < 1 ? [] : ['n', 's'], along = w < 1 ? [] : ['w', 'e'];
    return [...(W >= 36 || W < 14 ? across : []), ...(V >= 36 || V < 14 ? along : []), ...(W >= 14 && V >= 14 ? ['nw', 'ne', 'sw', 'se'] : [])];
  }
  const near5 = v => Math.round(v * 1e5) / 1e5, tenth = v => Math.round(v * 10) / 10;
  // one side or corner (drag.g) is pulled by (dx, dy), the opposite one stays; keep = the same proportions
  function resizeTo(dx, dy, keep) {
    const {f: [x0, y0, x1, y1], g, o, at} = drag, w = x1 - x0, v = y1 - y0, X = g.includes('w') ? -1 : g.includes('e') ? 1 : 0, Y = g.includes('n') ? -1 : g.includes('s') ? 1 : 0, min = sel.block ? 8 : 2, r = sel.block ? blockOf(sel) : editOf(sel); if (!r) return;
    let kx = X && w ? Math.max(min, w + X * dx) / w : 1, ky = Y && v ? Math.max(min, v + Y * dy) / v : 1; if (X && Y && (keep || r.type === 'img')) kx = ky = Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky;
    const nx = X < 0 ? x1 - w * kx : x0, ny = Y < 0 ? y1 - v * ky : y0;
    if (sel.block) { r.x = Math.round(nx); r.y = Math.round(ny); r.w = Math.round(nx + w * kx) - r.x; r.h = Math.round(ny + v * ky) - r.y; touch(); return; }
    const one = !(r.s.r || r.s.q);                                                              // a swarm of dots: each one grows where it is
    for (const [s, d, k, a, p, n] of [['sx', 'dx', kx, at[0], x0, nx], ['sy', 'dy', ky, at[1], y0, ny]]) {
      const was = o[s] || 1, now = was * k, from = (p - (o[d] || 0) - a * (1 - was)) / was;     // from = where scenes.js draws this side
      if (Math.abs(now - 1) < 1e-4) delete r[s]; else r[s] = near5(now); if (one) r[d] = tenth(n - now * from - a * (1 - now));
    }
    touch();
  }
  // the selected line or arrow of scenes.js, then the lines of its head: their edits, where they are now and where they are drawn
  // (the two lines of a head look the same to shapes.js: they share one edit)
  const lineRecs = () => { records(); const had = new Set(); return parts().flatMap(s => { const e = editOf(s), q = find(s), l = lineIn(q && q.many ? index().by.get(s.eid)[0] : q); if (!e || !l || had.has(e)) return []; had.add(e); const [a0, b0] = unLine(e, l.a, l.b); return [{e, a: l.a, b: l.b, a0, b0, h: e.ln ? e.ln.h : l.h}]; }); };
  function lineTo(R, A, B) { const [m, ...heads] = R, f = bend(m.a, m.b, A, B); setLine(m.e, m.a0, m.b0, A, B, m.h); for (const l of heads) setLine(l.e, l.a0, l.b0, ...f([l.a, l.b]), l.h); }
  const thickOf = v => clampTo(Math.round(v * 1000) / 1000, .2, 12), setThick = (o, q) => { const v = thickOf((o.lw || 1) * q); if (Math.abs(v - 1) < .02) delete o.lw; else o.lw = v; };
  const thicken = q => commit(() => {                                                           // all lines of what is selected; a head grows along, its tip stays
    if (sel.block) { const b = blockOf(sel); setThick(b, q); learn(b); return; }
    const R = lineIn(find(sel)) ? lineRecs() : []; if (!R.length) { records().forEach(e => setThick(e, q)); return; }
    R.forEach((l, i) => {
      const was = l.e.lw || 1; setThick(l.e, q); if (!i) { setLine(l.e, l.a0, l.b0, l.a, l.b, l.h); return; }
      const m = R[0], k = (l.e.lw || 1) / was, end = Math.min(gap(l.a, m.b), gap(l.b, m.b)) < Math.min(gap(l.a, m.a), gap(l.b, m.a)) ? m.b : m.a; setLine(l.e, l.a0, l.b0, ...[l.a, l.b].map(p => [end[0] + (p[0] - end[0]) * k, end[1] + (p[1] - end[1]) * k]), l.h);
    });
  }, {dom: false});
  const thickButtons = () => [B('thin', '', () => thicken(1 / 1.25), {title: t().thin, class: 'lw'}), B('thick', '', () => thicken(1.25), {title: t().thick, class: 'lw'})];

  // pointer: hover, select, drag, resize, draw
  let drag = null;
  const rect = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const onSel = p => parts().some(s => { const h = find(s); return h && inBox(p, h.box); });        // inside something that is selected
  const snap15 = (f, p) => { const dx = p[0] - f[0], dy = p[1] - f[1], r = Math.hypot(dx, dy), a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * Math.PI / 12; return onStage([f[0] + r * Math.cos(a), f[1] + r * Math.sin(a)]); };
  layer.onpointermove = e => {
    const p = unit(e);
    if (drag && drag.mode === 'pan') { setView(Z.k, drag.x, drag.y); pan(e.clientX - drag.c[0], e.clientY - drag.c[1]); return; }
    if (drag) {
      let dx = p[0] - drag.p[0], dy = p[1] - drag.p[1]; if (!drag.on && Math.hypot(dx, dy) < 5 / Z.k) return;
      if (!drag.on) {
        drag.on = true; hov.hidden = true;
        if (drag.mode === 'move') { if (drag.only) select(drag.h); begin(); drag.G = grip(); }
        else if (drag.mode === 'size') {
          begin(); const {h} = drag, o = sel.block ? blockOf(sel) : record(sel); settle(o); drag.o = {...o, w0: h.box[2] - h.box[0], h0: h.box[3] - h.box[1], x0: h.box[0]};
          if (drag.g) { drag.f = sel.block ? [o.x, o.y, o.x + o.w, o.y + o.h] : frameBox(h); drag.at = h.look && [h.look.x, h.look.y]; } else if (!sel.block) drag.al = (h.at[0] - h.box[0] + (h.dx ?? (h.e && h.e.dx || 0))) / drag.o.w0;
        }
        else if (drag.mode === 'end') { begin(); if (sel.block) settle(blockOf(sel)); else drag.R = lineRecs(); }
        else if (drag.mode === 'draw') { begin(); const {v, st} = cur(), b = drag.b = stamp({id: rid('b'), type: tool, ...styleOf(tool), x: 0, y: 0, w: 0, h: 0}, v, st); list(v.key, 'blocks').push(b); drag.key = v.key; }
      }
      if (drag.mode === 'draw') {                                                               // the new item is drawn as it is dragged
        const b = drag.b, [x, y] = drag.p, [u, v] = drag.q = b.type === 'arrow' && e.shiftKey ? snap15(drag.p, p) : onStage(p);
        Object.assign(b, b.type === 'arrow' ? {x, y, w: u - x, h: v - y} : {x: Math.min(x, u), y: Math.min(y, v), w: Math.abs(u - x), h: Math.abs(v - y)}); for (const k of ['x', 'y', 'w', 'h']) b[k] = Math.round(b[k]);
        touch(); return;
      }
      if (drag.mode === 'end') {                                                                // one end of an arrow; the other one stays
        if (!sel.block) {
          const m = drag.R[0]; if (!m) return; const tip = drag.end === 1, q = e.shiftKey ? snap15(tip ? m.a : m.b, p) : onStage(p), [A, B] = tip ? [m.a, q] : [q, m.b];
          if (gap(A, B) >= 8) { lineTo(drag.R, A, B); touch(); } return;
        }
        const b = blockOf(sel); if (!b) return; const tip = drag.end === 1, fixed = tip ? [b.x, b.y] : [b.x + b.w, b.y + b.h], [u, v] = e.shiftKey ? snap15(fixed, p) : onStage(p);
        if (tip) { b.w = Math.round(u - b.x); b.h = Math.round(v - b.y); } else { b.x = Math.round(u); b.y = Math.round(v); b.w = Math.round(fixed[0] - b.x); b.h = Math.round(fixed[1] - b.y); }
        touch(); return;
      }
      if (drag.mode === 'frame') { drag.q = onStage(p); place(hov, rect(drag.p, drag.q)); return; }
      if (drag.mode === 'size') {
        if (drag.g) { const q = onStage(p); resizeTo(q[0] - drag.p[0], q[1] - drag.p[1], e.shiftKey); return; }
        const b = sel.block ? blockOf(sel) : record(sel), o = drag.o;
        if (!sel.block && sel.kind !== 'text') {                                                // a formula or a picture of scenes.js: its upper left corner stays
          const q = Math.max(.1, 1 + dx / o.w0); b.k = +((o.k || 1) * q).toFixed(3); b.dx = Math.round((o.dx || 0) + drag.al * o.w0 * (q - 1)); if (sel.kind === 'math') b.dy = Math.round((o.dy || 0) + o.h0 * (q - 1) / 2); touch(); return;
        }
        const w = Math.round(Math.max(120, Math.min(1920 - o.x0, o.w0 + dx)));
        if (!sel.block) { b.w = w; b.dx = Math.round((o.dx || 0) + (w - o.w0) * ({center: .5, right: 1}[drag.h.al] || 0)); touch(); return; }       // the left edge stays
        if (b.type === 'text') b.w = w; else if (b.type === 'math') b.s = Math.max(14, Math.round(o.s * Math.max(.2, 1 + dx / o.w0)));
        touch(); return;
      }
      if (e.shiftKey) Math.abs(dx) >= Math.abs(dy) ? dy = 0 : dx = 0;                           // Shift: only sideways, or only up and down
      shift(drag.G, dx, dy); return;
    }
    const h = tool || space ? null : pickAt(p); hov.hidden = !h; if (h) place(hov, h.box); layer.classList.toggle('over', !!h || (!tool && onSel(p)));
  };
  layer.onpointerdown = e => {
    e.stopPropagation(); if (e.button > 1 || drag) return; e.preventDefault(); if (document.activeElement && document.activeElement !== body) document.activeElement.blur();
    layer.setPointerCapture(e.pointerId); const p = unit(e), ctrl = e.ctrlKey || e.metaKey, add = ctrl || e.shiftKey;
    if (e.button === 1 || space) { if (Z.k > 1) { drag = {mode: 'pan', c: [e.clientX, e.clientY], x: Z.x, y: Z.y}; layer.classList.add('panning'); } return; }
    if (tool) { drag = {mode: 'draw', p: onStage(p)}; return; }
    if (e.target.classList.contains('edend') && sel) { drag = {mode: 'end', p, end: +e.target.dataset.end}; return; }
    if ((e.target.tagName === 'I' || e.target.dataset.g) && sel) { drag = {mode: 'size', p, h: find(sel), g: e.target.dataset.g}; return; }
    const h = pickAt(p), own = parts().some(s => { const q = !solid(s) && find(s); return q && inBox(p, q.box, 0); });       // a selected text or picture lies on top of others
    if (add) {                                                                                  // a click adds or takes out one; Ctrl + drag moves all, Shift + drag moves in a straight line
      const mine = own || (h ? !!selected(h) : !ctrl && onSel(p)); if (!h && !mine) { drag = {mode: 'frame', p, add}; return; }
      if (ctrl && !h) { drag = {mode: 'frame', p, add}; return; } if (ctrl && !selected(h)) { select(h, true); drag = {mode: 'move', p}; return; }
      drag = {mode: 'move', p, h, flip: !!h, only: !ctrl && !mine}; return;
    }
    if (h && !selected(h) && !own) { select(h); drag = {mode: 'move', p}; return; }
    if (h || onSel(p)) { drag = {mode: 'move', p, h: own && S.length === 1 ? null : h || around(p)}; return; }
    drag = {mode: 'frame', p};
  };
  layer.onmousedown = e => { if (e.button === 1) e.preventDefault(); };                         // no automatic scrolling with the middle button
  layer.onpointerup = layer.onpointercancel = e => {
    const D = drag; drag = null; layer.classList.remove('panning');
    if (D && D.mode === 'draw') {
      const n = tool; tool = null; layer.classList.remove('cross'); hov.hidden = true;
      if (D.b) {                                                                                // drawn while dragging: only a minimum size is left to do
        const b = D.b; if (b.type === 'arrow') { if (Math.hypot(b.w, b.h) < 16) b.w = 400; } else { b.w = Math.max(16, b.w); b.h = Math.max(16, b.h); }
        touch(); end(); S = [sel = {block: b.id, key: D.key}]; buildPop(); status(); if (b.type === 'arrow') say(t().arrowHint); return;
      }
      const [x, y] = D.p; addBlock({type: n, ...styleOf(n), x: Math.round(x), y: Math.round(y), w: 400, h: n === 'arrow' ? 0 : 200});      // a click: an item of the usual size
    }
    if (D && D.mode === 'end' && D.on) buildPop();
    if (D && D.mode === 'frame') { hov.hidden = true; if (D.q) select(framed(rect(D.p, D.q)), D.add); else if (!D.add) select(around(D.p)); }
    if (D && D.mode === 'move' && !D.on && D.flip) { toggle(D.h); end(); return; }
    if (D && D.mode === 'move' && !D.on && D.h && (S.length > 1 || !selected(D.h))) select(D.h);       // a click on one of several: only that one
    if (D && D.mode === 'size' && D.on && sel && sel.block && (blockOf(sel) || {}).type === 'math') learn(blockOf(sel));
    if (D && (D.mode === 'move' || D.mode === 'size') && D.on) buildPop();
    end();
  };
  layer.onpointerleave = () => { if (!drag) hov.hidden = true; };
  layer.ondblclick = e => { e.stopPropagation(); const i = pop.querySelector('textarea'); if (i) { i.focus(); i.select(); } };
  const place = (d, b) => { d.hidden = false; d.style.left = b[0] / 19.2 + '%'; d.style.top = b[1] / 10.8 + '%'; d.style.width = (b[2] - b[0]) / 19.2 + '%'; d.style.height = (b[3] - b[1]) / 10.8 + '%'; };

  // follows the selected item every frame
  let popOf = null, navK = null, navTop = null;
  const onFrame = () => {
    if (P) { shade.hidden = !(P.img && (P.n == null || cur().k + 1 === P.n)); return; }             // a preview: nothing to follow
    if (cur().k !== navK || scrollY < 40 !== navTop) { navK = cur().k; navTop = scrollY < 40; nav(); }
    if (S.some(s => s.key !== '*' && cur().v.key !== s.key)) select(null);
    const now = parts().map(find).filter(h => h && h.a > .05), h = now.length ? {box: union(now)} : null, vis = !!h, h0 = sel && vis ? find(sel) : null, line = endsOf(h0), one = sel && (sel.block || line || (!solid(sel) && !sel.mates.length && h0 && h0.flat)), framing = !!drag && drag.mode === 'frame' && !!drag.q;
    let L = framing ? [...(drag.add ? now : []), ...framed(rect(drag.p, drag.q))] : one ? [] : [...new Set(now)]; if (L.length > 150) L = [{box: union(L)}];        // while framing: what will be selected
    while (marks.children.length < L.length) marks.append(el('div', {class: 'edbox'})); [...marks.children].forEach((d, i) => { if (L[i]) place(d, L[i].box); else d.hidden = true; });
    const put = (d, x, y) => { d.hidden = false; d.style.left = x / 19.2 + '%'; d.style.top = y / 10.8 + '%'; }, G = framing || !vis ? [] : drag && drag.g ? [drag.g] : gripsOf(h0);
    grips.forEach(d => { const g = d.dataset.g, b = h0 && h0.box; if (!G.includes(g)) d.hidden = true; else put(d, g.includes('w') ? b[0] : g.includes('e') ? b[2] : (b[0] + b[2]) / 2, g.includes('n') ? b[1] : g.includes('s') ? b[3] : (b[1] + b[3]) / 2); });
    box.hidden = !vis || !one; pop.hidden = !vis || framing; ends.forEach((d, i) => { if (!line || framing || !vis) d.hidden = true; else put(d, ...line[i]); }); if (!vis || framing) return;      // a line or an arrow: a dot at each end
    if (one) place(box, h.box); box.classList.toggle('size', !!one && !line && !G.length); box.classList.toggle('thin', !!line);
    const typing = pop.contains(document.activeElement); if (drag) return;         // keep the panel still while typing in it
    const r = view.getBoundingClientRect(), q0 = stage.getBoundingClientRect(), px = b => [0, 1, 2, 3].map(i => i % 2 ? clampTo(q0.top + b[i] / 1080 * q0.height, r.top, r.bottom) : clampTo(q0.left + b[i] / 1920 * q0.width, r.left, r.right));      // the part in the view
    const b = px(h.box), w = pop.offsetWidth, q = pop.offsetHeight, g = G.length ? 24 : 12, in1 = (v, a, z) => Math.max(a, Math.min(z, v)), over = (a, c) => Math.max(0, Math.min(a[2], c[2]) - Math.max(a[0], c[0])) * Math.max(0, Math.min(a[3], c[3]) - Math.max(a[1], c[1]));
    const pr = pop.getBoundingClientRect(); if (typing && popOf === S && !over([pr.left, pr.top, pr.right, pr.bottom], b)) return;
    const others = draw.hits.filter(o => !solid(o) && o.a > .25).map(o => px(o.box));                          // the side that covers the least of the other items
    const best = [[b[0], b[3] + g], [b[2] + g, b[1]], [b[0], b[1] - q - g], [b[0] - w - g, b[1]], [r.left - w - g, b[1]], [b[0], r.bottom + g]].map(([x, y]) => { x = in1(x, 8, innerWidth - w - 8); y = in1(y, 8, innerHeight - q - 8); const a = [x, y, x + w, y + q]; return {x, y, cost: over(a, b) * 20 + others.reduce((n, o) => n + over(a, o), 0)}; }).sort((a, c) => a.cost - c.cost)[0];
    popOf = S; pop.style.left = best.x + 'px'; pop.style.top = best.y + 'px';
  };
  deck.onFrames.push(onFrame);

  // the panel next to the selected item
  function buildPop() {
    paintTools();
    pop.textContent = ''; if (!S.length) { pop.hidden = true; return; }
    const reset = () => { commit(() => { for (const s of parts()) { const r = !s.block && editOf(s), L = r && list(s.key, 'edits'); if (r) L.splice(L.indexOf(r), 1); } }, {dom: false}); select(null); };
    const simple = !sel || (!sel.block && solid(sel)); pop.classList.toggle('slim', simple);
    if (simple) {                                                                               // several items, a shape or the 3D model: move and delete
      const x = t(), h = sel && find(sel), chart = sel && sel.kind === 'shape' && h && h.box[2] - h.box[0] > 200 && h.box[3] - h.box[1] > 120;
      pop.append(el('div', {}, sel ? lineIn(h) ? x.line : x[sel.kind] : x.many(S.length)), el('div', {class: 'row foot'}, ...(h && h.kind === 'shape' && h.ink.some(k => !k.fill) ? thickButtons() : []), chart ? B('chart', x.chart, () => { const b = h.box; select(framed([b[0] - 150, b[1] - 55, b[2] + 30, b[3] + 120])); }) : null, parts().some(s => !s.block && editOf(s)) ? B('', x.reset, reset) : null, ...clipButtons(), B('', x.del, remove, {class: 'warn'})));
      pop.hidden = false; return;
    }
    const x = t(), b = sel.block && blockOf(sel), e = () => b || editOf(sel), h = find(sel), raw = b ? b.text : sel.raw, type = b ? b.type : sel.kind;
    if (type === 'text' || type === 'math') {
      const now = b ? deck.T(b.text) : (() => { const r = editOf(sel), v = r && r.text != null ? (typeof r.text === 'object' ? r.text[deck.lang] : r.text) : null; return v ?? (sel.dyn ? toDyn(sel.src) : sel.src); })();
      const ta = el('textarea', {rows: Math.min(10, Math.max(type === 'math' ? 2 : 1, String(now).split('\n').length, Math.ceil(String(now).length / 34))), spellcheck: 'false', 'aria-label': x[type], oninput: () => {
        begin(); if (b) b.text = setL(b.text, b.text, deck.lang, ta.value);
        else { const r = record(sel), orig = sel.dyn ? toDyn(sel.src) : sel.src; if (ta.value === orig && typeof sel.raw !== 'object') delete r.text; else r.text = setL(sel.raw, r.text, deck.lang, ta.value); }
        touch();
      }, onblur: end});
      ta.value = now; pop.append(ta); if (sel.dyn) pop.append(el('div', {class: 'note'}, x.dyn));
      if (sel.twins) pop.append(el('label', {class: 'note'}, el('input', {type: 'checkbox', checked: !sel.at1, onchange: ev => { sel.at1 = !ev.target.checked; const r = editOf(sel); if (r) commit(() => { if (sel.at1) r.at = sel.at.map(Math.round); else delete r.at; }, {dom: false}); }}), ' ' + x.same));
    }
    const row = el('div', {class: 'row'});
    if (type !== 'mask' && type !== 'box' && type !== 'arrow') {
      const scale = q => commit(() => { if (b) { if (b.type === 'img') { b.w = Math.round(b.w * q); b.h = Math.round(b.h * q); } else b.s = Math.max(10, Math.round((b.s || 40) * q)); } else { const r = record(sel); r.k = +((r.k || 1) * q).toFixed(3); } learn(b); }, {dom: false});
      row.append(B('', 'A−', () => scale(1 / 1.1)), B('', 'A＋', () => scale(1.1)));
    }
    if (b && type === 'text') row.append(B('', 'B', () => commit(() => { b.b = !b.b; learn(b); }, {dom: false}), {class: 'bold'}));
    if (type !== 'mask' && type !== 'img') row.append(...COLORS.map(c => el('button', {type: 'button', class: 'sw', style: 'background:' + c, 'aria-label': c, onclick: () => commit(() => { (b || record(sel)).c = c; learn(b); }, {dom: false})})));
    if (type === 'box' || type === 'arrow') row.append(...thickButtons());
    if (type === 'text' && e() && e().w) row.append(B('auto', x.auto, () => { commit(() => { if (b) b.w = 0; else delete e().w; }, {dom: false}); buildPop(); }));
    pop.append(row);
    if (b) {                                                                                    // on which steps of this page
      const st = cur().v.steps, [i0, i1] = blockRange(b, st), opt = (i, on) => el('option', {value: i, selected: i === on}, x.stepN(i + 1));
      if (st.length > 1) pop.append(el('div', {class: 'row note'}, x.from, el('select', {onchange: ev => commit(() => { const i = +ev.target.value; if (i) b.from = st[i].uid; else delete b.from; }, {dom: false})}, ...st.map((_, i) => opt(i, i0))),
        x.until, el('select', {onchange: ev => commit(() => { const i = +ev.target.value; if (i < st.length - 1) b.until = st[i].uid; else delete b.until; }, {dom: false})}, ...st.map((_, i) => opt(i, i1)))));
    }
    pop.append(el('div', {class: 'row foot'}, !b && editOf(sel) ? B('', x.reset, reset) : null, ...clipButtons(), B('', x.del, remove, {class: 'warn'})));
    if (h) pop.hidden = false;
  }

  function addBlock(o) {
    const {v, st} = cur(), b = stamp({id: rid('b'), ...o}, v, st);
    if (b.x == null) { const n = (v.ed.blocks || []).length; b.x = Math.round(1920 * Z.x + (560 + n % 5 * 30) / Z.k); b.y = Math.round(1080 * Z.y + (420 + n % 5 * 40) / Z.k); }
    commit(() => list(v.key, 'blocks').push(b), {dom: false});
    made = ['text', 'math', 'img'].includes(b.type) ? b : null; S = [sel = {block: b.id, key: v.key}]; paintTools(); requestAnimationFrame(() => requestAnimationFrame(() => { if (sel && sel.block === b.id) { buildPop(); const ta = pop.querySelector('textarea'); if (ta) { onFrame(); ta.focus(); ta.select(); } } }));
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
  function stepSet(k, text) {                                                                   // changes the document only; the caller commits
    const st = deck.STEPS[k], v = deck.VIEW[st.scene];
    if (v.custom) { const s = doc.pages[v.key].steps.find(s => s.id === st.uid); s.text = setL(s.text, s.text, deck.lang, text); }
    else if (st.add) { const s = list(v.key, 'add').find(s => s.id === st.uid); s.text = setL(s.text, s.text, deck.lang, text); }
    else { const s = stepRec(v.key, st); if (text === deck.T(st.src) && typeof st.src !== 'object') delete s.text; else s.text = setL(st.src, s.text, deck.lang, text); }
  }
  function setStep(k, text) { if (text === deck.T(deck.STEPS[k].txt)) return false; commit(() => stepSet(k, text), {dom: false}); return true; }
  const stepRec = (key, st) => { const L = list(key, 'steps'); let s = L.find(s => sameSrc(s.src, st.src)); if (!s) L.push(s = {j: st.j, src: st.src}); return s; };
  const titleSet = (vi, text) => { const v = deck.VIEW[vi]; if (v.custom) doc.pages[v.key].title = setL(v.src, v.src, deck.lang, text); else ed(v.key).title = setL(v.src, ed(v.key).title, deck.lang, text); };
  function setTitle(vi, text) { const v = deck.VIEW[vi]; if (!text || text === deck.T(v.title)) return; commit(() => titleSet(vi, text), {dom: false}); }
  function addStep(k) {
    if (deck.overview) deck.overview.toggle(false);                                             // the new sentence is typed in the narration column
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
  let packs = 0;                                                                                // counts the copies of pages: a new one stops the one before
  const delPage = vi => deck.pageTools.remove([deck.VIEW[vi].key]);
  function addPage(after) {
    const id = rid('p'), s = rid('s');
    commit(() => { const o = pageOrder(deck.scenes, doc); o.splice(o.indexOf(after) + 1, 0, id); doc.order = o; doc.pages = doc.pages || {}; doc.pages[id] = {title: t().newPage, steps: [{id: s, text: t().newStep}]}; ed(id).blocks = [{id: rid('b'), type: 'text', x: 200, y: 110, w: 0, text: t().newPage, s: 60, b: true}]; });
    focusStep(deck.STEPS.findIndex(q => q.uid === s));
  }
  const movePage = (vi, d) => { if (deck.VIEW[vi + d]) deck.pageTools.move([deck.VIEW[vi].key], d < 0 ? deck.VIEW[vi - 1].key : (deck.VIEW[vi + 2] || {}).key); };
  // the annotations not yet handled, for the marks in the page overview: the ones being made, or in edit mode the ones on the server
  let pend = null;                                                                              // {note, base: recsOf(the version they were made on)}
  const noted = () => { const keys = deck.VIEW.map(v => v.key); return NOTE ? notedPages(theirs, doc, keys) : pend ? notedPages(pend.base, pend.note, keys) : new Set(); };
  async function readNotes() {
    if (NOTE || !opts.notes) return; const n = await opts.notes.load().catch(() => undefined); if (n === undefined) return;      // offline: the marks stay as they are
    if (!n || n.of == null) { pend = null; return; } if (pend && pend.note.rev === n.rev) return;
    pend = {note: n, base: recsOf(n.of ? await api.load(n.of).catch(() => null) || pub || {} : {})};
  }
  async function openNote(key) {                                                                // annotating: go to the annotations of the page, one after the other; editing: preview them
    const page = () => { const vi = deck.VIEW.findIndex(v => v.key === key); if (vi >= 0) deck.jump(deck.firstOf[vi] + 1); };
    if (NOTE) {
      unpeek(); trace(); const L = placesOf().filter(p => deck.VIEW[p.k < 0 ? 0 : deck.STEPS[p.k].scene].key === key).sort((a, b) => a.k - b.k), j = (L.findIndex(p => p.k === at) + 1) % L.length;
      if (L.length) goPlace(L[j], j, L.length); else page(); return;
    }
    if (!pend) return; const n = pend.note; if (!P || P.note !== n) { await peekNotes(n, t().notePending); if (!P || closed) return; P.note = n; }
    const s = P.spots.findIndex(q => q.key === key); if (s >= 0) { P.s = s; P.v = 1; showPeek(); } else { unpeek(); page(); }      // else: nothing to see on the stage or in the narration
  }
  // whole pages, also used by the page overview (overview.js). Each call is one step for Undo.
  deck.pageTools = {
    noted, readNotes, openNote,
    move(keys, before) { const next = clone(doc); if (movePages(deck.scenes, next, keys, before)) commit(() => { doc = next; }); },      // before = page key; none = to the end
    remove(keys) { if (keys.length >= deck.VIEW.length) { say(t().last); return false; } select(null); commit(() => hidePages(doc, keys)); say(t().goneP(keys.length), [[t().undo, () => travel(undo, redo)]]); return true; },
    clip: keys => clipPages(deck.scenes, doc, keys),
    paste(clip, after) { let ids; commit(() => { ids = pastePages(deck.scenes, doc, clip, after, () => rid('p')); }); return ids; },
    // copy: at once for this deck (the result), and a moment later on the system clipboard for other decks
    copy(keys) {
      const c = {id: rid('k'), list: clipPages(deck.scenes, doc, keys), busy: true}, n = c.list.length, me = ++packs, old = () => me !== packs || closed;
      const p = carry.pack(deck, doc, keys, c.id, (k, m) => { if (!old()) say(t().packing(Math.min(k + 1, m), m), [], true); }, old); p.catch(() => {});
      const send = () => (navigator.clipboard && window.ClipboardItem ? carry.toClipboard(p) : p.then(() => { throw new Error('no clipboard'); })).then(() => { if (!old()) say(t().packed(n)); }, async e => {
        const bad = await p.then(() => null, q => q); if (old()) return;                         // was it the packing or the clipboard?
        if (!bad && e.name === 'NotAllowedError') say(t().early, [[t().putIn, send]], true); else { console.error('copy pages', bad || e); say(t().packBad((bad || e).message || e), [], true); }
      });
      send().finally(() => { c.busy = false; }); return c;
    },
    async arrive(q) {                                                                           // a pack from the clipboard: from this deck its pages stay alive, from another one they come as pictures and texts
      const own = deck.overview.clip; let L = own.id === q.id ? own.list : q.from === carry.HERE && Array.isArray(q.own) ? q.own : null;
      if (!L) {
        say(t().arriving(q.pages.length), [], true);
        try { L = await carry.unpack(q, api.upload); await deck.preload(carry.picturesOf(L)); } catch (e) { console.error('paste pages', e); if (!closed) say(t().upFail(e.message || e), [], true); return; }
        if (closed) return;
      }
      if (P) unpeek(); select(null); deck.overview.paste(L); say(t().arrived(L.length), [[t().undo, () => travel(undo, redo)]]);
    },
    async button() {                                                                            // the "Paste" button: reading the clipboard asks for permission once, so only when it is needed
      const own = deck.overview.clip, ok = await navigator.permissions.query({name: 'clipboard-read'}).then(r => r.state === 'granted', () => false);
      const q = own.busy || (own.list.length && !ok) ? null : await carry.fromClipboard().catch(() => null); if (closed) return;
      if (q) this.arrive(q); else if (own.list.length) deck.overview.paste(); else say(t().noPages);
    },
  };
  const focusStep = k => { if (k < 0) return; deck.jump(k + 1); requestAnimationFrame(() => { const p = deck.stepEls[k] && deck.stepEls[k].querySelector('p'); if (p) { p.focus({preventScroll: true}); getSelection().selectAllChildren(p); } }); };
  const editable = (n, get, set, tex, write) => {                                               // write(text) changes the document only: what is typed is saved while typing, not only when the field is left
    let was = null; const text = () => n.innerText.replace(/\u00a0/g, ' ').trim();
    n.contentEditable = 'plaintext-only'; n.spellcheck = false;
    n.onfocus = () => { was = get(); if (tex && /\\\(/.test(get())) n.textContent = get(); };                 // show the source of typeset formulas
    n.oninput = n.oncompositionend = e => { const s = text(); if (!s || e.isComposing) return; begin(); write(s); touch(); };
    n.onblur = () => { const s = text(); if (s) set(s); end(); n.textContent = get(); if (tex && /\\\(/.test(get())) deck.typeset(n); };
    n.onkeydown = e => { if (e.key === 'Escape') { if (was != null && was !== get()) { write(was); touch(); } n.textContent = get(); n.blur(); } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); n.blur(); } };
  };
  const INTRO = ['h1', 'sub', 'end'];
  function decorate() {                                                                         // after every rebuild of the narration column
    if (!deck.editing) return; const x = t();
    deck.stepEls.forEach((a, k) => {
      const vi = deck.STEPS[k].scene, at = () => deck.STEPS[k];
      editable(a.querySelector('p'), () => deck.T(at().txt), s => setStep(k, s), true, s => stepSet(k, s));
      const h = a.querySelector('.chap');
      if (h) {
        editable(h.querySelector('h2'), () => deck.T(deck.VIEW[vi].title), s => setTitle(vi, s), true, s => titleSet(vi, s));
        h.after(el('div', {class: 'edtools'}, B('', '↑', () => movePage(vi, -1), {title: x.up}), B('', '↓', () => movePage(vi, 1), {title: x.down}), B('', x.addPage, () => addPage(deck.VIEW[vi].key)), B('', x.delPage, () => delPage(vi), {class: 'warn'})));
      }
      a.append(el('div', {class: 'edtools'}, B('', x.addStep, () => addStep(k)), B('', x.delStep, () => delStep(k), {class: 'warn'})));
    });
    INTRO.forEach(id => { const n = document.getElementById(id), get = () => { const v = doc.intro && doc.intro[id]; return v == null ? deck.T(deck.i18n[id]) || '' : deck.T(v); }; const write = s => { doc.intro = doc.intro || {}; doc.intro[id] = setL(deck.i18n[id], doc.intro[id], deck.lang, s); }; editable(n, get, s => { if (s !== get()) commit(() => write(s), {dom: false}); }, false, write); });
  }

  // ---------------------------------------------------------------- find and replace
  // Every text that can be searched is an item {id, where: 'narr' | 'stage', vi, k, tag, text, set(s)}: k = the step to show it at,
  // set() changes the document only (all replacements are one step for Undo). Stage texts of scenes.js are found by drawing each
  // page at some moments without showing it (deck.scan); a replacement becomes an edit of that text, as if it was typed on the stage.
  const fp = el('div', {class: 'edfind', hidden: true, role: 'dialog'}); body.append(fp);
  const F = {q: '', r: '', where: 'all', kase: false}, scans = new Map();
  const scanOf = vi => {                                                                        // per scene and language; texts whose numbers run with the animation are one item
    const v = deck.VIEW[vi], id = deck.lang + '\u0001' + deck.scenes.indexOf(v.sc); if (scans.has(id)) return scans.get(id);
    const L = deck.scan ? deck.scan(vi) : [], by = new Map(), out = [];
    for (const it of L) { const n = it.kind + '\u0001' + norm(it.src); by.has(n) ? by.get(n).push(it) : by.set(n, [it]); }
    for (const G of by.values()) if (G.length > 3) out.push({...G[0], dyn: true, ats: G.flatMap(q => q.ats).slice(0, 24), p: Math.min(...G.map(q => q.p))}); else out.push(...G);
    scans.set(id, out); return out;
  };
  const stepAt = (vi, p) => { const v = deck.VIEW[vi], j = Math.min(v.sc.steps.length - 1, Math.floor(p * v.sc.steps.length)), i = v.steps.findIndex(s => !s.add && s.j === j); return deck.firstOf[vi] + Math.max(0, i); };
  const txtOf = (t, lang) => t == null ? null : typeof t === 'object' ? t[lang] ?? null : t;
  function findItems() {
    const x = t(), lang = deck.lang, out = [], narr = F.where !== 'stage', onStage1 = F.where !== 'narr';
    if (narr) INTRO.forEach(id => { const o = doc.intro && doc.intro[id], text = o == null ? deck.T(deck.i18n[id]) || '' : deck.T(o); if (text) out.push({id: 'i' + id, where: 'narr', tag: x.fIntro, text, set: s => { doc.intro = doc.intro || {}; doc.intro[id] = setL(deck.i18n[id], doc.intro[id], lang, s); }}); });
    deck.VIEW.forEach((v, vi) => {
      if (narr) {
        out.push({id: 't' + v.key, where: 'narr', vi, k: deck.firstOf[vi], tag: x.fTitle, text: String(deck.T(v.title) ?? ''), set: s => titleSet(vi, s)});
        deck.STEPS.forEach((st, k) => { if (st.scene === vi) out.push({id: 's' + v.key + '\u0001' + st.uid, where: 'narr', vi, k, tag: x.stepN(st.i + 1), text: String(deck.T(st.txt) ?? ''), set: s => stepSet(k, s)}); });
      }
      if (!onStage1) return;
      const E = (doc.scenes[v.key] || {}).edits || [];
      if (!v.custom) for (const it of scanOf(vi)) {
        const groups = new Map(); for (const at of it.ats) { const e = findEdit(E, it.kind, it.raw, () => at); if (!groups.has(e)) groups.set(e, at); }      // equal texts that were changed one by one stay apart
        for (const e of groups.keys()) {
          if (e && e.hide) continue; const dyn = it.dyn || !!(e && e.dyn), base = dyn ? toDyn(it.src) : it.src, text = (e && txtOf(e.text, lang)) ?? base;
          out.push({id: 'e' + v.key + '\u0001' + it.kind + '\u0001' + it.src + '\u0001' + (e ? e.id : ''), where: 'stage', vi, k: stepAt(vi, it.p), tag: x[it.kind], text, kind: it.kind, raw: it.raw, src: it.src,
            set: s => { let r = e; if (!r) { r = {id: rid('e'), kind: it.kind, src: it.src}; if (dyn) r.dyn = true; list(v.key, 'edits').push(r); } if (s === base && typeof it.raw !== 'object') delete r.text; else r.text = setL(it.raw, r.text, lang, s); }});
        }
      }
      for (const b of (doc.scenes[v.key] || {}).blocks || []) if ((b.type === 'text' || b.type === 'math') && b.text != null)
        out.push({id: 'b' + b.id, where: 'stage', vi, k: deck.firstOf[vi] + blockRange(b, v.steps)[0], tag: x[b.type], text: String(deck.T(b.text) ?? ''), block: b.id, set: s => { b.text = setL(b.text, b.text, lang, s); }});
    });
    return out;
  }
  const findRx = () => F.q ? new RegExp(F.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), F.kase ? 'g' : 'gi') : null;
  const countIn = (s, rx) => rx ? (String(s).match(rx) || []).length : 0;
  function replaceIn(match) {                                                                   // match(item) = which items; returns how many places changed
    const rx = findRx(); if (!rx) return 0; let n = 0;
    const L = findItems().filter(it => match(it) && countIn(it.text, rx)); if (!L.length) return 0;
    commit(() => { for (const it of findItems()) if (match(it)) { const c = countIn(it.text, rx); if (c) { it.set(it.text.replace(rx, () => F.r)); n += c; } } });
    select(null); say(t().fDone(n), [[t().undo, () => { travel(undo, redo); runFind(); }]]); runFind(); return n;
  }
  function showItem(it) {
    if (it.k == null) { scrollTo({top: 0, behavior: 'smooth'}); return; }
    deck.jump(it.k + 1); if (it.where !== 'stage') return;
    let tries = 0; const look = () => {                                                         // select it once the page is on the stage
      const h = draw.hits && draw.hits.find(h => it.block ? h.block === it.block : !h.block && h.kind === it.kind && (h.raw === it.raw || h.src === it.src || (h.e && h.e.src === it.src)));
      if (h) { select(h); reveal(); } else if (++tries < 30) setTimeout(look, 100);
    };
    setTimeout(look, 150);
  }
  const mark1 = (s, rx) => {                                                                     // a piece of the text around the first match, the match marked
    const m = rx.exec(s); rx.lastIndex = 0; if (!m) return [s.slice(0, 80)];
    const a = Math.max(0, m.index - 28), b = Math.min(s.length, m.index + m[0].length + 40);
    return [(a ? '…' : '') + s.slice(a, m.index), el('mark', {}, m[0]), s.slice(m.index + m[0].length, b) + (b < s.length ? '…' : '')];
  };
  let findT = 0;
  function buildFind() {
    const x = t(); fp.textContent = '';
    const q = el('input', {type: 'text', value: F.q, placeholder: x.fFind, 'aria-label': x.fFind, spellcheck: 'false', oninput: () => { F.q = q.value; clearTimeout(findT); findT = setTimeout(runFind, 200); }});
    const r = el('input', {type: 'text', value: F.r, placeholder: x.fRep, 'aria-label': x.fRep, spellcheck: 'false', oninput: () => { F.r = r.value; }});
    const keys = e => { if (e.key === 'Escape') { e.preventDefault(); toggleFind(false); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (e.target === r) replaceIn(() => true); else runFind(); } };
    q.onkeydown = r.onkeydown = keys;
    const scope = el('div', {class: 'row'}, ...[['all', x.fAll], ['narr', x.fNarr], ['stage', x.fStage]].map(([w, l]) => B('', l, () => { F.where = w; buildFind(); runFind(); }, {class: F.where === w ? 'on' : ''})),
      el('label', {}, el('input', {type: 'checkbox', checked: F.kase, onchange: e => { F.kase = e.target.checked; runFind(); }}), ' ' + x.fCase));
    fp.append(el('div', {class: 'hd'}, el('b', {}, x.find), B('', '✕', () => toggleFind(false))), q, r, scope,
      el('div', {class: 'row'}, el('span', {class: 'cnt'}), el('span', {style: 'flex:1'}), B('all', x.fRepAll, () => replaceIn(() => true), {class: 'pri'})), el('div', {class: 'res'}));
  }
  function runFind() {
    if (fp.hidden) return; const x = t(), cnt = fp.querySelector('.cnt'), res = fp.querySelector('.res'), all = fp.querySelector('[data-b=all]'), rx = findRx();
    res.textContent = ''; all.disabled = true; if (!rx) { cnt.textContent = ''; return; }
    cnt.textContent = x.fBusy;
    setTimeout(() => {                                                                           // the first search of the stage draws every page once
      if (fp.hidden || findRx() + '' !== rx + '') return;
      const L = findItems().map(it => [it, countIn(it.text, rx)]).filter(q => q[1]), n = L.reduce((a, q) => a + q[1], 0), MAX = 300;
      cnt.textContent = n ? x.fN(n, L.length) + (L.length > MAX ? ' · ' + x.fMore(MAX) : '') : x.fNone; all.disabled = !n;
      for (const [it] of L.slice(0, MAX)) res.append(el('div', {class: 'it', onclick: e => { if (!e.target.closest('button')) showItem(it); }},
        el('div', {}, el('div', {class: 'note'}, (it.vi != null ? x.fPage(it.vi + 1) + ' · ' : '') + (it.where === 'stage' ? x.fStage : x.fNarr) + ' · ' + it.tag), el('div', {class: 's'}, ...mark1(it.text, rx))),
        B('', x.fRepOne, () => replaceIn(q => q.id === it.id))));
    }, 30);
  }
  function toggleFind(on = fp.hidden) {
    fp.hidden = !on; if (on) log.hidden = true; paintTools(); if (!on) return;
    buildFind(); const q = fp.querySelector('input'); const s = String(getSelection()).trim(); if (s && s.length < 80 && !s.includes('\n')) { F.q = q.value = s; }
    q.focus(); q.select(); runFind();
  }

  // ---------------------------------------------------------------- list of changes, versions, save
  function changes() {
    const nameOf = p => deck.T(p.of == null ? p.title : (deck.scenes[sceneKeys(deck.scenes).indexOf(p.of)] || {title: p.of}).title);
    const x = t(), out = [], title = k => { if (k === '*') return x.all; const v = deck.VIEW.find(v => v.key === k); return v ? deck.T(v.title) : doc.pages && doc.pages[k] ? nameOf(doc.pages[k]) : k; }, cut = s => { s = String(deck.T(s) ?? '').replace(/\s+/g, ' '); return s.length > 46 ? s.slice(0, 45) + '…' : s; };
    const drop = (L, i) => () => commit(() => L.splice(L.indexOf(i), 1));
    Object.keys(doc.intro || {}).forEach(k => out.push({ids: [idOf('i', '', k)], k: x.k.intro, s: cut(doc.intro[k]), undo: () => commit(() => delete doc.intro[k])}));
    if (doc.order) out.push({ids: [idOf('o', '')], k: x.k.order, s: '', undo: () => commit(() => delete doc.order)});
    Object.entries(doc.pages || {}).forEach(([k, p]) => { if (!(doc.scenes[k] || {}).hide) out.push({ids: [idOf('p', k), ...(p.of == null ? [idOf('n', k), ...(p.steps || []).map(s => idOf('s', k, s.id)), ...((doc.scenes[k] || {}).blocks || []).filter(b => b.own).map(b => idOf('b', k, b.id))] : [])], key: k, k: p.of == null ? x.k.page : x.k.copy, s: cut(nameOf(p)), gone: p.of != null && !sceneKeys(deck.scenes).includes(p.of), del: true, undo: () => commit(() => { delete doc.pages[k]; delete doc.scenes[k]; if (doc.order) doc.order = doc.order.filter(q => q !== k); })}); });
    for (const [key, e] of Object.entries(doc.scenes)) {
      const at = title(key), vi = deck.VIEW.findIndex(v => v.key === key), v = deck.VIEW[vi], seen = new Set();
      if (e.hide) { out.push({ids: [idOf('h', key)], k: x.k.pageHide, at, s: '', undo: () => commit(() => delete e.hide)}); continue; }
      if (e.title != null) out.push({ids: [idOf('n', key)], key, at, k: x.k.title, s: cut(e.title), undo: () => commit(() => delete e.title)});
      (e.steps || []).forEach(s => out.push({ids: [idOf('s', key, JSON.stringify(s.src))], key, at, k: s.hide ? x.k.stepHide : x.k.steps, s: cut(s.hide ? s.src : s.text), gone: v && !v.custom && !v.sc.steps.some(q => sameSrc(q, s.src)), undo: drop(e.steps, s)}));
      (e.add || []).forEach(s => out.push({ids: [idOf('s', key, s.id)], key, at, k: x.k.add, s: cut(s.text), del: true, undo: drop(e.add, s)}));
      const E = e.edits || [], looks = [], batch = new Map();
      if (E.length && v && !v.custom) for (const f of sweepOf(key).sweep) for (const q of f.H) if (q.kind === 'shape') looks.push([q.look, f.p]); else { seen.add(q.kind + q.src); seen.add(q.kind + norm(q.src)); }
      const gone = s => key !== '*' && !!v && (s.kind === 'gl' ? !v.sc.group : s.kind === 'shape' ? !looks.some(([f, p]) => matches(s.s, f, p)) : !seen.has(s.kind + (s.dyn ? norm(s.src) : s.src)));
      E.forEach(s => { const id = (s.n || s.id) + !!s.hide; batch.has(id) ? batch.get(id).push(s) : batch.set(id, [s]); });
      for (const L of batch.values()) {
        const s = L[0], words = L.filter(q => !solid(q)).map(q => deck.T(q.hide || q.text == null ? q.src : q.text)).join(' · ');
        if (L.length > 1) out.push({ids: L.map(q => idOf('e', key, q.id)), key, at, k: s.hide ? x.k.batchDel : x.k.batch, s: cut(x.items(L.length) + (words ? ' · ' + words : '')), gone: L.every(gone), undo: () => commit(() => { e.edits = e.edits.filter(q => !L.includes(q)); })});
        else out.push({ids: [idOf('e', key, s.id)], key, at, k: s.hide ? x.k.hide : solid(s) ? s.sx || s.sy || s.ln || s.lw ? x.k.form : x.k.move : x.k[s.kind], s: solid(s) ? x[s.kind].split(/[：:]/)[0] : cut(s.hide || s.text == null ? s.src : s.text), gone: gone(s), undo: drop(e.edits, s)});
      }
      (e.blocks || []).filter(s => !s.own || !(doc.pages || {})[key]).forEach(s => out.push({ids: [idOf('b', key, s.id)], key, at, k: x.k.block + ' · ' + x[s.type], s: cut(s.text || ''), del: true, undo: drop(e.blocks, s)}));
    }
    const T = doc.trail || {}, R = recsOf(doc);
    for (const [id, r] of theirs) if (r.t === 'b' && T[id] && !R.has(id)) { const b = JSON.parse(r.j); R.set(id, r); out.push({ids: [id], key: r.key, at: title(r.key), k: x.k.hide, s: cut(b.text || x[b.type]), undo: () => commit(() => list(r.key, 'blocks').push(b))}); }
    for (const c of out) { c.t = Math.max(0, ...c.ids.map(i => T[i] ? T[i][0] : 0)); c.recs = c.ids.filter(i => R.has(i)).map(i => R.get(i)); const i = c.ids.find(i => T[i] && T[i][0] === c.t) || c.ids[0]; c.n = R.has(i) ? stepOfRec(i, R.get(i)) : null; }      // when, and on which step
    return out.filter(c => c.ids.some(i => R.has(i) && mine(i, R.get(i)))).sort((a, b) => b.t - a.t);      // the latest first
  }
  // ---------------------------------------------------------------- preview: another state on the stage, nothing is changed
  // views: [{label, doc}] (an edit document; doc null = the one being edited) or [{label, pic: true}] (the pictures kept with a spot);
  // spots: [{key, title, at: [step number per view], pics: [picture per view]}] = the steps (讲解页, numbered as on the counter at the
  // bottom right) where the views differ. While a preview is on, the stage, the narration and the toolbar cannot be used.
  const shade = el('img', {class: 'edshade', hidden: true, alt: ''}); stage.append(shade);
  let P = null;
  const later = () => new Promise(r => setTimeout(r, 30));
  const px = c => c ? c.getContext('2d').getImageData(0, 0, c.width, c.height).data : null;
  const share = (a, b) => { if (!a || !b || a.length !== b.length) return a === b ? 0 : 1; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n / (a.length / 4); };       // pixels that changed clearly
  const stepNo = (key, uid, i) => { const vi = deck.VIEW.findIndex(v => v.key === key); if (vi < 0) return null; const L = deck.VIEW[vi].steps; let j = uid ? L.findIndex(s => s.uid === uid) : -1; if (j < 0) j = i == null ? L.length - 1 : Math.min(i, L.length - 1); return deck.firstOf[vi] + j + 1; };
  const keysOf = (a, b) => { const A = a.scenes || {}, Bs = b.scenes || {}, PA = a.pages || {}, PB = b.pages || {}, J = JSON.stringify; return [...new Set([...Object.keys(A), ...Object.keys(Bs), ...Object.keys(PA), ...Object.keys(PB)])].filter(k => J(A[k]) !== J(Bs[k]) || J(PA[k]) !== J(PB[k])); };
  // the steps that look different (stage or narration) between documents A and B, on the pages `keys` (null: all)
  function spotsOf(A, B, keys, w = 240) {
    if (keys && !keys.length) return [];
    // the clock stands still in these pictures; a page that draws something random each time is painted twice, and only a change well above its own noise counts
    const sa = deck.shots(A, keys, w), sb = deck.shots(B, keys, w), sb2 = deck.shots(B, keys, w), out = [], near = (G, i) => G.length ? G[Math.min(i, G.length - 1)] : null;
    const same = (q, s, k) => { if (q.t !== s.t) return false; const d = share(px(q.c), px(s.c)); if (d <= .0002) return true; const s2 = sb2[k] && sb2[k].steps[s.i], noise = s2 ? share(px(s.c), px(s2.c)) : 0; return noise > 0 && d <= noise * 2 + .003; };
    for (const k of new Set([...Object.keys(sb), ...Object.keys(sa)])) {
      const ga = sa[k] ? sa[k].steps : [], gb = sb[k] ? sb[k].steps : [], title = (sb[k] || sa[k]).title, ua = new Map(ga.map(s => [s.uid, s])), ub = new Set(gb.map(s => s.uid)), seen = new Set();
      for (const s of gb) { const q = ua.get(s.uid); if (q && same(q, s, k)) continue; const a = q || near(ga, s.i); out.push({key: k, title, uid: s.uid, i: s.i, at: [a ? a.n : null, s.n]}); seen.add(s.n); }
      for (const q of ga) if (!ub.has(q.uid)) { const b = near(gb, q.i); if (!b || !seen.has(b.n)) { out.push({key: k, title, uid: q.uid, i: q.i, at: [q.n, b ? b.n : null]}); if (b) seen.add(b.n); } }
    }
    return out.sort((p, q) => (p.at[1] ?? p.at[0]) - (q.at[1] ?? q.at[0]));
  }
  function peek(o) {
    if (document.activeElement && document.activeElement !== body) document.activeElement.blur();
    select(null); tool = null; layer.classList.remove('cross'); story.hidden = true; setView(1);
    P = {v: o.views.length - 1, s: 0, ...o}; body.classList.add('peeking'); showPeek();
  }
  function showPeek() {
    const V = P.views[P.v], sp = P.spots[P.s]; deck.setDoc(V.doc || doc);
    P.n = sp ? sp.at[P.v] : null; P.img = V.pic && sp ? sp.pics[P.v] || null : null;
    if (P.img) shade.src = P.img; else shade.removeAttribute('src');
    if (P.n) deck.jump(P.n, .9); status();
  }
  function unpeek() { if (!P) return; P = null; places = null; body.classList.remove('peeking'); shade.hidden = true; shade.removeAttribute('src'); deck.setDoc(doc); status(); }
  function peekMsg() {
    const x = t(), sp = P.spots[P.s], V = P.views[P.v]; msg.textContent = '';
    msg.append(el('b', {}, x.pvOf(P.title)), el('span', {}, sp ? ` · ${sp.title || sp.key} · ${P.n ? x.pvStep(P.n) : x.pvNone}` + (P.spots.length > 1 ? ` · ${x.pvSpot(P.s + 1, P.spots.length)}` : '') : ' · ' + x.pvSame));
    if (V.pic && sp && !P.img) msg.append(el('span', {class: 'note'}, ' · ' + x.none));
    msg.append(...P.views.map((V, i) => B('', V.label, () => { P.v = i; showPeek(); }, {class: i === P.v ? 'on' : ''})));
    if (P.spots.length > 1) msg.append(B('', '‹', () => { P.s = (P.s + P.spots.length - 1) % P.spots.length; showPeek(); }), B('', '›', () => { P.s = (P.s + 1) % P.spots.length; showPeek(); }));
    if (P.act) msg.append(B('', P.act[0], () => { const f = P.act[1]; unpeek(); f(); }, {class: 'pri'}));
    msg.append(B('', x.pvExit, unpeek));
  }
  async function peekDocs(title, A, Bv, o = {}) {           // two edit documents: compared step by step first
    unpeek(); say(t().pvBusy, [], true); await later();
    const a = A.doc || doc, b = Bv.doc || doc, K = keysOf(a, b), spots = spotsOf(a, b, K.includes('*') ? null : K); status();
    peek({title, views: [A, Bv], spots, ...o});
  }
  const minus = fn => {                                      // the document as it would be after fn (a "restore"), without keeping it
    trace(); const keep = JSON.stringify(doc), u = undo.slice(), r = redo.slice(), was = dirty, n = seq; fn(); const out = doc;
    doc = JSON.parse(keep); undo = u; redo = r; dirty = was; seq = n; deck.setDoc(doc); retrace(); status(); return out;
  };
  const peekChange = c => { const x = t(); unpeek(); const before = minus(c.undo); peekDocs(c.k + (c.s ? ' · ' + c.s : ''), {label: x.pvBefore, doc: before}, {label: x.pvAfter, doc: null}, {v: 0, act: [c.del ? x.del : x.restore, () => { select(null); c.undo(); fillLog(); }]}); };
  // a recorded change: its pictures, step by step (older entries: one picture per page, at its last step)
  const logSpots = g => (g.pages || []).flatMap(p => (p.steps && p.steps.length ? p.steps : [{before: p.before, after: p.after}]).map(s => { const n = stepNo(p.key, s.uid, s.i); return {key: p.key, title: p.title, at: [n, n, n], pics: [s.before, s.after, null]}; }));
  const logTitle = g => (g.by === 'note' ? t().byNote : t().byEdit) + ' · ' + new Date(g.at).toLocaleString();
  const peekLog = (g, s = 0) => { const x = t(); unpeek(); peek({title: logTitle(g), views: [{label: x.pvBefore, pic: true}, {label: x.pvAfter, pic: true}, {label: x.pvNow, doc: null}], spots: logSpots(g), v: 0, s}); };
  const mainStore = () => NOTE ? opts.log : api.local ? null : api, noteStore = () => NOTE ? api : opts.notes;
  async function peekNotes(nd, title) {                     // annotations: next to the version they were made on
    const x = t(), M = mainStore(), plain = nd.of && M ? await M.load(nd.of).catch(() => null) : null;
    await peekDocs(title, {label: x.pvPlain, doc: {scenes: {}, ...(plain || pub || {})}}, {label: x.pvNote, doc: {scenes: {}, ...nd}});
  }
  async function peekRound(g, D) {                          // a round of annotations that the AI assistant has handled
    const N = noteStore(), rev = g.noteRev || Math.max(0, ...(D.NH || []).filter(h => h.at <= g.at).map(h => h.rev)), nd = rev && N ? await N.load(rev).catch(() => null) : null;
    if (!nd || nd.of == null || !Object.keys(nd.scenes || {}).length) { say(t().noteGone); return; }
    peekNotes(nd, t().noteRound + ' · ' + new Date(g.at).toLocaleString());
  }

  // ---------------------------------------------------------------- the change log: current changes, annotations, edits, versions
  let tab = null, logData = null, fills = 0;
  async function toggleLog() { log.hidden = !log.hidden; if (log.hidden) { paintTools(); return; } if (!fp.hidden) toggleFind(false); paintTools(); logData = null; await fillLog(); }
  async function loadLog() {
    const N = noteStore();
    const [G, H, NH, ND] = await Promise.all([api.log().catch(() => []), api.history().catch(() => []), N ? N.history().catch(() => []) : [], !NOTE && N ? N.load().catch(() => null) : null]);
    return {G: G.slice().sort((a, b) => b.at - a.at), H: H.slice().sort((a, b) => b.rev - a.rev), NH, ND};
  }
  async function fillLog() {
    const x = t(), L = changes(), me = ++fills; log.textContent = '';
    if (!tab) tab = L.length ? 'now' : NOTE ? 'note' : 'edit';
    log.append(el('div', {class: 'hd'}, el('b', {}, x.log), B('', '✕', () => { log.hidden = true; paintTools(); })),
      el('div', {class: 'tabs'}, ...[['now', x.tNow(L.length)], ['note', x.tNote], ['edit', x.tEdit], ['ver', x.hist]].map(([k, l]) => B('', l, () => { tab = k; fillLog(); }, {class: tab === k ? 'on' : ''}))));
    const add = (...n) => log.append(...n), row = (main, ...btns) => el('div', {class: 'it'}, el('div', {}, ...main), ...btns.filter(Boolean)), when = at => new Date(at).toLocaleString();
    if (tab === 'now') {
      if (!L.length) add(el('p', {class: 'note'}, x.noChange));
      L.forEach(c => add(row([el('b', {}, c.k), c.n != null || c.t ? el('span', {class: 'note'}, (c.n != null ? ' · ' + placeName(c.n) : '') + (c.t ? ' · ' + whenOf(c.t) : '')) : null, c.at ? el('span', {class: 'note'}, ' · ' + c.at) : null, c.s ? el('div', {class: 's'}, c.s) : null, c.gone ? el('div', {class: 'gone'}, x.gone) : null],
        c.n != null ? B('', x.go, () => { unpeek(); goPlace({k: c.n, at: c.t, recs: c.recs}); }) : null, B('', x.pv, () => peekChange(c)), B('', c.del ? x.del : x.restore, () => { unpeek(); select(null); c.undo(); fillLog(); }))));
      return;
    }
    const D = logData = logData || await loadLog(); if (me !== fills || log.hidden) return;
    const items = L2 => { const ul = el('ul', {class: 'nl'}, ...L2.slice(0, 3).map(s => el('li', {}, s))); if (L2.length <= 3) return ul; return el('div', {}, ul, el('details', {}, el('summary', {}, x.moreN(L2.length - 3)), el('ul', {class: 'nl'}, ...L2.slice(3).map(s => el('li', {}, s))))); };
    if (tab === 'note') {
      const R = D.G.filter(g => g.notes && g.notes.length), pend = D.ND && D.ND.of != null && Object.keys(D.ND.scenes || {}).length ? D.ND : null;
      if (pend) add(row([el('b', {}, x.notePending), pend.at ? el('span', {class: 'note'}, ' · ' + when(pend.at)) : null], B('', x.pv, () => peekNotes(pend, x.notePending))));
      if (!R.length && !pend) add(el('p', {class: 'note'}, x.noNotes));
      R.forEach(g => add(row([el('b', {}, x.noteRound), el('span', {class: 'note'}, ' · ' + when(g.at) + ' · ' + x.itemsN(g.notes.length)), items(g.notes)], B('', x.pv, () => peekRound(g, D)), B('', x.detail, () => showStory(g)))));
    } else if (tab === 'edit') {
      if (!D.G.length) add(el('p', {class: 'note'}, x.noEdits));
      D.G.forEach(g => { const n = logSpots(g).length, steps = g.pages.some(p => p.steps && p.steps.length);
        add(row([el('b', {}, g.by === 'note' ? x.byNote : x.byEdit), el('span', {class: 'note'}, ' · ' + when(g.at) + ' · ' + (steps ? x.stepsN(n) : x.pagesN(g.pages.length))), g.title ? el('div', {class: 's'}, g.title) : null],
          n ? B('', x.pv, () => peekLog(g)) : null, B('', x.detail, () => showStory(g)))); });
    } else {
      if (!D.H.length) add(el('p', {class: 'note'}, x.noChange));
      D.H.forEach(h => add(row([`#${h.rev} · ${when(h.at)}`, h.rev === base ? el('span', {class: 'note'}, ' · ' + x.cur) : null],
        B('', x.pv, async () => { const d = await api.load(h.rev).catch(() => null); if (d) peekDocs(x.pvVer(h.rev), {label: x.pvVer(h.rev), doc: {scenes: {}, ...d}}, {label: x.pvNow, doc: null}, {v: 0, act: h.rev === base ? null : [x.load, () => loadRev(h.rev, d)]}); }),
        h.rev === base ? null : B('', x.load, async () => { const d = await api.load(h.rev).catch(() => null); if (d) loadRev(h.rev, d); }))));
    }
  }
  const loadRev = (rev, d) => { unpeek(); commit(() => { doc = {scenes: {}, ...clone(d), rev: base}; }, {track: false}); fillLog(); say(t().loaded(rev)); };
  // the change history: one entry per time of editing (made here, see checkpoint) or per round of annotations (tools/history.mjs);
  // pictures of each step (讲解页) that looks different, before and after
  async function remember(a, b) {
    const J = JSON.stringify, order = pageOrder(deck.scenes, b), keys = keysOf(a, b);
    if (keys.includes('*')) keys.splice(keys.indexOf('*'), 1, ...(keys.includes(cur().v.key) ? [] : [cur().v.key]));       // on every page: the one on the stage stands for all
    if (!keys.length && J(a.order) === J(b.order) && J(a.intro) === J(b.intro)) return;
    keys.sort((x, y) => order.indexOf(x) - order.indexOf(y)); keys.splice(24);
    const spots = spotsOf(a, b, keys).slice(0, 30), texts = d => { const o = deck.shots(d, keys, 8), r = {}; for (const k in o) r[k] = o[k].text; return r; }, ta = texts(a), tb = texts(b);
    const big = (d, side) => { deck.setDoc(d, {dom: false}); return spots.map(s => { const st = s.at[side] && deck.STEPS[s.at[side] - 1]; return st ? deck.picture(deck.VIEW[st.scene].key, 960, st.i) : null; }); };
    const A = big(a, 0), Bp = big(b, 1); deck.setDoc(P && P.views[P.v].doc || doc, {dom: false});      // back to what is on the stage
    const ra = recsOf(a), rb = recsOf(b), title = changes().filter(c => c.ids.some(i => (ra.get(i) || {}).j !== (rb.get(i) || {}).j)).slice(0, 6).map(c => c.k + (c.s ? ' · ' + c.s : '')).join('；');
    const up = async c => c ? api.upload(await new Promise(r => c.toBlob(r, 'image/webp', .85))) : null, pages = [];
    for (const k of keys) {
      const S2 = []; for (let j = 0; j < spots.length; j++) if (spots[j].key === k) S2.push({n: spots[j].at[1] ?? spots[j].at[0], i: spots[j].i, uid: spots[j].uid, before: await up(A[j]), after: await up(Bp[j])});
      const x = ta[k], y = tb[k]; if (!S2.length && x === y) continue;
      pages.push({key: k, title: (spots.find(s => s.key === k) || {}).title || k, before: S2[0] ? S2[0].before : null, after: S2[0] ? S2[0].after : null, steps: S2, ...(x === y ? {} : {beforeText: x || '', afterText: y || ''})});
    }
    await api.addLog({by: 'edit', rev: b.rev, title, pages});
    logData = null; if (!closed && !log.hidden) fillLog();
  }
  const story = el('div', {class: 'edstory', hidden: true, role: 'dialog'}); body.append(story);
  function showStory(g) {
    const x = t(); story.textContent = ''; story.hidden = false; let j = 0;
    story.append(el('div', {class: 'hd'}, el('b', {}, logTitle(g)), B('', '✕', () => story.hidden = true))); if (g.title) story.append(el('p', {}, g.title));
    if (g.notes && g.notes.length) story.append(el('div', {class: 'asked'}, el('b', {}, x.asked), el('ul', {}, ...g.notes.map(s => el('li', {}, s)))));
    const lines = (s, other, cls) => { const O = new Set(String(other ?? '').split('\n')); return el('div', {class: 'txt'}, ...String(s ?? '').split('\n').filter(Boolean).map(l => el('p', {class: O.has(l) ? '' : cls}, l))); };      // title and narration: red = gone, green = new
    const two = (a, b) => el('div', {class: 'two'}, ...[[x.before, a], [x.after, b]].map(([l, src]) => el('figure', {}, el('figcaption', {}, l), src ? el('img', {src, loading: 'lazy', alt: l}) : el('div', {class: 'none'}, x.none))));
    for (const p of g.pages) {
      const S2 = p.steps && p.steps.length ? p.steps : [{before: p.before, after: p.after}], box = el('div', {class: 'pg'}, el('b', {}, p.title || p.key));
      for (const s of S2) { const at = j++, n = stepNo(p.key, s.uid, s.i); box.append(el('div', {class: 'sp'}, el('span', {class: 'note'}, n ? x.pvStep(n) : ''), B('', x.pv, () => peekLog(g, at))), two(s.before, s.after)); }
      if (p.beforeText != null || p.afterText != null) box.append(el('div', {class: 'two'}, lines(p.beforeText, p.afterText, 'del'), lines(p.afterText, p.beforeText, 'ins')));
      story.append(box);
    }
  }
  function exportDoc() { prune(); const a = el('a', {href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], {type: 'application/json'})), download: 'doc.json'}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }

  // ---------------------------------------------------------------- saving
  // Changes save themselves shortly after the last one, never in the middle of a drag, and at once when the page is hidden.
  // All saves with the same sid are one of the "Earlier versions" (the Worker replaces the one before); a new sid starts every
  // ten minutes and after "Save". The change history gets one entry for everything since the last one, on "Save" and on leaving;
  // if the page is closed before that, LOGK still knows where the entry has to start, and the next openEditor makes it (catchUp).
  const LOGK = 'sr-log-from', logs = !NOTE && !!api.addLog, missing = logs ? api.ls.get(LOGK) : null;
  let busy = null, autoT = 0, since = 0, fails = 0, sid = rid('v'), sidAt = Date.now(), logged = clone(doc), last = null;      // logged = the document at the last entry; last = as saved after that, not in the history yet
  function schedule(ms = 1200) { if (closed) return; clearTimeout(autoT); since = since || Date.now(); autoT = setTimeout(auto, Math.min(ms, Math.max(since + 8000 - Date.now(), 300))); }
  function auto() { if (closed || !dirty || (trouble && trouble.stop)) return; if (drag) { autoT = setTimeout(auto, 400); return; } save({auto: true}); }
  const plain = d => { const {rev, at, v, ...o} = d || {}; return JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])); };      // without what the server adds
  async function save({force = null, auto = false, bye = false} = {}) {                           // → true: saved
    if (!auto && document.activeElement && document.activeElement !== body) document.activeElement.blur();      // takes over the text being typed
    while (busy) await busy;
    if (!dirty && force == null) { if (!auto) checkpoint(); return true; }
    const from = logs ? api.ls.get(LOGK) : null; let done, ok = false; busy = new Promise(r => done = r); clearTimeout(autoT); since = 0;
    try {
      prune(); paintSave(); if (Date.now() - sidAt > 6e5) { sid = rid('v'); sidAt = Date.now(); }
      if (logs) api.ls.set(LOGK, JSON.stringify({doc: logged, rev: (force ?? base) + 1}));      // before the answer: the page may be closing
      const n = seq, sent = clone(doc); let r = await api.save(sent, force ?? base, {sid, bye});
      if (r.conflict) {
        const newer = await api.load();
        if (plain(newer) === plain(sent)) r = {rev: newer.rev};                                // it was this very save, only its answer got lost
        else {
          const take = () => { trouble = null; trace(); undo.push(JSON.stringify(doc)); doc = {scenes: {}, ...newer}; base = doc.rev || 0; logged = clone(doc); last = null; select(null); deck.setDoc(doc); retrace(); dirty = false; api.ls.set(DRAFT, null); status(); };
          trouble = [t().conflict, [[t().theirs, take], [t().mine, () => { trouble = null; save({force: newer.rev || 0}); }]]]; trouble.stop = true; return false;
        }
      }
      base = doc.rev = sent.rev = r.rev; dirty = seq !== n; fails = 0; trouble = null; last = sent; ok = true;
      if (dirty) schedule(); else { clearTimeout(draftT); api.ls.set(DRAFT, null); }
      if (logs) api.ls.set(LOGK, JSON.stringify({doc: logged, rev: base}));
      if (!closed && !P) deck.setDoc(doc, {dom: false});
    } catch (e) {
      const ms = Math.min(6e4, 4000 * 2 ** fails++); trouble = [t().fail(e.message || e), [[t().retry, () => { trouble = null; save({auto: true}); }]]]; schedule(ms); since = 0; return false;
    } finally { busy = null; done(); if (logs && !ok) api.ls.set(LOGK, from); if (!closed) { if (ok) paintSave(); else status(); } }
    if (auto) return true;
    if (dirty) return save();
    checkpoint(); if (!closed) { say(t().saved); if (!log.hidden) fillLog(); } return true;
  }
  function checkpoint() {                                                                       // everything saved since the last entry becomes one entry of the change history
    sid = rid('v'); sidAt = Date.now(); if (!last) return; const a = logged, b = last; logged = b; last = null; if (!logs) return;
    remember(a, b).then(() => { if (!last && logged === b) api.ls.set(LOGK, null); }).catch(e => { if (!closed) say(t().histFail(e.message || e), [], true); });
  }
  async function catchUp() {                                                                    // the page was closed while editing: make the entry that is still missing
    let q = null; try { q = JSON.parse(missing); } catch (e) {} if (!q || !q.doc || closed) return; const own = logged;
    const b = q.rev === own.rev ? own : await api.load(q.rev).catch(() => null); if (!b || closed) return;
    await remember({scenes: {}, ...q.doc}, {scenes: {}, ...b}); if (api.ls.get(LOGK) === missing) api.ls.set(LOGK, null);
  }
  const onHide = () => { if (document.visibilityState === 'hidden' && dirty && !busy && !drag && !(trouble && trouble.stop)) save({auto: true, bye: true}); };
  document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', onHide);

  // ---------------------------------------------------------------- keys, paste, leaving
  const typing = e => e.target.closest && e.target.closest('input,textarea,select,[contenteditable]');
  const onKey = e => {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (P) { if (e.key === 'Escape') { stop(); unpeek(); } else if (mod && 'szyfhacxvd'.includes(k)) stop(); return; }     // a preview: only looking
    if (mod && k === 's') { stop(); save(); return; }
    if (mod && (k === 'f' || k === 'h') && !e.shiftKey) { stop(); toggleFind(true); return; }
    if (typing(e)) { if (pop.contains(e.target) && !e.isComposing && (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'TEXTAREA'))) { stop(); e.target.blur(); } return; }
    if (mod && k === 'z') { stop(); e.shiftKey ? travel(redo, undo) : travel(undo, redo); return; }
    if (mod && k === 'y') { stop(); travel(redo, undo); return; }
    if (!mod && !e.altKey && (k === '[' || k === ']')) { stop(); step(k === '[' ? -1 : 1); return; }
    if (mod && k === 'a' && !e.shiftKey) { stop(); select(draw.hits.filter(h => shown(h) && h.scope !== '*')); return; }
    if (e.key === 'Escape' && !story.hidden) { stop(); story.hidden = true; return; }
    if (layer.matches(':hover')) {                                                              // the mouse is on the stage
      if (mod && ['=', '+', '-', '_', '0'].includes(e.key)) { stop(); e.key === '0' ? setView(1) : zoomStep(e.key === '=' || e.key === '+' ? 1 : -1); return; }
      if (e.key === ' ' && Z.k > 1) { stop(); setSpace(true); return; }                         // space + drag moves the view
    }
    if (e.key === 'Escape' && (tool || S.length)) { stop(); select(null); setTool(null); return; }
    if (e.key === 'Escape' && Z.k > 1) { stop(); setView(1); return; }
    if (!S.length) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { stop(); remove(); return; }
    if (mod && k === 'd' && !e.shiftKey) { stop(); const c = copyItems(); if (c) pasteItems(c); return; }
    const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (d && !e.target.closest('.bar')) { stop(); if (!e.repeat) snap(); const q = e.shiftKey ? 20 : Z.k > 1 ? 1 : 2; shift(grip(), d[0] * q, d[1] * q); }
  };
  const onKeyUp = e => { if (space && (e.type === 'blur' || e.key === ' ')) setSpace(false); };
  const onPaste = e => {
    if (typing(e) || P) return; const D = e.clipboardData, ov = deck.overview, q = ov && !ov.clip.busy && D ? carry.read(D.getData('text/html')) : null;
    if (q) { e.preventDefault(); deck.pageTools.arrive(q); return; } if (ov && ov.has(e.target) && ov.clip.list.length) { e.preventDefault(); ov.paste(); return; }
    const f = [...(D && D.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); addImage(f); return; }
    const s = D ? D.getData('text/plain') : ''; if (clip && (!s || s.startsWith(MARK))) { e.preventDefault(); pasteItems(); return; }
    if (s && s.trim() && !s.startsWith(MARK)) { e.preventDefault(); addBlock({type: 'text', text: s.trim().slice(0, 4000), w: 0, ...styleOf('text')}); }       // text from elsewhere: a new text
  };
  const onCopy = e => { if (typing(e) || !S.length || String(getSelection()).trim()) return; if (e.type === 'cut') cut(e); else if (copy(e)) say(t().copied(clip.count)); };
  addEventListener('keydown', onKey, true); addEventListener('keyup', onKeyUp, true); addEventListener('blur', onKeyUp); addEventListener('paste', onPaste); addEventListener('copy', onCopy); addEventListener('cut', onCopy);
  deck.onLang(() => { if (deck.editing && close === leave) { buildToolbar(); select(null); if (!log.hidden) fillLog(); if (!fp.hidden) { buildFind(); runFind(); } } });
  deck.onBuild = decorate;

  function leave(force) {
    unpeek();
    if (document.activeElement && document.activeElement !== body) document.activeElement.blur();
    if ((dirty || busy) && force !== true) {                                                      // the last change is still on its way
      save().then(ok => {
        if (closed) return; if (ok) { leave(true); return; } if (trouble && trouble.stop) return;
        say(t().leave, [[t().saveExit, () => leave()], [t().drop, async () => { clearTimeout(draftT); clearTimeout(autoT); api.ls.set(DRAFT, null); doc = await api.load().catch(() => null) || {v: 1, scenes: {}}; dirty = false; leave(true); }]], true);
      });
      return;
    }
    checkpoint(); closed = true; for (const i of [draftT, autoT, traceT, msgT]) clearTimeout(i); document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', onHide);
    shade.remove();
    deck.editing = false; deck.pageTools = null; close = null; body.classList.remove('editing', 'noting'); story.remove(); draw.hits = null; deck.onBuild = null; deck.onFrames.splice(deck.onFrames.indexOf(onFrame), 1);
    removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKeyUp, true); removeEventListener('blur', onKeyUp); removeEventListener('paste', onPaste); removeEventListener('copy', onCopy); removeEventListener('cut', onCopy); [bar, msg, layer, pop, log, fp].forEach(n => n.remove());
    for (const k of ['width', 'left', 'top']) stage.style[k] = ''; deck.zoom = 1; view.replaceWith(stage); deck.resize();
    fitObs.disconnect(); removeEventListener('resize', refit); body.style.removeProperty('--edtop'); body.style.removeProperty('--edh');
    INTRO.forEach(id => { const n = document.getElementById(id); n.removeAttribute('contenteditable'); n.onfocus = n.onblur = n.onkeydown = n.oninput = n.oncompositionend = null; });
    deck.setDoc(NOTE ? pub : doc); onToggle && onToggle();
  }
  close = leave;

  let restored = false;
  try { const d = JSON.parse(api.ls.get(DRAFT) || 'null'); if (d && d.doc) { if (plain(d.doc) === plain(doc)) api.ls.set(DRAFT, null); else { doc = d.doc; base = d.base || 0; doc.scenes = doc.scenes || {}; dirty = restored = true; } } } catch (e) {}
  buildToolbar(); deck.setDoc(doc); retrace(); if (restored) schedule();
  const L0 = placesOf(), p0 = L0.length && L0[L0.length - 1].at ? L0[L0.length - 1] : null, old = NOTE && doc.of != null && doc.of !== (pub && pub.rev || 0) && L0.length;      // p0 = where the work stopped last time
  if (restored || old || p0) say([restored ? t().draft : old ? t().noteOld : '', p0 ? t().lastAt(placeName(p0.k), whenOf(p0.at), NOTE) : ''].filter(Boolean).join(' · '), p0 ? [[t().goThere, () => goPlace(p0)]] : [], true);
  if (missing) setTimeout(() => catchUp().catch(() => {}), 1500);
}
