/* Muse 无限画布 —— 画布核心
* 依赖（同目录另外两个文件，普通 script 加载，file:// 可开）：
* window.Executors = { list:[{id,name}], run(task)=>Promise<{status,note,outputs}>}
* window.DirectorStage = { open(node,{onExport})}
* 两者未加载时本文件有兜底提示 / 本地演示，不白屏。
*/
(function () {
'use strict';

/* ================= 常量 ================= */
var STORAGE_KEY = 'muse-infinite-canvas-v1';

var NODE_TYPES = {
text: { name: '文本', desc: '文案 / 口播稿 / 创意', w: 340, h: 240, icon: 'text'},
image: { name: '图片', desc: '生成或改一张图', w: 340, h: 240, icon: 'image'},
video: { name: '视频', desc: '首尾帧 / 参考生成视频', w: 420, h: 236, icon: 'video'},
audio: { name: '音频', desc: '配音 / 音乐 / 音效', w: 340, h: 120, icon: 'audio'},
script: { name: '脚本', desc: '分镜脚本 / 拍摄脚本', w: 340, h: 240, icon: 'script'},
upload: { name: '上传', desc: '上传图片 / 视频 / 音频', w: 340, h: 240, icon: 'upload'},
director: { name: '导演台', desc: '3D 构图 / 机位 / 镜头', w: 420, h: 280, icon: 'director'}
};
var TYPE_ORDER = ['text', 'image', 'video', 'audio', 'script', 'upload', 'director'];

var DEFAULT_EXECUTORS = [
{ id: 'local-demo', name: '本地演示'},
{ id: 'claude-self', name: '本 Muse'},
{ id: 'claude-mail', name: '其他 Muse 邮箱派活'},
{ id: 'gemini-web', name: 'Gemini 网页队列'}
];

var EVAL_LABELS = { pending: '待评估', passed: '评估通过', rejected: '打回'};
var TASK_LABELS = { queued: '排队', running: '执行中', done: '完成', failed: '失败', rejected: '打回'};
var VIDEO_ROLES = ['首帧', '尾帧', '参考图', '参考视频'];
var KIND_LABELS = { text: '文本', image: '图片', video: '视频', audio: '音频'};

var PRESET_PROMPTS = [
{ id: 'preset-1', cat: '图片', title: '电影感人像', body: '电影感人像摄影，站在，柔和侧光，浅景深，85mm 焦段，皮肤质感真实，背景虚化有层次，16:9 横构图，无文字无水印'},
{ id: 'preset-2', cat: '图片', title: '产品海报主图', body: '产品海报主图，居中大特写，纯色渐变背景，柔和棚拍光影，底部留白放标题，质感高级，商业广告级渲染'},
{ id: 'preset-3', cat: '视频', title: '电影分镜 · 推进镜头', body: '镜头缓慢推进，在中，电影级光影，浅景深，画面稳定无抖动，5 秒，16:9，无字幕无水印'},
{ id: 'preset-4', cat: '视频', title: '首尾帧过渡', body: '从首帧自然过渡到尾帧，保持一致，动作连贯，镜头匀速运动，光线与色调前后统一，5 秒，16:9'},
{ id: 'preset-5', cat: '文本', title: '短视频口播稿', body: '写一条 45 秒短视频口播稿，主题：前 3 秒抛钩子，中间讲清一个机制并举例，结尾回收开头并引导关注。口语化，短句，每句不超过 20 字'},
{ id: 'preset-6', cat: '脚本', title: '分镜脚本拆分', body: '把创意拆成 5 个分镜，每镜写清：景别、机位运动、画面内容、台词/旁白、时长。总时长控制在 30 秒内'},
{ id: 'preset-7', cat: '音频', title: '旁白配音', body: '用温和清晰的女声朗读：。语速适中，停顿自然，情绪，无背景音乐'},
{ id: 'preset-8', cat: '导演台', title: '镜头语言说明', body: '场景，景别，焦段，机位，主体位于画面三分法交点，前景有遮挡营造纵深'}
];

/* 内联 SVG 线条图标：24 网格 / stroke 2 / 圆头圆角 */
function svgIcon(inner) {
return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
}
var ICONS = {
canvas: svgIcon('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5-9 9"/>'),
plus: svgIcon('<path d="M12 5v14M5 12h14"/>'),
minus: svgIcon('<path d="M5 12h14"/>'),
x: svgIcon('<path d="M6 6l12 12M18 6L6 18"/>'),
edit: svgIcon('<path d="M17 3a2.8 2.8 0 1 1 4 4L8 20l-5 1 1-5L17 3z"/>'),
trash: svgIcon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
copy: svgIcon('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
undo: svgIcon('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
redo: svgIcon('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
fit: svgIcon('<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
sparkles: svgIcon('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>'),
sun: svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
moon: svgIcon('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>'),
assets: svgIcon('<rect x="3" y="7" width="14" height="14" rx="2"/><path d="M7 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2"/>'),
book: svgIcon('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5v14z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'),
tasks: svgIcon('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 5l1 1 2-2M4 11l1 1 2-2M4 17l1 1 2-2"/>'),
list: svgIcon('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
arrange: svgIcon('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
more: svgIcon('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
play: svgIcon('<path d="M7 4.5v15l13-7.5-13-7.5z"/>'),
download: svgIcon('<path d="M12 3v12M6.5 10L12 15.5 17.5 10M4 20h16"/>'),
check: svgIcon('<path d="M4.5 12.5l5 5L19.5 7"/>'),
retry: svgIcon('<path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/>'),
loader: svgIcon('<path d="M12 3a9 9 0 1 0 9 9"/>'),
text: svgIcon('<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>'),
image: svgIcon('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'),
video: svgIcon('<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5L21.5 7v10l-6-3.5"/>'),
audio: svgIcon('<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>'),
script: svgIcon('<path d="M6 2h12v20H6z"/><path d="M9 7h6M9 11h6M9 15h4"/>'),
upload: svgIcon('<path d="M12 16V4M6.5 9.5L12 4l5.5 5.5"/><path d="M4 20h16"/>'),
director: svgIcon('<path d="M3 10h18v10H3z"/><path d="M3.5 5.5L20.5 3l.7 4L4.2 9.5z"/><path d="M8 4.8l2 4.2M13.5 4l2 4.2M19 3.2l2 4.2"/>')
};
function icon(name) { return '<span data-icon="' + name + '">' + (ICONS[name] || '') + '</span>';}
function hydrateIcons(root) {
(root || document).querySelectorAll('[data-icon]:empty').forEach(function (el) {
var name = el.getAttribute('data-icon');
if (ICONS[name]) el.innerHTML = ICONS[name];
});
}

/* ================= 工具 ================= */
function uid(prefix) {
return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
function esc(s) {
return String(s == null? '': s)
.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v));}
function fmtTime(ts) {
var d = new Date(ts);
function p(n) { return (n < 10? '0': '') + n;}
return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function executorList() {
if (window.Executors && Array.isArray(window.Executors.list) && window.Executors.list.length) {
return window.Executors.list;
}
return DEFAULT_EXECUTORS;
}
function executorName(id) {
var found = executorList().filter(function (e) { return e.id === id;})[0];
return found? found.name: id;
}

/* ================= 状态 ================= */
function makeNode(type, x, y, title, prompt) {
var spec = NODE_TYPES[type];
return {
id: uid('node'), type: type, x: Math.round(x), y: Math.round(y),
w: spec.w, h: spec.h,
title: title || (spec.name + '节点'),
prompt: prompt || '',
executor: 'local-demo',
evalStatus: 'pending', evalNote: '',
takes: [], currentTakeId: null,
output: { kind: null, value: null},
outputImage: null, outputVideo: null,
config: {}
};
}
function makeEdge(from, fromPort, to, toPort, role) {
return { id: uid('edge'), from: from, fromPort: fromPort || 'out', to: to, toPort: toPort || 'in', role: role || ''};
}

function sampleState() {
var text = makeNode('text', 60, 140, '创意文案', '雨夜便利店门口，一只橘猫蹲在屋檐下等主人，霓虹灯映在水洼里。主人撑伞出现，猫起身迎上去，温暖收尾。');
var image = makeNode('image', 500, 110, '首帧画面', '电影感画面：雨夜便利店，橘猫蹲在屋檐下，霓虹灯光映在湿地面水洼里，浅景深，16:9，无文字无水印');
var video = makeNode('video', 950, 110, '成片视频', '镜头缓慢推进，雨丝细密，橘猫抬头看向镜头方向，尾巴轻晃，5 秒，16:9，无字幕');
var director = makeNode('director', 500, 440, '导演台 · 构图', '');
director.config.director = {
type: 'street', duration: 5,
camera: { azimuth: 35, elevation: 18, distance: 6, focal: 35, shot: '中景', target: [0, 1, 0] },
persons: [{ id: 'sample-person', name: '人物1', x: 0, z: 0, rot: 0, scale: 1, pose: '站', color: '#E85D2A' }],
props: [], keyframes: []
};
var board = {
id: uid('board'), name: '示例画板', nodes: [text, image, video, director],
edges: [
makeEdge(text.id, 'out', image.id, 'in', '参考'),
makeEdge(image.id, 'out', video.id, 'in', '首帧'),
makeEdge(director.id, 'out-image', video.id, 'in', '首帧')
]
};
return {
boards: [board], activeBoardId: board.id,
assets: [], prompts: [], tasks: [], theme: 'light'
};
}

function loadState() {
try {
var raw = localStorage.getItem(STORAGE_KEY);
if (!raw) return null;
var parsed = JSON.parse(raw);
if (!parsed ||!Array.isArray(parsed.boards) ||!parsed.boards.length) return null;
parsed.assets = parsed.assets || [];
parsed.prompts = parsed.prompts || [];
parsed.tasks = parsed.tasks || [];
parsed.theme = parsed.theme === 'dark'? 'dark': 'light';
if (!parsed.boards.some(function (b) { return b.id === parsed.activeBoardId;})) {
parsed.activeBoardId = parsed.boards[0].id;
}
/* 刷新页面后，执行中 / 排队的任务视为中断 */
parsed.tasks.forEach(function (t) {
if (t.status === 'running') { t.status = 'failed'; t.note = (t.note? t.note + '；': '') + '页面刷新，任务中断，可重试';}
});
return parsed;
} catch (err) {
return null;
}
}

var state = loadState() || sampleState();
var view = { x: 40, y: 60, scale: 0.9}; /* 平移 / 缩放（不持久化） */
var selectedNodeId = null;
var selectedEdgeId = null;
var editingNodeId = null;
var pendingPort = null; /* 点选连线：已选中的源端口 {nodeId, port} */
var activeTab = 'nodes';
var runningNodes = {}; /* nodeId -> true（运行中） */
var lastShots = null; /* 助手拆分预览 */
var uploadTargetNodeId = null;

var undoStack = [];
var redoStack = [];

/* ================= DOM ================= */
var $ = function (id) { return document.getElementById(id);};
var viewport = $('canvasViewport'), world = $('world'), nodesLayer = $('nodesLayer'),
edgesSvg = $('edgesSvg'), panelContent = $('panelContent'), leftPanel = $('leftPanel'),
assistantPanel = $('assistantPanel'), selectionBar = $('selectionBar'),
editPanel = $('editPanel'), moreMenu = $('moreMenu'), toastEl = $('toast'),
boardSelect = $('boardSelect'), saveStateEl = $('saveState');

function board() {
return state.boards.filter(function (b) { return b.id === state.activeBoardId;})[0] || state.boards[0];
}
function nodeById(id) {
return board().nodes.filter(function (n) { return n.id === id;})[0] || null;
}
function findNodeAnyBoard(id) {
for (var i = 0; i < state.boards.length; i++) {
var found = state.boards[i].nodes.filter(function (n) { return n.id === id;})[0];
if (found) return { board: state.boards[i], node: found};
}
return null;
}

/* ================= 持久化 / 历史 ================= */
var saveTimer = null;
function save() {
saveStateEl.textContent = '保存中…';
clearTimeout(saveTimer);
saveTimer = setTimeout(function () {
try {
localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
saveStateEl.textContent = '已保存 ' + fmtTime(Date.now()).slice(6);
} catch (err) {
saveStateEl.textContent = '保存失败';
toast('本地存储已满（多为上传文件过大），请删除大文件节点后重试');
}
}, 250);
}
function snapshot() {
return JSON.stringify({ boards: state.boards, activeBoardId: state.activeBoardId, assets: state.assets, prompts: state.prompts});
}
function pushHistory() {
undoStack.push(snapshot());
if (undoStack.length > 60) undoStack.shift();
redoStack = [];
updateUndoButtons();
}
function restoreSnapshot(json) {
var s = JSON.parse(json);
state.boards = s.boards; state.activeBoardId = s.activeBoardId;
state.assets = s.assets; state.prompts = s.prompts;
selectedNodeId = null; selectedEdgeId = null; pendingPort = null;
closeEditPanel();
renderAll(); save();
}
function undo() {
if (!undoStack.length) { toast('没有可撤销的操作'); return;}
redoStack.push(snapshot());
restoreSnapshot(undoStack.pop());
updateUndoButtons();
toast('已撤销');
}
function redo() {
if (!redoStack.length) { toast('没有可重做的操作'); return;}
undoStack.push(snapshot());
restoreSnapshot(redoStack.pop());
updateUndoButtons();
toast('已重做');
}
function updateUndoButtons() {
$('undoBtn').disabled =!undoStack.length;
$('redoBtn').disabled =!redoStack.length;
}

var toastTimer = null;
function toast(msg) {
toastEl.textContent = msg;
toastEl.hidden = false;
clearTimeout(toastTimer);
toastTimer = setTimeout(function () { toastEl.hidden = true;}, 2600);
}

  /* ================= 视图（平移 / 缩放） ================= */
  function applyView() {
    world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')';
    var grid = 24 * view.scale;
    viewport.style.backgroundSize = grid + 'px ' + grid + 'px';
    viewport.style.backgroundPosition = view.x + 'px ' + view.y + 'px';
    var pct = Math.round(view.scale * 100) + '%';
    $('zoomLabel').textContent = pct;
    $('zoomLabelMobile').textContent = pct;
    drawMinimap();
  }
  function screenToWorld(clientX, clientY) {
    var rect = viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.x) / view.scale,
      y: (clientY - rect.top - view.y) / view.scale
    };
  }
  function zoomAt(clientX, clientY, factor) {
    var rect = viewport.getBoundingClientRect();
    var cx = clientX - rect.left, cy = clientY - rect.top;
    var newScale = clamp(view.scale * factor, 0.12, 2.5);
    var ratio = newScale / view.scale;
    view.x = cx - (cx - view.x) * ratio;
    view.y = cy - (cy - view.y) * ratio;
    view.scale = newScale;
    applyView();
  }
  function zoomCenter(factor) {
    var rect = viewport.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }
  function fitAll() {
    var nodes = board().nodes;
    var rect = viewport.getBoundingClientRect();
    if (!nodes.length) { view = { x: 40, y: 60, scale: 1 }; applyView(); return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y - 30);
      maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h);
    });
    var pad = 60;
    var scale = clamp(Math.min(
      (rect.width - pad * 2) / Math.max(1, maxX - minX),
      (rect.height - pad * 2 - 70) / Math.max(1, maxY - minY)
    ), 0.12, 1.4);
    view.scale = scale;
    view.x = (rect.width - (maxX - minX) * scale) / 2 - minX * scale;
    view.y = (rect.height - 70 - (maxY - minY) * scale) / 2 - minY * scale;
    applyView();
  }
  function centerOnNode(node) {
    var rect = viewport.getBoundingClientRect();
    view.x = rect.width / 2 - (node.x + node.w / 2) * view.scale;
    view.y = rect.height / 2 - (node.y + node.h / 2) * view.scale;
    applyView();
  }

  /* 小地图 118x80（移动端 CSS 隐藏） */
  var minimap = $('minimap');
  var minimapTransform = null;
  function drawMinimap() {
    if (!minimap || window.innerWidth <= 760) return;
    var ctx = minimap.getContext('2d');
    var W = 118, H = 80;
    var dark = state.theme === 'dark';
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = dark ? '#292625' : '#FBFAF7';
    ctx.fillRect(0, 0, W, H);
    var nodes = board().nodes;
    var rect = viewport.getBoundingClientRect();
    var viewWorld = {
      x: -view.x / view.scale, y: -view.y / view.scale,
      w: rect.width / view.scale, h: rect.height / view.scale
    };
    var minX = viewWorld.x, minY = viewWorld.y;
    var maxX = viewWorld.x + viewWorld.w, maxY = viewWorld.y + viewWorld.h;
    nodes.forEach(function (n) {
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h);
    });
    var pad = 120;
    minX -= pad; minY -= pad; maxX += pad; maxY += pad;
    var s = Math.min(W / (maxX - minX), H / (maxY - minY));
    var ox = (W - (maxX - minX) * s) / 2, oy = (H - (maxY - minY) * s) / 2;
    minimapTransform = { s: s, ox: ox, oy: oy, minX: minX, minY: minY };
    var colors = { text: '#3B82F6', image: '#22B45E', video: '#9B6BFF', upload: '#F59E0B', audio: '#EC4899', script: '#F97316', director: '#14B8A6' };
    nodes.forEach(function (n) {
      ctx.fillStyle = colors[n.type] || '#999';
      ctx.globalAlpha = n.id === selectedNodeId ? 1 : 0.65;
      ctx.fillRect(ox + (n.x - minX) * s, oy + (n.y - minY) * s, Math.max(3, n.w * s), Math.max(3, n.h * s));
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark ? '#EFEAE3' : '#3B3833';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(ox + (viewWorld.x - minX) * s, oy + (viewWorld.y - minY) * s, viewWorld.w * s, viewWorld.h * s);
  }

  /* ================= 节点 / 连线渲染 ================= */
  function portPos(node, port) {
    if (port === 'in') return { x: node.x, y: node.y + node.h / 2 };
    if (port === 'out-image') return { x: node.x + node.w, y: node.y + node.h * 0.38 };
    if (port === 'out-video') return { x: node.x + node.w, y: node.y + node.h * 0.62 };
    return { x: node.x + node.w, y: node.y + node.h / 2 };
  }
  function edgePathD(x1, y1, x2, y2) {
    var dx = Math.max(50, Math.abs(x2 - x1) * 0.45);
    return 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + dx) + ' ' + y1 + ', ' + (x2 - dx) + ' ' + y2 + ', ' + x2 + ' ' + y2;
  }

  function nodeStatusBadge(node) {
    if (runningNodes[node.id]) return '<span class="status-badge st-running"><span class="dot"></span>运行中</span>';
    var latest = null;
    for (var i = state.tasks.length - 1; i >= 0; i--) {
      if (state.tasks[i].nodeId === node.id) { latest = state.tasks[i]; break; }
    }
    if (latest && latest.status === 'queued') return '<span class="status-badge st-queued"><span class="dot"></span>排队中</span>';
    if (latest && latest.status === 'failed') return '<span class="status-badge st-failed"><span class="dot"></span>失败</span>';
    return '<span class="status-badge st-' + node.evalStatus + '"><span class="dot"></span>' + EVAL_LABELS[node.evalStatus] + '</span>';
  }

  function outputHTML(node) {
    var out = node.output || {};
    if (node.type === 'director') {
      var d = (node.config && node.config.director) || {};
      var sceneNames = { indoor: '室内', street: '街道', wild: '荒原' };
      var scene = typeof d.scene === 'string' ? d.scene
        : (d.sceneName || (d.scene && d.scene.name) || sceneNames[d.type] || '未设置场景');
      var camera = d.camera || {};
      var shot = d.shot || d.shotSize || camera.shot || '未选景别';
      var focalRaw = d.focal || d.focalLength || camera.focal;
      var focal = focalRaw ? (String(focalRaw).indexOf('mm') >= 0 ? focalRaw : focalRaw + 'mm') : '未选焦段';
      var preview = node.outputImage
        ? '<img src="' + esc(node.outputImage) + '" alt="构图预览">'
        : '<div class="director-preview-empty">' + icon('director') + '<span>暂无构图预览</span></div>';
      return '<div class="director-preview">' + preview + '</div>' +
        '<div class="director-meta">' + esc(scene) + ' · ' + esc(shot) + ' · ' + esc(focal) + '</div>' +
        '<button class="director-open-btn" data-action="open-director">' + icon('director') + '<span>打开导演台</span></button>';
    }
    if (out.kind === 'image' && out.value) {
      return '<div class="node-output"><img src="' + esc(out.value) + '" alt="节点产物"></div>';
    }
    if (out.kind === 'video' && out.value) {
      return '<div class="node-output"><video src="' + esc(out.value) + '" controls playsinline preload="metadata"></video></div>';
    }
    if (out.kind === 'audio' && out.value) {
      return '<div class="node-output node-output-audio"><audio src="' + esc(out.value) + '" controls preload="metadata"></audio></div>';
    }
    if (out.kind === 'text' && out.value) {
      return '<div class="node-output"><div class="node-output-text">' + esc(out.value) + '</div></div>';
    }
    if (node.type === 'upload') {
      return '<button class="node-placeholder" data-action="pick-file">' + icon('upload') +
        '<span>点击选择文件<br>图片 / 视频 / 音频</span></button>';
    }
    var hint = { text: '运行后生成文案', image: '运行后生成图片', video: '运行后生成视频', audio: '运行后生成音频', script: '运行后生成脚本' }[node.type] || '暂无产物';
    return '<div class="node-placeholder">' + icon(NODE_TYPES[node.type].icon) + '<span>' + hint + '</span></div>';
  }

  function nodeHTML(node) {
    var spec = NODE_TYPES[node.type];
    var isRunning = !!runningNodes[node.id];
    var ports = '<div class="port port-in" data-port="in" data-node-id="' + node.id + '" title="输入端口"></div>';
    if (node.type === 'director') {
      ports += '<div class="port port-out-image" data-port="out-image" data-node-id="' + node.id + '" title="构图输出"></div>' +
        '<span class="port-label port-label-image">构图</span>' +
        '<div class="port port-out-video" data-port="out-video" data-node-id="' + node.id + '" title="视频输出"></div>' +
        '<span class="port-label port-label-video">视频</span>';
    } else {
      ports += '<div class="port port-out" data-port="out" data-node-id="' + node.id + '" title="输出端口：拖到目标节点，或点选后再点目标"></div>';
    }
    var promptHTML = node.prompt
      ? '<div class="node-prompt">' + esc(node.prompt) + '</div>'
      : '<div class="node-prompt" style="opacity:.6">（未填写提示词，双击编辑）</div>';
    if (node.type === 'audio' || node.type === 'director') promptHTML = node.prompt ? promptHTML : '';
    return '<div class="node type-' + node.type + (node.id === selectedNodeId ? ' selected' : '') + '" data-node-id="' + node.id + '"' +
      ' style="left:' + node.x + 'px;top:' + node.y + 'px;width:' + node.w + 'px;height:' + node.h + 'px">' +
      '<div class="node-title-out"><span class="node-title-dot"></span><span class="node-title-text">' + esc(node.title) + '</span></div>' +
      '<div class="node-card">' +
        '<div class="node-head"><span class="node-type-tag">' + icon(spec.icon) + '<span>' + spec.name + '</span></span>' + nodeStatusBadge(node) + '</div>' +
        '<div class="node-body">' + promptHTML + outputHTML(node) + '</div>' +
        '<div class="node-foot">' +
          '<span class="executor-pill"><span class="dot"></span>' + esc(executorName(node.executor)) + '</span>' +
          (node.evalNote ? '<span class="eval-note">' + esc(node.evalNote) + '</span>' : '') +
          '<button class="run-btn' + (isRunning ? ' running' : '') + '" data-action="run" title="运行节点" aria-label="运行节点">' +
            (isRunning ? '<span data-icon="loader" class="spin">' + ICONS.loader + '</span>' : icon('play')) +
          '</button>' +
        '</div>' +
      '</div>' + ports + '</div>';
  }

  function renderNodes() {
    nodesLayer.innerHTML = board().nodes.map(nodeHTML).join('');
    $('emptyHint').hidden = board().nodes.length > 0;
    markPendingPort();
  }
  function renderEdges(temp) {
    var b = board();
    var html = '';
    b.edges.forEach(function (edge) {
      var from = nodeById(edge.from), to = nodeById(edge.to);
      if (!from || !to) return;
      var p1 = portPos(from, edge.fromPort), p2 = portPos(to, edge.toPort);
      var d = edgePathD(p1.x, p1.y, p2.x, p2.y);
      html += '<path class="edge-hit" data-edge-id="' + edge.id + '" d="' + d + '"></path>' +
        '<path class="edge-path' + (edge.id === selectedEdgeId ? ' selected' : '') + '" data-edge-id="' + edge.id + '" d="' + d + '"></path>';
      if (edge.role) {
        html += '<text class="edge-role-label" x="' + ((p1.x + p2.x) / 2) + '" y="' + ((p1.y + p2.y) / 2 - 7) + '">' + esc(edge.role) + '</text>';
      }
    });
    if (temp) html += '<path class="edge-temp" d="' + edgePathD(temp.x1, temp.y1, temp.x2, temp.y2) + '"></path>';
    edgesSvg.innerHTML = html;
  }
  function renderBoardSelect() {
    boardSelect.innerHTML = state.boards.map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === state.activeBoardId ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }).join('');
  }
  function renderAll() {
    renderBoardSelect();
    renderNodes();
    renderEdges();
    renderSelectionBar();
    renderPanel();
    applyView();
    updateUndoButtons();
  }

  function markPendingPort() {
    nodesLayer.querySelectorAll('.port.pending').forEach(function (el) { el.classList.remove('pending'); });
    if (!pendingPort) return;
    var el = nodesLayer.querySelector('.port[data-node-id="' + pendingPort.nodeId + '"][data-port="' + pendingPort.port + '"]');
    if (el) el.classList.add('pending');
  }

  /* 选中条：单击只选中，出现 编辑/复制/删除/运行 */
  function renderSelectionBar() {
    if (editingNodeId) { selectionBar.hidden = true; return; }
    if (selectedEdgeId) {
      var edge = board().edges.filter(function (e) { return e.id === selectedEdgeId; })[0];
      if (!edge) { selectionBar.hidden = true; return; }
      var from = nodeById(edge.from), to = nodeById(edge.to);
      selectionBar.innerHTML =
        '<span class="selection-name">连线' + (edge.role ? ' · ' + esc(edge.role) : '') + '</span>' +
        '<span style="color:var(--muted);font-size:12px;padding:0 4px">' + esc(from ? from.title : '') + ' → ' + esc(to ? to.title : '') + '</span>' +
        '<button class="danger" data-sel="delete-edge">' + icon('trash') + '<span>删除连线</span></button>';
      selectionBar.hidden = false;
      return;
    }
    var node = selectedNodeId ? nodeById(selectedNodeId) : null;
    if (!node) { selectionBar.hidden = true; selectionBar.innerHTML = ''; return; }
    selectionBar.innerHTML =
      '<span class="selection-name">' + esc(node.title) + '</span>' +
      '<button data-sel="edit">' + icon('edit') + '<span>编辑</span></button>' +
      '<button data-sel="copy">' + icon('copy') + '<span>复制</span></button>' +
      '<button class="danger" data-sel="delete">' + icon('trash') + '<span>删除</span></button>' +
      '<button class="primary" data-sel="run">' + icon('play') + '<span>运行</span></button>';
    selectionBar.hidden = false;
  }
  selectionBar.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-sel]');
    if (!btn) return;
    var action = btn.getAttribute('data-sel');
    if (action === 'delete-edge' && selectedEdgeId) { deleteEdge(selectedEdgeId); return; }
    var node = selectedNodeId ? nodeById(selectedNodeId) : null;
    if (!node) return;
    if (action === 'edit') openEditPanel(node.id);
    else if (action === 'copy') duplicateNode(node.id);
    else if (action === 'delete') deleteNode(node.id);
    else if (action === 'run') runNode(node.id);
  });

  function selectNode(id) {
    selectedNodeId = id;
    selectedEdgeId = null;
    nodesLayer.querySelectorAll('.node').forEach(function (el) {
      el.classList.toggle('selected', el.getAttribute('data-node-id') === id);
    });
    renderEdges();
    renderSelectionBar();
    drawMinimap();
  }
  function selectEdge(id) {
    selectedEdgeId = id;
    selectedNodeId = null;
    nodesLayer.querySelectorAll('.node.selected').forEach(function (el) { el.classList.remove('selected'); });
    renderEdges();
    renderSelectionBar();
  }

  /* ================= 节点增删改 ================= */
  function overlaps(x, y, w, h, ignoreId) {
    return board().nodes.some(function (n) {
      if (n.id === ignoreId) return false;
      return x < n.x + n.w + 28 && x + w + 28 > n.x && y < n.y + n.h + 44 && y + h + 28 > n.y;
    });
  }
  /* 新节点自动找空位：以视口中心为起点螺旋搜索，不与已有节点重叠 */
  function findEmptySpot(w, h, preferX, preferY) {
    var rect = viewport.getBoundingClientRect();
    var cx = preferX != null ? preferX : (-view.x + rect.width / 2) / view.scale - w / 2;
    var cy = preferY != null ? preferY : (-view.y + rect.height / 2) / view.scale - h / 2;
    if (!overlaps(cx, cy, w, h)) return { x: cx, y: cy };
    var stepX = w + 70, stepY = h + 80;
    for (var ring = 1; ring <= 8; ring++) {
      for (var dx = -ring; dx <= ring; dx++) {
        for (var dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          var x = cx + dx * stepX, y = cy + dy * stepY;
          if (!overlaps(x, y, w, h)) return { x: x, y: y };
        }
      }
    }
    return { x: cx + board().nodes.length * 36, y: cy + board().nodes.length * 36 };
  }

  function addNode(type, opts) {
    opts = opts || {};
    if (!opts.skipHistory) pushHistory();
    var spec = NODE_TYPES[type];
    var spot = (opts.x != null && opts.y != null && !overlaps(opts.x, opts.y, spec.w, spec.h))
      ? { x: opts.x, y: opts.y }
      : findEmptySpot(spec.w, spec.h, opts.x, opts.y);
    var node = makeNode(type, spot.x, spot.y, opts.title, opts.prompt);
    if (opts.executor) node.executor = opts.executor;
    if (opts.output) node.output = opts.output;
    if (opts.config) node.config = opts.config;
    board().nodes.push(node);
    renderNodes(); renderEdges(); drawMinimap(); save();
    selectNode(node.id);
    return node;
  }

  function duplicateNode(id) {
    var src = nodeById(id);
    if (!src) return;
    pushHistory();
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = uid('node');
    copy.title = src.title + ' 副本';
    copy.takes = copy.takes.map(function (t) { t.id = uid('take'); return t; });
    var spot = findEmptySpot(copy.w, copy.h, src.x + 44, src.y + 44);
    copy.x = Math.round(spot.x); copy.y = Math.round(spot.y);
    board().nodes.push(copy);
    renderNodes(); renderEdges(); drawMinimap(); save();
    selectNode(copy.id);
    toast('已复制节点');
  }

  function deleteNode(id) {
    var node = nodeById(id);
    if (!node) return;
    pushHistory();
    var b = board();
    b.nodes = b.nodes.filter(function (n) { return n.id !== id; });
    b.edges = b.edges.filter(function (e) { return e.from !== id && e.to !== id; });
    if (selectedNodeId === id) selectedNodeId = null;
    if (editingNodeId === id) closeEditPanel();
    renderNodes(); renderEdges(); renderSelectionBar(); drawMinimap(); save();
    toast('已删除「' + node.title + '」（Ctrl+Z 可撤销）');
  }

  function deleteEdge(id) {
    pushHistory();
    board().edges = board().edges.filter(function (e) { return e.id !== id; });
    if (selectedEdgeId === id) selectedEdgeId = null;
    renderEdges(); renderSelectionBar(); save();
    toast('已删除连线（Ctrl+Z 可撤销）');
  }

  function defaultRole(fromNode, fromPort, toNode) {
    if (toNode.type === 'video') {
      if (fromPort === 'out-video' || fromNode.type === 'video' || fromNode.output.kind === 'video') return '参考视频';
      if (fromNode.type === 'image' || fromNode.type === 'director' || fromNode.output.kind === 'image') return '首帧';
      return '参考图';
    }
    if (fromPort === 'out-image') return '构图';
    if (fromPort === 'out-video') return '视频';
    return '参考';
  }

  /* 连线：防自连、防重复 */
  function connect(fromId, fromPort, toId, toPort) {
    if (fromId === toId) { toast('不能把节点连到自己'); return false; }
    var from = nodeById(fromId), to = nodeById(toId);
    if (!from || !to) return false;
    var dup = board().edges.some(function (e) {
      return e.from === fromId && e.fromPort === fromPort && e.to === toId && e.toPort === toPort;
    });
    if (dup) { toast('这条连线已经存在'); return false; }
    pushHistory();
    var edge = makeEdge(fromId, fromPort, toId, toPort, defaultRole(from, fromPort, to));
    board().edges.push(edge);
    pendingPort = null;
    renderEdges(); markPendingPort(); save();
    toast('已连线：' + from.title + ' → ' + to.title + (edge.role ? '（' + edge.role + '）' : ''));
    if (editingNodeId === toId) openEditPanel(toId, true);
    return true;
  }

  /* 整理布局：按连线拓扑分列排齐，可撤销 */
  function arrangeLayout() {
    var b = board();
    if (!b.nodes.length) { toast('画板是空的'); return; }
    pushHistory();
    var depth = {};
    b.nodes.forEach(function (n) { depth[n.id] = 0; });
    for (var iter = 0; iter < b.nodes.length; iter++) {
      var changed = false;
      b.edges.forEach(function (e) {
        if (depth[e.to] < depth[e.from] + 1) { depth[e.to] = depth[e.from] + 1; changed = true; }
      });
      if (!changed) break;
    }
    var columns = {};
    b.nodes.slice().sort(function (a, c) { return a.y - c.y; }).forEach(function (n) {
      var d = depth[n.id];
      (columns[d] = columns[d] || []).push(n);
    });
    var startX = 60, gapX = 130, gapY = 70;
    Object.keys(columns).sort(function (a, c) { return a - c; }).forEach(function (d) {
      var col = columns[d];
      var colW = Math.max.apply(null, col.map(function (n) { return n.w; }));
      var y = 80;
      col.forEach(function (n) {
        n.x = startX; n.y = y;
        y += n.h + gapY;
      });
      startX += colW + gapX;
    });
    renderNodes(); renderEdges(); save();
    fitAll();
    toast('已整理布局（Ctrl+Z 可撤销）');
  }

  /* ================= 多画板 ================= */
  function newBoard() {
    pushHistory();
    var b = { id: uid('board'), name: '画板 ' + (state.boards.length + 1), nodes: [], edges: [] };
    state.boards.push(b);
    state.activeBoardId = b.id;
    selectedNodeId = null; selectedEdgeId = null; closeEditPanel();
    renderAll(); save();
    toast('已新建「' + b.name + '」');
  }
  function renameBoard() {
    var b = board();
    var name = window.prompt('画板名称', b.name);
    if (name == null) return;
    name = name.trim();
    if (!name) { toast('名称不能为空'); return; }
    pushHistory();
    b.name = name;
    renderBoardSelect(); save();
    toast('已改名为「' + name + '」');
  }
  function deleteBoard() {
    if (state.boards.length <= 1) { toast('至少保留一个画板'); return; }
    var b = board();
    if (!window.confirm('删除画板「' + b.name + '」？其中 ' + b.nodes.length + ' 个节点会一起删除（可 Ctrl+Z 撤销）。')) return;
    pushHistory();
    state.boards = state.boards.filter(function (x) { return x.id !== b.id; });
    state.activeBoardId = state.boards[0].id;
    selectedNodeId = null; selectedEdgeId = null; closeEditPanel();
    renderAll(); fitAll(); save();
    toast('已删除画板「' + b.name + '」');
  }
  function switchBoard(id) {
    if (!state.boards.some(function (b) { return b.id === id; })) return;
    state.activeBoardId = id;
    selectedNodeId = null; selectedEdgeId = null; pendingPort = null; closeEditPanel();
    renderAll(); fitAll(); save();
  }

