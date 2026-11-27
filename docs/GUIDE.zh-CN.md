# Scroll Remote · 实现与部署指南

[English](GUIDE.md) · **简体中文** · [返回首页](../README.zh-CN.md)

这里放实现细节、自定义演示与部署；首页只讲它能做什么。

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

场景都在 [`public/js/scenes.js`](../public/js/scenes.js)。一个场景：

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
