# 空间文档夹（Muse 空间版无限画布）

> 用途：Nathan 无法提供空间代码，空间版由 Muse 构建器维护。本夹记录空间版的全部优化做法与红线，构建/修改空间前先读本夹，改完把新经验补进来。代码版在 `code/`，空间版与代码版功能对齐、实现可不同。

## 对应关系
- 原画布空间：无限画布（slug `wu-xian-hua-bu`），本仓库对应它。
- 网上的画布（slug `wang-shang-de-hua-bu`）是另一空间，不动、不合并。
- 本地代码 commit 后推 GitHub 须 Nathan 每次确认；空间部署不等于推 GitHub。

## 红线
- UE 人偶模型不换：原文件 `code/assets/models/ue-mannequin-retopology.glb`（750,464B）保留原样；红/蓝胶囊只是加载失败占位，绝不能长期停在胶囊冒充模型。
- 不抄 LibTV 等商业产品代码/素材，只学功能交互自己实现（REA 行为逆向：实测→证据清单→适配实现）。
- 三主题：暖纸（手机默认）/黑白经典（桌面默认）/暖夜护眼，手动选择持久化。
- 未实测项必须标注，不得宣称全链通。

## 空间版关键优化（2026-12-21 已落地）
### 模型加载（最重要教训）
- 空间媒体通道取 GLB 不可靠：实测报错 `media request timed out: spaces.cvm.get`、回退 `media channel closed`，Cache Storage 因首次没下下来而为空，点重试仍超时。
- 解法：meshopt 压缩版 GLB（约 276–283KB，原版 750KB，骨骼/顶点逐字节一致）以 base64 内嵌进空间代码包，本地解码喂 GLTFLoader，完全不走媒体通道；解码结果存 Cache Storage 二次缓存，空闲预解码。
- 加载进度不假停 0%：显示请求/下载 KB/解析阶段；失败明确报错+重试按钮，写明胶囊只是占位。
- 本地代码版对应：压缩版 `ue-mannequin-optimized-v2.glb`（167,504B）优先加载，失败回退原版；流式进度显示已下载 KB；Cache Storage 缓存。

### 性能
- 导演台：移动端 pixelRatio≤1.5、关抗锯齿、阴影 512 降档、静止停 RAF 按需渲染、页面隐藏停渲染、拖人偶 rAF 节流、森林树木 InstancedMesh 实例化。
- 画布：手势 pointermove 只写 ref、每帧提交一次；拖动中不保存、松手存一次；NodeCard/Minimap memo+稳定回调；连线/小地图 rAF 节流；选中局部更新不全量重建；图片懒加载。
- 包体积：模型内嵌后产物约 2.63MB→1.98MB，优化优先减包不增包。

### 移动端点击
- 热区≥44px（工具坞约57×49、+手柄44px、小图标 hit-expand≥46px）；:active 按压缩放提亮即时反馈；touch-action manipulation；触摸拖动阈值约9px 防误触；顶栏手机版图标化/短标签防溢出；输入框16px防 iOS 放大。

### 功能（LibTV 逆向两批 + A/B 迁移）
- 节点下方锚定生成器面板，屏幕尺寸不随画布缩放，可展开大弹窗，点空白/Esc 关闭。
- 风格/配色/构图三卡+选择器（搜索/收藏/最近/大图预览），选中写入提示词。
- 模型菜单每项一句定位；参数胶囊合并比例/分辨率/张数或时长（含21:9、2.35:1、1:2.35）；偏好模型不可用自动换并说明，不用填 API 密钥。
- 提示词 @引用画布素材自动连线；节点左右 + 引用生成上下游自动连线。
- 画布参考选择模式（状态条/生成禁用写原因）+ 智能引用 AutoLink。
- 功能菜单分组、禁用标注原因；空节点图生图/高清快捷入口；滚出视野返回节点。
- 快捷键 1–4 建节点、F 适合、Alt+拖复制、Ctrl/Cmd+D 副本、Shift+? 面板。
- rea-video 参考视频拆解：抽帧切镜头、预览首帧/时长、铺分镜节点链、导出 VIDEO.md，提示词占位标注需精修。
- A/B 迁移：拆镜预览可编辑自动连线、引用链可见、选段合成节点、尾帧接下一镜、成品下载/项目备份、运行前检查、失败重试记变量。

## 链路核验教训（2026-12-21 晚《中国汉字里的羊》复刻前核验）
- 尾帧抽帧必须 JPEG+限宽（≤960px）：PNG 原尺寸帧图 dataURL 数 MB 且在节点 output/outputImage/素材库三处重复存，撑爆 localStorage 后所有保存静默失败（只 toast），尾帧接下一镜/合成看似无反应。本地版已修（extractFrameDataUrl）；save() 加配额兜底：剔除 >300KB dataURL 重试保结构。
- 图片连视频角色推断：首帧槽空→首帧、已占→尾帧、都占→参考图；图片连图片→参考图。旧逻辑永远「首帧」，尾帧槽连不进去且运行前检查报首帧重复。空间版需同步此推断。
- VIDEO.md 导出对齐 rea-video：卡片含 made_mix/confidence/readers/source，时间线含 story/seen/act/camera/overlay/made~/material~/remake/flag（待填不假装），完整拆片包仍走 rea-video decompose。
- 实测基线（本地版无头 Chrome）：新建项目→建节点→生成器三卡/模型定位/参数胶囊→风格选择写入→@引用自动连线（提示词边）→右 + 引用生成下游（首帧边）→拆解真实 10s 视频切 3 镜铺链→尾帧接下一镜（2s）→选段合成 2 段真出 MP4 回填（浏览器合成无音轨；空间版走服务端 FFmpeg 带音轨）→刷新持久化。空间版只读巡检确认入口齐全；空间端到端真出片（拆解真跑/生成/合成/下载）未实测，不得宣称全链通。