/* ================= 素材沉淀 ================= */
function sedimentAsset(node, kind, value, sourceLabel) {
if (!kind ||!value) return;
var exists = state.assets.some(function (a) { return a.value === value && a.nodeId === node.id;});
if (exists) return;
state.assets.unshift({
id: uid('asset'), kind: kind, value: value,
name: node.title + ' · ' + (KIND_LABELS[kind] || kind),
nodeId: node.id, boardId: board().id,
source: sourceLabel || NODE_TYPES[node.type].name + '节点产物',
createdAt: Date.now()
});
if (state.assets.length > 120) state.assets = state.assets.slice(0, 120);
}

/* ================= 运行 / 执行器 ================= */
function nodeOutputForInput(node) {
if (node.output && node.output.value) return { kind: node.output.kind, value: node.output.value};
if (node.type === 'director' && node.outputImage) return { kind: 'image', value: node.outputImage};
if (node.type === 'director' && node.outputVideo) return { kind: 'video', value: node.outputVideo};
if (node.prompt) return { kind: 'text', value: node.prompt};
return { kind: 'text', value: ''};
}
function collectInputs(node) {
return board().edges
.filter(function (e) { return e.to === node.id;})
.map(function (e) {
var from = nodeById(e.from);
if (!from) return null;
var out = nodeOutputForInput(from);
return { fromTitle: from.title, role: e.role || '参考', kind: out.kind, value: out.value};
})
.filter(Boolean);
}

