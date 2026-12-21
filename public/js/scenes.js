// Demo scenes. A scene = { title, steps[], setup(group, ctx)?, update(p, env)?, cam(p)?, draw(d, p, env)? }
//   p ∈ [0,1] is how far the presenter has scrolled through this scene.
//   setup/update/cam are for the 3D part (three.js); draw paints the 2D overlay in 1920×1080 units.
import {clamp, lerp, ease, ramp, W, H} from './engine.js';

const gold = '#F2C14E', blue = '#7CC4FF', green = '#7EE0A1', coral = '#FF8A7A', dim = '#8E9AAE';
const glossy = (THREE, c, o = {}) => new THREE.MeshPhysicalMaterial({color: c, roughness: .25, metalness: .05, clearcoat: 1, clearcoatRoughness: .12, ...o});
const chip = (d, s, x, y, col, a = 1, sz = 30) => { if (a <= 0) return; const w = d.width(s, 700, sz) + 36, g = d.g; g.save(); g.globalAlpha = clamp(a); g.fillStyle = col; g.beginPath(); g.roundRect(x - w / 2, y - sz * .8, w, sz * 1.6, sz * .8); g.fill(); g.restore(); d.text(s, x, y + 1, {s: sz, w: 700, c: '#0A0E14', a: 'center', alpha: a}); };

// ---------------------------------------------------------------- 1. title
const title = {
  title: {zh: '手机遥控的滚动式演示', en: 'A scroll deck with a phone remote'},
  steps: [
    {zh: '这是一个开源演示：讲解随滚动推进，右侧舞台跟着变化。往回滚就倒放，随时停在任何一步。', en: 'An open-source demo: the narration advances as you scroll and the stage follows. Scroll back to rewind, stop anywhere.'},
    {zh: '点右上角「放映」：手机打开控制链接，投影打开放映链接。手机上一滑，大屏幕就跟着翻页、转动。', en: 'Tap “Present” (top right): open the control link on your phone and the screen link on a projector. Swipe on the phone and the big screen follows.'},
  ],
  setup(g, {THREE}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), glossy(THREE, 0x3f8fe8));
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({color: 0x9fc4ff}));
    m.add(e); g.add(m); this.m = m;
  },
  update(p, {clock}) { this.m.rotation.set(.35 + Math.sin(clock * .3) * .08, clock * .35, 0); },   // spins in place
  cam: () => ({az: .6, el: .3, d: 3.6, shift: .2}),
  draw(d, p) {
    const g = d.g, gr = g.createLinearGradient(0, 0, 1100, 0); gr.addColorStop(0, 'rgba(5,8,13,.92)'); gr.addColorStop(1, 'rgba(5,8,13,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    d.text({zh: '手机当遥控器', en: 'Your phone'}, 140, 380, {s: 84, w: 800}); d.text({zh: '大屏跟着走', en: 'drives the screen'}, 140, 490, {s: 84, w: 800});
    d.text({zh: '滚动式讲解 · 三维可拖动 · 链接可设有效期', en: 'Scroll-driven · draggable 3D · expiring links'}, 140, 620, {s: 34, w: 500, c: dim});
    chip(d, {zh: '右上角「放映」→ 生成你的链接', en: 'Top right “Present” → get your links'}, 520, 760, gold, ramp(p, .45, .7), 30);
  },
};

