// Edits made on the web: loading and saving the edit document (see doc.js), and the "Edit" button.
// With the Worker the document lives in a Durable Object and saving needs the edit key: open the page once with
// #edit=<EDIT_KEY>; the key is then kept in this browser (the part after # is never sent to a server by the browser).
// With VIEWERS_EDIT="1" the link that opens a private site (?k=…) is enough and everyone who has it sees the button.
// Without the Worker (python -m http.server) edits stay in this browser; "Export" gives doc.json, which a static
// site picks up when it is placed next to index.html. The editor itself (editor.js) is only loaded when it is opened.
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

const remote = {
  local: false, ls,
  async save(doc, base) {
    const r = await fetch('/api/doc', {method: 'PUT', headers: {...head(), 'content-type': 'application/json'}, body: JSON.stringify({base, doc})});
    if (r.status === 409) return {conflict: true}; if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json();
  },
  history: () => fetch('/api/history', {headers: head(), cache: 'no-store'}).then(r => r.ok ? r.json() : []),
  load: rev => fetch('/api/doc' + (rev ? '?rev=' + rev : ''), {headers: head(), cache: 'no-store'}).then(r => r.json()),
  async upload(blob) { const r = await fetch('/api/asset', {method: 'POST', headers: {...head(), 'content-type': blob.type}, body: blob}); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return 'api/asset/' + (await r.json()).id; },
};
const local = {
  local: true, ls,
  async save(doc, base) { const d = {...doc, rev: (base || 0) + 1}; if (!ls.set('sr-doc', JSON.stringify(d))) throw new Error('localStorage is full'); return {rev: d.rev}; },
  history: async () => [], load: async () => JSON.parse(ls.get('sr-doc') || 'null'),
  upload: blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); }),
};

const TX = {zh: {edit: '编辑', exit: '退出编辑', ask: '编辑密钥', go: '进入编辑', bad: '密钥不对'}, en: {edit: 'Edit', exit: 'Stop editing', ask: 'Edit key', go: 'Start editing', bad: 'Wrong key'}};
export async function initEdit(deck) {
  if (deck.MODE !== 'normal') return;
  const b = document.getElementById('bEdit'), pn = document.getElementById('ppanel'), t = () => TX[deck.lang] || TX.en; if (!b) return;
  const check = k => fetch('/api/edit', {headers: {authorization: 'Bearer ' + k}, cache: 'no-store'}).then(r => r.status === 204, () => null);   // null = offline
  let mod = null;
  const start = async () => { mod = mod || await import('./editor.js'); pn.hidden = true; await mod.openEditor(deck, server ? remote : local, label); label(); };
  const label = () => { b.textContent = deck.editing ? t().exit : t().edit; b.classList.toggle('on', !!deck.editing); };
  b.onclick = () => deck.editing ? mod.closeEditor() : start(); deck.onLang(label); label();
  const m = /^#edit(?:=(.+))?$/.exec(location.hash); if (m) history.replaceState(null, '', location.pathname + location.search);
  if (!server) { b.hidden = !isLocal; if (m && isLocal) start(); return; }
  if (open) { b.hidden = false; if (m) start(); return; }
  KEY = m && m[1] ? decodeURIComponent(m[1]) : ls.get('sr-edit');
  const ok = KEY ? await check(KEY) : false;
  if (ok === false && KEY) { ls.set('sr-edit', null); KEY = null; }
  if (KEY) { ls.set('sr-edit', KEY); b.hidden = false; if (m) start(); return; }
  if (!m) return;                                                                // no key on this device: viewers see no button
  pn.hidden = false; pn.innerHTML = '<h3></h3><form class="row"><input type="password" autocomplete="off"><button class="pri"></button></form><div class="st"></div>';
  pn.querySelector('h3').textContent = t().ask; pn.querySelector('button').textContent = t().go; pn.querySelector('input').setAttribute('aria-label', t().ask); pn.querySelector('input').focus();
  pn.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const k = pn.querySelector('input').value.trim(); if (!k) return;
    if (await check(k)) { KEY = k; ls.set('sr-edit', k); b.hidden = false; start(); } else pn.querySelector('.st').textContent = t().bad;
  };
}