/* 执行器文件未加载时的本地演示兜底（正式接口仍是 window.Executors.run） */
function localDemoRun(task) {
return new Promise(function (resolve) {
setTimeout(function () {
var prompt = task.prompt || task.title;
if (task.nodeType === 'image' || task.nodeType === 'director') {
var c = document.createElement('canvas');
c.width = 960; c.height = 540;
var ctx = c.getContext('2d');
var grad = ctx.createLinearGradient(0, 0, 960, 540);
grad.addColorStop(0, '#F6F2EA'); grad.addColorStop(1, '#E85D2A');
ctx.fillStyle = grad; ctx.fillRect(0, 0, 960, 540);
ctx.fillStyle = 'rgba(255,255,255,.92)';
ctx.font = '700 34px sans-serif';
ctx.fillText('本地演示图', 48, 90);
ctx.font = '24px sans-serif';
wrapText(ctx, prompt, 48, 150, 860, 36, 6);
resolve({ status: 'done', note: '本地演示生成（执行器文件未加载）', outputs: { imageDataUrl: c.toDataURL('image/png')}});
} else if (task.nodeType === 'video') {
resolve({ status: 'done', note: '本地演示：视频需接入执行器生成，此为占位说明', outputs: { text: '视频提示词已组装：\n' + prompt + '\n输入：' + task.inputs.map(function (i) { return i.role + '←' + i.fromTitle;}).join('、')}});
} else if (task.nodeType === 'audio') {
resolve({ status: 'done', note: '本地演示：音频需接入执行器生成', outputs: { text: '配音文案：\n' + prompt}});
} else {
resolve({ status: 'done', note: '本地演示生成（执行器文件未加载）', outputs: { text: '' + task.title + '\n\n' + prompt + (task.inputs.length? '\n\n参考输入：' + task.inputs.map(function (i) { return i.role + '←' + i.fromTitle;}).join('、'): '')}});
}
}, 900);
});
}
function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
var chars = String(text).split(''), line = '', lines = 0;
for (var i = 0; i < chars.length && lines < maxLines; i++) {
if (ctx.measureText(line + chars[i]).width > maxWidth) {
ctx.fillText(line, x, y); y += lineHeight; line = chars[i]; lines++;
} else line += chars[i];
}
if (line && lines < maxLines) ctx.fillText(line, x, y);
}

