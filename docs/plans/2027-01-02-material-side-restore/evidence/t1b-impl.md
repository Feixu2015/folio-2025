# T1b 实施证据：叶簇实例材质补回双面

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 改动文件：`sources/Game/World/Foliage.js`、`tests/material-side.test.mjs`
- 未改动：风场 / instance / alpha 逻辑、相机、玩法、依赖、其他残留（spoiler/darkMaterial、energy001）

## 1. 背景与意图

T4 独立验收结论：三种树的叶簇仍是 `FrontSide(0)`，叶片背面被光栅化剔除。根因与 T1 不同——叶簇材质不是 GLB 源材质，不经过 `createFromMaterial()` 的透传链，而是 `Foliage.setMaterial()` 直接 `new MeshDefaultMaterial({...})`；`MeshDefaultMaterial` 构造器对未传的 `side` 默认取 `THREE.FrontSide`（`sources/Game/Materials/MeshDefaultMaterial.js:29`）。项目已约定「恢复源双面意图」，叶簇属同一类视觉诉求，故补 `side: BUILTIN_MATERIAL_SIDE`（= `THREE.DoubleSide`），与 T2 工具常量风格一致。

## 2. 改动清单（行号为改动后当前文件行号）

| # | 位置 | 改动 | 意图 |
|---|---|---|---|
| 1 | `sources/Game/World/Foliage.js:7` | 新增 `import { BUILTIN_MATERIAL_SIDE } from '../utilities/materialSideMath.js'` | 复用共享常量，避免散落魔法值；该文件此前未引用该工具 |
| 2 | `sources/Game/World/Foliage.js:150` | `this.material.instance = new MeshDefaultMaterial({...})` 参数内新增 `side: BUILTIN_MATERIAL_SIDE` | 叶簇实例材质双面，背面不再剔除 |

两处均为纯新增，无删除、无重排。既有 `colorNode` / `alphaNode` / `hasWater: false` 及风场、`instance(this.instanceMatrix).toStack()`、`receivedShadowPositionNode`、`maskShadowNode` 全部保持原样。`shadowSide` 未改（仍为默认 FrontSide，行为不变）。

## 3. 测试补充与结果

`tests/material-side.test.mjs` 在既有 wiring guard 之后新增一条文本守卫（`tests/material-side.test.mjs:93-100`）：断言 Foliage.js 既从 `materialSideMath.js` 导入 `BUILTIN_MATERIAL_SIDE`，又在材质参数中使用 `side: BUILTIN_MATERIAL_SIDE`。

```
$ npm test
ℹ tests 58
ℹ pass 58
ℹ fail 0
```

基线 57/57 → 现 58/58，新增用例通过，无回归。另执行 `node --check sources/Game/World/Foliage.js` 语法通过。

> 说明：wiring guard 为源码文本断言（与 T2 既有风格一致），非运行时导入；直接 `import Foliage.js` 在纯 node 下仍受 `seedrandom` CJS/ESM 互操作限制（T1 证据 3.3 已记录，与本次无关）。

## 4. 同类残留扫描（只记录，不修）

方法：脚本遍历 `sources/**/*.js`，正则匹配 `new (THREE.)?MeshDefaultMaterial(` 与 `new (THREE.)?MeshBasicNodeMaterial(`，括号配对提取参数文本，剔除行尾 `//` 注释掉的伪命中，判定参数中是否含 `side:`。两类材质的默认 side 均为 `FrontSide`，因此「未传 side」即单面。

扫描结果：共 91 处构造，其中 **67 处未传 side**，24 处已显式传 side（含本次修复的 Foliage.js:150、Materials.js 各内置工厂、以及既有直接用 `THREE.DoubleSide` 的位置）。下表为 67 处未传 side 的完整清单（按路径排序，参数摘要截断）：

