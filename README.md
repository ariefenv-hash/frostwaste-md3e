# 霜墟：词条荒野 · FROSTWASTE · MD3E 主题编排版

**双击 `index.html` 即可离线游玩**：`file://` 直接可用，不需要起服务器、不联网、不加载任何图片 / 字体 / 音频文件。

同一份源码也能用 Vite 跑（装一次 `npm install` 即可）：

```bash
npm install       # 唯一开发依赖：vite
npm run dev       # http://localhost:5173
npm run build     # 生成 dist/，与源码目录逐文件同构
npm run preview
```

## 双轨怎么成立
业务脚本用传统 `<script src>` 顺序加载 + 全局 `FW` 命名空间，**不用 ES Module**（`file://` 下 module 会被 CORS 拦截）。Vite 侧用空入口 `vite-entry.js` + `build.write:false`，产物由 `vite.config.js` 的 `dual-track` 插件把 `js/`、原始 `index.html`、`styles.css` 原样复制进 `dist/`。因此：

- `file://` 双击源码 `index.html` ✓
- `file://` 双击构建产物 `dist/index.html` ✓
- `npm run dev` / `npm run preview` ✓
- 三者加载的是**同一份源码**，不存在两套维护

构建时不会输出任何打包 chunk / 图片 / 字体 / 音频；`dist/` 里只有源码的副本。

## 操作
- 键盘：`WASD` / 方向键移动，`空格` 或 `Shift` 冲刺（无敌帧 + 冷却），`E` 装配，`M` 静音，`Esc` 关闭装配，结算后 `R` 重开
- 触屏：左侧虚拟摇杆移动，右侧「冲刺」「装配」按钮；画布双击也可冲刺；射击为自动瞄准
- 系统开启「减少动效」时仍可正常游玩，只收敛粒子、闪光与涟漪

## 玩法速览
拼的不是技能而是**规则**：每个词条框显示成一句可点击的话「当 _条件_ 时，触发 _效果_ N 次」，点任意一段换部件。所有框同时自行运转。部件唯一占位，选到别的框里的部件会**互换**；装配时世界完全暂停。品质一次改四件事（强度 / 阈值 / 段数 / 成本），高档条件配高档效果有共振加成。框满奖励自动转「遗物」品质部件并告知；难度、掉落、物价、领主都由同一条时间轴连续演化。无限哈希分块 + 小地图、商店、三选一奖励、自动存档续玩、本地最佳记录。

## MD3E 主题编排（按 `E` → 「主题编排」）
主题层取自 AOSP Ripple Port 项目的内部样式语言，已用命令行取回其 `dist` 构建产物与 `src` 源码逐值核对：

- **HCT 引擎**：`QuantizerWsmeans` / `Score` / `Cam16` / `HctSolver` / `TonalPalette` / `buildM3Theme` 从 `dynamicColor.ts` 忠实转译（只剥离 TS 类型语法）。浅色 Tonal Spot 复现参考站公开值 `Primary #5A5892`、`PrimaryContainer #E2DFFF`、`SecondaryContainer #E3E0F9`、`TertiaryContainer #FFD8EA`、对比度 `6.47:1`；深色默认主色为 tone 80 `#C3C0FF`。
- **四风格**：`ColorScheme.kt L158-195` 的 TONAL_SPOT / SPRITZ / VIBRANT / EXPRESSIVE 逐值移植；种子可选三枚预设或「荒野取色」（按当前坐标哈希取种），支持 HCT 色相旋转与滑块实时调相。
- **表面层级**：`--md-sys-color-*` 全套（primary / 三容器 / surface 五级 / outline / inverse / error）实时写入，CSS 全部走变量；WCAG 2.1 AA 由 `Contrast.java foregroundTone` 同源逻辑自动校准并显示在面板里。
- **画布色板**：6 种风貌与单位配色由同一套 tonal palette 按 tone 取样派生，**地形与素材的形状、哈希与画法照常**，主题只改颜色。