function pickOutput(node, outputs) {
outputs = outputs || {};
if (node.type === 'video' && outputs.videoUrl) return { kind: 'video', value: outputs.videoUrl};
if (node.type === 'audio' && outputs.audioUrl) return { kind: 'audio', value: outputs.audioUrl};
if (node.type === 'image' && outputs.imageDataUrl) return { kind: 'image', value: outputs.imageDataUrl};
if (outputs.imageDataUrl) return { kind: 'image', value: outputs.imageDataUrl};
if (outputs.videoUrl) return { kind: 'video', value: outputs.videoUrl};
if (outputs.audioUrl) return { kind: 'audio', value: outputs.audioUrl};
if (outputs.text) return { kind: 'text', value: outputs.text};
return { kind: null, value: null};
}

function runNode(nodeId) {
var found = findNodeAnyBoard(nodeId);
if (!found) return;
var node = found.node;
if (runningNodes[nodeId]) { toast('该节点正在运行'); return;}
if (node.type === 'upload' &&!node.output.value) {
toast('上传节点请先选择文件');
selectNode(nodeId); openEditPanel(nodeId);
return;
}
if (node.type === 'director') { openDirector(node); return;}

var task = {
id: uid('task'), boardId: found.board.id, nodeId: node.id,
nodeType: node.type, title: node.title, prompt: node.prompt,
executor: node.executor, inputs: collectInputs(node)
};
var taskRecord = {
id: task.id, boardId: task.boardId, nodeId: node.id, nodeType: node.type,
title: node.title, executor: node.executor,
status: 'running', note: '已提交给' + executorName(node.executor),
createdAt: Date.now(), finishedAt: null
};
state.tasks.unshift(taskRecord);
if (state.tasks.length > 80) state.tasks = state.tasks.slice(0, 80);
runningNodes[nodeId] = true;
renderNodes(); renderPanel(); save();
toast('已提交运行：' + node.title + '（' + executorName(node.executor) + '）');

var runPromise;
try {
if (window.Executors && typeof window.Executors.run === 'function') {
runPromise = window.Executors.run(task);
} else {
runPromise = localDemoRun(task);
}
} catch (err) {
runPromise = Promise.resolve({ status: 'failed', note: '执行器异常：' + (err && err.message? err.message: err), outputs: {}});
}

Promise.resolve(runPromise).then(function (result) {
result = result || { status: 'failed', note: '执行器无返回', outputs: {}};
delete runningNodes[nodeId];
taskRecord.finishedAt = Date.now();
taskRecord.note = result.note || '';

var output = pickOutput(node, result.outputs);
var take = {
id: uid('take'), createdAt: Date.now(), executor: node.executor,
status: result.status, note: result.note || '',
output: output
};
node.takes.unshift(take);

if (result.status === 'done') {
taskRecord.status = 'done';
if (output.value) {
node.output = output;
node.currentTakeId = take.id;
node.evalStatus = 'pending';
node.evalNote = '';
sedimentAsset(node, output.kind, output.value);
}
toast('运行完成：' + node.title + '，产物已回填，待评估');
} else if (result.status === 'queued') {
taskRecord.status = 'queued';
toast('已排队：' + node.title + (result.note? '（' + result.note + '）': ''));
} else {
taskRecord.status = 'failed';
toast('运行失败：' + node.title + (result.note? '（' + result.note + '）': ''));
}
renderNodes(); renderPanel(); save();
if (editingNodeId === nodeId) openEditPanel(nodeId, true);
}).catch(function (err) {
delete runningNodes[nodeId];
taskRecord.status = 'failed';
taskRecord.finishedAt = Date.now();
taskRecord.note = '执行失败：' + (err && err.message? err.message: err);
node.takes.unshift({
id: uid('take'), createdAt: Date.now(), executor: node.executor,
status: 'failed', note: taskRecord.note, output: { kind: null, value: null}
});
renderNodes(); renderPanel(); save();
toast('运行失败：' + node.title);
});
}

/* ================= 上传文件 ================= */
function pickFileForNode(nodeId) {
uploadTargetNodeId = nodeId;
var input = $('globalFileInput');
input.value = '';
input.click();
}
$('globalFileInput').addEventListener('change', function (e) {
var file = e.target.files && e.target.files[0];
var node = uploadTargetNodeId? nodeById(uploadTargetNodeId): null;
if (!file ||!node) return;
var kind = file.type.indexOf('image/') === 0? 'image'
: file.type.indexOf('video/') === 0? 'video'
: file.type.indexOf('audio/') === 0? 'audio': null;
if (!kind) { toast('只支持图片 / 视频 / 音频文件'); return;}
var sizeMB = file.size / 1024 / 1024;
if (sizeMB > 3) {
toast('文件 ' + sizeMB.toFixed(1) + 'MB 较大，将存为 dataURL，可能超过浏览器本地存储上限');
}
var reader = new FileReader();
reader.onload = function () {
pushHistory();
node.output = { kind: kind, value: reader.result};
node.title = file.name.replace(/\.[^.]+$/, '') || node.title;
var take = {
id: uid('take'), createdAt: Date.now(), executor: node.executor,
status: 'done', note: '本地上传 ' + file.name + '（' + sizeMB.toFixed(2) + 'MB）',
output: node.output
};
node.takes.unshift(take);
node.currentTakeId = take.id;
sedimentAsset(node, kind, reader.result, '上传文件');
renderNodes(); renderPanel(); save();
if (editingNodeId === node.id) openEditPanel(node.id, true);
toast('已上传：' + file.name);
};
reader.onerror = function () { toast('文件读取失败');};
reader.readAsDataURL(file);
});

