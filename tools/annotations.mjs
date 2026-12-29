// Annotations in words: what differs between the document viewers see and the annotation document (edit.js "Annotate").
// describeNotes(base, note, titleOf) → [{key, title, items: [sentence, …]}], one entry per page, plus key null for the whole deck.
// An item added in annotation mode is shown on one step only (讲解页: the step on which it was drawn); tools/notes.mjs adds
// steps: [n, …] to each page, the steps that look different with the annotations.
// Used by tools/notes.mjs (to tell the AI assistant what to change) and tools/history.mjs (to keep it with the change history).

const L = v => v == null ? '' : typeof v === 'object' ? String(v.zh ?? v.en ?? Object.values(v)[0] ?? '') : String(v);
const Q = v => `「${L(v).replace(/\s+/g, ' ').trim()}」`;
const J = JSON.stringify, byId = A => new Map((A || []).map(x => [x.id, x]));
const KIND = {text: '文字', math: '公式', img: '图片', box: '方框', arrow: '箭头', mask: '遮挡'};
const where = b => b.type === 'arrow' ? `从 (${b.x}, ${b.y}) 指向 (${b.x + b.w}, ${b.y + b.h})` : `左上角 (${b.x}, ${b.y})` + (b.w ? `，宽 ${b.w}` : '') + (b.h ? `，高 ${b.h}` : '');
const look = b => [b.s && b.type !== 'img' ? `字号 ${b.s}` : '', b.c ? `颜色 ${b.c}` : '', b.lw ? `线粗为默认的 ${b.lw} 倍` : '', b.b ? '加粗' : ''].filter(Boolean).join('，');
function what(e) {
  if (e.kind === 'gl') return '3D 模型';
  if (e.kind === 'shape') { const s = e.s || {}, p = (s.t || []).find(Boolean) || (s.r ? [s.r[0], s.r[1]] : null), c = s.c && s.c[0]; return (e.ln ? '一条线或箭头' : '一个图形') + (p || c ? `（${[c ? '颜色 ' + c : '', p ? `起点约 (${Math.round(p[0])}, ${Math.round(p[1])})` : ''].filter(Boolean).join('，')}）` : ''); }
  return (KIND[e.kind] || e.kind) + Q(e.src);
}
// one stage item that was changed: e = now, a = before (or undefined)
function editSays(e, a = {}) {
  const w = what(e), out = [];
  if (e.hide && !a.hide) return [`删掉${w}`]; if (!e.hide && a.hide) out.push(`恢复${w}`); if (e.hide) return out;
  if (J(e.text) !== J(a.text)) out.push(e.text == null ? `${w}的文字恢复原样` : `把${w}改成${Q(e.text)}`);
  const form = x => J([x.sx || 1, x.sy || 1, x.lw || 1, x.ln ? x.ln.m : [1, 0]]), r2 = v => Math.round(v * 100) / 100;
  if (form(e) !== form(a)) {                                                 // another size, direction or line width: how it is now, compared with scenes.js
    const [p, q] = e.ln ? e.ln.m : [1, 0], turn = Math.round(Math.atan2(q, p) * 180 / Math.PI), L = [];
    if (e.ln) L.push(`长度为原来的 ${r2(Math.hypot(p, q))} 倍`, turn ? `方向${turn > 0 ? '顺' : '逆'}时针转 ${Math.abs(turn)}°` : ''); else L.push(e.sx ? `宽度为原来的 ${r2(e.sx)} 倍` : '', e.sy ? `高度为原来的 ${r2(e.sy)} 倍` : '');
    L.push(e.lw ? `线粗为原来的 ${r2(e.lw)} 倍` : '', e.dx || e.dy ? `起点偏移 (${Math.round(e.dx || 0)}, ${Math.round(e.dy || 0)})` : ''); out.push(`把${w}改成：${L.filter(Boolean).join('，') || '原来的大小和方向'}`);
  } else if ((e.dx || 0) !== (a.dx || 0) || (e.dy || 0) !== (a.dy || 0)) out.push(`把${w}移到原位置偏移 (${e.dx || 0}, ${e.dy || 0}) 的地方`);
  if ((e.k || 1) !== (a.k || 1)) out.push(`把${w}${(e.k || 1) > 1 ? '放大' : '缩小'}到原来的 ${e.k || 1} 倍`);
  if (e.c !== a.c && e.c) out.push(`把${w}的颜色改成 ${e.c}`);
  if (e.w !== a.w && e.w) out.push(`把${w}的宽度设为 ${e.w}`);
  return out;
}
function blockSays(b, a) {
  const k = KIND[b.type] || b.type, txt = b.text != null ? Q(b.text) : '', more = [where(b), look(b)].filter(Boolean).join('，');
  if (!a) return `加${k}${txt}${b.type === 'img' ? ' ' + b.src : ''}，${more}`;
  const was = a.text != null ? Q(a.text) : '';
  if (J({...b, x: 0, y: 0, w: 0, h: 0}) === J({...a, x: 0, y: 0, w: 0, h: 0})) return `把已加的${k}${txt}移到${where(b)}`;
  return `把已加的${k}${was}改成${txt ? txt + '，' : ''}${more}`;
}

