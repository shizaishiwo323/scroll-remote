// Edits made on the web: loading and saving the edit document (see doc.js), and the "Edit" button.
// With the Worker the document lives in a Durable Object and saving needs the edit key: open the page once with
// #edit=<EDIT_KEY>; the key is then kept in this browser (the part after # is never sent to a server by the browser).
// With VIEWERS_EDIT="1" the link that opens a private site (?k=…) is enough and everyone who has it sees the button.
// Without the Worker (python -m http.server) edits stay in this browser; "Export" gives doc.json, which a static
// site picks up when it is placed next to index.html. The editor itself (editor.js) is only loaded when it is opened.
// "Annotate" (Worker only) opens the same editor on a second document, the annotations: what is done there is never shown to
// viewers; it tells the AI assistant what to change (tools/notes.mjs reads it, and clears it once the changes are made).
const ls = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch (e) { return false; } }};
const isLocal = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
let server = false, open = false, KEY = null;                                       // open = the Worker lets this visitor edit without an edit key
const head = () => KEY ? {authorization: 'Bearer ' + KEY} : {};

export async function loadDoc(rev) {
  const el = document.getElementById('sr-doc');                                  // the Worker puts the document into the page
  if (el && !rev) { server = true; open = 'edit' in el.dataset; try { return JSON.parse(el.textContent); } catch (e) { return null; } }
  const r = await fetch('/api/doc', {cache: 'no-store'}).catch(() => null);
  if (r && r.ok && r.headers.get('x-doc')) { server = true; return r.json(); }
  if (isLocal) { const d = ls.get('sr-doc'); if (d) try { return JSON.parse(d); } catch (e) {} }
  return fetch('./doc.json', {cache: 'no-store'}).then(q => q.ok ? q.json() : null).catch(() => null);
}

const store = layer => {                                                          // layer 'note' = the annotations
  const q = (s = '') => { const p = new URLSearchParams(s); if (layer) p.set('layer', layer); const t = p.toString(); return t ? '?' + t : ''; };
  return {
    local: false, ls, note: layer === 'note',
    async save(doc, base, {sid, bye} = {}) {                                      // equal sid = one version; bye = the page may be closing (browsers allow 64 kB then)
      const body = JSON.stringify({base, sid, doc}), r = await fetch('/api/doc' + q(), {method: 'PUT', headers: {...head(), 'content-type': 'application/json'}, body, keepalive: !!bye && new Blob([body]).size < 6e4});
      if (r.status === 409) return {conflict: true}; if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json();
    },
    history: () => fetch('/api/history' + q(), {headers: head(), cache: 'no-store'}).then(r => r.ok ? r.json() : []),
    load: rev => fetch('/api/doc' + q(rev ? 'rev=' + rev : ''), {headers: head(), cache: 'no-store'}).then(r => r.json()),
    async upload(blob) { const r = await fetch('/api/asset', {method: 'POST', headers: {...head(), 'content-type': blob.type}, body: blob}); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return 'api/asset/' + (await r.json()).id; },
    log: () => fetch('/api/log', {headers: head(), cache: 'no-store'}).then(r => r.ok ? r.json() : []),       // the change history: pages before / after
    async addLog(e) { const r = await fetch('/api/log', {method: 'POST', headers: {...head(), 'content-type': 'application/json'}, body: JSON.stringify(e)}); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json(); },
  };
};
const remote = store(), notes = store('note');
const local = {
  local: true, ls,
  async save(doc, base) { const d = {...doc, rev: (base || 0) + 1}; if (!ls.set('sr-doc', JSON.stringify(d))) throw new Error('localStorage is full'); return {rev: d.rev}; },
  history: async () => [], load: async () => JSON.parse(ls.get('sr-doc') || 'null'), log: async () => [], addLog: null,
  upload: blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); }),
};

