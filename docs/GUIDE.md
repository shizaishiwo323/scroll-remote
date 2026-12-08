# Scroll Remote · Internals & Deployment Guide

**English** · [简体中文](GUIDE.zh-CN.md) · [Back to README](../README.md)

Implementation notes, how to write your own deck, and how to deploy. The README only covers what it does.

## How it works

```mermaid
flowchart LR
  P["Phone · remote<br/>scroll / drag"] -- "{k, f, az, el, zoom, lang}<br/>≤15 Hz" --> R["Relay<br/>Cloudflare Durable Object<br/>(one per room)"]
  R -- forward --> S1["Screen · viewer<br/>renders the same frame locally"]
  R -- forward --> S2["2nd remote<br/>(mirror)"]
  R -. "lifetime over → expired" .-> S1
```

1. **Scroll is the timeline.** Each sentence is a `step`. Scroll position maps to `(k, f)`: sentence *k*, progress *f* within it. A scene only cares about its own progress `p = (k + f) / steps ∈ [0, 1]` and animates as a function of `p`, so rewinding, jumping and scrubbing come for free. The actual progress eases exponentially toward the target for smoothness.
2. **The stage is always 16:9.** CSS uses `width: min(100%, (100dvh − margins) × 16/9)` + `aspect-ratio: 16/9` rather than `max-height` (which squashes only the height and stretches the 3D). The camera aspect is fixed; the 2D overlay is drawn in 1920×1080 logical units and scaled. The screen view uses `width: min(100vw, 100dvh × 16/9)` and letterboxes.
3. **Sync state, not pixels.** The remote checks `{k, f, az, el, zoom, lang}` every frame and sends only on change, at most 15 times a second. Every screen renders the same code locally, so a 4K projector and a phone each get their best sharpness at a few hundred bytes per second.
4. **Relay: one Durable Object per room**, using the WebSocket Hibernation API (no billing while idle). Two roles: `ctrl` (holds the room key; its messages are broadcast) and `view` (holds the screen token; receive-only). The latest state lives in memory only. When a screen joins, the relay asks the remote to resend the current state. Several remotes mirror each other and suppress echoes for 500 ms to avoid ping-pong.
5. **Screen link = room code + token + lifetime.** Token and expiry live in the Durable Object; an alarm fires at expiry, sends `expired` to every screen and closes them. Pages are gated too: `run_worker_first` lets the Worker check `?s=room-token` before any static file is served, and an invalid link gets a 410 “link expired” page. A screen that loses its connection calls `/api/check` to tell a network drop from an expired link. “New link” issues a fresh token and instantly invalidates the old screens.
6. **Permissions.** Private deployments set the `ADMIN_KEY` secret: only connections carrying it may *create* rooms (the Worker adds an internal header after checking and strips any client-supplied copy). A control link controls only its own room. The admin link `?key=…` is removed from the address bar after opening and remembered locally.
7. **Public demo: one room per device fingerprint.** The fingerprint (UA, screen, time zone, language, CPU cores, canvas text rendering, WebGL renderer…) is hashed with SHA-256 **locally; raw data is never uploaded**. The room code and control key derive from the hash, so a device always gets the same pair of links; if a room is taken by another key, the next index is used. Limitation: two devices with identical model, settings, time zone and resolution share a room. Demo links last at most 24 h, and rooms are wiped 24 h after expiry.
8. **Optional random screen domains.** Set `SCREEN_HOSTS` to a few random sub-domains (Workers custom domains); screen links pick one at random so your main domain never appears in them. Those domains show nothing without a valid token.
9. **Phone details.** Tapping the stage card to enlarge it uses the displacement and duration between `pointerdown` and `click` to tell a tap from a drag. The stage container’s height is locked before enlarging so a changing document height doesn’t jump the scroll position to another sentence. The lifetime wheel is a few `scroll-snap` columns; the middle cell wins when it stops.
10. **Page jump.** Click the page counter (timeline on desktop, the page info or the enlarged-stage bar on phones), type 0–N and press Enter: 0 returns to the title, larger numbers go to the last page, Esc cancels. On a phone remote the jump is an ordinary scroll, so every screen follows.
11. **Timeline scrubbing.** The whole bottom bar is one slider: press anywhere (the scene segments included) and drag; a tap lands where it was pressed. A bubble above the pointer shows the page and scene title, and with the bar focused the arrow keys step one page (Home / End go to the ends).

## Write your own deck

Scenes live in [`public/js/scenes.js`](../public/js/scenes.js). One scene:

```js
const myScene = {
  title: {zh: '标题', en: 'Title'},
  steps: [{zh: '第一句讲解', en: 'First sentence'}, {zh: '第二句', en: 'Second'}],
  setup(group, {THREE}) { /* add 3D objects to `group` (optional) */ },
  update(p, {clock, dt}) { /* update 3D from progress p ∈ [0,1] */ },
  cam: p => ({az: .6, el: .3, d: 4, shift: -.2}),   // camera: azimuth / elevation / distance / horizontal shift
  draw(d, p) { d.text('2D text', 1400, 400, {s: 60, w: 800}); },   // 2D overlay, 1920×1080 units
};
```

A scene without `setup` / `cam` is pure 2D (curves, diagrams). Use `ramp(p, a, b)` and `ease()` to map a stretch of progress to an animation.

## Deploy

You need a Cloudflare account (the free plan is enough; Durable Objects use the SQLite storage class).

```bash
cd worker
npx wrangler deploy                       # public-demo mode by default (PUBLIC_ROOMS="1")
# private use: delete PUBLIC_ROOMS from wrangler.jsonc, then
npx wrangler secret put ADMIN_KEY         # enter a random string, ≥16 characters
# admin link: https://your-domain/?key=<ADMIN_KEY>
```

`wrangler.jsonc` also takes your own domain (`routes`), the longest lifetime `MAX_HOURS` and random screen domains `SCREEN_HOSTS`. Note: don’t `export` plain constants from the entry module (Workers treats named exports as entry points and requests hang).

```
public/            static pages (engine.js · remote.js · scenes.js)
public/vendor/     three.js r170 (MIT)
worker/src/        relay + static assets + link validation
docs/demo/         the page and scripts that record the README GIFs
```