// ---------------------------------------------------------------- 2. voxel morph
const N = 12, NV = N * N * N;
const voxels = {
  title: {zh: '三维：拖动、缩放、变形', en: '3D: drag, zoom, morph'},
  steps: [
    {zh: '一个由 1728 个小方块组成的立方体。拖动可以旋转，双指或 Ctrl + 滚轮可以缩放，放映端会同步转动。', en: 'A cube built from 1,728 voxels. Drag to rotate, pinch or Ctrl + wheel to zoom — the screen turns with you.'},
    {zh: '继续往下滚，每个小方块沿着自己的方向飞到球面上，立方体变成了球。', en: 'Keep scrolling: every voxel flies outward along its own direction and the cube becomes a sphere.'},
    {zh: '再往下，球摊开成一张起伏的波面。滚动的快慢就是动画的快慢。', en: 'Further down the sphere unrolls into a rippling surface. Your scroll speed is the animation speed.'},
  ],
  setup(g, {THREE}) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glossy(THREE, 0xffffff, {roughness: .35}), NV); g.add(im); this.im = im;
    this.A = []; this.B = []; this.C = []; this.col = [];
    for (let i = 0; i < NV; i++) {
      const x = i % N, y = Math.floor(i / N) % N, z = Math.floor(i / N / N), a = new THREE.Vector3(x - (N - 1) / 2, y - (N - 1) / 2, z - (N - 1) / 2).multiplyScalar(.13);
      const b = a.clone().normalize().multiplyScalar(1.05); if (!isFinite(b.x)) b.set(0, 1.05, 0);
      const u = i % 48, v = Math.floor(i / 48);   // 48 × 36 grid for the wave
      this.A.push(a); this.B.push(b); this.C.push(new THREE.Vector3((u - 23.5) * .06, 0, (v - 17.5) * .06));
      this.col.push(new THREE.Color().setHSL(.55 + .25 * (y / N), .7, .58));
    }
    this.tmp = {m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color(), c2: new THREE.Color()};
  },
  update(p, {clock}) {
    const k1 = ease(ramp(p, .3, .62)), k2 = ease(ramp(p, .7, .95)), {m, q, s, v, c, c2} = this.tmp;
    for (let i = 0; i < NV; i++) {
      const w = this.C[i], wave = Math.sin(w.x * 3.2 + clock * 1.6) * Math.cos(w.z * 2.6 + clock * 1.1) * .28;
      v.copy(this.A[i]).lerp(this.B[i], k1); v.lerp({x: w.x, y: wave, z: w.z}, k2);
      const sz = lerp(.11, .075, k1) * lerp(1, .8, k2);
      m.compose(v, q.identity(), s.set(sz, sz, sz)); this.im.setMatrixAt(i, m);
      c.copy(this.col[i]); if (k2 > 0) c.lerp(c2.setHSL(.08 + .5 * (wave + .3), .75, .6), k2); this.im.setColorAt(i, c);
    }
    this.im.instanceMatrix.needsUpdate = true; this.im.instanceColor.needsUpdate = true;
    this.im.rotation.y = clock * .15;
  },
  cam: p => ({az: .7, el: lerp(.45, .75, ramp(p, .7, 1)), d: lerp(4.8, 5.4, ramp(p, .7, 1)), shift: -.18}),
  draw(d, p) {
    const lab = p < .33 ? {zh: '立方体', en: 'Cube'} : p < .68 ? {zh: '球', en: 'Sphere'} : {zh: '波面', en: 'Wave'};
    d.text('1728', 1420, 380, {s: 96, w: 800, c: blue}); d.text({zh: '个小方块', en: 'voxels'}, 1424, 450, {s: 32, w: 500, c: dim});
    chip(d, lab, 1520, 590, gold, 1, 34);
    d.text({zh: '拖动旋转 · 双指缩放', en: 'drag · pinch'}, 1424, 700, {s: 26, w: 500, c: dim});
  },
};

