// XX校区“轻改造、强闭环”标准化智慧教室增量改造项目 · 手机遥控滚动式交互演示
// A scene = { title, steps[], setup(group, ctx)?, update(p, env)?, cam(p)?, draw(d, p, env)? }
import {clamp, lerp, ease, ramp, W, H} from './engine.js';

const GOLD = '#F2C14E';
const TEAL = '#2DD4BF';
const BLUE = '#60A5FA';
const CORAL = '#F87171';
const PURPLE = '#A78BFA';
const INK = '#F1F5F9';
const DIM = '#94A3B8';
const CARD = 'rgba(15,23,42,0.88)';
const LINE = 'rgba(148,163,184,0.22)';

const mat = (THREE, c, o = {}) => new THREE.MeshPhysicalMaterial({
  color: c, roughness: 0.32, metalness: 0.08, clearcoat: 0.6, clearcoatRoughness: 0.2, ...o,
});

function rbox(g, x, y, w, h, r, fill, stroke, lw = 2, alpha = 1) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha = clamp(alpha);
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  g.restore();
}

function pill(d, s, x, y, bg, fg = '#05080D', a = 1, sz = 26) {
  if (a <= 0) return;
  const w = d.width(s, 700, sz) + 34;
  rbox(d.g, x - w / 2, y - sz * 0.78, w, sz * 1.56, sz * 0.78, bg, null, 0, a);
  d.text(s, x, y + 1, {s: sz, w: 700, c: fg, a: 'center', alpha: a});
}

function pageHeader(d, num, title, sub, a = 1) {
  const g = d.g;
  d.text(num, 96, 86, {s: 26, w: 800, c: TEAL, alpha: a});
  d.text(title, 152, 86, {s: 46, w: 800, c: INK, alpha: a});
  if (sub) d.text(sub, 152, 138, {s: 24, w: 500, c: DIM, alpha: a});
  g.save();
  g.globalAlpha = clamp(a) * 0.35;
  g.strokeStyle = LINE;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(96, 168);
  g.lineTo(W - 96, 168);
  g.stroke();
  g.restore();
}

// ================================================================ 1. 封面与开场
const s1Cover = {
  title: {zh: '封面与项目定调', en: 'Project Overview'},
  steps: [
    {
      zh: '各位老师上午好。今天我们汇报的，是一间老教室的“轻改造、强闭环”升级方案：预算 15.95 万守住 16 万上限，暑期 45 天交工，先建 1 间样板间，再复制到全校。',
      en: 'Good morning. We present a light-retrofit, closed-loop smart classroom upgrade: ¥159.5k within a ¥160k cap, delivered in 45 summer days as a replicable 1+N pilot.',
    },
    {
      zh: '课上柳玉甜老师讲过一个反例：花 120 万建智慧校园、装了三百多个传感器，结果半年就彻底闲置了——不是东西差，是没人管、老师不敢用、坏了只能等原厂。今天只讲三件事：改了什么、怎么防烂尾、这笔账划不划算。',
      en: 'We directly address the ¥1.2M smart-campus failure abandoned after 6 months—not from bad hardware, but lack of ownership, teacher friction, and vendor lock-in.',
    },
  ],
  setup(g, {THREE}) {
    const root = new THREE.Group();
    // Stylized architectural classroom volume
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 2.4), mat(THREE, 0x1e293b));
    base.position.y = -0.6;
    root.add(base);
    const walls = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(3.2, 1.4, 2.4)),
      new THREE.LineBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.45})
    );
    walls.position.y = 0.1;
    root.add(walls);
    // Glowing 86" interactive display on front wall
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.72, 0.06),
      new THREE.MeshStandardMaterial({color: 0x2dd4bf, emissive: 0x0d9488, emissiveIntensity: 0.9, roughness: 0.2})
    );
    screen.position.set(0, 0.22, -1.12);
    root.add(screen);
    // Podium
    const podium = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.36, 0.35), mat(THREE, 0x475569));
    podium.position.set(0, -0.36, -0.65);
    root.add(podium);
    // 4 pulsing radar rings on ceiling
    this.rings = [];
    for (const [rx, rz] of [[0, -0.7], [-0.7, 0.2], [0.7, 0.2], [0, 0.75]]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.19, 32),
        new THREE.MeshBasicMaterial({color: 0xf2c14e, side: THREE.DoubleSide, transparent: true, opacity: 0.75})
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(rx, 0.74, rz);
      root.add(ring);
      this.rings.push(ring);
    }
    // Seats grid
    const seatMat = mat(THREE, 0x334155, {roughness: 0.6});
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.18), seatMat);
        seat.position.set(-1.05 + c * 0.42 + (c >= 3 ? 0.18 : 0), -0.47, -0.1 + r * 0.34);
        root.add(seat);
      }
    }
    g.add(root);
    this.root = root;
  },
  update(p, {clock}) {
    this.root.rotation.y = -0.35 + Math.sin(clock * 0.35) * 0.18 + p * 0.3;
    this.rings.forEach((r, i) => {
      const s = 0.85 + 0.32 * Math.sin(clock * 2.2 + i * 1.1);
      r.scale.set(s, s, 1);
      r.material.opacity = 0.35 + 0.45 * (1 - (s - 0.85) / 0.32);
    });
  },
  cam: () => ({az: 0.48, el: 0.38, d: 5.8, shift: 0.22}),
  draw(d, p) {
    const g = d.g;
    const gr = g.createLinearGradient(0, 0, 1180, 0);
    gr.addColorStop(0, 'rgba(5,8,13,0.95)');
    gr.addColorStop(0.75, 'rgba(5,8,13,0.78)');
    gr.addColorStop(1, 'rgba(5,8,13,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    d.text({zh: '物联网工程项目管理与管理经济 · 课程汇报', en: 'IoT Engineering Project Management & Economics'}, 110, 175, {s: 26, w: 700, c: TEAL});
    d.text({zh: '一间老教室的', en: 'Smart Classroom'}, 110, 295, {s: 78, w: 800, c: INK});
    d.text({zh: '“轻改造、强闭环”', en: 'Light Retrofit, Strong Loop'}, 110, 395, {s: 78, w: 800, c: GOLD});
    d.text({zh: '上课省心 · 下课省电 · 故障自报修 · 全校可复制', en: 'Zero-friction teaching · Auto energy saving · 1+N template'}, 110, 495, {s: 30, w: 500, c: DIM});

    // 3 hero KPI cards
    const kpis = [
      ['15.95 万', {zh: '预算上限 16 万（含储备金）', en: 'Cap ¥160k (incl. 10% reserve)'}, TEAL],
      ['45 天', {zh: '暑期窗口刚性交付', en: 'Summer CPM rigid delivery'}, BLUE],
      ['1 → N', {zh: '9 间打平 · 20 间稳赚', en: 'Break-even N=9 · Profit N=20'}, GOLD],
    ];
    kpis.forEach(([num, lbl, col], i) => {
      const a = ease(ramp(p, 0.02 + i * 0.08, 0.2 + i * 0.08));
      const x = 110 + i * 320;
      rbox(g, x, 585, 295, 165, 16, CARD, col, 2, a);
      d.text(num, x + 26, 648, {s: 52, w: 800, c: col, alpha: a});
      d.text(lbl, x + 26, 712, {s: 21, w: 500, c: DIM, alpha: a});
    });

    // Step 2 anti-pattern callout
    const a2 = ease(ramp(p, 0.45, 0.65));
    rbox(g, 110, 810, 935, 112, 14, 'rgba(248,113,113,0.12)', CORAL, 2, a2);
    d.text({zh: '直击反例：破除“120 万建智慧校园、6 个月彻底闲置”魔咒', en: 'Solving the ¥1.2M smart-campus 6-month abandonment trap'}, 142, 852, {s: 27, w: 700, c: CORAL, alpha: a2});
    d.text({zh: '核心三问：改了什么（P2–P6） · 怎么防烂尾（P7–P9） · 账划不划算（P10–P13）', en: 'Three questions: What changes · How to prevent failure · Economics'}, 142, 892, {s: 22, w: 500, c: INK, alpha: a2});
  },
};

