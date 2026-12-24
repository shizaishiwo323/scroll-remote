// Scroll Remote — relay + static site on Cloudflare Workers.
//
//   /ws/<ROOM>     WebSocket. One Durable Object per room.
//                  role=ctrl&key=<room key>   control device(s): their messages are broadcast to everyone else
//                                             (&desk=1: the page that made the links; it manages the room and does not steer)
//                                             &desk=0&cid=<page load>: a control page. One steers at a time: the page opened or
//                                             reloaded last (&take=1). A page that only reconnects never takes over.
//                  role=view&tok=<token>      screens: receive only; need a valid, unexpired token
//   /api/config    {public, maxHours, screenHosts} for the page
//   /api/check     ?s=ROOM-TOKEN → 204 valid / 410 expired (screens call this after a disconnect)
//   /?room=&key=   the control page: a valid room key opens it, also on a private site, but never gives the right to edit
//   /api/admin     ?key=… → 204 if it is the admin key
//   /api/doc       GET: the edit document (?rev=N: an earlier version) · PUT {base, sid, doc}: save, 409 if base is not the latest;
//                  saves in a row with the same sid (autosave) are kept as one version
//   /api/history   saved versions · /api/edit → 204 if the edit key is right · /api/asset: POST a picture, GET /api/asset/<id>
//                  ?layer=note on /api/doc and /api/history: the annotations, a second document that is never shown to viewers
//   /api/log       GET: the change history (steps before / after) · POST {by, title, rev, noteRev, notes, pages: [{key, title, before, after, steps: [{n, i, uid, before, after}]}]}
//   /content.md    the whole deck as plain text (?lang=, ?from=, ?to=, ?p=, ?shots=1); the front page carries the same text as HTML
//                  (?p=, ?from=&to= slice it too; ?format=md or Accept: text/markdown returns Markdown)
//   /ai            reading page for AI assistants: the parts of about 5,000 characters, copy-all-links, download .md
//   /r/<VIEW_KEY>  the same without a query string: /r/<VIEW_KEY>/1, /2 … (bare HTML), /1.md, /all.md · /p/<n>?k= is part n
//   /robots.txt    every crawler and agent allowed
//   everything else: static files from ../public. On SCREEN_HOSTS, pages are only served with a valid ?s= token.
//
// Settings (wrangler vars / secrets):
//   ADMIN_KEY     secret. Needed to create rooms unless PUBLIC_ROOMS="1".
//   PUBLIC_ROOMS  "1" = anyone may create rooms (public demo).
//   MAX_HOURS     longest screen-link lifetime (default 744 = 31 days).
//   SCREEN_HOSTS  optional comma list of extra hostnames used only for screen links (keeps your main domain out of them).
//   EDIT_KEY      secret, ≥ 16 characters. Needed to save edits made on the page (sent as "Authorization: Bearer …").
//                 Without it the admin key is accepted; with neither, the page is read-only.
//   VIEW_KEY      optional secret, ≥ 16 characters. The site then answers 404 until it is opened once with ?k=<VIEW_KEY>.
//   VIEWERS_EDIT  "1" = whoever opens the site with the VIEW_KEY link may also edit; no edit key needed. Screen links never can.
//   PRIVATE       "1" = stay closed even if the VIEW_KEY secret is missing. COOKIE: name of the view cookie (default srk).
//
// The latest state is kept in memory and written to storage at most once a second (it changes ~15×/s), so that the page that takes
// over control goes on where the screens are.
// When a screen joins, the control side is asked to resend. Expiry and cleanup run on Durable Object alarms.

import {outline, outlineHtml, outlineMd, readerDocHtml, readerIndexHtml} from "../../public/js/doc.js";

const TOK = /^[A-Za-z0-9]{10,40}$/, KEY = /^[A-Za-z0-9]{8,64}$/;
const CLEAN_MS = 24 * 36e5;   // forget a room this long after its link expired

