// Writes the parts of a .pptx file (PresentationML) as strings. No DOM: pptx.js builds the slides, tools/test.mjs checks this file in Node.
// The animation XML is what PowerPoint 2016 itself writes for the same effects.
//   deck  = {title, lang, bg, ink, dark, slides, media: [{name, data}]}
//   slide = {title, nodes, clicks: [[effect, …], …], notes: [paragraph, …]}      // clicks[0] runs by itself when the slide opens, the others on a click each
//   node  = {id, k: 'text' | 'path' | 'math' | 'pic' | 'video' | 'group', name, alt?, box: [x0, y0, x1, y1], …}
//   effect = {id, do: 'in' | 'out' | 'move' | 'play', fx: 'fade' | 'wipe' | 'cut', side, delay, dur, path: [[dx, dy], …]}      // ms, stage units
// Lengths are stage units: 1920 × 1080 on a slide of 13.33 × 7.5 inches, so 1 unit = 6350 EMU = 0.5 pt.
const U = 6350, E = v => Math.round(v * U), NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/', CT = 'application/vnd.openxmlformats-officedocument.';
export const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const pct = v => Math.round(Math.max(0, Math.min(1, v)) * 1e5);
const solid = (c, a = 1) => `<a:solidFill><a:srgbClr val="${c}">${a < .995 ? `<a:alpha val="${pct(a)}"/>` : ''}</a:srgbClr></a:solidFill>`;
const xfrm = (b, o = {}) => `<a:xfrm${o.rot ? ` rot="${Math.round(((o.rot * 180 / Math.PI) % 360 + 360) % 360 * 6e4)}"` : ''}${o.flipV ? ' flipV="1"' : ''}><a:off x="${E(b[0])}" y="${E(b[1])}"/><a:ext cx="${Math.max(0, E(b[2]) - E(b[0]))}" cy="${Math.max(0, E(b[3]) - E(b[1]))}"/>${o.kids ? `<a:chOff x="${E(b[0])}" y="${E(b[1])}"/><a:chExt cx="${E(b[2]) - E(b[0])}" cy="${E(b[3]) - E(b[1])}"/>` : ''}</a:xfrm>`;
const nv = (n, extra = '') => `<p:cNvPr id="${n.id}" name="${esc(n.name)}"${n.alt ? ` descr="${esc(n.alt)}"` : ''}>${extra}</p:cNvPr>`;