// ================================================================ 2. 3D 智慧教室点位模型
const s2Classroom3D = {
  title: {zh: '到底改了什么：3D 教室防干扰点位', en: '3D Classroom Retrofit & Sensor Placement'},
  steps: [
    {
      zh: '看这间 60 到 80 座老教室的 3D 模型（手机上可直接拖动旋转）：第一处升级，换顺手“教学三大件”——反光投影换 86 寸防眩光 4K 大屏，装前后双机位录播，换充电座无线麦和吸顶拾音麦；旧空调、功放和光纤体检没坏全留着。',
      en: 'Step 1 (drag 3D model to orbit): Upgrade the core teaching trio—86" 4K anti-glare display, dual-camera recording, wireless & ceiling mics—while reusing healthy AC, audio amp, and fiber.',
    },
    {
      zh: '第二处升级，按课表自动管灯和空调：天花板装 4 个毫米波雷达，只感人不拍脸；走廊内墙 1.5 米高装 2 个四合一传感器，专门避开右边黄色西晒直射区和红色空调出风口 1.5 米禁装区，统一接到前左角设备柜里的边缘网关。',
      en: 'Step 2: 4 ceiling 24GHz mmWave radars (privacy-safe) + 2 inner-wall 4-in-1 sensors strictly outside the amber sunlight zone and red 1.5m AC airflow exclusion domes.',
    },
    {
      zh: '第三处升级，讲台嵌一块 4 键实体面板，平时全自动、断网随时接管。所有点位按沈迪科老师的原则，水电施工前签字定案，省得装完返工。',
      en: 'Step 3: A 4-key physical fallback panel embedded in the podium. All wiring points are signed off before MEP work begins.',
    },
  ],
  setup(g, {THREE}) {
    const room = new THREE.Group();
    // Floor & low architectural walls (12m x 9m mapped to 4.8 x 3.6 units)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.1, 3.6), mat(THREE, 0x111827, {roughness: 0.7}));
    floor.position.y = -0.05;
    room.add(floor);
    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(4.8, 1.45, 3.6)),
      new THREE.LineBasicMaterial({color: 0x475569, transparent: true, opacity: 0.6})
    );
    frame.position.y = 0.725;
    room.add(frame);

    // Seats (6 rows x 8 cols)
    const sMat = mat(THREE, 0x1e293b, {roughness: 0.7});
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 8; c++) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.2), sMat);
        seat.position.set(-1.62 + c * 0.44 + (c >= 4 ? 0.22 : 0), 0.08, -0.45 + r * 0.38);
        room.add(seat);
      }
    }

    // Group A: Teaching Trio (86" Screen, Dual Cams, Ceiling Mics, Podium)
    const trio = new THREE.Group();
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.85, 0.07),
      new THREE.MeshStandardMaterial({color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.85})
    );
    screen.position.set(0, 0.72, -1.74);
    trio.add(screen);
    // Side blackboards
    for (const bx of [-1.42, 1.42]) {
      const bb = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.75, 0.04), mat(THREE, 0x334155));
      bb.position.set(bx, 0.7, -1.76);
      trio.add(bb);
    }
    // Dual cameras
    const camMat = new THREE.MeshStandardMaterial({color: 0x60a5fa, emissive: 0x2563eb, emissiveIntensity: 0.7});
    const camRear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 16), camMat);
    camRear.rotation.x = -Math.PI / 2;
    camRear.position.set(0, 1.25, 1.72);
    trio.add(camRear);
    const camFront = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 16), camMat);
    camFront.rotation.x = Math.PI / 2;
    camFront.position.set(1.7, 1.25, -1.68);
    trio.add(camFront);
    // 2 ceiling mics
    const micMat = new THREE.MeshStandardMaterial({color: 0x2dd4bf, emissive: 0x0d9488, emissiveIntensity: 0.8});
    for (const mx of [-0.95, 0.95]) {
      const mic = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 16), micMat);
      mic.position.set(mx, 1.38, 0.15);
      trio.add(mic);
    }
    room.add(trio);
    this.trio = trio;

    // Group B: Sensors & Anti-interference Exclusion Zones
    const sens = new THREE.Group();
    // Right wall sunlit exclusion strip (amber)
    const sunZone = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 1.4, 3.45),
      new THREE.MeshBasicMaterial({color: 0xf59e0b, transparent: true, opacity: 0.22, depthWrite: false})
    );
    sunZone.position.set(2.16, 0.7, 0);
    sens.add(sunZone);
    // 2 AC units + red 1.5m exclusion domes
    for (const az of [-1.45, 1.45]) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.45), mat(THREE, 0xf87171));
      ac.position.set(2.15, 1.15, az);
      sens.add(ac);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.7, 24, 16),
        new THREE.MeshBasicMaterial({color: 0xef4444, transparent: true, opacity: 0.18, wireframe: true})
      );
      dome.position.set(2.1, 0.9, az);
      sens.add(dome);
    }
    // 4 ceiling mmWave radar cones
    this.cones = [];
    for (const [rx, rz] of [[0, -1.2], [-0.95, 0.4], [0.95, 0.4], [0, 1.1]]) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.46, 0.95, 24, 1, true),
        new THREE.MeshBasicMaterial({color: 0xf2c14e, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false})
      );
      cone.position.set(rx, 0.92, rz);
      sens.add(cone);
      const dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshStandardMaterial({color: 0xf2c14e, emissive: 0xd97706, emissiveIntensity: 0.8}));
      dot.position.set(rx, 1.4, rz);
      sens.add(dot);
      this.cones.push(cone);
    }
    // 2 inner-wall 4-in-1 sensors (left wall, emerald)
    const s4Mat = new THREE.MeshStandardMaterial({color: 0x34d399, emissive: 0x059669, emissiveIntensity: 0.9});
    for (const sz of [-0.35, 0.45]) {
      const s4 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.18), s4Mat);
      s4.position.set(-2.36, 0.65, sz);
      sens.add(s4);
    }
    // Equipment rack (front-left corner)
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, 0.42), mat(THREE, 0x3b82f6));
    rack.position.set(-2.12, 0.36, -1.42);
    sens.add(rack);
    room.add(sens);
    this.sens = sens;

    // Group C: Podium + glowing 4-key physical panel
    const pod = new THREE.Group();
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.45, 0.46), mat(THREE, 0x475569));
    desk.position.set(0, 0.225, -1.15);
    pod.add(desk);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.06, 0.18),
      new THREE.MeshStandardMaterial({color: 0xf87171, emissive: 0xdc2626, emissiveIntensity: 1.0})
    );
    panel.position.set(-0.28, 0.48, -1.15);
    pod.add(panel);
    room.add(pod);
    this.pod = pod;
    this.panel = panel;
    this.room = room;
    g.add(room);
  },
  update(p, {clock}) {
    const k2 = ease(ramp(p, 0.32, 0.48));
    const k3 = ease(ramp(p, 0.66, 0.8));
    this.sens.visible = k2 > 0.02;
    this.sens.scale.setScalar(lerp(0.85, 1, k2));
    this.cones.forEach((c, i) => {
      c.material.opacity = k2 * (0.12 + 0.1 * Math.sin(clock * 2.5 + i));
    });
    this.panel.material.emissiveIntensity = 0.4 + k3 * (1.2 + 0.5 * Math.sin(clock * 4));
    this.room.rotation.y = Math.sin(clock * 0.2) * 0.08;
  },
  cam: p => ({
    az: lerp(0.45, -0.32, ease(ramp(p, 0.32, 0.75))),
    el: lerp(0.58, 0.88, ease(ramp(p, 0.32, 0.75))),
    d: lerp(7.6, 6.9, ease(ramp(p, 0.66, 0.9))),
    shift: -0.17,
  }),
  draw(d, p) {
    pageHeader(d, '02', {zh: '到底改了什么？60–80 座老教室只做三处升级', en: 'What Changes? Just 3 Focused Upgrades'},
      {zh: '可直接在手机/屏幕拖动旋转 3D 教室模型 · 实时同步大屏', en: 'Drag to orbit the 3D classroom model · synced live to projector'});

    const cards = [
      {
        n: '01', col: BLUE, t: {zh: '换顺手“教学三大件”', en: 'Core Teaching Trio'},
        b: {zh: '86 寸防眩光大屏 + 双机位录播\n无线/吸顶麦；旧空调功放全利旧', en: '86" 4K display + dual-cam recording\nMics upgraded; AC & amp reused'},
        on: p < 0.36 ? 1 : 0.45,
      },
      {
        n: '02', col: TEAL, t: {zh: '按课表自动管灯和空调', en: 'Schedule-Driven Automation'},
        b: {zh: '4 个吸顶雷达（不拍脸）+ 内墙传感\n避开西晒与空调风口 1.5m 禁装区', en: '4 ceiling mmWave radars + wall sensors\nOutside sunlight & 1.5m AC zones'},
        on: p >= 0.33 && p < 0.68 ? 1 : p >= 0.68 ? 0.45 : 0.22,
      },
      {
        n: '03', col: CORAL, t: {zh: '讲台留 4 个实体按键', en: '4-Key Physical Fallback'},
        b: {zh: '平时全自动，断网/死机按键接管\n水电施工前签字定案全部点位', en: 'Auto daily; manual override anytime\nPoints signed off before wiring'},
        on: p >= 0.66 ? 1 : 0.22,
      },
    ];
    cards.forEach((c, i) => {
      const y = 215 + i * 255;
      rbox(d.g, 1300, y, 525, 225, 18, CARD, c.col, c.on > 0.8 ? 3 : 1.5, c.on);
      d.text(c.n, 1335, y + 52, {s: 32, w: 800, c: c.col, alpha: c.on});
      d.text(c.t, 1398, y + 52, {s: 30, w: 800, c: INK, alpha: c.on});
      const lines = d.T(c.b).split('\n');
      lines.forEach((ln, li) => d.text(ln, 1335, y + 122 + li * 42, {s: 23, w: 500, c: DIM, alpha: c.on}));
    });
  },
};