## 验收规矩
- 每批逐项实测汇报：探针能测的给数据/截图；探针测不了的（真机帧率、捏合、点空白坐标、下载点击）明确标注未实测，等 Nathan 真机验收。
- 导演台验收必须截图看到 UE 人偶本体+状态栏已加载，胶囊截图不算通过。
- 改完空间同步改本地代码并 commit；推 GitHub 等 Nathan 点头。

## 参考仓库（已拉到云电脑 ~/workspace/rea-repos/）
- morluto/rea：逆向方法（调查→证据→适配实现），MIT；未运行其安装程序。
- JuneYaooo/rea-video：逐镜头视频拆解/VIDEO.md，Apache-2.0；只读参考格式。
- JoasASantos/REA-Prompts：逆向提示词库，MIT。
- 角色颜色：每名角色独立克隆材质，按序号自动配色（1蓝#4F8EF7、2红#E0524D、粉/橙/紫/绿轮换）；共用材质会导致全员同色，禁止。男女8档素体骨骼缩放保持，女性默认与男性不同色。

## 三模型对齐批次0-4（2026-12-22 云电脑代码先落地，未部署空间、未推 GitHub）
- 新模块 `code/src/video-spec.js`（纯逻辑，浏览器 `window.VideoSpec` + Node 单测）：
  MODEL_CAPS（h3-fl2va/h3-ref2va/muse-video/seedance-2.0/2.0-fast/2.5/2.5-flash/2.6/1.x历史/kling·veo·sora占位）、
  统一字段迁移（旧 seedance→seedance-2.0、duration字符串→durationSec、res→resTier、pending→draft、
  边 role 音频→参考音频/首帧(跨集)→首帧、edge.order/refUse/trim）、三级校验
  （errors拦截/degradations需确认不静默/warnings自动映射+未核实标注）、提示词转换
  （H3三段/六段 `<Picture 1>`、Seedance `@图片1`/API线`图片1`、Muse六段式+ASCII名）、
  任务包 zip（jobs+assets素材本体+manifest，修500字截断）、results回包解析（id/rev/hash，变了标stale）。
  格式定版见 `docs/任务包与回包格式.md`。空间版复刻时整文件可搬，UI 接入点在 app.js。
- app.js 接入：视频面板模式分段（文生/首帧/首尾帧/全参考+自动）、首尾槽卡、三组参考有序条带
  （编号/用途标签/左右移排序/超限标红）、冲突二选一、校验红黄条、六段结构化编辑+按模型预览/override、
  参数（时长秒/比例/档位旁注实际值/候选/种子/衔接/引用线）；连线按源媒体类型推断
  （音频→参考音频、视频→参考视频、上传按文件类型），连边即拦超限；节点状态色+模式/模型/参考计数徽章，
  节点上通过/打回；状态机 draft/queued/running/review/passed/rejected/stale/locked，
  仅 passed 抽正式尾帧（未验收预览尾帧不可连首帧）、下游锁定、上游打回下游 stale+换新尾帧、
  打回分类对齐脚本包 review.py（random/motion/continuity/quality/identity/audio/machine/other，≤3次超限停）、
  takes 多版本可切换；时长超限拆段建接力链；导出单/批任务包（独立先行、同模型排一起、锁定跳过列清单）、
  导入回包回填成片+尾帧进 review。导演台 director.js 未动，UE 人偶未动。
- 教训：migrateState 在 state 初始化时调用，此时模块内 `VS` 变量尚未赋值，
  迁移函数必须直读 `window.VideoSpec`，否则旧数据迁移静默不跑（无头实测抓到）。
  FL2VA 参考图上限 0：连参考图会被连边拦截，首尾+全参考冲突态主要经切模型进入，面板二选一处理。
- 本地实测（2026-12-22）：单测 `code/tests/video-spec.test.mjs` 10/10；
  无头 Chromium E2E 20/20（旧迁移、首尾帧、参考图第10张拦截、参考视频/音频推断、音频单独、
  冲突降级、任务包解包核本体、回包回填/stale、验收门锁定/解锁/正式尾帧/打回stale、拆段、
  手机390视口无溢出+热区44px、控制台无报错）；导出 H3 jobs 经脚本包 runner --dry-run 验证
  （独立先行、链式等上游验收）。未测：真机触摸/帧率、空间版、真模型生成、deflate zip 回包（只解 store 并明确报错）。
