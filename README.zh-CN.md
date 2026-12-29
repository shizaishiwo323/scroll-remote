<div align="center">

<img src="docs/logo.svg" width="132" alt="Scroll Remote logo">

# Scroll Remote

**手机当遥控器 + 提词器：滚动讲解，三维随手转，放映链接到点自动失效。**

滚动式网页演示，自带手机遥控与提词。不用 PPT，不用线，不用装 App。

[![License: MIT](https://img.shields.io/badge/license-MIT-f2b84b?style=flat-square)](LICENSE)
[![Stars](https://img.shields.io/github/stars/shizaishiwo323/scroll-remote?style=flat-square&color=f2b84b)](https://github.com/shizaishiwo323/scroll-remote/stargazers)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)](docs/GUIDE.zh-CN.md#部署)
[![three.js](https://img.shields.io/badge/three.js-r170-000000?style=flat-square&logo=three.js&logoColor=white)](https://threejs.org)
[![Live demo](https://img.shields.io/badge/demo-live-5fe3a1?style=flat-square)](https://scroll-remote.shizaishiwo.com)

[**在线体验**](https://scroll-remote.shizaishiwo.com) · [实际汇报效果（抖音）](https://v.douyin.com/biCNEEKCEoo/) · [指南](docs/GUIDE.zh-CN.md) · [English](README.md) · **简体中文**

<br>

<img src="docs/demo-sync.zh.gif" width="880" alt="手机上下滑动，大屏同步翻页；在手机上拖动、双指缩放，大屏上的三维模型实时跟着转、跟着放大">

</div>

<br>

## 为什么做它

做汇报不该只是翻 PPT。你想看着备注讲、又不想背对观众；有人问“能不能转到另一面看看”，你想当场转给他看；后排的人想在自己的设备上跟着看，而不是都盯着同一块屏幕。

**Scroll Remote** 把汇报做成一个网页：**手机既是遥控器，也是提词器**；投影只显示舞台，并实时跟随手机。

## 亮点

| | |
|---|---|
| 📱 **手机 = 遥控器 + 备注** | 在手机上滑动，大屏同步翻页。讲稿备注用大字显示在手机上，观众看不到。 |
| 🧊 **三维可以现场玩** | 手机上拖动旋转、双指缩放 three.js 三维模型，大屏实时跟着变。被问到“再看看背面”，当场就能转给他看。 |
| 🔗 **有时效的分享链接** | 放映链接的有效期用 iPhone 式滚轮设定，到点自动失效；也可以随时作废、换一条新的。 |
| 🖥️ **多端同步，不用盯着一块屏** | 放映链接可以在任意多台设备上同时打开：投影、笔记本、平板、后排同学的手机。大家看同一页，不必都盯着同一块屏幕。在手机上打开「自由滑动」，每个人就能拖进度栏自己翻看。 |
| 🧭 **不受传统 PPT 限制** | 滚动就是时间轴：每句讲解是一步，往回滚就倒放。没有固定页面尺寸，也没有动画窗格。 |
| 📤 **需要时导出 PPT** | 点一下就存成 `.pptx`：一个页面是一张幻灯片，每一步是一次点击的动画，讲稿写在演讲者备注里。 |
| ✏️ **网页上直接改** | 大屏上的字点一下就能改、拖动、删除；也能加文字、图片、方框、箭头、讲稿步和整页。改动存在服务器上，所有屏幕跟着更新，可撤销，也可载入历史版本。 |
| 🤖 **AI 能直接读链接** | 不运行 JavaScript 也能读到全部讲稿、大屏文字、公式和每一步的截图：把链接发给 AI 助手就行，另有 Markdown 版 `/content.md`。 |
| 🌍 **中英双语** | 中文 / English 一键切换，所有屏幕一起跟着变。 |
| 🪶 **只要浏览器** | 不用装 PowerPoint，不用翻页笔，不用装 App。能打开 Chrome / Safari 就能用。 |

## 效果演示

### 手机看备注，手机控制三维

*（即顶部的动图）*

- 在手机上滑动备注，大屏上的球随之摊开成波面、再绕成一个环。
- 点手机上的舞台卡片放大后，拖动旋转、双指缩放，大屏镜像每一个动作。

### 一条链接，多端同步，到期失效

<div align="center">
<img src="docs/demo-share.zh.gif" width="820" alt="同一条放映链接在投影、平板、第二台手机上同时打开并同步；有效期到后所有屏幕显示链接已失效">
</div>

- 生成放映链接，想在哪台设备上打开都行。每台设备在本地渲染同一帧，各自按自己的分辨率保持清晰。
- 有效期一到，所有屏幕自动断开。分享一小时，而不是永远。

### 网页上直接编辑

<div align="center">
<img src="docs/img/editor.zh.jpg" width="820" alt="编辑模式：选中大屏上的一行字，旁边弹出改字、改大小、改颜色和删除的小面板，上方是添加内容的工具栏">
</div>

- 点选大屏文字，双击改字，拖动移位，Delete 删除；左边的讲稿和标题点开就能打字。
- 拉一个框就能选中多个元素，一起移动或删除，也能复制、剪切后粘贴到任何一页。坐标轴、曲线等画出来的图形也可以移动、改大小和删除。
- 精细编辑：画面最大放大到 8 倍，拖箭头两端、方框四边改形状，按住 Shift 沿直线移动。
- 左侧展开页面缩略图栏：拖动调整顺序，复制、删除整页，也能把页面粘贴到另一个汇报。
- 批注模式：和编辑模式一样的操作，但改动只是给 AI 助手的修改要求，不会上线。“修改历史”像 Overleaf 的历史记录一样，左右对比每个改过页面的修改前和修改后。
- 谁能编辑由你定：单独设编辑密钥，或者让私有链接本身就带编辑权。大屏放映链接永远只能看。
- 改动不写回 `scenes.js`，而是单独存成一份文档。以后继续改代码，网页上的改动仍会叠加在新内容上。

用法和密钥设置见 [指南](docs/GUIDE.zh-CN.md#在网页上编辑)。

## 和传统 PPT 比

| | 传统 PPT | Scroll Remote |
|---|---|---|
| 讲稿备注 | 演讲者视图，通常要双屏或翻页笔 App | 在手机上，大字显示，站哪儿都能看 |
| 控场方式 | 键盘或翻页笔，人得靠近放文件的电脑 | 会场里任意一部手机，走网页即可 |
| 三维内容 | 预设动画或嵌入视频 | 现场渲染的 three.js 场景，随时拖动、缩放 |
| 观众跟随 | 共用一块屏幕 | 任意多台设备打开放映链接 |
| 分享方式 | 发文件，对方永久持有 | 带有效期的链接，随时可作废 |
| 上手成本 | 装软件、拷文件 | 打开一个网址 |

说句实话：需要联网。不过传输的只是状态，每秒几百字节，不是视频。

## 30 秒体验

1. 打开 <https://scroll-remote.shizaishiwo.com>，点右上角 **放映**。
2. 在大屏上打开 **放映链接**（双击全屏），在手机上打开 **控制链接**。
3. 在手机上滑动，汇报就开始了。

同一台设备每次得到的是同一对链接；demo 链接最长 24 小时。

## 做成你自己的演示

把你的内容写成几个“场景”，放进 `public/js/scenes.js`；用一条命令部署到 Cloudflare Workers（免费版即可）。实现原理、自定义和私有部署见 **[指南](docs/GUIDE.zh-CN.md)**。

```bash
cd worker && npx wrangler deploy
```

## 截图

<p align="center">
<img src="docs/img/desktop.jpg" width="62%" alt="桌面：左边讲解，右边舞台">
<img src="docs/img/phone.jpg" width="17%" alt="手机控制端">
<img src="docs/img/panel.jpg" width="17%" alt="放映面板与有效期滚轮">
</p>

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=shizaishiwo323/scroll-remote&type=Date)](https://star-history.com/#shizaishiwo323/scroll-remote&Date)

## 许可

[MIT](LICENSE)。three.js、fflate、mp4-muxer 同为 MIT 许可（见 `public/vendor/` 里的许可文件）。

<div align="center">

我所有的开源项目，在 GitHub 搜 [shizaishiwo323](https://github.com/shizaishiwo323) 都能找到。有帮助的话，顺便点个 ⭐ 谢谢。

</div>
