<div align="center">

<img src="docs/logo.svg" width="132" alt="Scroll Remote logo">

# Scroll Remote

**Present from your phone. Scroll the story, spin the 3D, share a link that expires.**

A scroll-driven web presentation with a built-in phone remote and teleprompter. No slides, no cables, no app.

[![License: MIT](https://img.shields.io/badge/license-MIT-f2b84b?style=flat-square)](LICENSE)
[![Stars](https://img.shields.io/github/stars/shizaishiwo323/scroll-remote?style=flat-square&color=f2b84b)](https://github.com/shizaishiwo323/scroll-remote/stargazers)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)](docs/GUIDE.md#deploy)
[![three.js](https://img.shields.io/badge/three.js-r170-000000?style=flat-square&logo=three.js&logoColor=white)](https://threejs.org)
[![Live demo](https://img.shields.io/badge/demo-live-5fe3a1?style=flat-square)](https://scroll-remote.shizaishiwo.com)

[**Live demo**](https://scroll-remote.shizaishiwo.com) · [See it in a real talk](https://v.douyin.com/biCNEEKCEoo/) · [Guide](docs/GUIDE.md) · **English** · [简体中文](README.zh-CN.md)

<br>

<img src="docs/demo-sync.en.gif" width="880" alt="Scrolling on the phone turns the page on the big screen; dragging and pinching on the phone rotates and zooms the 3D model in real time">

</div>

<br>

## Why

A talk is not a stack of slides. You want to read your notes without turning your back on the audience, show a 3D model from the angle somebody just asked about, and let people in the back row follow on their own devices, all without installing anything.

**Scroll Remote** turns the talk into a web page. Your phone is the remote *and* the teleprompter. The projector shows only the stage and follows your phone in real time.

## Highlights

| | |
|---|---|
| 📱 **Phone = remote + notes** | Scroll on the phone and the screen turns the page. Your speaker notes sit on the phone in large type; the audience never sees them. |
| 🧊 **3D you can touch** | Rotate and pinch-zoom a live three.js model from the phone while the big screen follows. Answer “can you show the other side?” on the spot. |
| 🔗 **Links that expire** | One link for the screen, with a lifetime you set with an iPhone-style wheel. It shuts itself off on time, or revoke it instantly and issue a new one. |
| 🖥️ **Many screens, one talk** | Open the screen link on as many devices as you like: projector, laptop, tablet, the phone in the back row. Everyone follows the same page, nobody has to crane at one screen. Switch on “Free scroll” on the phone and everyone can browse on their own with the progress bar. |
| 🧭 **Not tied to slides** | Scroll is the timeline: every sentence is a step, scroll back and it rewinds. No fixed slide size, no animation panel. |
| 📤 **PowerPoint when you need it** | One button saves the talk as a `.pptx`: a slide per page, every step an animation on click, your narration in the speaker notes. |
| ✏️ **Edit on the page** | Click a text on the stage to change, move or delete it; add texts, pictures, boxes, arrows, narration steps and whole pages. Edits live on the server, every screen updates, and there is undo plus earlier versions. |
| 🤖 **AI can read the link** | All narration, stage text, formulas and a screenshot of every step are readable without running JavaScript: just hand the link to an assistant. There is a Markdown version at `/content.md`. |
| 🌍 **Bilingual** | Switch Chinese / English once; every screen follows. |
| 🪶 **Just a browser** | No PowerPoint, no clicker, no app. If it opens Chrome or Safari, it works. |

## See it in action

### Phone notes, phone-controlled 3D

*(the animation at the top)*

- Scroll the notes on the phone; the screen unfolds the sphere into a wave and curls it into a ring.
- Tap the stage on the phone to enlarge it, then drag to rotate and pinch to zoom. The big screen mirrors every move.

### One link, many screens, auto-expiring

<div align="center">
<img src="docs/demo-share.en.gif" width="820" alt="One screen link opened on a projector, a tablet and a second phone, all in sync; the link then expires and every screen shows a link-expired page">
</div>

- Create a screen link and open it anywhere. Every device renders the same frame locally, so each looks sharp at its own resolution.
- When the lifetime runs out, all screens disconnect on their own. Share a talk for an hour, not forever.

### Edit on the page

<div align="center">
<img src="docs/img/editor.en.jpg" width="820" alt="Edit mode: a line of stage text is selected, a small panel next to it changes the text, size and colour or deletes it; a toolbar above the stage adds new items">
</div>

- Click a stage text to select it, double-click to edit, drag to move, Delete to remove. Narration and titles: click and type.
- Drag a frame around several items to move or delete them together; copy, cut and paste them onto any page. Axes, curves and other drawn shapes can be moved, resized and deleted too.
- Fine work: magnify the view up to 8 times, pull the ends of an arrow or the sides of a box, hold Shift to move in a straight line.
- A column of page thumbnails on the left: reorder, copy and delete pages, or paste them into another deck.
- Annotation mode: the same tools, but the changes are requests for an AI assistant and never published. A history shows every changed page before and after, like a document's revision history.
- You decide who may edit: people with a separate edit key, or everyone who has your private link. Screen links can only ever watch.
- Edits are not written into `scenes.js` but kept as a separate document, so you can go on changing the code and the web edits still apply on top.

How to use it and set the key: [guide](docs/GUIDE.md#editing-on-the-page).

## Beyond slides

| | Traditional slides | Scroll Remote |
|---|---|---|
| Speaker notes | Presenter view, usually a second display or a clicker app | On your phone, large type, wherever you stand |
| Running the show | Keyboard or clicker, tied to the laptop with the file | Any phone in the room, over the web |
| 3D content | Pre-set animations or embedded video | A live three.js scene you drag and zoom on demand |
| Audience following | One shared screen | Any number of devices open the screen link |
| Sharing | Send the file; it stays with them for good | A link with a lifetime, revocable any time |
| Getting started | Install the app, move the file | Open a URL |

Honest note: it needs a network connection. Only a few hundred bytes of state per second travel over it, not video.

## Try it in 30 seconds

1. Open <https://scroll-remote.shizaishiwo.com> and tap **Present** (top right).
2. Open the **screen link** on a big display (double-click for full screen) and the **control link** on your phone.
3. Swipe on the phone. That’s the whole talk.

The same device always gets the same pair of links. Demo links last up to 24 hours.

## Make it your own

Write your content as a few “scenes” and drop them into `public/js/scenes.js`; deploy to Cloudflare Workers with one command (the free plan is enough). Details, internals and private deployment are in the **[Guide](docs/GUIDE.md)**.

```bash
cd worker && npx wrangler deploy
```

## Gallery

<p align="center">
<img src="docs/img/desktop.jpg" width="62%" alt="Desktop: notes on the left, stage on the right">
<img src="docs/img/phone.jpg" width="17%" alt="Phone remote">
<img src="docs/img/panel.jpg" width="17%" alt="Present panel with the lifetime wheel">
</p>

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=shizaishiwo323/scroll-remote&type=Date)](https://star-history.com/#shizaishiwo323/scroll-remote&Date)

## License

[MIT](LICENSE). three.js, fflate and mp4-muxer are MIT-licensed too (see the licence files in `public/vendor/`).

<div align="center">

All my open-source projects are at [github.com/shizaishiwo323](https://github.com/shizaishiwo323). If this helped, a ⭐ is much appreciated.

</div>
