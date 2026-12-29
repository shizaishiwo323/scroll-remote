// The edit document, and the plain-text version of a deck. No DOM, no imports: the page, the Worker and the
// export tool all use this file, so an edit made on the page shows up the same way everywhere.
//
// doc = {
//   v: 1, rev, order: [page key, …],                        // order is only present once pages were moved or added
//   intro:  {h1, sub, end},                                 // replaced texts of the title block
//   pages:  {<id>: {title, steps: [{id, text}]}             // pages added on the web
//                | {of: <page key>}},                        // … or a copy of a page from scenes.js, with its own entry in `scenes`
//   trail:  {<change>: [time, page key, step uid]},          // when and where each change was made (editor.js), to go back to it
//   scenes: {<page key or '*'>: {title, hide,
//     steps:  [{j, src, text, hide}],                       // changed narration steps of a page from scenes.js
//     add:    [{id, after, text}],                          // narration steps added after step uid `after`
//     edits:  [{id, kind, src, at, dyn, text, hide, dx, dy, k, c, w, n},   // changed stage items (kind: text | math | img)
//              {id, kind: 'shape', s, hide, dx, dy, sx, sy, ln, lw, n},      // … a shape, recognised by its look s; size, ends, line width: see shapes.js
//              {id, kind: 'gl', src: '3d', hide, dx, dy, n}],       // … the 3D model. Equal n = changed in one go
//     blocks: [{id, type, x, y, w, h, text, src, s, c, b, al, lw, from, until}]}}}   // stage items added on the web (lw: line width of a box or an arrow, 1 = normal); those of a page
//              // pasted from another deck (carry.js) may have fw (font weight), f (font), pics: {<step uid>: src} (a picture per step), own: 1 (came with the page)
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
  Object.entries(P).forEach(([id, pg]) => { const i = pg.of != null ? keys.indexOf(pg.of) : -1; if (i >= 0) all.set(id, {sc: scenes[i]}); else if (pg.steps) all.set(id, {pg}); });
  const out = []; let part;
  for (const key of pageOrder(scenes, D)) {
    if (!all.has(key)) continue;                                                                                     // a copy whose source is gone from scenes.js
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

// ---------- whole pages: move, delete, copy (the page overview). Narration belongs to its page, so it always goes along. ----------
const visible = (scenes, doc) => buildView(scenes, doc).map(v => v.key);
// puts `keys` (in the order they are shown) in front of page `before`; null = at the end. Returns false when nothing moves.
export function movePages(scenes, doc, keys, before) {
  const shown = visible(scenes, doc), move = shown.filter(k => keys.includes(k)); let i = before == null ? shown.length : shown.indexOf(before); if (i < 0 || !move.length) return false;
  while (i < shown.length && move.includes(shown[i])) i++;                                                            // in front of a page that moves itself: the next one that stays
  const rest = shown.filter(k => !move.includes(k)), at = i < shown.length ? rest.indexOf(shown[i]) : rest.length;
  if ([...rest.slice(0, at), ...move, ...rest.slice(at)].every((k, j) => k === shown[j])) return false;
  const order = pageOrder(scenes, doc).filter(k => !move.includes(k)), to = at < rest.length ? order.indexOf(rest[at]) : order.indexOf(rest[rest.length - 1]) + 1;
  order.splice(to, 0, ...move); doc.order = order; return true;
}
export function hidePages(doc, keys) { doc.scenes = doc.scenes || {}; for (const k of keys) (doc.scenes[k] = doc.scenes[k] || {}).hide = true; }
// what is copied is the page as it is now: later changes to the original do not reach it
export function clipPages(scenes, doc, keys) {
  return visible(scenes, doc).filter(k => keys.includes(k)).map(k => JSON.parse(JSON.stringify({page: ((doc || {}).pages || {})[k] || {of: k}, ed: ((doc || {}).scenes || {})[k] || null})));
}
// inserts copies behind page `after`; newId() makes a page key. Returns the keys of the new pages.
export function pastePages(scenes, doc, clip, after, newId) {
  const order = pageOrder(scenes, doc), ids = clip.map(() => newId()); order.splice(order.indexOf(after) + 1, 0, ...ids);
  doc.order = order; doc.pages = doc.pages || {}; doc.scenes = doc.scenes || {};
  clip.forEach((c, i) => { const {page, ed} = JSON.parse(JSON.stringify(c)); doc.pages[ids[i]] = page; if (ed) doc.scenes[ids[i]] = ed; });
  return ids;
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
// compact stage rows for single-shot AI / plain-text reading: strip styling noise, axis ticks, and rows already spoken
const cleanRow = r => r
  .replace(/\\textcolor\{[^}]+\}\{([^}]*)\}/g, '$1')
  .replace(/\\mathrm\{([^}]*)\}/g, '$1')
  .replace(/\\,/g, ' ')
  .replace(/[　\s]+/g, ' ')
  .replace(/\s*\|\s*/g, '|')
  .trim();
