# Scroll Remote · Internals & Deployment Guide

**English** · [简体中文](GUIDE.zh-CN.md) · [Back to README](../README.md)

Implementation notes, how to write your own deck, and how to deploy. The README only covers what it does.

## How it works

```mermaid
flowchart LR
  P["Phone · remote<br/>scroll / drag"] -- "{k, f, az, el, zoom, lang, r}<br/>≤15 Hz" --> R["Relay<br/>Cloudflare Durable Object<br/>(one per room)"]
  R -- forward --> S1["Screen · viewer<br/>renders the same frame locally"]
  R -- forward --> S2["other remotes<br/>(follow)"]
  R -. "lifetime over → expired" .-> S1
```

1. **Scroll is the timeline.** Each sentence is a `step`. Scroll position maps to `(k, f)`: sentence *k*, progress *f* within it. A scene only cares about its own progress `p = (k + f) / steps ∈ [0, 1]` and animates as a function of `p`, so rewinding, jumping and scrubbing come for free. The actual progress eases exponentially toward the target for smoothness.
2. **The stage is always 16:9.** CSS uses `width: min(100%, (100dvh − margins) × 16/9)` + `aspect-ratio: 16/9` rather than `max-height` (which squashes only the height and stretches the 3D). The camera aspect is fixed; the 2D overlay is drawn in 1920×1080 logical units and scaled. The screen view uses `width: min(100vw, 100dvh × 16/9)` and letterboxes.
3. **Sync state, not pixels.** The remote checks `{k, f, az, el, zoom, lang}` every frame and sends only on change, at most 15 times a second. Every screen renders the same code locally, so a 4K projector and a phone each get their best sharpness at a few hundred bytes per second.
4. **Relay: one Durable Object per room**, using the WebSocket Hibernation API (no billing while idle). Two roles: `ctrl` (holds the room key; its messages are broadcast) and `view` (holds the screen token; receive-only). The latest state lives in memory and is written to storage at most once a second. When a screen joins, the relay asks the remote to resend the current state. **One control page has control at a time: the one opened or reloaded last.** It first goes to where the screens are, so they never jump back to the start; the others follow, say “Another device has control; reload to take it back”, and the relay drops what they send. Reconnecting after a dropped line is not a reload and never takes control away; a device that had control still has it afterwards.
5. **Screen link = room code + token + lifetime + free scrolling or not.** Switch on “Free scroll” at the top right of the control page (or in the desk’s panel) and every screen shows the progress bar at the bottom and is moved by whoever opened it: drag the bar, wheel, swipe, arrow keys, or type a page number. Screens then ignore the control side; switching it off brings them all back to where it is. The switch is kept in the room, so screens opened later follow it too. Token and expiry live in the Durable Object; an alarm fires at expiry, sends `expired` to every screen and closes them. Pages are gated too: `run_worker_first` lets the Worker check `?s=room-token` before any static file is served, and an invalid link gets a 410 “link expired” page. A screen that loses its connection calls `/api/check` to tell a network drop from an expired link. “New link” issues a fresh token and instantly invalidates the old screens.
6. **Permissions.** Private deployments set the `ADMIN_KEY` secret: only connections carrying it may *create* rooms (the Worker adds an internal header after checking and strips any client-supplied copy). A control link controls only its own room. The page where “Present” is pressed (the desk) only manages: its address stays as it is, scrolling it moves no screen, and presenting survives a reload. The control link `?room=…&key=…` is a page of its own with the notes, paging, turning the model and the “Free scroll” switch, and without editing, annotations or export. On a private site a phone needs no view key: the Worker checks the room key and grants viewing only. A wrong key or a cleared room gets a 410. The admin link `?key=…` is removed from the address bar after opening and remembered locally.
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

## Colours and themes

The page and the stage take their colours from CSS variables. Stage: `--stage` (background), `--stage-ink` (default colour of `d.text` and `d.math`), `--stage-mark` (accent offered in the editor). `public/white.css` is a ready white theme for reports: link it after `style.css` in `index.html`. For a theme of your own, copy that file; `engine.js` and `editor.js` stay as they are, so a new version of Scroll Remote can simply replace them.