// ================================================================ 3. 克制的边界
const s3Scope = {
  title: {zh: '克制的边界：做什么 vs 坚决不做', en: 'Strict Scope & Non-Negotiables'},
  steps: [
    {
      zh: '守住 16 万和 45 天，秘诀就一条：把范围卡死，不贪多。左边是体检合格全保留的利旧设备和本期必装核心项；门口 10 寸电子班牌只是可选项，钱紧第一个砍它。',
      en: 'Keeping ¥160k and 45 days requires ruthless scope control: reuse healthy assets, install core closed-loop hardware, keep the 10" PoE door sign optional.',
    },
    {
      zh: '重点看右边红框，四样东西坚决不碰：刷卡门禁控锁、人脸识别考勤与抬头率监控、复杂 AI 预测大屏、独立学生 App。把容易超支、拖工期、惹隐私争议的东西挡在门外，三条红线才能同时守住。',
      en: 'Four strict exclusions—door-lock card access, facial recognition/attention tracking, AI forecast dashboards, and standalone student apps—prevent budget and privacy blowups.',
    },
  ],
  draw(d, p) {
    pageHeader(d, '03', {zh: '克制的边界：能留的旧设备全留，花哨功能坚决不做', en: 'Scope Discipline: Reuse Everything Healthy, Cut All Bloat'},
      {zh: '先定“不做什么”，才能守住 15.95 万预算与 45 天暑期窗口', en: 'Defining exclusions first protects both budget and schedule'});

    const a1 = ease(ramp(p, 0.02, 0.22));
    const a2 = ease(ramp(p, 0.42, 0.65));

    // Left panel: Reuse + Core
    rbox(d.g, 96, 210, 840, 225, 18, CARD, TEAL, 2.5, a1);
    d.text({zh: '利旧复用（体检合格全保留）', en: 'Reused Assets (Verified Healthy)'}, 136, 268, {s: 30, w: 800, c: TEAL, alpha: a1});
    d.text({zh: '既有空调主机  ·  照明基础线路  ·  功放音响  ·  校园网光纤', en: 'Existing AC units · Base lighting circuits · Audio amp · Campus fiber'}, 136, 350, {s: 26, w: 600, c: INK, alpha: a1});

    rbox(d.g, 96, 465, 840, 390, 18, CARD, BLUE, 2.5, a1);
    d.text({zh: '本期必选闭环（零外部审批依赖）', en: 'Core Scope (Zero External Approval Dependency)'}, 136, 522, {s: 30, w: 800, c: BLUE, alpha: a1});
    const core = [
      {zh: '• 86 寸 4K 防眩光互动大屏 + 双机位高清录播 + 无线/吸顶麦', en: '• 86" 4K anti-glare display + dual-cam recording + mics'},
      {zh: '• 24GHz 毫米波存在雷达 ×4 + 温湿度/CO₂/光照四合一传感 ×2', en: '• 24GHz mmWave radar ×4 + 4-in-1 env sensors ×2'},
      {zh: '• 工业级边缘网关 + 讲台物理 4 键面板 + 教务课表轻量对接', en: '• Industrial edge gateway + 4-key panel + lightweight timetable'},
      {zh: '• 可选仅 1 项：门口 10 寸 PoE 班牌（预算紧张优先砍）', en: '• Only 1 optional item: 10" PoE door display (first to cut)'},
    ];
    core.forEach((ln, i) => d.text(ln, 136, 600 + i * 62, {s: 24, w: 500, c: i === 3 ? GOLD : INK, alpha: a1}));

    // Right panel: Strictly Excluded
    rbox(d.g, 984, 210, 840, 645, 18, 'rgba(248,113,113,0.08)', CORAL, 3, a2);
    d.text({zh: '坚决不做（源头杜绝超支与争议）', en: 'Strictly Excluded'}, 1028, 272, {s: 34, w: 800, c: CORAL, alpha: a2});
    const excl = [
      [{zh: '✕  刷卡门禁与一卡通控锁', en: '✕  Card-swipe door lock control'}, {zh: '规避跨部门审批与消防合规风险', en: 'Avoids fire-safety & multi-dept approval traps'}],
      [{zh: '✕  人脸识别考勤 / 抬头率监控', en: '✕  Face ID & attention tracking'}, {zh: '零视觉隐私争议，毫米波雷达只感人', en: 'Zero privacy risk; mmWave senses presence only'}],
      [{zh: '✕  AI 预测算法与炫酷复杂大屏', en: '✕  AI forecasting & flashy dashboards'}, {zh: '不堆无运维价值的高溢价噱头', en: 'No high-cost gimmicks nobody maintains'}],
      [{zh: '✕  独立新建学生手机 App', en: '✕  Standalone student mobile app'}, {zh: '复用校内企微/钉钉，零推广成本', en: 'Reuse campus WeCom/DingTalk'}],
    ];
    excl.forEach(([t, sub], i) => {
      const ia = ease(ramp(p, 0.45 + i * 0.08, 0.62 + i * 0.08));
      const y = 345 + i * 120;
      rbox(d.g, 1024, y, 760, 96, 12, 'rgba(15,23,42,0.75)', 'rgba(248,113,113,0.4)', 1.5, ia);
      d.text(t, 1054, y + 34, {s: 28, w: 800, c: CORAL, alpha: ia});
      d.text(sub, 1054, y + 70, {s: 21, w: 500, c: DIM, alpha: ia});
    });

    // Bottom 3 redlines bar
    rbox(d.g, 96, 900, 1728, 92, 14, CARD, GOLD, 2, Math.max(a1, a2));
    d.text({zh: '三条交付硬红线：   预算 15.95 万 ≤ 16.00 万     |     暑期 45 天刚性交付     |     本期仅改 1 间样板间',
      en: 'Three Hard Redlines:   CAPEX ¥159.5k ≤ ¥160k   |   45-Day Summer Window   |   1 Replicable Pilot Room'},
      W / 2, 946, {s: 26, w: 800, c: GOLD, a: 'center', alpha: Math.max(a1, a2)});
  },
};

