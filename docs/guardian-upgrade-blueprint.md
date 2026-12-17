# Guardian 升级实现参考（具体问题定位 · 方案草案 · 建议顺序）

> **性质：实现参考，不是硬性命令。** 本文把上一份调研里点到的具体问题落到文件、行号和字段上，并给出一种可能的做法。真正写代码的 agent 可以、也应该结合现场代码、运行效果和视觉判断自行纠偏、删改、延展，甚至换一条更好的路。凡是和实际运行效果冲突的地方，以实际效果为准。
>
> 核对基准：`main` @ `e5d817e`（代码同 `ba0be5a` v1.3.0），2026-12-18 07:30 前后（Asia/Shanghai）复核。行号会随代码变动漂移，定位时以符号名为准。
> 上游调研：[`docs/research-guardian-and-cat-gatekeeper.md`](./research-guardian-and-cat-gatekeeper.md)。

## 1. 现状问题定位

### 1.1 「走路」图其实是单帧静态图

| 文件 | 尺寸 | 帧数 | 说明 |
|---|---|---|---|
| `assets/pet-cat-walk.webp` | 820×640 | 1 | 站立侧身静态图 |
| `assets/pet-corgi-walk.webp` | 680×616 | 1 | 行走姿势静态图 |

代码位置（`GuardianPet.qml`）：

- `walkImageUrl`（约第 48–53 行）：只在 `cat` / `corgi` 时返回上面两张图，`custom` 返回空。
- `walkImage`（约第 235–251 行）：用普通 `Image` 显示这张单帧图。
- 入场编排 `entranceAnim`（约第 102–160 行）：
  - Phase 1（约第 109 行起，780ms）：`strideX` 从右侧平移到 0，同时 `stepY` 做三次上下颠簸（-14 / -12 / -9），`strideTilt` 左右轻摆（±2.5° 以内）。腿不动，看起来像贴纸在滑。
  - Phase 2（约第 136 行起）：140ms 内 `walkOpacity` 淡出、`restOpacity` 淡入，并做一次 squash-and-stretch（`settleScaleX` 1.06→1、`settleScaleY` 0.91→1）。
- Phase 3 退场（约第 55–57 行）：Hold to shoo 时 `shooOffsetX` / `shooOffsetY` 把整只宠物往右推并降低透明度，同样没有退场动作帧。
- 位移作用在根节点的 `transform: Translate`（约第 185 行起），颠簸和倾斜作用在 `spriteStage`（约第 213 行起）。

### 1.2 待机循环动作少

| 文件 | 尺寸 | 帧数 | 可见变化 |
|---|---|---|---|
| `assets/pet-cat.webp` | 492×264 | 7 | 眨眼、耳朵、尾巴的局部小动作，身体基本不动 |
| `assets/pet-corgi.webp` | 460×430 | 8 | 眨眼、张嘴吐舌；部分帧之间整只狗的明暗有轻微变化 |

待机由 `petImage`（`AnimatedImage`，约第 273 行起）播放，并叠加一个幅度约 2.2% 的呼吸缩放（`breathScale`，约第 287–300 行）。缺少伸懒腰、打哈欠、翻身、甩尾这类有性格的动作。

**一处更正：** 上一份调研写到「狗的差分图里有横向条纹状的帧间抖动」。本次复核发现，这些条纹来自 **alpha = 0 的全透明像素里残留的 RGB 值**在帧间不一致；把每帧先合成到背景上再做差分，条纹就消失了，深色背景下逐帧查看也看不到条纹。所以它**不影响实际显示**，不必当作可见缺陷去修；如果以后重导出素材，顺手把透明区 RGB 清零即可。狗真正的问题仍是动作少、画风普通。

### 1.3 测试放过了单帧走路图

`tests/pausey.test.mjs` 的 `"Static safety, Overlay non-break/Window.active invariants, Omarchy UI kit usage, and i18n parity"` 用例（约第 330 行起）：

- 约第 446–450 行：对待机图 `pet-cat.webp` / `pet-corgi.webp` 检查含 `ANIM` 和 `ANMF`，即要求多帧。
- 约第 452–455 行：对走路图 `pet-cat-walk.webp` / `pet-corgi-walk.webp` 只检查 RIFF + WEBP，**不检查是否多帧**。
- 约第 456–461 行：只检查 `GuardianPet.qml` 源码里出现 `AnimatedImage`、`walkImageUrl` 等字符串，不检查实际动画效果。

当前 `node --test tests/pausey.test.mjs` 14/14 通过，单帧走路图不会被发现。

### 1.4 插件 JSON 与 custom 的限制

