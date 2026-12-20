# Muse 空间画布 · 标准规范（v3 · 面向 Muse 开发空间站）

> **目的**：让任何人、任何 Muse 实例、或未来的 **Muse 开发空间站** 接手本项目时，都能遵循**同一套简洁、清晰、可扩展的标准**——不乱加杂项、不重复造轮子、不踩已验证的坑。

- **Figma 设计稿（UI 1:1 单一事实源）**：https://www.figma.com/design/V1KDV8BZ8ZKyFivzKzbtvj
- **本地代码入口**：`code/`（零 CDN 本地化 Three.js + UE 人偶 GLB，共 ~1.8 MB）
- **双轨导演技能**：`skills/video-director/SKILL.md`
- **失败经验账本**：`skills/video-director/lessons-learned.md`

---

## 1. 产品层级标准（Project → Shared Assets → Episode Canvases）

```text
项目空间（Project）
 ├── 元信息：name / track("story"|"art") / ratio("16:9"|"9:16"|"2.39:1") / styleContract
 ├── 共享素材库（assets[]）：全项目所有分集共用
 │    ├── 角色三视图基准（参考列表永居第 1 位）
 │    ├── 场景 / 道具参考图
 │    ├── ★ 跨集首帧 / 尾帧（isTail: true）
 │    └── 3D 导演台导出构图图 PNG / 运镜参考视频 MP4/WebM
 └── 分集画布（episodes[]）：每集一张独立 2D 无限画布（Web 与移动端均保持 2D 空间画布）
      ├── nodes[]：7 型标准节点
      └── edges[]：带语义角色的贝塞尔连线（首帧 / 尾帧 / 参考图 / 参考视频 / 提示词 / 音频）
```

---

## 2. 7 型标准节点与视频节点工具栏规范

### 节点类型（固定 7 型）
| 类型 (`type`) | 语义色 | 主要用途 | 输出端口 |
| --- | --- | --- | --- |
| `text` | `#3B82F6` | 剧情、风格契约、提示词 | `out` |
| `image` | `#16A34A` | 三视图、首帧图、场景参考 | `out` |
| `video` | `#7C3AED` | 分段出片、运镜生成、超分目标 | `out` |
| `audio` | `#DB2777` | 旁白、对白、音效、环境音 | `out` |
| `script` | `#EA580C` | 分镜表、起势/接触/落点节拍 | `out` |
| `upload` | `#D97706` | 本地上传 / 跨集引用共享素材 | `out` |
| `director` | `#0891B2` | 3D 导演台（真实 UE 素体 + 0–60s） | `out-image`（构图图）/ `out-video`（参考视频） |

### 视频节点选中态快捷工具栏（标准动作 & Muse 任务单钩子）
选中任意 `video` 节点时，顶部/悬浮工具条提供标准动作。**浏览器本地能做的直接执行；需要重型模型/FFmpeg 算力的动作统一生成标准任务单交由 Muse 后端调用模型完成（不假装前端已完成）**：

| 动作 (`action`) | 标签 | 前端独立版行为 | 未来 Muse 空间站标准执行 |
| --- | --- | --- | --- |
| `save-asset` | 保存到素材库 | ✅ 直接写入 `project.assets[]` | 同步写入云端项目素材库 |
| `extract-first` | 提首帧 | ✅ `<video>` Canvas2D 抽第 `0.05s` 帧入库 | FFmpeg `-ss 0 -frames:v 1` |
| `extract-last` | 提尾帧 | ✅ `<video>` Canvas2D 抽 `duration-0.1s` 帧入库 | FFmpeg `-sseof -0.1 -frames:v 1` |
| `extract-audio` | 提取音轨 | 📤 生成标准任务单 JSON | FFmpeg 抽无损音频新建 `audio` 节点 |
| `split-av` | 分离音视频 | 📤 生成标准任务单 JSON | 输出纯画面 `video` + 纯音轨 `audio` |
| `trim-clip` | 截取片段 | 📤 生成标准任务单 JSON（填起止秒） | FFmpeg `-ss / -to` 无损截取 |
| `upscale` | **超分 (HD/4K)** | 📤 **UI 占位 + 生成超分任务单 JSON** | **由 Muse 调超分模型输出高清视频回填** |
| `replace-video` | 替换视频 | ✅ 打开本地文件选择覆盖节点 | 上传并保留历史版本 |

---

## 3. 3D 导演台标准契约（v3）

