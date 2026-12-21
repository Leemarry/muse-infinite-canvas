# Muse 空间画布（无限画布 + 3D 导演台 + 双轨导演技能）

全中文的 **项目 → 跨集共享素材库 → 分集 2D 无限画布 → 3D 导演台** 创作调度台。
浅色默认 + 深色双主题，Web 与移动端均保持**真 2D 空间无限画布**；零外部依赖、零 CDN，断网及 `file://` 直接可开。

## 快速开始

```bash
git clone https://github.com/Leemarry/muse-infinite-canvas.git
cd muse-infinite-canvas/code
node server.mjs
# 浏览器打开 http://localhost:5173/（也可直接双击 code/index.html）
```

- **Figma 设计稿（UI 1:1 标准，Web/移动双页、浅深双主题、含 3D 导演台 8 档 UE 素体 & 视频工具栏）**：https://www.figma.com/design/V1KDV8BZ8ZKyFivzKzbtvj
- **正式规范（面向未来 Muse 开发空间站，含视频超分/首尾帧规范 & CC0 免费 3D 资源站点）**：[`docs/STANDARD.md`](docs/STANDARD.md)
- **独立版说明**：[`code/README.md`](code/README.md)
- **空间文档夹（空间版优化做法/红线，改空间前必读）**：[`docs/空间/README.md`](docs/空间/README.md)
- **双轨 AI 导演技能（开拍必读！）**：[`skills/video-director/SKILL.md`](skills/video-director/SKILL.md)
- **失败经验与避坑账本（杜绝盲抽循环）**：[`skills/video-director/lessons-learned.md`](skills/video-director/lessons-learned.md)
- **配套 3 个上游 GitHub 技能安装指南**：[`skills/video-director/INSTALL.md`](skills/video-director/INSTALL.md)

## 核心能力（v2）

1. **项目 → 共享素材库 → 分集画布**：内置《西游记》双集示例（EP01 大闹天宫提取尾帧 → EP02 五指山下复用首帧）与「晨雾山谷」轨道 B 意境示例。
2. **真 2D 空间无限画布（Web + 移动端）**：点阵底板、拖动画布平移、滚轮/双指缩放、拖端口/点端口连线、撤销重做、自动整理布局、小地图。
3. **3D 导演台（本地 Three.js + 真实 UE 人偶 GLB，零 CDN）**：
   - 统一单顶栏、`导演视角 / 机位视角` 切换、九宫格构图辅助、头顶角色名标签。
   - **真实 3D 人偶网格**（`ue-mannequin-retopology.glb`，733KB，Sketchfab Standard 许可，随附 `.license.txt`），告别方块「像素人」。
   - **8 档素体骨骼缩放**（参数参考 `framegendev` `rig-bones.ts`）：`男性 / 女性 / 宽厚 / 健壮 / 纤细 / 少年 / 儿童 / 二头身` + 8 色配色。
   - **5 大场景**：默认 **`森林`**（小路 + 多层松树/阔叶树，角色真实摆臂迈腿行走！）、`荒原`、`街道`、`室内`、`暗棚`。
   - **`+ 阵列`（3×3 / 5×5 群演矩阵）** + **本地导入任意 `.glb` 模型**（自动归一化居中贴地）。
   - **0–60 秒时间线**（快捷 `5s / 10s / 15s / 30s / 60s`），已修复高刷屏播放卡死在 `0.0s` 的 Bug；支持实时行走/奔跑循环与武打姿势（`起势 / 出拳 / 格挡 / 踢击`）。
   - **真实导出闭环**：`导出构图图`（1280×720 PNG）与 `导出参考视频`（MP4 / 降级 WebM，含进度条与取消）**同时触发浏览器文件下载 + 回填节点视频/图片预览 + 沉淀进项目共享素材库**。
4. **双轨 AI 导演技能 & 失败经验账本**：
   - **轨道 A（故事 / 武打短片）**：风格契约 → 角色三视图排第 1 位 → 起势/接触/落点快切（1.5–2.5s）→ 导演台走位 → 尾帧接首帧。
   - **轨道 B（艺术风景 / 意境空镜）**：跳过三视图，直接走 38 案例影调参考 + 六段式光影运镜提示词。
   - **去掉僵化人工死门禁**：AI 自主五步抽帧自检，失败按单变量归因打回并记入 `lessons-learned.md`（也可直接在画布右侧「避坑经验」标签追加）。

## 接手方 / Muse 阅读顺序

1. [`skills/video-director/SKILL.md`](skills/video-director/SKILL.md) 与 [`lessons-learned.md`](skills/video-director/lessons-learned.md)（导演视角、双轨拆镜、避免盲目重试）。
2. [`skills/video-director/INSTALL.md`](skills/video-director/INSTALL.md)（按需安装 3 个 MIT 上游技能仓库：`muse-video-prompt-skill`、`Muse-animated-short-film`、`muse-video-skill`）。
3. `docs/交接说明.md`、`docs/画布规格.md`、`docs/执行规则.md`、`docs/验收清单.md`（原始交接文档）。
4. 记忆管理按 `docs/记忆大师.md` 执行（技能在 `skills/memory-master/SKILL.md`）。

## 原则

- 全中文界面，专有名词/路径/命令保留原文。
- 不收集、不保存任何 cookie / token / 密钥；独立版不含 Muse 账号额度，真生成走任务单派活回填。
- 花钱、订阅、发布、批量删除须用户确认；单镜创作与自检打回由 AI 自主完成。