// ---------- shapes ----------
const CAP = {round: 'rnd', square: 'sq', butt: 'flat'}, JOIN = {round: '<a:round/>', bevel: '<a:bevel/>', miter: '<a:miter lim="800000"/>'};
function outline(l, a) {
  if (!l) return '<a:ln><a:noFill/></a:ln>';
  const D = l.dash.length % 2 ? [...l.dash, ...l.dash] : l.dash, w = Math.max(l.w, .1), dash = D.some(v => v > 0) ? `<a:custDash>${Array.from({length: D.length / 2}, (_, i) => `<a:ds d="${Math.round(D[2 * i] / w * 1e5)}" sp="${Math.round(D[2 * i + 1] / w * 1e5)}"/>`).join('')}</a:custDash>` : '';
  return `<a:ln w="${Math.max(1, E(w))}" cap="${CAP[l.cap] || 'flat'}">${solid(l.c, l.a * a)}${dash}${JOIN[l.join] || JOIN.miter}</a:ln>`;
}
// signed area of a closed line: tells holes (the other way round) from areas that only overlap
const turn = P => { let s = 0; for (let i = 0; i < P.length; i++) { const [a, b] = P[i], [c, d] = P[(i + 1) % P.length]; s += a * d - c * b; } return Math.sign(s); };
// segments → one <a:path> per area. PowerPoint fills a path even-odd; a canvas fills non-zero, so areas that overlap get a path each.
function paths(S, b, {fill, line, rule}) {
  const subs = []; for (const s of S) { if (s[0] === 'M' || !subs.length) subs.push([]); subs[subs.length - 1].push(s); }
  const ends = q => q.filter(s => s[0] !== 'Z').map(s => s.slice(-2)); let sets = [subs];
  if (fill && rule !== 'evenodd' && subs.length > 1) { const T = subs.map(q => turn(ends(q))); if (T.every(t => t === T[0])) sets = subs.map(q => [q]); }
  const x0 = b[0], y0 = b[1], pt = (x, y) => `<a:pt x="${E(x - x0)}" y="${E(y - y0)}"/>`, size = `w="${Math.max(1, E(b[2]) - E(b[0]))}" h="${Math.max(1, E(b[3]) - E(b[1]))}"`;
  const one = q => q.map(([c, ...v]) => c === 'M' ? `<a:moveTo>${pt(...v)}</a:moveTo>` : c === 'L' ? `<a:lnTo>${pt(...v)}</a:lnTo>` : c === 'C' ? `<a:cubicBezTo>${pt(v[0], v[1])}${pt(v[2], v[3])}${pt(v[4], v[5])}</a:cubicBezTo>` : '<a:close/>').join('');
  return sets.map(q => `<a:path ${size}${fill ? '' : ' fill="none"'}${line ? '' : ' stroke="0"'}>${q.map(one).join('')}</a:path>`).join('');
}
const cust = p => `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${p}</a:pathLst></a:custGeom>`, prst = (k, av = '') => `<a:prstGeom prst="${k}"><a:avLst>${av}</a:avLst></a:prstGeom>`;
function pathSp(n) {
  let b = n.box, geo, o = {}; const {prim: q, S, fill, line} = n, a = n.a;
  if (q) { b = [q.x, q.y, q.x + q.w, q.y + q.h]; geo = q.k === 'round' ? prst('roundRect', `<a:gd name="adj" fmla="val ${Math.round(Math.min(.5, q.r / Math.max(.01, Math.min(q.w, q.h))) * 1e5)}"/>`) : prst(q.k); }
  else if (S.length === 2 && S[1][0] === 'L') { geo = prst('line'); o.flipV = (S[1][1] - S[0][1]) * (S[1][2] - S[0][2]) < 0; }
  else { b = [b[0], b[1], Math.max(b[2], b[0] + .2), Math.max(b[3], b[1] + .2)]; geo = cust(paths(S, b, n)); }
  return `<p:sp><p:nvSpPr>${nv(n)}<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(b, o)}${geo}${fill ? solid(fill.c, fill.a * a) : '<a:noFill/>'}${outline(line, a)}</p:spPr></p:sp>`;
}
const GENERIC = /^(system-ui|ui-.*|-apple-system|BlinkMacSystemFont|sans-serif|serif|monospace|cursive|fantasy|math|PingFang.*|Hiragino.*|Helvetica Neue|Noto.*|Source Han.*)$/i, CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
export const face = fam => {                                                    // CSS font list → [Latin font, East Asian font] that exist where PowerPoint runs
  const L = fam.split(',').map(s => s.trim().replace(/^["']|["']$/g, '')), own = L.find(f => !GENERIC.test(f)), mono = L.some(f => /mono/i.test(f)), serif = L.includes('serif');
  const lat = own || (mono ? 'Consolas' : serif ? 'Times New Roman' : 'Microsoft YaHei'); return [lat, /YaHei|SimSun|SimHei|KaiTi|FangSong|DengXian|宋|黑|楷/i.test(lat) ? lat : serif && !own ? 'SimSun' : 'Microsoft YaHei'];
};
export const BASE = .8;                                                         // PowerPoint puts the baseline at this part of an exact line height, whatever the font
function textSp(n) {
  const L = n.lead || n.size * 1.2, w = n.w, h = L * n.lines.length, x = n.al === 'ctr' ? -w / 2 : n.al === 'r' ? -w : 0, y = -BASE * L, c = Math.cos(n.rot || 0), s = Math.sin(n.rot || 0), u = x + w / 2, v = y + h / 2, cx = n.ax + u * c - v * s, cy = n.ay + u * s + v * c;
  const [lat, ea] = face(n.fam), props = t => `lang="${CJK.test(t) ? 'zh-CN' : 'en-US'}" altLang="${CJK.test(t) ? 'en-US' : 'zh-CN'}" sz="${Math.max(100, Math.round(n.size * 50))}" b="${n.bold ? 1 : 0}" i="${n.it ? 1 : 0}" dirty="0"`, look = `${solid(n.c, n.ca * n.a)}<a:latin typeface="${esc(lat)}"/><a:ea typeface="${esc(ea)}"/><a:cs typeface="${esc(lat)}"/>`;
  const para = t => `<a:p><a:pPr marL="0" indent="0" algn="${n.al}"><a:lnSpc><a:spcPts val="${Math.round(L * 50)}"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft><a:buNone/></a:pPr>${t.split(/([\u2018\u2019\u201c\u201d]+)/).filter(Boolean).map(r => `<a:r><a:rPr ${props(r)}>${look}</a:rPr><a:t>${esc(r)}</a:t></a:r>`).join('')}</a:p>`;                       // curly quotes in a Chinese run would be set as wide as a character
  return `<p:sp><p:nvSpPr>${nv(n)}<p:cNvSpPr${n.title ? '><a:spLocks noGrp="1"/></p:cNvSpPr>' : ' txBox="1"/>'}<p:nvPr>${n.title ? '<p:ph type="title"/>' : ''}</p:nvPr></p:nvSpPr><p:spPr>${xfrm([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], {rot: n.rot})}${prst('rect')}<a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${n.lines.map(para).join('')}</p:txBody></p:sp>`;
}
const group = (n, inner) => `<p:grpSp><p:nvGrpSpPr>${nv(n)}<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>${xfrm(n.box, {kids: true})}</p:grpSpPr>${inner}</p:grpSp>`;
// a formula: one vector shape per colour, parts = [{c, a, glyphs: [segments, …], box}]; its LaTeX is the alternative text
function mathSp(n, rel, next) {
  const one = (q, id, alt) => `<p:sp><p:nvSpPr>${nv({id, name: n.name, alt})}<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(q.box)}${cust(q.glyphs.map(S => paths(S, q.box, {fill: true, rule: 'evenodd'})).join(''))}${solid(q.c, q.a * n.a)}<a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
  return n.parts.length === 1 ? one(n.parts[0], n.id, n.alt) : group(n, n.parts.map(q => one(q, next())).join(''));
}
function picSp(n, rel) {
  const [x, y, w, h] = n.crop || [0, 0, 1, 1], cut = w < .9995 || h < .9995 ? `<a:srcRect l="${pct(x)}" t="${pct(y)}" r="${pct(1 - x - w)}" b="${pct(1 - y - h)}"/>` : '', film = n.k === 'video';
  const media = film ? `<a:videoFile r:link="${rel('video', n.video)}"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="${rel('media', n.video)}"/></p:ext></p:extLst>` : '';
  return `<p:pic><p:nvPicPr>${nv(n)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr>${media}</p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${rel('image', n.media)}">${n.a < .995 ? `<a:alphaModFix amt="${pct(n.a)}"/>` : ''}</a:blip>${cut}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(n.box)}${prst('rect')}</p:spPr></p:pic>`;
}
const draw = (n, rel, next) => n.k === 'text' ? textSp(n) : n.k === 'path' ? pathSp(n) : n.k === 'math' ? mathSp(n, rel, next) : n.k === 'group' ? group(n, n.kids.map(q => draw(q, rel, next)).join('')) : picSp(n, rel);

// ---------- animations ----------
const SIDE = {left: 8, right: 2, up: 1, down: 4};                              // wipe: the side it starts from
export function timing(clicks, nodes) {
  const by = new Map(nodes.map(n => [n.id, n])), grp = new Map(), bld = [], films = []; let id = 2; const cond = d => `<p:stCondLst><p:cond delay="${d}"/></p:stCondLst>`, ctn = a => `<p:cTn id="${++id}" ${a}`;
  if (!clicks.some(c => c.length)) return '';
  const effect = (e, type) => {
    const n = by.get(e.id), tgt = `<p:tgtEl><p:spTgt spid="${e.id}"/></p:tgtEl>`, vis = (v, d) => `<p:set><p:cBhvr>${ctn('dur="1" fill="hold">')}${cond(d)}</p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${v}"/></p:to></p:set>`, dur = Math.max(1, Math.round(e.dur || 1)), delay = Math.round(e.delay || 0);
    let g = ''; if (n && (n.k === 'text' || n.k === 'path' || (n.k === 'math' && n.parts.length === 1)) && e.do !== 'play') { const k = grp.get(e.id) || 0; grp.set(e.id, k + 1); g = ` grpId="${k}"`; bld.push(`<p:bldP spid="${e.id}" grpId="${k}"${n.k === 'text' ? '' : ' animBg="1"'}/>`); }
    const head = (preset, cls, sub, more = '') => `<p:par>${ctn(`presetID="${preset}" presetClass="${cls}" presetSubtype="${sub}"${more} fill="hold"${g} nodeType="${type}">`)}${cond(delay)}<p:childTnLst>`, tail = '</p:childTnLst></p:cTn></p:par>';
    const filter = (way, f) => `<p:animEffect transition="${way}" filter="${f}"><p:cBhvr>${ctn(`dur="${dur}"/>`)}${tgt}</p:cBhvr></p:animEffect>`, wipe = e.fx === 'wipe', p = e.fx === 'cut' ? 1 : wipe ? 22 : 10, sub = wipe ? SIDE[e.side] : 0, f = wipe ? `wipe(${e.side})` : 'fade';
    if (e.do === 'in') return head(p, 'entr', sub) + vis('visible', 0) + (p === 1 ? '' : filter('in', f)) + tail;
    if (e.do === 'out') return head(p, 'exit', sub) + (p === 1 ? vis('hidden', 0) : filter('out', f) + vis('hidden', dur - 1)) + tail;
    if (e.do === 'play') { films.push(e.id); return head(1, 'mediacall', 0) + `<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr>${ctn(`dur="${dur}" fill="hold"/>`)}${tgt}</p:cBhvr></p:cmd>` + tail; }
    const at = ([x, y]) => `${+(x / 1920).toFixed(5)} ${+(y / 1080).toFixed(5)}`;
    return head(0, 'path', 0, ' accel="25000" decel="25000"') + `<p:animMotion origin="layout" path="M ${e.path.map(at).join(' L ')}" pathEditMode="relative" ptsTypes="${'A'.repeat(e.path.length)}"><p:cBhvr>${ctn(`dur="${dur}" fill="hold"/>`)}${tgt}<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion>` + tail;
  };
  const steps = clicks.map((C, i) => !C.length ? '' : `<p:par>${ctn('fill="hold">')}<p:stCondLst><p:cond delay="indefinite"/>${i ? '' : '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>'}</p:stCondLst><p:childTnLst><p:par>${ctn('fill="hold">')}${cond(0)}<p:childTnLst>${C.map((e, j) => effect(e, j ? 'withEffect' : i ? 'clickEffect' : 'withEffect')).join('')}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`).join('');
  const video = [...new Set(films)].map(s => `<p:video><p:cMediaNode vol="80000">${ctn('fill="hold" display="0">')}${cond('indefinite')}</p:cTn><p:tgtEl><p:spTgt spid="${s}"/></p:tgtEl></p:cMediaNode></p:video>`).join('');
  const turnPage = (tag, evt) => `<p:${tag}><p:cond evt="${evt}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:${tag}>`;
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${steps}</p:childTnLst></p:cTn>${turnPage('prevCondLst', 'onPrev')}${turnPage('nextCondLst', 'onNext')}</p:seq>${video}</p:childTnLst></p:cTn></p:par></p:tnLst>${bld.length ? `<p:bldLst>${bld.join('')}</p:bldLst>` : ''}</p:timing>`;
}

// ---------- the package ----------
const TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>', MAP = '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>';
const ph = (id, name, type, body, box = '', attr = '') => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"${type === 'sldImg' ? ' noRot="1" noChangeAspect="1"' : ''}/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${attr}/></p:nvPr></p:nvSpPr><p:spPr>${box}</p:spPr>${body}</p:sp>`;
const at = (x, y, w, h) => `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`, body = (p, props = '<a:bodyPr/>', list = '<a:lstStyle/>') => `<p:txBody>${props}${list}${p}</p:txBody>`;
const NUM = `<a:p><a:fld id="{5B7A556F-6F53-4547-A67B-566CB2143309}" type="slidenum"><a:rPr lang="zh-CN"/><a:t>‹#›</a:t></a:fld></a:p>`;
const lvl = (n, sz, more = '') => `<a:lvl${n}pPr marL="0" indent="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">${more}<a:defRPr sz="${sz}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`;
const LEVELS = (sz, more) => Array.from({length: 9}, (_, i) => lvl(i + 1, sz, more)).join('');
const rels = L => HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${L.map(([id, type, to]) => `<Relationship Id="${id}" Type="${/^http/.test(type) ? type : REL + type}" Target="${to}"/>`).join('')}</Relationships>`;
const theme = (ink, bg) => { const font = '<a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/>', f = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', ln = `<a:ln w="9525" cap="flat" cmpd="sng" algn="ctr">${f}<a:prstDash val="solid"/></a:ln>`, fx = '<a:effectStyle><a:effectLst/></a:effectStyle>', c = (n, v) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  return HEAD + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Scroll Remote"><a:themeElements><a:clrScheme name="Scroll Remote">${c('dk1', ink)}${c('lt1', bg)}${c('dk2', '44546A')}${c('lt2', 'E7E6E6')}${c('accent1', '1B5FC1')}${c('accent2', 'C0271D')}${c('accent3', '15803D')}${c('accent4', 'F2C14E')}${c('accent5', '7CC4FF')}${c('accent6', 'FF8A7A')}${c('hlink', '1B5FC1')}${c('folHlink', '954F72')}</a:clrScheme><a:fontScheme name="Scroll Remote"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${f.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${ln.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${fx.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${f.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`; };

// → {path in the package: string | Uint8Array}
export function pack(deck) {
  const out = {}, N = deck.slides.length, clrMap = 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"', now = new Date().toISOString().replace(/\.\d+Z/, 'Z');
  deck.slides.forEach((s, i) => {
    const R = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'notesSlide', `../notesSlides/notesSlide${i + 1}.xml`]], got = new Map(); let top = Math.max(1, ...s.nodes.flatMap(n => [n.id, ...(n.kids || []).map(q => q.id)]));
    const rel = (type, file) => { const k = type + file; if (!got.has(k)) { got.set(k, 'rId' + (R.length + 1)); R.push([got.get(k), type === 'media' ? 'http://schemas.microsoft.com/office/2007/relationships/media' : type, '../media/' + file]); } return got.get(k); }, next = () => ++top;
    const shapes = s.nodes.map(n => draw(n, rel, next)).join('');
    out[`ppt/slides/slide${i + 1}.xml`] = HEAD + `<p:sld ${NS}><p:cSld name="${esc(s.title)}"><p:spTree>${TREE}${shapes}</p:spTree></p:cSld>${MAP}<p:transition spd="med"><p:fade/></p:transition>${timing(s.clicks, s.nodes)}</p:sld>`;
    out[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels(R);
    const run = t => `<a:p>${t ? `<a:r><a:rPr lang="${CJK.test(t) ? 'zh-CN' : 'en-US'}"${/^【.*】$|^\[.*\]$/.test(t) ? ' b="1"' : ''} dirty="0"/><a:t>${esc(t)}</a:t></a:r>` : ''}</a:p>`;
    out[`ppt/notesSlides/notesSlide${i + 1}.xml`] = HEAD + `<p:notes ${NS}><p:cSld><p:spTree>${TREE}${ph(2, 'Slide', 'sldImg', '')}${ph(3, 'Notes', 'body', body((s.notes.length ? s.notes : ['']).map(run).join('')), '', ' idx="1"')}</p:spTree></p:cSld>${MAP}</p:notes>`;
    out[`ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`] = rels([['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'], ['rId2', 'slide', `../slides/slide${i + 1}.xml`]]);
  });
  const text = (id, box, anchor) => ph(id, 'Title', 'title', body('<a:p><a:r><a:rPr lang="en-US"/><a:t>Title</a:t></a:r></a:p>', box ? `<a:bodyPr vert="horz" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr>` : '<a:bodyPr/>'), box), num = (id, box) => ph(id, 'Slide number', 'sldNum', body(NUM, box ? '<a:bodyPr vert="horz" anchor="ctr"/>' : '<a:bodyPr/>', box ? '<a:lstStyle><a:lvl1pPr algn="r"><a:defRPr sz="1900"/></a:lvl1pPr></a:lstStyle>' : '<a:lstStyle/>'), box, ' sz="quarter" idx="12"');
  out['ppt/slideMasters/slideMaster1.xml'] = HEAD + `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr>${solid(deck.bg)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}${text(2, at(E(100), E(50), E(1720), E(90)), 'ctr')}${num(3, at(E(1500), E(990), E(360), E(60)))}</p:spTree></p:cSld><p:clrMap ${clrMap}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle>${lvl(1, 3000)}</p:titleStyle><p:bodyStyle>${LEVELS(1900, '<a:buNone/>')}</p:bodyStyle><p:otherStyle>${LEVELS(1900)}</p:otherStyle></p:txStyles></p:sldMaster>`;
  out['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]);
  out['ppt/slideLayouts/slideLayout1.xml'] = HEAD + `<p:sldLayout ${NS} type="titleOnly" preserve="1"><p:cSld name="Stage"><p:spTree>${TREE}${text(2, '')}${num(3, '')}</p:spTree></p:cSld>${MAP}</p:sldLayout>`;
  out['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]);
  out['ppt/notesMasters/notesMaster1.xml'] = HEAD + `<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr>${solid('FFFFFF')}<a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}${ph(2, 'Slide', 'sldImg', '', at(685800, 1143000, 5486400, 3086100) + '<a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln>', ' idx="2"')}${ph(3, 'Notes', 'body', body('<a:p><a:r><a:rPr lang="en-US"/><a:t>Notes</a:t></a:r></a:p>'), at(685800, 4400550, 5486400, 3600450), ' sz="quarter" idx="3"')}</p:spTree></p:cSld><p:clrMap ${clrMap}/><p:notesStyle>${LEVELS(1400)}</p:notesStyle></p:notesMaster>`;
  out['ppt/notesMasters/_rels/notesMaster1.xml.rels'] = rels([['rId1', 'theme', '../theme/theme2.xml']]);
  out['ppt/theme/theme1.xml'] = theme(deck.ink, deck.bg); out['ppt/theme/theme2.xml'] = theme('000000', 'FFFFFF');
  out['ppt/presentation.xml'] = HEAD + `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${deck.slides.map((s, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 7}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle>${LEVELS(1800)}</p:defaultTextStyle></p:presentation>`;
  out['ppt/_rels/presentation.xml.rels'] = rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'notesMaster', 'notesMasters/notesMaster1.xml'], ['rId3', 'theme', 'theme/theme1.xml'], ['rId4', 'presProps', 'presProps.xml'], ['rId5', 'viewProps', 'viewProps.xml'], ['rId6', 'tableStyles', 'tableStyles.xml'], ...deck.slides.map((s, i) => [`rId${i + 7}`, 'slide', `slides/slide${i + 1}.xml`])]);
  /* no player buttons over the films */ out['ppt/presProps.xml'] = HEAD + `<p:presentationPr ${NS}><p:showPr showNarration="1"><p:present/><p:sldAll/><p:extLst><p:ext uri="{2FDB2607-1784-4EEB-B798-7EB5836EED8A}"><p14:showMediaCtrls xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" val="0"/></p:ext></p:extLst></p:showPr></p:presentationPr>`; out['ppt/viewProps.xml'] = HEAD + `<p:viewPr ${NS}/>`; out['ppt/tableStyles.xml'] = HEAD + '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>';
  out['docProps/core.xml'] = HEAD + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(deck.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  out['docProps/app.xml'] = HEAD + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Scroll Remote</Application><Slides>${N}</Slides><Notes>${N}</Notes></Properties>`;
  out['_rels/.rels'] = rels([['rId1', 'officeDocument', 'ppt/presentation.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'], ['rId3', 'extended-properties', 'docProps/app.xml']]);
  const over = (p, t) => `<Override PartName="/${p}" ContentType="${t}"/>`, pml = CT + 'presentationml.', ext = {png: 'image/png', jpg: 'image/jpeg', mp4: 'video/mp4'};
  out['[Content_Types].xml'] = HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Object.entries(ext).map(([e, t]) => `<Default Extension="${e}" ContentType="${t}"/>`).join('')}${over('ppt/presentation.xml', pml + 'presentation.main+xml')}${over('ppt/slideMasters/slideMaster1.xml', pml + 'slideMaster+xml')}${over('ppt/slideLayouts/slideLayout1.xml', pml + 'slideLayout+xml')}${over('ppt/notesMasters/notesMaster1.xml', pml + 'notesMaster+xml')}${over('ppt/theme/theme1.xml', CT + 'theme+xml')}${over('ppt/theme/theme2.xml', CT + 'theme+xml')}${over('ppt/presProps.xml', pml + 'presProps+xml')}${over('ppt/viewProps.xml', pml + 'viewProps+xml')}${over('ppt/tableStyles.xml', pml + 'tableStyles+xml')}${over('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml')}${over('docProps/app.xml', CT + 'extended-properties+xml')}${deck.slides.map((s, i) => over(`ppt/slides/slide${i + 1}.xml`, pml + 'slide+xml') + over(`ppt/notesSlides/notesSlide${i + 1}.xml`, pml + 'notesSlide+xml')).join('')}</Types>`;
  for (const m of deck.media) out['ppt/media/' + m.name] = m.data;
  return out;
}

// ---------- speaker notes ----------
const GREEK = {alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', approx: '≈', times: '×', cdot: '·', le: '≤', leq: '≤', ge: '≥', geq: '≥', neq: '≠', ne: '≠', propto: '∝', pm: '±', infty: '∞', partial: '∂', nabla: '∇', to: '→', ll: '≪', gg: '≫', sim: '∼', int: '∫', sum: '∑', degree: '°'};
export const plain = s => String(s).replace(/\\\((.*?)\\\)/gs, (m, t) => {          // \( … \) in the narration, readable as text
  for (let i = 0; i < 4; i++) t = t.replace(/\\(?:mathrm|text|mathbf|mathit|operatorname|bar|hat|vec)\{([^{}]*)\}/g, '$1').replace(/\\textcolor\{[^{}]*\}\{([^{}]*)\}/g, '$1').replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replace(/\\sqrt\{([^{}]*)\}/g, '√($1)').replace(/([_^])\{([^{}]*)\}/g, '$1$2');
  return t.replace(/\\([A-Za-z]+)/g, (m, w) => GREEK[w] ?? w).replace(/\\[,;:! ]/g, ' ').replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();
});
// texts[i] = narration of step i; has[i] = step i has a click of its own (steps that change nothing on the stage have none)
export function notesOf(texts, has, last, lang) {
  const X = lang === 'zh' ? {step: '【点击：下一步】', page: '【点击：下一页】', same: '【画面不变，接着讲】', end: '【全部讲完】'} : {step: '[Click: next step]', page: '[Click: next page]', same: '[Same picture, go on]', end: '[End of the talk]'}, out = [];
  texts.forEach((t, i) => { out.push(...plain(t).split('\n'), i === texts.length - 1 ? last ? X.end : X.page : has[i + 1] ? X.step : X.same); });
  return out;
}
