/* identity.js —— 星域航志：AOSP 彩蛋 landroid 宇宙的概念二次转化层
   ------------------------------------------------------------------
   真源取证（BFSU AOSP 镜像 android-17.0.0_r1，frameworks/base/packages/EasterEgg）：
     Universe.kt  : UNIVERSE_RANGE 200000f / NUM_PLANETS_RANGE 1..10 /
                    STAR_RADIUS_RANGE 1000..8000 / PLANET_RADIUS_RANGE 50..2000 /
                    GRAVITATION 1e-2f / KEPLER_CONSTANT 50f /
                    PLANETARY_DENSITY 2.5f / STELLAR_DENSITY 0.5f /
                    SPACECRAFT_MASS 10f / CRAFT_SPEED_LIMIT 5000f /
                    MAIN_ENGINE_ACCEL 1000f / LAUNCH_MECO 2f /
                    LANDING_REMOVAL_TIME 60*15f
     Planet.kt    : atmosphere / description / flora / fauna / explored
     Assets.kt / Autopilot.kt / DreamUniverse.kt（A15 起）/ UniverseProgressNotifier.kt（A16 起）
     资源          : ic_planet_tiny|small|medium|large.xml、ic_spacecraft{,_filled,_rotated}.xml
   四代演进        : A14 11 文件 → A15 +Autopilot/DreamUniverse → A16 +ProgressNotifier → A17 +Assets

   【二次转化声明】这里不复制 AOSP 的任何界面、Compose 布局或控件排版。
   只取「可探索宇宙」的概念骨架（恒星—行星—轨道—大气/区系—飞船—航志编号），
   转译成一套 Web 端的星图航志语言：分区用轨道刻度冠线、坐标注脚与不对称切角，
   彻底替换「文字左边一条彩色竖标」这类 M3 惯用形式。
*/
(function () {
  const FW = (window.FW = window.FW || {});

  /* 取自 landroid 的常量，按 Web 画布尺度重标定；数值关系保持原比例 */
  const COSMOS = {
    UNIVERSE_RANGE: 200000,
    PLANETS_MIN: 1, PLANETS_MAX: 10,
    STAR_RADIUS_MIN: 1000, STAR_RADIUS_MAX: 8000,
    PLANET_RADIUS_MIN: 50, PLANET_RADIUS_MAX: 2000,
    GRAVITATION: 1e-2,
    KEPLER_CONSTANT: 50,
    PLANETARY_DENSITY: 2.5,
    STELLAR_DENSITY: 0.5,
    SPACECRAFT_MASS: 10,
    CRAFT_SPEED_LIMIT: 5000,
    MAIN_ENGINE_ACCEL: 1000,
    LAUNCH_MECO: 2,
    LANDING_REMOVAL_TIME: 60 * 15,
  };

  /* 星区命名：Namer.kt 的「前缀 + 后缀 + 编号」生成法，转译成航志分区 */
  const PREFIX = ['NGC', 'IC', 'Kepler', 'TRAPPIST', 'WASP', 'HD', 'Gliese', 'PSR', 'OGLE', 'K2'];
  const SUFFIX = ['外缘', '悬臂', '暗带', '共振带', '潮汐区', '拉格朗日点', '碎岩环', '静默域', '余晖带', '深空窗'];
  const CATALOG = ['猎户臂外缘', '碎岩带', '沉默阵列', '引力裂隙', '余晖碑群', '静默星湖'];

  /* 行星区系：Planet 的 atmosphere / flora / fauna / description 四个字段，
     转成「航志条目」而非 UI 标签 —— 用于日志与图鉴，不用左侧彩条 */
  const ATMOSPHERES = ['无大气', '稀薄氦层', '甲烷雾', '硅酸盐云', '电离氢', '金属蒸汽', '冰晶环', '磁层湍流'];
  const FLORAS = ['无', '辐射苔', '晶簇林', '磁致藤', '硅基藻毯', '低温菌膜', '光合物群'];
  const FAUNAS = ['无', '浮游群', '磁感游体', '岩芯蠕群', '等离子群', '回声群', '深空漂体'];

  /* 航志编号：把「框#1 / 第 3 条规则」这类 M3 chip 文案，改成星图坐标式注记 */
  function sectorCode(x, y) {
    const a = Math.abs(Math.round(x / 640)) % 1000;
    const b = Math.abs(Math.round(y / 640)) % 1000;
    return PREFIX[(a + b) % PREFIX.length] + ' ' + String(100 + (a * 7 + b * 13) % 900)
      + ' · ' + SUFFIX[(a * 3 + b * 5) % SUFFIX.length];
  }
  function ledgerNo(n) { return String(n).padStart(2, '0'); }
  function planetEntry(seed) {
    const i = Math.abs(Math.round(seed * 8191)) ;
    return {
      atmosphere: ATMOSPHERES[i % ATMOSPHERES.length],
      flora: FLORAS[(i >> 3) % FLORAS.length],
      fauna: FAUNAS[(i >> 5) % FAUNAS.length],
      explored: (i & 7) === 0,
      name: CATALOG[i % CATALOG.length],
    };
  }

  FW.Identity = { COSMOS, PREFIX, SUFFIX, CATALOG, ATMOSPHERES, FLORAS, FAUNAS,
                  sectorCode, ledgerNo, planetEntry };
})();
