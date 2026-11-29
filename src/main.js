/* main.js —— Vite ESM 唯一入口。
   业务模块保留 IIFE + 全局 FW 运行时（跨模块动态引用稳定），
   但加载顺序、CSS、打包与产物 hash 全部由 Vite 接管；file:// 双轨已移除。 */
import './styles/m3e.css';

/* 航志宋韵：动态注入字体 CSS，不阻塞 module 挂载（石墨工坊白屏纪律） */
import './theme/fonts.js';

import './core/config.js';
import './theme/identity.js';
import './core/rng.js';
import './core/audio.js';
import './theme/hct.js';
import './theme/styles.js';
import './theme/motion.js';
import './theme/theme.js';
import './theme/monet-bridge.js';
import './theme/widgets.js';
import './core/world.js';
import './core/data.js';
import './core/effects.js';
import './core/entities.js';
import './core/ui.js';
import './core/game.js';
import './core/save-transfer.js';

/* M3 Expressive 升级层 */
import './theme/ripple.js';
import './theme/dynamic-color.js';
import './ui/m3e-controls.js';
import './ui/settings.js';

/* 输入层最后加载：DOMContentLoaded → boot() → Theme.init() / Game.init() */
import './core/input.js';