export function describeNotes(base, note, names = k => k) {
  base = base || {}; note = note || {}; const S0 = base.scenes || {}, S1 = note.scenes || {}, P0 = base.pages || {}, P1 = note.pages || {}, out = [];
  const titleOf = k => (P1[k] || P0[k]) ? L((P1[k] || P0[k]).title) : names(k);
  const all = [], seen = new Set(), add = k => { if (!seen.has(k)) { seen.add(k); all.push(k); } };
  (note.order || []).forEach(add); [S1, S0, P1, P0].forEach(o => Object.keys(o).forEach(add));
  const deckWide = [];
  if (J(base.order) !== J(note.order) && note.order) deckWide.push('页面顺序改成：' + note.order.filter(k => !(S1[k] || {}).hide).map(k => Q(titleOf(k))).join(' → '));
  for (const id of new Set([...Object.keys(base.intro || {}), ...Object.keys(note.intro || {})])) if (J((base.intro || {})[id]) !== J((note.intro || {})[id])) deckWide.push(`${{h1: '开头大标题', sub: '开头副标题', end: '结尾'}[id] || id}改成${Q((note.intro || {})[id])}`);
  if (deckWide.length) out.push({key: null, title: '整份汇报', items: deckWide});
  for (const k of all) {
    const a = S0[k] || {}, b = S1[k] || {}, items = [], p0 = P0[k], p1 = P1[k];
    if (p1 && !p0) items.push((p1.of != null ? `复制${Q(titleOf(p1.of))}作为新的一页` : '新加一页') + `，标题${Q(p1.title)}` + (p1.steps ? '，讲稿：' + p1.steps.map(s => Q(s.text)).join(' / ') : ''));
    else if (p1 && p0 && J(p1) !== J(p0)) { if (J(p1.title) !== J(p0.title)) items.push(`标题改成${Q(p1.title)}`); if (J(p1.steps) !== J(p0.steps)) items.push('讲稿改成：' + (p1.steps || []).map(s => Q(s.text)).join(' / ')); }
    else if (p0 && !p1) items.push('撤销新加的这一页');
    if (b.hide && !a.hide) { out.push({key: k, title: titleOf(k), items: ['删掉这一页']}); continue; }
    if (a.hide && !b.hide) items.push('恢复这一页');
    if (J(a.title) !== J(b.title)) items.push(b.title == null ? '标题恢复原样' : `标题改成${Q(b.title)}`);
    const E0 = byId(a.edits), E1 = byId(b.edits);
    for (const [id, e] of E1) { const was = E0.get(id); if (J(e) !== J(was)) items.push(...editSays(e, was)); }
    for (const [id, e] of E0) if (!E1.has(id)) items.push(`撤销对${what(e)}的改动`);
    const T0 = new Map((a.steps || []).map(s => [J(s.src), s]));
    for (const s of b.steps || []) { const was = T0.get(J(s.src)) || {}; if (s.hide && !was.hide) items.push(`删掉讲稿${Q(s.src)}`); else if (!s.hide && J(s.text) !== J(was.text)) items.push(s.text == null ? `讲稿${Q(s.src)}恢复原样` : `把讲稿${Q(s.src)}改成${Q(s.text)}`); }
    const A0 = byId(a.add), A1 = byId(b.add);
    for (const [id, s] of A1) { const was = A0.get(id); if (!was) items.push(`加一步讲稿${Q(s.text)}`); else if (J(was.text) !== J(s.text)) items.push(`把讲稿${Q(was.text)}改成${Q(s.text)}`); }
    for (const [id, s] of A0) if (!A1.has(id)) items.push(`删掉讲稿${Q(s.text)}`);
    const B0 = byId(a.blocks), B1 = byId(b.blocks);
    for (const [id, x] of B1) { const was = B0.get(id); if (J(x) !== J(was) && !(x.own && p1 && !p0)) items.push(blockSays(x, was)); }
    for (const [id, x] of B0) if (!B1.has(id)) items.push(`删掉已加的${KIND[x.type] || x.type}${x.text != null ? Q(x.text) : ''}`);
    if (items.length) out.push({key: k, title: k === '*' ? '所有页' : titleOf(k), items});
  }
  return out;
}

// the steps (讲解页, numbered as on the counter at the bottom right) where an annotated page looks different, if known (tools/notes.mjs)
export const onSteps = p => p.steps && p.steps.length ? `（讲解页 ${p.steps.join('、')}）` : '';
// as text, one page after the other
export const notesText = L2 => L2.map(p => `## ${p.title}${onSteps(p)}\n` + p.items.map(s => `- ${s}`).join('\n')).join('\n\n');