// ================================================================ 4. 电气安全与断网兜底
const s4Fallback = {
  title: {zh: '电气安全与断网物理兜底', en: 'Electrical Safety & Zero-Downtime Fallback'},
  steps: [
    {
      zh: '老师上台最怕设备抽风耽误上课。用电先守四条规矩：电表只读电量不控空调；旧空调走专用控制口保护压缩机；大屏、功放和录播走软开关机，严禁拉闸硬断电；照明分三路走额定功率继电器。',
      en: 'Four electrical safety rules: meters read-only, AC uses dedicated RS485/IR port, display/audio/recording soft-switch only, lighting uses rated relays.',
    },
    {
      zh: '平时按课表自动开，不用老师打卡确认。讲台留四个大按键：上课、板书护眼、讨论和一键下课，其中下课键长按 3 秒或二次确认防误碰。',
      en: 'Schedule automation runs by default; the podium keeps 4 tactile keys (Class, Board, Discuss, End-Class with 3s hold) for effortless override.',
    },
    {
      zh: '最关键的是断网甚至网关死机演练：看右图，哪怕网线拔掉、网关彻底宕机，讲台 4 键仍通过硬线旁路直控照明，大屏和录播用遥控器或机身按键照样开。拔网线实测 2 秒内接管，传统教室 100% 可用。',
      en: 'Even if the network drops or the gateway dies, the 4-key panel drives lighting via hardwired bypass and A/V runs locally—tested ≤ 2s takeover, 100% uptime.',
    },
  ],
  draw(d, p, {clock}) {
    pageHeader(d, '04', {zh: '断网甚至网关死机，传统教室模式仍 100% 可用', en: 'Network Down or Gateway Dead: 100% Classroom Uptime'},
      {zh: '严禁粗暴硬断电 · 讲台 4 键硬线旁路 · 拔网线实测接管 ≤ 2 秒', en: 'No hard power-cuts · Hardwired bypass · Tested ≤ 2s manual takeover'});

    const a1 = ease(ramp(p, 0.02, 0.18));
    const a2 = ease(ramp(p, 0.34, 0.50));
    const a3 = ease(ramp(p, 0.68, 0.84));

    // Left: 4 electrical safety rules
    d.text({zh: '电气安全四条死红线', en: '4 Electrical Safety Redlines'}, 96, 224, {s: 30, w: 800, c: TEAL, alpha: a1});
    const rules = [
      ['RS485 电能计量', {zh: '只采电量数据，绝不代替空调控制器', en: 'Read-only metering; never cuts AC power'}],
      ['既有空调主机', {zh: '走专用 RS485 / 红外控制口，保护压缩机', en: 'Dedicated RS485/IR control; protects compressor'}],
      ['大屏 / 功放 / 录播', {zh: '走 RS232 或网络软开关机，支持遥控与机身键', en: 'Soft RS232/IP power + IR remote & physical buttons'}],
      ['三回路分区照明', {zh: '走额定功率继电器，接讲台物理面板硬线旁路', en: 'Rated relays wired directly to 4-key bypass'}],
    ];
    rules.forEach(([h, b], i) => {
      const y = 266 + i * 165;
      rbox(d.g, 96, y, 760, 140, 16, CARD, LINE, 2, a1);
      rbox(d.g, 96, y, 10, 140, 5, TEAL, null, 0, a1);
      d.text(h, 134, y + 48, {s: 28, w: 800, c: INK, alpha: a1});
      d.text(b, 134, y + 98, {s: 23, w: 500, c: DIM, alpha: a1});
    });

    // Right top: 4-key podium panel
    rbox(d.g, 920, 210, 904, 340, 18, CARD, GOLD, 2.5, Math.max(0.3, a2));
    d.text({zh: '讲台物理 4 键面板（零学习成本）', en: '4-Key Podium Panel (Zero Learning Curve)'}, 960, 265, {s: 30, w: 800, c: GOLD, alpha: Math.max(0.3, a2)});
    const keys = [
      ['① 上课', {zh: '大屏+照明+扩声', en: 'All on'}, TEAL],
      ['② 板书护眼', {zh: '调暗前排护眼', en: 'Board mode'}, BLUE],
      ['③ 讨论', {zh: '全亮+大屏待机', en: 'Discuss'}, PURPLE],
      ['④ 一键下课', {zh: '长按 3s 防误触', en: 'Hold 3s'}, CORAL],
    ];
    keys.forEach(([k, sub, col], i) => {
      const kx = 960 + i * 212;
      const pulse = a3 > 0.5 && i === 0 ? 0.85 + 0.15 * Math.sin(clock * 6) : 1;
      rbox(d.g, kx, 320, 192, 185, 16, 'rgba(30,41,59,0.9)', col, 3, Math.max(0.3, a2) * pulse);
      d.text(k, kx + 96, 388, {s: 27, w: 800, c: col, a: 'center', alpha: Math.max(0.3, a2)});
      d.text(sub, kx + 96, 448, {s: 20, w: 500, c: INK, a: 'center', alpha: Math.max(0.3, a2)});
    });

    // Right bottom: Live outage simulation box
    const g = d.g;
    rbox(g, 920, 588, 904, 336, 18, a3 > 0.3 ? 'rgba(45,212,191,0.08)' : CARD, a3 > 0.3 ? TEAL : LINE, 2.5, Math.max(0.25, a3));
    d.text({zh: '断网 / 网关宕机实测兜底链路', en: 'Live Outage Bypass Path'}, 960, 642, {s: 28, w: 800, c: a3 > 0.3 ? TEAL : DIM, alpha: Math.max(0.25, a3)});

    // Gateway node (flashes red when a3 > 0.3)
    const dead = a3 > 0.3;
    rbox(g, 960, 690, 240, 86, 12, dead ? 'rgba(248,113,113,0.18)' : 'rgba(59,130,246,0.15)', dead ? CORAL : BLUE, 2, Math.max(0.3, a3));
    d.text(dead ? {zh: '✕ 网关宕机/断网', en: '✕ Gateway Dead'} : {zh: '边缘网关在线', en: 'Gateway Online'}, 1080, 733, {s: 22, w: 800, c: dead ? CORAL : BLUE, a: 'center', alpha: Math.max(0.3, a3)});

    // Hardwire bypass path (pulses emerald)
    rbox(g, 960, 804, 240, 86, 12, 'rgba(45,212,191,0.18)', TEAL, 2.5, Math.max(0.3, a3));
    d.text({zh: '讲台 4 键硬线旁路', en: '4-Key Hardwire'}, 1080, 847, {s: 22, w: 800, c: TEAL, a: 'center', alpha: Math.max(0.3, a3)});

    // Animated signal dot along bypass
    g.save();
    g.globalAlpha = Math.max(0.3, a3);
    g.strokeStyle = TEAL;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(1200, 847);
    g.lineTo(1380, 847);
    g.stroke();
    if (dead) {
      const u = (clock * 1.1) % 1;
      g.fillStyle = GOLD;
      g.beginPath();
      g.arc(lerp(1205, 1375, u), 847, 9, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // Target: 100% uptime badge
    rbox(g, 1385, 690, 400, 200, 16, 'rgba(15,23,42,0.95)', TEAL, 3, Math.max(0.3, a3));
    d.text('100%', 1585, 762, {s: 74, w: 800, c: TEAL, a: 'center', alpha: Math.max(0.3, a3)});
    d.text({zh: '传统教室可用 · 接管 ≤ 2 秒', en: 'Classroom Uptime · ≤ 2s'}, 1585, 845, {s: 23, w: 700, c: INK, a: 'center', alpha: Math.max(0.3, a3)});
  },
};

// ================================================================ 5. 五层开放架构（3D 悬浮分层塔）
const s5Arch3D = {
  title: {zh: '五层开放架构：自下而上各司其职', en: '5-Layer Open Architecture (3D Stack)'},
  steps: [
    {
      zh: '第五页看左边的 3D 五层架构塔，从下往上过一遍：最底层 L1 设备层管采集和干活，雷达和环境传感只采集，电表只读不控，空调大屏各走安全控制口。',
      en: 'Layer 1 (Devices): radars and 4-in-1 sensors read only; meters never switch power; AC and displays use dedicated safe control ports.',
    },
    {
      zh: '往上 L2 物理通信层强弱电分开，大屏空调照明走独立强电，PoE 只供摄像机和网关，4G 只在断网时当备用；L3 网络层全用开放协议（Modbus RTU、ONVIF/RTSP、MQTT/HTTPS），划进独立物联网 VLAN。',
      en: 'Layer 2 (Physical): strict high/low-voltage split, PoE for low-power devices, 4G failover only. Layer 3 (Network): open Modbus/ONVIF/MQTT on isolated IoT VLAN.',
    },
    {
      zh: 'L4 数据层把规则下沉到本地边缘网关，SQLite 断网缓存一周，业务数据留校内不出校；最顶层 L5 交互层靠讲台 4 键兜底，故障码 40 秒推给电教老师企微或钉钉。五层解耦，十年不被厂商绑死。',
      en: 'Layer 4 (Data): local edge gateway with 7-day SQLite cache; campus data never leaves campus. Layer 5 (Interaction): 4-key podium + 40s fault alert to staff.',
    },
  ],
  setup(g, {THREE}) {
    const stack = new THREE.Group();
    const cols = [0x3b82f6, 0x14b8a6, 0xf59e0b, 0x8b5cf6, 0xef4444]; // L1 -> L5
    this.slabs = [];
    for (let i = 0; i < 5; i++) {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.16, 1.9),
        new THREE.MeshPhysicalMaterial({color: cols[i], roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85, emissive: cols[i], emissiveIntensity: 0.15})
      );
      slab.position.y = -1.2 + i * 0.62;
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(slab.geometry),
        new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.35})
      );
      slab.add(edge);
      stack.add(slab);
      this.slabs.push(slab);
    }
    // Vertical data particles flowing up/down
    this.dots = [];
    for (let i = 0; i < 16; i++) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 10, 10),
        new THREE.MeshBasicMaterial({color: i % 2 === 0 ? 0xf2c14e : 0x2dd4bf})
      );
      const ang = (i / 16) * Math.PI * 2;
      dot.userData = {x: Math.cos(ang) * 0.75, z: Math.sin(ang) * 0.52, off: i / 16, dir: i % 2 === 0 ? 1 : -1};
      stack.add(dot);
      this.dots.push(dot);
    }
    g.add(stack);
    this.stack = stack;
  },
  update(p, {clock}) {
    const activeMax = p < 0.34 ? 0 : p < 0.67 ? 2 : 4;
    const activeMin = p < 0.34 ? 0 : p < 0.67 ? 1 : 3;
    this.slabs.forEach((s, i) => {
      const isAct = i >= activeMin && i <= activeMax;
      s.material.emissiveIntensity = isAct ? 0.55 + 0.15 * Math.sin(clock * 3) : 0.08;
      s.material.opacity = isAct ? 0.95 : 0.35;
      s.scale.x = lerp(s.scale.x, isAct ? 1.07 : 0.98, 0.12);
      s.scale.z = lerp(s.scale.z, isAct ? 1.07 : 0.98, 0.12);
    });
    this.dots.forEach(d => {
      const u = (clock * 0.28 * d.userData.dir + d.userData.off + 10) % 1;
      d.position.set(d.userData.x, lerp(-1.25, 1.35, u), d.userData.z);
    });
    this.stack.rotation.y = 0.35 + Math.sin(clock * 0.25) * 0.12;
  },
  cam: () => ({az: 0.55, el: 0.32, d: 6.4, shift: -0.22}),
  draw(d, p) {
    pageHeader(d, '05', {zh: '五层开放架构：自下而上各司其职，十年不被厂商绑死', en: '5-Layer Open Architecture: Zero Vendor Lock-In'},
      {zh: 'L1→L5 层层解耦 · 全开放协议 · 数据不出校', en: 'Decoupled L1→L5 · Open protocols · On-campus data only'});

    const layers = [
      ['L5 交互层', CORAL, {zh: '讲台 4 键物理兜底 · 故障码 40s 直推企微/钉钉 · 可选 PoE 班牌', en: '4-key podium · 40s fault alerts · Optional PoE sign'}, p >= 0.67],
      ['L4 数据层', PURPLE, {zh: '规则下沉边缘网关（SQLite 断网缓存一周）· 业务数据留校内', en: 'Edge gateway (7-day SQLite cache) · Data stays on campus'}, p >= 0.67],
      ['L3 网络层', GOLD, {zh: '全开放协议：Modbus RTU / ONVIF / RTSP / MQTT / HTTPS · 独立 VLAN', en: 'Open protocols: Modbus / ONVIF / MQTT / HTTPS · IoT VLAN'}, p >= 0.34 && p < 0.67],
      ['L2 物理通信层', TEAL, {zh: '强弱电分离 · PoE 限小功率设备 · RS485 总线 · 4G 仅断网备用', en: 'High/low voltage split · PoE · RS485 bus · 4G failover only'}, p >= 0.34 && p < 0.67],
      ['L1 设备层', BLUE, {zh: '雷达/四合一传感只采集 · 电表只读不控 · 空调/大屏专用安全口', en: 'Sensors read-only · Meters read-only · Safe AC/AV ports'}, p < 0.34],
    ];
    layers.forEach(([name, col, desc, act], i) => {
      const y = 206 + i * 162;
      const a = act ? 1 : 0.36;
      rbox(d.g, 920, y, 904, 140, 14, CARD, col, act ? 3 : 1.5, a);
      rbox(d.g, 920, y, 12, 140, 6, col, null, 0, a);
      d.text(name, 958, y + 46, {s: 30, w: 800, c: col, alpha: a});
      d.text(desc, 958, y + 98, {s: 23, w: 500, c: INK, alpha: a});
    });
  },
};