// ---------------------------------------------------------------- 3. flow through a throat
const NP = 700, XL = 3.2, RW = .9, RN = .28;
const rOf = x => { const a = Math.abs(x); return a < .55 ? RN : a > 1.25 ? RW : RN + (RW - RN) * (1 - Math.cos(Math.PI * (a - .55) / .7)) / 2; };
const flow = {
  title: {zh: '过程动画：粒子穿过窄喉道', en: 'Process: particles through a throat'},
  steps: [
    {zh: '一根中间变窄的管子，粒子从左往右流。', en: 'A pipe that narrows in the middle; particles flow left to right.'},
    {zh: '流量守恒：截面越窄，流得越快。颜色从蓝变到橙，就是速度在变大。', en: 'Conservation of flow: the narrower the section, the faster it goes. Blue turning orange means speeding up.'},
    {zh: '把速度画出来：喉道处的速度是宽处的 (R/r)² ≈ 10 倍。', en: 'Plot the speed: at the throat it is (R/r)² ≈ 10× the speed in the wide part.'},
  ],
  setup(g, {THREE}) {
    const pts = []; for (let i = 0; i <= 160; i++) { const x = -XL + i / 160 * 2 * XL; pts.push(new THREE.Vector2(rOf(x) + .02, x)); }
    const tube = new THREE.Mesh(new THREE.LatheGeometry(pts, 80), new THREE.MeshPhysicalMaterial({color: 0x9fc4ff, roughness: .15, transmission: 0, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false}));
    tube.rotation.z = -Math.PI / 2; g.add(tube);
    const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.LatheGeometry(pts.filter((_, i) => i % 8 === 0), 24)), new THREE.LineBasicMaterial({color: 0x5d7fb0, transparent: true, opacity: .35}));
    ring.rotation.z = -Math.PI / 2; g.add(ring);
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .45, metalness: 0}), NP); g.add(im); this.im = im;
    for (let i = 0; i < NP; i++) im.setColorAt(i, new THREE.Color(0x4aa3ff));   // allocate instance colours before the first render
    let seed = 20240611; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    // a fixed seed: the page looks the same every time it is loaded, so pictures of it can be compared (change history, annotations)
    this.P = Array.from({length: NP}, (_, i) => ({x: -XL + rnd() * 2 * XL, rho: Math.sqrt(rnd()) * .85, th: rnd() * Math.PI * 2}));
    this.tmp = {m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color()};
  },
  update(p, {dt}) {
    const on = ramp(p, .02, .15), {m, q, s, v, c} = this.tmp, colorK = ease(ramp(p, .33, .5));
    this.P.forEach((o, i) => {
      const r = rOf(o.x), sp = .25 * (RW / r) ** 2;                 // v ∝ 1/r² (continuity)
      o.x += sp * dt * on; if (o.x > XL) o.x -= 2 * XL;
      const r2 = rOf(o.x); v.set(o.x, Math.cos(o.th) * o.rho * r2, Math.sin(o.th) * o.rho * r2);
      const sz = .035 * on; m.compose(v, q.identity(), s.set(sz, sz, sz)); this.im.setMatrixAt(i, m);
      const t = clamp(((RW / r2) ** 2 - 1) / 9); c.setHSL(lerp(.58, .58 - .52 * t, colorK), .9, lerp(.55, .5, t * colorK)); this.im.setColorAt(i, c);
    });
    this.im.instanceMatrix.needsUpdate = true; this.im.instanceColor.needsUpdate = true;
  },
  cam: p => ({az: .25, el: .32, d: lerp(7.6, 8.6, ease(ramp(p, .66, .8))), target: [0, lerp(0, -.9, ease(ramp(p, .66, .8))), 0], shift: 0}),
  draw(d, p) {
    const a = ease(ramp(p, .7, .82)); if (a <= 0) return;
    const g = d.g, X0 = 360, X1 = 1560, Y0 = 760, Y1 = 1000, prog = ramp(p, .72, .95);
    g.save(); g.globalAlpha = a; g.strokeStyle = '#5D6A80'; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X0, Y1); g.lineTo(X1, Y1); g.stroke();
    g.strokeStyle = coral; g.lineWidth = 5; g.beginPath();
    for (let i = 0; i <= 300 * prog; i++) { const x = -XL + i / 300 * 2 * XL, v = (RW / rOf(x)) ** 2, X = lerp(X0, X1, i / 300), Y = Y1 - (v - 1) / 10 * (Y1 - Y0 - 20) - 10; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
    g.stroke(); g.restore();
    d.text({zh: '速度', en: 'speed'}, X0 - 20, Y0 + 10, {s: 26, a: 'right', c: dim, alpha: a}); d.text('≈ 10×', (X0 + X1) / 2 + 150, Y0 - 10, {s: 34, w: 800, c: coral, alpha: a * ramp(p, .9, .98)});
  },
};

