// A running site, from the link that opens it (private site: https://…/?k=<VIEW_KEY>, with VIEWERS_EDIT="1").
// Without VIEWERS_EDIT, put the edit key into the environment variable SR_EDIT_KEY. Node ≥ 22.
import {open} from './chrome.mjs';

export function site(link) {
  if (!link) throw new Error('--url <link of the site> is missing');
  const u = new URL(link), k = u.searchParams.get('k'), key = process.env.SR_EDIT_KEY, head = key ? {authorization: 'Bearer ' + key} : {};
  const at = (p, q = {}) => { const x = new URL(p.replace(/^\//, ''), u.origin + '/'); if (k) x.searchParams.set('k', k); for (const [a, b] of Object.entries(q)) x.searchParams.set(a, b); return x; };
  const call = async (p, {q, method = 'GET', body, type = 'application/json'} = {}) => {
    const r = await fetch(at(p, q), {method, headers: {...head, ...(body ? {'content-type': type} : {})}, body});
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${await r.text()}`); return r.status === 204 ? null : r.json();
  };
  return {
    link: u.href, call,
    doc: rev => call('/api/doc', {q: rev ? {rev} : {}}),
    notes: () => call('/api/doc', {q: {layer: 'note'}}),
    saveNotes: (doc, base) => call('/api/doc', {q: {layer: 'note'}, method: 'PUT', body: JSON.stringify({base, doc})}),
    upload: async buf => 'api/asset/' + (await call('/api/asset', {method: 'POST', body: buf, type: 'image/webp'})).id,
    addLog: e => call('/api/log', {method: 'POST', body: JSON.stringify(e)}),
  };
}

// open the site in headless Chrome; pictures(keys, doc, {steps}) → {key: {title, text, data}} of every page (or of `keys`), as it
// looks at its end, with the edit document `doc` (default: what viewers see); text = title and narration. With steps: true also
// steps: [{uid, i, n, t, data}], one picture per narration step (讲解页; n = its number on the counter, t = its narration).
// Pictures and formulas load in the background, so it paints until two rounds in a row give the same pixels.
// share(a, b) → the part of the pixels that changed clearly; differ(a, b, most) → true if more than `most` did (default 0.3 %).
export async function browse(link) {
  const page = await open(link, {width: 1600, height: 900});
  await page.until('!!window.deck && !!window.deck.cur && !!window.deck.picture', 30000);
  const pictures = async (keys = null, doc = undefined, {steps = false} = {}) => {
    const js = `(() => { const d = ${doc === undefined ? 'null' : JSON.stringify(doc)}, K = ${JSON.stringify(keys)}, out = {};
      if (${steps} && deck.shots) {
        const o = deck.shots(d || undefined, K, 960);
        for (const k in o) { const S = o[k].steps.map(s => ({uid: s.uid, i: s.i, n: s.n, t: s.t, data: s.c ? s.c.toDataURL('image/webp', .85) : ''})); out[k] = {title: o[k].title, text: o[k].text, data: S.length ? S[S.length - 1].data : '', steps: S}; }
        return out;
      }
      const was = deck.doc; if (d) deck.setDoc(d, {dom: false});
      for (const v of deck.VIEW) { if (K && !K.includes(v.key)) continue; const c = deck.picture(v.key, 960); if (c) out[v.key] = {title: deck.T(v.title), text: [deck.T(v.title), ...v.steps.map(s => deck.T(s.txt))].join('\\n'), data: c.toDataURL('image/webp', .85)}; }
      if (d) deck.setDoc(was, {dom: false}); return out; })()`;
    const all = o => Object.values(o).flatMap(p => [p.data, ...(p.steps || []).map(s => s.data)]).join('|');
    let last = null;
    for (let i = 0; i < 6; i++) { const now = await page.evaluate(js); if (last && all(last) === all(now)) return now; last = now; await page.sleep(i ? 1500 : 3000); }
    return last;
  };
  // more than 0.3 % of the pixels changed by more than 40 levels: what a moving dot or a re-encoded picture does not reach
  const share = (a, b) => page.evaluate(`(async () => { const L = await Promise.all([${JSON.stringify(a)}, ${JSON.stringify(b)}].map(s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s; })));
    if (L[0].width !== L[1].width || L[0].height !== L[1].height) return 1; const D = L.map(i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; });
    let n = 0; for (let j = 0; j < D[0].length; j += 4) if (Math.abs(D[0][j] - D[1][j]) + Math.abs(D[0][j + 1] - D[1][j + 1]) + Math.abs(D[0][j + 2] - D[1][j + 2]) > 40) n++; return n / (D[0].length / 4); })()`);
  const differ = async (a, b, most = .003) => a !== b && await share(a, b) > most;
  return {page, pictures, differ, share, close: () => page.close()};
}
export const bytes = data => Buffer.from(data.split(',')[1], 'base64');
export const arg = (name, def = null) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
// the steps of one page that look different (stage picture or narration) between pictures x (before) and y (after) from
// pictures(…, {steps: true}): [[before step or null, after step or null]], in the order of the steps after. The clock stands still
// in these pictures, so a thin arrow (0.02 % of the pixels) is enough; a page that draws something random each time is painted
// once more with again() → pictures of that page, and only a change well above its own noise counts. What a
// scene draws at random when it is loaded cannot be told from a change: give such a scene a fixed seed (see docs/GUIDE.md).
export async function stepDiff(b, x, y, again = null) {
  const A = x && x.steps || [], B = y && y.steps || [], ua = new Map(A.map(s => [s.uid, s])), ub = new Set(B.map(s => s.uid)), out = []; let y2;
  for (const s of B) {
    const q = ua.get(s.uid); if (q && q.t === s.t && q.data === s.data) continue;
    if (q && q.t === s.t) {
      const d = await b.share(q.data, s.data); if (d <= .0002) continue;
      if (again && y2 === undefined) y2 = await again().catch(() => null);
      const s2 = y2 && y2.steps.find(t => t.uid === s.uid), noise = s2 && s2.data !== s.data ? await b.share(s.data, s2.data) : 0;
      if (noise && d <= noise * 2 + .003) continue;
    }
    out.push([q || null, s]);
  }
  for (const q of A) if (!ub.has(q.uid)) out.push([q, null]);
  return out;
}