const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
export class Room {
  constructor(state, env) { this.state = state; this.env = env; this.last = null; this.timer = null; }
  keep(msg) { this.last = msg; if (!this.timer) this.timer = setTimeout(() => { this.timer = null; if (this.last) this.state.storage.put("last", this.last); }, 1000); }
  async forget() { clearTimeout(this.timer); this.timer = this.last = null; await this.state.storage.delete("last"); }
  steers(ws) { const a = ws.deserializeAttachment(); return !!(a && a.hold); }
  get maxMs() { return (Number(this.env.MAX_HOURS) || 744) * 36e5; }
  tag(ws) { const t = this.state.getTags(ws); return t.includes("desk") ? "desk" : t.includes("ctrl") ? "ctrl" : "view"; }
  peers(gone) { const p = {view: 0, ctrl: 0, desk: 0}; for (const ws of this.state.getWebSockets()) if (ws !== gone) p[this.tag(ws)]++; return p; }      // ctrl = control pages, desk = pages that manage the room
  send(tag, msg) { for (const ws of this.state.getWebSockets(tag)) { try { ws.send(msg); } catch (e) {} } }
  async cfg() { const m = await this.state.storage.get(["tok", "exp", "host", "free"]); return {tok: m.get("tok") || null, exp: m.get("exp") || 0, host: m.get("host") || null, free: !!m.get("free")}; }      // free = screens are moved by whoever opened them
  async valid(tok) { const c = await this.cfg(); return !!(tok && c.tok && tok === c.tok && c.exp > Date.now()); }

  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === "/check") return new Response(null, {status: (await this.valid(u.searchParams.get("tok"))) ? 204 : 410});
    if (u.pathname === "/key") { const k = await this.state.storage.get("key"); return new Response(null, {status: k && k === u.searchParams.get("key") ? 204 : 410}); }
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", {status: 426});
    let tag = "view";
    if (u.searchParams.get("role") === "ctrl") {
      const key = u.searchParams.get("key") || "", mayCreate = req.headers.get("x-may-create") === "1";
      if (!KEY.test(key)) return new Response("bad key", {status: 403});
      const k = await this.state.storage.get("key");
      if (!k) {                                                    // first control connection claims the room
        if (!mayCreate) return new Response("forbidden", {status: 403});
        await this.state.storage.put("key", key); await this.state.storage.setAlarm(Date.now() + CLEAN_MS);
      } else if (k !== key && req.headers.get("x-admin") !== "1") return new Response("forbidden", {status: 403});
      tag = "ctrl";
    } else if (!(await this.valid(u.searchParams.get("tok")))) return new Response("expired", {status: 410});
    const [client, server] = Object.values(new WebSocketPair());
    const c = await this.cfg();
    const steer = tag === "ctrl" && u.searchParams.get("desk") === "0", cid = u.searchParams.get("cid") || "", take = u.searchParams.get("take") === "1";      // without desk: a page from before control pages existed; it may manage
    const m = steer ? await this.state.storage.get(["holder", "last"]) : null;      // no await from here on: two pages that arrive together get one after the other
    this.state.acceptWebSocket(server, tag === "ctrl" && !steer ? ["ctrl", "desk"] : [tag]);
    server.send(JSON.stringify(tag === "ctrl" ? {t: "cfg", ...c} : {t: "free", on: c.free}));
    if (steer) {
      const now = this.holder || m.get("holder"), hold = take || !now || now === cid, last = this.last || m.get("last");
      if (hold) {
        this.holder = cid; this.state.storage.put("holder", cid);
        for (const o of this.state.getWebSockets("ctrl")) if (o !== server && this.steers(o)) { o.serializeAttachment({hold: false}); try { o.send('{"t":"hold","on":false}'); } catch (e) {} }
      }
      server.serializeAttachment({hold}); server.send(JSON.stringify({t: "hold", on: hold, s: take && last ? parse(last) : null}));
    }
    this.send("ctrl", JSON.stringify({t: "peers", ...this.peers()}));
    if (tag === "view") this.send("ctrl", '{"t":"join"}');
    return new Response(null, {status: 101, webSocket: client});
  }

  async webSocketMessage(ws, msg) {
    const who = this.tag(ws); if (who === "view" || typeof msg !== "string" || msg.length > 4000) return;
    if (who === "ctrl" && !this.steers(ws)) return;               // another page has taken over
    if (msg.startsWith('{"t":"cfg"')) {                           // control sets token / expiry / screen host / free roaming
      let m; try { m = JSON.parse(msg); } catch (e) { return; }
      const old = await this.cfg(), now = Date.now(), hosts = screenHosts(this.env);
      const tok = TOK.test(m.tok || "") ? m.tok : old.tok;
      const exp = Number.isFinite(m.exp) ? Math.max(0, Math.min(m.exp, now + this.maxMs)) : old.exp;
      const host = hosts.includes(m.host) ? m.host : (hosts.includes(old.host) ? old.host : null);
      const free = typeof m.free === "boolean" ? m.free : old.free;
      await this.state.storage.put({tok, exp, host, free});
      if (exp <= now || old.exp <= now) await this.forget();      // the next talk starts from the beginning
      await this.state.storage.setAlarm(exp > now ? exp : now + CLEAN_MS);
      if (tok !== old.tok || exp <= now) this.expireViews();      // new token or expired: old screens go dark
      if (free !== old.free) this.send("view", JSON.stringify({t: "free", on: free}));
      this.send("ctrl", JSON.stringify({t: "cfg", tok, exp, host, free}));
      return;
    }
    if (msg.startsWith('{"t":"s"')) { if (who === "desk") return; this.keep(msg); }
    for (const o of this.state.getWebSockets()) if (o !== ws) { try { o.send(msg); } catch (e) {} }
  }
  expireViews() { for (const v of this.state.getWebSockets("view")) { try { v.send('{"t":"expired"}'); v.close(4001, "expired"); } catch (e) {} } }
  async alarm() {
    const c = await this.cfg(), now = Date.now();
    if (c.exp > now) return this.state.storage.setAlarm(c.exp);
    this.expireViews(); this.send("ctrl", JSON.stringify({t: "cfg", ...c}));
    if (now >= (c.exp || 0) + CLEAN_MS && this.state.getWebSockets("ctrl").length === 0) { this.holder = this.last = null; await this.state.storage.deleteAll(); }   // free the room
    else await this.state.storage.setAlarm(Math.max(now + 60e3, (c.exp || now) + CLEAN_MS));
  }
  async webSocketClose(ws, code) {
    try { ws.close(code, "bye"); } catch (e) {}
    this.send("ctrl", JSON.stringify({t: "peers", ...this.peers(ws)}));
  }
  async webSocketError(ws) { try { ws.close(1011, "error"); } catch (e) {} }
}