function dupNarr(row, narr) {
  if (/[$=≈≠≤≥<>÷×±%ρΛλμσΔτΩφ∇]|\d|T[₁₂]|D[₀]/.test(row)) return false;
  if (/[A-Za-z]{2,}/.test(row)) return narr.toLowerCase().includes(row.toLowerCase());
  const chars = [...row.replace(/[^\u4e00-\u9fff]/g, '')];
  if (!chars.length) return true;
  if (chars.length <= 3) return chars.every(ch => narr.includes(ch));
  let hit = 0, total = 0;
  for (let i = 0; i < chars.length - 1; i++) { total++; if (narr.includes(chars[i] + chars[i + 1])) hit++; }
  return total > 0 && hit / total >= 0.7;
}
function sceneCompact(s, steps) {
  const narr = steps.map(t => t.text || '').join(' ');
  const seen = new Set([cleanRow(s.title || '')]), stage = [], alts = [], links = [], linkSeen = new Set();
  for (const t of steps) {
    if (t.alt && !alts.includes(t.alt)) alts.push(t.alt);
    if (t.link && !linkSeen.has(t.link.href)) { linkSeen.add(t.link.href); links.push(t.link); }
    for (const raw of t.rows) {
      if (raw.startsWith('# ')) continue;
      const r = cleanRow(raw);
      if (!r || seen.has(r) || dupNarr(r, narr)) continue;
      seen.add(r); stage.push(r);
    }
  }
  return {stage, alts, links};
}
const PART_CHARS = 5500;
const TXT = {
  zh: {stage: '大屏', shot: '截图', stale: '（网页改过）', alt: '图示', sep: '｜', colon: '：', semi: '；',
    partHdr: (p, o) => `（第 ${p.part}/${p.total} 段：第 ${p.sceneFrom}–${p.sceneTo} 页，步 ${p.stepFrom}–${p.stepTo} / 共 ${o.pages} 步）`,
    rangeHdr: (a, b, o) => `（步 ${a}–${b} / 共 ${o.pages} 步）`,
    partEnd: (p, o) => `— 第 ${p.part}/${p.total} 段结束（步 ${p.stepFrom}–${p.stepTo} / 共 ${o.pages} 步） —`,
    rangeEnd: (a, b, o) => `— 本段结束（步 ${a}–${b} / 共 ${o.pages} 步） —`,
    allEnd: o => `— 全文结束（共 ${o.scenes.length} 页，${o.pages} 步） —`,
    badPart: (n, t) => `第 ${n} 段不存在，共 ${t} 段。`},
  en: {stage: 'Stage', shot: 'Screenshot', stale: ' (edited)', alt: 'Figure', sep: ' | ', colon: ': ', semi: '; ',
    partHdr: (p, o) => ` (Part ${p.part}/${p.total}: pages ${p.sceneFrom}–${p.sceneTo}, steps ${p.stepFrom}–${p.stepTo} of ${o.pages})`,
    rangeHdr: (a, b, o) => ` (steps ${a}–${b} of ${o.pages})`,
    partEnd: (p, o) => `— End of Part ${p.part}/${p.total} (steps ${p.stepFrom}–${p.stepTo} of ${o.pages}) —`,
    rangeEnd: (a, b, o) => `— End of range (steps ${a}–${b} of ${o.pages}) —`,
    allEnd: o => `— End of deck (${o.scenes.length} pages, ${o.pages} steps) —`,
    badPart: (n, t) => `Part ${n} does not exist (${t} parts total).`},
};
const txOf = o => TXT[o.lang] || TXT.en;
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
function sceneHtmlLines(s, steps, X) {
  const {stage, alts, links} = sceneCompact(s, steps);
  const body = steps.map(t => `[${t.page}]${esc(t.text)}`).join(' ');
  const extra = [
    stage.length ? `${X.stage}${X.colon}${stage.map(esc).join(X.semi)}` : '',
    alts.length ? `${X.alt}${X.colon}${alts.map(esc).join(X.semi)}` : '',
    ...links.map(l => `<a href="${esc(l.href)}">${esc(l.text)}</a>`),
  ].filter(Boolean);
  return [`<h2>${s.n}.${esc(s.title)}</h2>`, `<p>${body}${extra.length ? X.sep + extra.join(X.sep) : ''}</p>`];
}
function sceneMdLines(s, steps, X, shots) {
  const {stage, alts, links} = sceneCompact(s, steps);
  const body = steps.map(t => `[${t.page}]${t.text}`).join(' ');
  const extra = [
    stage.length ? `${X.stage}${X.colon}${stage.join(X.semi)}` : '',
    alts.length ? `${X.alt}${X.colon}${alts.join(X.semi)}` : '',
    ...links.map(l => `[${l.text}](${l.href})`),
    ...(shots ? steps.flatMap(t => [...t.imgs.map(h => `![](${h})`), ...(t.shot ? [`${X.shot} ${t.page}: ${t.shot}${s.edited ? X.stale : ''}`] : [])]) : []),
  ].filter(Boolean);
  return [`## ${s.n}.${s.title}`, `${body}${extra.length ? X.sep + extra.join(X.sep) : ''}`];
}
export function outlineParts(o, maxChars = PART_CHARS) {
  const X = txOf(o), groups = []; let cur = [], len = 0;
  for (const s of o.scenes) {
    const slen = sceneHtmlLines(s, s.steps, X).join('\n').length + 1;
    if (cur.length && len + slen > maxChars) { groups.push({scenes: cur, chars: len}); cur = []; len = 0; }
    cur.push(s); len += slen;
  }
  if (cur.length) groups.push({scenes: cur, chars: len});
  return groups.map((g, i) => ({
    part: i + 1, total: groups.length, chars: g.chars, scenes: g.scenes,
    sceneFrom: g.scenes[0].n, sceneTo: g.scenes[g.scenes.length - 1].n,
    stepFrom: g.scenes[0].steps[0].page, stepTo: g.scenes[g.scenes.length - 1].steps.at(-1).page,
  }));
}
function sliceOutline(o, {from = 1, to = Infinity, part = 0, maxChars = PART_CHARS} = {}) {
  const pNum = Number(part) || 0;
  if (pNum > 0) {
    const parts = outlineParts(o, maxChars), p = parts[pNum - 1];
    if (!p) return {bad: {n: pNum, total: parts.length}};
    return {scenes: p.scenes.map(s => ({s, st: s.steps})), partInfo: p, from: p.stepFrom, to: p.stepTo, isFirst: p.part === 1, isLast: p.part === p.total};
  }
  const f = Math.max(1, Number(from) || 1), t = Number(to) > 0 ? Math.min(Number(to), o.pages) : o.pages;
  const sliced = f > 1 || t < o.pages;
  const scenes = o.scenes.map(s => ({s, st: sliced ? s.steps.filter(x => x.page >= f && x.page <= t) : s.steps})).filter(x => x.st.length);
  return {scenes, partInfo: null, sliced, from: f, to: t, isFirst: f <= 1, isLast: t >= o.pages};
}
export function outlineMd(o, opts = {}) {
  const X = txOf(o), sl = sliceOutline(o, opts), shots = !!opts.shots;
  if (sl.bad) return `# ${o.h1 || o.title}\n${X.badPart(sl.bad.n, sl.bad.total)}`;
  const hdr = sl.partInfo ? X.partHdr(sl.partInfo, o) : sl.sliced ? X.rangeHdr(sl.from, sl.to, o) : '';
  const out = [`# ${o.h1 || o.title}${hdr}`];
  if (sl.isFirst && o.sub) out.push(o.sub);
  let part = null;
  for (const {s, st} of sl.scenes) {
    if (s.part !== part) { part = s.part; if (part) out.push(`*${part}*`); }
    out.push(...sceneMdLines(s, st, X, shots));
  }
  if (sl.isLast && o.end) out.push(o.end);
  out.push(sl.partInfo ? (sl.isLast ? X.allEnd(o) : X.partEnd(sl.partInfo, o)) : sl.sliced ? X.rangeEnd(sl.from, sl.to, o) : X.allEnd(o));
  return out.join('\n');
}
export function outlineHtml(o, opts = {}) {
  const X = txOf(o), sl = sliceOutline(o, opts);
  if (sl.bad) return `<h1>${esc(o.h1 || o.title)}</h1>\n<p>${esc(X.badPart(sl.bad.n, sl.bad.total))}</p>`;
  const hdr = sl.partInfo ? X.partHdr(sl.partInfo, o) : sl.sliced ? X.rangeHdr(sl.from, sl.to, o) : '';
  const out = [`<h1>${esc(o.h1 || o.title)}${esc(hdr)}</h1>`];
  if (sl.isFirst && o.sub) out.push(`<p>${esc(o.sub)}</p>`);
  let part = null;
  for (const {s, st} of sl.scenes) {
    if (s.part !== part) { part = s.part; if (part) out.push(`<p><em>${esc(part)}</em></p>`); }
    out.push(...sceneHtmlLines(s, st, X));
  }
  if (sl.isLast && o.end) out.push(`<p>${esc(o.end)}</p>`);
  out.push(`<p>${esc(sl.partInfo ? (sl.isLast ? X.allEnd(o) : X.partEnd(sl.partInfo, o)) : sl.sliced ? X.rangeEnd(sl.from, sl.to, o) : X.allEnd(o))}</p>`);
  return out.join('\n');
}
export function readerDocHtml(o, opts = {}) {
  const X = txOf(o), sl = sliceOutline(o, opts);
  const suffix = sl.partInfo ? X.partHdr(sl.partInfo, o) : sl.sliced ? X.rangeHdr(sl.from, sl.to, o) : '';
  return `<!doctype html><html lang="${o.lang === 'zh' ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc((o.h1 || o.title) + suffix)}</title><style>body{max-width:48em;margin:24px auto;padding:0 16px;font:16px/1.7 system-ui,sans-serif;color:#111}h1{font-size:1.35em}h2{font-size:1.05em;margin:1.2em 0 .3em}p{margin:.3em 0}</style></head><body><main>\n${outlineHtml(o, opts)}\n</main></body></html>`;
}
export function readerIndexHtml(o, origin, k) {
  const parts = outlineParts(o), qk = k ? `?k=${encodeURIComponent(k)}` : '', ek = k ? encodeURIComponent(k) : '';
  const pathUrls = parts.map(p => k ? `${origin}/r/${ek}/${p.part}` : `${origin}/p/${p.part}`);
  const queryUrls = parts.map(p => `${origin}/${qk ? qk + '&' : '?'}p=${p.part}`);
  const mdUrl = k ? `${origin}/r/${ek}/all.md` : `${origin}/content.md`;
  const rows = parts.map((p, i) => `<li><strong>第 ${p.part}/${p.total} 段</strong>（第 ${p.sceneFrom}–${p.sceneTo} 页，步 ${p.stepFrom}–${p.stepTo}，约 ${p.chars} 字）：<a href="${esc(pathUrls[i])}">${esc(pathUrls[i])}</a> <button type="button" data-copy="${esc(pathUrls[i])}">复制</button><div class="sc">${esc(p.scenes.map(s => `${s.n}.${s.title}`).join(' / '))}</div></li>`).join('\n');
  return `<!doctype html><html lang="${o.lang === 'zh' ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(o.h1 || o.title)} — AI 分段阅读</title><style>body{max-width:52em;margin:28px auto;padding:0 18px;font:16px/1.65 system-ui,sans-serif;color:#111}h1{font-size:1.4em;margin:0 0 8px}p{margin:8px 0}.bar{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}button,a.btn{padding:8px 14px;border:1px solid #222;border-radius:6px;background:#fff;color:#111;font:inherit;cursor:pointer;text-decoration:none}button:hover,a.btn:hover{background:#f3f4f6}button.pri{background:#111;color:#fff}button.pri:hover{background:#333}ol{padding-left:20px}li{margin:12px 0}.sc{color:#555;margin-top:4px}pre{background:#f6f7f9;padding:12px;border-radius:6px;overflow-x:auto;font-size:14px;line-height:1.5}</style></head><body><main>
<h1>${esc(o.h1 || o.title)}</h1>
<p>共 ${o.scenes.length} 页、${o.pages} 步，按页边界自动分为 ${parts.length} 段（每段约 5,000 字，无页面壳代码，方便网页版 AI 依次完整读取）。</p>
<div class="bar">
  <button type="button" class="pri" id="cPath">复制全部分段链接（纯路径，推荐）</button>
  <button type="button" id="cQuery">复制 ?p= 分段链接</button>
  <button type="button" id="cAll">复制全文纯文本</button>
  <a class="btn" href="${esc(mdUrl)}" download="report.md">下载 .md 文件</a>
</div>
<p>用法：把下面裸链接发给网页版 AI（每行一条，不要带 Markdown 括号），让它依次读取；如果该对话禁止直接抓取未收录外链，点「下载 .md 文件」直接上传给 AI 即可一次性读完。</p>
<pre id="urls">${esc(pathUrls.join('\n'))}</pre>
<ol>${rows}</ol>
</main><script>
const copy=async(t,b)=>{await navigator.clipboard.writeText(t);const s=b.textContent;b.textContent='已复制';setTimeout(()=>b.textContent=s,1400);};
document.getElementById('cPath').onclick=e=>copy(${JSON.stringify(pathUrls.join('\n'))},e.target);
document.getElementById('cQuery').onclick=e=>copy(${JSON.stringify(queryUrls.join('\n'))},e.target);
document.getElementById('cAll').onclick=async e=>{const r=await fetch(${JSON.stringify(mdUrl)});if(r.ok)await copy(await r.text(),e.target);};
document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>copy(b.dataset.copy,b));
</script></body></html>`;
}

