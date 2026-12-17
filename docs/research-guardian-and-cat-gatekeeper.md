# Pausey 调研：Cat Gatekeeper 四条 X 帖 · guardian 动效与自定义方向

> 记录日期：2026-12-18（Asia/Shanghai）。依据：`main` @ `ba0be5a`（v1.3.0）的实际文件、X 接口实查的帖子数据、`lizliz404/niche-tasks` @ `207d55e`。
> 本文只做调研与方向记录，不改动插件代码。以下建议仅供参考，后续实现可由接手的 agent 自行校正和扩展。

## 0. 一句话

Cat Gatekeeper 能火，核心不是复杂的增长手段，而是**东西本身足够好看、足够朴素**：一只真实的橘猫占住屏幕，画面一眼就能看懂、愿意转发。Pausey 现在的猫和狗动效离这个标准还差得远；下一步更重要的方向，是**打破次元壁**——赛璐璐、2D 像素、3D（假 3D）像素等多种画风都能成为 guardian，并且让用户通过插件 JSON 自由定义自己的 guardian。

## 1. Liz 给的四条 X 链接（2026-12-18 实查）

四条此前都不在本仓库里（`main` 只有 README，`master` 的 docs 也没有 Cat Gatekeeper 相关调研），本次全部新收录。

| # | 链接 | 作者 | 发布时间（Asia/Shanghai） | 内容 | 浏览 | 赞 | 转发 | 收藏 |
|---|---|---|---|---|---|---|---|---|
| 1 | [2048215520965709940](https://x.com/konekone2026/status/2048215520965709940) | ぞくぞく / Cat Gatekeeper（@konekone2026） | 2026-04-26 09:40 | 原帖：「猫ちゃんの強制休憩アプリを作りました！SNSをやりすぎると猫ちゃんがあらわれて画面を占領します」。附 17 秒视频：一只真实橘猫先趴在屏幕边，随后走到前景，最后整个占住画面，叠着倒计时 | 7,661,142 | 149,948 | 35,028 | 23,780 |
| 2 | [2048221979002728607](https://x.com/konekone2026/status/2048221979002728607) | @konekone2026 | 2026-04-26 10:05 | 原帖下的回复：「ChromeウェブストアからDLできます！」附 Chrome 商店链接和一张商店说明图（功能、用法、计测机制、对应 SNS、免费无广告） | 226,492 | 2,621 | 550 | 2,023 |
| 3 | [2048482276955078885](https://x.com/Dexerto/status/2048482276955078885) | Dexerto（@Dexerto，约 146 万粉丝） | 2026-04-27 03:20 | 英文媒体号转述：「A viral browser extension forces you to stop scrolling by sending a giant cat onto your screen」。附两张截图：橘猫趴在 X 页面上、趴在 Reddit 页面上 | 875,903 | 25,105 | 2,236 | 4,555 |
| 4 | [2132796171056029829](https://x.com/konekone2026/status/2132796171056029829) | @konekone2026 | 2026-12-15 19:13 | 「CatGatekeeperが、ついにスマホのアプリになりました！！」附 36 秒竖屏视频：手机 App 版，挡不住时可以拍一张食物照片解锁 | 62,813 | 934 | 376 | 316 |

（转发数不含引用；引用数分别为 2,030 / 33 / 136 / 53。）

### 流量策略：简单，因为东西本身好看、朴素

- 原帖（#1）的全部内容就是一句话加一段猫占屏的视频，没有任何营销话术。它拿到 766 万浏览、15 万赞、2.4 万收藏，是四条里量级最大的。
- 传播靠的是画面本身：真实、好看的橘猫直接坐在你正在刷的页面上，别人一眼能懂，也愿意转给朋友看。媒体号 Dexerto（#3）的转述，本质上也是在转这幅画面。
- 作者顺着热度补了下载入口（#2），8 个月后又把同一个形象搬到手机 App（#4）。形象没变，渠道在扩。
- 对 Pausey 的含义：先把 guardian 本身做到好看、有生命感，传播才有基础。功能再多，guardian 不好看也带不动。

## 2. Pausey 当前猫 / 狗动效的实际情况

素材来自 2026-12-14 的提交 `196d558`（"add animated Nano Banana WebPs"），入场编排来自 2026-12-18 的 `977a2e8`。

| 文件 | 尺寸 | 帧数 | 实际情况 |
|---|---|---|---|
| `assets/pet-cat.webp` | 492×264 | 7 | 橘猫趴姿，写实插画风。逐帧对比，变化集中在眨眼、尾巴和耳朵的小幅动作，身体基本不动 |
| `assets/pet-corgi.webp` | 460×430 | 8 | 柯基坐姿正面，写实插画风。变化主要是眨眼、张嘴吐舌；差分图里还能看到横向条纹状的帧间抖动 |
| `assets/pet-cat-walk.webp` | 820×640 | **1** | 站立侧身的**静态单帧** |
| `assets/pet-corgi-walk.webp` | 680×616 | **1** | 行走姿势的**静态单帧** |

`GuardianPet.qml` 的三段编排是：入场时把那张静态「走路」图从右侧平移进来（780ms，配上下颠簸和轻微倾斜），再用 140ms 交叉淡入换成趴 / 坐姿的循环图，最后按住 Hold to shoo 时往右淡出。

问题归纳：

1. **「走路」并不是走路动画。** 走路图只有一帧，腿不动，只是整张图被平移加抖动，看起来像贴纸在滑。
2. **待机循环动作很少。** 只有眨眼、尾巴、吐舌这类局部小动作，缺少伸懒腰、打哈欠、翻身、甩尾等有性格的动作。
3. **画风单一且偏写实。** 猫和狗都是同一种 AI 写实插画风，和 Cat Gatekeeper 那种真实、干净、讨喜的质感比，显得普通。
4. **测试没有守住动画质量。** `tests/pausey.test.mjs` 只检查待机图含多帧（ANMF），对走路图只检查是合法 WebP，所以单帧走路图能通过测试。

## 3. 方向：打破次元壁，guardian 可以是任何画风

Liz 的意思是，guardian 不必局限于猫狗和写实风。可以纳入赛璐璐（cel-shaded）风格的角色、2D 像素、3D / 假 3D 像素等，多种画风和角色都能进来。

`lizliz404/niche-tasks` 里可以参考的案例：

| 画风 | niche-tasks 案例 | 能借鉴什么 |
|---|---|---|
| 2D 像素角色与动画 | [`028-pixel-animation-wheels`](https://github.com/lizliz404/niche-tasks/tree/master/028-pixel-animation-wheels) | 实测过的 CC0/MIT 像素精灵表与角色资产目录；pixelcore / pixelfx 负责光影和动效。适合做像素 guardian 的待机与走路循环 |
| 2D 像素工作流 | [`005-pixel-metroidvania-workflow`](https://github.com/lizliz404/niche-tasks/tree/master/005-pixel-metroidvania-workflow) | xikhar 的 pixelcore（MIT）加公开 prompt 工作流；同作者也预告过 native 3D pixel art 引擎 |
| 3D / 假 3D 像素 | [`010-sprite-stacking`](https://github.com/lizliz404/niche-tasks/tree/master/010-sprite-stacking) | danielwh2/sprite-stacking（MIT）：四视图切成切片，叠成可旋转的假 3D 像素物体；含作者的切片龙喷火演示，可作为可转动的 3D 像素 guardian 参考 |
| 像素场景 / 视差背景 | [`006-pixel-parallax-production-fixes`](https://github.com/lizliz404/niche-tasks/tree/master/006-pixel-parallax-production-fixes)、[`003-visual-systems-lab`](https://github.com/lizliz404/niche-tasks/tree/master/003-visual-systems-lab) | 多层像素视差与限色 dither，可给像素 guardian 配一块有纵深的休息背景 |
| 2D 手绘 / 分层循环动画 | [`002-visual-remake-lab`](https://github.com/lizliz404/niche-tasks/tree/master/002-visual-remake-lab)（Civort「The Jungle Remembers」） | 分层手绘加局部循环的做法（作者用 Clip Studio Paint 手绘、After Effects 分层动），接近二维动画 / 赛璐璐一路的手绘分层思路 |
| 3D 渲染质感 | [`009-cycles-goldframe-lookdev`](https://github.com/lizliz404/niche-tasks/tree/master/009-cycles-goldframe-lookdev) | Blender Cycles 金帧 look-dev 合同：先定一张批准的目标帧，再让后续画面逼近它。可用来给 3D guardian 定画风基准 |

说明：niche-tasks 里目前**没有**专门的赛璐璐案例，上表中 002 的手绘分层和 009 的 3D look-dev 只是邻近参考，赛璐璐 guardian 需要另行找参考或自制。

## 4. 通过插件 JSON 自定义 guardian：现状与缺口

现状（`main` @ `ba0be5a`）：

- guardian 只能在四个枚举值里选：`cat | corgi | minimal | custom`（`PauseyModel.js` 的 `PET_PRESETS`，`describe` 里 `pet` 也是这个枚举）。
- `custom` 的做法：扫描 `~/.config/omarchy/pausey-pet/` 目录，取按文件名排序后的**第一个** `.webp/.gif/.png/.jpg` 文件（`Service.qml` 的 `scanCustomPet`）。
- 自定义图**没有入场走路动画**（`supportsWalkEntrance` 只对 cat / corgi 为真），只有待机循环加代码层面的呼吸缩放。
- 插件的 JSON 控制面（`configure '{"pet":"custom"}'`）只能选预设，不能指定文件、不能描述动作、不能描述画风。
- `manifest.json` 只暴露了 `barMode` 一个设置项。

要做到 Liz 说的「通过 plugin JSON 自由 customize 自己想要的 guardian」，大致还缺：

1. **guardian 描述文件**：例如 `pausey-pet/guardian.json`，声明名称、画风标签、各状态素材（入场 / 待机 / 退场）、帧率或帧时长、缩放方式（像素风用 nearest，不要平滑放大）、尺寸与锚点。
2. **多套 guardian 共存与切换**：现在目录里只能用第一个文件；应能列出多套，并用 JSON / IPC 按名字切换。
3. **自定义 guardian 也能走完整三段编排**：允许提供自己的入场动画；没有时给一个合理的默认入场。
4. **像素风的渲染处理**：当前 `Image` 一律 `smooth: true`，像素画放大后会糊。
5. **内置多画风样例**：至少各放一套赛璐璐、2D 像素、3D 像素 guardian，让用户看到可以换成什么样，也方便照着改 JSON。

## 5. 建议的下一步（仅供参考）

先定 guardian 包格式：写一份 `guardian.json` 规格，并让 `custom` 读取它（状态素材、帧率、缩放方式、画风标签），同时补上自定义入场。然后用这套格式做一套 2D 像素 guardian（素材可参考 028 的开源精灵表）作为样例，验证格式是否够自由，再扩展到 3D 像素（010）和赛璐璐。与此同时，现有猫狗至少应把走路图换成真正的多帧走路循环。

## 6. 具体问题的实现参考

各项问题落到文件、行号和字段的定位，以及 `guardian.json` 包格式草案、可复用的现有代码、建议顺序和各画风接入注意点，见 [Guardian 升级实现参考](./guardian-upgrade-blueprint.md)。那份文档是**实现参考，不是硬性命令**。

更正：上文第 2 节提到「狗的差分图里还能看到横向条纹状的帧间抖动」。复核后确认，这些条纹来自全透明像素（alpha = 0）里残留的 RGB 值，实际显示时看不见，不必当作可见缺陷。