/* ================= 导演台 ================= */
function openDirector(node) {
if (!window.DirectorStage || typeof window.DirectorStage.open!== 'function') {
toast('导演台未加载（src/director.js），暂时打不开');
return;
}
window.DirectorStage.open(node, {
onExport: function (result) {
result = result || {};
pushHistory();
if (result.scene!= null) {
node.config = node.config || {};
node.config.director = (typeof result.scene === 'object')
? Object.assign({}, node.config.director || {}, result.scene)
: Object.assign({}, node.config.director || {}, { scene: result.scene});
}
if (result.videoFormat) {
node.config = node.config || {};
node.config.director = node.config.director || {};
node.config.director.videoFormat = result.videoFormat;
}
if (result.cameraPrompt) node.prompt = result.cameraPrompt;
if (result.imageDataUrl) {
node.outputImage = result.imageDataUrl;
node.output = { kind: 'image', value: result.imageDataUrl};
sedimentAsset(node, 'image', result.imageDataUrl, '导演台构图导出');
}
if (result.videoUrl) {
node.outputVideo = result.videoUrl;
if (!result.imageDataUrl) node.output = { kind: 'video', value: result.videoUrl};
sedimentAsset(node, 'video', result.videoUrl, '导演台视频导出');
}
var take = {
id: uid('take'), createdAt: Date.now(), executor: node.executor,
status: 'done', note: '导演台导出' + (result.cameraPrompt? '：' + result.cameraPrompt: ''),
output: node.output
};
node.takes.unshift(take);
node.currentTakeId = take.id;
node.evalStatus = 'pending';
renderNodes(); renderPanel(); save();
if (editingNodeId === node.id) openEditPanel(node.id, true);
toast('导演台已导出，构图 / 视频已回填并沉淀到素材');
},
onSave: function (scene) {
node.config = node.config || {};
node.config.director = Object.assign({}, node.config.director || {}, scene || {});
renderNodes(); save();
}
});
}

  /* ================= 编辑面板（底部居中 560px） ================= */
  function takeThumbHTML(take) {
    var out = take.output || {};
    if (out.kind === 'image' && out.value) return '<img src="' + esc(out.value) + '" alt="">';
    if (out.kind === 'video' && out.value) return '<video src="' + esc(out.value) + '" muted preload="metadata"></video>';
    var iconName = out.kind === 'audio' ? 'audio' : 'text';
    return icon(iconName);
  }

  function openEditPanel(nodeId, keepHistory) {
    var node = nodeById(nodeId);
    if (!node) return;
    if (!keepHistory && editingNodeId !== nodeId) pushHistory(); /* 本次编辑整体可撤销 */
    editingNodeId = nodeId;
    selectNode(nodeId);
    var spec = NODE_TYPES[node.type];

    var executorOptions = executorList().map(function (ex) {
      return '<option value="' + esc(ex.id) + '"' + (ex.id === node.executor ? ' selected' : '') + '>' + esc(ex.name) + '</option>';
    }).join('');
    var evalOptions = Object.keys(EVAL_LABELS).map(function (k) {
      return '<option value="' + k + '"' + (k === node.evalStatus ? ' selected' : '') + '>' + EVAL_LABELS[k] + '</option>';
    }).join('');

    /* 视频节点：连入来源角色（首帧/尾帧/参考图/参考视频）可切换 */
    var inputsHTML = '';
    var incoming = board().edges.filter(function (e) { return e.to === node.id; });
    if (node.type === 'video') {
      inputsHTML = '<label class="field-label">连入来源与角色</label>' + (incoming.length
        ? incoming.map(function (e) {
            var from = nodeById(e.from);
            var opts = VIDEO_ROLES.map(function (r) {
              return '<option value="' + r + '"' + (r === e.role ? ' selected' : '') + '>' + r + '</option>';
            }).join('');
            return '<div class="input-role-row"><span class="from-title">' + esc(from ? from.title : '（已删除）') + '</span>' +
              '<select data-role-edge="' + e.id + '" aria-label="输入角色">' + opts + '</select></div>';
          }).join('')
        : '<p class="panel-tip">暂无连入。把图片 / 导演台的输出端口拖到本节点左侧端口，即可指定首帧、尾帧、参考图或参考视频。</p>');
    } else if (incoming.length) {
      inputsHTML = '<label class="field-label">连入来源</label><p class="panel-tip">' +
        incoming.map(function (e) {
          var from = nodeById(e.from);
          return esc(from ? from.title : '') + (e.role ? '（' + esc(e.role) + '）' : '');
        }).join('、') + '</p>';
    }

    var uploadHTML = '';
    if (node.type === 'upload') {
      uploadHTML = '<label class="field-label">上传文件</label>' +
        '<button class="upload-drop type-upload" id="editPickFile">' + icon('upload') +
        '<span>' + (node.output.value ? '重新选择文件' : '点击选择图片 / 视频 / 音频') + '</span></button>' +
        '<p class="upload-size-tip">文件以 dataURL 存在浏览器本地（localStorage）。建议单个文件小于 3MB，过大可能存不下；大视频请改用链接型执行器产物。</p>';
    }
    var directorHTML = '';
    if (node.type === 'director') {
      directorHTML = '<label class="field-label">导演台</label>' +
        '<button class="btn btn-ghost btn-block" id="editOpenDirector">' + icon('director') + '<span>打开导演台</span></button>' +
        '<p class="upload-size-tip">在导演台里摆场景与机位，导出后构图 / 视频自动回填本节点并沉淀到素材。右侧双端口：上「构图」、下「视频」。</p>';
    }

    var takesHTML = '<label class="field-label">多 Take（每次运行追加，可选为当前产物）</label>' + (node.takes.length
      ? '<div class="take-list">' + node.takes.map(function (take, idx) {
          var isCurrent = take.id === node.currentTakeId;
          return '<div class="take-item' + (isCurrent ? ' current' : '') + '">' +
            '<span class="take-thumb">' + takeThumbHTML(take) + '</span>' +
            '<span class="take-main"><strong>Take ' + (node.takes.length - idx) + '</strong> · ' +
              esc(TASK_LABELS[take.status] || take.status) + ' · ' + esc(executorName(take.executor)) + ' · ' + fmtTime(take.createdAt) +
              '<div class="take-note">' + esc(take.note || (take.output && take.output.kind ? KIND_LABELS[take.output.kind] + '产物' : '无产物')) + '</div></span>' +
            (take.output && take.output.value
              ? '<button class="mini-btn' + (isCurrent ? ' primary' : '') + '" data-take="' + take.id + '">' + (isCurrent ? '当前产物' : '设为当前') + '</button>'
              : '') +
          '</div>';
        }).join('') + '</div>'
      : '<p class="panel-tip">还没有 Take。点「运行」后，每次产物都会追加到这里。</p>');

    editPanel.className = 'edit-panel type-' + node.type;
    editPanel.innerHTML =
      '<div class="edit-head"><span class="node-type-tag">' + icon(spec.icon) + '<span>' + spec.name + '节点</span></span>' +
      '<h3>' + esc(node.title) + '</h3>' +
      '<button class="icon-btn" id="editCloseBtn" aria-label="关闭编辑">' + icon('x') + '</button></div>' +
      '<label class="field-label" for="editTitle">标题</label>' +
      '<input id="editTitle" class="text-input" type="text" value="' + esc(node.title) + '">' +
      '<label class="field-label" for="editPrompt">提示词</label>' +
      '<textarea id="editPrompt" class="text-input" rows="4" placeholder="写清想要什么：主体、场景、动作、光线、时长、比例…">' + esc(node.prompt) + '</textarea>' +
      '<div class="edit-grid"><div>' +
        '<label class="field-label" for="editExecutor">执行器</label>' +
        '<select id="editExecutor" class="select-input">' + executorOptions + '</select>' +
      '</div><div>' +
        '<label class="field-label" for="editEval">自评估状态</label>' +
        '<select id="editEval" class="select-input">' + evalOptions + '</select>' +
      '</div></div>' +
      '<label class="field-label" for="editEvalNote">评估一句话</label>' +
      '<input id="editEvalNote" class="text-input" type="text" placeholder="例如：构图对了，猫的脸有点糊" value="' + esc(node.evalNote) + '">' +
      inputsHTML + uploadHTML + directorHTML + takesHTML +
      '<div class="edit-actions">' +
        '<button class="btn btn-ghost" id="editCopyBtn">' + icon('copy') + '<span>复制</span></button>' +
        '<button class="btn btn-ghost" id="editDeleteBtn" style="color:var(--reject)">' + icon('trash') + '<span>删除</span></button>' +
        '<button class="btn btn-primary" id="editRunBtn">' + icon('play') + '<span>' + (node.type === 'director' ? '打开导演台' : '运行') + '</span></button>' +
      '</div>';
    editPanel.hidden = false;
    renderSelectionBar();

    /* 字段即改即存；只更新对应卡片文字，不整页重渲染（避免丢焦点 / 视频重置） */
    function refreshCardText() {
      var el = nodesLayer.querySelector('.node[data-node-id="' + node.id + '"]');
      if (!el) return;
      var titleEl = el.querySelector('.node-title-text');
      if (titleEl) titleEl.textContent = node.title;
      var promptEl = el.querySelector('.node-prompt');
      if (promptEl) promptEl.textContent = node.prompt || '（未填写提示词，双击编辑）';
      var head = editPanel.querySelector('.edit-head h3');
      if (head) head.textContent = node.title;
    }
    $('editTitle').addEventListener('input', function (e) { node.title = e.target.value; refreshCardText(); save(); });
    $('editPrompt').addEventListener('input', function (e) { node.prompt = e.target.value; refreshCardText(); save(); });
    $('editEvalNote').addEventListener('input', function (e) { node.evalNote = e.target.value; save(); });
    $('editExecutor').addEventListener('change', function (e) {
      node.executor = e.target.value;
      renderNodes(); save();
      toast('执行器已切换为「' + executorName(node.executor) + '」');
    });
    $('editEval').addEventListener('change', function (e) {
      node.evalStatus = e.target.value;
      /* 打回同步到任务队列；改回通过 / 待评估则恢复完成 */
      for (var i = 0; i < state.tasks.length; i++) {
        if (state.tasks[i].nodeId === node.id && (state.tasks[i].status === 'done' || state.tasks[i].status === 'rejected')) {
          state.tasks[i].status = node.evalStatus === 'rejected' ? 'rejected' : 'done';
          if (node.evalNote) state.tasks[i].note = node.evalNote;
          break;
        }
      }
      renderNodes(); renderPanel(); save();
      toast('自评估：' + EVAL_LABELS[node.evalStatus]);
    });
    editPanel.querySelectorAll('[data-role-edge]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var edge = board().edges.filter(function (e) { return e.id === sel.getAttribute('data-role-edge'); })[0];
        if (!edge) return;
        edge.role = sel.value;
        renderEdges(); save();
        toast('输入角色已改为「' + sel.value + '」');
      });
    });
    editPanel.querySelectorAll('[data-take]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var take = node.takes.filter(function (t) { return t.id === btn.getAttribute('data-take'); })[0];
        if (!take || !take.output.value) return;
        node.output = take.output;
        node.currentTakeId = take.id;
        if (node.type === 'director') {
          if (take.output.kind === 'image') node.outputImage = take.output.value;
          if (take.output.kind === 'video') node.outputVideo = take.output.value;
        }
        renderNodes(); save();
        openEditPanel(node.id, true);
        toast('已切换当前产物');
      });
    });
    $('editCloseBtn').addEventListener('click', closeEditPanel);
    $('editCopyBtn').addEventListener('click', function () { closeEditPanel(); duplicateNode(node.id); });
    $('editDeleteBtn').addEventListener('click', function () { deleteNode(node.id); });
    $('editRunBtn').addEventListener('click', function () { runNode(node.id); });
    var pickBtn = $('editPickFile');
    if (pickBtn) pickBtn.addEventListener('click', function () { pickFileForNode(node.id); });
    var dirBtn = $('editOpenDirector');
    if (dirBtn) dirBtn.addEventListener('click', function () { openDirector(node); });
  }

  function closeEditPanel() {
    editingNodeId = null;
    editPanel.hidden = true;
    editPanel.innerHTML = '';
    renderSelectionBar();
  }

