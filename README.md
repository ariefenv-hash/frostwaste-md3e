# 星墟 · 轨道航志 · ORBITAL DRIFT · MD3 Expressive

一款无贴图、纯程序化绘制的星域航志生存游戏。本版为**全量 Vite 工程**，
视觉层按 Material Design 3 Expressive 重写，并提供完整的设置与个性化（含动态取色）。

- 线上：https://ariefenv-hash.github.io/frostwaste-md3e/
- 构建：`npm install && npm run build`（产物 `dist/`）
- 本地：`npm run dev` / `npm run preview`

## 与上一版的区别

| 项 | 上一版（双轨壳） | 本版（全量 Vite） |
|---|---|---|
| 入口 | 15 个传统 `<script src>` + 空 `vite-entry.js` | 单一 `<script type="module" src="./src/main.js">` |
| 构建 | `dual-track` 插件把源码原样复制进 dist | Vite 真正打包 JS/CSS，产出带 hash 的资源 |
| CSS | 根目录 `styles.css` 经 `<link>` 加载 | `src/styles/m3e.css` 由 Vite 注入 |
| 离线 `file://` | 支持 | 不再支持（module 受 CORS 限制，按全量迁移要求移除） |
| 部署 | 手工同步源码 | CI：`npm install → vite build → push dist 到 gh-pages` |

业务脚本仍是 IIFE + 全局 `FW` 运行时（跨模块动态引用稳定），但加载顺序、样式、
打包与产物全部由 Vite 接管。`base: './'` 保证 Pages 项目子路径可用。

## M3 Expressive 视觉层

- **动态色彩**：库内 `FW.HCT` 是 AOSP / Material Color Utilities 的逐值转译，
  含 `QuantizerWsmeans + Score` 取种子、`buildM3Theme` 生成完整浅/深色板。
  设置页上传壁纸 → 128×128 采样 → 量化打分 → HCT 生成 → 写入 `--md-sys-color-*`，
  同时把压缩后的壁纸作为界面背景（模糊 / 压暗可调）。也支持从当前游戏画面截图取色。
- **涟漪**：`src/theme/ripple.js` 是 Framework `RippleShader.java` 的真移植，
  GLSL 逐字取自 A17 TS 转译真源：450ms enter / 375ms exit / 7000ms noise、
  `RADIUS_MULTIPLIER 2.3` / `DENSITY_SCALE 2.1`、turbulence 三圆、
  三尺度连续亚像素粒子场（fwidth 软边 + 漂移呼吸）、SDF 圆角遮罩。
  WebGL2 主路径，无 WebGL2 时 Canvas2D 细粒子降级；不再有 CSS 径向渐变近似档。
- **控件**：A17 SettingsLib 两态 Switch（24dp / 28dp 按压 / ✓ 内容图标）、
  BaseSlider 活动轨道 + 手柄 + 越界 EdgeEffect、MaterialButtonGroup 分段按钮、
  AOSP EdgeEffect 欠阻尼弹簧（滚动 / 弹窗 / 滑块三层）。
- **形状与排版**：大圆角与容器形变（hover 圆角收缩）、spring / emphasized 动效、
  状态层、elevation、可变字号与形状幅度，全部用 CSS 变量驱动。
- **零外部请求**：无字体 / 图片 / 音频外链，全部本地与程序化生成。

## 设置与个性化

顶栏右下齿轮按钮打开，四个分区：

1. **动态色彩** — 壁纸上传 / 拖入、游戏画面取色、候选种子色板、5 组预设、
   4 种动态色风格、明暗与跟随系统、对比度、单色、色相偏移、tonal 色板预览。
2. **外观动效** — 字号、形状幅度、动效时长、金粉飘散密度、涟漪开关、
   StretchEdge 开关、强制减弱动效、壁纸模糊与压暗。
3. **声音触感** — 主音量、静音、界面音效、轻震动。
4. **关于** — 真源码出处、渲染通道探测、恢复默认（不影响游戏存档）。

所有状态以 `FW.Theme.state` 为单一真源，随 `Theme.build()` 落盘；个性化数据与
游戏存档完全隔离。Android 系统 Monet 没有 Web 标准接口，WebView 读不到
`wallpaperColors`，因此改用页内 MCU 量化取色，深浅色仍可跟随系统。

## CI

`.github/workflows/deploy-pages.yml`：push main 或手动触发 → Node 22 →
`npm install` → `npm run build` → 把 `dist/`（含 `.nojekyll`）强推到 `gh-pages`。
Pages 数据源 = `gh-pages / root`（legacy），构建成功后自动更新。

## 操作

键盘 `WASD`/方向键移动、`空格`/`Shift` 冲刺、`E` 编排、`M` 静音、`Esc` 关闭；
触屏左侧摇杆 + 右侧「冲刺 / 编排」，画布双击冲刺，射击自动瞄准。

## 原始归档

`设计决策说明.md` 保留原始包内的设计说明（史实，未改写）。

---

## 九、本轮决策记录（一次性九项落地）

完整决策、真源取证与排版语言说明见 **[设计决策说明.md](./设计决策说明.md)**。摘要：