// ---------------------------------------------------------------- 4. curve drawing (2D only)
const curve = {
  title: {zh: '曲线：边讲边画', en: 'Curves, drawn as you speak'},
  steps: [
    {zh: '阻尼振动 x(t) = e^(−γt)·cos(ωt)。往下滚，曲线就一点点画出来。', en: 'A damped oscillation x(t) = e^(−γt)·cos(ωt). Scroll and the curve draws itself.'},
    {zh: '加上包络线 ±e^(−γt)：振幅按指数衰减。', en: 'Add the envelope ±e^(−γt): the amplitude decays exponentially.'},
    {zh: '换几个阻尼系数 γ 比较：γ 越大，停得越快。', en: 'Compare several damping rates γ: the larger γ, the sooner it stops.'},
  ],
  draw(d, p) {
    const g = d.g, X0 = 220, X1 = 1700, Yc = 540, A = 300, T = 10, f = t => Math.exp(-.25 * t) * Math.cos(4 * t), X = t => lerp(X0, X1, t / T);
    g.strokeStyle = '#5D6A80'; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, Yc - A - 40); g.lineTo(X0, Yc + A + 40); g.moveTo(X0, Yc); g.lineTo(X1 + 20, Yc); g.stroke();
    d.text('t', X1 + 40, Yc, {s: 34, c: dim, f: 'Georgia,serif'}); d.text('x', X0 - 30, Yc - A - 50, {s: 34, c: dim, f: 'Georgia,serif'});
    const line = (fn, col, w, prog, dash) => { g.save(); g.strokeStyle = col; g.lineWidth = w; if (dash) g.setLineDash(dash); g.beginPath(); for (let i = 0; i <= 600 * prog; i++) { const t = i / 600 * T; i ? g.lineTo(X(t), Yc - fn(t) * A) : g.moveTo(X(t), Yc - fn(t) * A); } g.stroke(); g.restore(); };
    const e1 = ramp(p, .34, .55);
    if (e1 > 0) { line(t => Math.exp(-.25 * t), 'rgba(242,193,78,.7)', 3, e1, [12, 9]); line(t => -Math.exp(-.25 * t), 'rgba(242,193,78,.7)', 3, e1, [12, 9]); }
    const e2 = ramp(p, .7, .92);
    if (e2 > 0) [[.6, green], [1.2, coral]].forEach(([gm, col]) => line(t => Math.exp(-gm * t) * Math.cos(4 * t), col, 4, e2));
    line(f, blue, 6, ramp(p, .02, .3));
    d.text('x(t) = e', 1180, 180, {s: 52, w: 400, f: 'Georgia,serif'}); d.text('−γt', 1180 + d.width('x(t) = e', 400, 52) + 4, 158, {s: 32, w: 400, f: 'Georgia,serif'}); d.text('· cos ωt', 1180 + d.width('x(t) = e', 400, 52) + 70, 180, {s: 52, w: 400, f: 'Georgia,serif'});
    if (e2 > 0) [['γ = 0.25', blue], ['γ = 0.6', green], ['γ = 1.2', coral]].forEach(([s, c], i) => d.text(s, 1500, 760 + i * 52, {s: 30, w: 700, c, alpha: e2}));
  },
};

