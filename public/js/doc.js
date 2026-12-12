// The edit document, and the plain-text version of a deck. No DOM, no imports: the page, the Worker and the
// export tool all use this file, so an edit made on the page shows up the same way everywhere.
//
// doc = {
//   v: 1, rev, order: [page key, …],                        // order is only present once pages were moved or added
//   intro:  {h1, sub, end},                                 // replaced texts of the title block
//   pages:  {<id>: {title, steps: [{id, text}]}},           // pages added on the web
//   scenes: {<page key or '*'>: {title, hide,
//     steps:  [{j, src, text, hide}],                       // changed narration steps of a page from scenes.js
//     add:    [{id, after, text}],                          // narration steps added after step uid `after`
//     edits:  [{id, kind, src, at, dyn, text, hide, dx, dy, k, c, w, n},   // changed stage items (kind: text | math | img)
//              {id, kind: 'shape', s, hide, dx, dy, n},             // … a shape, recognised by its look s (see shapes.js)
//              {id, kind: 'gl', src: '3d', hide, dx, dy, n}],       // … the 3D model. Equal n = changed in one go
//     blocks: [{id, type, x, y, w, h, text, src, s, c, b, al, from, until}]}}}   // stage items added on the web
// Every text is a string, or {zh, en} when its source in scenes.js is bilingual. A stage item is recognised by its
// source text, not by its position in the code, so editing scenes.js later only detaches the edits of changed texts.

export const L = (o, lang) => (o && typeof o === 'object') ? (o[lang] ?? o.en ?? o.zh ?? Object.values(o)[0]) : o;
export const strs = o => (o && typeof o === 'object') ? Object.values(o).map(String) : [String(o)];
export const sameSrc = (a, b) => { const B = strs(b); return strs(a).some(s => B.includes(s)); };
// a new value for text `src`, keeping the other language when the source is bilingual
export const setL = (src, old, lang, text) => (src && typeof src === 'object') ? {...(old && typeof old === 'object' ? old : {}), [lang]: text} : text;
// replaced text if this language has one, else the source
export const pick = (edited, src, lang) => edited == null ? L(src, lang) : typeof edited === 'object' ? (edited[lang] ?? L(src, lang)) : edited;
const merge = (src, e) => e == null ? src : src && typeof src === 'object' && typeof e === 'object' ? {...src, ...e} : e;

const NUM = /\d+(?:\.\d+)?/g;
export const norm = s => String(s).replace(NUM, '#');
export const toDyn = s => { let i = 0; return String(s).replace(NUM, () => `{${++i}}`); };         // "ρ = 12.5" → "ρ = {1}"
const fillDyn = (t, s) => { const v = String(s).match(NUM) || []; return t.replace(/\{(\d+)\}/g, (m, i) => v[i - 1] ?? m); };

// The edit that applies to a stage item, or null. pos() → [x, y] on the 1920×1080 stage, only called when needed.
export function findEdit(edits, kind, raw, pos) {
  if (!edits || !edits.length) return null;
  let hit = null; const S = strs(raw);
  for (const e of edits) {
    if (e.kind !== kind || !(e.dyn ? S.some(s => norm(s) === norm(e.src)) : S.includes(e.src))) continue;
    if (!e.at) { hit = hit || e; continue; }
    const [x, y] = pos(); if (Math.abs(x - e.at[0]) < 12 && Math.abs(y - e.at[1]) < 12) return e;       // one of several equal texts
  }
  return hit;
}
export const editText = (e, raw, lang) => {
  const t = e.text == null ? null : typeof e.text === 'object' ? e.text[lang] : e.text, s = L(raw, lang);
  return t == null ? s : e.dyn ? fillDyn(t, s) : t;
};

export function sceneKeys(scenes) {
  const n = {};
  return scenes.map(sc => { const k = sc.id || String(sc.title && typeof sc.title === 'object' ? sc.title.zh ?? L(sc.title, 'en') : sc.title); n[k] = (n[k] || 0) + 1; return n[k] > 1 ? `${k}#${n[k]}` : k; });
}

