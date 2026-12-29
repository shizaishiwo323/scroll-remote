// node tools/test.mjs — checks of the edit document (public/js/doc.js), of recognising shapes (public/js/shapes.js) and of the PowerPoint file (public/js/ooxml.js)
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bend, dots, flatten, inkDist, lineOf, matches, frameBox, setLine, signature, unLine, warpOf} from '../public/js/shapes.js';
import {blockRange, buildView, clipPages, editText, findEdit, hidePages, lastRound, movePages, notedPages, recsOf, outline, outlineHtml, outlineMd, pageOrder, pastePages, setL, toDyn} from '../public/js/doc.js';
import {notesOf, pack, plain, timing} from '../public/js/ooxml.js';

const A = {title: 'A', steps: ['a0', 'a1', 'a2']}, B = {title: {zh: '乙', en: 'B'}, steps: [{zh: '零', en: 'zero'}], part: 1}, C = {title: 'A', steps: ['c0']}, S = [A, B, C];
const texts = v => v.map(p => p.steps.map(s => typeof s.txt === 'object' ? s.txt.en : s.txt).join(' ')), keys = v => v.map(p => p.key);

test('no edits: the deck as written; equal titles get different keys', () => {
  const v = buildView(S, null); assert.deepEqual(keys(v), ['A', '乙', 'A#2']); assert.deepEqual(texts(v), ['a0 a1 a2', 'zero', 'c0']); assert.deepEqual(v[0].steps.map(s => [s.j, s.n]), [[0, 3], [1, 3], [2, 3]]);
});
test('changed, deleted and added steps keep the timing of the others', () => {
  const v = buildView(S, {scenes: {A: {steps: [{j: 0, src: 'a0', text: 'new'}, {j: 1, src: 'a1', hide: true}], add: [{id: 'x', after: 'b0', text: 'X'}, {id: 'y', after: 'x', text: 'Y'}]}}});
  assert.equal(texts(v)[0], 'new X Y a2'); assert.deepEqual(v[0].steps.map(s => s.j), [0, 0, 0, 2]); assert.ok(v[0].steps.every(s => s.n === 3));
});
test('a step edit follows its source text when scenes.js changes, and is dropped when the text is gone', () => {
  const doc = {scenes: {A: {steps: [{j: 1, src: 'a1', text: 'EDIT'}]}}};
  assert.equal(texts(buildView([{title: 'A', steps: ['first', 'a0', 'a1']}], doc))[0], 'first a0 EDIT'); assert.equal(texts(buildView([{title: 'A', steps: ['a0', 'other']}], doc))[0], 'a0 other');
});
test('pages: added, moved, deleted; new source pages go after their predecessor', () => {
  const doc = {order: ['乙', 'p1', 'A', 'A#2'], pages: {p1: {title: 'P', steps: [{id: 's', text: 'p'}]}}, scenes: {'A#2': {hide: true}}};
  assert.deepEqual(keys(buildView(S, doc)), ['乙', 'p1', 'A']); assert.equal(buildView(S, doc)[1].part, 1);
  assert.deepEqual(pageOrder([A, {title: 'N', steps: ['n']}, B, C], doc), ['乙', 'p1', 'A', 'N', 'A#2']);
});
const FIVE = ['1', '2', '3', '4', '5'].map(t => ({title: t, steps: [`say ${t}`]})), seen = doc => keys(buildView(FIVE, doc)).join(''), moved = (doc, what, before) => { movePages(FIVE, doc, what, before); return seen(doc); };
test('overview: moving pages, one or several, also past deleted ones; the narration goes along', () => {
  assert.equal(moved({}, ['4'], '2'), '14235'); assert.equal(moved({}, ['1'], null), '23451'); assert.equal(moved({}, ['4', '1'], '3'), '21435');
  for (const [what, before] of [[['2'], '3'], [['2', '3'], '3'], [['5'], null], [['1', '2', '3', '4', '5'], '3']]) { const doc = {}; assert.equal(movePages(FIVE, doc, what, before), false); assert.equal(doc.order, undefined); }
  const h = {}; hidePages(h, ['3', '5']); assert.equal(moved(h, ['1'], null), '241'); delete h.scenes['3'].hide; assert.equal(seen(h), '2341');
  const m = {}; moved(m, ['4'], '1'); assert.deepEqual(texts(buildView(FIVE, m)), ['say 4', 'say 1', 'say 2', 'say 3', 'say 5']);
});
test('overview: a copy has its own edits and steps, can be copied again, and is left out when its source is gone', () => {
  let n = 0; const id = () => 'p' + ++n, doc = {scenes: {A: {steps: [{j: 0, src: 'a0', text: 'new'}], add: [{id: 'x', after: 'b0', text: 'X'}]}}, pages: {own: {title: 'O', steps: [{id: 's', text: 'own'}]}}};
  assert.deepEqual(pastePages(S, doc, clipPages(S, doc, ['own', 'A']), 'A', id), ['p1', 'p2']); const t = () => texts(buildView(S, doc));
  assert.deepEqual(keys(buildView(S, doc)), ['A', 'p1', 'p2', '乙', 'A#2', 'own']); assert.equal(t()[1], 'new X a1 a2'); assert.equal(t()[2], 'own');
  doc.scenes.p1.steps[0].text = 'copy'; assert.equal(t()[0], 'new X a1 a2'); doc.pages.p2.steps[0].text = 'mine'; assert.equal(doc.pages.own.steps[0].text, 'own');
  pastePages(S, doc, clipPages(S, doc, ['p1']), 'own', id); assert.equal(doc.pages.p3.of, 'A'); assert.equal(t().at(-1), 'copy X a1 a2');
  assert.deepEqual(keys(buildView([B], doc)), ['p2', '乙', 'own']);
  const o = outline({title: 't', h1: 'h', scenes: S.map(s => ({...s, items: [[{t: 'text', s: 'one', x: 1, y: 1}]]}))}, doc, {lang: 'en'}); assert.deepEqual(o.scenes[1].steps[0].rows, ['one']); assert.equal(o.scenes[1].steps[0].text, 'copy');
});
test('stage items: by text, by place, with running numbers, in one language', () => {
  const at = (x, y) => () => [x, y], one = {kind: 'text', src: 'T', text: 'all'}, here = {kind: 'text', src: 'T', at: [10, 10], text: 'here'};
  assert.equal(findEdit([one, here], 'text', 'T', at(12, 9)), here); assert.equal(findEdit([one, here], 'text', 'T', at(99, 9)), one); assert.equal(findEdit([one], 'math', 'T', at(0, 0)), null);
  assert.equal(toDyn('r = 2, ρ = 12.5'), 'r = {1}, ρ = {2}'); const dyn = {kind: 'text', src: 'r = 2, ρ = 12.5', dyn: true, text: 'ρ is {2}'}; assert.equal(findEdit([dyn], 'text', 'r = 2, ρ = 7', at(0, 0)), dyn); assert.equal(editText(dyn, 'r = 2, ρ = 7', 'en'), 'ρ is 7');
  const raw = {zh: '字', en: 'word'}, e = {kind: 'text', src: '字', text: setL(raw, null, 'zh', '改')}; assert.equal(findEdit([e], 'text', raw, at(0, 0)), e); assert.equal(editText(e, raw, 'zh'), '改'); assert.equal(editText(e, raw, 'en'), 'word');
});
test('added items: range of steps', () => { const st = [{uid: 'b0'}, {uid: 'b1'}, {uid: 'b2'}]; assert.deepEqual(blockRange({}, st), [0, 2]); assert.deepEqual(blockRange({from: 'b1', until: 'b1'}, st), [1, 1]); assert.deepEqual(blockRange({from: 'gone', until: 'gone'}, st), [0, 2]); });
test('plain text: edits applied, covered items left out, links carry the view key, HTML escaped', () => {
  const content = {title: 't', h1: 'h', sub: '', end: 'bye', parts: ['Part'], scenes: [{title: 'A', steps: ['a0', 'a1'], items: [[{t: 'text', s: 'one', x: 100, y: 100}, {t: 'text', s: 'two', x: 100, y: 300}], [{t: 'math', s: 'x^2', x: 900, y: 900}]], shots: ['shots/1.webp', null]}]};
  const doc = {rev: 3, intro: {end: 'ciao'}, scenes: {A: {edits: [{kind: 'text', src: 'one', text: '<b>1'}, {kind: 'math', src: 'x^2', hide: true}], blocks: [{id: 'm', type: 'mask', x: 0, y: 250, w: 500, h: 100}, {id: 'n', type: 'text', x: 0, y: 0, text: 'added', from: 'b1'}]}}};
  const o = outline(content, doc, {lang: 'en', k: 'KEY'}), md = outlineMd(o, {shots: true}), html = outlineHtml(o);
  assert.deepEqual(o.scenes[0].steps.map(s => s.rows), [['<b>1'], ['added']]); assert.match(md, /shots\/1\.webp\?k=KEY/); assert.match(o.md, /content\.md\?k=KEY/); assert.match(md, /ciao/); assert.match(html, /&lt;b&gt;1/); assert.doesNotMatch(html, /<b>1/);
  assert.doesNotMatch(outlineMd(o), /shots\/1\.webp/);                                     // screenshots only on request (?shots=1)
  assert.doesNotMatch(outlineMd(o, {from: 2, to: 2}), /a0/);
});
// ---------- shapes ----------
const I = {a: 1, b: 0, c: 0, d: 1, e: 0, f: 0}, look = (x, y, o = {}) => ({o: 's', c: '#111111', l: 2, x, y, w: 100, h: 50, ...o}), shape = (x, y, o) => ({kind: 'shape', scope: 'A', n: 1, look: look(x, y, o)});
const film = (n, f) => ({sweep: Array.from({length: n}, (_, i) => ({p: i / (n - 1), H: f(i)})), runs: [[0, n]]});
test('shapes: geometry of a path, distance to its ink', () => {
  const q = flatten([{m: {...I, e: 10}, c: [['moveTo', [0, 0]], ['lineTo', [100, 0]], ['lineTo', [100, 50]]]}]); assert.deepEqual(q.box, [10, 0, 110, 50]); assert.deepEqual(q.at, [10, 0]);
  const c = flatten([{m: I, c: [['arc', [50, 60, 10, 0, 7]]]}]); assert.deepEqual(c.at, [50, 60]); assert.ok(Math.abs(c.box[2] - 60) < .1);
  const h = {box: q.box, a: 1, ink: [{fill: false, subs: q.subs, dx: 0, dy: 5, pad: 1}]}; assert.equal(inkDist(h, 50, 5), 0); assert.equal(inkDist(h, 50, 30), Infinity); assert.equal(inkDist(h, 50, 10), 4);
});
test('shapes: one that stays, one that grows and one that moves are recognised all the way, their neighbours are not', () => {
  const W = film(60, i => [shape(10, 10), shape(10, 200, {w: 5 + i * 4}), shape(300 + i * 5, 400, {w: 20, h: 20}), shape(10, 90)]);
  const [A, B, C] = [0, 1, 2].map(k => signature(W.sweep[30].H[k], W.sweep[30].p, W));
  W.sweep.forEach(f => [A, B, C].forEach((s, k) => f.H.forEach((h, i) => assert.equal(matches(s, h.look, f.p), i === k, `${k} ${i} ${f.p}`))));
});
test('shapes: an equal shape at another moment of the page is left alone', () => {
  const W = film(60, i => i < 25 ? [shape(10, 10)] : i < 35 ? [] : [shape(10, 10)]), s = signature(W.sweep[5].H[0], W.sweep[5].p, W); assert.ok(matches(s, look(10, 10), .1)); assert.ok(!matches(s, look(10, 10), .9));
});
test('shapes: many equal dots make one record', () => {
  const P = Array.from({length: 40}, (_, i) => shape(i * 20, i * 7, {w: 8, h: 8})), W = film(10, () => [...P, shape(5, 500, {w: 8, h: 8})]), s = dots(P, .5, W);
  assert.ok(P.every(h => matches(s, h.look, .5))); assert.ok(!matches(s, look(5, 500, {w: 8, h: 8}), .5)); assert.equal(dots(P.slice(0, 5), .5, W), null);
});
const close = (a, b, tol = .05) => a.flat(9).forEach((v, i) => assert.ok(Math.abs(v - b.flat(9)[i]) < tol, `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`)), ink = (subs, fill = false) => ({fill, subs, dx: 0, dy: 0, pad: 2});
const shaft = [[100, 100], [276, 100]], tipOf = [[300, 100], [274, 112], [274, 88]], arrowInk = [ink([shaft]), ink([tipOf], true)];
test('shapes: a line and an arrow are told from other drawings', () => {
  const l = lineOf(arrowInk); close([l.a, l.b, l.h], [[100, 100], [300, 100], [0, 24]]); assert.equal(l.plain, false); assert.equal(lineOf([ink([shaft])]).plain, true);
  assert.equal(lineOf([ink([[[0, 0], [0, 100], [100, 100]]])]), null); assert.equal(lineOf([ink([shaft], true)]), null);                                 // a bent line, a filled shape
  assert.equal(lineOf([ink([[[0, 10], [20, 10]], [[10, 0], [10, 20]]])]), null); assert.equal(lineOf([ink([shaft, [[100, 300], [276, 300]]])]), null);      // a plus sign, two lines
  const short = lineOf([ink([[[0, 0], [10, 0]]]), ink([[[34, 0], [8, 12], [8, -12]]], true)]); close([short.a, short.b], [[0, 0], [34, 0]]);
});
test('shapes: an arrow with another end keeps its head; thicker; one that grows still grows', () => {
  const l = lineOf(arrowInk), e = {}; setLine(e, l.a, l.b, [100, 100], [100, 500], l.h); const go = (E, L) => { const W = warpOf(E, {subs: [L], at: L[0]}); return [W.line(L, true), W.line(tipOf, false)]; };
  close(go(e, shaft), [[[100, 100], [100, 476]], [[100, 500], [88, 474], [112, 474]]]); const seen = go(e, shaft); close(unLine(e, [100, 100], [100, 500]), [[100, 100], [300, 100]]);
  close(Object.values(lineOf([ink([seen[0]]), ink([seen[1]], true)])).slice(0, 2), [[100, 100], [100, 500]]);
  close(go({...e, lw: 2}, shaft), [[[100, 100], [100, 452]], [[100, 500], [76, 448], [124, 448]]]);
  close(go(e, [[100, 100], [176, 100]])[0], [[100, 100], [100, 276]]);                                                                                 // drawn half as long: half as long here
  close(bend([0, 0], [9, 0], [5, 5], [5, 5])([[0, 0], [9, 0]], true), [[5, 5], [5, 5]]); assert.equal(warpOf({ln: e.ln}, {subs: [[[1, 1], [2, 2], [3, 3]]], at: [1, 1]}), null);
});
test('shapes: stretched from its first point', () => {
  const q = {subs: [[[10, 20], [110, 20]]], at: [10, 20]}; assert.equal(warpOf({dx: 5}, q), null); assert.equal(warpOf(null, q), null); assert.deepEqual(warpOf({sx: 2, sy: .5, dx: 5}, q).to([110, 40]), [215, 30]);
  assert.deepEqual(frameBox({ink: [{fill: false, subs: [[[0, 0], [10, 5]]], dx: 3, dy: 1, pad: 9}]}), [3, 1, 13, 6]);
});
// ---------- annotations (tools/annotations.mjs) ----------
import {describeNotes} from './annotations.mjs';
test('annotations in words: added, moved and deleted items, narration, new pages, order', () => {
  const base = {scenes: {A: {edits: [{id: 'e1', kind: 'text', src: 'one', dx: 5}]}}};
  const note = {order: ['乙', 'A', 'p1'], pages: {p1: {title: 'P', steps: [{id: 's', text: 'say'}]}}, scenes: {
    A: {edits: [{id: 'e1', kind: 'text', src: 'one', dx: 40, dy: -10}, {id: 'e2', kind: 'math', src: 'x^2', hide: true}], steps: [{j: 0, src: 'a0', text: 'new a0'}], blocks: [{id: 'b', type: 'text', x: 100, y: 200, text: '这里改成红色', s: 44}]},
    乙: {hide: true}}};
  const L = describeNotes(base, note, k => ({A: 'Page A', 乙: 'B'})[k] || k), by = k => (L.find(p => p.key === k) || {}).items || [];
  assert.match(L[0].items[0], /^页面顺序改成：「Page A」 → 「P」$/);
  assert.deepEqual(by('乙'), ['删掉这一页']);
  assert.ok(by('A').includes('把文字「one」移到原位置偏移 (40, -10) 的地方')); assert.ok(by('A').includes('删掉公式「x^2」'));
  assert.ok(by('A').includes('把讲稿「a0」改成「new a0」')); assert.ok(by('A').some(s => s.startsWith('加文字「这里改成红色」，左上角 (100, 200)')));
  assert.match(by('p1')[0], /新加一页，标题「P」，讲稿：「say」/);
  assert.deepEqual(describeNotes(base, base), []);
  const say = e => describeNotes({}, {scenes: {A: {edits: [{id: 'q', kind: 'shape', s: {c: ['#ff0000'], t: [[10, 20]]}, ...e}]}}})[0].items;
  assert.deepEqual(say({sx: 1.5, lw: 2, dx: -30}), ['把一个图形（颜色 #ff0000，起点约 (10, 20)）改成：宽度为原来的 1.5 倍，线粗为原来的 2 倍，起点偏移 (-30, 0)']);
  assert.deepEqual(say({ln: {m: [0, 2], h: [0, 24]}}), ['把一条线或箭头（颜色 #ff0000，起点约 (10, 20)）改成：长度为原来的 2 倍，方向顺时针转 90°']); assert.match(say({dx: 4})[0], /偏移 \(4, 0\) 的地方/);
});
test('a page from another deck: its items come with it, only what is added afterwards is an annotation; a picture per step', () => {
  const doc = {}, clip = [{page: {title: 'X', steps: [{id: 's0', text: 'one'}, {id: 's1', text: 'two'}]}, ed: {blocks: [{id: 'c0', own: 1, type: 'img', x: 0, y: 0, w: 9, h: 9, src: 'api/asset/1', pics: {s0: 'api/asset/1', s1: 'api/asset/2'}}, {id: 'c1', own: 1, type: 'text', x: 5, y: 5, text: 'label', from: 's1'}]}}];
  const [k] = pastePages(S, doc, clip, 'A', () => 'p9'), v = buildView(S, doc); assert.deepEqual(keys(v), ['A', 'p9', '乙', 'A#2']); assert.equal(texts(v)[1], 'one two'); assert.ok(v[1].custom);
  const o = outline({title: 't', h1: 'h', scenes: S}, doc, {lang: 'en'}).scenes[1]; assert.deepEqual(o.steps.map(s => s.rows), [[], ['label']]); assert.deepEqual(o.steps[0].imgs, ['api/asset/1']);
  doc.scenes[k].blocks.push({id: 'b', type: 'text', x: 1, y: 1, text: 'mine'}); const items = describeNotes({}, doc).find(p => p.key === k).items; assert.equal(items.length, 2); assert.match(items[1], /mine/);
});