// ---------------------------------------------------------------- 5. how it works (2D diagram)
const how = {
  title: {zh: '原理：一条状态，三个角色', en: 'How it works: one state, three roles'},
  steps: [
    {zh: '手机（控制端）每秒最多发 15 次当前状态：第几句、句内进度、视角。', en: 'The phone (control) sends its state up to 15× a second: which sentence, how far into it, and the camera.'},
    {zh: '中继（Cloudflare Durable Object，每个房间一个）只做转发；放映端收到后自己渲染同一帧。', en: 'A relay (one Cloudflare Durable Object per room) just forwards it; the screen renders the same frame locally.'},
    {zh: '放映链接带令牌和有效期，到期由中继断开，链接随即失效。', en: 'The screen link carries a token and an expiry; when time is up the relay disconnects it and the link stops working.'},
  ],
  draw(d, p, {clock}) {
    const g = d.g, box = (x, y, w, h, col, a) => { g.save(); g.globalAlpha = a; g.fillStyle = 'rgba(255,255,255,.04)'; g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.roundRect(x, y, w, h, 22); g.fill(); g.stroke(); g.restore(); };
    const a1 = ease(ramp(p, 0, .12)), a2 = ease(ramp(p, .33, .45)), a3 = ease(ramp(p, .66, .78));
    box(150, 330, 300, 420, green, a1); d.text({zh: '手机 · 控制端', en: 'Phone · control'}, 300, 800, {s: 30, w: 700, c: green, a: 'center', alpha: a1});
    box(1470, 360, 340, 220, blue, a2); d.text({zh: '大屏 · 放映端', en: 'Screen · display'}, 1640, 630, {s: 30, w: 700, c: blue, a: 'center', alpha: a2});
    box(820, 380, 280, 180, gold, a2); d.text({zh: '中继', en: 'Relay'}, 960, 450, {s: 38, w: 800, c: gold, a: 'center', alpha: a2}); d.text('Durable Object', 960, 505, {s: 24, w: 500, c: dim, a: 'center', alpha: a2});
    const msg = '{ k: 7, f: 0.42, az: 0.3, el: 0.1, zoom: 1.2 }';
    d.text(msg, 150, 250, {s: 26, w: 600, c: dim, f: 'ui-monospace,Consolas,monospace', alpha: a1});
    if (a1 > 0) {   // phone: narration lines, current one highlighted
      g.save(); g.globalAlpha = a1; [0, 1, 2, 3, 4, 5].forEach(i => { g.fillStyle = i === 3 ? 'rgba(242,193,78,.85)' : 'rgba(255,255,255,.14)'; g.beginPath(); g.roundRect(185, 380 + i * 52, i === 3 ? 230 : 200 - (i % 2) * 50, 18, 9); g.fill(); });
      g.strokeStyle = 'rgba(126,224,161,.6)'; g.lineWidth = 3; g.beginPath(); g.roundRect(180, 345, 240, 20, 4); g.stroke(); g.restore();
    }
    if (a2 > 0) {   // screen: a spinning square standing in for the stage
      const cx = 1640, cy = 470, r = 55, an = clock * .8; g.save(); g.globalAlpha = a2; g.strokeStyle = blue; g.lineWidth = 4; g.beginPath();
      for (let i = 0; i <= 4; i++) { const t = an + i * Math.PI / 2, x = cx + Math.cos(t) * r, y = cy + Math.sin(t) * r * .55; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore();
    }
    for (let i = 0; i < 6; i++) {   // packets travelling phone → relay → screen
      const u = (clock * .45 + i / 6) % 1;
      if (a2 > 0) { const x = u < .5 ? lerp(450, 820, u * 2) : lerp(1100, 1470, (u - .5) * 2), y = u < .5 ? 520 : 470; g.globalAlpha = a2; g.fillStyle = gold; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.globalAlpha = 1; }
      else if (a1 > 0 && u < .5) { g.globalAlpha = a1 * .8; g.fillStyle = green; g.beginPath(); g.arc(lerp(450, 760, u * 2), 520, 8, 0, 7); g.fill(); g.globalAlpha = 1; }
    }
    if (a3 > 0) {   // expiry ring over the screen
      const left = 1 - ((clock * .18) % 1); g.save(); g.globalAlpha = a3; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 10; g.beginPath(); g.arc(1640, 220, 70, 0, 7); g.stroke();
      g.strokeStyle = left < .15 ? coral : gold; g.beginPath(); g.arc(1640, 220, 70, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2); g.stroke(); g.restore();
      d.text({zh: '有效期', en: 'expiry'}, 1640, 220, {s: 26, w: 700, a: 'center', alpha: a3});
      if (left < .15) { g.globalAlpha = a3 * .85; g.fillStyle = '#000'; g.beginPath(); g.roundRect(1470, 360, 340, 220, 22); g.fill(); g.globalAlpha = 1; d.text({zh: '链接已失效', en: 'link expired'}, 1640, 470, {s: 30, w: 700, c: coral, a: 'center', alpha: a3}); }
    }
  },
};

// ---------------------------------------------------------------- 6. try it
const end = {
  title: {zh: '自己试试', en: 'Try it yourself'},
  steps: [
    {zh: '点右上角「放映」：按你这台设备的指纹生成专属房间，控制链接发到手机，放映链接在大屏打开。代码在 GitHub 开源。', en: 'Tap “Present”: a room is derived from this device’s fingerprint; open the control link on your phone and the screen link on a big display. The code is open source on GitHub.'},
  ],
  setup(g, {THREE}) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glossy(THREE, 0xF2C14E, {roughness: .3}), 27); g.add(im); this.im = im;
    this.tmp = {m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), v: new THREE.Vector3(), e: new THREE.Euler()};
  },
  update(p, {clock}) {
    const {m, q, s, v, e} = this.tmp, k = ease(ramp(p, .05, .6));
    for (let i = 0; i < 27; i++) { const x = i % 3 - 1, y = Math.floor(i / 3) % 3 - 1, z = Math.floor(i / 9) - 1, sp = lerp(2.2, 1.04, k);
      v.set(x * .34 * sp, y * .34 * sp, z * .34 * sp); q.setFromEuler(e.set((1 - k) * (i * 1.3), (1 - k) * (i * .7), 0)); m.compose(v, q, s.set(.32, .32, .32)); this.im.setMatrixAt(i, m); }
    this.im.instanceMatrix.needsUpdate = true; this.im.rotation.set(.4, clock * .3, 0);
  },
  cam: () => ({az: .6, el: .35, d: 4.4, shift: -.2}),
  draw(d) { d.text({zh: '你的手机', en: 'Your phone,'}, 1250, 430, {s: 72, w: 800}); d.text({zh: '你的大屏', en: 'your screen.'}, 1250, 530, {s: 72, w: 800, c: gold}); d.text('github.com/shizaishiwo323/scroll-remote', 1254, 640, {s: 28, w: 500, c: dim}); },
};