## 组件几何（同一批源码真值）
| 组件 | 移植要点 |
| --- | --- |
| MaterialButtonGroup | 整排宽度守恒挤压：按压项 +15%，双邻各让一半，首尾有效上限减半；弹簧 1400/0.9 或 800/0.6 |
| AospExpressiveSlider | 手柄 4dp → 按下 2dp（44dp 高）、轨道断隙 6dp、尾端 stop indicator 4dp、内部步进 tick；键盘 / 触屏拖拽 |
| AospExpressiveSwitch | 52×32dp 轨道、thumb 16→24→28dp、40×40 状态层、拖拽吸附 + FastSpatial 弹簧 800/0.6 |
| WavyProgressIndicator | 确定态波形：λ=40dp、二次贝塞尔峰值 ±3dp、1 波长/秒、振幅 500ms tween、两端收敛；HUD 领主倒计时 |
| 预览球 | `ColorOptionIconView.kt` 四象限（color0/1 合并上半圆）+ `withLStar` 重定标 |
| 状态层涟漪 | 450ms 入场 `(0.4,0,0.2,1)` + 375ms 线性退场；最长按 7000ms 保持 |
| 弹簧 / 缓动 | `SpringSimulation.kt L62-68`、`ExpressiveMotionTokens.kt L28-29`、`PathInterpolator` / Emphasized 两段曲线 |

## 矢量素材重绘范围
本轮只提升**角色 / 敌人 / 领主**：玩家改为弧边晶簇菱形（切面、内核高光、朝向指针、双层护盾环）；5 类敌人各自加渐变切面、独立纹样、接地阴影与分层受击反馈；领主加双层旋转光环、冠内符文、波纹攻击预警与名字牌 / 分段血条。其余素材（掉落、弹体、粒子、地形装饰、小地图）保持原有程序化画法，仅把配色接入同一主题色板。全部仍是 Canvas 2D 路径，零外部图片。

## 诚实缺口（代码注释逐条标注近似）
- 状态层涟漪是 CSS radial-gradient 近似 WebGL2 `RippleShader`，噪声 / 星斑未移植（参考站自身对部分组件也如此标注）
- 「荒野取色」用坐标哈希生成候选色，近似壁纸 `QuantizerWsmeans + Score` 取种
- 波形按 x 均匀取样近似官方弧长取段；按钮组文本宽保护用 Web 实测宽近似 `getTextLayoutWidth()`
- 开关 / 按钮组弹簧作用域为 Web 侧近似（源码挂于 `MaterialShapeDrawable` 内部）
- 圆形碰撞、邻域斥力让位、粒子寿命衰减、短缓冲伪随机噪声、双线性渐变雾层均为近似

## 多文件架构
| 文件 | 职责 |
| --- | --- |
| `js/config.js` | 数值 / 枚举 / 品质公式 / 时间轴 / **画布 tone 映射**的唯一真源 |
| `js/rng.js` | 确定性坐标哈希 + 可存档伪随机流 |
| `js/audio.js` | 振荡器 + 噪声实时合成音效 |
| `js/theme/hct.js` | Monet HCT 引擎（由参考站 `dynamicColor.ts` 转译） |
| `js/theme/styles.js` | 四风格 CoreSpec、LAB / withLStar、四象限预览色 |
| `js/theme/motion.js` | `stepSpring`、androidx 预设、PathInterpolator / Emphasized |
| `js/theme/theme.js` | 种子 → CSS 变量 → 画布色板 → 状态层涟漪 → 持久化 |
| `js/theme/widgets.js` | 按钮组 / 滑块 / 开关 / 波形 / 预览球组件几何 |
| `js/world.js` | 无限分块地形、程序化绘制与小地图 |
| `js/data.js` | 部件实例、占位交换、品质派生与句子生成 |
| `js/effects.js` | 事件广播、阈值累计、按段延迟释放 |
| `js/entities.js` | 角色 / 敌人 / 领主 / 弹体 / 掉落 / 粒子与**矢量绘制** |
| `js/ui.js` | HUD、可点击句子、装配 / 商店 / 奖励 / 结算 / 主题面板 |
| `js/game.js` | 主状态机、奖励兜底、存档与复合计分 |
| `js/main.js` | 键盘 / 触屏、减少动效、主题初始化与启动入口 |
| `index.html` / `styles.css` | 页面骨架与 MD3E 表面层级样式 |
| `vite.config.js` / `vite-entry.js` / `package.json` | Vite 壳与双轨构建 |

设计取舍见 `设计决策说明.md`（仍为 20 行以内）。
