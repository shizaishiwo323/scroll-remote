// node tools/test.mjs — checks of the edit document (public/js/doc.js) and of recognising shapes (public/js/shapes.js)
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dots, flatten, inkDist, matches, signature} from '../public/js/shapes.js';
import {blockRange, buildView, editText, findEdit, outline, outlineHtml, outlineMd, pageOrder, setL, toDyn} from '../public/js/doc.js';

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
  const o = outline(content, doc, {lang: 'en', k: 'KEY'}), md = outlineMd(o), html = outlineHtml(o);
  assert.deepEqual(o.scenes[0].steps.map(s => s.rows), [['<b>1'], ['added']]); assert.match(md, /shots\/1\.webp\?k=KEY/); assert.match(md, /content\.md\?k=KEY/); assert.match(md, /ciao/); assert.match(html, /&lt;b&gt;1/); assert.doesNotMatch(html, /<b>1/);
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
