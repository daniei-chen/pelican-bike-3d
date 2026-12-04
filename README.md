<div align="center">

# pelican-bike-3d

**一只鹈鹕骑着自行车，环岛一圈。**

单个 HTML 文件 · 零依赖 · 零网络请求 · 双击即开

![three.js](https://img.shields.io/badge/three.js-r187-1f6feb?style=flat-square)
![单文件](https://img.shields.io/badge/单文件-776%20KB-2ea043?style=flat-square)
![离线可用](https://img.shields.io/badge/离线可用-100%25-8957e5?style=flat-square)

<img src="docs/preview-landscape.png" alt="横屏预览" width="100%">

</div>

> 全部内容由代码生成：模型是程序化几何体，贴图用 Canvas 绘制，声音用 WebAudio 合成。
> 仓库里没有任何图片、模型或音频文件，运行时也不请求任何网络资源。

<sub>A pelican riding a bicycle around an island — a 3D animation packed into one HTML file. No dependencies, no network requests.</sub>

## 预览

![镜头模式总览：环绕、跟拍、侧面、正面、俯视、第一人称、电影镜头、夜晚、抛鱼喂食](docs/gallery.jpg)

<p align="center">
  <img src="docs/preview-portrait.png" alt="竖屏预览" width="240">
</p>

<p align="center"><sub>竖屏（390 × 844）</sub></p>

## 快速开始

下载 `index.html`，用浏览器打开即可，不需要服务器，也不需要联网。

想在线看：在仓库的 **Settings → Pages** 把来源设为 `main` 分支的根目录，就能得到一个预览链接。

## 操作

| 操作 | 效果 |
| :--- | :--- |
| 鼠标拖动 / 滚轮 | 环绕模式下旋转 / 缩放 |
| 点击鹈鹕或自行车 | 它转头看你，并开心地拍喙 |
| `空格` | 跳跃 |
| `B` | 响铃 |
| `F` | 抛鱼喂食 |
| `C` | 切换镜头 |
| `P` | 暂停 |
| `M` | 声音开关 |
| `H` | 隐藏 / 显示界面 |
| 面板滑块 | 速度（0 – 约 40 km/h）、时间（0 – 24 点） |

镜头模式有七种：环绕、跟拍、侧面、正面、俯视、第一人称，以及自动轮播六个机位的电影模式。

## 画面里有什么

- **鹈鹕**：完整骨架，双脚用双骨 IK 始终踩在踏板上；吞鱼时喉囊会鼓起来；围巾和尾羽有惯性与拖拽；会眨眼。
- **自行车**：复古车架、挡泥板、鞍座、曲柄牙盘、链条、车把、前叉、车篮、车灯，车轮与踏板按车速联动。
- **环岛**：约 430 米的环形公路，沿途有灯塔、栈桥、风车、路灯、栅栏、长椅、沙滩伞、帆船和远岛。
- **植被**：椰子树、阔叶树、灌木、草丛、花和石头，随风摆动。
- **野生生物**：盘旋的海鸥、跃出水面的小鱼、花丛边的蝴蝶。
- **天空与海**：渐变天穹、太阳与月亮、闪烁的星空、蓬松的云、带浪花的海面。
- **昼夜**：时间可调，天色、雾、海色和路灯随之变化。

## 实现要点

- **全程序化**：几何体用放样和超椭圆截面拼装，贴图用 Canvas 生成，音效用 WebAudio 实时合成。
- **后期**：EffectComposer + UnrealBloom 泛光，Neutral 色调映射，4× MSAA。
- **阴影**：PCF 阴影贴图，阴影范围随相机距离分三档切换。
- **遮挡镂空**：灯杆、树干、围栏挡住主角时，用抖动 discard 把前景镂空，主角始终可见。
- **自适应取景**：根据宽高比和控制面板位置调整机位与镜头偏移，桌面、横屏手机、竖屏手机都把主体放在面板上方。
- **自适应画质**：帧率持续低于 28 时自动降低像素比和画质档位。

一帧约 300 次绘制调用、47 万三角形。

## 目录结构

```
index.html          成品（构建产物，不要手改）
docs/               预览图
src/
  main.js           入口：渲染器、后期、相机、交互
  pelican.js        鹈鹕：建模、骨架、IK、二级动画
  bicycle.js        自行车：车轮、车架、传动、车篮、车灯
  fish.js           小鱼
  fx.js             抛鱼喂食、风速线
  audio.js          WebAudio 合成音效
  ui.js             控制面板
  util.js           数学、放样、IK、弹簧、画布纹理
  world*.js         环岛世界：公路、地形、海面、天空、昼夜、植被、道具、野生生物
  index.html        HTML 模板
tools/
  build.mjs         打包成单文件
  shot.mjs          无头 Chrome 截图与验证
```

## 重新构建

```bash
npm install
npm run build        # 生成 index.html
```

`tools/shot.mjs` 用 playwright-core 驱动本机 Chrome 做截图验证，Chrome 路径可用环境变量 `CHROME_PATH` 指定。

## 已知情况

- 只在 Chrome 上测试过，真实手机、Safari、Firefox 未实测。
- 音频只验证了能正常启动，没有做过试听调校。
- 夜间草地偏亮偏绿，是有意的风格化月光。

## 致谢

基于 [three.js](https://threejs.org/)（MIT 许可）。