// every page key in display order, deleted pages included
export function pageOrder(scenes, doc) {
  const D = doc || {}, keys = sceneKeys(scenes), P = D.pages || {};
  const order = (D.order || []).filter((k, i, a) => (keys.includes(k) || P[k]) && a.indexOf(k) === i);
  keys.forEach((k, i) => { if (!order.includes(k)) order.splice(i ? order.indexOf(keys[i - 1]) + 1 : 0, 0, k); });   // pages new in scenes.js follow their predecessor
  Object.keys(P).forEach(k => { if (!order.includes(k)) order.push(k); });
  return order;
}

// scenes + doc → the pages that are shown: [{key, sc, custom, title, src, part, ed, steps: [{uid, j, n, add, txt, src}]}]
export function buildView(scenes, doc) {
  const D = doc || {}, keys = sceneKeys(scenes), all = new Map(), E = D.scenes || {}, P = D.pages || {};
  scenes.forEach((sc, i) => all.set(keys[i], {sc}));
  Object.entries(P).forEach(([id, pg]) => all.set(id, {pg}));
  const out = []; let part;
  for (const key of pageOrder(scenes, D)) {
    const {sc, pg} = all.get(key), ed = E[key] || {}; if (sc) part = sc.part;
    if (ed.hide) continue;
    const steps = [], follow = uid => (ed.add || []).filter(a => a.after === uid).forEach(a => { steps.push({uid: a.id, add: true, txt: a.text}); follow(a.id); });
    if (pg) pg.steps.forEach((s, j) => steps.push({uid: s.id, j, n: pg.steps.length, txt: s.text}));
    else {
      const list = sc.steps, n = list.length, of = new Map();
      (ed.steps || []).forEach(e => { const j = list[e.j] != null && sameSrc(list[e.j], e.src) ? e.j : list.findIndex(t => sameSrc(t, e.src)); if (j >= 0) of.set(j, e); });
      list.forEach((src, j) => {
        const e = of.get(j), at = steps.length;
        if (!(e && e.hide)) steps.push({uid: 'b' + j, j, n, src, txt: merge(src, e && e.text)});
        follow('b' + j);
        for (let i = at; i < steps.length; i++) if (steps[i].add) Object.assign(steps[i], {j, n});                   // an added step holds the stage at the end of step j
      });
    }
    if (!steps.length) continue;
    const src = sc ? sc.title : pg.title;
    out.push({key, sc: sc || {title: pg.title, steps: []}, custom: !sc, part, src, ed, title: sc ? merge(src, ed.title) : src, steps});
  }
  return out;
}

// first and last step index of an added block on its page (from / until are step uids; missing = first / last step)
export function blockRange(b, steps) {
  const i0 = b.from ? steps.findIndex(s => s.uid === b.from) : 0, i1 = b.until ? steps.findIndex(s => s.uid === b.until) : -1;
  return [Math.max(0, i0), i1 < 0 ? steps.length - 1 : i1];
}