- **渲染引擎**：本地 vendored **Three.js（MIT，零 CDN）**；资产为 `assets/models/ue-mannequin-retopology.glb`（733 KB，**Sketchfab Standard**，随附 `.license.txt`）。
- **8 档 UE 素体**（`Bip001` 骨骼缩放，对齐 `framegendev/rig-bones.ts`）：`mannequin`（男）、`female`（女）、`broad`（宽厚）、`muscular`（健壮）、`slim`（纤细）、`teen`（少年）、`child`（儿童）、`chibi`（二头身）。
- **标准动作库**：
  - 常规与行走：`站`、`走`（**实时摆臂迈腿循环动画**）、`跑`、`坐`、`蹲`、`跪`、`举手`、`招手`、`指`、`抱臂`、`叉腰`
  - 武打与动作：`起势`、`出拳`、`格挡`、`踢击`
- **场景预设**：`森林`（默认：蜿蜒小路 + 多层松树/阔叶树，用于人物行走运镜参考）、`荒原`、`街道`、`室内`、`暗棚`。
- **群体与扩展**：支持 `+ 阵列`（如 `3×3` / `5×5` 群演矩阵）和 `本地导入 .glb`（自动归一化到 `1.8m`、水平居中、脚底贴地 `y=0`）。
- **时间线**：**`0–60 秒`**（快捷 `5s / 10s / 15s / 30s / 60s`）；**严禁在渲染 `tick()` 中用 `Math.round(t*30)/30` 覆盖连续浮点时间**（会导致 60Hz+ 屏幕永远停在 `0.0s`）。
- **导出双闭环**：`导出构图图`（`1280×720 PNG`）与 `导出参考视频`（`1280×720 MP4/WebM`, `30fps`，带进度条与取消按钮）必须同时做到：**① 触发浏览器真实文件下载 ② 回填节点并支持节点内播放视频 ③ 沉淀进项目共享素材库 ④ 自动附带运镜提示词**。

---

## 4. 开源 CC0 免费 3D 资产与空间参考来源（给 Muse 扩充场景用）

以后想为《西游记》、赛博都市、古风宫殿、自然森林扩充高质量 3D 场景/道具/动作参考时，优先从以下 **CC0 / 免费可商用开源站点** 拉取 `.glb` 并保留许可说明（`.license.txt`），再直接拖进本导演台 `本地导入 .glb`：

| 站点 | 许可 | 最适合拿什么 |
| --- | --- | --- |
| [Poly Haven](https://polyhaven.com/models) | **CC0（无署名商用）** | 写实岩石、树木、家具、室内外道具、HDRI 环境贴图 |
| [Kenney.nl](https://kenney.nl/assets) | **CC0** | 风格化自然、森林、建筑、街道低模套件（加载极快） |
| [Quaternius](https://quaternius.com/) | **CC0** | 模块化村庄、森林、地牢、载具与绑定角色动画包 |
| [ambientCG](https://ambientcg.com/) | **CC0** | 地面/泥土/草地/石砖 PBR 贴图材质 |
| [Sketchfab（筛选 Downloadable + CC0 / CC-BY）](https://sketchfab.com/features/free-3d-models) | CC0 / CC-BY（注意核对单品） | 精细东方建筑、石门、兵器、特殊地形 |
| [Mixamo](https://www.mixamo.com/) | Adobe 免费商用许可（不可再分发原包） | 专业动捕武打、翻滚、拔刀、行走、跑步动作参考 |

> **安全与许可红线**：任何下载放入本仓库的 `.glb` / 资产必须同目录保留 `.license.txt` 写明来源、作者与许可类型；不要把大体积第三方模型（>5 MB）直接塞进 Git 主干，建议放外部对象存储或用户本地目录。

---

## 5. 双轨创作与 AI 自主验收（无人工死门禁）

- **轨道 A（故事 / 武打短片）**：风格契约 → 角色三视图排第 1 位 → 起势/接触/落点快切（`1.5–2.5s`）→ 导演台走位参考 → 尾帧接首帧 → AI 五步抽帧自检。
- **轨道 B（艺术风景 / 意境空镜）**：跳过三视图 → `muse-video-skill` 38 案例定影调 → 六段式光影运镜提示词 → 统一规格拼接。
- **经验积累闭环**：失败**禁止盲目重抽**；单镜最多 **2 轮**单变量调整，每次打回必记 `lessons-learned.md`。