test('last round of changes: new, changed, renamed, deleted; edits close together are one round', () => {
  const H = 36e5, chg = (key, o) => ({key, before: 'a', after: 'b', ...o}), add = (key, afterText = key + ' some text') => ({key, before: null, after: 'b', beforeText: '', afterText}), del = (key, beforeText) => ({key, before: 'a', after: null, beforeText, afterText: ''});
  const got = L => Object.fromEntries(lastRound(L).pages);
  assert.deepEqual(got(null), {}); assert.deepEqual(got([{at: 9, by: 'edit', pages: []}]), {});
  assert.deepEqual(got([{at: 9 * H, by: 'note', pages: [chg('A'), add('N')]}, {at: 8.5 * H, by: 'edit', pages: [chg('B')]}]), {A: 'chg', N: 'new'});
  assert.deepEqual(got([{at: 9 * H, by: 'edit', pages: [chg('N'), chg('A')]}, {at: 8 * H, by: 'edit', pages: [add('N')]}, {at: 5 * H, by: 'edit', pages: [chg('C')]}]), {N: 'new', A: 'chg'});
  assert.deepEqual(got([{at: H, by: 'note', pages: [add('new title', 'new title the same long narration'), del('old title', 'old title the same long narration'), del('X', 'quite different words')]}]), {'new title': 'chg'});
  assert.deepEqual(got([{at: H, by: 'edit', pages: [chg('S', {before: null, beforeText: 'one', afterText: 'one two'})]}]), {S: 'chg'});       // only a step is new
  assert.equal(lastRound([{at: 7, by: 'edit', pages: [chg('A')]}]).at, 7);
});