// ---------- the changes of a document, one by one ----------
// recsOf(doc): every change of the document, id → {t, key, id, i, j}. t: i intro · o order · p page · h hidden page · n title ·
// s narration step · e changed stage item · b added stage item; j = its value, to tell whether it changed
export const idOf = (t, key, id = '') => [t, key, id].join('\u0001');
export const recsOf = d => {
  const M = new Map(), J = JSON.stringify, put = (t, key, id, v, i) => M.set(idOf(t, key, id), {t, key, id, i, j: J(v)});
  for (const k in d.intro || {}) put('i', '', k, d.intro[k]); if (d.order) put('o', '', '', d.order);
  for (const [k, p] of Object.entries(d.pages || {})) { put('p', k, '', p.of || ''); if (p.of == null) { put('n', k, '', p.title); (p.steps || []).forEach((s, i) => put('s', k, s.id, s.text, i)); } }
  for (const [k, e] of Object.entries(d.scenes || {})) {
    if (e.hide) put('h', k, '', 1); if (e.title != null) put('n', k, '', e.title);
    (e.steps || []).forEach(s => put('s', k, J(s.src), [s.text, s.hide], s.j)); (e.add || []).forEach(s => put('s', k, s.id, s.text));
    (e.edits || []).forEach(s => put('e', k, s.id, s)); (e.blocks || []).forEach(s => put('b', k, s.id, s));
  }
  return M;
};
// The pages (of `keys`, the pages shown) that have annotations: where the annotation document differs from the version it was made on
// (base = recsOf of that version). The opening counts for the first page, the end for the last; the order of the pages for none.
export function notedPages(base, note, keys) {
  const now = recsOf(note), T = note.trail || {}, out = new Set(), has = new Set(keys);
  const add = (id, r) => { const k = r.t === 'i' ? r.id === 'end' ? keys[keys.length - 1] : keys[0] : r.key === '*' ? (T[id] || [])[1] ?? keys[0] : r.key; if (r.t !== 'o' && has.has(k)) out.add(k); };
  for (const [id, r] of now) if (!base.has(id) || base.get(id).j !== r.j) add(id, r);
  for (const [id, r] of base) if (!now.has(id)) add(id, r);
  return out;
}