// ================================================================ 6. 接口降级预案
const s6Degrade = {
  title: {zh: '接口降级预案：没网没接口也能交差', en: 'Zero-Blocker Interface Fallback'},
  steps: [
    {
      zh: '高校项目最怕信息中心或教务处不批接口，所以我们提前铺好了退路：本地上课、照明、扩声、大屏和手动录播这五项核心功能，零审批就能交付验收。',
      en: 'Five core classroom functions—teaching, lighting, audio, 86" display, and manual recording—deliver with zero external approvals.',
    },
    {
      zh: '开工第 15 天若还没拿到授权，直接切三路降级：教务课表改每周 CSV 导入加讲台按键；录播先存主机本地硬盘、夜间批量上传；能耗先存网关本地，4G 只报故障码、不带个人信息。七类常见异常也全都有现成兜底。',
      en: 'If approvals stall by Day 15, three clean fallbacks engage automatically (CSV timetable, local recording upload, SQLite cache + fault-code-only 4G) without delaying Day 45.',
    },
  ],
  draw(d, p) {
    pageHeader(d, '06', {zh: '学校不给接口也不耽误交付：三路无缝降级预案', en: 'Zero Approval Bottlenecks: 3 Seamless Fallbacks'},
      {zh: '5 项必保基线零外部审批依赖 · 第 15 天未获授权即切本地降级', en: '5 core baselines need zero approval · Day-15 automatic switch'});

    const a1 = ease(ramp(p, 0.02, 0.22));
    const a2 = ease(ramp(p, 0.45, 0.68));

    rbox(d.g, 96, 206, 1728, 108, 16, 'rgba(45,212,191,0.12)', TEAL, 2.5, a1);
    d.text({zh: '5 项必保交付基线（零审批依赖）：  本地授课  ·  三路照明  ·  无线/吸顶扩声  ·  86 寸互动大屏  ·  手动高清录播',
      en: '5 Zero-Approval Baselines:  Local Teaching · 3-Zone Lighting · Audio · 86" Display · Manual HD Recording'},
      W / 2, 260, {s: 27, w: 800, c: TEAL, a: 'center', alpha: a1});

    const paths = [
      ['01', {zh: '教务课表 API 受阻', en: 'Timetable API Blocked'}, {zh: '标准 CSV 周度导入网关\n+ 讲台物理 4 键触发', en: 'Weekly CSV import\n+ 4-key podium trigger'}, {zh: '✓ 获批后零改造切回 API', en: '✓ Zero-rework API switch'}, BLUE],
      ['02', {zh: '录播存储平台受阻', en: 'Recording Platform Blocked'}, {zh: '录播主机本地硬盘暂存\n+ 课后 / 夜间批量上传', en: 'Local host disk buffer\n+ overnight batch upload'}, {zh: '✓ 不断录、保留音画同步', en: '✓ Uninterrupted A/V sync'}, PURPLE],
      ['03', {zh: '能耗运维接口受阻', en: 'Energy/Ops API Blocked'}, {zh: '边缘网关 SQLite 本地缓存\n+ 4G 仅上报设备故障码', en: 'Gateway SQLite cache\n+ 4G fault codes only'}, {zh: '✓ 数据不断档、不带人名', en: '✓ No gaps, zero PII'}, GOLD],
    ];
    paths.forEach(([n, h, b, ok, col], i) => {
      const ia = ease(ramp(p, 0.44 + i * 0.08, 0.62 + i * 0.08));
      const x = 96 + i * 590;
      rbox(d.g, x, 354, 548, 430, 18, CARD, col, 2.5, ia);
      d.text(n, x + 36, 418, {s: 42, w: 800, c: col, alpha: ia});
      d.text(h, x + 106, 418, {s: 30, w: 800, c: INK, alpha: ia});
      const lns = d.T(b).split('\n');
      lns.forEach((ln, li) => d.text(ln, x + 36, 526 + li * 48, {s: 26, w: 600, c: INK, alpha: ia}));
      rbox(d.g, x + 36, 686, 476, 64, 12, 'rgba(45,212,191,0.12)', TEAL, 1.5, ia);
      d.text(ok, x + 274, 718, {s: 23, w: 700, c: TEAL, a: 'center', alpha: ia});
    });

    rbox(d.g, 96, 826, 1728, 152, 16, CARD, LINE, 2, a2);
    d.text({zh: '7 类运行异常全兜底', en: 'All 7 Runtime Anomalies Covered'}, 136, 872, {s: 26, w: 800, c: GOLD, alpha: a2});
    d.text({zh: '临时调课 / 提前进入（物理键接管） · 课后滞留（雷达每 15 min 复检） · 课表断网（缓存一周） · 静坐 4h 零误断 · 心跳 10s×3 超时 40s 告警',
      en: 'Ad-hoc class / early entry (4-key) · Stay-behind (15m radar) · 7-day offline cache · 4h seated 0 false-off · 40s heartbeat alert'},
      136, 930, {s: 23, w: 500, c: INK, alpha: a2});
  },
};

