# Muse无限画布

无限画布生图生视频调度台。节点连线安排文本、图片、视频、音频生成任务，全中文界面，手机触控优先 + 网页可用。

## 代码入口（独立可部署版）

完整源码在 [`code/`](code/) 目录，零依赖、零 CDN，克隆下来即可运行：

```bash
git clone https://github.com/Leemarry/muse-infinite-canvas.git
cd muse-infinite-canvas/code
node server.mjs
# 打开 http://localhost:5173/
```

也可以直接用浏览器打开 `code/index.html`（file:// 可用）。

- 中文使用说明：[`code/README.md`](code/README.md)（部署、使用、接自己的 Muse/Gemini 派活、节点标准）
- Figma 设计稿（UI 1:1 标准，Web/移动双页、浅深双主题）：https://www.figma.com/design/V1KDV8BZ8ZKyFivzKzbtvj
- 含：无限画布、7 型节点（文本/图片/视频/音频/脚本/上传/3D导演台）、导演台时间线关键帧、导出构图图+参考视频、双输出端口、任务队列、提示词库、素材沉淀。
- 说明：独立版不含 Muse 账号生图生视频额度，真生成靠任务单派给 Muse/Gemini 后回填；不收集任何 cookie/token/密钥。

## 这个仓库是干什么的

这是交接仓库。无限画布最初建在主 Muse 账号里，空间不能直接转移到其他 Muse 账号，所以把完整规格放在这里：接手的 Muse（Muse 3号）读完本仓库，在自己的账号里照着建一个一样的无限画布空间，之后 Nathan 直接在那边使用、直接下单生成，不再经主 Muse 传话。

## 接手方要做的事

1. 读 `docs/交接说明.md`（任务与边界）、`docs/画布规格.md`（界面与节点）、`docs/执行规则.md`（生成与自评估）、`docs/验收清单.md`（自测项目）。
2. 在自己的 Muse 账号里创建一个无限画布 Space，按规格实现。
3. 按验收清单逐项自测，全部通过后回报 Nathan：状态、空间已建好、验收结果一句话。
4. 记忆管理按 `docs/记忆大师.md` 执行；技能安装与记忆设计方法看 `docs/记忆设计交接.md`，技能文件在 `skills/memory-master/SKILL.md`。

## 原则

- 全中文界面，专有名词/路径/命令保留原文。
- 手机触控优先，网页可用；单击节点只选中，双击或点编辑才打开编辑面板，拖动和缩放不误触。
- 生成任务自己执行、自己评估，不合格自己重做；花钱、订阅、发布、删除须 Nathan 确认。
- 极简回报：状态、成品文件、一句话结论。