test('pages with annotations: only what differs from the version they were made on', () => {
  const base = {scenes: {A: {edits: [{id: 'e1', kind: 'text', src: 'one', dx: 5}]}, B: {blocks: [{id: 'b1', type: 'text', text: 'x'}]}}}, K = ['A', 'B', 'C', 'p1'], copy = () => JSON.parse(JSON.stringify(base));
  const got = (f, keys = K) => { const n = copy(); f(n); return [...notedPages(recsOf(base), n, keys)].sort().join(); };
  assert.equal(got(() => {}), ''); assert.equal(got(n => { n.scenes.A.edits[0].dx = 9; }), 'A'); assert.equal(got(n => { delete n.scenes.B; }), 'B');
  assert.equal(got(n => { n.scenes.C = {hide: true}; }), 'C'); assert.equal(got(n => { n.scenes.C = {steps: [{j: 0, src: 'c0', text: 'new'}]}; n.scenes.A.title = 'T'; }), 'A,C');
  const page = n => { n.pages = {p1: {title: 'P', steps: [{id: 's', text: 'p'}]}}; n.order = ['p1', 'A', 'B', 'C']; }; assert.equal(got(page), 'p1'); assert.equal(got(page, ['A', 'B', 'C']), '');
  assert.equal(got(n => { n.order = ['B', 'A', 'C']; }), ''); assert.equal(got(n => { n.intro = {h1: 'H'}; }), 'A'); assert.equal(got(n => { n.intro = {end: 'E'}; }), 'p1');
  assert.equal(got(n => { n.scenes['*'] = {edits: [{id: 'e9', kind: 'text', src: 'part', text: 'q'}]}; n.trail = {'e\u0001*\u0001e9': [1, 'C', 'b0']}; }), 'C');
});

