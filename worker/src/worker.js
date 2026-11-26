// Scroll Remote — relay + static site on Cloudflare Workers.
//
//   /ws/<ROOM>     WebSocket. One Durable Object per room.
//                  role=ctrl&key=<room key>   control device(s): their messages are broadcast to everyone else
//                  role=view&tok=<token>      screens: receive only; need a valid, unexpired token
//   /api/config    {public, maxHours, screenHosts} for the page
//   /api/check     ?s=ROOM-TOKEN → 204 valid / 410 expired (screens call this after a disconnect)
//   /api/admin     ?key=… → 204 if it is the admin key
//   everything else: static files from ../public. On SCREEN_HOSTS, pages are only served with a valid ?s= token.
//
// Settings (wrangler vars / secrets):
//   ADMIN_KEY     secret. Needed to create rooms unless PUBLIC_ROOMS="1".
//   PUBLIC_ROOMS  "1" = anyone may create rooms (public demo).
//   MAX_HOURS     longest screen-link lifetime (default 744 = 31 days).
//   SCREEN_HOSTS  optional comma list of extra hostnames used only for screen links (keeps your main domain out of them).
//
// The latest state is kept in memory only (it changes ~15×/s; writing it to storage would be wasteful).
// When a screen joins, the control side is asked to resend. Expiry and cleanup run on Durable Object alarms.

const TOK = /^[A-Za-z0-9]{10,40}$/, KEY = /^[A-Za-z0-9]{8,64}$/;
const CLEAN_MS = 24 * 36e5;   // forget a room this long after its link expired

export class Room {
  constructor(state, env) { this.state = state; this.env = env; }
  get maxMs() { return (Number(this.env.MAX_HOURS) || 744) * 36e5; }
  peers() { let view = 0, ctrl = 0; for (const ws of this.state.getWebSockets()) (this.state.getTags(ws).includes("ctrl") ? ctrl++ : view++); return {view, ctrl}; }
  send(tag, msg) { for (const ws of this.state.getWebSockets(tag)) { try { ws.send(msg); } catch (e) {} } }
  async cfg() { const m = await this.state.storage.get(["tok", "exp", "host"]); return {tok: m.get("tok") || null, exp: m.get("exp") || 0, host: m.get("host") || null}; }
  async valid(tok) { const c = await this.cfg(); return !!(tok && c.tok && tok === c.tok && c.exp > Date.now()); }

  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === "/check") return new Response(null, {status: (await this.valid(u.searchParams.get("tok"))) ? 204 : 410});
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
    this.state.acceptWebSocket(server, [tag]);
    if (tag === "ctrl") server.send(JSON.stringify({t: "cfg", ...(await this.cfg())}));
    this.send("ctrl", JSON.stringify({t: "peers", ...this.peers()}));
    if (tag === "view") this.send("ctrl", '{"t":"join"}');
    return new Response(null, {status: 101, webSocket: client});
  }

  async webSocketMessage(ws, msg) {
    if (!this.state.getTags(ws).includes("ctrl") || typeof msg !== "string" || msg.length > 4000) return;
    if (msg.startsWith('{"t":"cfg"')) {                           // control sets token / expiry / screen host
      let m; try { m = JSON.parse(msg); } catch (e) { return; }
      const old = await this.cfg(), now = Date.now(), hosts = screenHosts(this.env);
      const tok = TOK.test(m.tok || "") ? m.tok : old.tok;
      const exp = Number.isFinite(m.exp) ? Math.max(0, Math.min(m.exp, now + this.maxMs)) : old.exp;
      const host = hosts.includes(m.host) ? m.host : (hosts.includes(old.host) ? old.host : null);
      await this.state.storage.put({tok, exp, host});
      await this.state.storage.setAlarm(exp > now ? exp : now + CLEAN_MS);
      if (tok !== old.tok || exp <= now) this.expireViews();      // new token or expired: old screens go dark
      this.send("ctrl", JSON.stringify({t: "cfg", tok, exp, host}));
      return;
    }
    for (const o of this.state.getWebSockets()) if (o !== ws) { try { o.send(msg); } catch (e) {} }
  }
  expireViews() { for (const v of this.state.getWebSockets("view")) { try { v.send('{"t":"expired"}'); v.close(4001, "expired"); } catch (e) {} } }
  async alarm() {
    const c = await this.cfg(), now = Date.now();
    if (c.exp > now) return this.state.storage.setAlarm(c.exp);
    this.expireViews(); this.send("ctrl", JSON.stringify({t: "cfg", ...c}));
    if (now >= (c.exp || 0) + CLEAN_MS && this.state.getWebSockets("ctrl").length === 0) await this.state.storage.deleteAll();   // free the room
    else await this.state.storage.setAlarm(Math.max(now + 60e3, (c.exp || now) + CLEAN_MS));
  }
  async webSocketClose(ws, code) {
    try { ws.close(code, "bye"); } catch (e) {}
    const p = this.peers(); p[this.state.getTags(ws).includes("ctrl") ? "ctrl" : "view"]--;
    this.send("ctrl", JSON.stringify({t: "peers", ...p}));
  }
  async webSocketError(ws) { try { ws.close(1011, "error"); } catch (e) {} }
}