// The edit document, its earlier versions and uploaded pictures. One object per site; the caller has checked the keys.
const KEEP = 40, MAX_DOC = 1e6, MAX_PIC = 1.5e6, MAX_LOG = 2e5, KEEP_LOG = 200, hk = rev => "h:" + String(rev).padStart(8, "0");
const fail = (s, m) => new Response(m, {status: s, headers: {"cache-control": "no-store"}});
export class Doc {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const u = new URL(req.url), S = this.state.storage, p = u.pathname;
    const L = u.searchParams.get("layer") === "note" ? "n" : "", DK = L ? "note" : "doc", HK = rev => L + hk(rev);      // annotations: keys note, nh:…
    const after = async v => {                                     // a version that a later autosave took the place of: that later one
      const [a] = (await S.list({prefix: L + "h:", end: HK(v), reverse: true, limit: 1})).keys(), [b] = (await S.list({prefix: L + "h:", start: HK(v), limit: 1})).values(); return b && (a || (await S.list({prefix: L + "h:", limit: KEEP})).size < KEEP) ? b : null;      // null: too old, no longer kept
    };
    if (p === "/doc" && req.method === "GET") { const v = Number(u.searchParams.get("rev")); return json((await S.get(v > 0 ? HK(v) : DK)) || (v > 0 ? await after(v) : null), 200, {"x-doc": "1"}); }
    if (p === "/doc") {                                            // PUT
      const raw = await req.text(); if (raw.length > MAX_DOC) return fail(413, "too large");
      let m; try { m = JSON.parse(raw); } catch (e) { return fail(400, "bad json"); }
      if (!m || !m.doc || typeof m.doc !== "object" || Array.isArray(m.doc)) return fail(400, "bad document");
      const now = await S.get(DK), rev = now ? now.rev : 0; if ((Number(m.base) || 0) !== rev) return json({rev}, 409);
      const doc = {...m.doc, v: 1, rev: rev + 1, at: Date.now()}, sid = typeof m.sid === "string" ? m.sid.slice(0, 40) : "", was = await S.get(DK + ":sid");
      await S.put({[DK]: doc, [HK(doc.rev)]: doc, [DK + ":sid"]: sid});
      if (sid && sid === was) await S.delete(HK(rev));              // the autosaves of one time of editing are one version
      else { const old = [...(await S.list({prefix: L + "h:", reverse: true, limit: KEEP + 10})).keys()].slice(KEEP); if (old.length) await S.delete(old); }
      return json({rev: doc.rev});
    }
    if (p === "/history") return json([...(await S.list({prefix: L + "h:", reverse: true, limit: KEEP})).values()].map(d => ({rev: d.rev, at: d.at})));
    if (p === "/log" && req.method === "GET") return json([...(await S.list({prefix: "l:", reverse: true, limit: KEEP_LOG})).values()]);
    if (p === "/log") {                                            // POST: one entry of the change history; its pictures are assets
      const raw = await req.text(); if (raw.length > MAX_LOG) return fail(413, "too large");
      let m; try { m = JSON.parse(raw); } catch (e) { return fail(400, "bad json"); }
      if (!m || typeof m !== "object" || !Array.isArray(m.pages)) return fail(400, "bad entry");
      const at = Date.now(), id = "l:" + String(at).padStart(15, "0") + Math.random().toString(36).slice(2, 6), str = (v, n) => String(v ?? "").slice(0, n);
      const pic = v => typeof v === "string" && /^api\/asset\/[0-9a-f]{24}$/.test(v) ? v : null;
      const e = {id, at, by: m.by === "note" ? "note" : "edit", title: str(m.title, 300), rev: Number(m.rev) || 0, noteRev: Number(m.noteRev) || 0, notes: (Array.isArray(m.notes) ? m.notes : []).slice(0, 300).map(s => str(s, 600)),
        pages: m.pages.slice(0, 80).map(q => ({key: str(q.key, 200), title: str(q.title, 300), before: pic(q.before), after: pic(q.after),
          steps: (Array.isArray(q.steps) ? q.steps : []).slice(0, 40).map(s => ({n: Number(s.n) || 0, i: Number(s.i) || 0, uid: str(s.uid, 120), before: pic(s.before), after: pic(s.after)})), ...(q.beforeText != null || q.afterText != null ? {beforeText: str(q.beforeText, 6000), afterText: str(q.afterText, 6000)} : {})}))};
      await S.put(id, e); const old = [...(await S.list({prefix: "l:", reverse: true, limit: KEEP_LOG + 50})).keys()].slice(KEEP_LOG); if (old.length) await S.delete(old);
      return json({id});
    }
    if (p === "/asset") {                                          // POST
      const type = req.headers.get("content-type") || "", b = new Uint8Array(await req.arrayBuffer());
      if (!/^image\/(png|jpeg|webp)$/.test(type)) return fail(415, "png, jpeg or webp only");
      if (!b.length || b.length > MAX_PIC) return fail(413, "too large");
      const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].slice(0, 12).map(v => v.toString(16).padStart(2, "0")).join("");
      await S.put("a:" + id, {type, b}); return json({id});
    }
    const a = await S.get("a:" + p.slice(7)); if (!a) return fail(404, "not found");     // /asset/<id>
    return new Response(a.b, {headers: {"content-type": a.type, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff"}});
  }
}

const screenHosts = env => String(env.SCREEN_HOSTS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const same = (a, b) => {                                           // constant-time compare; b = the secret
  if (typeof a !== "string" || typeof b !== "string" || b.length < 16 || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < b.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
};
const isAdmin = (env, k) => same(k, env.ADMIN_KEY);
const isEditor = (env, req) => same((req.headers.get("authorization") || "").replace(/^Bearer /, ""), env.EDIT_KEY || env.ADMIN_KEY);
const parseS = s => { const m = /^([A-Za-z0-9]{4,16})-([A-Za-z0-9]{10,40})$/.exec(s || ""); return m ? {room: m[1], tok: m[2]} : null; };
const parseC = q => { const room = q.get("room") || "", key = q.get("key") || ""; return !q.has("k") && /^[A-Za-z0-9]{4,16}$/.test(room) && KEY.test(key) ? {room, key} : null; };      // control link
const gone = what => new Response(GONE.replace("放映链接", what), {status: 410, headers: {"content-type": "text/html; charset=utf-8", "cache-control": "no-store"}});
const GONE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Link expired</title>
<style>html,body{height:100%;margin:0;background:#000;color:#8E9AAE;font:500 18px system-ui,sans-serif;display:grid;place-items:center;text-align:center}b{display:block;color:#E8EDF5;font-size:24px;margin-bottom:8px}</style></head>
<body><div><b>放映链接已失效 · Link expired</b>Ask the presenter for a new link</div></body></html>`;
const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), {status: s, headers: {"content-type": "application/json", "cache-control": "no-store", ...h}});

// Optional view gate: with VIEW_KEY set, pages and files answer 404 until the site is opened once with ?k=<VIEW_KEY>;
// that sets an HttpOnly cookie for later requests. Screen links keep their own token check and get a view-only cookie.
const cookieOf = (req, name) => { const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)")); return m ? m[1] : null; };
const cookieName = env => /^[a-z]{1,20}$/.test(env.COOKIE || "") ? env.COOKIE : "srk";
const setCookie = (name, v) => `${name}=${v}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`;
const viewCookie = env => setCookie(cookieName(env), env.VIEW_KEY);
// screens get a cookie of their own: enough to load the files, but it does not reveal the view key and never allows editing
const screenPass = async env => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("screen:" + env.VIEW_KEY)))].map(v => v.toString(16).padStart(2, "0")).join("");
const screenCookie = async env => setCookie(cookieName(env) + "s", await screenPass(env));
const NOPE = () => new Response("Not found", {status: 404, headers: {"content-type": "text/plain", "cache-control": "no-store", "x-robots-tag": "noindex"}});

// The deck as text, so that search tools and AI assistants can read the link without running the page's JavaScript.
// content.json comes with the deployment, so one copy per isolate is enough; the text is rebuilt when the edits change.
let CONTENT = null; const TEXTS = new Map();
async function loadOutline(req, env, u, doc, k) {
  if (!CONTENT) { const r = await env.ASSETS.fetch(new Request(new URL("/content.json", u))); if (!r.ok) return null; CONTENT = await r.json(); }
  const LG = CONTENT.langs || ["en", "zh"], want = [u.searchParams.get("lang"), (/^\s*(zh|en)/i.exec(req.headers.get("accept-language") || "") || [])[1]].map(x => (x || "").toLowerCase()), lang = want.find(x => LG.includes(x)) || LG[0];
  return {o: outline(CONTENT, doc, {lang, k}), lang};
}
async function textOf(req, env, u, doc, md, k, forcedPart = 0) {
  const from = Number(u.searchParams.get("from")) || 1, to = Number(u.searchParams.get("to")) || Infinity;
  const part = forcedPart || Number(u.searchParams.get("p") || u.searchParams.get("part")) || 0;
  const shots = md && u.searchParams.get("shots") === "1";
  const wantLang = (u.searchParams.get("lang") || (/^\s*(zh|en)/i.exec(req.headers.get("accept-language") || "") || [])[1] || "").toLowerCase();
  const id = [doc && doc.rev || 0, md, from, to, part, shots, k, wantLang].join("|"); let t = TEXTS.get(id); if (t) return t;
  const loaded = await loadOutline(req, env, u, doc, k); if (!loaded) return null;
  const o = loaded.o, opts = {from, to, part, shots};
  t = {body: md ? outlineMd(o, opts) : outlineHtml(o, opts), md: o.md, o};
  if (TEXTS.size > 30) TEXTS.clear(); TEXTS.set(id, t); return t;
}
const store = env => env.DOC ? env.DOC.get(env.DOC.idFromName("doc")) : null;
async function getDoc(env, u) {
  const d = store(env) && await store(env).fetch("https://do/doc").then(r => r.json()).catch(() => null); if (d) return d;
  const r = await env.ASSETS.fetch(new Request(new URL("/doc.json", u))); return r.ok ? r.json().catch(() => null) : null;      // edits shipped with the site
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), room = code => env.ROOM.get(env.ROOM.idFromName(code.toUpperCase()));
    // every crawler and AI agent may read the site; a private deck still answers 404 without its key and its pages carry noindex
    if (u.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", {headers: {"content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600"}});
    const hasKey = typeof env.VIEW_KEY === "string" && env.VIEW_KEY.length >= 16, gated = hasKey || env.PRIVATE === "1";
    const viaQuery = hasKey && same(u.searchParams.get("k"), env.VIEW_KEY), holder = viaQuery || (hasKey && same(cookieOf(req, cookieName(env)), env.VIEW_KEY));
    const onScreen = cookieOf(req, cookieName(env) + "s"), viewer = !gated || holder || (hasKey && !!onScreen && same(onScreen, await screenPass(env)));
    const editor = isEditor(env, req) || (env.VIEWERS_EDIT === "1" && holder);
    const ws = u.pathname.match(/^\/ws\/([A-Za-z0-9]{4,16})$/);
    if (ws) {                                                      // these headers can only be set here
      const h = new Headers(req.headers); h.delete("x-admin"); h.delete("x-may-create");
      const adm = isAdmin(env, u.searchParams.get("admin"));
      if (adm) h.set("x-admin", "1");
      if (u.searchParams.get("desk") !== "0" && (adm || (env.PUBLIC_ROOMS === "1" && viewer))) h.set("x-may-create", "1");
      return room(ws[1]).fetch(new Request(req, {headers: h}));
    }
    if (u.pathname === "/api/config") return json({public: env.PUBLIC_ROOMS === "1", maxHours: Number(env.MAX_HOURS) || 744, screenHosts: screenHosts(env)});
    if (u.pathname === "/api/admin") return new Response(null, {status: isAdmin(env, u.searchParams.get("key")) ? 204 : 403, headers: {"cache-control": "no-store"}});
    if (u.pathname === "/api/check") { const s = parseS(u.searchParams.get("s")); return s ? room(s.room).fetch(new Request("https://do/check?tok=" + s.tok)) : new Response(null, {status: 410}); }
    if (u.pathname === "/api/edit") return new Response(null, {status: editor ? 204 : 403, headers: {"cache-control": "no-store"}});
    const api = /^\/api(\/doc|\/history|\/log|\/asset(?:\/[0-9a-f]{24})?)$/.exec(u.pathname);
    if (api) {                                                     // reading follows the view gate; saving, old versions, annotations and the change history need the edit key
      const p = api[1], m = req.method, note = u.searchParams.get("layer") === "note", call = p === "/asset" || (p === "/log" && m === "POST") ? "POST" : p === "/doc" && m === "PUT" ? "PUT" : "GET";
      if (!viewer) return NOPE(); if (!store(env)) return fail(404, "no document store"); if (m !== call) return fail(405, "method not allowed");
      if ((m !== "GET" || p === "/history" || p === "/log" || note || u.searchParams.has("rev")) && !editor) return fail(403, "forbidden");
      if (p === "/doc" && m === "GET" && !note && !u.searchParams.has("rev")) return json(await getDoc(env, u), 200, {"x-doc": "1"});
      return store(env).fetch(new Request("https://do" + p + u.search, m === "GET" ? {} : {method: m, headers: {"content-type": req.headers.get("content-type") || ""}, body: await req.arrayBuffer()}));
    }
    const isPage = u.pathname === "/" || u.pathname.endsWith("/") || u.pathname.endsWith(".html");
    const extra = {"cache-control": "no-store", "referrer-policy": "no-referrer", ...(gated ? {"x-robots-tag": "noindex"} : {})};
    const rMatch = !screenHosts(env).includes(u.hostname) && /^\/r\/([^/]+)(?:\/(\d+(?:\.md)?|all\.md)?)?$/.exec(u.pathname);
    if (rMatch) {                                                  // query-free reader links: /r/<VIEW_KEY>, /r/<VIEW_KEY>/1, /r/<VIEW_KEY>/all.md
      let rk = ""; try { rk = decodeURIComponent(rMatch[1]); } catch (e) { return NOPE(); }
      if (!hasKey || !same(rk, env.VIEW_KEY)) return NOPE();
      const d = await getDoc(env, u), loaded = await loadOutline(req, env, u, d, env.VIEW_KEY); if (!loaded) return fail(404, "no content.json");
      const sub = rMatch[2] || "";
      if (!sub) return new Response(req.method === "HEAD" ? null : readerIndexHtml(loaded.o, u.origin, env.VIEW_KEY), {headers: {"content-type": "text/html; charset=utf-8", ...extra}});
      if (sub === "all.md") return new Response(req.method === "HEAD" ? null : outlineMd(loaded.o), {headers: {"content-type": "text/markdown; charset=utf-8", ...extra}});
      if (sub.endsWith(".md")) return new Response(req.method === "HEAD" ? null : outlineMd(loaded.o, {part: Number(sub.slice(0, -3))}), {headers: {"content-type": "text/markdown; charset=utf-8", ...extra}});
      return new Response(req.method === "HEAD" ? null : readerDocHtml(loaded.o, {part: Number(sub)}), {headers: {"content-type": "text/html; charset=utf-8", ...extra}});
    }
    const front = async (text, control = false) => {               // the deck page: edit document and plain text go into the HTML
      const accept = req.headers.get("accept") || "";
      const wantMd = text && (u.searchParams.get("format") === "md" || (/\btext\/markdown\b/i.test(accept) && !/\btext\/html\b/i.test(accept)));
      const d = await getDoc(env, u);
      if (wantMd) {
        const t = await textOf(req, env, u, d, true, viaQuery ? env.VIEW_KEY : null).catch(() => null);
        if (t) {
          const h = new Headers({"content-type": "text/markdown; charset=utf-8", ...extra});
          if (viaQuery) h.append("set-cookie", viewCookie(env));
          return new Response(req.method === "HEAD" ? null : t.body, {headers: h});
        }
      }
      const res = await env.ASSETS.fetch(new Request(new URL("/", u))); let html = await res.text();
      const t = text ? await textOf(req, env, u, d, false, viaQuery ? env.VIEW_KEY : null).catch(() => null) : null;
      const put = (mark, s) => { html = html.replace(mark, () => s); };
      const docTag = `<script type="application/json" id="sr-doc"${text && editor && !control ? " data-edit" : ""}>${JSON.stringify(d).replace(/</g, "\\u003c")}</script>`;
      put("<!--sr:head-->", t ? `<link rel="alternate" type="text/markdown" href="${t.md}">` : "");
      if (t) put("<!--sr:text-->", t.body);
      put("</body>", docTag + "\n</body>");
      const h = new Headers({"content-type": "text/html; charset=utf-8", ...extra}); if ((!text || control) && hasKey) h.append("set-cookie", await screenCookie(env)); else if (viaQuery) h.append("set-cookie", viewCookie(env));
      return new Response(req.method === "HEAD" ? null : html, {status: res.status, headers: h});
    };
    const isFront = u.pathname === "/" || u.pathname === "/index.html";
    if (isPage && (screenHosts(env).includes(u.hostname) || u.searchParams.has("s"))) {   // screen pages need a valid token
      const s = parseS(u.searchParams.get("s"));
      const ok = s && (await room(s.room).fetch(new Request("https://do/check?tok=" + s.tok))).status === 204;
      if (!ok) return gone("放映链接");
      if (isFront) return front(false);                            // stage only: no narration in the page
      const res = await env.ASSETS.fetch(req), h = new Headers(res.headers);
      h.set("cache-control", "no-store"); h.set("x-robots-tag", "noindex"); h.set("referrer-policy", "no-referrer");
      if (hasKey) h.append("set-cookie", await screenCookie(env));
      return new Response(res.body, {status: res.status, headers: h});
    }
    const ctl = isFront && parseC(u.searchParams);
    if (ctl) {                                                     // a phone has no view cookie: the room key is enough to open the page
      if ((await room(ctl.room).fetch(new Request("https://do/key?key=" + ctl.key))).status === 204) return front(true, true);
      if (!holder) return gone("控制链接");
      u.searchParams.delete("room"); u.searchParams.delete("key"); return new Response(null, {status: 302, headers: {location: u.pathname + u.search, "cache-control": "no-store"}});
    }
    if (!viewer) return NOPE();
    if (isFront) return front(true);
    if (!screenHosts(env).includes(u.hostname)) {
      if (u.pathname === "/ai" || u.pathname === "/ai/") {
        const loaded = await loadOutline(req, env, u, await getDoc(env, u), hasKey ? env.VIEW_KEY : null); if (!loaded) return fail(404, "no content.json");
        const h = new Headers({"content-type": "text/html; charset=utf-8", ...extra}); if (viaQuery) h.append("set-cookie", viewCookie(env));
        return new Response(req.method === "HEAD" ? null : readerIndexHtml(loaded.o, u.origin, hasKey ? env.VIEW_KEY : null), {headers: h});
      }
      const pMatch = /^\/p\/(\d+)$/.exec(u.pathname);
      if (pMatch) {
        const loaded = await loadOutline(req, env, u, await getDoc(env, u), viaQuery ? env.VIEW_KEY : null); if (!loaded) return fail(404, "no content.json");
        const h = new Headers({"content-type": "text/html; charset=utf-8", ...extra}); if (viaQuery) h.append("set-cookie", viewCookie(env));
        return new Response(req.method === "HEAD" ? null : readerDocHtml(loaded.o, {part: Number(pMatch[1])}), {headers: h});
      }
      if (u.pathname === "/content.md") {
        const t = await textOf(req, env, u, await getDoc(env, u), true, viaQuery ? env.VIEW_KEY : null); if (!t) return fail(404, "no content.json: run node tools/export-text.mjs");
        return new Response(t.body, {headers: {"content-type": "text/markdown; charset=utf-8", ...extra}});
      }
    }
    const res = await env.ASSETS.fetch(req); if (!viaQuery) return res;
    const h = new Headers(res.headers); h.append("set-cookie", viewCookie(env)); for (const [k, v] of Object.entries(extra)) h.set(k, v);
    return new Response(res.body, {status: res.status, headers: h});
  },
};