- 可选值只有四个：`PauseyModel.js` 第 72 行 `PET_PRESETS = ["cat", "corgi", "minimal", "custom"]`；`Panel.qml` 第 146 行 `petIds` 同样是这四个。
- `configure` / `set` 的 `pet` 字段：`PauseyModel.js` 约第 1140–1149 行，只接受这四个枚举，否则返回 `invalid_pet`。`describe` 里 `setPet` 参数写作 `"cat|corgi|minimal|custom"`（约第 1259 行），`settableKeys.pet` 也是这个枚举（约第 1270 行）。
- `custom` 目录：`Service.qml` 第 23 行 `customPetDir = ~/.config/omarchy/pausey-pet`。
- 扫描逻辑：`Service.qml` 的 `customPetScanner`（约第 941–956 行），`find <dir> -maxdepth 1 -type f` 匹配 `.webp/.gif/.png/.jpg`，排序后取 `lines[0]`，也就是**只取第一个文件**，其余文件被忽略。触发点：`setPetPreset`（约第 498–501 行）、`configure` 应用后（约第 624 行）、启动时若已是 custom（约第 897 行）。
- 没有入场动画：`GuardianPet.qml` 约第 33–37 行 `supportsWalkEntrance` 末尾要求 `petPreset === "cat" || petPreset === "corgi"`，`custom` 直接跳过 Phase 1。
- 无法在 JSON 里指定文件、状态素材、帧率或画风：当前没有任何这类字段；`manifest.json` 的设置 schema 只暴露 `barMode`。
- 面板提示文案：`i18n/zh-CN.json` 第 91 行 `"pet.custom_hint": "将图片放入 ~/.config/omarchy/pausey-pet/"`。

### 1.5 平滑缩放会把像素画抹糊

`GuardianPet.qml` 中三处图片都写死了 `smooth: true`：

- `walkImage`：约第 249–250 行（`smooth: true`、`mipmap: true`）
- `compactThumb`：约第 268–269 行
- `petImage`：约第 285 行

另外 `petImage` 还有非整数的呼吸缩放和落定缩放，像素画即使关掉平滑，非整倍缩放也会让像素大小不均。像素 guardian 可能需要整数倍缩放，这一点留给实现时看效果决定。

## 2. 可参考的方案与边界

### 2.1 `guardian.json` 包格式草案（仅示意）

一种思路：`~/.config/omarchy/pausey-pet/` 下每个子目录是一套 guardian，目录里放一份 `guardian.json` 和它引用的素材。字段名、层级都可以改。

```json
{
  "schemaVersion": 1,
  "id": "pixel-cat",
  "name": "Pixel Cat",
  "style": "pixel-2d",
  "scaling": "nearest",
  "pixelScale": "integer",
  "anchor": "bottom-center",
  "states": {
    "walkIn":  { "src": "walk-in.webp",  "fps": 10, "loop": true },
    "idle":    { "src": "idle.webp",    "fps": 6,  "loop": true },
    "walkOut": { "src": "walk-out.webp", "fps": 10, "loop": true }
  },
  "thumbnail": "thumb.png"
}
```

可以考虑的点：

- **状态素材：** `walkIn` / `idle` / `walkOut` 是和现有三段编排对应的最小集合；以后可以加 `blink`、`stretch`、`sleep` 之类的状态，缺省时回退到 `idle`。也可以用一张精灵表加帧矩形描述，代替每个状态一个文件。
- **帧率 / 时长：** 用统一 `fps`，或每帧单独时长，两者择一或兼容。
- **缩放模式：** `nearest`（像素风）/ `smooth`（插画、写实、赛璐璐）。默认值可以按 `style` 推断。
- **画风标签：** `style` 只做描述和默认值推断，不必限制成固定枚举，方便以后出现新画风。
- **多套共存与按名切换：** 例如 `pet` 仍是 `custom`，另加一个字段如 `guardian: "pixel-cat"` 指定目录名；或者允许 `pet` 直接写 `custom:<id>`。哪种更顺，看 `applyConfigPatch` 和面板选择器怎么改最省事。
- **向后兼容：** 目录根下直接放单张图片、没有 `guardian.json` 时，保持现在的行为（取排序后的第一个文件，作为 `idle`，无入场）。老用户不受影响。
- **安全与健壮：** 路径只允许相对本 guardian 目录，素材缺失或 JSON 解析失败时回退到 `minimal` 或默认猫，并在 `doctor` 输出里说明原因，方便 agent 排查。

### 2.2 现有技术栈里可直接复用的部分