// ---------- PowerPoint ----------
const wellFormed = (x, name) => { const open = []; for (const [, end, tag, self] of x.replace(/<\?.*?\?>/, '').matchAll(/<(\/?)([\w:]+)(?:\s+[\w:]+="[^"<]*")*\s*(\/?)>/g)) { if (end) assert.equal(open.pop(), tag, name); else if (!self) open.push(tag); } assert.deepEqual(open, [], name); assert.ok(!/<(?![\/?\w])|&(?!amp;|lt;|gt;|quot;)/.test(x), name); };
const word = (id, s) => ({id, k: 'text', name: s, lines: [s], box: [100, 60, 400, 120], a: 1, ax: 100, ay: 110, w: 300, size: 60, bold: true, it: false, fam: 'sans-serif', c: '111111', ca: 1, al: 'l', rot: 0});
test('PowerPoint: a slide per page, a click per step, the narration in the notes, sound XML', () => {
  const line = {id: 3, k: 'path', name: 'l', box: [0, 0, 9, 9], a: .5, S: [['M', 0, 0], ['L', 5, 9], ['L', 9, 0]], prim: null, fill: null, line: {c: 'C0271D', a: 1, w: 4, cap: 'round', join: 'round', dash: [8, 4]}}, film = {id: 4, k: 'video', name: 'f', box: [0, 0, 1920, 1080], a: 1, media: 'media1.png', video: 'media2.mp4'};
  const p = pack({title: 'a < b & "c"', bg: 'FFFFFF', ink: '111111', media: [{name: 'media1.png', data: new Uint8Array(1)}, {name: 'media2.mp4', data: new Uint8Array(1)}], slides: [
    {title: '一', nodes: [film, {...word(2, 'x < y & “z”'), title: true}, line], clicks: [[{id: 4, do: 'play', delay: 0, dur: 3000}], [{id: 3, do: 'in', fx: 'wipe', side: 'left', delay: 0, dur: 600}, {id: 2, do: 'move', delay: 250, dur: 500, path: [[0, 0], [192, 108]]}], [], [{id: 3, do: 'out', fx: 'fade', delay: 0, dur: 400}]], notes: ['讲 a', '【点击：下一步】']},
    {title: '二', nodes: [word(2, 'end')], clicks: [[]], notes: ['b']}]});
  for (const [f, x] of Object.entries(p)) if (typeof x === 'string') wellFormed(x, f);
  const one = p['ppt/slides/slide1.xml'], count = r => (one.match(r) || []).length;
  assert.equal(count(/nodeType="clickEffect"/g), 2); assert.equal(count(/nodeType="withEffect"/g), 2); assert.match(one, /delay="250"/); assert.match(one, /path="M 0 0 L 0\.1 0\.1"/); assert.match(one, /filter="wipe\(left\)"/); assert.match(one, /type="title"/);
  assert.ok(!p['ppt/slides/slide2.xml'].includes('<p:timing')); assert.ok(!p['ppt/slides/slide3.xml']); assert.match(p['ppt/notesSlides/notesSlide1.xml'], /【点击：下一步】/);
  for (const f of Object.keys(p).filter(f => f.endsWith('.rels'))) for (const [, to] of p[f].matchAll(/Target="([^"]+)"/g)) assert.ok(p[new URL(to, 'http://x/' + f.replace(/_rels\/[^/]*$/, '')).pathname.slice(1)], f + ' → ' + to);
  assert.equal(timing([[], []], []), '');
});
test('PowerPoint: what the notes say to click', () => {
  assert.deepEqual(notesOf(['a', 'b', 'c'], [true, true, false], false, 'zh'), ['a', '【点击：下一步】', 'b', '【画面不变，接着讲】', 'c', '【点击：下一页】']);
  assert.equal(notesOf(['a'], [true], true, 'en').at(-1), '[End of the talk]'); assert.equal(plain('so \\(\\frac{\\rho r}{D} \\approx 1\\) here'), 'so (ρ r)/(D) ≈ 1 here');
});