| 位置 | 类别 | 参数摘要 |
|---|---|---|
| `sources/Game/Inputs/Nipple.js:55` | Basic | `{ transparent: true, wireframe: false, depthWrite: false }` |
| `sources/Game/Ligthing.js:123` | Basic | `{ wireframe: true }` |
| `sources/Game/Noises.js:192` | Basic | `{ color: 'red', wireframe: false }` |
| `sources/Game/Noises.js:229` | Basic | `(空参)` |
| `sources/Game/Noises.js:272` | Basic | `(空参)` |
| `sources/Game/Overlay.js:28` | Basic | `{ transparent: true, depthTest: false, depthWrite: false }` |
| `sources/Game/Tornado.js:83` | Basic | `{ color: '#00ff00' }` |
| `sources/Game/Tornado.js:87` | Basic | `{ color: '#00ffff' }` |
| `sources/Game/Tracks.js:46` | Basic | `{ map: this.renderTarget.texture, transparent: false, depthTest: false, depthWrite: false }` |
| `sources/Game/Tracks.js:138` | Basic | `{ wireframe: false, depthTest: false, transparent: true, blending: THREE.AdditiveBlending }` |
| `sources/Game/Trails.js:86` | Basic | `{ transparent: true, depthWrite: false }` |
| `sources/Game/View.js:368` | Basic | `{ color: new THREE.Color('orange').multiplyScalar(4), wireframe: false }` |
| `sources/Game/View.js:914` | Basic | `{ wireframe: false, depthWrite: false, depthTest: false }` |
| `sources/Game/World/Areas/AchievementsArea.js:76` | Default | `{ colorNode: colorNode, hasLightBounce: false, hasWater: false, hasReveal: false }` |
| `sources/Game/World/Areas/AchievementsArea.js:109` | Default | `{ colorNode: colorNode, hasLightBounce: false, hasWater: false, hasReveal: false }` |
| `sources/Game/World/Areas/AchievementsArea.js:157` | Default | `{ hasLightBounce: false, hasWater: false, hasReveal: false, alphaTest: 0.1, }` |
| `sources/Game/World/Areas/AltarArea.js:133` | Basic | `{ transparent: true }` |
| `sources/Game/World/Areas/AltarArea.js:373` | Basic | `{ transparent: true }` |
| `sources/Game/World/Areas/BowlingArea.js:290` | Basic | `(空参)` |
| `sources/Game/World/Areas/BowlingArea.js:297` | Basic | `(空参)` |
| `sources/Game/World/Areas/BowlingArea.js:309` | Basic | `(空参)` |
| `sources/Game/World/Areas/CareerArea.js:213` | Basic | `(空参)` |
| `sources/Game/World/Areas/CircuitArea.js:197` | Basic | `{ alphaMap: this.timer.digits.texture, alphaTest: 0.5 }` |
| `sources/Game/World/Areas/CircuitArea.js:822` | Default | `{ colorNode: color('#463F35'), hasWater: false, }` |
| `sources/Game/World/Areas/CircuitArea.js:1012` | Default | `{ colorNode: color('#463F35'), hasWater: false, }` |
| `sources/Game/World/Areas/CookieArea.js:345` | Default | `{ alphaNode: texture(this.counter.texture).r, hasWater: false, hasLightBounce: false }` |
| `sources/Game/World/Areas/LabArea.js:267` | Default | `{ hasWater: false, alphaNode: texture(textTexture).r, transparent: true }` |
| `sources/Game/World/Areas/LabArea.js:300` | Default | `{ colorNode: this.hover.baseColor, hasWater: false }` |
| `sources/Game/World/Areas/LabArea.js:320` | Basic | `{ transparent: true }` |
| `sources/Game/World/Areas/LabArea.js:393` | Default | `{ colorNode: colorNode, hasWater: false }` |
| `sources/Game/World/Areas/LabArea.js:656` | Default | `{ colorNode: this.texts.baseColor, hasWater: false, alphaNode: texture(this.url.textCanvas.text…` |
| `sources/Game/World/Areas/LabArea.js:761` | Default | `{ colorNode: color('#6f6a87'), alphaNode: positionWorld.y.step(4).oneMinus(), hasWater: false, …` |
| `sources/Game/World/Areas/LabArea.js:774` | Default | `{ colorNode: color('#6f6a87'), alphaNode: positionWorld.y.step(4), hasWater: false, hasLightBou…` |
| `sources/Game/World/Areas/LabArea.js:857` | Default | `{ colorNode: textureColor, hasWater: false, hasLightBounce: false, transparent: true }` |
| `sources/Game/World/Areas/LabArea.js:907` | Default | `{ colorNode: this.texts.baseColor, hasWater: false, hasLightBounce: false, alphaNode: texture(t…` |
| `sources/Game/World/Areas/LabArea.js:1131` | Basic | `{ transparent: true }` |
| `sources/Game/World/Areas/LabArea.js:1248` | Basic | `{ transparent: true }` |
| `sources/Game/World/Areas/LandingArea.js:202` | Default | `{ colorNode: color(0x6F6A87), alphaNode: alphaNode, hasWater: false, hasLightBounce: false }` |
| `sources/Game/World/Areas/ProjectsArea.js:266` | Default | `{ hasWater: false, alphaNode: texture(textTexture).r, transparent: true }` |
| `sources/Game/World/Areas/ProjectsArea.js:299` | Default | `{ colorNode: this.hover.baseColor, hasWater: false }` |
| `sources/Game/World/Areas/ProjectsArea.js:319` | Basic | `{ transparent: true }` |
| `sources/Game/World/Areas/ProjectsArea.js:393` | Default | `{ colorNode: colorNode, hasWater: false }` |
| `sources/Game/World/Areas/ProjectsArea.js:954` | Default | `{ colorNode: this.texts.baseColor, hasWater: false, alphaNode: texture(this.url.textCanvas.text…` |
| `sources/Game/World/Areas/ProjectsArea.js:1226` | Default | `{ colorNode: color(0x6F6A87), alphaNode: alphaNode, hasWater: false, hasLightBounce: false }` |
| `sources/Game/World/Areas/ProjectsArea.js:1263` | Default | `{ colorNode: color('#a88c7f') }` |
| `sources/Game/World/Areas/TimeMachineArea.js:89` | Basic | `(空参)` |
| `sources/Game/World/Bubble.js:63` | Basic | `{ color: 0x222222, transparent: true, depthWrite: false, depthTest: false }` |
| `sources/Game/World/Bubble.js:115` | Basic | `{ color: 0xffffff, transparent: true, depthWrite: false, depthTest: false }` |
| `sources/Game/World/Confetti.js:67` | Default | `{ colorNode: colorNode, hasCoreShadows: true, hasDropShadows: false, hasLightBounce: false, has…` |
| `sources/Game/World/Fireballs.js:36` | Basic | `{ wireframe: false }` |
| `sources/Game/World/Floor.js:70` | Default | `{ colorNode: colorNode, normalNode: vec3(0, 1, 0), shadowNode: terrainData.g, hasWater: false, …` |
| `sources/Game/World/Grass.js:131` | Default | `{ colorNode: this.game.terrain.colorNode(terrainData), normalNode: vec3(0, 1, 0), hasWater: fal…` |
| `sources/Game/World/Grid.js:43` | Default | `{ colorNode: uvGridMaterial.outputNode.rgb, hasWater: false, hasReveal: false, hasLightBounce: …` |
| `sources/Game/World/Intro.js:64` | Basic | `(空参)` |
| `sources/Game/World/Intro.js:187` | Basic | `{ transparent: true }` |
| `sources/Game/World/Intro.js:218` | Basic | `{ alphaTest: 0.5, alphaMap: texture, transparent: true, outputNode: vec4(vec3(1).mul(intensity)…` |
| `sources/Game/World/Lightnings.js:292` | Basic | `{ transparent: true }` |
| `sources/Game/World/Scenery.js:88` | Default | `{ colorNode: colorNode, hasLightBounce: false, hasWater: false, }` |
| `sources/Game/World/Snow.js:116` | Basic | `{ wireframe: false }` |
| `sources/Game/World/Snow.js:273` | Default | `{ normalNode: computeNormal, alphaNode: deltaY.smoothstep(this.fadeEdgeLow, this.fadeEdgeHigh),…` |
| `sources/Game/World/VehicleSpoiler.js:53` | Default | `{ colorNode: color(0x1b1b1f) }`（约束明示不修的 darkMaterial） |
| `sources/Game/World/VisualVehicle.js:409` | Basic | `{ colorNode: vec3(2.2) }` |
| `sources/Game/World/WaterSurface.js:300` | Default | `{ depthWrite: false, colorNode: color(0xffffff), alphaNode: this.detailsMask(), alphaTest: 0, h…` |
| `sources/Game/World/Whispers.js:67` | Basic | `{ transparent: true, wireframe: false, depthWrite: false }` |
| `sources/Game/World/WindLines.js:19` | Default | `{ colorNode: color(0xffffff), normalNode: vec3(0, 1, 0), hasCoreShadows: false, hasDropShadows:…` |
| `sources/Game/World/World.js:107` | Basic | `(空参)` |
| `sources/Game/Zones.js:42` | Basic | `{ color: '#ffffff', wireframe: true }` |

