# Scroll Remote · 手机遥控的滚动式演示

**中文** · [English](#english)

讲解随滚动推进、三维可以拖动缩放的网页演示；**手机当遥控器**，投影/大屏只显示舞台并实时跟随，放映链接可以设有效期、随时作废。

- **在线体验**：<https://scroll-remote.shizaishiwo.com>（点右上角「放映」）
- **实际汇报效果（抖音）**：[课题组如何惊艳全场](https://v.douyin.com/biCNEEKCEoo/)，作者 @在的作品

<p>
<img src="docs/img/desktop.jpg" width="62%" alt="桌面：左边讲解，右边舞台">
<img src="docs/img/phone.jpg" width="17%" alt="手机控制端">
<img src="docs/img/panel.jpg" width="17%" alt="放映面板与有效期滚轮">
</p>

这个仓库只开源**实现方法**（引擎、同步中继、手机遥控、链接有效期），附带一套与任何研究无关的演示内容。你可以把自己的内容写成几个「场景」放进去。

## 它能做什么

| | |
|---|---|
| 滚动即时间轴 | 每句讲解是一步；滚到哪，舞台就演到哪，往回滚就倒放 |
| 三维可交互 | three.js 舞台，拖动旋转、双指 / Ctrl+滚轮缩放 |
| 父链接 / 子链接 | **控制链接**（手机打开，滚动即翻页）+ **放映链接**（大屏打开，只有舞台，无按钮无小字） |
| 实时同步 | 翻页、三维视角、中英文切换都同步到放映端；放映端刷新或晚加入会自动跟上 |
| 不拉伸 | 舞台永远 16:9，放映端按窗口等比铺满、留黑边，立方体还是立方体 |
| 手机专用布局 | 讲解字大、当前句高亮；舞台缩成卡片，点一下全屏放大后可拖动缩放 |
| 链接有效期 | iPhone 式滚轮选时长；到期由服务器断开放映端；可立即失效、换新链接 |
| 权限 | 私有部署只有带管理密钥的人能放映；公共演示按**设备指纹**给每台设备分配独立房间 |
| 无翻页笔也行 | 放映端单独打开时，方向键、空格、翻页笔都能逐句播放 |

## 体验 demo

1. 打开 <https://scroll-remote.shizaishiwo.com>，点右上角 **放映**。
2. 页面按你这台设备的指纹生成专属房间，给出两条链接：
   - **放映链接** → 在大屏 / 投影电脑上打开，双击全屏；
   - **控制链接** → 在手机上打开，上下滑动即可控制。
3. 在面板里用滚轮设定放映链接的有效期（demo 最长 24 小时），到期或点「立即失效」后，大屏会显示“链接已失效”。

同一台设备每次得到的是同一对链接（换标签页、清缓存也一样）；不同设备互不冲突。

## 实现思路

```mermaid
flowchart LR
  P["手机 · 控制端<br/>滚动 / 拖动"] -- "{k, f, az, el, zoom, lang}<br/>≤15 次/秒" --> R["中继<br/>Cloudflare Durable Object<br/>（每个房间一个）"]
  R -- 转发 --> S1["大屏 · 放映端<br/>本地渲染同一帧"]
  R -- 转发 --> S2["第二台控制端<br/>（镜像）"]
  R -. "有效期到 → expired" .-> S1
```

**1. 滚动就是时间轴。** 每句讲解是一个 `step`。滚动位置换算成 `(k, f)`：第 k 句、句内进度 f。场景只关心自己的进度 `p = (句序号 + f) / 句数 ∈ [0,1]`，动画都写成 `p` 的函数，所以倒放、跳转、拖时间轴都是免费的。为了顺滑，实际进度向目标做指数平滑。

**2. 舞台永远 16:9。** CSS 用 `width: min(100%, (100dvh − 边距) × 16/9)` + `aspect-ratio: 16/9`，而不是 `max-height`（后者会在高度受限时只压扁高度，导致三维被拉伸）。相机宽高比固定 16:9；2D 叠加层按 1920×1080 逻辑坐标绘制、等比缩放。放映端则 `width: min(100vw, 100dvh × 16/9)` 居中留黑边。

**3. 同步只传状态，不传画面。** 控制端每帧检查状态 `{k, f, az, el, zoom, lang}`，变化了才发、最多 15 次/秒。放映端用同一份代码本地渲染，所以 4K 大屏和手机清晰度各自最佳，带宽只有几百字节/秒。

**4. 中继：每个房间一个 Durable Object。** WebSocket 用 Hibernation API，闲时不计费。角色分两种：`ctrl`（持房间密钥，发出的消息广播给其他人）和 `view`（持放映令牌，只收不发）。最新状态只放内存，不写存储；放映端加入时，中继通知控制端重发一次当前状态。多台控制端互为镜像：收到别人的状态就滚到同一位置，并在 500 ms 内不回发，避免来回震荡。

**5. 放映链接 = 房间码 + 令牌 + 有效期。** 令牌与到期时间存在 Durable Object 里，到期由 alarm 触发：给所有放映端发 `expired` 并断开。页面请求也要过关：`run_worker_first` 让 Worker 先检查 `?s=房间-令牌`，无效就返回“链接已失效”页（410），静态文件不会被直接命中。放映端掉线后会调 `/api/check` 判断是网络问题还是链接已过期。「换新链接」会生成新令牌，旧放映端立刻作废。

**6. 权限。** 私有部署设 Worker 密钥 `ADMIN_KEY`：只有带管理密钥的连接才能**创建**房间（Worker 校验后加内部请求头，外部带来的同名头一律删掉）；控制链接只能控制它那一个房间。管理链接 `?key=…` 打开后会从地址栏去掉并记在本机。

**7. 公共 demo：按设备指纹分房间。** 指纹由 UA、屏幕、时区、语言、CPU 核数、canvas 文字渲染、WebGL 渲染器等拼起来做 SHA-256，**只在本地计算，原始信息不上传**。房间码和控制密钥都由这个哈希派生，所以同一设备总是同一对链接；若房间已被别的密钥占用，就按序号换一个。局限：型号、设置、时区、分辨率完全相同的两台设备会得到同一个房间。demo 链接最长 24 小时，过期 24 小时后房间自动清空。

**8. 可选：放映链接用随机域名。** 设 `SCREEN_HOSTS` 为几个随机子域名（Workers custom domain），放映链接会随机用其中一个，主域名不出现在放映链接里；这些域名上没有有效令牌什么都看不到。

**9. 手机端细节。** 点舞台卡片放大：用 `pointerdown → click` 之间的位移和时长区分「点」和「拖」；放大前先把舞台容器的高度锁住，避免文档高度变化导致滚动位置跳到别的句子。有效期滚轮就是几列 `scroll-snap` 的长条，停下时取中间那格。

## 写你自己的演示

场景都在 [`public/js/scenes.js`](public/js/scenes.js)。一个场景：

```js
const myScene = {
  title: {zh: '标题', en: 'Title'},
  steps: [{zh: '第一句讲解', en: 'First sentence'}, {zh: '第二句', en: 'Second'}],
  setup(group, {THREE}) { /* 往 group 里加三维物体（可选） */ },
  update(p, {clock, dt}) { /* 按进度 p ∈ [0,1] 更新三维 */ },
  cam: p => ({az: .6, el: .3, d: 4, shift: -.2}),   // 机位：方位/仰角/距离/画面横移
  draw(d, p) { d.text('2D 文字', 1400, 400, {s: 60, w: 800}); },   // 2D 叠加层，1920×1080 坐标
};
```

没有 `setup/cam` 的场景就是纯 2D（曲线、示意图）。`ramp(p, a, b)`、`ease()` 用来把一段进度映射成动画。

## 部署

需要 Cloudflare 账号（免费版即可，Durable Objects 用 SQLite 存储类）。

```bash
cd worker
npx wrangler deploy                       # 默认是公共 demo 模式（PUBLIC_ROOMS="1"）
# 私有使用：删掉 wrangler.jsonc 里的 PUBLIC_ROOMS，然后
npx wrangler secret put ADMIN_KEY         # 输入一串 ≥16 位的随机字符
# 管理链接：https://你的域名/?key=<ADMIN_KEY>
```

`wrangler.jsonc` 里可以配自己的域名（`routes`）、最长有效期 `MAX_HOURS`、随机放映域名 `SCREEN_HOSTS`。注意：入口模块不要 `export` 普通常量（Workers 会把具名导出当入口，导致请求挂起）。

```
public/            静态页面（engine.js 引擎 · remote.js 遥控与放映 · scenes.js 演示内容）
public/vendor/     three.js r170（MIT）
worker/src/        中继 + 静态资源 + 链接校验
```

## 许可

MIT。three.js 为 MIT 许可（见 `public/vendor/THREE-LICENSE`）。

---

<a id="english"></a>
# English

A scroll-driven web presentation with draggable 3D, plus a **phone remote**: the projector shows only the stage and follows your phone in real time; screen links expire on a timer you set.

- **Live demo**: <https://scroll-remote.shizaishiwo.com> (tap **Present**, top right)
- **Used in a real talk** (Douyin video, in Chinese): <https://v.douyin.com/biCNEEKCEoo/>

This repo open-sources the **method** — engine, relay, remote, link expiry — with demo content unrelated to any research. Drop your own content in as a few “scenes”.

**Try it.** Open the demo and tap **Present**. A room is derived from your device's fingerprint; open the **control link** on your phone and the **screen link** on a big display (double-click for full screen). Set the link lifetime with the wheel (max 24 h in the demo). The same device always gets the same pair of links; different devices never collide.

**How it works**

1. **Scroll is the timeline.** Each sentence is a step; scroll maps to `(k, f)`. A scene animates from its own progress `p ∈ [0,1]`, so rewind and jumps come for free.
2. **Always 16:9.** Size the stage with `width: min(100%, (100dvh − margins) × 16/9)` + `aspect-ratio` (not `max-height`, which squashes the 3D). Fixed camera aspect; 2D overlay in 1920×1080 units; the screen letterboxes.
3. **Sync state, not pixels.** The controller sends `{k, f, az, el, zoom, lang}` only when it changes, ≤15 Hz; every screen renders locally at its own resolution.
4. **Relay = one Durable Object per room**, hibernatable WebSockets. `ctrl` (room key) broadcasts; `view` (screen token) only receives. State lives in memory; a joining screen triggers a resend. Multiple controllers mirror each other with a 500 ms echo guard.
5. **Screen link = room + token + expiry**, enforced by a Durable Object alarm (sends `expired`, closes screens) and by the Worker gating pages (`run_worker_first`) → a 410 “link expired” page.
6. **Permissions.** Private deployments set the `ADMIN_KEY` secret; only admin connections may *create* rooms (the Worker sets an internal header after checking and strips any client-supplied one). A control link controls only its own room.
7. **Public demo: rooms by device fingerprint**, hashed locally with SHA-256 (raw data never leaves the device); both the room code and the control key derive from it. Limitation: two truly identical devices share a room.
8. **Optional random screen domains** (`SCREEN_HOSTS`) keep your main domain out of screen links.

**Your own deck:** edit [`public/js/scenes.js`](public/js/scenes.js) (see the scene shape above). **Deploy:** `cd worker && npx wrangler deploy`; for private use remove `PUBLIC_ROOMS` and `wrangler secret put ADMIN_KEY`.

MIT licensed. three.js is MIT (`public/vendor/THREE-LICENSE`).