## Words: step and page

- **Step** (讲解页): one step of the narration, the number in the counter at the bottom right: `12 / 40` is step 12 of 40. The larger number.
- **Page** (页面): one scene (one entry of `scenes.js`), usually several steps. One tile of the page overview. The smaller number.

Annotations, the change log, previews, `tools/notes.mjs` and `tools/history.mjs` all point at steps; when you say "page 5", say which of the two you mean.

## Editing on the page

```bash
cd worker
npx wrangler secret put EDIT_KEY          # random, ≥ 16 characters; without it ADMIN_KEY is used, with neither the page is read-only
```

Open `https://your-domain/#edit=<EDIT_KEY>` once. The key is kept in that browser, which from then on shows an "Edit" button (browsers never send the part after `#` to the server). Opening just `#edit` asks for the key. Editing needs a window of desktop width.

To do without a second key, give the site a `VIEW_KEY` ([below](#only-for-people-with-the-link)) and set the variable `VIEWERS_EDIT` to `"1"` in `wrangler.jsonc`: everyone who opens the `?k=` link then sees the "Edit" button. The link is now the right to edit, so share it only with people you trust; give an audience the expiring screen link, which can only watch.

| To | Do |
|---|---|
| Change a text or formula on the stage | Select it, double-click, edit in the panel next to it; the stage follows as you type; Enter confirms |
| Move, resize, recolour, delete | Drag (or arrow keys); A− / A+ and the colour dots in the panel; Delete. With Shift held a drag goes in a straight line, sideways or up and down |
| Work on a small spot | Magnify the view up to 8 times: Ctrl / ⌘ + wheel at that spot, − / + in the toolbar, or Ctrl / ⌘ + plus / minus with the mouse on the stage. The wheel (Shift: sideways), space + drag or the middle mouse button then move the view, and an arrow key moves by 1 unit instead of 2. "100%", Ctrl / ⌘ + 0 or Esc goes back. Only your own view changes, nothing is saved |
| Change the form of an arrow, line, box or curve | Select it, whether it was added here or comes from `scenes.js`. Lines and arrows have a dot at each end: drag it to change length and direction (Shift: 15° steps). Everything else has squares around it: a side changes the width or height, a corner both (Shift: same proportions). The two buttons with a thin and a thick line in the panel change the line width; arrow heads grow along. "Restore" goes back |
| Long text | Wraps by itself and is never wider than the stage; the handle at the lower right sets another width, "Auto width" goes back. Nothing can be dragged off the stage |
| Several items at once | Press on an empty spot of the stage and drag a frame around them, then drag or delete them together. Ctrl / ⌘ + click (or Shift + click) adds or removes one; with Ctrl still held you can drag right away and all move, Ctrl / ⌘ + A selects all, Esc none |
| Copy, cut, paste | Ctrl / ⌘ + C, X, V (D duplicates), or the buttons in the panel and the toolbar. Go to any page and paste: on another page the items land at the same place, on the same page a little to the side. Texts and formulas stay editable; drawn shapes and the 3D model are pasted as one picture of the place they cover. Text copied from elsewhere becomes a new text |
| Add something | Toolbar: text, formula (needs MathJax), picture (or paste one), box, arrow, cover. Boxes, arrows and covers are drawn as you drag; a selected arrow has a dot at each end to move its start or its tip (Shift: 15° steps). Each new item can be limited to a range of steps |
| Find & replace | Toolbar or Ctrl+F / Ctrl+H: in the narration (steps, titles, opening), on the stage (texts and formulas of all pages) or in both. Click a result to go there; replace one or all, one Undo step |
| Axes, curves, bars, arrows, dots, 3D models | Click on the line or shape (or frame it): they can be moved and deleted, and all but 3D models reshaped. "Select the whole chart" takes an axis with its labels and curves |
| Narration, titles | Click on the left and type; below each step and page are buttons to add, delete and move |
| Change your mind | Undo / redo; "Changes" restores single edits or loads one of the last 40 versions |
| See what changed | "Changes" has four tabs, newest first: **Current** (every change in the edit document), **Annotations** (those not yet handled, and every round the AI assistant handled, with what it asked for), **Edits** (every time of editing on the page and every round of changes by the AI assistant) and **Earlier versions**. "Details" shows each changed step before and after, side by side; titles and narration below them, red = gone, green = new |
| Preview | Every entry has "Preview": it goes to the step that changed and switches the stage and the narration between "Before / After / Now" (annotations: "Plain / Annotated"); ‹ › go through the steps that changed. Nothing is changed while previewing; Esc or "End preview" goes back. Restore or load right from the preview bar |

Changes save themselves about a second after the last one (never in the middle of a drag, at once when the page is hidden or closed). In edit mode that publishes them, and screens that are presenting update by themselves. The button on the right shows "Saving… / Saved"; without a connection you are told, it tries again, and the work is kept as a draft in the browser. If two devices edit at once, the second one to save is told, not silently overwritten. The autosaves of one time of editing are one entry of "Earlier versions" (a new one every ten minutes) and one entry of "Edits" (made on "Save", Ctrl+S or when you stop editing; if the page was simply closed, the next time you edit).

**Back to what you changed.** "‹ Previous / Next ›" in the toolbar (keys `[` `]`) go through the steps you changed in the order of time, starting with the latest, and select what was changed there. "2 / 7" between them is the place you are at; click it for the list of all changes with step and time, "Show" goes there. When you start editing or annotating again, a message names the step you stopped at and takes you there. Annotation mode counts annotations only. Times and places are kept in the document (`trail`), so they are the same on every device; older changes have no time and come first.

**Same look again.** A new text, formula, box or arrow starts with the size, colour, weight and line width you gave the last one. Editing and annotating each remember their own, in this browser. The button of the tool in use is filled.

**Where edits live.** The Worker's `Doc` Durable Object holds one edit document (format: top of [`doc.js`](../public/js/doc.js)) that says which source text on which page became what. It is laid over `scenes.js` when the deck is shown; the code itself does not change. If you later change a source text in the code (or the place, size or colour of a shape), web edits of it no longer apply and are flagged under "Changes"; all others keep working. Numbers that run with an animation appear as `{1}` `{2}`; keep them when you edit the words around them.

**Without the Worker.** With `python -m http.server` on your own computer the "Edit" button works right away and edits stay in that browser. "Export" gives `doc.json`; put it into `public/` to publish it with the site.

**Scene code.** Draw text with `d.text` and formulas with `d.math`; text painted directly with `d.g.fillText` can be moved, stretched and deleted but not rewritten. What is drawn between one `g.save()` and its `g.restore()` counts as one shape, outside of them every stroke or fill is a shape of its own ([`shapes.js`](../public/js/shapes.js)). An arrow gets its two end dots when the line is drawn first (one `moveTo`, one `lineTo`) and the head after it, inside the same `g.save()` … `g.restore()`; three separate lines of equal colour and width work too.

### Annotations for an AI assistant

Next to "Edit" there is "Annotate" (with the Worker only). Annotation mode can do exactly what edit mode does, and looks the same with a red frame, but nothing done there is ever shown to viewers: it is kept in a second document (`/api/doc?layer=note`) and says what you want changed. Move a curve where it should be, delete what should go, write "make this red" as a text next to it; it is saved automatically.

A box, arrow, text … added in annotation mode shows on one step only, the one it was drawn on; the other steps of the same page do not show it. To show it on more steps, select it and change "From … to" in its panel.

The assistant turns the annotations into real changes, usually in `scenes.js`, then clears them:

```bash
node tools/notes.mjs   --url "<link>" [--shots dir]          # the annotations in words, page by page, with their steps (+ pictures of those steps: now | annotated)
node tools/history.mjs before --url "<link>"                  # pictures of every step before changing anything
# … change scenes.js, deploy …
node tools/history.mjs after  --url "<link>" --title "…" --notes   # the steps that changed go into the history, with the annotations
node tools/notes.mjs   --url "<link>" --clear               # annotations done
```

`<link>` is the link that opens the site (`?k=<VIEW_KEY>` with `VIEWERS_EDIT="1"`; otherwise put the edit key into `SR_EDIT_KEY`). Editing on the page adds its own entry to the history. The history keeps the last 200 entries; its pictures are stored like uploaded pictures.

Changes are found by drawing every step with the clock standing still, so a picture differs only when its content does. A scene that places things with `Math.random()` when it loads looks different every time and cannot be compared: use a random generator with a fixed seed (see the particle page in `scenes.js`).

### Page overview

The button at the top left opens a column of thumbnails. It takes the place of the narration, which comes back when you close it. Drag its right edge to change the width (double-click for the default); a wide column shows several thumbnails side by side. Outside the editor a click on a thumbnail goes to that page. While editing you can also:

| To do this | Do that |
|---|---|
| Change the order | Drag a thumbnail to where the blue line shows; selected pages move together, Esc cancels |
| Select several pages | Shift + click for a range, Ctrl / ⌘ + click to add or take out one, Ctrl / ⌘ + A for all |
| Delete | Delete, or the button at the top of the column |
| Copy and paste | Ctrl / ⌘ + C, V (X cuts, D duplicates), or the buttons; pages are pasted after the selected one. Also into another deck |

**Pages into another deck.** Copy the pages here, wait for "… pages copied" (about a quarter of a second per step), open the other deck, press "Edit" and paste with Ctrl / ⌘ + V. Both decks need this version of the editor; the pages go through the system clipboard, so the decks need no connection to each other.

- Titles, narration and steps come along one to one. Texts and formulas on the stage can still be edited. Curves, photos and 3D become a sharp picture for each step (one item: moving or deleting it affects all steps), which fades over from step to step.
- What moves inside a step (a curve being drawn, a turning model) stands still in the other deck, because the code that draws it stays behind. Numbers on axes belong to the picture. The part label at the top left and links below a step are not copied.
- A deck with another stage colour: the page keeps its own colour.
- Pasting in the same deck, also in another tab of it, keeps everything alive as before. Leaving the page before the packing is done: come back and press "Put them there".

**What changed last.** Whoever may edit sees coloured frames in the column: orange = changed in the last round, green = new. A round is one time of editing on the page (edits less than two hours apart count as one) or one entry recorded with `tools/history.mjs`; pages changed while you are editing are marked at once. The time is in the tooltip.

**Which pages have annotations.** While editing or annotating, a speech bubble at the lower right of a thumbnail means that the page has annotations not handled yet. Click the bubble: when annotating it goes to the annotation and selects it (click again for the next one on that page), when editing it opens the preview, plain / annotated, at that page. The bubbles are gone once the annotations are cleared (`tools/notes.mjs --clear`); earlier rounds are under "Changes → Annotations". A page added in the annotations shows only when annotating, and a change of the page order alone gives no bubble.

Narration belongs to its page and goes along when the page is moved, deleted or copied. A copy is edited on its own; the original stays as it is.

## Export to PowerPoint

**PowerPoint** (top right, on screens wider than a phone) saves the deck as a `.pptx` file, as it is shown at that moment: the current language, web edits included. It takes some ten seconds and nothing is uploaded; the file is made in the browser.

| On the web page | In PowerPoint |
|---|---|
| a page | a slide |
| a step (what appears, goes or moves) | one click: fade, wipe (lines that are drawn), motion path, in the same order and with the same delays |
| the narration | the speaker notes. After each part: `[Click: next step]`, `[Click: next page]`, or `[Same picture, go on]` for a step that changes nothing on the stage and so needs no click |
| texts | text you can edit |
| formulas, curves, axes, boxes | vector shapes; the LaTeX is the alternative text of a formula |
| 3D scenes | a 3-second film per step (1920 × 1080, H.264), started by the click; a picture where the browser cannot encode H.264 |

What a slide cannot do: 3D films cannot be turned by hand; drawings that only move with the clock (particles) stand still; gradients, blurs and odd clips become pictures. Fonts are not embedded: without Microsoft YaHei the text gets another font.

From the command line (local Chrome, Node 22+):

```bash
node tools/export-pptx.mjs --out talk.pptx                 # the deck in public/
node tools/export-pptx.mjs --url "<link>" --lang en        # a deck online, web edits included
node tools/export-pptx.mjs --flat                          # a slide per step, without animations (for printing)
node tools/export-pptx.mjs --no-film                       # 3D as pictures: a much smaller file
```

How it works: `trace.js` records what a page draws at the end of each step and at 12 moments on the way; `pptx.js` compares them to find what comes, goes and moves, and when; `ooxml.js` writes the file.

## Readable without JavaScript

The stage is a canvas, so plain fetchers and AI assistants used to get an empty shell. Now the front page's HTML carries the full text, and `/content.md` serves the same as Markdown: narration, the texts and formulas that appear on the stage in each step, and links to screenshots, with web edits applied. `/content.md?from=20&to=30` returns a range, `?lang=en` picks the language.

Web AI assistants cut a long page off after about 10,000 characters and often refuse links with several query parameters. So the text also comes in parts of about 5,000 characters, each starting and ending with its part number, pages and steps:

- `/ai?k=<VIEW_KEY>` lists the parts with their pages and titles, with buttons to copy all part links, copy the whole text, or download a `.md` file to upload instead.
- `/r/<VIEW_KEY>/1`, `/2` … are the parts as bare HTML with no query string, no JavaScript and no CSS; `/r/<VIEW_KEY>/1.md` and `/r/<VIEW_KEY>/all.md` are Markdown. Hand an assistant these links one per line, without `[text](url)` brackets.
- `/?k=<VIEW_KEY>&p=2`, `/p/2?k=<VIEW_KEY>` and `&from=41&to=80` slice the front page too; `?format=md` or `Accept: text/markdown` returns Markdown. Screenshot links are left out unless `?shots=1`.
- `/robots.txt` allows every crawler and agent. A private site still answers 404 without its key and sends `x-robots-tag: noindex`, so nothing is indexed.

- `tools/export-text.mjs` runs every scene in Node on a stand-in canvas, records what is written on it and stores `public/content.json`. `wrangler deploy` runs it first. `node tools/export-text.mjs --md` prints the result.
- `tools/shots.mjs` takes a screenshot of the stage for every step with your local Chrome into `public/shots/`, so readers also get the curves and drawings. Run it after changing scenes, then deploy; steps that changed since their screenshot stop linking to it. `--url <link>` captures a running site including its web edits.
- A scene may also describe its drawing: `alt: 'text'`, or an array with one entry per step.

## Only for people with the link

After `npx wrangler secret put VIEW_KEY` the site has to be opened once with `?k=<VIEW_KEY>`; every other request gets a 404. When you give the `?k=` link to an AI assistant, the screenshot and sub-page links in the plain text carry the same key. Keep keys in Cloudflare secrets, never in a public repository.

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
public/            static pages (engine.js · remote.js · scenes.js · doc.js edit document and plain text · shapes.js finds drawn shapes · edit.js / editor.js the editor · overview.js the page overview · carry.js pages copied into another deck · export.js / pptx.js / trace.js / ooxml.js PowerPoint export)
public/shots/      screenshot of every step (made by tools/shots.mjs)
tools/             export-text.mjs full text · export-pptx.mjs PowerPoint · shots.mjs screenshots · test.mjs tests · notes.mjs annotations · history.mjs change history (site.mjs, annotations.mjs: shared)
public/vendor/     three.js r170 · fflate 0.8.4 · mp4-muxer 5.2.2 (all MIT)
worker/src/        relay + static assets + link validation + edit document
docs/demo/         the page and scripts that record the README GIFs
```