/* ================= 左侧面板四页签 ================= */
function renderPanel() {
document.querySelectorAll('.panel-tab').forEach(function (tab) {
tab.classList.toggle('active', tab.getAttribute('data-tab') === activeTab);
});
document.querySelectorAll('.dock-btn').forEach(function (btn) {
var d = btn.getAttribute('data-dock');
btn.classList.toggle('active',
(d === activeTab && (window.innerWidth > 760 || leftPanel.classList.contains('open'))) ||
(d === 'assistant' && assistantPanel.classList.contains('open')));
});
if (activeTab === 'nodes') renderNodesTab();
else if (activeTab === 'assets') renderAssetsTab();
else if (activeTab === 'prompts') renderPromptsTab();
else renderTasksTab();
}

function renderNodesTab() {
panelContent.innerHTML =
'<p class="panel-section-title">添加节点</p>' +
'<p class="panel-tip">点击添加，自动找空位不重叠。单击节点只选中，双击打开编辑；拖右侧端口到目标左侧端口连线。</p>' +
'<div class="type-add-list">' + TYPE_ORDER.map(function (type) {
var spec = NODE_TYPES[type];
return '<button class="type-add-btn type-' + type + '" data-add-node="' + type + '">' +
'<span class="type-add-icon">' + icon(spec.icon) + '</span>' +
'<span class="type-add-text"><span class="type-add-name">' + spec.name + '节点</span>' +
'<span class="type-add-desc">' + spec.desc + '</span></span>' +
'<span class="type-add-plus">' + icon('plus') + '</span></button>';
}).join('') + '</div>' +
'<p class="panel-section-title" style="margin-top:20px">快捷操作</p>' +
'<div style="display:flex;flex-direction:column;gap:8px">' +
'<button class="btn btn-ghost btn-block" data-panel-action="arrange">' + icon('arrange') + '<span>整理布局</span></button>' +
'<button class="btn btn-ghost btn-block" data-panel-action="fit">' + icon('fit') + '<span>适应全部节点</span></button>' +
'<button class="btn btn-ghost btn-block" data-panel-action="assistant">' + icon('sparkles') + '<span>画布助手生成流水线</span></button>' +
'</div>';
}

function assetThumbHTML(asset) {
if (asset.kind === 'image') return '<img src="' + esc(asset.value) + '" alt="">';
if (asset.kind === 'video') return '<video src="' + esc(asset.value) + '" muted preload="metadata"></video>';
return icon(asset.kind === 'audio'? 'audio': 'text');
}
function renderAssetsTab() {
if (!state.assets.length) {
panelContent.innerHTML = '<p class="panel-section-title">素材沉淀</p>' +
'<div class="panel-empty">暂无沉淀素材<br>节点运行产出、上传文件、导演台导出<br>都会自动沉淀到这里</div>';
return;
}
panelContent.innerHTML =
'<p class="panel-section-title">素材沉淀（' + state.assets.length + '）</p>' +
'<p class="panel-tip">节点产物自动沉淀。可下载、拖回画布，或点「放回画布」生成上传节点。</p>' +
state.assets.map(function (asset) {
return '<div class="asset-card" draggable="true" data-asset-id="' + asset.id + '" title="拖到画布上放回">' +
'<span class="asset-thumb">' + assetThumbHTML(asset) + '</span>' +
'<span class="asset-main"><span class="asset-name">' + esc(asset.name) + '</span>' +
'<span class="asset-meta">' + (KIND_LABELS[asset.kind] || asset.kind) + ' · ' + esc(asset.source || '') + ' · ' + fmtTime(asset.createdAt) + '</span>' +
'<span class="asset-actions">' +
'<button class="mini-btn" data-asset-action="download" data-asset-id="' + asset.id + '">' + icon('download') + '<span>下载</span></button>' +
'<button class="mini-btn" data-asset-action="to-canvas" data-asset-id="' + asset.id + '">' + icon('plus') + '<span>放回画布</span></button>' +
'<button class="mini-btn danger" data-asset-action="remove" data-asset-id="' + asset.id + '">' + icon('trash') + '<span>移除</span></button>' +
'</span></span></div>';
}).join('');
}

function renderPromptsTab() {
var custom = state.prompts;
function card(p, isCustom) {
return '<div class="prompt-card"><div class="prompt-card-head">' +
'<span class="prompt-cat">' + esc(p.cat || '自存') + '</span>' +
'<span class="prompt-title">' + esc(p.title) + '</span></div>' +
'<p class="prompt-body">' + esc(p.body) + '</p>' +
'<div class="prompt-card-foot">' +
'<button class="mini-btn primary prompt-use-btn" data-prompt-use="' + p.id + '">' + icon('check') + '<span>填入选中节点</span></button>' +
(isCustom? '<button class="mini-btn danger" data-prompt-delete="' + p.id + '">' + icon('trash') + '<span>删除</span></button>': '') +
'</div></div>';
}
panelContent.innerHTML =
'<p class="panel-section-title">提示词库</p>' +
'<p class="panel-tip">点「填入选中节点」把模板写入当前选中节点的提示词（处替换成你的内容）；没选中节点时新建一个文本节点填入。</p>' +
'<div class="prompt-form">' +
'<input id="customPromptTitle" class="text-input" type="text" placeholder="自存模板标题">' +
'<textarea id="customPromptBody" class="text-input" rows="3" placeholder="模板内容，可用"></textarea>' +
'<button class="btn btn-ghost btn-block" id="savePromptBtn">' + icon('plus') + '<span>保存到提示词库</span></button>' +
'<button class="btn btn-ghost btn-block" id="saveSelectedPromptBtn">' + icon('copy') + '<span>把选中节点提示词存为模板</span></button>' +
'</div>' +
(custom.length? '<p class="panel-section-title">我的模板</p>' + custom.map(function (p) { return card(p, true);}).join(''): '') +
'<p class="panel-section-title" style="margin-top:14px">预置模板</p>' +
PRESET_PROMPTS.map(function (p) { return card(p, false);}).join('');

$('savePromptBtn').addEventListener('click', function () {
var title = $('customPromptTitle').value.trim();
var body = $('customPromptBody').value.trim();
if (!title ||!body) { toast('标题和内容都要填'); return;}
pushHistory();
state.prompts.unshift({ id: uid('prompt'), cat: '自存', title: title, body: body});
renderPanel(); save();
toast('已保存模板「' + title + '」');
});
$('saveSelectedPromptBtn').addEventListener('click', function () {
var node = selectedNodeId? nodeById(selectedNodeId): null;
if (!node ||!node.prompt.trim()) { toast('先选中一个写了提示词的节点'); return;}
pushHistory();
state.prompts.unshift({ id: uid('prompt'), cat: '自存', title: node.title, body: node.prompt});
renderPanel(); save();
toast('已把「' + node.title + '」的提示词存为模板');
});
}

function renderTasksTab() {
if (!state.tasks.length) {
panelContent.innerHTML = '<p class="panel-section-title">任务队列</p>' +
'<div class="panel-empty">暂无任务<br>运行任意节点后，任务会出现在这里</div>';
return;
}
panelContent.innerHTML =
'<p class="panel-section-title">任务队列（' + state.tasks.length + '）</p>' +
'<p class="panel-tip">状态：排队 / 执行中 / 完成 / 失败 / 打回。失败可重试；节点自评估打回后，对应任务同步显示打回。</p>' +
state.tasks.map(function (task) {
return '<div class="task-card"><div class="task-head">' +
'<span class="task-title">' + esc(task.title) + '</span>' +
'<span class="status-badge st-' + task.status + '"><span class="dot"></span>' + TASK_LABELS[task.status] + '</span></div>' +
'<div class="task-meta">' + esc(executorName(task.executor)) + ' · ' + fmtTime(task.createdAt) + '</div>' +
(task.note? '<p class="task-note">' + esc(task.note) + '</p>': '') +
'<div class="task-actions">' +
'<button class="mini-btn" data-task-action="locate" data-task-id="' + task.id + '">' + icon('fit') + '<span>定位节点</span></button>' +
(task.status === 'failed' || task.status === 'rejected'
? '<button class="mini-btn primary" data-task-action="retry" data-task-id="' + task.id + '">' + icon('retry') + '<span>重试</span></button>': '') +
'</div></div>';
}).join('') +
'<button class="btn btn-ghost btn-block" id="clearDoneTasksBtn">' + icon('trash') + '<span>清理已完成任务</span></button>';
var clearBtn = $('clearDoneTasksBtn');
if (clearBtn) clearBtn.addEventListener('click', function () {
state.tasks = state.tasks.filter(function (t) { return t.status!== 'done';});
renderPanel(); save();
toast('已清理完成任务');
});
}

function downloadAsset(asset) {
var a = document.createElement('a');
if (asset.kind === 'text') {
var blob = new Blob([asset.value], { type: 'text/plain;charset=utf-8'});
a.href = URL.createObjectURL(blob);
a.download = asset.name + '.txt';
} else {
a.href = asset.value;
var ext = asset.kind === 'image'? 'png': asset.kind === 'video'? 'mp4': 'mp3';
if (/^data:image\/jpeg/.test(asset.value)) ext = 'jpg';
if (/^data:video\/webm/.test(asset.value)) ext = 'webm';
a.download = asset.name + '.' + ext;
}
document.body.appendChild(a);
a.click();
a.remove();
toast('已开始下载：' + asset.name);
}
function assetToCanvas(asset, worldX, worldY) {
var node = addNode('upload', {
x: worldX, y: worldY,
title: asset.name,
output: { kind: asset.kind, value: asset.value}
});
node.takes.unshift({
id: uid('take'), createdAt: Date.now(), executor: node.executor,
status: 'done', note: '从素材沉淀放回', output: node.output
});
node.currentTakeId = node.takes[0].id;
renderNodes(); save();
toast('已放回画布：' + asset.name);
return node;
}

panelContent.addEventListener('click', function (e) {
var addBtn = e.target.closest('[data-add-node]');
if (addBtn) {
var node = addNode(addBtn.getAttribute('data-add-node'));
toast('已添加' + NODE_TYPES[node.type].name + '节点，双击编辑');
if (window.innerWidth <= 760) closeMobilePanel();
return;
}
var actionBtn = e.target.closest('[data-panel-action]');
if (actionBtn) {
var action = actionBtn.getAttribute('data-panel-action');
if (action === 'arrange') arrangeLayout();
else if (action === 'fit') fitAll();
else if (action === 'assistant') openAssistant();
return;
}
var assetBtn = e.target.closest('[data-asset-action]');
if (assetBtn) {
var asset = state.assets.filter(function (a) { return a.id === assetBtn.getAttribute('data-asset-id');})[0];
if (!asset) return;
var act = assetBtn.getAttribute('data-asset-action');
if (act === 'download') downloadAsset(asset);
else if (act === 'to-canvas') { assetToCanvas(asset); if (window.innerWidth <= 760) closeMobilePanel();}
else if (act === 'remove') {
pushHistory();
state.assets = state.assets.filter(function (a) { return a.id!== asset.id;});
renderPanel(); save();
toast('已移除素材（节点产物不受影响）');
}
return;
}
var useBtn = e.target.closest('[data-prompt-use]');
if (useBtn) {
var all = state.prompts.concat(PRESET_PROMPTS);
var tpl = all.filter(function (p) { return p.id === useBtn.getAttribute('data-prompt-use');})[0];
if (!tpl) return;
var target = selectedNodeId? nodeById(selectedNodeId): null;
if (target) {
pushHistory();
target.prompt = tpl.body;
renderNodes(); save();
if (editingNodeId === target.id) openEditPanel(target.id, true);
toast('已填入「' + target.title + '」的提示词');
} else {
var created = addNode('text', { title: tpl.title, prompt: tpl.body});
toast('未选中节点，已新建文本节点「' + created.title + '」填入');
}
if (window.innerWidth <= 760) closeMobilePanel();
return;
}
var delPromptBtn = e.target.closest('[data-prompt-delete]');
if (delPromptBtn) {
pushHistory();
state.prompts = state.prompts.filter(function (p) { return p.id!== delPromptBtn.getAttribute('data-prompt-delete');});
renderPanel(); save();
toast('已删除模板');
return;
}
var taskBtn = e.target.closest('[data-task-action]');
if (taskBtn) {
var task = state.tasks.filter(function (t) { return t.id === taskBtn.getAttribute('data-task-id');})[0];
if (!task) return;
var found = findNodeAnyBoard(task.nodeId);
if (!found) { toast('节点已被删除'); return;}
if (taskBtn.getAttribute('data-task-action') === 'locate') {
if (found.board.id!== state.activeBoardId) switchBoard(found.board.id);
selectNode(found.node.id);
centerOnNode(found.node);
if (window.innerWidth <= 760) closeMobilePanel();
} else if (taskBtn.getAttribute('data-task-action') === 'retry') {
if (found.board.id!== state.activeBoardId) switchBoard(found.board.id);
runNode(found.node.id);
}
}
});