1. A17 控件逐值抄 `graphite-workshop-v3` 的 `Md3Switch/Md3Slider`（不再用默认圆点）
2. 取色改 A17 `ColorOptionIconView` 四象限（c0==c1 → 三色拼盘）
3. 动态取色插件 `local_modules/capacitor-material-you` 整份复制 + `cap sync` 注册
4. 联合 CI 一次 `vite build` 同时出 Pages 与 debug APK（网页/APK 同版）
5. 存档导入导出（FNV-1a / 三种输入 / 写入锁 / 文本通道）
6. 全量扁平态：删所有色彩渐变，纯色平涂
7. 默认青蓝 `#00838F` + HCT 全套派生（含 error 同源派生）
8. 星际化：按 AOSP 彩蛋 landroid 14/15/16/17 概念骨架做二次转化（叙事 + 视觉）
9. 排版脱离 M3 惯用形式：删左侧彩条，换航志刻度冠线 / 坐标注脚 / 不对称切角 / 竖排索引

线上：https://ariefenv-hash.github.io/frostwaste-md3e/
APK：https://github.com/ariefenv-hash/frostwaste-md3e/releases/download/apk-latest/orbital-drift-debug.apk

> CI 每轮重建 debug keystore，**覆盖安装前请先卸载旧版**。

### 补充：真源回抄（三个已修问题的卷土重来）

实机反馈的「按钮组点击后布局跳变 / 圆角减小波纹不跟随 / 松手白色一闪 / 切页签重播弹入」
全部定位为**搬运时只抄了控件层、漏抄第 37 轮修过的引擎层**：

- `premultipliedAlpha` 改回真源 `true`（原 `false` 让 sparkle 亮色被当不透明合成）
- `u_maskRadii` 四角逐帧读取，替代 spawn 时的单圆角快照
- 去掉滑块的双重 ripple spawn；指针按压抑制 `:focus-visible` 亮框
- 启动页退出 `MaterialButtonGroup` 挤压组（MDC 只给连接的分段按钮用）
- 设置页 / overlay 复用对话框外壳，切页签不再重播弹入动画

> 纪律已写入 `设计决策说明.md` 第六节：**搬运组件必须连修复过的引擎层、
> 布局语义与生命周期一起替换，不能只抄控件外观。**

### 补充：真机白闪与视觉收口（第十一轮）

- **白闪根因**：`destroy()` 在移除 canvas 前主动 `loseContext()`，Android WebView 会
  出现一帧白/黑合成帧（真源 `RippleEngine.dispose()` 从不丢上下文）。改为先清透明再移除；
  `::before` 状态层改固定中性深色，去掉 hover 提亮，键盘 keyup 补收束。
- **黑字**：`on-*` 去色相（避免深橄榄绿字与黄绿底混淆）+ `.m3-label` 改 `color: inherit`
  （旧值硬写浅灰，覆盖了按钮语义前景，是「白字」的真正来源）。
- **横排编号**：设置页 eyebrow 不再 `writing-mode: vertical-rl` 撑高 header。
- **扁平化**：`--m3e-elev-*` 全退役为 none，装饰性描边/分隔线透明，层级靠 surface 分层。
- 顺带修复 `seedHex()` 把字符串当对象取属性导致**自定义取色从未生效**的 bug。

> 纪律见 `设计决策说明.md` 第七节：**headless 通过 ≠ 真机通过；涉及 WebGL 生命周期
> 与合成层的路径必须回真源逐行核对，实测要量到最内层 span 的 computed style。**

### 补充：敌人系统（第十二轮）

- **根因修复**：`drawEnemy` 漏掉相机偏移 `ox/oy`，玩家一移动敌人就画到画布外，
  但子弹/击杀环/掉落坐标正常 —— 这正是「看不到敌人，子弹却打中后化经验值」。
- **可见性**：色板 10 项改高 tone，加 `visibleEnemyColor()` 对比度兜底（≥4.5:1）、
  中性航标描边/虚线环/呼吸环、入场方向标记、受击窗口 0.20s。
- **族群扩充**：5 → 10 类，分星尘漂移 / 岩芯构体 / 掠影哨艇三族，
  10 种独立轮廓与 6 种动态行为，原 5 类数值逐值保留。
- **绘制优化**：Path2D 形状缓存 + 扁平纯色填充，零 gradient / 零 drawImage / 零高频
  save-restore；同条件 150 敌人 median 2.0ms（旧版 2.2ms）。
- 复盘与「性能基准必须先确认对象真的被画出来」见 `设计决策说明.md` 第八节。

### 补充：航志宋韵字体 + 平滑动画（第十三轮）

- **字体**：屏显臻宋标题 / 霞鹜文楷正文 / Google Sans Code 数字坐标，
  取自 `md3e-try` 第 39 轮在线字体馆 42 项（用户从 4 组里裁决）。
  Google Sans Code latin 分片已本地化（APK 离线可用）；中文 CDN 全部动态注入、
  失败静默回退系统宋楷，零阻塞式外链 link（石墨工坊白屏纪律）。
  设置页可一键关掉在线中文字体。
- **动画**：spring 去 1.12 过冲改单调 decelerate；弹入去掉同步圆角形变、
  scale 与 rotate；六套散乱时长统一为 160/300/460/200ms；
  切页签与同模态重绘给内容层 200ms 柔和淡入，既不再整页重播弹入也不硬切。