// ================================================================ 7. 干系人签字 & 暑期 45 天甘特图
const s7Schedule = {
  title: {zh: '干系人签字与暑期 45 天甘特图', en: 'Stakeholder Sign-Off & 45-Day CPM Gantt'},
  steps: [
    {
      zh: '建法讲清了，再聊怎么管才不扯皮。屠丽宏老师讲过，沟通经常占到项目执行的六到八成。我们用沈迪科老师的甲方四类角色，立项前 4 天就把师生、有一票否决权的信息中心、教务资产处和电教内部教练四方诉求签成书面确认，锁死需求。',
      en: 'First 4 days: lock scope via written sign-off across 4 stakeholder roles—faculty/students, IT Center (veto holder), Academic/Asset Office, and A/V Ops coach.',
    },
    {
      zh: '看暑期 45 天甘特图：红色条是零时差关键路径，最卡脖子的是中间 T5 这 14 天商用设备供货——拖一天开学就延期，所以我们第 10 天提前锁单，并在合同写好替代型号。',
      en: 'In the 45-day summer CPM schedule, red bars mark the zero-float critical path—dominated by T5 (14-day hardware delivery), locked on Day 10 with contract substitutes.',
    },
    {
      zh: '两条蓝色并行线都留足了缓冲：T6 隐蔽施工 8 天留 8 天时差，T7 软件对接 10 天留 11 天时差，第 15 天拿不到接口直接切降级，完全不拖总工期。6 人团队分工不重叠。',
      en: 'Two parallel blue tracks hold generous float—T6 cabling (8d float) and T7 software integration (11d float)—so Day-15 fallback never threatens the 45-day deadline.',
    },
  ],
  draw(d, p) {
    const g = d.g;
    if (p < 0.34) {
      const a = ease(ramp(p, 0.02, 0.16));
      pageHeader(d, '07', {zh: '先让四类人书面签字，前置消除 60%–80% 沟通扯皮', en: 'Written Sign-Off First: Prevent 60%–80% Misalignment'},
        {zh: '屠丽宏沟通占比规律 + 沈迪科甲方四类角色 · T1 立项前 4 天锁死基线', en: 'Locked in T1 (Days 0–4) before any hardware order or wiring'}, a);
      const rows = [
        ['使用者', '授课教师 / 学生', '零学习成本、不断课、视听清晰', '课表自动启动 + 物理 4 键兜底 + 1 页速查指引', BLUE],
        ['技术把关者', '校信息中心（一票否决）', '数据不出校、拒绝封闭协议与新账号', '独立物联网 VLAN + 开放协议 + 复用统一认证', CORAL],
        ['决策者', '教务处 / 资产处', '16 万不超支、暑期按期开课、算清长账', 'CAPEX 15.95 万 + 45 天 CPM + 5 年 TCO 模型', GOLD],
        ['内部教练', '电教中心管理员', '管线清晰好维护、故障主动报警不救火', '前置定稿点位 + 40 秒告警闭环 + 减负 120 h/年', TEAL],
      ];
      rows.forEach(([role, dept, want, prom, col], i) => {
        const y = 216 + i * 192;
        const ra = ease(ramp(p, 0.04 + i * 0.04, 0.16 + i * 0.04));
        rbox(g, 96, y, 1728, 162, 16, CARD, col, 2.5, ra);
        rbox(g, 96, y, 14, 162, 7, col, null, 0, ra);
        d.text(role, 140, y + 58, {s: 32, w: 800, c: col, alpha: ra});
        d.text(dept, 140, y + 114, {s: 23, w: 600, c: INK, alpha: ra});
        d.text('核心诉求：' + want, 520, y + 58, {s: 25, w: 500, c: DIM, alpha: ra});
        d.text('书面承诺：' + prom, 520, y + 114, {s: 26, w: 700, c: INK, alpha: ra});
        pill(d, '✓ T1 签字', 1715, y + 81, col, '#05080D', ra, 22);
      });
      return;
    }

    // Steps 2–3: Animated 45-Day CPM Gantt
    const ga = ease(ramp(p, 0.34, 0.44));
    const drawProg = ease(ramp(p, 0.36, 0.72));
    const showFloat = ease(ramp(p, 0.66, 0.82));
    pageHeader(d, '08', {zh: '暑期 45 天刚性排期：死盯 14 天供货关键路径', en: '45-Day Summer CPM: Watch the 14-Day Supply Critical Path'},
      {zh: '红条 = 零时差关键路径 · 蓝条 = 并行非关键任务（含总时差缓冲）', en: 'Red = zero-float critical path · Blue = parallel tasks with float'}, ga);

    const tasks = [
      ['T1 需求确认与干系人签字', 0, 4, true, 0],
      ['T2 现场勘测与利旧体检', 0, 4, true, 0],
      ['T3 详细方案与点位布线图', 4, 10, true, 0],
      ['T4 设备比选与长周期下单', 10, 12, true, 0],
      ['T5 成熟商用设备供货与检验', 12, 26, true, 0],
      ['T6 强弱电隐蔽施工与中间验收', 10, 18, false, 8],
      ['T7 轻量软件对接与网关开发', 10, 20, false, 11],
      ['T8 设备安装与利旧对接', 26, 31, true, 0],
      ['T9 全链路联调、压测与断网演练', 31, 39, true, 0],
      ['T10 暑期初验、培训与 SOP 交付', 39, 45, true, 0],
    ];

    const X0 = 540, X1 = 1480, Y0 = 215, rowH = 74;
    // Grid lines every 5 days
    g.save();
    g.globalAlpha = ga * 0.28;
    g.strokeStyle = LINE;
    g.lineWidth = 1.5;
    for (let day = 0; day <= 45; day += 5) {
      const gx = lerp(X0, X1, day / 45);
      g.beginPath();
      g.moveTo(gx, Y0 - 10);
      g.lineTo(gx, Y0 + 10 * rowH);
      g.stroke();
      d.text(day === 0 ? '0' : `D${day}`, gx, Y0 + 10 * rowH + 26, {s: 20, w: 600, c: DIM, a: 'center', alpha: ga});
    }
    g.restore();

    tasks.forEach(([name, es, ef, crit, tf], i) => {
      const y = Y0 + i * rowH;
      const dur = ef - es;
      d.text(name, X0 - 22, y + 32, {s: 23, w: crit ? 700 : 500, c: crit ? INK : BLUE, a: 'right', alpha: ga});
      const curEf = Math.min(ef, 45 * drawProg);
      if (curEf > es) {
        const bx = lerp(X0, X1, es / 45);
        const bw = lerp(X0, X1, curEf / 45) - bx;
        rbox(g, bx, y + 10, Math.max(8, bw), 44, 8, crit ? CORAL : BLUE, null, 0, ga);
        if (bw > 65) {
          d.text(`${dur}天`, bx + bw / 2, y + 32, {s: 21, w: 800, c: '#05080D', a: 'center', alpha: ga});
        } else if (curEf >= ef) {
          d.text(`${dur}天`, bx + bw + 12, y + 32, {s: 20, w: 700, c: CORAL, alpha: ga});
        }
      }
      if (!crit && tf > 0 && showFloat > 0.02) {
        const fx = lerp(X0, X1, ef / 45);
        const fw = (lerp(X0, X1, (ef + tf) / 45) - fx) * showFloat;
        g.save();
        g.globalAlpha = showFloat * 0.9;
        g.fillStyle = 'rgba(96,165,250,0.16)';
        g.strokeStyle = BLUE;
        g.lineWidth = 2;
        g.setLineDash([8, 6]);
        g.beginPath();
        g.roundRect(fx, y + 14, fw, 36, 6);
        g.fill();
        g.stroke();
        g.restore();
        if (fw > 75) d.text(`缓冲 ${tf}天`, fx + fw / 2, y + 32, {s: 19, w: 700, c: BLUE, a: 'center', alpha: showFloat});
      }
    });

    // Right KPI column
    const kpis = [
      ['45 天', '总工期（零时差关键路径）', CORAL],
      ['14 天', 'T5 供货（第 10 天锁单 + 替代）', GOLD],
      ['8 / 11 天', 'T6 施工 / T7 软件并行缓冲', TEAL],
    ];
    kpis.forEach(([big, sub, col], i) => {
      const ky = 225 + i * 245;
      rbox(g, 1525, ky, 305, 210, 16, CARD, col, 2.5, ga);
      d.text(big, 1555, ky + 78, {s: 52, w: 800, c: col, alpha: ga});
      d.text(sub, 1555, ky + 150, {s: 21, w: 500, c: INK, alpha: ga});
    });
  },
};

// ================================================================ 8. 5M1E 风控 & 两阶段验收
const s8Quality = {
  title: {zh: '5M1E 风控、两阶段验收与变更红线', en: '5M1E Risk Matrix & Two-Stage Acceptance'},
  steps: [
    {
      zh: '质量风控方面，我们按屠丽宏老师“人机料法环测”六维度，一共挑出 12 项风险并责任到人。看左边的风险矩阵，得分最高的 R05 商用设备供货延期（15 分），已经靠第 10 天提前锁单压下去了。',
      en: '12 risks mapped across 5M1E dimensions with named owners; top-scoring R05 (hardware delivery delay, score 15) is mitigated via Day-10 lock-in.',
    },
    {
      zh: '验收借鉴李卓老师契约化管理设两道硬关卡：暑期初验做极限压测——20 场模拟课表全中、静坐 4 小时不误关灯、拔网线 2 秒接管、连录 10 节同步、断连 40 秒告警，不过不开学；首月复验看真实运行，不过不结尾款。1.45 万储备金严禁口头加新功能。',
      en: 'Two contractual gates: Summer Stress Test (must pass before semester) and First-Month Live Review (must pass before final payment). ¥14.5k reserve strictly forbids verbal scope creep.',
    },
  ],
  draw(d, p) {
    const g = d.g;
    pageHeader(d, '09', {zh: '怎么防烂尾？5M1E 风控 + 两阶段契约验收 + 变更红线', en: 'Preventing Failure: 5M1E Risk + Two-Stage Gates'},
      {zh: '12 项风险责任到人 · 初验不过不开学 · 复验不过不结尾款', en: '12 owned risks · No pass, no launch · No pass, no final payment'});

    const a1 = ease(ramp(p, 0.02, 0.22));
    const a2 = ease(ramp(p, 0.45, 0.68));

    // Left: 5x5 Risk Matrix
    const mx = 120, my = 240, cell = 114;
    d.text({zh: '5M1E 风险矩阵（概率 P × 影响 I）', en: '5M1E Risk Matrix (P × I)'}, mx, 210, {s: 28, w: 800, c: INK, alpha: a1});
    const placed = {
      '2,3': 'R11', '3,3': 'R02\nR06\nR09', '3,4': 'R07',
      '4,2': 'R10\nR12', '4,3': 'R01\nR04\nR08', '5,2': 'R03', '5,3': 'R05',
    };
    for (let pr = 1; pr <= 5; pr++) {
      for (let im = 1; im <= 5; im++) {
        const score = pr * im;
        const cx = mx + (im - 1) * cell;
        const cy = my + (5 - pr) * cell;
        const bg = score >= 15 ? 'rgba(248,113,113,0.28)' : score >= 8 ? 'rgba(242,193,78,0.20)' : 'rgba(45,212,191,0.14)';
        rbox(g, cx + 3, cy + 3, cell - 6, cell - 6, 10, bg, LINE, 1.5, a1);
        const key = `${im},${pr}`;
        if (placed[key]) {
          const lns = placed[key].split('\n');
          lns.forEach((ln, li) => {
            const isTop = ln === 'R05';
            d.text(ln, cx + cell / 2, cy + cell / 2 + (li - (lns.length - 1) / 2) * 28,
              {s: isTop ? 26 : 22, w: 800, c: isTop ? CORAL : INK, a: 'center', alpha: a1});
          });
        }
      }
      d.text(`P${pr}`, mx - 26, my + (5 - pr) * cell + cell / 2, {s: 20, w: 600, c: DIM, a: 'right', alpha: a1});
      d.text(`I${pr}`, mx + (pr - 1) * cell + cell / 2, my + 5 * cell + 28, {s: 20, w: 600, c: DIM, a: 'center', alpha: a1});
    }

    // Reserve callout below matrix
    rbox(g, 96, 875, 610, 105, 14, 'rgba(248,113,113,0.12)', CORAL, 2, a1);
    d.text('1.45 万储备金红线：严禁口头加新功能', 128, 914, {s: 24, w: 800, c: CORAL, alpha: a1});
    d.text('新增需求须书面登记、四维评估、校方签字加预算或转二期', 128, 954, {s: 20, w: 500, c: INK, alpha: a1});

    // Right: Two Contractual Gates
    rbox(g, 770, 215, 1054, 345, 18, CARD, TEAL, 3, a2);
    d.text({zh: '第一关：暑期初验（不过坚决不开学）', en: 'Gate 1: Summer Stress Test (No Pass, No Launch)'}, 810, 272, {s: 32, w: 800, c: TEAL, alpha: a2});
    const g1 = [
      ['20 / 20', '模拟课表全中'], ['4 小时', '静坐零误关断'], ['≤ 2 秒', '拔网线物理接管'],
      ['10 节课', '录播音画同步'], ['40 秒', '心跳超时告警'], ['100%', '隐蔽线缆核验'],
    ];
    g1.forEach(([v, l], i) => {
      const bx = 810 + (i % 3) * 332, by = 324 + Math.floor(i / 3) * 108;
      rbox(g, bx, by, 310, 88, 12, 'rgba(30,41,59,0.9)', 'rgba(45,212,191,0.35)', 1.5, a2);
      d.text(v, bx + 22, by + 34, {s: 28, w: 800, c: TEAL, alpha: a2});
      d.text(l, bx + 22, by + 68, {s: 20, w: 500, c: DIM, alpha: a2});
    });

    rbox(g, 770, 600, 1054, 380, 18, CARD, BLUE, 3, a2);
    d.text({zh: '第二关：开学首月复验（不过不结尾款）', en: 'Gate 2: First-Month Live Review (No Pass, No Payment)'}, 810, 658, {s: 32, w: 800, c: BLUE, alpha: a2});
    const g2 = [
      ['≥ 99%', '排课自动启动率'], ['0 次', '课堂误断电投诉'], ['< 0.5%', '录播丢帧率'], ['100%', '运维工单闭环'],
    ];
    g2.forEach(([v, l], i) => {
      const bx = 810 + (i % 2) * 498, by = 716 + Math.floor(i / 2) * 118;
      rbox(g, bx, by, 474, 96, 12, 'rgba(30,41,59,0.9)', 'rgba(96,165,250,0.35)', 1.5, a2);
      d.text(v, bx + 26, by + 38, {s: 34, w: 800, c: BLUE, alpha: a2});
      d.text(l, bx + 26, by + 76, {s: 22, w: 500, c: INK, alpha: a2});
    });
  },
};