| 现有部分 | 位置 | 可怎么用 |
|---|---|---|
| 三段入场 / 落定 / 退场编排 | `GuardianPet.qml` `entranceAnim`、`shoo*` | 保留时间轴，只把 `walkImage` 换成可播放多帧的组件，并放开 `custom` 的入场 |
| 多帧播放 | `GuardianPet.qml` `petImage`（`AnimatedImage`） | 已支持动态 WebP / GIF，走路状态也可以用 `AnimatedImage` |
| 自定义目录与扫描 | `Service.qml` `customPetDir`、`customPetScanner` | 扩展为同时识别子目录和 `guardian.json`，保留根目录单图的旧逻辑 |
| JSON 读取 | `Service.qml` 已有 `FileView`（约第 864、875 行） | 可参考用来读 `guardian.json`，或另选更合适的方式 |
| 配置校验与持久化 | `PauseyModel.js` `applyConfigPatch`、`normalizePetPreset` | 增加 guardian 选择字段时在这里校验 |
| Agent 自描述 | `PauseyModel.js` `buildDescribeContract` | 把可用 guardian 列表和新字段写进 `describe`，agent 才能发现和切换 |
| 面板选择器 | `Panel.qml` guardian 选择区（约第 1215 行起） | 可在 custom 下展示已发现的多套 guardian |
| 测试 | `tests/pausey.test.mjs` | 已有素材与源码静态检查，可在此补帧数与包格式校验 |

推荐切入顺序可以是：`PauseyModel.js`（配置字段）→ `Service.qml`（发现与读取包）→ `GuardianPet.qml`（按包渲染各状态）→ `Panel.qml`（选择）→ 测试。

### 2.3 建议顺序（可调整）

1. **先打通格式与渲染：** 支持 `guardian.json`，让 `nearest` 缩放对像素画生效，支持多套共存与按名切换，同时保持单图 `custom` 的旧用法。
2. **用一套 2D 像素样例验证自由度：** 做一个带 `walkIn` / `idle` / `walkOut` 的像素 guardian 包，实际看入场、待机、退场是否自然、像素是否清晰、切换是否顺手。如果格式卡住了表达，就在这一步改格式。
3. **再修内置猫狗：** 把两张走路图换成真正的多帧走路循环，或直接把猫狗也做成内置 guardian 包，统一走同一套格式。
4. **补守住质量的测试：** 例如走路素材也要求多帧、`guardian.json` 引用的文件存在、非法包能安全回退。测试只是底线，最终仍要看实际画面。
5. **扩展画风：** 3D / 假 3D 像素、赛璐璐等各做一套样例，检验格式是否还需要新字段。

### 2.4 不同画风作为 guardian 包接入时的注意点

| 画风 | niche-tasks 参考 | 接入时可能要注意 |
|---|---|---|
| 2D 像素 | [`028-pixel-animation-wheels`](https://github.com/lizliz404/niche-tasks/tree/master/028-pixel-animation-wheels)（CC0/MIT 像素精灵表目录）、[`005-pixel-metroidvania-workflow`](https://github.com/lizliz404/niche-tasks/tree/master/005-pixel-metroidvania-workflow)（pixelcore 与 prompt 工作流） | 用 nearest 缩放、尽量整数倍；走路循环通常 4–8 帧即可有明显步态；注意素材许可 |
| 3D / 假 3D 像素 | [`010-sprite-stacking`](https://github.com/lizliz404/niche-tasks/tree/master/010-sprite-stacking)（danielwh2/sprite-stacking，MIT，含切片龙演示） | 产物本质仍是像素帧序列，可以预先导出成各状态的帧图放进包里，插件端不必实时渲染 3D；可转动角度意味着同一动作可能有多个朝向，格式里或许可加朝向字段 |
| 像素场景 / 背景 | [`006-pixel-parallax-production-fixes`](https://github.com/lizliz404/niche-tasks/tree/master/006-pixel-parallax-production-fixes)、[`003-visual-systems-lab`](https://github.com/lizliz404/niche-tasks/tree/master/003-visual-systems-lab) | 若要给 guardian 配背景，注意和现有全屏壁纸模糊（`BreakStage.qml`）的关系，避免喧宾夺主 |
| 赛璐璐 / 手绘分层 | 邻近参考：[`002-visual-remake-lab`](https://github.com/lizliz404/niche-tasks/tree/master/002-visual-remake-lab) 的 Civort 手绘分层循环、[`009-cycles-goldframe-lookdev`](https://github.com/lizliz404/niche-tasks/tree/master/009-cycles-goldframe-lookdev) 的 3D 渲染基准 | niche-tasks 目前没有专门的赛璐璐案例。赛璐璐多为平滑线条加大色块，适合 smooth 缩放；可以用透明 WebP / PNG 帧序列或短视频，注意边缘抗锯齿和文件体积 |

无论哪种画风，核心标准仍是上一份调研里 Liz 的判断：**guardian 本身要足够好看、足够朴素**，一眼能看懂，动作有生命感。

## 3. 留给实现者的空间

- 上面的字段、顺序和文件切法都是起点，不是验收标准。
- 如果发现更简单的做法（例如直接扩展现有 `custom` 扫描，而不引入新字段），可以优先考虑。
- 如果实际效果显示某个问题不重要（例如本文更正的透明区条纹），可以跳过。
- 新增画风或状态时，优先保证格式向后兼容、失败时能安全回退。