/* 素材拖回画布 */
panelContent.addEventListener('dragstart', function (e) {
var card = e.target.closest('[data-asset-id]');
if (!card ||!e.dataTransfer) return;
e.dataTransfer.setData('text/x-muse-asset', card.getAttribute('data-asset-id'));
e.dataTransfer.effectAllowed = 'copy';
});
viewport.addEventListener('dragover', function (e) { e.preventDefault();});
viewport.addEventListener('drop', function (e) {
e.preventDefault();
var assetId = e.dataTransfer && e.dataTransfer.getData('text/x-muse-asset');
if (!assetId) return;
var asset = state.assets.filter(function (a) { return a.id === assetId;})[0];
if (!asset) return;
var pos = screenToWorld(e.clientX, e.clientY);
assetToCanvas(asset, pos.x - 170, pos.y - 60);
});

  /* ================= 画布助手（本地规则拆分，不调用外部 AI） ================= */
  var SHOT_TEMPLATES = [
    { name: '开场建立', shot: '全景', move: '缓慢推进', desc: '交代环境与氛围，主体入画', seconds: 4 },
    { name: '主体特写', shot: '中近景', move: '固定机位', desc: '看清主体状态与情绪', seconds: 4 },
    { name: '动作推进', shot: '中景', move: '跟拍', desc: '主体开始行动，故事往前走', seconds: 5 },
    { name: '细节转折', shot: '特写', move: '浅景深切换焦点', desc: '关键细节出现，情绪转折', seconds: 4 },
    { name: '高潮', shot: '中景', move: '环绕半圈', desc: '核心画面爆发，视觉记忆点', seconds: 5 },
    { name: '结尾回收', shot: '全景', move: '缓慢拉远', desc: '回收开场，留余味收尾', seconds: 4 }
  ];

  function splitIdeaLocally(idea, countWanted) {
    var clean = idea.trim().replace(/\s+/g, ' ');
    /* 按标点切句，作为分镜素材 */
    var sentences = clean.split(/[。！？!?；;，,、\n]+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 2; });
    var count = countWanted > 0 ? countWanted : clamp(Math.max(3, sentences.length), 3, 6);
    count = clamp(count, 3, 6);
    /* 模板取法：始终包含开场与结尾，中间按序补 */
    var picks;
    if (count === 6) picks = SHOT_TEMPLATES.slice();
    else if (count === 5) picks = [0, 1, 2, 4, 5].map(function (i) { return SHOT_TEMPLATES[i]; });
    else if (count === 4) picks = [0, 1, 3, 5].map(function (i) { return SHOT_TEMPLATES[i]; });
    else picks = [0, 2, 5].map(function (i) { return SHOT_TEMPLATES[i]; });

    return picks.map(function (tpl, idx) {
      var sentence = sentences.length
        ? sentences[Math.min(sentences.length - 1, Math.floor(idx * sentences.length / count))]
        : clean;
      return {
        index: idx + 1, name: tpl.name, shot: tpl.shot, move: tpl.move, seconds: tpl.seconds,
        content: sentence,
        imagePrompt: '电影感画面，' + tpl.shot + '：' + sentence + '。' + tpl.desc + '，光影有层次，16:9，无文字无水印',
        videoPrompt: tpl.move + '，' + tpl.shot + '：' + sentence + '。动作自然连贯，' + tpl.seconds + ' 秒，16:9，无字幕无水印'
      };
    });
  }

  function renderShotPreview(shots) {
    $('shotPreview').innerHTML =
      '<p class="panel-section-title">本地拆分结果（未调用外部 AI）</p>' +
      shots.map(function (s) {
        return '<div class="shot-card"><div class="shot-card-head">' +
          '<span class="shot-no">' + s.index + '</span><span>' + esc(s.name) + '</span>' +
          '<span class="shot-meta">' + esc(s.shot) + ' · ' + esc(s.move) + ' · ' + s.seconds + ' 秒</span></div>' +
          '<p class="shot-desc">' + esc(s.content) + '</p></div>';
      }).join('');
  }

  function generatePipeline(idea, shots) {
    pushHistory();
    var originX = (-view.x + 70) / view.scale;
    var originY = (-view.y + 90) / view.scale;
    /* 若原点附近已有节点，整体右移找空列 */
    var guard = 0;
    while (guard < 12 && board().nodes.some(function (n) {
      return n.x < originX + 1400 && n.x + n.w > originX - 40 && n.y < originY + shots.length * 320 && n.y + n.h > originY - 60;
    })) { originX += 1500; guard++; }

    var scriptText = '创意：' + idea + '\n\n' + shots.map(function (s) {
      return '分镜 ' + s.index + '「' + s.name + '」' + s.shot + ' · ' + s.move + ' · ' + s.seconds + ' 秒\n' + s.content;
    }).join('\n\n');
    var textNode = makeNode('text', originX, originY + Math.max(0, (shots.length - 1) * 160), '创意与分镜脚本', scriptText);
    board().nodes.push(textNode);

    shots.forEach(function (s, idx) {
      var y = originY + idx * 320;
      var imageNode = makeNode('image', originX + 470, y, '分镜' + s.index + ' · ' + s.name + '（图）', s.imagePrompt);
      var videoNode = makeNode('video', originX + 940, y + 2, '分镜' + s.index + ' · ' + s.name + '（视频）', s.videoPrompt);
      board().nodes.push(imageNode, videoNode);
      board().edges.push(makeEdge(textNode.id, 'out', imageNode.id, 'in', '参考'));
      board().edges.push(makeEdge(imageNode.id, 'out', videoNode.id, 'in', '首帧'));
    });

    renderNodes(); renderEdges(); save();
    selectNode(textNode.id);
    fitAll();
    toast('已生成流水线：1 个文本 → ' + shots.length + ' 组图片 → 视频（本地拆分）');
  }

  $('splitBtn').addEventListener('click', function () {
    var idea = $('ideaInput').value.trim();
    if (!idea) { toast('先输入一句创意'); $('ideaInput').focus(); return; }
    lastShots = splitIdeaLocally(idea, parseInt($('shotCountSelect').value, 10) || 0);
    renderShotPreview(lastShots);
  });
  $('generatePipelineBtn').addEventListener('click', function () {
    var idea = $('ideaInput').value.trim();
    if (!idea) { toast('先输入一句创意'); $('ideaInput').focus(); return; }
    lastShots = splitIdeaLocally(idea, parseInt($('shotCountSelect').value, 10) || 0);
    renderShotPreview(lastShots);
    generatePipeline(idea, lastShots);
    if (window.innerWidth <= 760) closeAssistant();
  });
  function openAssistant() {
    assistantPanel.classList.add('open');
    $('assistantTopBtn').classList.add('active');
    renderPanel();
    setTimeout(function () { applyView(); }, 30);
  }
  function closeAssistant() {
    assistantPanel.classList.remove('open');
    $('assistantTopBtn').classList.remove('active');
    renderPanel();
    setTimeout(function () { applyView(); }, 30);
  }
  function toggleAssistant() {
    if (assistantPanel.classList.contains('open')) closeAssistant();
    else openAssistant();
  }
  $('assistantTopBtn').addEventListener('click', toggleAssistant);
  $('assistantCloseBtn').addEventListener('click', closeAssistant);

  /* ================= 画布指针交互 ================= */
  var pointers = new Map();
  var drag = null;
  var spaceDown = false;
  var pinchState = null;

  function isTypingTarget(el) {
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }

  viewport.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  viewport.addEventListener('pointerdown', function (e) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      pinchState = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        midX: (pts[0].x + pts[1].x) / 2, midY: (pts[0].y + pts[1].y) / 2
      };
      drag = null;
      return;
    }
    if (e.button !== undefined && e.button !== 0 && e.button !== 1) return;

    var portEl = e.target.closest('.port');
    if (portEl && !spaceDown) {
      drag = {
        kind: 'port', startX: e.clientX, startY: e.clientY, moved: false,
        nodeId: portEl.getAttribute('data-node-id'), port: portEl.getAttribute('data-port')
      };
      e.preventDefault();
      return;
    }
    if (e.target.closest('button,video,audio,input,select,textarea,a')) return;

    var edgeEl = e.target.closest('[data-edge-id]');
    if (edgeEl && !spaceDown) {
      drag = { kind: 'edge', startX: e.clientX, startY: e.clientY, moved: false, edgeId: edgeEl.getAttribute('data-edge-id') };
      return;
    }

    var nodeEl = e.target.closest('.node');
    if (nodeEl && !spaceDown && e.button !== 1) {
      var node = nodeById(nodeEl.getAttribute('data-node-id'));
      if (!node) return;
      selectNode(node.id);
      drag = {
        kind: 'node', startX: e.clientX, startY: e.clientY, moved: false,
        nodeId: node.id, origX: node.x, origY: node.y, historyPushed: false
      };
      return;
    }

    /* 空白处：平移（空格按住时在节点上也可平移） */
    drag = {
      kind: 'pan', startX: e.clientX, startY: e.clientY, moved: false,
      origViewX: view.x, origViewY: view.y
    };
    viewport.classList.add('panning');
  });

  window.addEventListener('pointermove', function (e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    /* 双指缩放 + 平移 */
    if (pointers.size === 2 && pinchState) {
      var pts = Array.from(pointers.values());
      var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      var midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
      if (pinchState.dist > 0) zoomAt(midX, midY, dist / pinchState.dist);
      view.x += midX - pinchState.midX;
      view.y += midY - pinchState.midY;
      pinchState = { dist: dist, midX: midX, midY: midY };
      applyView();
      return;
    }
    if (!drag) return;
    var dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;

    if (drag.kind === 'pan') {
      view.x = drag.origViewX + dx;
      view.y = drag.origViewY + dy;
      applyView();
    } else if (drag.kind === 'node') {
      var node = nodeById(drag.nodeId);
      if (!node) return;
      if (!drag.historyPushed) { pushHistory(); drag.historyPushed = true; }
      node.x = Math.round(drag.origX + dx / view.scale);
      node.y = Math.round(drag.origY + dy / view.scale);
      var el = nodesLayer.querySelector('.node[data-node-id="' + node.id + '"]');
      if (el) { el.style.left = node.x + 'px'; el.style.top = node.y + 'px'; }
      renderEdges();
      drawMinimap();
    } else if (drag.kind === 'port') {
      var srcNode = nodeById(drag.nodeId);
      if (!srcNode) return;
      var from = drag.port === 'in' ? screenToWorld(e.clientX, e.clientY) : portPos(srcNode, drag.port);
      var to = drag.port === 'in' ? portPos(srcNode, 'in') : screenToWorld(e.clientX, e.clientY);
      renderEdges({ x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    }
  });

  function findPortAt(clientX, clientY, wantIn) {
    var el = document.elementFromPoint(clientX, clientY);
    var portEl = el && el.closest ? el.closest('.port') : null;
    if (portEl) {
      var port = portEl.getAttribute('data-port');
      if (!wantIn || port === 'in') {
        return { nodeId: portEl.getAttribute('data-node-id'), port: port };
      }
    }
    /* 容错：找屏幕距离最近的输入端口 */
    if (!wantIn) return null;
    var best = null, bestDist = 34;
    nodesLayer.querySelectorAll('.port-in').forEach(function (p) {
      var r = p.getBoundingClientRect();
      var d = Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2));
      if (d < bestDist) { bestDist = d; best = { nodeId: p.getAttribute('data-node-id'), port: 'in' }; }
    });
    return best;
  }

  window.addEventListener('pointerup', function (e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchState = null;
    viewport.classList.remove('panning');
    if (!drag) return;
    var finished = drag;
    drag = null;

    if (finished.kind === 'port') {
      renderEdges();
      if (finished.moved) {
        /* 拖端口连线：终点精确落在目标端口中心（渲染按端口坐标计算） */
        if (finished.port !== 'in') {
          var target = findPortAt(e.clientX, e.clientY, true);
          if (target) connect(finished.nodeId, finished.port, target.nodeId, 'in');
          else toast('松手位置没有目标端口，连线取消');
        } else {
          var source = findPortAt(e.clientX, e.clientY, false);
          if (source && source.port !== 'in') connect(source.nodeId, source.port, finished.nodeId, 'in');
          else toast('松手位置没有源端口，连线取消');
        }
        return;
      }
      /* 点选连线：先点源端口，再点目标端口 */
      if (finished.port !== 'in') {
        if (pendingPort && pendingPort.nodeId === finished.nodeId && pendingPort.port === finished.port) {
          pendingPort = null;
          markPendingPort();
          toast('已取消选中的源端口');
        } else {
          pendingPort = { nodeId: finished.nodeId, port: finished.port };
          markPendingPort();
          var src = nodeById(finished.nodeId);
          toast('已选中「' + (src ? src.title : '') + '」的输出端口，再点目标节点左侧端口完成连线');
        }
      } else if (pendingPort) {
        connect(pendingPort.nodeId, pendingPort.port, finished.nodeId, 'in');
      } else {
        toast('先点源节点右侧的输出端口，再点这里');
      }
      return;
    }

    if (finished.kind === 'node') {
      if (finished.moved) save(); /* 拖动结束才保存；单击只选中，不误触 */
      return;
    }
    if (finished.kind === 'edge') {
      if (!finished.moved) selectEdge(finished.edgeId);
      return;
    }
    if (finished.kind === 'pan' && !finished.moved) {
      /* 单击空白：取消选中与待连线 */
      selectedNodeId = null;
      selectedEdgeId = null;
      pendingPort = null;
      nodesLayer.querySelectorAll('.node.selected').forEach(function (el) { el.classList.remove('selected'); });
      renderEdges(); renderSelectionBar(); markPendingPort();
      moreMenu.hidden = true;
    }
  });
  window.addEventListener('pointercancel', function (e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchState = null;
    drag = null;
    viewport.classList.remove('panning');
    renderEdges();
  });

  /* 滚轮缩放（以光标为中心） */
  viewport.addEventListener('wheel', function (e) {
    e.preventDefault();
    var factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
    zoomAt(e.clientX, e.clientY, factor);
  }, { passive: false });

  /* 双击节点打开编辑 */
  viewport.addEventListener('dblclick', function (e) {
    if (e.target.closest('button,video,audio,input,select,textarea,.port')) return;
    var nodeEl = e.target.closest('.node');
    if (nodeEl) openEditPanel(nodeEl.getAttribute('data-node-id'));
  });

  /* 节点卡片内按钮 */
  nodesLayer.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var nodeEl = e.target.closest('.node');
    if (!nodeEl) return;
    var node = nodeById(nodeEl.getAttribute('data-node-id'));
    if (!node) return;
    var action = btn.getAttribute('data-action');
    selectNode(node.id);
    if (action === 'run') runNode(node.id);
    else if (action === 'open-director') openDirector(node);
    else if (action === 'pick-file') pickFileForNode(node.id);
  });

  /* 小地图点击 / 拖动定位 */
  var minimapDragging = false;
  function minimapJump(e) {
    if (!minimapTransform) return;
    var r = minimap.getBoundingClientRect();
    var wx = (e.clientX - r.left - minimapTransform.ox) / minimapTransform.s + minimapTransform.minX;
    var wy = (e.clientY - r.top - minimapTransform.oy) / minimapTransform.s + minimapTransform.minY;
    var rect = viewport.getBoundingClientRect();
    view.x = rect.width / 2 - wx * view.scale;
    view.y = rect.height / 2 - wy * view.scale;
    applyView();
  }
  minimap.addEventListener('pointerdown', function (e) {
    minimapDragging = true;
    minimap.setPointerCapture(e.pointerId);
    minimapJump(e);
  });
  minimap.addEventListener('pointermove', function (e) { if (minimapDragging) minimapJump(e); });
  minimap.addEventListener('pointerup', function () { minimapDragging = false; });

  /* 键盘 */
  window.addEventListener('keydown', function (e) {
    var typing = isTypingTarget(e.target);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      if (typing) return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      if (typing) return;
      e.preventDefault(); redo(); return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      if (typing || !selectedNodeId) return;
      e.preventDefault(); duplicateNode(selectedNodeId); return;
    }
    if (typing) return;
    if (e.code === 'Space') {
      spaceDown = true;
      viewport.classList.add('space-pan');
      e.preventDefault();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedEdgeId) { e.preventDefault(); deleteEdge(selectedEdgeId); }
      else if (selectedNodeId) { e.preventDefault(); deleteNode(selectedNodeId); }
    } else if (e.key === 'Escape') {
      if (!editPanel.hidden) closeEditPanel();
      else if (!moreMenu.hidden) moreMenu.hidden = true;
      else if (assistantPanel.classList.contains('open') && window.innerWidth <= 760) closeAssistant();
      else if (leftPanel.classList.contains('open')) closeMobilePanel();
      else {
        pendingPort = null; markPendingPort();
        selectedNodeId = null; selectedEdgeId = null;
        renderNodes(); renderEdges(); renderSelectionBar();
      }
    }
  });
  window.addEventListener('keyup', function (e) {
    if (e.code === 'Space') {
      spaceDown = false;
      viewport.classList.remove('space-pan');
    }
  });

  /* ================= 顶栏 / 工具坞 / 更多 / 主题 ================= */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    var btn = $('themeBtn');
    btn.innerHTML = icon(state.theme === 'dark' ? 'sun' : 'moon');
    btn.title = state.theme === 'dark' ? '切换到浅色' : '切换到深色';
    drawMinimap();
  }
  $('themeBtn').addEventListener('click', function () {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(); save();
    toast(state.theme === 'dark' ? '已切换深色主题' : '已切换浅色主题');
  });

  boardSelect.addEventListener('change', function () { switchBoard(boardSelect.value); });
  $('boardNewBtn').addEventListener('click', newBoard);
  $('boardRenameBtn').addEventListener('click', renameBoard);
  $('boardDeleteBtn').addEventListener('click', deleteBoard);
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  $('zoomInBtn').addEventListener('click', function () { zoomCenter(1.2); });
  $('zoomOutBtn').addEventListener('click', function () { zoomCenter(1 / 1.2); });
  $('zoomLabel').addEventListener('click', function () {
    var rect = viewport.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / view.scale);
  });
  $('fitBtn').addEventListener('click', fitAll);

  function openMobilePanel(tab) {
    activeTab = tab;
    leftPanel.classList.add('open');
    renderPanel();
  }
  function closeMobilePanel() {
    leftPanel.classList.remove('open');
    renderPanel();
  }
  document.querySelectorAll('.panel-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      activeTab = tab.getAttribute('data-tab');
      renderPanel();
    });
  });
  $('panelCloseBtn').addEventListener('click', closeMobilePanel);

  function renderMoreMenu() {
    var items = [
      { action: 'undo', icon: 'undo', label: '撤销', hint: 'Ctrl+Z' },
      { action: 'redo', icon: 'redo', label: '重做', hint: 'Ctrl+Y' },
      { action: 'new-board', icon: 'plus', label: '新建画板', hint: '' },
      { action: 'rename-board', icon: 'edit', label: '重命名画板', hint: '' },
      { action: 'arrange', icon: 'arrange', label: '整理布局', hint: '' },
      { action: 'fit', icon: 'fit', label: '适应全部节点', hint: '' },
      { action: 'zoom-100', icon: 'canvas', label: '缩放至 100%', hint: Math.round(view.scale * 100) + '%' },
      { action: 'theme', icon: state.theme === 'dark' ? 'sun' : 'moon', label: state.theme === 'dark' ? '切换浅色主题' : '切换深色主题', hint: '' },
      { action: 'delete-board', icon: 'trash', label: '删除当前画板', hint: '', danger: true }
    ];
    moreMenu.innerHTML = items.map(function (item) {
      return '<button class="more-item' + (item.danger ? ' danger' : '') + '" data-more="' + item.action + '">' +
        icon(item.icon) + '<span>' + item.label + '</span>' +
        (item.hint ? '<span class="more-hint">' + item.hint + '</span>' : '') + '</button>';
    }).join('');
  }
  moreMenu.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-more]');
    if (!btn) return;
    var action = btn.getAttribute('data-more');
    moreMenu.hidden = true;
    if (action === 'undo') undo();
    else if (action === 'redo') redo();
    else if (action === 'new-board') newBoard();
    else if (action === 'rename-board') renameBoard();
    else if (action === 'delete-board') deleteBoard();
    else if (action === 'arrange') arrangeLayout();
    else if (action === 'fit') fitAll();
    else if (action === 'zoom-100') {
      var rect = viewport.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / view.scale);
    } else if (action === 'theme') $('themeBtn').click();
  });
  document.addEventListener('pointerdown', function (e) {
    if (!moreMenu.hidden && !moreMenu.contains(e.target) && !e.target.closest('[data-dock="more"]')) {
      moreMenu.hidden = true;
    }
  });

  $('dock').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-dock]');
    if (!btn) return;
    var action = btn.getAttribute('data-dock');
    if (action === 'nodes' || action === 'assets' || action === 'prompts' || action === 'tasks') {
      if (window.innerWidth <= 760) {
        if (leftPanel.classList.contains('open') && activeTab === action) closeMobilePanel();
        else openMobilePanel(action);
      } else {
        activeTab = action;
        renderPanel();
      }
    } else if (action === 'assistant') {
      toggleAssistant();
    } else if (action === 'arrange') {
      arrangeLayout();
    } else if (action === 'fit') {
      fitAll();
    } else if (action === 'more') {
      if (moreMenu.hidden) { renderMoreMenu(); moreMenu.hidden = false; }
      else moreMenu.hidden = true;
    }
  });

  window.addEventListener('resize', function () {
    if (window.innerWidth > 760) leftPanel.classList.remove('open');
    applyView();
  });

  /* ================= 初始化 ================= */
  hydrateIcons(document);
  applyTheme();
  renderAll();
  fitAll();
  save();
})();