// ================================================================ 9. 经济总账 & 1+N 复制曲线
const s9Economics = {
  title: {zh: '五年总账与“1+N”复制曲线', en: '5-Year TCO & 1+N Scaling Curve'},
  steps: [
    {
      zh: '最后来算经济账。同口径算五年总成本、储备金统一按 10% 计提：我们方案 A 共 18.70 万，厂商一体机方案 B 要 40.00 万，一间就省下 21.30 万。硬件按 2026 年政采和官方商城真实价核实为 8.18 万卡在 8.20 万，软件 2.45 万一次性无年费。',
      en: '5-Year TCO comparison: Scheme A costs ¥187k vs vendor all-in-one Scheme B at ¥400k—saving ¥213k per room with real 2026 procurement quotes (¥81.8k hardware).',
    },
    {
      zh: '单间数据我们实话实说：按 5% 折现率，相对常规翻新多投 3.96 万，单间五年净现值是负 2.36 万、回收期 10.7 年，因为 2.45 万一次性中台研发费全压在了这一间上。',
      en: 'Being transparent: a single pilot has -¥23.6k 5-year ΔNPV (10.7y payback) because ¥24.5k one-time platform integration R&D sits on 1 room alone.',
    },
    {
      zh: '但看右边的“1+N”复制曲线：摊到第 9 间就打平转正 400 元；复制到 20 间，每间增量降到 1.40 万，五年净赚 2000 元、回收期 3.78 年！万一预算强砍三成到 11.2 万，砍副摄/班牌/高阶看板并收缩接口可压到 11.19 万。',
      en: 'Scale to 1+N: break-even hits at N=9 (+¥0.4k/room), and at N=20 every room earns +¥2k in 5 years (3.78y payback). A 30% cut plan lands cleanly at ¥111.9k ≤ ¥112k.',
    },
  ],
  draw(d, p) {
    const g = d.g;
    pageHeader(d, '10–11', {zh: '五年省 21.3 万 · 单间靠省电亏，复制到 9 间打平、20 间稳赚', en: 'Save ¥213k in 5-Yr TCO · Break-Even at N=9, Profit at N=20'},
      {zh: '2026 政采真实询价 8.18 万 · 折现率 i = 5% · 预算强砍 30% 可压至 11.19 万', en: 'Verified 2026 quotes · i = 5% · 30% cut contingency: ¥111.9k'});

    const kBar = ease(ramp(p, 0.02, 0.30));
    const kCurve = ease(ramp(p, 0.36, 0.88));

    // Left: TCO comparison bars
    rbox(g, 96, 205, 760, 775, 18, CARD, LINE, 2, 1);
    d.text({zh: '5 年同口径总成本 TCO（万元）', en: '5-Year Total Cost of Ownership (¥10k)'}, 136, 258, {s: 28, w: 800, c: INK});

    const baseY = 760, scaleY = 10.5;
    // Scheme A (18.70: CAPEX 15.95 + OPEX 2.75)
    const aCap = 15.95 * scaleY * kBar, aOp = 2.75 * scaleY * kBar;
    rbox(g, 210, baseY - aCap, 160, aCap, 8, TEAL, null, 0, 1);
    rbox(g, 210, baseY - aCap - aOp, 160, aOp, 8, GOLD, null, 0, 1);
    d.text('18.70 万', 290, baseY - aCap - aOp - 28, {s: 34, w: 800, c: TEAL, a: 'center', alpha: kBar});
    d.text('方案 A（本方案）', 290, baseY + 34, {s: 23, w: 700, c: INK, a: 'center'});
    d.text('CAPEX 15.95 + 运维 2.75', 290, baseY + 68, {s: 19, w: 500, c: DIM, a: 'center'});

    // Scheme B (40.00: CAPEX 28.00 + OPEX 12.00)
    const bCap = 28.0 * scaleY * kBar, bOp = 12.0 * scaleY * kBar;
    rbox(g, 520, baseY - bCap, 160, bCap, 8, '#475569', null, 0, 1);
    rbox(g, 520, baseY - bCap - bOp, 160, bOp, 8, CORAL, null, 0, 1);
    d.text('40.00 万', 600, baseY - bCap - bOp - 28, {s: 34, w: 800, c: CORAL, a: 'center', alpha: kBar});
    d.text('方案 B（一体机）', 600, baseY + 34, {s: 23, w: 700, c: INK, a: 'center'});
    d.text('CAPEX 28.00 + 运维 12.00', 600, baseY + 68, {s: 19, w: 500, c: DIM, a: 'center'});

    // Savings callout
    pill(d, {zh: '单间 5 年直省 21.30 万', en: 'Save ¥213k / room'}, 445, 895, GOLD, '#05080D', kBar, 26);

    // Right: 1+N ΔNPV Curve drawn progressively
    rbox(g, 900, 205, 924, 775, 18, CARD, LINE, 2, 1);
    d.text({zh: '1+N 批量复制：单间 5 年 ΔNPV 曲线（万元）', en: '1+N Scaling: 5-Year ΔNPV per Room (¥10k)'}, 940, 258, {s: 28, w: 800, c: INK});

    const cx0 = 990, cx1 = 1760, cy0 = 330, cy1 = 760;
    const mapX = n => lerp(cx0, cx1, (n - 1) / 19);
    const mapY = v => lerp(cy1, cy0, (v - (-2.6)) / (0.6 - (-2.6)));
    const yZero = mapY(0);

    // Zero line + positive green zone
    rbox(g, cx0, cy0, cx1 - cx0, yZero - cy0, 0, 'rgba(45,212,191,0.10)', null, 0, 1);
    g.save();
    g.strokeStyle = 'rgba(241,245,249,0.45)';
    g.lineWidth = 2;
    g.setLineDash([8, 6]);
    g.beginPath();
    g.moveTo(cx0, yZero);
    g.lineTo(cx1, yZero);
    g.stroke();
    g.restore();
    d.text('0', cx0 - 20, yZero, {s: 20, w: 700, c: DIM, a: 'right'});
    d.text('-2.36', cx0 - 20, mapY(-2.36), {s: 20, w: 700, c: CORAL, a: 'right'});

    // Exact formula: ΔI_N = (1.15 + 2.45 / N) * 1.1; 5yr ΔNPV = 0.37 * 4.3295 - ΔI_N
    const npv5 = n => 0.37 * 4.32947667 - (1.15 + 2.45 / n) * 1.1;
    const maxN = 1 + 19 * kCurve;

    g.save();
    g.strokeStyle = TEAL;
    g.lineWidth = 5;
    g.beginPath();
    for (let i = 0; i <= 120; i++) {
      const n = 1 + (maxN - 1) * (i / 120);
      const px = mapX(n), py = mapY(npv5(n));
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.stroke();
    g.restore();

    // Key milestones (N=1, N=9, N=20)
    const pts = [
      [1, CORAL, 'N=1 单间\n-2.36 万', 18, -32],
      [9, GOLD, 'N=9 临界打平\n+0.04 万 (4.23年)', 0, -56],
      [20, TEAL, 'N=20 稳健盈利\n+0.20 万 (3.78年)', -70, 56],
    ];
    pts.forEach(([n, col, txt, dx, dy]) => {
      if (maxN < n - 0.2) return;
      const px = mapX(n), py = mapY(npv5(n));
      g.save();
      g.fillStyle = col;
      g.beginPath();
      g.arc(px, py, 10, 0, Math.PI * 2);
      g.fill();
      g.restore();
      txt.split('\n').forEach((ln, li) => d.text(ln, px + dx, py + dy + li * 28, {s: 22, w: 800, c: col, a: n === 1 ? 'left' : 'center'}));
    });

    // 30% cut contingency strip
    const aCut = ease(ramp(p, 0.72, 0.90));
    rbox(g, 940, 845, 844, 96, 14, 'rgba(242,193,78,0.12)', GOLD, 2, aCut);
    d.text('预算强砍 30% 预案：砍副摄/班牌/高阶看板并收缩接口 → 11.19 万 ≤ 11.20 万', 970, 882, {s: 22, w: 800, c: GOLD, alpha: aCut});
    d.text('死守四大底座：86 寸大屏 · 边缘网关 · 标准布线 · 1 年运维保障', 970, 918, {s: 20, w: 500, c: INK, alpha: aCut});
  },
};

// ================================================================ 10. 1→N 矩阵展开与收尾
const s10Closing = {
  title: {zh: '四大巧思与“1+N”收尾', en: '4 Insights & 1→N Replicable Template'},
  steps: [
    {
      zh: '回头看整个方案，不吹黑科技，价值全在四条工程细节：课表自动加物理防呆、丁谓修宫式利旧与端云解耦、把监测告警处理复盘做成自动流程年省 120 小时巡检，以及首间验收同步交出标准点位图、协议表、压测清单和一页“三分钟排障卡”。',
      en: 'Four grounded engineering insights: schedule + tactile fallback, legacy asset reuse, automated fault loop saving 120h/yr, and a turnkey 1+N SOP asset kit.',
    },
    {
      zh: '看左边的 1 间样板间展开成全校 20 间标准教室。最后用一句话收尾：这个项目不是为了把 16 万花完，而是用 15.95 万克制投入、45 天按期交付和 100% 不断课底线，把一间老教室变成全校能验收、好维护、能复制的标准模板。谢谢各位老师，欢迎提问！',
      en: 'Closing: not about spending ¥160k, but turning ¥159.5k, 45 days, and 100% classroom uptime into a campus-wide template. Thank you—questions welcome!',
    },
  ],
  setup(g, {THREE}) {
    const im = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.46, 0.24, 0.36),
      mat(THREE, 0xffffff, {roughness: 0.25}),
      20
    );
    g.add(im);
    this.im = im;
    this.tmp = {m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color()};
    for (let i = 0; i < 20; i++) {
      im.setColorAt(i, new THREE.Color(i === 0 ? 0xf2c14e : 0x2dd4bf));
    }
  },
  update(p, {clock}) {
    const k = ease(ramp(p, 0.35, 0.85));
    const {m, q, s, v, c} = this.tmp;
    for (let i = 0; i < 20; i++) {
      const col = i % 5 - 2;
      const row = Math.floor(i / 5) - 1.5;
      const tx = col * 0.62, tz = row * 0.54;
      const ty = Math.sin(clock * 1.8 + i * 0.45) * 0.05 * k;
      v.set(lerp(0, tx, k), ty, lerp(0, tz, k));
      const sc = i === 0 ? lerp(1.5, 1.05, k) : lerp(0.01, 1.0, clamp((k - i * 0.025) / 0.35));
      m.compose(v, q.identity(), s.set(sc, sc, sc));
      this.im.setMatrixAt(i, m);
      c.set(i === 0 ? 0xf2c14e : i < 9 ? 0x60a5fa : 0x2dd4bf);
      this.im.setColorAt(i, c);
    }
    this.im.instanceMatrix.needsUpdate = true;
    this.im.instanceColor.needsUpdate = true;
    this.im.rotation.y = clock * 0.22;
  },
  cam: p => ({az: 0.5, el: lerp(0.45, 0.72, ease(ramp(p, 0.35, 0.85))), d: lerp(4.8, 6.2, ease(ramp(p, 0.35, 0.85))), shift: -0.22}),
  draw(d, p) {
    const a1 = ease(ramp(p, 0.02, 0.22));
    const a2 = ease(ramp(p, 0.50, 0.75));
    pageHeader(d, '12–13', {zh: '四大工程巧思 · 从 1 间样板到全校 20 间标准模板', en: '4 Engineering Insights · From 1 Pilot to 20 Rooms'},
      {zh: '交付点位图 · 开放协议表 · 压测清单 · 三分钟故障排查卡', en: 'Delivering layout map · protocol spec · stress checklist · 3-min SOP'});

    const pts = [
      ['01 课表自动 + 物理防呆', '不让老师打卡确认，讲台 4 键零门槛兜底', BLUE],
      ['02 丁谓修宫利旧 + 端云解耦', '旧空调功放全复用，网关本地跑、数据不出校', TEAL],
      ['03 主动运维闭环', '10s 心跳 + 40s 推送故障码，年省 120h 巡检', GOLD],
      ['04 1+N 可复制资产包', '首间验收即交齐标准图纸、协议与 3 分钟排障卡', PURPLE],
    ];
    pts.forEach(([h, b, col], i) => {
      const y = 210 + i * 130;
      rbox(d.g, 920, y, 904, 110, 14, CARD, col, 2, a1);
      d.text(h, 954, y + 40, {s: 26, w: 800, c: col, alpha: a1});
      d.text(b, 954, y + 80, {s: 22, w: 500, c: INK, alpha: a1});
    });

    // Closing statement
    rbox(d.g, 920, 756, 904, 215, 18, 'rgba(242,193,78,0.12)', GOLD, 3, a2);
    d.text({zh: '不是把 16 万花完，', en: 'Not just spending ¥160k,'}, 960, 822, {s: 42, w: 800, c: INK, alpha: a2});
    d.text({zh: '而是把 16 万变成全校可复制的模板。', en: 'but building a campus-wide template.'}, 960, 886, {s: 42, w: 800, c: GOLD, alpha: a2});
    d.text({zh: '感谢各位老师聆听 · 欢迎批评指正与提问', en: 'Thank you · Questions & Q&A cards ready'}, 960, 940, {s: 22, w: 600, c: DIM, alpha: a2});
  },
};

