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

// open the site in headless Chrome; pictures(keys, doc) → {key: {title, text, data}} of every page (or of `keys`), as it looks at
// its end, with the edit document `doc` (default: what viewers see); text = title and narration. Pictures and formulas load in the
// background, so it paints until two rounds in a row give the same pixels. differ(a, b) → true if two pictures look different.
export async function browse(link) {
  const page = await open(link, {width: 1600, height: 900});
  await page.until('!!window.deck && !!window.deck.cur && !!window.deck.picture', 30000);
  const pictures = async (keys = null, doc = undefined) => {
    const js = `(() => { const d = ${doc === undefined ? 'null' : JSON.stringify(doc)}; const was = deck.doc; if (d) deck.setDoc(d, {dom: false});
      const out = {}; for (const v of deck.VIEW) { if (${JSON.stringify(keys)} && !${JSON.stringify(keys)}.includes(v.key)) continue; const c = deck.picture(v.key, 960); if (c) out[v.key] = {title: deck.T(v.title), text: [deck.T(v.title), ...v.steps.map(s => deck.T(s.txt))].join('\\n'), data: c.toDataURL('image/webp', .85)}; }
      if (d) deck.setDoc(was, {dom: false}); return out; })()`;
    let last = null;
    for (let i = 0; i < 6; i++) { const now = await page.evaluate(js); if (last && Object.keys(now).every(k => last[k] && last[k].data === now[k].data)) return now; last = now; await page.sleep(i ? 1500 : 3000); }
    return last;
  };
  // more than 0.3 % of the pixels changed by more than 40 levels: what a moving dot or a re-encoded picture does not reach
  const differ = (a, b) => page.evaluate(`(async () => { const L = await Promise.all([${JSON.stringify(a)}, ${JSON.stringify(b)}].map(s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s; })));
    if (L[0].width !== L[1].width || L[0].height !== L[1].height) return true; const D = L.map(i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; });
    let n = 0; for (let j = 0; j < D[0].length; j += 4) if (Math.abs(D[0][j] - D[1][j]) + Math.abs(D[0][j + 1] - D[1][j + 1]) + Math.abs(D[0][j + 2] - D[1][j + 2]) > 40) n++; return n / (D[0].length / 4) > .003; })()`);
  return {page, pictures, differ, close: () => page.close()};
}
export const bytes = data => Buffer.from(data.split(',')[1], 'base64');
export const arg = (name, def = null) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