const TX = {zh: {edit: '编辑', exit: '退出编辑', note: '批注', noteExit: '退出批注', ask: '编辑密钥', go: '进入编辑', bad: '密钥不对'}, en: {edit: 'Edit', exit: 'Stop editing', note: 'Annotate', noteExit: 'Stop annotating', ask: 'Edit key', go: 'Start editing', bad: 'Wrong key'}};
export async function initEdit(deck) {
  if (deck.MODE !== 'normal') return;
  const b = document.getElementById('bEdit'), pn = document.getElementById('ppanel'), t = () => TX[deck.lang] || TX.en; if (!b) return;
  const check = k => fetch('/api/edit', {headers: {authorization: 'Bearer ' + k}, cache: 'no-store'}).then(r => r.status === 204, () => null);   // null = offline
  let mod = null, noting = false;
  const n = document.getElementById('bNote') || Object.assign(b.cloneNode(), {id: 'bNote'}); if (!n.isConnected) b.after(n);      // decks made before annotations have no such button
  new MutationObserver(() => { n.hidden = b.hidden || !server; }).observe(b, {attributes: true, attributeFilter: ['hidden']}); n.hidden = b.hidden || !server;
  const allow = () => { b.hidden = false; if (!server) return; deck.readLog = remote.log; if (deck.overview) deck.overview.refresh(); };      // the page overview marks the pages of the last round
  const addLog = remote.addLog; remote.addLog = async e => { const r = await addLog(e); if (deck.overview) deck.overview.refresh(); return r; };
  const start = async (note = false) => {
    mod = mod || await import('./editor.js'); pn.hidden = true; noting = note;
    let doc = null, base = null; if (note) { const d = await notes.load().catch(() => null); if (d && d.of && d.of !== deck.rev) base = await remote.load(d.of).catch(() => null); doc = d && d.of != null ? d : {...JSON.parse(JSON.stringify(deck.doc || {})), trail: undefined, of: deck.rev, rev: d && d.rev || 0}; }      // empty: starts from what viewers see
    await mod.openEditor(deck, note ? notes : server ? remote : local, label, {note, doc, base, log: server ? remote : null, notes: server ? notes : null}); label();
  };
  const label = () => {
    const on = !!deck.editing; b.textContent = on && !noting ? t().exit : t().edit; n.textContent = on && noting ? t().noteExit : t().note;
    b.classList.toggle('on', on && !noting); n.classList.toggle('on', on && noting); b.disabled = on && noting; n.disabled = on && !noting; if (!on) noting = false;
  };
  b.onclick = () => deck.editing ? mod.closeEditor() : start(); n.onclick = () => deck.editing ? mod.closeEditor() : start(true); deck.onLang(label); label();
  const m = /^#edit(?:=(.+))?$/.exec(location.hash); if (m) history.replaceState(null, '', location.pathname + location.search);
  if (!server) { b.hidden = !isLocal; if (m && isLocal) start(); return; }
  if (open) { allow(); if (m) start(); return; }
  KEY = m && m[1] ? decodeURIComponent(m[1]) : ls.get('sr-edit');
  const ok = KEY ? await check(KEY) : false;
  if (ok === false && KEY) { ls.set('sr-edit', null); KEY = null; }
  if (KEY) { ls.set('sr-edit', KEY); allow(); if (m) start(); return; }
  if (!m) return;                                                                // no key on this device: viewers see no button
  pn.hidden = false; pn.innerHTML = '<h3></h3><form class="row"><input type="password" autocomplete="off"><button class="pri"></button></form><div class="st"></div>';
  pn.querySelector('h3').textContent = t().ask; pn.querySelector('button').textContent = t().go; pn.querySelector('input').setAttribute('aria-label', t().ask); pn.querySelector('input').focus();
  pn.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const k = pn.querySelector('input').value.trim(); if (!k) return;
    if (await check(k)) { KEY = k; ls.set('sr-edit', k); allow(); start(); } else pn.querySelector('.st').textContent = t().bad;
  };
}