export const scenes = [
  s1Cover,
  s2Classroom3D,
  s3Scope,
  s4Fallback,
  s5Arch3D,
  s6Degrade,
  s7Schedule,
  s8Quality,
  s9Economics,
  s10Closing,
];

export const i18n = {
  title: {zh: '智慧教室“轻改造、强闭环” · 手机遥控交互演示', en: 'Smart Classroom 1+N · Scroll Remote Deck'},
  h1: {zh: '一间老教室的“轻改造、强闭环”', en: 'Light Retrofit, Strong Closed-Loop'},
  sub: {
    zh: 'XX校区标准化智慧教室增量改造项目（15.95 万 / 45 天 / 1+N 样板间）。手机往下滚就是提词器与遥控器，大屏 3D 模型与图表实时跟随。',
    en: 'Standardized smart classroom incremental retrofit (¥159.5k / 45 days / 1+N pilot). Scroll on your phone to drive the 3D & 2D projector stage in real time.',
  },
  howto: {
    zh: '<div><kbd>滚动</kbd> 边念讲稿边推进动画，往回滚倒放</div><div><kbd>拖动</kbd> 旋转 3D 教室与五层架构塔，双指缩放</div><div><kbd>放映</kbd> 点右上角生成手机控制链接与大屏放映链接</div><div><kbd>离线兜底</kbd> 若现场无网，直接切回本地 PPTX 汇报</div>',
    en: '<div><kbd>Scroll</kbd> Advance narration & animations; scroll back to rewind</div><div><kbd>Drag</kbd> Orbit 3D classroom & 5-layer stack; pinch to zoom</div><div><kbd>Present</kbd> Top right to generate phone control & projector links</div><div><kbd>Offline</kbd> Switch to local PPTX backup if no Wi-Fi</div>',
  },
  end: {zh: '汇报到此结束 · 欢迎各位老师提问（已备 5 题高频 Q&A 应答卡）', en: 'End of presentation · Questions welcome'},
};