补充说明：上表仅为机械扫描结果，不代表每处都需要双面。其中相当一部分是调试/辅助用途（`wireframe`、空参 helper、preview 盒、`color:'red'` 等），单面通常无视觉影响或本就意图单面；真正与叶簇同类的薄片/公告板候选（如 Confetti、WindLines、Scenery、Areas 下的文本/面板牌、Intro/Lightnings 等）是否需双面，须按各自几何朝向与可见性单独判定，本任务不做修改、不做结论。

另：`sources/` 下未检索到 `energy001` 字样（grep 无命中）；spoiler/darkMaterial 见 `VehicleSpoiler.js:53`，按约束仅记录。

## 5. 约束遵守

- 未 git commit / push。
- 未新增依赖。
- 未改相机、玩法、悬挂、速度。
- 未修 spoiler/darkMaterial、energy001 等其他残留（仅记录于第 4 节）。
- 未改风场 / instance / alpha 逻辑。

## 6. 遗留与风险

1. 第 4 节 67 处未传 side 的构造为存量状态，本任务不扩大范围；后续若要做「全面恢复源意图」，建议单列任务并按「薄片/公告板优先」排序复核。
2. 双面化可能引入薄板自阴影/混合排序变化（承接 T1 风险 R1），叶簇属随机朝向薄片，建议在 T5 近景走查中确认无异常暗斑。
3. 本任务未跑 `npm run build` 与 E2E；T3 构建回归与 T4 实测已由前序子任务覆盖，叶簇此点改动风险极低（仅新增一个材质参数）。