const screenHosts = env => String(env.SCREEN_HOSTS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const isAdmin = (env, k) => {                                      // constant-time compare
  const a = env.ADMIN_KEY; if (typeof a !== "string" || a.length < 16 || typeof k !== "string" || k.length !== a.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ k.charCodeAt(i); return r === 0;
};
const parseS = s => { const m = /^([A-Za-z0-9]{4,16})-([A-Za-z0-9]{10,40})$/.exec(s || ""); return m ? {room: m[1], tok: m[2]} : null; };
const GONE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Link expired</title>
<style>html,body{height:100%;margin:0;background:#000;color:#8E9AAE;font:500 18px system-ui,sans-serif;display:grid;place-items:center;text-align:center}b{display:block;color:#E8EDF5;font-size:24px;margin-bottom:8px}</style></head>
<body><div><b>放映链接已失效 · Link expired</b>Ask the presenter for a new link</div></body></html>`;
const json = (o, s = 200) => new Response(JSON.stringify(o), {status: s, headers: {"content-type": "application/json", "cache-control": "no-store"}});

export default {
  async fetch(req, env) {
    const u = new URL(req.url), room = code => env.ROOM.get(env.ROOM.idFromName(code.toUpperCase()));
    const ws = u.pathname.match(/^\/ws\/([A-Za-z0-9]{4,16})$/);
    if (ws) {                                                      // these headers can only be set here
      const h = new Headers(req.headers); h.delete("x-admin"); h.delete("x-may-create");
      const adm = isAdmin(env, u.searchParams.get("admin"));
      if (adm) h.set("x-admin", "1");
      if (adm || env.PUBLIC_ROOMS === "1") h.set("x-may-create", "1");
      return room(ws[1]).fetch(new Request(req, {headers: h}));
    }
    if (u.pathname === "/api/config") return json({public: env.PUBLIC_ROOMS === "1", maxHours: Number(env.MAX_HOURS) || 744, screenHosts: screenHosts(env)});
    if (u.pathname === "/api/admin") return new Response(null, {status: isAdmin(env, u.searchParams.get("key")) ? 204 : 403, headers: {"cache-control": "no-store"}});
    if (u.pathname === "/api/check") { const s = parseS(u.searchParams.get("s")); return s ? room(s.room).fetch(new Request("https://do/check?tok=" + s.tok)) : new Response(null, {status: 410}); }
    const isPage = u.pathname === "/" || u.pathname.endsWith("/") || u.pathname.endsWith(".html");
    if (isPage && (screenHosts(env).includes(u.hostname) || u.searchParams.has("s"))) {   // screen pages need a valid token
      const s = parseS(u.searchParams.get("s"));
      const ok = s && (await room(s.room).fetch(new Request("https://do/check?tok=" + s.tok))).status === 204;
      if (!ok) return new Response(GONE, {status: 410, headers: {"content-type": "text/html; charset=utf-8", "cache-control": "no-store"}});
      const res = await env.ASSETS.fetch(req), h = new Headers(res.headers);
      h.set("cache-control", "no-store"); h.set("x-robots-tag", "noindex"); h.set("referrer-policy", "no-referrer");
      return new Response(res.body, {status: res.status, headers: h});
    }
    return env.ASSETS.fetch(req);
  },
};