// ---------------------------------------------------------------- the deck as plain text
// content = public/content.json, written by tools/export-text.mjs: what scenes.js says and draws, step by step.
// o = {lang, k}: k is the view key that links must carry on a private site.
const CHUNK = 40;   // steps per part: fetch tools often cut long pages, so the text also comes in parts
export function outline(content, doc, o = {}) {
  const lang = o.lang || 'zh', D = doc || {}, I = D.intro || {}, V = buildView(content.scenes, D), all = (D.scenes && D.scenes['*'] || {}).edits;
  const link = h => {
    if (!o.k || /^(?:[a-z]+:|\/\/)/i.test(h)) return h;
    const [a, hash] = h.split('#'); return a + (a.includes('?') ? '&' : '?') + 'k=' + encodeURIComponent(o.k) + (hash ? '#' + hash : '');
  };
  let page = 0;
  const scenes = V.map((v, vi) => {
    const blocks = v.ed.blocks || [], masks = blocks.filter(b => b.type === 'mask').map(b => ({b, r: blockRange(b, v.steps)}));
    const C = v.custom ? null : v.sc, got = new Set(), edited = !v.custom && Object.keys(v.ed).length > 0;
    const itemsOf = (j, i) => ((C.items || [])[j] || []).map(it => {
      const e = findEdit(v.ed.edits, it.t, it.s, () => [it.x, it.y]); if (e && e.hide) return null;
      const x = it.x + (e && e.dx || 0), y = it.y + (e && e.dy || 0);
      if (masks.some(({b, r}) => i >= r[0] && i <= r[1] && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h)) return null;
      return {t: it.t, x, y, s: e ? editText(e, it.s, lang) : L(it.s, lang)};
    }).filter(Boolean);
    const steps = v.steps.map((s, i) => {
      const items = [], own = C && !s.add;
      if (own) for (let j = 0; j <= s.j; j++) if (!got.has(j)) { got.add(j); items.push(...itemsOf(j, i)); }       // includes what a deleted step would have shown
      blocks.forEach(b => { if (blockRange(b, v.steps)[0] === i && ['text', 'math', 'img'].includes(b.type)) items.push({t: b.type, s: b.type === 'img' ? b.src : L(b.text, lang), x: b.x, y: b.y}); });
      const l = own && C.links && C.links[s.j], shot = own && C.shots && C.shots[s.j];
      const alt = own && C.alt ? L(Array.isArray(C.alt) ? C.alt[s.j] : s.j === 0 ? C.alt : null, lang) : null;
      return {page: ++page, text: L(s.txt, lang), rows: rows(items), imgs: items.filter(x => x.t === 'img').map(x => link(x.s)),
        link: l ? {href: link(l.href), text: L(l.text, lang)} : null, shot: shot ? link(shot) : null, alt};
    });
    const p = v.part && content.parts && content.parts[v.part - 1]; let part = p ? L(p, lang) : null;
    if (part) { const e = findEdit(all, 'text', p, () => [72, 40]); if (e) part = e.hide ? null : editText(e, p, lang); }
    return {n: vi + 1, title: L(v.title, lang), part, edited, steps};
  });
  return {lang, title: L(content.title, lang), h1: pick(I.h1, content.h1, lang), sub: pick(I.sub, content.sub, lang), end: pick(I.end, content.end, lang), rev: D.rev || 0, pages: page, scenes, md: link('content.md'),
    chunks: page > CHUNK ? Array.from({length: Math.ceil(page / CHUNK)}, (_, i) => [i * CHUNK + 1, Math.min(page, (i + 1) * CHUNK)]).map(([a, b]) => ({a, b, href: link(`content.md?from=${a}&to=${b}`)})) : []};
}
// stage items → lines: same height = same line, left to right; lines that only hold numbers (axis ticks) are merged
function rows(items) {
  const a = items.filter(i => i.t !== 'img' && String(i.s).trim())
    .map(i => ({x: i.x, y: i.y, s: i.t === 'math' ? `$${i.s}$` : String(i.s).replace(/\s*\n\s*/g, ' / ')})).sort((p, q) => p.y - q.y || p.x - q.x);
  const R = []; for (const i of a) { const r = R[R.length - 1]; if (r && Math.abs(r.y - i.y) < 14) r.c.push(i); else R.push({y: i.y, c: [i]}); }
  const num = [], out = [];
  for (const r of R) {
    const c = r.c.sort((p, q) => p.x - q.x).map(i => i.s);
    if (c.every(s => /^[\d.,%×·\s−+-]+$/.test(s))) num.push(...c); else out.push(c.join('  |  '));
  }
  if (num.length) out.push('# ' + [...new Set(num)].join(' '));
  return out;
}
const TXT = {
  zh: {note: (o, m) => `这是演示页的纯文本版，含全部 ${o.pages} 步的讲稿、大屏文字和公式，不需要运行 JavaScript。同一内容的 Markdown：${m}（加 from=、to= 可只取一段步号）。“大屏”只列每一步新出现的内容；以 # 开头的一行是坐标刻度等纯数字；曲线和示意图请看“截图”。`,
    stage: '大屏', shot: '截图', stale: '（这一页在网页上改过，截图可能是修改前的）', alt: '图示', step: '步', cut: '如果读到的内容被截断，请按段读取：'},
  en: {note: (o, m) => `Plain-text version of this deck: narration, stage text and formulas of all ${o.pages} steps, readable without JavaScript. Same content as Markdown: ${m} (add from= and to= for a range of steps). "Stage" lists only what is new in each step; a line starting with # holds bare numbers such as axis ticks; see "Screenshot" for curves and drawings.`,
    stage: 'Stage', shot: 'Screenshot', stale: ' (this page was edited on the web; the screenshot may predate the edit)', alt: 'Figure', step: 'Step', cut: 'If your tool cuts the text short, read it in parts: '},
};
const txOf = o => TXT[o.lang] || TXT.en;
export function outlineMd(o, {from = 1, to = Infinity} = {}) {
  const X = txOf(o), out = [`# ${o.h1 || o.title}`, '', `> ${X.note(o, o.md)}`, ...(o.chunks.length ? ['>', `> ${X.cut}${o.chunks.map(c => `[${c.a}–${c.b}](${c.href})`).join(' · ')}`] : []), '', o.sub || '', '']; let part = null;
  for (const s of o.scenes) {
    const st = s.steps.filter(t => t.page >= from && t.page <= to); if (!st.length) continue;
    if (s.part !== part) { part = s.part; if (part) out.push('---', '', `*${part}*`, ''); }
    out.push(`## ${s.n}. ${s.title}`, '');
    for (const t of st) {
      out.push(`**[${X.step} ${t.page}]** ${t.text}`, '');
      if (t.alt) out.push(`- ${X.alt}: ${t.alt}`);
      if (t.rows.length) { out.push(`- ${X.stage}:`); t.rows.forEach(r => out.push(`  - ${r}`)); }
      t.imgs.forEach(h => out.push(`- ![](${h})`)); if (t.link) out.push(`- [${t.link.text}](${t.link.href})`);
      if (t.shot) out.push(`- ${X.shot}: ${t.shot}${s.edited ? X.stale : ''}`);
      out.push('');
    }
  }
  if (o.end && to === Infinity) out.push(o.end, '');
  return out.join('\n');
}
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
export function outlineHtml(o) {
  const X = txOf(o), out = [`<h1>${esc(o.h1 || o.title)}</h1>`, `<p>${esc(X.note(o, '\u0001')).replace('\u0001', `<a href="${esc(o.md)}">content.md</a>`)}</p>`, o.chunks.length ? `<p>${X.cut}${o.chunks.map(c => `<a href="${esc(c.href)}">${c.a}–${c.b}</a>`).join(' · ')}</p>` : '', `<p>${esc(o.sub)}</p>`]; let part = null;
  for (const s of o.scenes) {
    if (s.part !== part) { part = s.part; if (part) out.push(`<p><em>${esc(part)}</em></p>`); }
    out.push(`<section><h2>${s.n}. ${esc(s.title)}</h2>`);
    for (const t of s.steps) {
      out.push(`<p><strong>[${X.step} ${t.page}]</strong> ${esc(t.text)}</p>`);
      const li = []; if (t.alt) li.push(`${X.alt}: ${esc(t.alt)}`);
      if (t.rows.length) li.push(`${X.stage}:<ul>${t.rows.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`);
      t.imgs.forEach(h => li.push(`<a href="${esc(h)}">${esc(h.split('?')[0])}</a>`)); if (t.link) li.push(`<a href="${esc(t.link.href)}">${esc(t.link.text)}</a>`);
      if (t.shot) li.push(`<a href="${esc(t.shot)}">${X.shot} ${t.page}</a>${s.edited ? X.stale : ''}`);
      if (li.length) out.push(`<ul>${li.map(x => `<li>${x}</li>`).join('')}</ul>`);
    }
    out.push('</section>');
  }
  if (o.end) out.push(`<p>${esc(o.end)}</p>`);
  return out.join('\n');
}