// ---------- the last round of changes, from the change history (newest entry first) ----------
// → {at, pages: Map(page key → 'new' | 'chg')}. Edits made on the page less than two hours apart are one round; a round of the AI
// assistant (by: 'note') stands alone. A page whose title was changed is recorded as one page gone and one new: that counts as changed.
const pairs = s => { const c = String(s || '').replace(/\s+/g, ''), m = new Set(); for (let i = 0; i + 1 < c.length; i++) m.add(c.slice(i, i + 2)); return m; };
const alike = (a, b) => { const x = pairs(a), y = pairs(b); let n = 0; for (const q of x) if (y.has(q)) n++; return x.size + y.size ? 2 * n / (x.size + y.size) : 0; };
export function lastRound(log) {
  const L = (log || []).filter(e => e.pages && e.pages.length), R = L.slice(0, 1); if (!R.length) return {at: 0, pages: new Map()};
  if (R[0].by !== 'note') for (const e of L.slice(1)) { if (e.by === 'note' || R[R.length - 1].at - e.at > 72e5) break; R.push(e); }
  const pages = new Map(), isNew = p => !p.before && p.beforeText === '', gone = p => !p.after && p.afterText === '';
  for (const e of R.reverse()) {
    const out = e.pages.filter(gone), left = new Set(out);
    for (const p of e.pages) {
      if (gone(p)) continue; let how = 'chg';
      if (isNew(p)) {
        const was = [...left].map(q => [Math.max(alike(q.beforeText, p.afterText), alike(q.title || q.key, p.title || p.key)), q]).sort((a, b) => b[0] - a[0])[0];
        if (was && was[0] >= .5) { left.delete(was[1]); if (pages.get(was[1].key) === 'new') how = 'new'; } else how = 'new';
      }
      if (pages.get(p.key) !== 'new') pages.set(p.key, how);
    }
    for (const p of out) pages.delete(p.key);
  }
  return {at: L[0].at, pages};
}