export const scenes = [title, voxels, flow, curve, how, end];
export const i18n = {
  title: {zh: 'Scroll Remote · 手机遥控的滚动式演示', en: 'Scroll Remote · a scroll deck with a phone remote'},
  h1: {zh: '手机遥控的滚动式演示', en: 'A scroll-driven deck with a phone remote'},
  sub: {zh: '讲解随滚动推进，三维可以拖动缩放；手机当遥控器，投影只显示舞台并实时跟随，放映链接可设有效期。', en: 'Narration advances as you scroll, 3D can be dragged and zoomed; your phone is the remote, the projector shows only the stage and follows in real time, and screen links expire.'},
  howto: {zh: '<div><kbd>滚动</kbd> 推进，往回滚倒放</div><div><kbd>拖动</kbd> 旋转三维，<kbd>Ctrl + 滚轮</kbd> 或双指缩放</div><div><kbd>页码</kbd> 点右下角页码，输入数字直接跳页</div><div><kbd>进度条</kbd> 按住底部进度条任意处拖动</div><div><kbd>放映</kbd> 右上角，生成控制链接与放映链接</div>',
    en: '<div><kbd>Scroll</kbd> to advance, scroll back to rewind</div><div><kbd>Drag</kbd> to rotate 3D, <kbd>Ctrl + wheel</kbd> or pinch to zoom</div><div><kbd>Page</kbd> click the page counter, type a number to jump</div><div><kbd>Timeline</kbd> press anywhere on the bottom bar and drag</div><div><kbd>Present</kbd> top right: get a control link and a screen link</div>'},
  end: {zh: '演示到此结束 · 代码开源于 GitHub', en: 'End of the demo · source on GitHub'},
};
