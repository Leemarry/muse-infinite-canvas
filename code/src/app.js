/* Muse 空间画布 —— 核心应用 v2（1:1 对齐 Figma W01–W12 & M01–M10）
 * 架构：项目空间 → 跨集共享素材库（含尾帧复用）→ 分集 2D 无限画布 → 3D 导演台（4档中性素体）
 * 零外部依赖，file:// 与 node server.mjs 均可用；数据持久化 localStorage（自动兼容迁移 v1）。
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'muse-infinite-canvas-v2';
  var THEME_KEY = 'muse-canvas-theme-choice-v1'; // 主题手动选择新键：旧默认值不冒充用户选择
  var THEMES = [
    { id: 'classic', name: '黑白经典' },
    { id: 'warm', name: '暖纸' },
    { id: 'warm-night', name: '暖夜护眼' }
  ];
  var LEGACY_KEY = 'muse-infinite-canvas-v1';

  var NODE_TYPES = {
    text:     { name: '文本',   desc: '剧情 / 提示词 / 风格契约', w: 288, h: 192, icon: 'text' },
    image:    { name: '图片',   desc: '首帧 / 三视图 / 场景参考', w: 304, h: 248, icon: 'image' },
    video:    { name: '视频',   desc: '首尾帧 / 运镜参考出片',   w: 336, h: 264, icon: 'video' },
    audio:    { name: '音频',   desc: '旁白 / 音效 / 环境音',     w: 288, h: 128, icon: 'audio' },
    script:   { name: '脚本',   desc: '分镜 / 起势接触落点表',   w: 288, h: 208, icon: 'script' },
    upload:   { name: '上传',   desc: '本地图/片/音参考输入',     w: 288, h: 208, icon: 'upload' },
    compose:  { name: '合成',   desc: '多段视频选段合成成片',   w: 336, h: 264, icon: 'film' },
    director: { name: '导演台', desc: '3D 素体走位 / 运镜双输出', w: 336, h: 248, icon: 'cube' }
  };
  var TYPE_ORDER = ['text', 'image', 'video', 'audio', 'script', 'upload', 'compose', 'director'];
  var INPUT_ROLES = ['首帧', '尾帧', '参考图', '参考视频', '参考音频', '提示词', '脚本', '音频', '构图', '选段'];
  var MODEL_HINTS = [
    { id: 'local-demo',  label: '本地演示' },
    { id: 'claude-self', label: 'Muse 默认模型' },
    { id: 'gemini-web',  label: 'Gemini 模型 · 生图/视频' },
    { id: 'claude-mail', label: '其他 Muse 模型 · 派活' }
  ];

  /* LibTV 第一批：偏好模型（只写进任务单，实际执行仍走现有执行通道，不可用自动换） */
  var GEN_MODELS = {
    image: [
      { id: 'seedream-5.5', name: 'Seedream 5.5', desc: '一致性强，画面细腻' },
      { id: 'seedream-5.0', name: 'Seedream 5.0', desc: '综合能力强，生成速度快' },
      { id: 'nano-banana-pro', name: 'Nano Banana Pro', desc: '质感细腻，人物一致性强' },
      { id: 'midjourney', name: 'Midjourney', desc: '审美细腻，氛围感出色' },
      { id: 'g-image-2', name: 'G-Image 2', desc: '真实感强，文字渲染精准' },
      { id: 'claude-default', name: 'Muse 默认', desc: '走现有执行通道直接生成' }
    ],
    video: (window.VideoSpec ? window.VideoSpec.modelList() : [{ id: 'seedance-2.0', name: 'Seedance 2.0', desc: '全模态参考' }])
  };
  var GEN_RATIOS = ['智能', '1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9', '2.35:1', '1:2.35'];
  /* 风格/配色/构图内置预设（自写中文片段与色卡，不用外部素材） */
  var GEN_PRESETS = {
    style: { label: '风格', items: [
      { id: 'st1', cat: '影视', name: '东方暗金写实电影', desc: '暖金逆光 · 体积光 · 胶片颗粒', frag: '东方暗金写实电影质感，暖金逆光穿云体积光，胶片颗粒感', c1: '#78350F', c2: '#F59E0B' },
      { id: 'st2', cat: '影视', name: '青灰冷峻武侠', desc: '低饱和 · 冷光 · 硬朗质感', frag: '青灰冷峻武侠电影质感，低饱和冷光，衣料与兵器质感硬朗', c1: '#164E63', c2: '#67E8F9' },
      { id: 'st3', cat: '国风叙事', name: '国风水墨叙事快剪', desc: '一生压缩 · 意象转场 · 朱红贯穿', frag: '国风水墨叙事快剪：木版年画+老国漫水墨，粗黑墨线，宣纸纹理，朱红/靛蓝/赭黄/墨绿平涂色块，朱红色贯穿全片作情感线索', c1: '#F5EFE0', c2: '#B91C1C' },
      { id: 'st4', cat: '影视', name: '赛博霓虹夜景', desc: '霓虹反射 · 雨夜街道', frag: '赛博霓虹夜景，湿润地面反射霓虹光，雨雾氛围', c1: '#1E1B4B', c2: '#EC4899' },
      { id: 'st5', cat: '动漫', name: '日系清新动画', desc: '明亮通透 · 干净线条', frag: '日系清新动画风，明亮通透色彩，干净线条与柔和阴影', c1: '#7DD3FC', c2: '#FDE68A' },
      { id: 'st6', cat: '纪实', name: '复古胶片纪实', desc: '褪色暖调 · 生活气息', frag: '复古胶片纪实风，轻微褪色暖调，自然光与生活气息', c1: '#92400E', c2: '#FCD34D' }
    ] },
    color: { label: '配色', items: [
      { id: 'co1', cat: '暖调', name: '暖金逆光', desc: '金橙高光配深褐阴影', frag: '配色以暖金逆光为主，金橙高光配深褐阴影', c1: '#F59E0B', c2: '#451A03' },
      { id: 'co2', cat: '冷调', name: '青灰低饱和', desc: '青灰主调 · 克制冷静', frag: '配色以青灰低饱和为主，克制冷静，少量暖色点缀', c1: '#475569', c2: '#A5F3FC' },
      { id: 'co3', cat: '国风', name: '朱砂墨黑', desc: '朱砂红撞墨黑宣纸白', frag: '配色为朱砂红、墨黑与宣纸白，高对比国风配色', c1: '#DC2626', c2: '#111827' },
      { id: 'co4', cat: '冷调', name: '雾蓝月光', desc: '雾蓝银白 · 夜色清冷', frag: '配色以雾蓝与银白月光为主，夜色清冷通透', c1: '#1D4ED8', c2: '#E0E7FF' },
      { id: 'co5', cat: '暖调', name: '奶油暖阳', desc: '奶油黄配浅咖 · 柔和治愈', frag: '配色为奶油黄与浅咖，柔和治愈的暖阳氛围', c1: '#FEF3C7', c2: '#D97706' },
      { id: 'co6', cat: '纪实', name: '高对比黑白', desc: '纯黑白 · 影调硬朗', frag: '高对比黑白影调，灰阶层次分明，影调硬朗', c1: '#111827', c2: '#F9FAFB' }
    ] },
    comp: { label: '构图', items: [
      { id: 'cp1', cat: '景别', name: '远景大全景', desc: '人物渺小 · 环境压迫', frag: '构图为远景大全景，人物在宏大环境中显得渺小', c1: '#0F766E', c2: '#99F6E4' },
      { id: 'cp2', cat: '景别', name: '中景过肩', desc: '过肩对峙 · 临场感', frag: '构图为中景过肩镜头，前景肩部虚化，临场对峙感强', c1: '#7C3AED', c2: '#DDD6FE' },
      { id: 'cp3', cat: '景别', name: '特写压迫感', desc: '面部特写 · 眼神压迫', frag: '构图为面部特写，眼神直视镜头，压迫感强', c1: '#991B1B', c2: '#FCA5A5' },
      { id: 'cp4', cat: '机位', name: '低角度仰拍', desc: '英雄感 · 气势压人', frag: '低角度仰拍机位，主体气势压人，英雄感强', c1: '#92400E', c2: '#FDE68A' },
      { id: 'cp5', cat: '机位', name: '俯拍纵深', desc: '高空俯瞰 · 纵深引导线', frag: '高空俯拍机位，道路/河流形成纵深引导线', c1: '#0369A1', c2: '#BAE6FD' },
      { id: 'cp6', cat: '机位', name: '对称中轴', desc: '左右对称 · 仪式感', frag: '严格对称中轴构图，主体居中，仪式感强', c1: '#374151', c2: '#F3F4F6' },
      { id: 'cp7', cat: '景别', name: '三分法留白', desc: '主体偏置 · 大面积留白', frag: '三分法构图，主体偏置一侧，大面积留白呼吸感', c1: '#65A30D', c2: '#ECFCCB' }
    ] }
  };

  var PRESET_PROMPTS = [
    { id: 'p1', cat: '风格契约', title: '东方暗金写实电影', body: '东方暗金写实电影质感，暖金逆光穿云体积光，低饱和玄铁灰配暖橙火光，胶片颗粒感，16:9，无字幕无水印。' },
    { id: 'p2', cat: '三视图',   title: '角色标准三视图基准', body: '纯浅灰背景角色设定三视图（正面、侧面、背面），同比例站立，面部与发型五官清晰一致，服装纹理与配饰完整，无文字无水印，作为后续全剧唯一参考基准。' },
    { id: 'p3', cat: '武打',     title: '起势→接触→落点快切', body: '动作起势：压低重心右脚蹬地蓄力；接触瞬间：横扫击中格挡兵器火星四溅并微震；落点收势：借反冲后滑半步稳住。2.0秒快切，手持跟拍甩镜，禁止慢悠悠站桩对挥。' },
    { id: 'p4', cat: '风景意境', title: '六段式空镜慢推', body: '【主体】清晨冷杉山谷与薄雾【光影】低角度暖金晨光穿云柱【景别】远景→中景【运镜】24mm 缓慢稳定前推【节奏】6秒舒缓呼吸感【约束】写实光影无字幕无水印。' },
    { id: 'p5', cat: '衔接',     title: '尾帧接首帧连续镜头', body: '严格延续上一镜尾帧的人物位置、朝向、持物与光影色温，动作自然衔接无跳切，镜头平滑过渡，5秒，16:9，无文字水印。' },
    { id: 'p6', cat: '水墨叙事', title: '水墨叙事快剪·一生蒙太奇示例', body: '国风水墨叙事快剪，木版年画+老国漫水墨，粗黑墨线，宣纸纹理，朱红/靛蓝/赭黄/墨绿平涂，朱红贯穿。10秒意象蒙太奇，音乐节拍切镜，一镜一个动作结束在完成态：红盖头下新娘静坐烛光摇曳（2秒）→意象转场铜镜前少女整理幞头抬眼微笑（2秒）→竹林间二人轻跃追逐衣袂飞扬（2秒）→朱红大门紧闭门环轻晃（2秒）→山巅红衣化作双蝶飞向青绿群山（2秒）。缓推横移不乱摇，无台词，无字幕无水印。' }
  ];

  var DEFAULT_LESSONS = [
    { id: 'l1', cat: '武打节奏', track: 'story', title: '动作慢悠悠、发飘、像慢动作对挥', cause: '单镜塞进 5 秒以上且没拆起势/接触/落点，AI 自动放慢填满时长。', fix: '武打单镜压到 1.5–2.5s，先在 3D 导演台用「起势/出拳/格挡」素体定关键帧，提示词写清物理动词与受力反冲。' },
    { id: 'l2', cat: '身份串帮', track: 'story', title: '换镜就换脸、服装配色乱变', cause: '没锁定全剧风格契约，或参考图顺序乱放、没把三视图排第一位。', fix: '先出干净的「角色三视图基准」存进项目共享素材库，每次生图/生视频把三视图放参考列表第 1 位，绝不盲抽 10 次碰运气。' },
    { id: 'l3', cat: '衔接跳帧', track: 'story', title: '人物瞬移、方向反打越轴', cause: '上一段结束状态没传给下一段，纯靠文字描述站位。', fix: '视频出完立刻点「截取尾帧入库」，下一镜/下一集直接连作「首帧」；复杂对峙先在导演台摆好左右轴线再导出构图图。' },
    { id: 'l4', cat: '物理失真', track: 'art',   title: '画面好看但违背常识（如隔玻璃点蜡烛）', cause: '提示词像散文诗，不像导演分镜；省略中间物理步骤。', fix: '按导演视角逐条自问“现实里怎么发生？”，写实动作顺序（推门→进屋→点火）；生成后必抽首/中/尾 3 帧复验。' },
    { id: 'l5', cat: '盲目重试', track: 'all',   title: '失败→放弃→再抽→继续失败烧光额度', cause: '没有做失败归因，原提示词反复抽卡。', fix: '每次打回只改 1 个条件并记入本账本；同一问题两轮修不好，立刻停下来改机位、拆短镜头或改用导演台参考图。' }
  ];

  var UPSTREAM_SKILLS = [
    { name: 'muse-video-prompt-skill', url: 'https://github.com/masonmosen/muse-video-prompt-skill', desc: '六段式电影提示词导演、连续片段拼接与抽帧验收（MIT，纯文本 31KB）。', cmd: 'git clone https://github.com/masonmosen/muse-video-prompt-skill.git' },
    { name: 'Muse-animated-short-film', url: 'https://github.com/sonlovinbot-team/Muse-animated-short-film', desc: '端到端短片流水线：设定表 → 关键帧 → Mega Prompt → 旁白 → FFmpeg 拼接 + Match-cut（MIT）。', cmd: 'git clone https://github.com/sonlovinbot-team/Muse-animated-short-film.git' },
    { name: 'muse-video-skill', url: 'https://github.com/LuoJiangYong/muse-video-skill', desc: '6 角色虚拟剧组 + 38 个经典镜头/风格案例库 + Creative Pack，极适合艺术风景定影调（MIT）。', cmd: 'git clone https://github.com/LuoJiangYong/muse-video-skill.git' }
  ];

  /* ================= 内联 SVG 图标 ================= */
  function svg(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var ICONS = {
    infinity:    svg('<path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/>'),
    sidebar:     svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'),
    chevronLeft: svg('<path d="M15 18l-6-6 6-6"/>'),
    chevronRight: svg('<path d="M9 6l6 6-6 6"/>'),
    chevronDown: svg('<path d="M6 9l6 6 6-6"/>'),
    plus:        svg('<path d="M12 5v14M5 12h14"/>'),
    minus:       svg('<path d="M5 12h14"/>'),
    x:           svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    undo:        svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
    redo:        svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
    moon:        svg('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>'),
    sun:         svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    sparkles:    svg('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/>'),
    folder:      svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    cube:        svg('<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 22V12M21 7l-9 5-9-5"/>'),
    book:        svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5v14z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'),
    tasks:       svg('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
    shield:      svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
    arrange:     svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    more:        svg('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'),
    list:        svg('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
    text:        svg('<path d="M4 7V5h16v2M12 5v14M8 19h8"/>'),
    image:       svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'),
    video:       svg('<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5L21.5 7v10l-6-3.5"/>'),
    audio:       svg('<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>'),
    script:      svg('<path d="M6 2h12v20H6z"/><path d="M9 7h6M9 11h6M9 15h4"/>'),
    upload:      svg('<path d="M12 16V4M6.5 9.5L12 4l5.5 5.5"/><path d="M4 20h16"/>'),
    play:        svg('<path d="M7 4.5v15l13-7.5z"/>'),
    film:        svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 12h18"/>'),
    fit:         svg('<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    trash:       svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    copy:        svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    camera:      svg('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3"/>'),
    loader:      svg('<path d="M12 3a9 9 0 1 0 9 9"/>'),
    download:    svg('<path d="M12 4v11M6.5 10.5L12 16l5.5-5.5"/><path d="M4 20h16"/>'),
    star:        svg('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>'),
    pencil:      svg('<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>'),
    eye:         svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'),
    check:       svg('<path d="M4 12.5l5 5L20 6.5"/>'),
    scissors:    svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 8L20 19M8.5 16L20 5"/>'),
    package:     svg('<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
    leaf:        svg('<path d="M5 19C5 10 12 4 20 4c0 8-5 15-13 15"/><path d="M5 19c3-6 7-9 11-11"/>')
  };
  function icon(n) { return '<span data-icon="' + n + '">' + (ICONS[n] || '') + '</span>'; }
  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach(function (el) {
      var n = el.getAttribute('data-icon');
      if (ICONS[n]) el.innerHTML = ICONS[n];
    });
  }

  /* ================= 工具 ================= */
  var $ = function (id) { return document.getElementById(id); };
  function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function makeNode(type, x, y, title, prompt, extra) {
    var spec = NODE_TYPES[type] || NODE_TYPES.text;
    var n = {
      id: uid('n'), type: type, x: Math.round(x), y: Math.round(y), w: spec.w, h: spec.h,
      title: title || (spec.name + '节点'), prompt: prompt || '',
      executor: 'claude-self', evalStatus: 'draft', evalNote: '',
      takes: [], output: { kind: null, value: null }, outputImage: null, outputVideo: null,
      config: {}, badge: ''
    };
    if (extra) Object.keys(extra).forEach(function (k) { n[k] = extra[k]; });
    return n;
  }
  // idb: 引用不是可渲染地址，hydration 前显示占位，绝不把 idb: 塞进 src（控制台报错）
  function safeMediaSrc(v) {
    v = String(v || '');
    return /^(data:|blob:|https?:)/.test(v) ? v : '';
  }
  function makeEdge(from, fromPort, to, toPort, role, style) {
    return { id: uid('e'), from: from, fromPort: fromPort || 'out', to: to, toPort: toPort || 'in', role: role || '', style: style || '' };
  }

  /* ================= 示例项目：《西游记》双集 + 风景意境短片 ================= */
  function sampleState() {
    var nText = makeNode('text', 60, 120, '文本 · 第1集剧情', '镜1：大闹天宫。齐天大圣腾云跃过南天门，金箍棒横扫破开云雾，天兵后退。', { badge: '已完成', evalStatus: 'passed', executor: 'claude-self' });
    var nImg = makeNode('image', 430, 96, '图片 · 悟空首帧', '金甲悟空立于云端南天门前，电影感暖金逆光，16:9，无文字无水印。', { badge: '已存素材库', evalStatus: 'passed', executor: 'gemini-web', config: { ph: 'ph-img', pill: '16:9 · 首帧图' } });
    var nVid = makeNode('video', 820, 96, '视频 · 镜1 大闹天宫', '【起势→接触→落点】2.5s 快切：悟空压身蹬云跃起→横扫荡开天兵→借势落定石门中轴。', { badge: '首帧已连', evalStatus: 'draft', executor: 'claude-self', config: { ph: 'ph-vid', pill: '00:00 / 02:50' } });
    var nDir = makeNode('director', 430, 420, '3D 导演台 · 森林行走', 'UE 人偶素体 · 森林小路行走 · 0–60s 运镜预演', {
      badge: 'UE素体·10s',
      config: {
        ph: 'ph-dir',
        director: {
          type: 'forest', duration: 10, showLabels: true,
          camera: { azimuth: 32, elevation: 14, distance: 8.5, focal: 35, shot: '全景', target: [0, 1.0, 0] },
          persons: [{ id: 'p-wukong', name: '角色1', bodyType: 'mannequin', x: 0, z: -3.5, rot: 0, scale: 1, pose: '走', color: '#4F8EF7', visible: true }],
          props: [],
          keyframes: [
            { id: 'kf1', time: 0, persons: { 'p-wukong': { x: 0, z: -3.5, rot: 0, pose: '走' } }, camera: { azimuth: 32, elevation: 14, distance: 8.5, focal: 35 } },
            { id: 'kf2', time: 5, persons: { 'p-wukong': { x: 0.2, z: 0.5, rot: 6, pose: '走' } }, camera: { azimuth: 12, elevation: 11, distance: 6.2, focal: 42 } },
            { id: 'kf3', time: 10, persons: { 'p-wukong': { x: -0.1, z: 4.2, rot: -4, pose: '站' } }, camera: { azimuth: -20, elevation: 13, distance: 7.4, focal: 50 } }
          ]
        }
      }
    });
    var nTail = makeNode('image', 836, 420, '尾帧已入库 · EP01-S01', '已自动归档至《西游记》共享素材库，第 2 集可直接引用为首帧。', { badge: '跨集共用', evalStatus: 'passed', executor: 'claude-self', config: { ph: 'ph-tail', pill: '★ 第1集尾帧', isTail: true } });

    var ep1 = {
      id: 'ep-1', name: '第 1 集 · 大闹天宫', sub: '含导演台/尾帧',
      nodes: [nText, nImg, nVid, nDir, nTail],
      edges: [
        makeEdge(nText.id, 'out', nImg.id, 'in', '剧情', 'edge-text'),
        makeEdge(nImg.id, 'out', nVid.id, 'in', '首帧', 'edge-image'),
        makeEdge(nDir.id, 'out-image', nVid.id, 'in', '构图', 'edge-director'),
        makeEdge(nVid.id, 'out', nTail.id, 'in', '提取尾帧', 'edge-cross')
      ]
    };

    var e2Ref = makeNode('upload', 80, 140, '跨集尾帧 · EP01-S01', '引用自项目共享素材库（第 1 集大闹天宫尾帧），保证人物与色调连贯。', { badge: '来自第1集', evalStatus: 'passed', config: { ph: 'ph-tail', pill: '★ 第1集尾帧', isTail: true } });
    var e2Txt = makeNode('text', 80, 390, '文本 · 第2集剧情', '镜1：五指山下。尘埃落定，暖金天光转为苍冷山影，镜头缓慢拉远。', { badge: '待生成', executor: 'claude-self' });
    var e2Vid = makeNode('video', 490, 175, '视频 · 镜1 五指山下', '延续上集尾帧动作与方向，从近景缓慢拉远至远景展现五指山苍凉压迫感。', { badge: '待出片', executor: 'claude-self', config: { ph: 'ph-vid', pill: '00:00 / 04:00' } });
    var ep2 = {
      id: 'ep-2', name: '第 2 集 · 五指山下', sub: '引用 EP01 尾帧',
      nodes: [e2Ref, e2Txt, e2Vid],
      edges: [
        makeEdge(e2Ref.id, 'out', e2Vid.id, 'in', '首帧(跨集)', 'edge-cross'),
        makeEdge(e2Txt.id, 'out', e2Vid.id, 'in', '提示词', 'edge-text')
      ]
    };

    var proj1 = {
      id: 'proj-xiyou',
      name: '《西游记》',
      track: 'story',
      ratio: '16:9',
      styleContract: '东方暗金写实电影质感，暖金逆光与云雾体积光，无字幕无水印。',
      episodes: [ep1, ep2],
      activeEpisodeId: ep1.id,
      assets: [
        { id: 'a1', kind: 'image', isTail: false, name: '悟空 · 三视图基准', from: '角色册', epName: '共用基准', ph: 'ph-img', value: null, createdAt: Date.now() - 3600000 },
        { id: 'a2', kind: 'image', isTail: true,  name: 'EP01-S01 大闹天宫尾帧', from: '第 1 集提取', epName: '第 1 集', ph: 'ph-tail', value: null, createdAt: Date.now() - 1800000 },
        { id: 'a3', kind: 'image', isTail: false, name: '南天门 · 云海空景', from: '场景册', epName: '共用基准', ph: 'ph-dir', value: null, createdAt: Date.now() - 1200000 },
        { id: 'a4', kind: 'video', isTail: false, name: '镜1 荒原石门运镜参考', from: '3D 导演台', epName: '第 1 集', ph: 'ph-vid', value: null, createdAt: Date.now() - 600000 }
      ]
    };

    var artEp1 = {
      id: 'art-ep1', name: '第 1 段 · 晨雾冷杉', sub: '轨道 B · 意境空镜',
      nodes: [
        makeNode('text', 80, 140, '六段式光影提示词', '清晨冷杉山谷薄雾漫过，低角度金光穿云隙，24mm 缓慢稳定前推，5秒。', { badge: '轨道B', executor: 'claude-self' }),
        makeNode('video', 470, 120, '空镜 · 金光穿谷', '按 38 案例库自然慢推节奏，电影感低饱和青灰配暖金晨光。', { badge: '待生成', executor: 'gemini-web', config: { ph: 'ph-dir', pill: '00:00 / 05:00' } })
      ],
      edges: []
    };
    artEp1.edges.push(makeEdge(artEp1.nodes[0].id, 'out', artEp1.nodes[1].id, 'in', '提示词', 'edge-text'));

    var proj2 = {
      id: 'proj-mist',
      name: '晨雾山谷 · 意境短片',
      track: 'art',
      ratio: '16:9',
      styleContract: '北欧冷青雾霭配低角度暖金晨光，慢呼吸节奏，无人物对白无字幕。',
      episodes: [artEp1],
      activeEpisodeId: artEp1.id,
      assets: [
        { id: 'aa1', kind: 'image', isTail: false, name: '冷杉山谷 · 色调 Moodboard', from: '参考图', epName: '共用基准', ph: 'ph-dir', value: null, createdAt: Date.now() - 900000 }
      ]
    };

    return {
      viewMode: 'home', // home | canvas | assets
      projects: [proj1, proj2],
      activeProjectId: proj1.id,
      prompts: PRESET_PROMPTS.slice(),
      lessons: DEFAULT_LESSONS.slice(),
      tasks: [],
      pickerPrefs: { favs: { style: [], color: [], comp: [], prompt: [] }, recents: { style: [], color: [], comp: [], prompt: [] } },
      theme: 'classic'
    };
  }

  /* 三主题：手动选择（新键）> 手机默认暖纸 / 桌面默认黑白经典。默认不写新键。 */
  function isMobileLike() {
    return window.innerWidth <= 768 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 1024);
  }
  function resolveTheme() {
    try {
      var saved = localStorage.getItem(THEME_KEY);
      if (THEMES.some(function (t) { return t.id === saved; })) return saved;
    } catch (e) {}
    return isMobileLike() ? 'warm' : 'classic';
  }
  function themeName(id) {
    var t = THEMES.filter(function (x) { return x.id === id; })[0];
    return t ? t.name : id;
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.projects) && s.projects.length) {
          s.prompts = s.prompts || PRESET_PROMPTS.slice();
          s.lessons = s.lessons || DEFAULT_LESSONS.slice();
          s.tasks = s.tasks || [];
          s.pickerPrefs = s.pickerPrefs || { favs: {}, recents: {} };
          s.theme = resolveTheme(); // 主题只认新键手动选择；旧 theme 字段不冒充用户选择
          return s;
        }
      }
      /* 兼容迁移旧版 v1 画板 */
      var leg = localStorage.getItem(LEGACY_KEY);
      if (leg) {
        var ls = JSON.parse(leg);
        if (ls && Array.isArray(ls.boards) && ls.boards.length) {
          var eps = ls.boards.map(function (b) { return { id: b.id, name: b.name, sub: b.nodes.length + ' 节点', nodes: b.nodes, edges: b.edges }; });
          return {
            viewMode: 'home',
            projects: [{ id: 'proj-migrated', name: '已迁移项目', track: 'story', ratio: '16:9', styleContract: '', episodes: eps, activeEpisodeId: eps[0].id, assets: ls.assets || [] }],
            activeProjectId: 'proj-migrated',
            prompts: PRESET_PROMPTS.concat(ls.prompts || []),
            lessons: DEFAULT_LESSONS.slice(),
            tasks: ls.tasks || [],
            theme: resolveTheme()
          };
        }
      }
    } catch (e) {}
    return null;
  }

  var state = loadState() || sampleState();
  migrateState(state);
  state.theme = resolveTheme(); // 无手动选择时按设备默认（手机暖纸/桌面黑白经典），手动选择优先
  var view = { x: 60, y: 80, scale: 0.92 };
  var selectedNodeId = null, selectedEdgeId = null, editingNodeId = null, pendingPort = null;
  var activeSubPanel = null; // null | nodes | prompts | tasks | lessons
  var activeAssetTab = 'all';
  var assistantTrack = 'story';
  var lastShots = null;
  var undoStack = [], redoStack = [];
  var runningNodes = {};
  var uploadTargetNodeId = null;

  function proj() { return state.projects.filter(function (p) { return p.id === state.activeProjectId; })[0] || state.projects[0]; }
  function ep() {
    var p = proj();
    return p.episodes.filter(function (e) { return e.id === p.activeEpisodeId; })[0] || p.episodes[0];
  }
  function nodeById(id) { return ep().nodes.filter(function (n) { return n.id === id; })[0] || null; }

  /* ================= 批次0-4：三模型对齐接入（逻辑在 video-spec.js） ================= */
  var VS = window.VideoSpec || null;
  function migrateState(st) {
    var vs = VS || window.VideoSpec;
    if (!vs || !st || !Array.isArray(st.projects)) return st;
    st.projects.forEach(function (pr) {
      (pr.episodes || []).forEach(function (e) {
        var orderByKey = {};
        var nodeMap = {};
        (e.nodes || []).forEach(function (n) {
          nodeMap[n.id] = n;
          n.evalStatus = vs.migrateEvalStatus(n.evalStatus);
          if (!Array.isArray(n.takes)) n.takes = [];
          n.config = n.config || {};
          if (n.type === 'video' || n.type === 'image') {
            n.config.gen = vs.migrateGen(n.config.gen || {}, n, pr.ratio);
          }
        });
        (e.edges || []).forEach(function (ed) {
          var toN = nodeMap[ed.to];
          if (ed.role === '音频' && toN && toN.type === 'video') ed.role = '参考音频';
          if (ed.role === '首帧(跨集)') { ed.legacyRole = ed.role; ed.role = '首帧'; }
          var key = ed.to + '|' + vs.roleKind(ed.role);
          if (ed.order == null) ed.order = (orderByKey[key] = (orderByKey[key] || 0) + 1) - 1;
          else orderByKey[key] = Math.max(orderByKey[key] || 0, ed.order + 1);
        });
      });
    });
    return st;
  }
  function mediaKindOf(n, fromPort) {
    if (!n) return 'text';
    if (fromPort === 'out-video') return 'video';
    if (fromPort === 'out-image') return 'image';
    if (n.type === 'audio') return 'audio';
    if (n.type === 'video' || n.type === 'compose') return 'video';
    if (n.type === 'image' || n.type === 'director') return 'image';
    if (n.type === 'upload') {
      return (n.output && n.output.kind) || (n.config && n.config.mediaKind) || 'image';
    }
    return n.type;
  }
  function slotsForNode(n) { return VS ? VS.deriveSlots(incomingInputs(n.id)) : null; }
  /* 下游依赖：首帧边来自尾帧图(config.fromNodeId)或直接来自上游视频/gen.dependsOnNodeId */
  function upstreamDependency(n) {
    if (!n || n.type !== 'video') return null;
    var g = n.config && n.config.gen;
    if (g && g.dependsOnNodeId) {
      var up0 = nodeById(g.dependsOnNodeId);
      if (up0) return { upstream: up0, viaTailId: g.dependsViaTailId || null };
    }
    var firstEdge = ep().edges.filter(function (e) {
      return e.to === n.id && VS && VS.roleKind(e.role) === 'first';
    })[0];
    if (!firstEdge) return null;
    var fromN = nodeById(firstEdge.from);
    if (!fromN) return null;
    if (fromN.config && fromN.config.fromNodeId) {
      var up = nodeById(fromN.config.fromNodeId);
      if (up) return { upstream: up, viaTailId: fromN.id };
    }
    if (fromN.type === 'video') return { upstream: fromN, viaTailId: null };
    return null;
  }
  function effectiveStatus(n) {
    if (!n) return 'draft';
    if (runningNodes[n.id]) return 'running';
    if (n.type === 'video') {
      var dep = upstreamDependency(n);
      if (dep && dep.upstream.evalStatus !== 'passed') return 'locked';
      if (n.evalStatus === 'stale') return 'stale';
    }
    return VS ? VS.migrateEvalStatus(n.evalStatus) : (n.evalStatus || 'draft');
  }
  function validateNode(n, opts) {
    opts = opts || {};
    if (!VS || !n || n.type !== 'video') return null;
    var dep = upstreamDependency(n);
    return VS.validateGen({
      gen: genCfg(n), slots: slotsForNode(n), forExport: !!opts.forExport,
      lockedBy: dep && dep.upstream.evalStatus !== 'passed' ? dep.upstream.title : null,
      stale: n.evalStatus === 'stale'
    });
  }
  function downstreamVideos(upstreamId) {
    var out = [], seen = {};
    var queue = [upstreamId];
    while (queue.length) {
      var cur = queue.shift();
      ep().nodes.forEach(function (n) {
        if (n.type !== 'video' || seen[n.id]) return;
        var dep = upstreamDependency(n);
        if (dep && dep.upstream.id === cur) { seen[n.id] = true; out.push(n); queue.push(n.id); }
      });
    }
    return out;
  }
  function markDownstreamStale(upstreamId, reason) {
    var list = downstreamVideos(upstreamId);
    list.forEach(function (n) {
      if (n.evalStatus === 'passed' || n.evalStatus === 'review' || (n.takes && n.takes.length)) {
        n.evalStatus = 'stale'; n.badge = '已过期';
      }
      var g = genCfg(n); g.staleReason = reason || '上游重做';
      (n.takes || []).forEach(function (t) { if (t.status === 'passed' || t.status === 'review') t.staleInput = true; });
    });
    return list;
  }
  function activeTake(n) {
    var takes = n.takes || [];
    return takes.filter(function (t) { return t.id === n.activeTakeId; })[0] ||
      takes.filter(function (t) { return t.status === 'passed'; })[0] || takes[takes.length - 1] || null;
  }
  function addTake(n, take) {
    n.takes = n.takes || [];
    take.id = take.id || uid('take');
    take.createdAt = take.createdAt || Date.now();
    n.takes.push(take);
    n.activeTakeId = take.id;
    return take;
  }
  function passNode(n, silent) {
    if (!n) return;
    var forced = false;
    if (n.type === 'video' && VS && !silent) {
      var t0 = activeTake(n);
      if (t0 && t0.outputVideo && !t0.machineCheck) {
        t0.machineCheck = VS.machineCheckTake(
          { output: t0.outputVideo, tailFrame: t0.tailFrameDataUrl, expectedDuration: genCfg(n).durationSec },
          VS.caps(genCfg(n).model));
      }
      var mcOk = !!(t0 && t0.outputVideo && t0.machineCheck && t0.machineCheck.ok);
      if (!mcOk) {
        if (!window.confirm('这个视频节点还没有通过机器预检的成片 take（空节点或预检不过）。\n' +
          '强制通过会标注「强制通过」，下游尾帧可能不可靠。仍要强制通过？')) {
          return toast('已取消通过：先生成/导入回包并过机器预检');
        }
        forced = true;
      }
      var checks = genCfg(n).acceptChecks || {};
      var unchecked = VS.ACCEPT_CHECKLIST.filter(function (c) { return !checks[c.id]; });
      if (unchecked.length && !window.confirm('验收清单还有 ' + unchecked.length + ' 项未勾：' +
        unchecked.map(function (c) { return c.label; }).join('、') + '\n仍要通过？')) return;
    }
    var t = activeTake(n);
    if (t) { t.status = 'passed'; t.rejectCat = null; if (forced) t.forcedPass = true; }
    var wasPassed = n.evalStatus === 'passed';
    n.config = n.config || {}; n.config.forcedPass = forced;
    n.evalStatus = 'passed'; n.badge = forced ? '已通过·强制' : '已通过';
    var g = n.config && n.config.gen; if (g) { g.staleReason = null; }
    renderNodes(); renderSelectionBar(); save();
    if (editingNodeId === n.id) openEditPanel(n.id);
    if (genNodeId === n.id) renderGenPanel();
    if (!silent) toast('已通过「' + n.title + '」' + (wasPassed ? '' : '，下游解锁，可抽正式尾帧'));
  }
  function rejectNode(n) {
    if (!n) return;
    var cats = VS ? Object.keys(VS.REJECT_CATS) : ['other'];
    var menu = cats.map(function (c, i) { return (i + 1) + '.' + c + ' ' + VS.REJECT_CATS[c]; }).join('\n');
    var pick = window.prompt('打回分类（必填，输序号或英文名）：\n' + menu, '1');
    if (pick == null) return;
    pick = String(pick).trim();
    var cat = cats[parseInt(pick, 10) - 1] || (cats.indexOf(pick) >= 0 ? pick : null);
    if (!cat) return toast('分类无效，已取消打回（打回必须分类）');
    var note = window.prompt('一句话备注（只改 1 个条件）：', VS.REJECT_CATS[cat]);
    if (note == null) return;
    var wasPassed = n.evalStatus === 'passed';
    var t = activeTake(n);
    if (t) { t.status = 'rejected'; t.rejectCat = cat; t.rejectNote = note; }
    n.evalStatus = 'rejected'; n.badge = '已打回·' + cat;
    if (n.type === 'video') {
      var g = genCfg(n);
      g.rejectCount = (g.rejectCount || 0) + 1;
      g.lastReject = { cat: cat, note: note, fix: VS.REJECT_CATS[cat], time: Date.now() };
      if (cat === 'random') g.seed = Math.floor(Math.random() * 1000000000);
      if (cat === 'quality') g.resTier = g.resTier === 'draft' ? 'std' : 'hero';
      if (cat === 'identity') { g.mode = 'ref'; g.modeLocked = true; if (g.model === 'h3-fl2va') g.model = 'h3-ref2va'; }
      if (cat === 'jelly' || cat === 'slowmo' || cat === 'noimpact') {
        g.pace = 'combat'; /* 只改节奏变量：武打档+压时长，防果冻/防慢动作/补打击感注入 */
        if (g.durationSec > 2.5) { g.durationSec = 2; g.duration = '2s'; }
      }
      if (cat === 'axis') {
        g.promptSrc.limits = (g.promptSrc.limits ? g.promptSrc.limits + '；' : '') +
          '轴线锁定：主角画面左侧面朝右、对手右侧面朝左，运动方向左→右跨镜不变';
      }
      if (g.rejectCount > VS.MAX_AUTO_RERUNS) {
        n.badge = '打回超限·等人定方向';
        toast('已打回 ' + g.rejectCount + ' 次，超过自动重跑上限 ' + VS.MAX_AUTO_RERUNS + '，停下报 Nathan 定方向');
      }
    }
    state.lessons.unshift({ id: uid('l'), cat: '实测打回', track: proj().track,
      title: n.title + ' 返修记录', cause: '打回分类：' + cat, fix: note });
    var staleList = wasPassed ? markDownstreamStale(n.id, '上游「' + n.title + '」被打回重做') : [];
    renderNodes(); renderSelectionBar(); renderSidebar(); save();
    if (editingNodeId === n.id) openEditPanel(n.id);
    if (genNodeId === n.id) renderGenPanel();
    toast('已打回（' + cat + '：' + VS.REJECT_CATS[cat] + '）' +
      (staleList.length ? '；下游 ' + staleList.length + ' 个已标过期' : ''));
  }
  /* 导出任务包（单节点或全集视频）：素材本体进 zip，锁定/报错跳过并列清单 */
  function blobToDataUrl(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('fetch ' + r.status);
      return r.blob();
    }).then(function (b) {
      return new Promise(function (res, rej) {
        var rd = new FileReader();
        rd.onload = function () { res(String(rd.result)); };
        rd.onerror = function () { rej(new Error('读取素材失败')); };
        rd.readAsDataURL(b);
      });
    });
  }
  function persistBlobValue(v) {
    if (typeof v === 'string' && v.indexOf('blob:') === 0) {
      return blobToDataUrl(v).catch(function () { return v; });
    }
    return Promise.resolve(v);
  }
  /* 把每个输入解析成本体 dataURL：blob/http 抓取转本体（失败留原值由校验拦截），
   * idb: 引用从 IndexedDB 取本体，首/尾槽来自视频节点时抽正式尾帧图（不把视频塞进图片槽） */
  function resolveInputValues(inputs, forNode) {
    var jobs = inputs.map(function (i) {
      var v = String(i.value || '');
      var fromN = nodeById(i.fromId);
      var isFrameSlot = i.role === '首帧' || i.role === '尾帧';
      if (isFrameSlot && fromN && (fromN.type === 'video' || fromN.type === 'compose') &&
          v.indexOf('data:image') !== 0) {
        return new Promise(function (res) {
          extractFrameDataUrl(fromN, 'last', function (dataUrl) {
            if (dataUrl) { i.resolvedValue = dataUrl; i.hasOutput = true; }
            res();
          });
        });
      }
      if (v.indexOf('idb:') === 0) {
        return idbGet(v.slice(4)).then(function (val) {
          if (val) { i.resolvedValue = val; i.hasOutput = true; }
        });
      }
      if (v.indexOf('blob:') === 0 || /^https?:\/\//.test(v)) {
        return blobToDataUrl(v).then(function (dataUrl) {
          i.resolvedValue = dataUrl; i.hasOutput = true;
        }).catch(function () { /* 留 http/blob 原值，校验层拦截报假素材 */ });
      }
      return Promise.resolve();
    });
    return Promise.all(jobs);
  }
  function resolveBlobValues(inputs) { return resolveInputValues(inputs); }
  function preparedForNode(n) {
    var inputs = incomingInputs(n.id);
    /* 旧数据 @引用素材库素材没建边时，导出带本体（新引用已建边，见 insertGenRef） */
    var g0 = genCfg(n);
    (g0.refs || []).forEach(function (r) {
      if (r.kind !== 'asset') return;
      if (inputs.some(function (i) { return i.fromId === r.id; })) return;
      var asset = (proj().assets || []).filter(function (a) { return a.id === r.id; })[0];
      if (asset && !asset.preview) {
        inputs.push({ edgeId: 'asset-' + asset.id, fromId: asset.id, fromTitle: asset.name,
          fromType: 'upload', role: '参考图', order: 90, refUse: '', trim: null,
          kind: asset.kind, hasOutput: !!asset.value, value: asset.value || '' });
      }
    });
    return resolveInputValues(inputs, n).then(function () {
      var g = genCfg(n);
      var slots = VS.deriveSlots(inputs);
      var dep = upstreamDependency(n);
      var v = VS.validateGen({ gen: g, slots: slots, forExport: true,
        lockedBy: dep && dep.upstream.evalStatus !== 'passed' ? dep.upstream.title : null,
        stale: n.evalStatus === 'stale' });
      var converted = VS.convertPrompt({ gen: g, prompt: n.prompt, effective: v.effective,
        mode: v.mode, effectiveDuration: v.effectiveDuration, effectiveRatio: v.effectiveRatio,
        styleContract: proj().styleContract || '',
        styleFrag: ['style', 'color', 'comp'].map(function (k) { return g[k] && g[k].frag; }).filter(Boolean).join('；') });
      var snapTake = activeTake(n);
      return { node: n, gen: g, validation: v, converted: converted,
        dependsOn: dep ? [dep.upstream.id] : [],
        useUpstreamTail: !!(dep && dep.viaTailId),
        snapshotId: snapTake && snapTake.snapshotId ? snapTake.snapshotId : null };
    });
  }
  function exportTaskPackage(nodes, kindLabel) {
    if (!VS) return toast('video-spec 未加载');
    var vids = (nodes || []).filter(function (n) { return n.type === 'video'; });
    if (!vids.length) return toast('没有视频节点可导出');
    /* 依赖上游不在包内时一并带上（depends_on 须在 jobs 内） */
    var set = {};
    vids.forEach(function (n) { set[n.id] = n; });
    var passedUpstream = [];
    var grew = true;
    while (grew) {
      grew = false;
      Object.keys(set).forEach(function (id) {
        var dep = upstreamDependency(set[id]);
        if (dep && !set[dep.upstream.id]) {
          if (dep.upstream.evalStatus === 'passed') {
            /* 已通过上游不重跑：只带尾帧作下游首帧（prepared 时抽正式尾帧） */
            if (passedUpstream.indexOf(dep.upstream.title) < 0) passedUpstream.push(dep.upstream.title);
          } else { set[dep.upstream.id] = dep.upstream; grew = true; }
        }
      });
    }
    var all = Object.keys(set).map(function (id) { return set[id]; });
    Promise.all(all.map(preparedForNode)).then(function (prepared) {
      var degradations = [];
      prepared.forEach(function (p) {
        if (p.validation.ok) p.validation.degradations.forEach(function (d) {
          if (!d.acked) degradations.push('「' + p.node.title + '」' + d.text);
        });
      });
      if (degradations.length && !window.confirm('以下降级需确认（不静默降级，确认后写入任务包 degradations）：\n· ' +
        degradations.join('\n· ') + '\n\n确认导出？')) return toast('已取消导出，先处理降级项');
      var pkg = VS.buildTaskPackage(prepared, { kind: kindLabel || 'generic',
        project: proj().name, episode: ep().name });
      if (!pkg.jobs.length) {
        return toast('没有可导出任务（全部锁定/报错）：' +
          pkg.skipped.map(function (x) { return x.title + '（' + x.reason + '）'; }).join('；'));
      }
      prepared.forEach(function (p) {
        if (p._rev) { p.gen.lastExportRev = p._rev; p.gen.lastExportHash = p._rev; p.node.evalStatus =
          p.node.evalStatus === 'passed' ? 'passed' : 'queued'; p.node.badge = '已导出任务包'; }
      });
      var zip = VS.zipStore(pkg.files);
      var blob = new Blob([zip], { type: 'application/zip' });
      var u = URL.createObjectURL(blob);
      downloadUrl(u, safeFileName(proj().name) + '-任务包-' + pkg.jobs.length + '条.zip');
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      renderNodes(); save();
      toast('已导出任务包 ' + pkg.jobs.length + ' 条（含素材本体 ' +
        pkg.manifest.assets.length + ' 个' +
        (passedUpstream.length ? '；已通过上游不重跑（只带尾帧）：' + passedUpstream.join('、') : '') +
        (pkg.skipped.length ? '；跳过 ' + pkg.skipped.length + ' 个：' +
          pkg.skipped.map(function (x) { return x.title; }).join('、') : '') + '）');
    }).catch(function (e) { toast('导出失败：' + (e && e.message || e)); });
  }
  /* 导入 results 回包：按 id/rev/hash 匹配，变了标 stale，回填默认 review 绝不直达 passed */
  function importResultsPackage(file) {
    if (!VS || !file) return;
    file.arrayBuffer().then(function (buf) {
      return VS.parseResultsPackageAsync(new Uint8Array(buf), file.name);
    }).then(function (results) {
      var done = [], stale = [], missing = [];
      results.forEach(function (r) {
        var n = nodeById(r.id);
        if (!n) { missing.push(r.id); return; }
        var g = genCfg(n);
        var revMismatch = (r.rev && g.lastExportRev && r.rev !== g.lastExportRev) ||
          (r.hash && g.lastExportHash && r.hash !== g.lastExportHash);
        var cap = VS.caps(g.model);
        r.expectedDuration = g.durationSec;
        var mc = VS.machineCheckTake(r, cap);
        var take = addTake(n, {
          model: g.model, mode: validateNode(n) ? validateNode(n).mode : g.mode,
          promptSnapshot: n.prompt, seed: r.seed,
          params: { durationSec: g.durationSec, ratio: g.ratio, resTier: g.resTier },
          inputRefs: incomingInputs(n.id).map(function (i) {
            return { role: i.role, label: i.fromTitle, fromId: i.fromId }; }),
          outputVideo: r.output, tailFrameDataUrl: r.tailFrame,
          status: revMismatch ? 'stale' : (mc.ok && r.status !== 'failed' ? 'review' : 'rejected'),
          rejectCat: mc.ok ? null : 'machine',
          machineCheck: mc, snapshotId: r.snapshotId, rev: r.rev, hash: r.hash,
          staleInput: !!revMismatch, note: r.note || ''
        });
        if (revMismatch) {
          n.evalStatus = 'stale'; n.badge = '回包已过期';
          stale.push(n.title);
        } else if (!mc.ok) {
          n.evalStatus = 'rejected'; n.badge = '机器预检不过';
          done.push(n.title + '（机器预检不过）');
        } else {
          if (n.evalStatus !== 'passed' && r.output) {
            n.output = { kind: 'video', value: r.output };
            if (r.tailFrame) n.outputImage = r.tailFrame;
          }
          n.evalStatus = 'review'; n.badge = '待验收';
          done.push(n.title);
        }
        if (r.tailFrame) {
          proj().assets.unshift({ id: uid('a'), kind: 'image', isTail: true,
            name: n.title + ' 尾帧（回包）', from: ep().name, epName: ep().name,
            ph: 'ph-tail', value: r.tailFrame, createdAt: Date.now(),
            fromNodeId: n.id, fromTakeId: take.id, preview: revMismatch || !mc.ok });
        }
      });
      renderNodes(); renderEdges(); renderSidebar(); save();
      toast('回包导入：回填 ' + done.length + ' 个待验收' +
        (stale.length ? '；过期 ' + stale.length + ' 个（rev/hash 已变）：' + stale.join('、') : '') +
        (missing.length ? '；找不到节点 ' + missing.join('、') : ''));
    }).catch(function (e) { toast('回包导入失败：' + (e && e.message || e)); });
  }
  /* 批次4：时长超限拆段建链（确认才建，尾帧接力预连，下游锁定等验收） */
  function splitNodeByDuration(n) {
    if (!VS || !n || n.type !== 'video') return;
    var g = genCfg(n), cap = VS.caps(g.model);
    var split = VS.splitSuggestion(g.durationSec, cap);
    if (!split) return toast('时长 ' + g.durationSec + 's 在 ' + cap.name + ' 上限内，无需拆段');
    if (!window.confirm('拆段建议：' + g.durationSec + 's → ' + split.count + ' 段（' +
      split.segments.join('+') + 's），建接力链（尾帧预连、未验收下游锁定）。确认拆？')) return;
    pushHistory();
    var prev = n;
    g.durationSec = split.segments[0]; g.duration = split.segments[0] + 's';
    n.badge = '拆段 1/' + split.count;
    for (var i = 1; i < split.count; i++) {
      var seg = makeNode('video', n.x + i * (n.w + 150), n.y + 40,
        n.title + ' · 段' + (i + 1) + '/' + split.count,
        '承接上一段尾帧继续：' + (n.prompt || ''),
        { badge: '拆段 ' + (i + 1) + '/' + split.count, config: { ph: 'ph-vid', pill: split.segments[i] + 's' } });
      seg.config.gen = JSON.parse(JSON.stringify(g));
      seg.config.gen.durationSec = split.segments[i];
      seg.config.gen.duration = split.segments[i] + 's';
      seg.config.gen.dependsOnNodeId = prev.id;
      seg.config.gen.linkMode = 'tail';
      ep().nodes.push(seg);
      var tailImg = makeNode('image', seg.x - 130, seg.y + 60, '尾帧 · 段' + i,
        '上一段通过后抽正式尾帧作本段首帧（当前占位，下游锁定）。',
        { badge: '等上游验收', config: { ph: 'ph-tail', pill: '★ 尾帧→首帧', isTail: true,
          fromNodeId: prev.id, previewTail: true } });
      tailImg.w = 150; tailImg.h = 110;
      ep().nodes.push(tailImg);
      ep().edges.push(makeEdge(prev.id, 'out', tailImg.id, 'in', '提取尾帧', 'edge-cross'));
      var fe = makeEdge(tailImg.id, 'out', seg.id, 'in', '首帧', 'edge-image'); fe.order = 0;
      ep().edges.push(fe);
      prev = seg;
    }
    selectedNodeId = n.id;
    renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); save();
    toast('已拆 ' + split.count + ' 段接力链，下游等上游验收解锁');
  }
  /* 换新尾帧：上游新版通过后，下游一键重连新尾帧并回 draft */
  function refreshTailForNode(n) {
    var dep = upstreamDependency(n);
    if (!dep) return toast('本节点没有上游尾帧依赖');
    if (dep.upstream.evalStatus !== 'passed') return toast('上游还没通过，不能换正式尾帧');
    extractFrameDataUrl(dep.upstream, 'last', function (dataUrl) {
      if (!dataUrl) return toast('上游抽不到尾帧（无视频成品）');
      pushHistory();
      var tailNode = dep.viaTailId ? nodeById(dep.viaTailId) : null;
      var t = activeTake(dep.upstream);
      if (tailNode) {
        tailNode.output = { kind: 'image', value: dataUrl };
        tailNode.outputImage = dataUrl;
        tailNode.config.previewTail = false;
        tailNode.config.fromTakeId = t ? t.id : null;
        tailNode.badge = '正式尾帧';
        tailNode.evalStatus = 'passed';
      } else {
        tailNode = makeNode('image', n.x - 190, n.y, '尾帧 · ' + dep.upstream.title,
          '上游已通过版正式尾帧。', { badge: '正式尾帧', evalStatus: 'passed',
            output: { kind: 'image', value: dataUrl }, outputImage: dataUrl,
            config: { ph: 'ph-tail', pill: '★ 尾帧→首帧', isTail: true,
              fromNodeId: dep.upstream.id, fromTakeId: t ? t.id : null } });
        ep().nodes.push(tailNode);
        var fe = makeEdge(tailNode.id, 'out', n.id, 'in', '首帧', 'edge-image'); fe.order = 0;
        ep().edges.push(fe);
      }
      n.evalStatus = 'draft'; n.badge = '已换新尾帧';
      var g = genCfg(n); g.staleReason = null;
      renderNodes(); renderEdges(); renderSelectionBar(); save();
      toast('已换新尾帧，下游回草稿可重新生成');
    });
  }

  /* ================= IndexedDB 媒体本体库 =================
   * localStorage 只存结构+idb:引用，媒体本体（dataURL）迁 IndexedDB，
   * 真实视频不再撑爆 5MB 配额；旧数据首次保存自动迁移不丢。
   * blob: 产物在入节点前转 dataURL（见 runNode/runCompose），不持久化 blob 地址。 */
  var idbPromise = null;
  function idbOpen() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (res) {
      try {
        if (!window.indexedDB) return res(null);
        var rq = indexedDB.open('muse-canvas-media-v1', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('media'); };
        rq.onsuccess = function () { res(rq.result); };
        rq.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
    return idbPromise;
  }
  function idbPut(key, val) {
    return idbOpen().then(function (db) {
      if (!db) return false;
      return new Promise(function (res) {
        try {
          var tx = db.transaction('media', 'readwrite');
          tx.objectStore('media').put(val, key);
          tx.oncomplete = function () { res(true); };
          tx.onerror = function () { res(false); };
        } catch (e) { res(false); }
      });
    });
  }
  function idbGet(key) {
    return idbOpen().then(function (db) {
      if (!db) return null;
      return new Promise(function (res) {
        try {
          var rq = db.transaction('media', 'readonly').objectStore('media').get(key);
          rq.onsuccess = function () { res(rq.result || null); };
          rq.onerror = function () { res(null); };
        } catch (e) { res(null); }
      });
    });
  }
  function mediaKey(v) {
    var mid = Math.floor(v.length / 2);
    var sample = v.length + '|' + v.slice(0, 65536) + v.slice(mid, mid + 65536) + v.slice(-65536);
    var h1 = 2166136261, h2 = 5381;
    for (var i = 0; i < sample.length; i++) {
      var c = sample.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 16777619);
      h2 = ((h2 << 5) + h2 + c) | 0;
    }
    return 'm' + (h1 >>> 0).toString(16) + '-' + (h2 >>> 0).toString(16) + '-' + v.length;
  }
  function isMediaDataUrl(v) {
    return typeof v === 'string' && v.length > 30000 && /^data:(image|video|audio)\//.test(v);
  }
  /* 克隆对象里的大媒体换成 idb:引用，返回待入库清单（不改内存原对象） */
  function externalizeMedia(root) {
    var puts = [], seen = {};
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (isMediaDataUrl(v)) {
          var key = mediaKey(v);
          if (!seen[key]) { seen[key] = true; puts.push([key, v]); }
          o[k] = 'idb:' + key;
        } else if (v && typeof v === 'object') walk(v);
      });
    })(root);
    return puts;
  }
  /* idb:引用回填本体；本体找不到标 mediaLost（节点显示「本体已丢」） */
  function hydrateMediaIn(root) {
    var jobs = [];
    (function walk(o, parent, key) {
      if (typeof o === 'string' && o.indexOf('idb:') === 0 && parent) {
        jobs.push(idbGet(o.slice(4)).then(function (val) {
          if (val) parent[key] = val;
          else { parent[key] = null; parent.mediaLost = true; }
        }));
        return;
      }
      if (!o || typeof o !== 'object') return;
      Object.keys(o).forEach(function (k) { walk(o[k], o, k); });
    })(root, null, null);
    return Promise.all(jobs);
  }
  function markMediaLostBadges() {
    state.projects.forEach(function (pr) {
      (pr.episodes || []).forEach(function (e) {
        (e.nodes || []).forEach(function (n) {
          if (n.mediaLost || (n.output && n.output.mediaLost)) n.badge = '本体已丢·需重新生成/上传';
        });
      });
      (pr.assets || []).forEach(function (a) { if (a.mediaLost) a.name = a.name + '（本体已丢）'; });
    });
  }

  var saveTimer = null;
  function save() {
    var el = $('saveState');
    if (el) el.textContent = '保存中…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistState, 220);
  }
  function persistState() {
    var el = $('saveState');
    var clone;
    try { clone = JSON.parse(JSON.stringify(state)); } catch (e) { return; }
    var puts = externalizeMedia(clone);
    var writeSlim = function () {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(clone));
        if (el) el.textContent = puts.length ? '已保存（媒体在 IndexedDB）' : '已保存';
      } catch (e) {
        /* 配额兜底：剔除仍内嵌的超大 dataURL，剥离处标 mediaLost 保住结构 */
        try {
          (function strip(o) {
            if (!o || typeof o !== 'object') return;
            Object.keys(o).forEach(function (k) {
              var v = o[k];
              if (typeof v === 'string' && v.indexOf('data:') === 0 && v.length > 300000) {
                o[k] = ''; o.mediaLost = true;
              } else strip(v);
            });
          })(clone);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(clone));
          if (el) el.textContent = '已保存（大媒体未入库）';
          toast('本地存储已满：项目结构已保存，超大媒体未入库并已标注，请及时下载成品备份');
        } catch (e2) { if (el) el.textContent = '空间已满'; toast('本地存储已满，请删除大文件素材'); }
      }
    };
    if (puts.length) {
      Promise.all(puts.map(function (kv) { return idbPut(kv[0], kv[1]); })).then(function (results) {
        if (results.some(function (r) { return !r; })) {
          /* IndexedDB 不可用：回退旧行为内嵌 localStorage，绝不写指向不存在本体的引用 */
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            if (el) el.textContent = '已保存';
          } catch (e) { writeSlim(); }
        } else writeSlim();
      });
    } else writeSlim();
  }
  function historySnapshot() {
    var clone = JSON.parse(JSON.stringify(state.projects));
    var puts = externalizeMedia(clone);
    puts.forEach(function (kv) { idbPut(kv[0], kv[1]); });
    return JSON.stringify(clone);
  }
  function pushHistory() {
    undoStack.push(historySnapshot());
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
    updateUndoBtns();
  }
  function undo() {
    if (!undoStack.length) return toast('没有可撤销操作');
    redoStack.push(historySnapshot());
    state.projects = JSON.parse(undoStack.pop()); migrateState(state);
    renderWorkspace();
    hydrateMediaIn(state.projects).then(function () { markMediaLostBadges(); renderWorkspace(); save(); });
    toast('已撤销');
  }
  function redo() {
    if (!redoStack.length) return toast('没有可重做操作');
    undoStack.push(historySnapshot());
    state.projects = JSON.parse(redoStack.pop()); migrateState(state);
    renderWorkspace();
    hydrateMediaIn(state.projects).then(function () { markMediaLostBadges(); renderWorkspace(); save(); });
    toast('已重做');
  }
  function updateUndoBtns() {
    if ($('undoBtn')) $('undoBtn').disabled = !undoStack.length;
    if ($('redoBtn')) $('redoBtn').disabled = !redoStack.length;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, Math.min(2400, 1400 + msg.length * 28));
  }

  /* ================= 主题 ================= */
  function applyTheme() {
    if (!THEMES.some(function (t) { return t.id === state.theme; })) state.theme = resolveTheme();
    document.documentElement.setAttribute('data-theme', state.theme);
    var ic = icon(state.theme === 'warm-night' ? 'sun' : (state.theme === 'warm' ? 'leaf' : 'moon'));
    var tip = '当前主题：' + themeName(state.theme) + '（点击循环：黑白经典 / 暖纸 / 暖夜护眼）';
    if ($('themeBtn')) { $('themeBtn').innerHTML = ic; $('themeBtn').title = tip; }
    if ($('homeThemeBtn')) { $('homeThemeBtn').innerHTML = ic; $('homeThemeBtn').title = tip; }
  }
  function setTheme(id, manual) {
    if (!THEMES.some(function (t) { return t.id === id; })) return;
    state.theme = id;
    if (manual) { try { localStorage.setItem(THEME_KEY, id); } catch (e) {} }
    applyTheme(); drawMinimap(); save();
  }
  function toggleTheme() {
    var idx = THEMES.map(function (t) { return t.id; }).indexOf(state.theme);
    var next = THEMES[(idx + 1) % THEMES.length].id;
    setTheme(next, true);
    toast('已切换「' + themeName(next) + '」主题（已记住你的选择）');
  }

  /* ================= 视图切换 ================= */
  function showView(mode) {
    state.viewMode = mode;
    $('homeView').hidden = mode !== 'home';
    $('workspaceView').hidden = mode === 'home';
    if (mode === 'home') {
      renderHome();
    } else {
      $('canvasWrap').hidden = mode !== 'canvas';
      $('assetsView').hidden = mode !== 'assets';
      renderWorkspace();
      if (mode === 'canvas') setTimeout(fitAll, 30);
    }
    save();
  }

  /* ================= 项目空间首页 (W01 / M01) ================= */
  function renderHome() {
    var totalEps = state.projects.reduce(function (s, p) { return s + p.episodes.length; }, 0);
    var totalAssets = state.projects.reduce(function (s, p) { return s + (p.assets || []).length; }, 0);
    $('homeStats').innerHTML =
      '<div class="stat-pill"><strong>' + state.projects.length + '</strong><span>项目空间</span></div>' +
      '<div class="stat-pill"><strong>' + totalEps + '</strong><span>分集画布</span></div>' +
      '<div class="stat-pill"><strong>' + totalAssets + '</strong><span>共享素材</span></div>' +
      '<div class="stat-pill"><strong>' + state.lessons.length + '</strong><span>避坑经验</span></div>';

    var grid = $('projectGrid');
    grid.innerHTML = '';
    state.projects.forEach(function (p) {
      var tails = (p.assets || []).filter(function (a) { return a.isTail; }).length;
      var card = document.createElement('article');
      card.className = 'proj-card';
      card.innerHTML =
        '<div class="proj-cover' + (p.track === 'art' ? ' art' : '') + '">' +
          '<div class="proj-cover-orb"></div>' +
          '<div class="proj-cover-top">' +
            '<span class="proj-tag">' + (p.track === 'art' ? '轨道 B · 艺术风景' : '轨道 A · 故事/武打') + '</span>' +
            '<span class="proj-tag">' + esc(p.ratio || '16:9') + '</span>' +
          '</div>' +
          '<div class="proj-cover-title">' + esc(p.name) + '</div>' +
        '</div>' +
        '<div class="proj-body">' +
          '<div class="proj-desc">' + esc(p.styleContract || '待锁定风格契约 · 点击进入分集画布开始创作') + '</div>' +
          '<div class="proj-meta-row">' +
            '<span class="proj-meta-chip">' + p.episodes.length + ' 集画布</span>' +
            '<span class="proj-meta-chip">' + (p.assets || []).length + ' 共享素材</span>' +
            (tails ? '<span class="proj-meta-chip">★ ' + tails + ' 跨集尾帧</span>' : '') +
          '</div>' +
          '<div class="proj-actions">' +
            '<button class="btn btn-brand" data-enter="' + esc(p.id) + '">进入画布 →</button>' +
            '<button class="btn btn-ghost" data-assets="' + esc(p.id) + '">素材库</button>' +
            '<button class="btn btn-ghost" data-rename-proj="' + esc(p.id) + '" title="改名">改名</button>' +
            '<button class="btn btn-ghost danger" data-del-proj="' + esc(p.id) + '" title="删除项目">删除</button>' +
          '</div>' +
        '</div>';
      grid.appendChild(card);
    });

    var addCard = document.createElement('button');
    addCard.type = 'button';
    addCard.className = 'proj-card proj-card-add';
    addCard.innerHTML = icon('plus') + '<span>新建项目空间</span>';
    addCard.onclick = openNewProjectModal;
    grid.appendChild(addCard);

    grid.querySelectorAll('[data-enter]').forEach(function (b) {
      b.onclick = function () { state.activeProjectId = b.getAttribute('data-enter'); showView('canvas'); };
    });
    grid.querySelectorAll('[data-assets]').forEach(function (b) {
      b.onclick = function () { state.activeProjectId = b.getAttribute('data-assets'); showView('assets'); };
    });
    grid.querySelectorAll('[data-rename-proj]').forEach(function (b) {
      b.onclick = function () {
        var pr = state.projects.filter(function (x) { return x.id === b.getAttribute('data-rename-proj'); })[0];
        if (!pr) return;
        var name = window.prompt('项目改名：', pr.name);
        if (name && name.trim()) { pr.name = name.trim(); renderHome(); save(); toast('已改名「' + pr.name + '」'); }
      };
    });
    grid.querySelectorAll('[data-del-proj]').forEach(function (b) {
      b.onclick = function () {
        var pr = state.projects.filter(function (x) { return x.id === b.getAttribute('data-del-proj'); })[0];
        if (!pr) return;
        if (state.projects.length <= 1) return toast('至少保留一个项目');
        if (!window.confirm('删除项目「' + pr.name + '」及其全部分集/素材？此操作可撤销（Ctrl+Z）。')) return;
        pushHistory();
        state.projects = state.projects.filter(function (x) { return x.id !== pr.id; });
        if (state.activeProjectId === pr.id) state.activeProjectId = state.projects[0].id;
        renderHome(); save(); toast('已删除项目「' + pr.name + '」');
      };
    });
    hydrateIcons(grid);
  }

  /* 新建项目弹窗 (W02) */
  var newProjTrack = 'story';
  function openNewProjectModal() {
    $('newProjName').value = ''; $('newProjStyle').value = '';
    newProjTrack = 'story';
    $('newProjTrackPicker').querySelectorAll('.track-card').forEach(function (c) {
      c.classList.toggle('active', c.getAttribute('data-track') === 'story');
    });
    $('newProjectModal').hidden = false;
    setTimeout(function () { $('newProjName').focus(); }, 60);
  }
  function closeNewProjectModal() { $('newProjectModal').hidden = true; }
  function confirmNewProject() {
    var name = $('newProjName').value.trim() || '未命名项目';
    var ratio = $('newProjRatio').value;
    var style = $('newProjStyle').value.trim() || (newProjTrack === 'art' ? '自然电影感空镜，统一光影色温，无字幕无水印。' : '统一写实电影质感，角色三视图锁定，无字幕无水印。');
    var e1 = {
      id: uid('ep'), name: '第 1 集 · 开篇', sub: newProjTrack === 'art' ? '轨道 B · 意境' : '轨道 A · 故事',
      nodes: [
        makeNode('text', 80, 140, newProjTrack === 'art' ? '六段式光影提示词' : '第 1 集剧本/创意', newProjTrack === 'art' ? '【主体】…【光影】…【景别】…【运镜】…【节奏】5s【约束】无字幕无水印。' : '先锁定谁要什么、谁挡着、本集转折与尾帧状态。'),
        makeNode('director', 440, 140, '3D 导演台 · 走位预演', '4 档中性素体 · 导出构图图/运镜参考视频', { config: { ph: 'ph-dir' } })
      ],
      edges: []
    };
    var p = { id: uid('proj'), name: name, track: newProjTrack, ratio: ratio, styleContract: style, episodes: [e1], activeEpisodeId: e1.id, assets: [] };
    pushHistory();
    state.projects.unshift(p);
    state.activeProjectId = p.id;
    closeNewProjectModal();
    showView('canvas');
    toast('已创建「' + name + '」并锁定 ' + ratio);
  }

  /* ================= 工作台渲染 ================= */
  function renderWorkspace() {
    var p = proj(), e = ep();
    $('crumbProject').textContent = p.name;
    $('crumbEpisodeBtn').textContent = e.name;
    $('sidebarProjName').textContent = p.name;
    $('sidebarProjMeta').textContent = '返回项目空间 · ' + (p.ratio || '16:9');
    $('assetsTopCount').textContent = (p.assets || []).length;
    renderSidebar();
    updateUndoBtns();
    if (state.viewMode === 'canvas') {
      renderNodes(); renderEdges(); applyTransform(); drawMinimap(); renderSelectionBar();
    } else if (state.viewMode === 'assets') {
      renderAssetsView();
    }
  }

  function renderSidebar() {
    var p = proj(), activeEp = ep();
    var list = $('episodeList'); list.innerHTML = '';
    p.episodes.forEach(function (item) {
      var b = document.createElement('div');
      b.className = 'ep-item' + (item.id === activeEp.id ? ' active' : '');
      b.setAttribute('role', 'button'); b.tabIndex = 0;
      b.innerHTML = icon('film') + '<div class="ep-item-text"><span class="ep-item-title">' + esc(item.name) +
        '</span><span class="ep-item-sub">' + item.nodes.length + ' 节点 · ' + esc(item.sub || '分集画布') + '</span></div>' +
        '<button type="button" class="ep-op" data-ep-rename="' + esc(item.id) + '" title="改名" aria-label="分集改名">' + icon('pencil') + '</button>' +
        '<button type="button" class="ep-op danger" data-ep-del="' + esc(item.id) + '" title="删除分集" aria-label="删除分集">' + icon('trash') + '</button>';
      b.onclick = function (e) {
        if (e.target.closest('[data-ep-rename],[data-ep-del]')) return;
        p.activeEpisodeId = item.id; selectedNodeId = null; selectedEdgeId = null; closeEditPanel();
        closeMobileDrawer();
        if (state.viewMode !== 'canvas') showView('canvas'); else { renderWorkspace(); fitAll(); }
        save();
      };
      list.appendChild(b);
    });
    list.querySelectorAll('[data-ep-rename]').forEach(function (btn) {
      btn.onclick = function () {
        var item = p.episodes.filter(function (x) { return x.id === btn.getAttribute('data-ep-rename'); })[0];
        if (!item) return;
        var name = window.prompt('分集改名：', item.name);
        if (name && name.trim()) { item.name = name.trim(); renderWorkspace(); save(); toast('已改名「' + item.name + '」'); }
      };
    });
    list.querySelectorAll('[data-ep-del]').forEach(function (btn) {
      btn.onclick = function () {
        var item = p.episodes.filter(function (x) { return x.id === btn.getAttribute('data-ep-del'); })[0];
        if (!item) return;
        if (p.episodes.length <= 1) return toast('至少保留一集');
        if (!window.confirm('删除分集「' + item.name + '」及其节点？此操作可撤销（Ctrl+Z）。')) return;
        pushHistory();
        p.episodes = p.episodes.filter(function (x) { return x.id !== item.id; });
        if (p.activeEpisodeId === item.id) p.activeEpisodeId = p.episodes[0].id;
        selectedNodeId = null; closeEditPanel(); closeGenPanel();
        renderWorkspace(); save(); toast('已删除分集「' + item.name + '」');
      };
    });

    var assets = p.assets || [];
    var imgs = assets.filter(function (a) { return a.kind === 'image'; }).length;
    var vids = assets.filter(function (a) { return a.kind === 'video'; }).length;
    var tails = assets.filter(function (a) { return a.isTail; }).length;
    $('sidebarAssetLinks').innerHTML =
      '<button class="sb-link" data-atab="all">' + icon('folder') + '<span>全部素材</span><span class="count">' + assets.length + '</span></button>' +
      '<button class="sb-link" data-atab="image">' + icon('image') + '<span>图片 / 三视图</span><span class="count">' + imgs + '</span></button>' +
      '<button class="sb-link" data-atab="tail">' + icon('camera') + '<span>跨集尾帧</span><span class="count">' + tails + '</span></button>' +
      '<button class="sb-link" data-atab="video">' + icon('video') + '<span>参考视频</span><span class="count">' + vids + '</span></button>';
    $('sidebarAssetLinks').querySelectorAll('.sb-link').forEach(function (btn) {
      btn.onclick = function () { activeAssetTab = btn.getAttribute('data-atab'); closeMobileDrawer(); showView('assets'); };
    });

    document.querySelectorAll('.sb-mini-tab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-panel') === activeSubPanel);
    });
    renderSidebarSubPanel();
    hydrateIcons($('leftPanel'));
  }

  function renderSidebarSubPanel() {
    var box = $('sidebarSubPanel');
    if (!activeSubPanel) { box.hidden = true; return; }
    box.hidden = false; box.innerHTML = '';
    if (activeSubPanel === 'nodes') {
      TYPE_ORDER.forEach(function (type) {
        var sp = NODE_TYPES[type];
        var b = document.createElement('button');
        b.className = 'sb-add-card type-' + type;
        b.innerHTML = '<span class="sb-add-ico">' + icon(sp.icon) + '</span><span class="sb-add-text"><strong>' + sp.name + '</strong><span>' + sp.desc + '</span></span>';
        b.onclick = function () { addNode(type); closeMobileDrawer(); };
        box.appendChild(b);
      });
    } else if (activeSubPanel === 'prompts') {
      state.prompts.forEach(function (pr) {
        var c = document.createElement('div'); c.className = 'mini-card';
        c.innerHTML = '<strong>' + esc(pr.title) + '</strong><p>' + esc(pr.body) + '</p><div style="margin-top:6px"><button class="mini-btn primary">加为文本节点</button></div>';
        c.querySelector('button').onclick = function () { addNode('text', { title: pr.title, prompt: pr.body }); closeMobileDrawer(); };
        box.appendChild(c);
      });
    } else if (activeSubPanel === 'tasks') {
      if (!state.tasks.length) { box.innerHTML = '<div class="muted-sm" style="padding:6px">暂无任务记录。点击节点右下角 ▶ 运行。</div>'; return; }
      var statusName = { done: '成功', failed: '失败', queued: '已派活', running: '运行中' };
      state.tasks.slice(0, 10).forEach(function (t) {
        var c = document.createElement('div'); c.className = 'mini-card';
        c.innerHTML = '<strong>' + esc(t.title) + '</strong><p><span class="task-status ' + esc(t.status) + '">' +
          esc(statusName[t.status] || t.status) + '</span> ' + esc(t.note || '') +
          (t.retryVariable ? '<br>重试变量：' + esc(t.retryVariable) : '') + '</p>' +
          (t.status === 'failed' && t.nodeId ? '<div style="margin-top:6px"><button class="mini-btn primary" data-retry="' + esc(t.id) + '">一键重试（记变量）</button></div>' : '');
        box.appendChild(c);
      });
      box.querySelectorAll('[data-retry]').forEach(function (b) {
        b.onclick = function () {
          var t = state.tasks.filter(function (x) { return x.id === b.getAttribute('data-retry'); })[0];
          if (t) retryTask(t);
        };
      });
    } else if (activeSubPanel === 'lessons') {
      state.lessons.slice(0, 4).forEach(function (l) {
        var c = document.createElement('div'); c.className = 'mini-card';
        c.innerHTML = '<strong>' + esc(l.title) + '</strong><p>' + esc(l.fix) + '</p>';
        box.appendChild(c);
      });
      var more = document.createElement('button'); more.className = 'mini-btn'; more.textContent = '在右侧打开完整经验账本 →';
      more.onclick = function () { openAssistantTab('lessons'); closeMobileDrawer(); };
      box.appendChild(more);
    }
    hydrateIcons(box);
  }

  /* ================= 无限画布视图与交互 ================= */
  var vp = $('canvasViewport'), world = $('world'), edgesSvg = $('edgesSvg'), nodesLayer = $('nodesLayer');
  function applyTransform() {
    world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')';
    var g = 24 * view.scale;
    vp.style.backgroundSize = g + 'px ' + g + 'px';
    vp.style.backgroundPosition = (view.x % g) + 'px ' + (view.y % g) + 'px';
    document.documentElement.style.setProperty('--port-scale', String(clamp(1 / view.scale, 1, 2.4)));
    document.documentElement.style.setProperty('--title-scale', String(clamp(0.85 / view.scale, 1, 3.2))); /* 占位/紧凑档标题反缩放，缩小时仍可读 */
    var pct = Math.round(view.scale * 100) + '%';
    if ($('zoomLabel')) $('zoomLabel').textContent = pct;
    if (typeof positionGenPanel === 'function') positionGenPanel();
    if (typeof updateReturnNodeBtn === 'function') updateReturnNodeBtn();
    scheduleViewportRender();
  }
  /* 性能：拖动/缩放/连线/小地图全部 rAF 合并，避免 pointermove 风暴 */
  var transformRaf = 0, edgesRaf = 0, minimapRaf = 0, minimapLast = 0, pendingTempEdge = null;
  function scheduleTransform(withMinimap) {
    if (!transformRaf) transformRaf = requestAnimationFrame(function () { transformRaf = 0; applyTransform(); });
    if (withMinimap) scheduleMinimap();
  }
  function scheduleMinimap(force) {
    var now = performance.now();
    if (!force && now - minimapLast < 90) return;
    if (!minimapRaf) minimapRaf = requestAnimationFrame(function () { minimapRaf = 0; minimapLast = performance.now(); drawMinimap(); });
  }
  function scheduleEdges(temp) {
    pendingTempEdge = temp || null;
    if (!edgesRaf) edgesRaf = requestAnimationFrame(function () { edgesRaf = 0; renderEdges(pendingTempEdge); pendingTempEdge = null; });
  }
  /* ===== 性能第一批（2026-12-23）：LOD 三档 + 视口剔除 + 连线简化 =====
     mini(<0.35) 占位卡：标题/状态/缩略图或类型色块，不建提示词/按钮/引用/video；
     compact(0.35–0.7) 紧凑卡：媒体+标题+一行提示词，无引用条/底部按钮；
     full(>=0.7) 现有完整卡。选中/生成面板/编辑中的节点始终 full 且不剔除。 */
  var LOD_MINI_MAX = 0.35, LOD_COMPACT_MAX = 0.7;
  function lodTier() { return view.scale < LOD_MINI_MAX ? 'mini' : (view.scale < LOD_COMPACT_MAX ? 'compact' : 'full'); }
  function nodeLod(n, tier) {
    if (n.id === selectedNodeId || n.id === editingNodeId || (typeof genNodeId !== 'undefined' && n.id === genNodeId)) return 'full';
    return tier || lodTier();
  }
  /* 可见世界矩形：屏幕内 + 一屏缓冲（拖动时提前建好，避免边缘闪烁） */
  function visibleWorldRect() {
    var r = vp.getBoundingClientRect();
    if (r.width < 20 || r.height < 20 || state.viewMode !== 'canvas') return null;
    var mx = r.width / view.scale, my = r.height / view.scale;
    var x0 = -view.x / view.scale, y0 = -view.y / view.scale;
    return { x0: x0 - mx, y0: y0 - my, x1: x0 + mx * 2, y1: y0 + my * 2 };
  }
  function nodeInRect(n, rect) {
    if (!rect) return true;
    return n.x + n.w > rect.x0 && n.x < rect.x1 && n.y + n.h > rect.y0 && n.y - 28 < rect.y1;
  }
  function edgeInRect(a, b, rect) {
    if (!rect) return true;
    var x0 = Math.min(a.x, b.x + b.w), x1 = Math.max(a.x + a.w, b.x);
    var y0 = Math.min(a.y, b.y), y1 = Math.max(a.y + a.h, b.y + b.h);
    return x1 > rect.x0 && x0 < rect.x1 && y1 > rect.y0 && y0 < rect.y1;
  }
  function edgeRelated(e) { return !!selectedNodeId && (e.from === selectedNodeId || e.to === selectedNodeId); }
  /* 可见集签名：拖动/缩放时只有档位或可见节点/边集合变化才重渲染，禁止每帧全量重建 */
  var lastViewportKey = '', viewportRaf = 0;
  function viewportRenderKey() {
    var rect = visibleWorldRect(), tier = lodTier();
    var nids = [], eids = [], byId = {};
    ep().nodes.forEach(function (n) {
      byId[n.id] = n;
      if (nodeInRect(n, rect) || n.id === selectedNodeId || n.id === editingNodeId || (typeof genNodeId !== 'undefined' && n.id === genNodeId)) nids.push(n.id + ':' + nodeLod(n, tier));
    });
    ep().edges.forEach(function (e) {
      var a = byId[e.from], b = byId[e.to];
      if (a && b && (edgeInRect(a, b, rect) || e.id === selectedEdgeId || edgeRelated(e))) eids.push(e.id);
    });
    return tier + '|' + (selectedNodeId || '') + '|' + (selectedEdgeId || '') + '|' + nids.join(',') + '|' + eids.join(',');
  }
  function scheduleViewportRender() {
    if (state.viewMode !== 'canvas') return;
    if (typeof drag !== 'undefined' && drag && (drag.kind === 'node' || drag.kind === 'port')) return; // 拖节点/连线中不重建，松手后补
    if (viewportRenderKey() === lastViewportKey) return;
    if (!viewportRaf) viewportRaf = requestAnimationFrame(function () {
      viewportRaf = 0;
      if (viewportRenderKey() !== lastViewportKey) { renderNodes(); renderEdges(); }
    });
  }
  /* 选中局部更新：只切换 class 与 +手柄，不全量重建节点 DOM */
  function refreshPlusHandles(el, n) {
    el.querySelectorAll('.plus-handle').forEach(function (x) { x.remove(); });
    if (n && n.id === selectedNodeId) {
      el.insertAdjacentHTML('beforeend',
        '<button type="button" class="plus-handle plus-left" data-plus="left" title="添加上游节点并连线">+</button>' +
        '<button type="button" class="plus-handle plus-right" data-plus="right" title="引用该节点生成下游">+</button>');
    }
  }
  function updateSelectionDom() {
    var tier0 = lodTier(), mismatch = false;
    nodesLayer.querySelectorAll('.node').forEach(function (el) {
      var nn = nodeById(el.getAttribute('data-node-id'));
      if (nn && el.getAttribute('data-lod') !== nodeLod(nn, tier0)) mismatch = true;
    });
    if (selectedNodeId && !nodesLayer.querySelector('[data-node-id="' + selectedNodeId + '"]')) mismatch = true;
    if (mismatch) { renderNodes(); renderEdges(); return; }
    nodesLayer.querySelectorAll('.node').forEach(function (el) {
      var id = el.getAttribute('data-node-id');
      var on = id === selectedNodeId;
      if (el.classList.contains('selected') !== on) el.classList.toggle('selected', on);
      refreshPlusHandles(el, on ? nodeById(id) : null);
    });
    edgesSvg.querySelectorAll('.edge-hit').forEach(function (hit) {
      var prev = hit.previousElementSibling;
      if (prev) prev.classList.toggle('selected', hit.getAttribute('data-edge-id') === selectedEdgeId);
    });
  }
  function updateReturnNodeBtn() {
    var btn = $('returnNodeBtn'); if (!btn) return;
    var nodes = ep().nodes;
    if (!nodes.length || state.viewMode !== 'canvas') { btn.hidden = true; return; }
    var r = vp.getBoundingClientRect();
    if (r.width < 20) { btn.hidden = true; return; }
    var anyVisible = nodes.some(function (n) {
      var l = view.x + n.x * view.scale, t = view.y + (n.y - 28) * view.scale;
      var rr = l + n.w * view.scale, bb = t + (n.h + 28) * view.scale;
      return rr > 0 && bb > 0 && l < r.width && t < r.height;
    });
    btn.hidden = anyVisible;
  }
  function screenToWorld(cx, cy) {
    var r = vp.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.scale, y: (cy - r.top - view.y) / view.scale };
  }
  function fitAll() {
    var nodes = ep().nodes;
    var r = vp.getBoundingClientRect();
    if (!nodes.length || r.width < 20) { view = { x: 40, y: 60, scale: 0.9 }; applyTransform(); drawMinimap(); return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y - 28); maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h); });
    var pad = 64;
    var sx = (r.width - pad * 2) / Math.max(100, maxX - minX);
    var sy = (r.height - pad * 2) / Math.max(100, maxY - minY);
    view.scale = clamp(Math.min(sx, sy), 0.08, 1.12); // 大项目（36节点《梁祝》）需缩到35%以下才能全景装下
    view.x = r.width / 2 - ((minX + maxX) / 2) * view.scale;
    view.y = r.height / 2 - ((minY + maxY) / 2) * view.scale - 12;
    applyTransform(); renderNodes(); renderEdges(); drawMinimap();
  }
  function zoomAt(factor, cx, cy) {
    var r = vp.getBoundingClientRect();
    var px = cx != null ? cx : r.left + r.width / 2, py = cy != null ? cy : r.top + r.height / 2;
    var before = screenToWorld(px, py);
    view.scale = clamp(view.scale * factor, 0.08, 2.5);
    view.x = px - r.left - before.x * view.scale;
    view.y = py - r.top - before.y * view.scale;
    scheduleTransform(true);
  }

  function portPos(node, port) {
    if (port === 'in') return { x: node.x, y: node.y + node.h / 2 };
    if (port === 'out-image') return { x: node.x + node.w, y: node.y + node.h * 0.36 };
    if (port === 'out-video') return { x: node.x + node.w, y: node.y + node.h * 0.64 };
    return { x: node.x + node.w, y: node.y + node.h / 2 };
  }

  function renderNodes() {
    var nodes = ep().nodes;
    $('emptyHint').hidden = nodes.length > 0;
    nodesLayer.innerHTML = '';
    var tier = lodTier(), rect = visibleWorldRect();
    nodes.forEach(function (n) {
      var lod = nodeLod(n, tier);
      /* 视口剔除：屏幕外（含一屏缓冲外）不建 DOM；选中/编辑/生成面板节点不剔除 */
      if (!nodeInRect(n, rect) && lod !== 'full') return;
      if (!nodeInRect(n, rect) && n.id !== selectedNodeId && n.id !== editingNodeId &&
          !(typeof genNodeId !== 'undefined' && n.id === genNodeId)) return;
      var sp = NODE_TYPES[n.type] || NODE_TYPES.text;
      var el = document.createElement('div');
      el.className = 'node type-' + n.type + ' lod-' + lod + (n.id === selectedNodeId ? ' selected' : '');
      el.setAttribute('data-node-id', n.id);
      el.setAttribute('data-lod', lod);
      el.style.cssText = 'left:' + n.x + 'px;top:' + n.y + 'px;width:' + n.w + 'px;height:' + n.h + 'px';

      var effSt = effectiveStatus(n);
      var badgeCls = VS && VS.STATUS[effSt] ? VS.STATUS[effSt].cls
        : (n.evalStatus === 'passed' ? 'ok' : (n.evalStatus === 'rejected' ? 'err' : 'warn'));
      if (n.config && n.config.isTail && effSt === 'draft') badgeCls = 'cross';
      var badgeTxt = runningNodes[n.id] ? '生成中'
        : (n.type === 'video' && VS ? VS.STATUS[effSt].name + (n.takes && n.takes.length ? ' · v' + n.takes.length : '')
        : (n.badge || (n.evalStatus === 'passed' ? '已通过' : (n.evalStatus === 'rejected' ? '已打回' : '点击编辑'))));
      var modelLabel = (MODEL_HINTS.filter(function (m) { return m.id === n.executor; })[0] || {}).label || 'Muse 默认';
      var isGem = n.executor === 'gemini-web';

      var incomingRefs = lod === 'full' ? ep().edges.filter(function (e) { return e.to === n.id; }) : [];
      var videoMetaHtml = '';
      if (lod === 'full' && n.type === 'video' && VS) {
        var vg = genCfg(n);
        var vslots = VS.deriveSlots(incomingRefs.map(function (e) {
          var fn2 = nodeById(e.from);
          return { role: e.role, order: e.order, fromId: e.from, fromTitle: fn2 ? fn2.title : '' };
        }));
        var vmode = vg.modeLocked && vg.mode !== 'auto' ? vg.mode : VS.inferMode(vslots);
        videoMetaHtml = '<div class="node-vmeta"><span class="vmode">' + esc(VS.modeName(vmode)) + '</span>' +
          '<span>' + esc(VS.caps(vg.model).name.replace('MiniMax ', '').replace('（内置）', '')) + '</span>' +
          '<span>' + vg.durationSec + 's · ' + esc(vg.ratio) + ' · ' + esc({ draft: '草稿', std: '标准', hero: '精选' }[vg.resTier] || vg.resTier) + '</span>' +
          (vslots.refImages.length || vslots.refVideos.length || vslots.refAudios.length
            ? '<span>参考 图' + vslots.refImages.length + '/视' + vslots.refVideos.length + '/音' + vslots.refAudios.length + '</span>' : '') +
          (effSt === 'locked' ? '<span class="vlock">等上游验收</span>' : '') +
          (effSt === 'stale' ? '<span class="vstale">已过期·换新尾帧</span>' : '') + '</div>';
      }
      var refsHtml = incomingRefs.length
        ? '<div class="node-refs">' + incomingRefs.slice(0, 3).map(function (e) {
            var fn = nodeById(e.from);
            return '<span class="node-ref">←<b>' + esc(e.role || '参考') + '</b>·' + esc(fn ? fn.title : '上游') + '</span>';
          }).join('') + (incomingRefs.length > 3 ? '<span class="node-ref">+' + (incomingRefs.length - 3) + '</span>' : '') + '</div>'
        : '';
      var inner = '';
      if (lod !== 'full') {
        /* 占位/紧凑：只用封面图（outputImage/图片输出），绝不建 video/audio 元素 */
        var thumb = safeMediaSrc(n.outputImage) ||
          (n.output && n.output.kind === 'image' ? safeMediaSrc(n.output.value) : '');
        var lodMedia = thumb
          ? '<img loading="lazy" decoding="async" src="' + esc(thumb) + '" alt="">'
          : '<div class="node-lod-block">' + icon(sp.icon) + '<span>' + esc(sp.name) + '</span></div>';
        if (lod === 'mini') {
          inner = '<div class="node-media node-lod-media">' + lodMedia + '</div>';
        } else if (n.type === 'text' || n.type === 'script' || n.type === 'audio') {
          inner = '<div class="node-prompt-box"><div class="node-prompt" style="-webkit-line-clamp:2">' +
            esc(n.prompt || sp.name + '节点') + '</div></div>';
        } else {
          inner = '<div class="node-media node-lod-media">' + lodMedia + '</div>' +
            (n.prompt ? '<div class="node-prompt" style="-webkit-line-clamp:1">' + esc(n.prompt) + '</div>' : '');
        }
      } else if (n.type === 'text' || n.type === 'script') {
        inner = '<div class="node-prompt-box"><strong>' + esc(n.title.split('·')[1] || n.title) + '</strong><div class="node-prompt">' + esc((n.output && n.output.value) || n.prompt || '双击写提示词/剧情') + '</div></div>';
      } else if (n.type === 'director') {
        var dc = n.config && n.config.director;
        var kfc = dc && dc.keyframes ? dc.keyframes.length : 0;
        var durLbl = dc && dc.duration ? dc.duration + 's' : '10s';
        var imgSrc = n.outputImage;
        var vidSrc = n.outputVideo;
        inner = '<div class="node-media">' +
          (vidSrc ? '<video preload="metadata" src="' + esc(vidSrc) + '" controls muted playsinline style="width:100%;height:100%;object-fit:cover"></video>'
            : (imgSrc ? '<img loading="lazy" decoding="async" src="' + esc(imgSrc) + '" alt="构图图">'
            : '<div class="node-media-ph ph-dir">' + icon('cube') + '<span>3D 导演台 · UE素体</span><span style="opacity:.85;font-size:11px">' + kfc + ' 关键帧 · ' + durLbl + ' (0–60s)</span></div>')) +
          '</div>';
      } else if (n.type === 'audio') {
        inner = n.output && n.output.kind === 'audio' && n.output.value
          ? '<div class="node-audio-box"><audio controls src="' + esc(safeMediaSrc(n.output.value)) + '"></audio></div>'
          : '<div class="node-prompt-box"><div class="node-prompt">' + esc(n.prompt || '点击编辑配音/音效提示词') + '</div></div>';
      } else if (n.type === 'compose') {
        var segCount = incomingRefs.filter(function (e) { return e.role === '选段'; }).length; // 音频等非选段边不算段数
        inner = '<div class="node-media">' +
          (n.output && n.output.kind === 'video' && n.output.value
            ? '<video preload="metadata" src="' + esc(safeMediaSrc(n.output.value)) + '" controls muted playsinline></video>'
            : '<div class="node-media-ph ph-compose"><span class="node-media-pill">选段合成</span>' + icon('film') +
              '<span style="font-size:11px;opacity:.9">已连入 ' + segCount + ' 段 · 按连线顺序合成</span></div>') +
          '</div>' + (n.prompt ? '<div class="node-prompt" style="-webkit-line-clamp:2">' + esc(n.prompt) + '</div>' : '');
      } else {
        var mediaHtml = '';
        if (n.output && n.output.kind === 'video' && safeMediaSrc(n.output.value)) mediaHtml = '<video preload="metadata" src="' + esc(n.output.value) + '" controls muted playsinline></video>';
        else if (safeMediaSrc(n.output && n.output.value) || safeMediaSrc(n.outputImage)) mediaHtml = '<img loading="lazy" decoding="async" src="' + esc(safeMediaSrc(n.output && n.output.value) || safeMediaSrc(n.outputImage)) + '" alt="">';
        else {
          var ph = (n.config && n.config.ph) || (n.type === 'video' ? 'ph-vid' : 'ph-img');
          var pill = (n.config && n.config.pill) || (n.type === 'video' ? '16:9 · 视频' : '16:9 · 图片');
          mediaHtml = '<div class="node-media-ph ' + ph + '"><span class="node-media-pill">' + esc(pill) + '</span>' + icon(sp.icon) +
            (n.type === 'image' ? '<span class="node-try">尝试：<button type="button" class="node-try-btn" data-act="img2img">图生图</button><button type="button" class="node-try-btn" data-act="img-hd">图片高清</button></span>' : '') +
            '</div>';
        }
        inner = '<div class="node-media">' + mediaHtml + '</div>' + videoMetaHtml +
          (n.prompt ? '<div class="node-prompt" style="-webkit-line-clamp:2">' + esc(n.prompt) + '</div>' : '');
      }

      var foot = '';
      if (lod !== 'full') { foot = ''; }
      else if (n.type === 'director') {
        foot = '<span class="executor-pill">双端口输出</span><button class="director-open-btn" data-act="director">打开导演台</button>';
      } else {
        foot = '<span class="executor-pill' + (isGem ? ' gem' : '') + '">' + esc(n.type === 'compose' ? '浏览器合成/任务单' : modelLabel) + '</span>' +
          (n.type === 'video' ? '<button class="node-link-act" data-act="tail" title="仅已通过版可抽正式尾帧">提尾帧</button><button class="node-link-act" data-act="tail-next" title="抽正式尾帧建下一镜（未通过只能预览）">接下一镜</button>' +
            (effSt === 'review' || effSt === 'rejected' || effSt === 'stale'
              ? '<button class="node-link-act pass" data-act="pass">通过</button><button class="node-link-act reject" data-act="reject">打回</button>' : '') : '') +
          '<button class="run-btn' + (runningNodes[n.id] ? ' running' : '') + '" data-act="run" title="' + (n.type === 'compose' ? '合成成片' : '运行 / 派活') + '">' + icon(runningNodes[n.id] ? 'loader' : 'play') + '</button>';
      }

      var ports = '<span class="port port-in" data-port="in" title="输入端口"></span>';
      if (n.id === selectedNodeId) {
        ports += '<button type="button" class="plus-handle plus-left" data-plus="left" title="添加上游节点并连线" aria-label="添加上游节点">' + icon('plus') + '</button>' +
                 '<button type="button" class="plus-handle plus-right" data-plus="right" title="引用该节点生成下游" aria-label="引用生成下游">' + icon('plus') + '</button>';
      }
      if (n.type === 'director') {
        ports += '<span class="port port-out-image" data-port="out-image" title="输出构图图"></span>' +
                 (lod === 'full' ? '<span class="port-label port-label-image">构图</span>' : '') +
                 '<span class="port port-out-video" data-port="out-video" title="输出参考视频"></span>' +
                 (lod === 'full' ? '<span class="port-label port-label-video">视频</span>' : '');
      } else {
        ports += '<span class="port port-out" data-port="out" title="输出端口"></span>';
      }

      el.innerHTML =
        '<div class="node-title-out"><span class="node-title-ico">' + icon(sp.icon) + '</span><span class="node-title-text">' + esc(n.title) + '</span><span class="node-badge ' + badgeCls + '">' + esc(badgeTxt) + '</span></div>' +
        '<div class="node-card"><div class="node-body">' + inner + refsHtml + '</div>' +
        (foot ? '<div class="node-foot">' + foot + '</div>' : '') + '</div>' +
        ports;
      nodesLayer.appendChild(el);
    });
    hydrateIcons(nodesLayer);
    lastViewportKey = viewportRenderKey();
  }

  function renderEdges(temp) {
    edgesSvg.innerHTML = '';
    var tier = lodTier(), rect = visibleWorldRect();
    ep().edges.forEach(function (e) {
      var a = nodeById(e.from), b = nodeById(e.to);
      if (!a || !b) return;
      var related = edgeRelated(e), isSel = e.id === selectedEdgeId;
      /* 边视口剔除：包围盒不交可见区不建；选中边/选中节点上下游始终渲染 */
      if (!edgeInRect(a, b, rect) && !isSel && !related) return;
      var p1 = portPos(a, e.fromPort), p2 = portPos(b, e.toPort);
      var dx = Math.max(54, Math.abs(p2.x - p1.x) * 0.48);
      var d = 'M' + p1.x + ',' + p1.y + ' C' + (p1.x + dx) + ',' + p1.y + ' ' + (p2.x - dx) + ',' + p2.y + ' ' + p2.x + ',' + p2.y;
      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', 'edge-path ' + (e.style || '') + (isSel ? ' selected' : '') +
        (tier === 'mini' ? ' edge-mini' : '') +
        (selectedNodeId ? (related ? ' edge-related' : ' edge-dim') : ''));
      edgesSvg.appendChild(path);
      /* 全景档不建 hit/label（选中边保留，仍可看 role）；中高缩放保持原交互 */
      if (tier === 'mini' && !isSel) return;
      var hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      hit.setAttribute('d', d); hit.setAttribute('class', 'edge-hit'); hit.setAttribute('data-edge-id', e.id);
      edgesSvg.appendChild(hit);
      if (e.role) {
        var tx = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        tx.setAttribute('x', (p1.x + p2.x) / 2); tx.setAttribute('y', (p1.y + p2.y) / 2 - 6);
        tx.setAttribute('class', 'edge-role-label'); tx.textContent = e.role;
        edgesSvg.appendChild(tx);
      }
    });
    if (temp) {
      var tp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      var dx2 = Math.max(40, Math.abs(temp.to.x - temp.from.x) * 0.45);
      tp.setAttribute('d', 'M' + temp.from.x + ',' + temp.from.y + ' C' + (temp.from.x + dx2) + ',' + temp.from.y + ' ' + (temp.to.x - dx2) + ',' + temp.to.y + ' ' + temp.to.x + ',' + temp.to.y);
      tp.setAttribute('class', 'edge-temp');
      edgesSvg.appendChild(tp);
    }
  }

  function drawMinimap() {
    var cv = $('minimap'); if (!cv) return;
    var ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    var nodes = ep().nodes; if (!nodes.length) return;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h); });
    var spanX = Math.max(600, maxX - minX + 160), spanY = Math.max(400, maxY - minY + 160);
    var sc = Math.min((w - 12) / spanX, (h - 12) / spanY);
    var ox = (w - spanX * sc) / 2 - (minX - 80) * sc, oy = (h - spanY * sc) / 2 - (minY - 80) * sc;
    var cmap = { text: '#3B82F6', image: '#16A34A', video: '#7C3AED', director: '#0891B2', audio: '#DB2777', script: '#EA580C', upload: '#D97706', compose: '#0F766E' };
    nodes.forEach(function (n) {
      ctx.fillStyle = cmap[n.type] || '#9CA3AF';
      ctx.globalAlpha = n.id === selectedNodeId ? 1 : 0.6;
      ctx.fillRect(ox + n.x * sc, oy + n.y * sc, Math.max(4, n.w * sc), Math.max(3, n.h * sc));
    });
    ctx.globalAlpha = 1;
    var vr = vp.getBoundingClientRect();
    var rx = ox + (-view.x / view.scale) * sc, ry = oy + (-view.y / view.scale) * sc;
    ctx.strokeStyle = '#F97316'; ctx.lineWidth = 1.5;
    ctx.strokeRect(rx, ry, (vr.width / view.scale) * sc, (vr.height / view.scale) * sc);
  }

  /* 节点增删改 / 连线 / 整理 */
  function addNode(type, opts) {
    opts = opts || {};
    var sp = NODE_TYPES[type] || NODE_TYPES.text;
    var r = vp.getBoundingClientRect();
    var x = opts.x != null ? opts.x : (-view.x + r.width / 2) / view.scale - sp.w / 2 + (Math.random() - 0.5) * 60;
    var y = opts.y != null ? opts.y : (-view.y + r.height / 2) / view.scale - sp.h / 2 + (Math.random() - 0.5) * 50;
    if (!opts.noHistory) pushHistory();
    var n = makeNode(type, x, y, opts.title, opts.prompt, opts.extra);
    ep().nodes.push(n); selectedNodeId = n.id;
    renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); renderSidebar(); save();
    return n;
  }
  function connect(fromId, fromPort, toId, toPort) {
    if (fromId === toId) { toast('不能连到自己'); return false; }
    var e = ep();
    if (e.edges.some(function (x) { return x.from === fromId && x.to === toId && x.fromPort === fromPort; })) {
      toast('已存在连线'); return false;
    }
    var fromN = nodeById(fromId);
    var toN = nodeById(toId);
    var role;
    if (toN && toN.type === 'video' && VS) {
      var kind = mediaKindOf(fromN, fromPort);
      var slots = slotsForNode(toN);
      var g = genCfg(toN);
      var cap = VS.caps(g.model);
      if (kind === 'audio') role = '参考音频';
      else if (kind === 'video') role = '参考视频';
      else if (kind === 'image') {
        if (fromN.config && fromN.config.previewTail) {
          toast('这是预览尾帧（上游未验收），不可连为下游首帧'); return false;
        }
        if (g.modeLocked && g.mode === 'ref') role = '参考图';
        else if (!slots.first) role = '首帧';
        else if (!slots.last && !(g.modeLocked && g.mode === 'i2v-first')) role = '尾帧';
        else if (g.modeLocked && g.mode === 'fl2v') {
          toast('首尾帧已满（模式锁定首尾帧），第 3 张图请改全参考模式'); return false;
        } else role = '参考图';
      } else role = fromN && fromN.type === 'script' ? '提示词' : '提示词';
      /* 连边即拦超限（切模型导致的超限在校验层标红保留） */
      var countOf = { '参考图': slots.refImages.length, '参考视频': slots.refVideos.length, '参考音频': slots.refAudios.length };
      var maxOf = { '参考图': cap.maxRefImages, '参考视频': cap.maxRefVideos, '参考音频': cap.maxRefAudios };
      if (countOf[role] != null && maxOf[role] != null && countOf[role] >= maxOf[role]) {
        toast(cap.name + ' ' + role + '上限 ' + maxOf[role] + '，已满；删一个或换模型'); return false;
      }
      if (role === '首帧' && slots.first) { toast('首帧已占，先删旧首帧边'); return false; }
      if (role === '尾帧' && slots.last) { toast('尾帧已占，先删旧尾帧边'); return false; }
    } else if (toN && toN.type === 'compose' && fromN && (fromN.type === 'video' || fromN.type === 'upload')) role = '选段';
    else if (fromPort === 'out-video') role = '参考视频';
    else if (fromN && fromN.type === 'script') role = '脚本';
    else if (fromN && (fromN.type === 'image' || fromN.type === 'upload')) role = toN && toN.type === 'image' ? '参考图' : '首帧';
    else if (fromN && fromN.type === 'director') role = '构图';
    else if (fromN && fromN.type === 'audio') role = '参考音频';
    else if (fromN && fromN.type === 'video') role = '参考视频';
    else role = '提示词';
    pushHistory();
    var edge = makeEdge(fromId, fromPort, toId, toPort, role,
      fromN && fromN.type === 'director' ? 'edge-director' : '');
    if (VS) {
      var sameKind = e.edges.filter(function (x) {
        return x.to === toId && VS.roleKind(x.role) === VS.roleKind(role);
      }).length;
      edge.order = sameKind;
    }
    e.edges.push(edge);
    renderEdges(); renderNodes(); save(); toast('已连线（' + role + '）');
    if (genNodeId === toId) renderGenPanel();
    return true;
  }
  function arrangeLayout() {
    var cur = ep(), nodes = cur.nodes; if (!nodes.length) return;
    pushHistory();
    var depth = {}; nodes.forEach(function (n) { depth[n.id] = 0; });
    for (var i = 0; i < nodes.length; i++) cur.edges.forEach(function (e) { if (depth[e.to] < depth[e.from] + 1) depth[e.to] = depth[e.from] + 1; });
    var cols = {}; nodes.forEach(function (n) { (cols[depth[n.id]] = cols[depth[n.id]] || []).push(n); });
    var x = 60;
    Object.keys(cols).sort(function (a, b) { return a - b; }).forEach(function (k) {
      var col = cols[k], y = 80, mw = 280;
      col.forEach(function (n) { n.x = x; n.y = y; y += n.h + 64; mw = Math.max(mw, n.w); });
      x += mw + 96;
    });
    renderNodes(); renderEdges(); fitAll(); save(); toast('已自动整理布局');
  }

  /* ================= 引用链 / 运行前检查 / 下载备份（A2 B5 B6） ================= */
  function nodeHasOutput(n) {
    return !!(n && ((n.output && n.output.value) || n.outputImage || n.outputVideo));
  }
  function incomingInputs(nodeId) {
    return ep().edges.filter(function (e) { return e.to === nodeId; }).map(function (e) {
      var fn = nodeById(e.from);
      return {
        edgeId: e.id, fromId: e.from, fromTitle: fn ? fn.title : '上游节点',
        fromType: fn ? fn.type : 'text', role: e.role || '参考',
        order: e.order, refUse: e.refUse || '', trim: e.trim || null,
        kind: fn ? mediaKindOf(fn, e.fromPort) : 'text', hasOutput: nodeHasOutput(fn),
        value: fn ? ((fn.output && fn.output.value) || fn.outputVideo || fn.outputImage || fn.prompt || '') : ''
      };
    });
  }
  function recordProvenance(n, inputs, status, executor, retryVariable) {
    n.provenance = n.provenance || [];
    n.provenance.unshift({
      time: Date.now(), status: status, executor: executor || n.executor || '',
      retryVariable: retryVariable || '',
      inputs: inputs.map(function (i) {
        return { fromId: i.fromId, fromTitle: i.fromTitle, fromType: i.fromType, role: i.role, hasOutput: !!i.hasOutput };
      })
    });
    n.provenance = n.provenance.slice(0, 5);
  }
  function checkBeforeRun(n) {
    var issues = [];
    var inputs = incomingInputs(n.id);
    if (n.type !== 'compose' && !(n.prompt || '').trim()) issues.push('提示词是空的');
    if (n.type === 'video' && VS) {
      var v = validateNode(n);
      if (v) {
        v.errors.forEach(function (x) { issues.push('【拦截】' + x); });
        v.degradations.forEach(function (d) { if (!d.acked) issues.push('【降级需确认】' + d.text); });
        if (v.mode === 't2v') issues.push('文生视频没连首帧/参考（一致性较差）');
      }
    }
    ['首帧', '尾帧'].forEach(function (role) {
      var c = inputs.filter(function (i) { return i.role === role; }).length;
      if (c > 1) issues.push('「' + role + '」角色重复连入 ' + c + ' 条，只应保留 1 条');
    });
    inputs.forEach(function (i) {
      if (['首帧', '尾帧', '参考图', '参考视频', '选段'].indexOf(i.role) >= 0 && !i.hasOutput) {
        issues.push('上游「' + i.fromTitle + '」（' + i.role + '）还没生成/上传成品');
      }
    });
    if (n.type === 'compose') {
      var segs = inputs.filter(function (i) { return i.role === '选段' && i.hasOutput; }).length;
      if (segs < 2) issues.push('合成节点可合成的视频段只有 ' + segs + ' 段（需至少 2 段有成品），将改为生成合成任务单');
    }
    return issues;
  }
  function retryTask(t) {
    var n = t.nodeId ? nodeById(t.nodeId) : null;
    if (!n) return toast('原节点不在当前分集画布，请切到对应分集再重试');
    var v = window.prompt('这次重试只改哪个变量？（记入任务与引用链，避免盲重试）',
      t.retryVariable || '改提示词一个条件');
    if (v == null) return;
    runNode(n.id, { force: true, retryVariable: v.trim() || '未注明变量' });
  }
  function downloadUrl(url, filename) {
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function safeFileName(name) {
    return String(name || '未命名').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  }
  function extOf(url, fallback) {
    var m = String(url || '').match(/^data:([^;,]+)/);
    if (m) {
      var map = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/wav': 'wav', 'audio/mpeg': 'mp3' };
      if (map[m[1]]) return map[m[1]];
    }
    var m2 = String(url || '').split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/);
    return m2 ? m2[1].toLowerCase() : fallback;
  }
  function downloadNodeOutput(n) {
    if (!n) return;
    var kind = null, value = null;
    if (n.output && n.output.value) { kind = n.output.kind; value = n.output.value; }
    else if (n.outputVideo) { kind = 'video'; value = n.outputVideo; }
    else if (n.outputImage) { kind = 'image'; value = n.outputImage; }
    if (!value) return toast('这个节点还没有成品可下载，先运行生成');
    if (kind === 'text' || (!kind && typeof value === 'string' && value.indexOf('data:') !== 0 && value.indexOf('blob:') !== 0 && value.indexOf('http') !== 0)) {
      var blob = new Blob([String(value)], { type: 'text/plain;charset=utf-8' });
      var u = URL.createObjectURL(blob);
      downloadUrl(u, safeFileName(n.title) + '.txt');
      setTimeout(function () { URL.revokeObjectURL(u); }, 3000);
      return toast('已下载文本成品');
    }
    var fb = kind === 'video' ? 'mp4' : (kind === 'audio' ? 'wav' : 'png');
    downloadUrl(value, safeFileName(n.title) + '.' + extOf(value, fb));
    toast('已开始下载成品');
  }
  function sanitizeForExport(obj, counter) {
    if (typeof obj === 'string') {
      if (obj.indexOf('blob:') === 0) { counter.n++; return null; }
      return obj;
    }
    if (Array.isArray(obj)) return obj.map(function (x) { return sanitizeForExport(x, counter); });
    if (obj && typeof obj === 'object') {
      var out = {};
      Object.keys(obj).forEach(function (k) { out[k] = sanitizeForExport(obj[k], counter); });
      return out;
    }
    return obj;
  }
  function exportProjectBackup() {
    var clone = JSON.parse(JSON.stringify(proj()));
    hydrateMediaIn(clone).then(function () {
      var blobJobs = [];
      (function walk(o) {
        if (!o || typeof o !== 'object') return;
        Object.keys(o).forEach(function (k) {
          var v = o[k];
          if (typeof v === 'string' && v.indexOf('blob:') === 0) {
            blobJobs.push(persistBlobValue(v).then(function (dataUrl) { o[k] = dataUrl; }));
          } else if (v && typeof v === 'object') walk(v);
        });
      })(clone);
      return Promise.all(blobJobs);
    }).then(function () { finishExportBackup(clone); });
  }
  function finishExportBackup(clone) {
    var counter = { n: 0 };
    var backup = {
      备份版本: 1, 类型: 'muse-infinite-canvas-project',
      导出时间: new Date().toISOString(),
      说明: '含项目/分集/节点/连线/素材引用；媒体本体（IndexedDB/blob 已转）内嵌 dataURL。转不回来的临时地址已置空并计数。大视频建议另行下载成品保存。',
      失效临时地址数: 0,
      项目: sanitizeForExport(clone, counter),
      提示词库: state.prompts, 经验账: state.lessons, 任务记录: state.tasks
    };
    backup.失效临时地址数 = counter.n;
    var text = JSON.stringify(backup, null, 2);
    var blob = new Blob([text], { type: 'application/json' });
    var u = URL.createObjectURL(blob);
    downloadUrl(u, safeFileName(proj().name) + '-项目备份.json');
    setTimeout(function () { URL.revokeObjectURL(u); }, 3000);
    var mb = (text.length / 1048576).toFixed(1);
    toast('已导出项目备份（约 ' + mb + 'MB' + (counter.n ? '，' + counter.n + ' 个临时地址已失效标注' : '') + '）' +
      (text.length > 4 * 1048576 ? '；文件较大，请妥善保存' : ''));
  }
  function importProjectBackup(file) {
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var data = JSON.parse(String(rd.result));
        var p = data && (data.项目 || data.project);
        if (!p || !Array.isArray(p.episodes) || !p.episodes.length) throw new Error('格式不对');
        pushHistory();
        var copy = JSON.parse(JSON.stringify(p));
        copy.id = uid('proj');
        copy.name = (copy.name || '导入项目') + '（导入）';
        copy.assets = copy.assets || [];
        if (!copy.episodes.some(function (e) { return e.id === copy.activeEpisodeId; })) {
          copy.activeEpisodeId = copy.episodes[0].id;
        }
        migrateState({ projects: [copy] });
        state.projects.unshift(copy);
        state.activeProjectId = copy.id;
        hydrateMediaIn(copy).then(function () { markMediaLostBadges(); renderWorkspace(); save(); });
        showView('canvas');
        toast('已导入项目「' + copy.name + '」（未覆盖现有项目）');
      } catch (e) {
        toast('导入失败：不是有效的画布项目备份 JSON');
      }
    };
    rd.readAsText(file);
  }

  /* 选中条（视频节点展示标准全套快捷操作条：保存素材 / 提首尾帧 / 提取音轨 / 分离音视频 / 截取片段 / 超分 / 替换） */
  function extractFrameDataUrl(node, which, cb) {
    var isFirst = which === 'first';
    if (node.output && node.output.kind === 'video' && node.output.value) {
      var v = document.createElement('video');
      v.crossOrigin = 'anonymous'; v.muted = true; v.playsInline = true; v.src = node.output.value;
      var done = false;
      var finish = function (url) { if (!done) { done = true; cb(url); } };
      v.onloadedmetadata = function () {
        try { v.currentTime = isFirst ? Math.min(0.05, v.duration || 0) : Math.max(0, (v.duration || 1) - 0.1); }
        catch (e) { finish(node.outputImage || null); }
      };
      v.onseeked = function () {
        try {
          /* JPEG+限宽：PNG 原尺寸帧图 dataURL 可达数 MB 且在节点/素材库多处重复存，
             会撑爆 localStorage 导致后续所有保存失败（2026-12-21 链路核验实测） */
          var vw = v.videoWidth || 1280, vh = v.videoHeight || 720;
          var sc = Math.min(1, 960 / Math.max(vw, vh));
          var c = document.createElement('canvas');
          c.width = Math.round(vw * sc); c.height = Math.round(vh * sc);
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          finish(c.toDataURL('image/jpeg', 0.85));
        } catch (err) { finish(node.outputImage || null); }
      };
      v.onerror = function () { finish(node.outputImage || null); };
      setTimeout(function () { finish(node.outputImage || null); }, 8000);
    } else {
      cb(node.outputImage || null);
    }
  }
  function extractEdgeFrame(node, which) {
    var p = proj(), curEp = ep();
    var isFirst = which === 'first';
    var formal = node.type !== 'video' || node.evalStatus === 'passed';
    if (!isFirst && !formal) {
      toast('未验收只能抽预览尾帧（带标注、不可连下游首帧）；通过后才能抽正式尾帧');
    }
    extractFrameDataUrl(node, which, function (dataUrl) {
      p.assets.unshift({
        id: uid('a'), kind: 'image', isTail: !isFirst,
        name: curEp.name.split('·')[0].trim() + ' · ' + node.title + (isFirst ? ' 首帧' : (formal ? ' 尾帧' : ' 预览尾帧')),
        from: curEp.name, epName: curEp.name, ph: isFirst ? 'ph-img' : 'ph-tail', value: dataUrl || null, createdAt: Date.now(),
        fromNodeId: node.id, fromTakeId: activeTake(node) ? activeTake(node).id : null, preview: !formal
      });
      renderWorkspace(); save();
      toast(dataUrl
        ? (isFirst ? '首帧' : '尾帧') + '已归档至「' + p.name + '」共享素材库'
        : '未抽到' + (isFirst ? '首帧' : '尾帧') + '（节点无视频成品），素材库已留占位记录');
    });
  }
  function extractTailFrame(node) { return extractEdgeFrame(node, 'last'); }

  /* A4 尾帧一键接下一镜 */
  function tailToNextShot(node) {
    var formal = node.evalStatus === 'passed';
    if (!formal) toast('上游未通过：只建预览尾帧+下一镜，下游锁定，等验收通过后换正式尾帧');
    extractFrameDataUrl(node, 'last', function (dataUrl) {
      pushHistory();
      var style = proj().styleContract || '';
      var tailImg = makeNode('image', node.x + node.w + 70, node.y, '尾帧 · ' + node.title,
        '上一镜尾帧，作为下一镜首帧严格延续人物位置、朝向、持物与光影色温。',
        { badge: formal ? '正式尾帧' : '预览尾帧·未验收', evalStatus: formal && dataUrl ? 'passed' : 'draft',
          output: { kind: dataUrl ? 'image' : null, value: dataUrl || null }, outputImage: dataUrl || null,
          config: { ph: 'ph-tail', pill: formal ? '★ 尾帧→首帧' : '预览尾帧', isTail: true,
            fromNodeId: node.id, fromTakeId: activeTake(node) ? activeTake(node).id : null,
            previewTail: !formal } });
      var nextVid = makeNode('video', tailImg.x + tailImg.w + 70, node.y, '视频 · 下一镜（承接' + node.title + '）',
        '严格延续首帧（上一镜尾帧）的人物位置、朝向、持物与光影色温，动作自然衔接无跳切。' +
        (style ? '风格契约：' + style : '') +
        (node.prompt ? '上一镜要点：' + String(node.prompt).slice(0, 160) : ''),
        { badge: formal ? '首帧已连' : '等上游验收', config: { ph: 'ph-vid', pill: '尾帧接首帧' } });
      ep().nodes.push(tailImg, nextVid);
      ep().edges.push(makeEdge(node.id, 'out', tailImg.id, 'in', '提取尾帧', 'edge-cross'));
      var fe2 = makeEdge(tailImg.id, 'out', nextVid.id, 'in', '首帧', 'edge-image'); fe2.order = 0;
      ep().edges.push(fe2);
      nextVid.config.gen = VS ? VS.migrateGen({ linkMode: 'tail', dependsOnNodeId: node.id,
        dependsViaTailId: tailImg.id, model: genCfg(node).model, ratio: genCfg(node).ratio,
        durationSec: genCfg(node).durationSec, resTier: genCfg(node).resTier }, nextVid, proj().ratio) : {};
      if (formal) tailImg.config.previewTail = false;
      if (dataUrl) {
        proj().assets.unshift({ id: uid('a'), kind: 'image', isTail: true,
          name: ep().name.split('·')[0].trim() + ' · ' + node.title + (formal ? ' 尾帧' : ' 预览尾帧'),
          from: ep().name, epName: ep().name, ph: 'ph-tail', value: dataUrl, createdAt: Date.now(),
          fromNodeId: node.id, preview: !formal });
      }
      selectedNodeId = nextVid.id;
      renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); renderSidebar(); save();
      toast(!formal ? '已建下一镜（预览尾帧，下游锁定等上游验收）' : dataUrl ? '已抽正式尾帧并建下一镜，首帧边已自动连好' : '未抽到尾帧（无视频成品），已建下一镜待补首帧');
    });
  }

  /* A3 选段合成：浏览器真合成（无音轨）/ 不行则任务单兜底，绝不假装 */
  function composeTaskSheet(node, inputs, reason) {
    var sheet = {
      任务单版本: 1, 标准规范: '视频规范 v2026-12-22（空间 shi-pin-gui-fan）+ docs/规范-画布对应表.md', 动作: 'compose', 动作说明: '选段合成成片',
      项目: proj().name, 分集: ep().name, 节点ID: node.id, 节点标题: node.title,
      提示词: node.prompt || '',
      引用链: inputs.map(function (i) { return '←' + i.role + '·' + i.fromTitle + (i.hasOutput ? '（有成品）' : '（无成品）'); }),
      合成顺序: inputs.filter(function (i) { return i.role === '选段'; })
        .map(function (i, idx) { return (idx + 1) + '. ' + i.fromTitle; }),
      生成时间: new Date().toISOString(),
      执行说明: '浏览器内未能真合成（' + reason + '）。请 Muse 用 FFmpeg 按连入顺序合成各段视频（保留音轨）为一条 MP4 后回填本节点。'
    };
    var blob = new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json' });
    var u = URL.createObjectURL(blob);
    downloadUrl(u, '合成任务单-' + safeFileName(node.title) + '.json');
    setTimeout(function () { URL.revokeObjectURL(u); }, 3000);
    return sheet;
  }
  function composeSegments(node) {
    /* 只认「选段」边，按 edge.order 排序（段序可在编辑面板上移/下移） */
    return ep().edges.filter(function (e) { return e.to === node.id && e.role === '选段'; })
      .sort(function (a, b) { return (a.order == null ? 999 : a.order) - (b.order == null ? 999 : b.order); })
      .map(function (e) {
        var fn = nodeById(e.from);
        return { edge: e, fromId: e.from, title: fn ? fn.title : '上游',
          url: fn ? ((fn.output && fn.output.kind === 'video' && fn.output.value) || fn.outputVideo || null) : null };
      });
  }
  function runCompose(node, inputs, opts) {
    opts = opts || {};
    var segList = composeSegments(node);
    var segs = segList.filter(function (x) { return x.url; });
    var missing = segList.filter(function (x) { return !x.url; });
    var audioInputs = ep().edges.filter(function (e) {
      return e.to === node.id && (e.role === '参考音频' || e.role === '音频');
    }).map(function (e) { var fn = nodeById(e.from); return fn && fn.output && fn.output.value; })
      .filter(Boolean);
    var finished = false;
    var finish = function (status, note) {
      if (finished) return; finished = true;
      delete runningNodes[node.id];
      node.badge = status === 'done' ? '成片待自检' : (status === 'queued' ? '已派任务单' : '失败·可重试');
      recordProvenance(node, inputs, status, 'compose', opts.retryVariable);
      state.tasks.unshift({ id: uid('t'), nodeId: node.id, title: node.title + ' · 选段合成',
        status: status, note: note, time: Date.now(), retryVariable: opts.retryVariable || '' });
      renderNodes(); renderSidebar(); save(); toast(note);
      if (editingNodeId === node.id) openEditPanel(node.id);
    };
    if (missing.length) {
      finish('failed', '合成失败：第 ' + missing.map(function (x) {
        return (segList.indexOf(x) + 1) + ' 段「' + x.title + '」';
      }).join('、') + ' 还没有视频成品，先生成/通过再合成（不静默跳段）');
      return;
    }
    if (segs.length < 2 || typeof MediaRecorder === 'undefined') {
      composeTaskSheet(node, segList.map(function (x) {
        return { role: '选段', fromTitle: x.title, hasOutput: !!x.url };
      }), segs.length < 2 ? '可合成段数不足 2 段' : '浏览器不支持 MediaRecorder');
      finish('queued', '已生成合成任务单交 Muse 用 FFmpeg 合成（未假装浏览器已合成）');
      return;
    }
    runningNodes[node.id] = true; node.badge = '合成中 0/' + segs.length; renderNodes();
    var canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
    var ctx = canvas.getContext('2d');
    var mime = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
      .filter(function (m) { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } })[0];
    if (!mime) {
      composeTaskSheet(node, inputs, '浏览器无可用视频编码');
      finish('queued', '已生成合成任务单交 Muse 合成（浏览器无可用编码）');
      return;
    }
    /* WebAudio 混音：各段视频音轨 + 连入的参考音频 → MediaStreamDestination → MediaRecorder */
    var audioCtx = null, audioDest = null, audioNote = '无音轨';
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        audioCtx = new AC();
        audioDest = audioCtx.createMediaStreamDestination();
        audioNote = '音轨已用 WebAudio 混入';
        audioInputs.forEach(function (url) {
          var a = document.createElement('audio');
          a.crossOrigin = 'anonymous'; a.src = url; a.loop = false;
          try {
            var src = audioCtx.createMediaElementSource(a);
            var gain = audioCtx.createGain(); gain.gain.value = 0.8;
            src.connect(gain); gain.connect(audioDest);
            a.play().catch(function () {});
          } catch (e) {}
        });
      }
    } catch (e) { audioCtx = null; audioDest = null; audioNote = '无音轨（WebAudio 不可用）'; }
    var stream = canvas.captureStream(30);
    if (audioDest) {
      audioDest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
    }
    var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 });
    var chunks = [], recFailed = false;
    rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
    rec.onerror = function () {
      recFailed = true; /* onerror 后抑制 onstop 覆盖失败结果 */
      finish('failed', '合成录制失败，可重试或改走任务单（FFmpeg 合成保留音轨）');
    };
    rec.onstop = function () {
      if (recFailed || finished) return;
      var blob = new Blob(chunks, { type: mime.split(';')[0] });
      var fmt = mime.indexOf('mp4') >= 0 ? 'MP4' : 'WebM';
      blobToDataUrl(URL.createObjectURL(blob)).then(function (dataUrl) {
        node.output = { kind: 'video', value: dataUrl }; /* 本体入 IndexedDB，不留 blob 地址 */
        node.config = node.config || {};
        node.config.composeNote = '浏览器合成 ' + segs.length + ' 段 · ' + fmt + ' · ' + audioNote +
          (audioDest ? '' : '（要保留原音轨请走任务单 FFmpeg 合成）');
        finish('done', '已真合成 ' + segs.length + ' 段成片（' + fmt + '，' + audioNote + '，刷新保留）');
      }).catch(function () {
        node.output = { kind: 'video', value: URL.createObjectURL(blob) };
        finish('done', '已合成 ' + segs.length + ' 段（临时地址，请立即下载，刷新会丢）');
      });
      if (audioCtx) { try { audioCtx.close(); } catch (e) {} }
    };
    var idx = 0;
    var failSeg = function (msg) {
      recFailed = true;
      composeTaskSheet(node, segList.map(function (x) {
        return { role: '选段', fromTitle: x.title, hasOutput: !!x.url };
      }), msg);
      try { rec.stop(); } catch (e) {}
      finish('failed', msg + '，已生成合成任务单交 Muse 用 FFmpeg 合成（未假装合成）');
    };
    var playNext = function () {
      if (finished || recFailed) return;
      if (idx >= segs.length) { try { rec.stop(); } catch (e) {} return; }
      node.badge = '合成中 ' + (idx + 1) + '/' + segs.length; renderNodes();
      var v = document.createElement('video');
      v.crossOrigin = 'anonymous'; v.playsInline = true; v.src = segs[idx].url;
      /* 有 WebAudio 时不静音（静音会让 MediaElementSource 无声），且不接扬声器防回声 */
      v.muted = !audioCtx;
      if (audioCtx) {
        try {
          var vsrc = audioCtx.createMediaElementSource(v);
          vsrc.connect(audioDest);
        } catch (e) { v.muted = true; }
      }
      var advanced = false;
      var advance = function () { if (!advanced) { advanced = true; idx++; playNext(); } };
      var segTimer = null;
      v.onloadedmetadata = function () {
        if (idx === 0 && v.videoWidth && v.videoHeight) {
          var sc = Math.min(1, 1280 / v.videoWidth, 720 / v.videoHeight);
          canvas.width = Math.max(320, Math.round(v.videoWidth * sc / 2) * 2);
          canvas.height = Math.max(180, Math.round(v.videoHeight * sc / 2) * 2);
        }
        var limitMs = Math.min(180000, ((v.duration || 10) + 8) * 1000);
        segTimer = setTimeout(function () {
          if (!advanced) failSeg('第 ' + (idx + 1) + ' 段播放超时');
        }, limitMs);
        var playP = v.play();
        if (playP && playP.catch) playP.catch(function (err) {
          /* play 失败不静默：先试静音重试（音轨丢失标注），再失败报错走任务单 */
          if (!v.muted) {
            v.muted = true;
            audioNote = '音轨丢失（浏览器拦截有声播放，已静音合成；要音轨走任务单 FFmpeg）';
            v.play().catch(function () {
              clearTimeout(segTimer);
              failSeg('第 ' + (idx + 1) + ' 段播放失败：' + (err && err.message || err));
            });
          } else {
            clearTimeout(segTimer);
            failSeg('第 ' + (idx + 1) + ' 段播放失败：' + (err && err.message || err));
          }
        });
      };
      var draw = function () {
        if (advanced || finished) return;
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        try { ctx.drawImage(v, 0, 0, canvas.width, canvas.height); } catch (e) {}
        if (!v.ended && !v.paused) requestAnimationFrame(draw);
      };
      v.onplay = draw;
      v.onended = function () { clearTimeout(segTimer); advance(); };
      v.onerror = function () {
        clearTimeout(segTimer);
        failSeg('第 ' + (idx + 1) + ' 段素材加载失败');
      };
    };
    rec.start(200);
    playNext();
  }

  function dispatchVideoAction(node, action, label) {
    var sheet = {
      任务单版本: 1,
      标准规范: '视频规范 v2026-12-22（空间 shi-pin-gui-fan）+ docs/规范-画布对应表.md',
      动作: action,
      动作说明: label,
      项目: proj().name,
      分集: ep().name,
      节点ID: node.id,
      节点标题: node.title,
      提示词: node.prompt || '',
      引用链: incomingInputs(node.id).map(function (i) { return '←' + i.role + '·' + i.fromTitle; }),
      生成时间: new Date().toISOString(),
      执行说明: action === 'upscale'
        ? '前端占位钩子：由 Muse 调用超分模型（HD/4K）处理该节点视频后回填。'
        : '由 Muse 后端调用 FFmpeg / 模型完成「' + label + '」并回填至当前画布。'
    };
    var blob = new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '视频任务单-' + action + '-' + node.title + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    state.tasks.unshift({ id: uid('t'), nodeId: node.id, title: node.title + ' · ' + label, status: 'queued', note: '已生成标准任务单交 Muse 执行', time: Date.now() });
    renderSidebar(); save();
    toast('已生成「' + label + '」标准任务单（由 Muse 调模型/FFmpeg 执行）');
  }

  /* ================= LibTV 第一批：节点下方锚定生成器 =================
     面板挂在 canvasWrap（画布变换层之外），屏幕尺寸恒定，只锚定节点位置。 */
  var genNodeId = null, genExpanded = false, genPop = null; // genPop: model|params|at|null
  var canvasRefMode = null; // { nodeId } 画布参考选择模式
  function genCfg(n) {
    n.config = n.config || {};
    if (!n.config.gen) n.config.gen = {};
    if (VS) return VS.migrateGen(n.config.gen, n, proj().ratio);
    var g = n.config.gen;
    if (!g.model) g.model = n.type === 'video' ? 'seedance-2.0' : 'seedream-5.5';
    if (!g.ratio) g.ratio = '16:9';
    if (!g.res) g.res = '2K';
    if (!g.count) g.count = 1;
    if (!g.duration) g.duration = '5s';
    if (!g.refs) g.refs = [];
    if (g.autoLink == null) g.autoLink = true;
    return g;
  }
  function genModel(n) {
    var list = GEN_MODELS[n.type] || GEN_MODELS.image;
    return list.filter(function (m) { return m.id === genCfg(n).model; })[0] || list[0];
  }
  function genParamText(n) {
    var g = genCfg(n);
    if (n.type === 'video' && VS) {
      var tierName = { draft: '草稿', std: '标准', hero: '精选' }[g.resTier] || g.resTier;
      return g.ratio + ' · ' + tierName + ' · ' + g.durationSec + 's';
    }
    return n.type === 'video' ? (g.ratio + ' · ' + g.res + ' · ' + g.duration)
      : (g.ratio + ' · ' + g.res + ' · ' + g.count + '张');
  }
  function autoLinkText(n) {
    var g = genCfg(n);
    if (!g.autoLink) return '';
    var ups = incomingInputs(n.id).filter(function (i) {
      return (i.fromType === 'text' || i.fromType === 'script') && typeof i.value === 'string' && i.value.trim();
    });
    if (!ups.length) return '';
    return '【智能引用上游】' + ups.map(function (i) {
      return '←' + i.role + '·' + i.fromTitle + '：' + i.value.trim().slice(0, 300);
    }).join('；');
  }
  function genFullPrompt(n) {
    var g = genCfg(n);
    if (n.type === 'video' && VS) {
      if (g.promptOverride && g.promptOverride[g.model]) return g.promptOverride[g.model];
      var v = validateNode(n);
      var conv = VS.convertPrompt({ gen: g, prompt: n.prompt, effective: v.effective,
        mode: v.mode, effectiveDuration: v.effectiveDuration, effectiveRatio: v.effectiveRatio,
        styleContract: proj().styleContract || '',
        styleFrag: ['style', 'color', 'comp'].map(function (k) { return g[k] && g[k].frag; }).filter(Boolean).join('；') });
      var al2 = autoLinkText(n);
      return conv.text + (al2 ? '\n' + al2 : '');
    }
    var parts = [];
    ['style', 'color', 'comp'].forEach(function (k) { if (g[k] && g[k].frag) parts.push(g[k].frag); });
    var base = (n.prompt || '').trim();
    var extra = parts.filter(function (f) { return base.indexOf(f) < 0; });
    var out = base + (extra.length ? (base ? '。' : '') + extra.join('；') + '。' : '');
    var al = autoLinkText(n);
    if (al && out.indexOf(al) < 0) out = out + (out ? '\n' : '') + al;
    return out;
  }
  function syncGenPanel(n) {
    if (n && (n.type === 'image' || n.type === 'video')) {
      if (genNodeId !== n.id) { genNodeId = n.id; genExpanded = false; genPop = null; renderGenPanel(); }
      else positionGenPanel();
    } else if (genNodeId) closeGenPanel();
  }
  function closeGenPanel() {
    if (canvasRefMode) exitCanvasRefMode(true);
    genNodeId = null; genExpanded = false; genPop = null;
    var p = $('genPanel'); if (p) { p.hidden = true; p.classList.remove('expanded'); }
    hidePlusMenu();
  }
  function positionGenPanel() {
    var panel = $('genPanel');
    if (!panel || panel.hidden || !genNodeId) return;
    var n = nodeById(genNodeId); if (!n) return;
    var wrap = $('canvasWrap'); if (!wrap) return;
    var ww = wrap.clientWidth, wh = wrap.clientHeight;
    if (genExpanded) {
      panel.style.left = '8px'; panel.style.right = '8px'; panel.style.top = '8px'; panel.style.bottom = '8px';
      panel.style.width = 'auto'; panel.style.maxHeight = (wh - 16) + 'px';
      return;
    }
    panel.style.bottom = 'auto';
    if (ww <= 768) { // 移动端底部抽屉：最高约62%屏高，上方留白可点空白关闭
      panel.style.left = '8px'; panel.style.right = '8px'; panel.style.top = 'auto';
      panel.style.bottom = 'calc(var(--dock-h) + 16px + env(safe-area-inset-bottom))'; /* 不与工具坞重叠，含安全区 */ panel.style.width = 'auto';
      panel.style.maxHeight = Math.round(wh * 0.62) + 'px';
      return;
    }
    panel.style.right = 'auto';
    var pw = Math.min(580, ww - 16);
    panel.style.width = pw + 'px';
    panel.style.maxHeight = Math.min(Math.round(wh * 0.78), 620) + 'px';
    var nodeLeft = view.x + n.x * view.scale;
    var nodeTop = view.y + (n.y - 28) * view.scale;
    var nodeBottom = view.y + (n.y + n.h) * view.scale;
    var left = clamp(nodeLeft + (n.w * view.scale) / 2 - pw / 2, 8, Math.max(8, ww - pw - 8));
    panel.style.left = left + 'px';
    var ph = panel.offsetHeight || 320;
    var top = nodeBottom + 12;
    if (top + ph > wh - 84) top = nodeTop - ph - 12; // 超出视口上翻
    panel.style.top = clamp(top, 8, Math.max(8, wh - ph - 84)) + 'px';
  }
  function genCardHtml(n, key) {
    var g = genCfg(n), sel = g[key];
    var spec = GEN_PRESETS[key];
    var bg = sel ? 'background:linear-gradient(135deg,' + sel.c1 + ',' + sel.c2 + ')' : '';
    return '<button type="button" class="gen-card' + (sel ? ' has' : '') + '" data-gen-card="' + key + '">' +
      '<span class="gen-card-thumb" style="' + bg + '">' + (sel ? '' : icon('sparkles')) + '</span>' +
      '<span class="gen-card-txt"><strong>' + spec.label + '</strong><span>' + esc(sel ? sel.name : '点击选择') + '</span></span></button>';
  }

  /* 批次1：视频节点面板（模式/首尾槽/参考条带/校验/验收/任务包） */
  function slotThumb(item) {
    var fn = item ? nodeById(item.fromId) : null;
    var val = fn ? ((fn.output && fn.output.value) || fn.outputImage || '') : '';
    if (val && String(val).indexOf('data:image') === 0) return '<img src="' + esc(val) + '" alt="">';
    if (val && String(val).indexOf('data:video') === 0) return '<video src="' + esc(val) + '" muted preload="metadata"></video>';
    return '<span class="vs-thumb-ph">' + esc(item ? item.role : '空') + '</span>';
  }
  function videoPanelHtml(n) {
    if (!VS || n.type !== 'video') return '';
    var g = genCfg(n), cap = VS.caps(g.model);
    var v = validateNode(n);
    var effSt = effectiveStatus(n);
    var modeBtns = VS.MODES.map(function (m) {
      var active = g.modeLocked && g.mode === m.id;
      var supported = cap.modes.indexOf(m.id) >= 0;
      return '<button type="button" class="vs-mode' + (active ? ' active' : '') + (supported ? '' : ' unsupported') +
        '" data-vs-mode="' + m.id + '" title="' + (supported ? '' : cap.name + ' 不支持此模式（点选后校验会拦截/降级）') + '">' + m.name + '</button>';
    }).join('');
    var slotCard = function (label, item) {
      return '<div class="vs-slot' + (item ? '' : ' empty') + '"><div class="vs-slot-thumb">' + slotThumb(item) + '</div>' +
        '<div class="vs-slot-txt"><strong>' + label + '</strong><span>' + esc(item ? item.fromTitle : '未连（拖图片节点连入）') + '</span></div>' +
        (item ? '<button type="button" class="vs-mini" data-vs-remove="' + esc(item.edgeId) + '" title="移除连线" aria-label="移除连线">' + icon('x') + '</button>' : '') + '</div>';
    };
    var refStrip = function (label, items, uses, max) {
      if (!items.length) return '<div class="vs-refrow"><span class="vs-reflabel">' + label + ' 0' +
        (max != null ? '/' + max : '') + '</span><span class="vs-refempty">连入自动进这里</span></div>';
      return '<div class="vs-refrow"><span class="vs-reflabel">' + label + ' ' + items.length +
        (max != null ? '/' + max : '') + '</span><div class="vs-refstrip">' +
        items.map(function (item, i) {
          var over = max != null && i >= max;
          return '<div class="vs-ref' + (over ? ' over' : '') + '"><span class="vs-ref-idx">' + (i + 1) + '</span>' +
            '<div class="vs-ref-thumb">' + slotThumb(item) + '</div>' +
            '<span class="vs-ref-title" title="' + esc(item.fromTitle) + '">' + esc(item.fromTitle) + '</span>' +
            '<select class="vs-refuse" data-vs-refuse="' + esc(item.edgeId) + '" title="用途标签">' +
              uses.map(function (u) { return '<option' + (item.refUse === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') +
              (item.refUse && uses.indexOf(item.refUse) < 0 ? '<option selected>' + esc(item.refUse) + '</option>' : '') +
            '</select>' +
            '<span class="vs-ref-ops"><button type="button" class="vs-mini" data-vs-move="-1" data-edge="' + esc(item.edgeId) + '" title="前移" aria-label="前移">' + icon('chevronLeft') + '</button>' +
            '<button type="button" class="vs-mini" data-vs-move="1" data-edge="' + esc(item.edgeId) + '" title="后移" aria-label="后移">' + icon('chevronRight') + '</button>' +
            '<button type="button" class="vs-mini" data-vs-remove="' + esc(item.edgeId) + '" title="移除" aria-label="移除">' + icon('x') + '</button></span></div>';
        }).join('') + '</div></div>';
    };
    var issues = '';
    if (v.errors.length) issues += '<div class="vs-issues err">' + v.errors.map(function (x) { return '<div>⛔ ' + esc(x) + '</div>'; }).join('') + '</div>';
    if (v.degradations.length) issues += '<div class="vs-issues deg">' + v.degradations.map(function (d) {
      return '<div>' + (d.acked ? '✓ ' : '⚠ 降级需确认：') + esc(d.text) + '</div>'; }).join('') + '</div>';
    if (v.warnings.length) issues += '<details class="vs-warn"><summary>标注 ' + v.warnings.length + ' 条（自动映射/未核实）</summary>' +
      v.warnings.map(function (x) { return '<div>· ' + esc(x) + '</div>'; }).join('') + '</details>';
    var conflictBtns = v.conflict
      ? '<div class="vs-conflict"><span>首尾帧+全参考冲突二选一：</span>' +
        '<button type="button" class="vs-btn' + (g.conflictChoice === 'keep-fl' ? ' active' : '') + '" data-vs-conflict="keep-fl">保首尾帧（推荐）</button>' +
        '<button type="button" class="vs-btn' + (g.conflictChoice === 'keep-ref' ? ' active' : '') + '" data-vs-conflict="keep-ref">保参考（首/尾转参考）</button></div>'
      : '';
    var dep = upstreamDependency(n);
    var conv = VS.convertPrompt({ gen: g, prompt: n.prompt, effective: v.effective, mode: v.mode,
      effectiveDuration: v.effectiveDuration, effectiveRatio: v.effectiveRatio,
      styleContract: proj().styleContract || '',
      styleFrag: ['style', 'color', 'comp'].map(function (k) { return g[k] && g[k].frag; }).filter(Boolean).join('；') });
    var src = g.promptSrc;
    var srcField = function (key, label) {
      return '<label class="vs-srcfield"><span>' + label + '</span>' +
        '<textarea rows="2" data-vs-src="' + key + '">' + esc(src[key] || '') + '</textarea></label>';
    };
    return '<div class="vs-panel">' +
      '<div class="vs-modes">' +
        '<button type="button" class="vs-mode auto' + (!g.modeLocked ? ' active' : '') + '" data-vs-mode="auto" title="按连线自动推断模式">自动</button>' + modeBtns +
        '<span class="vs-status ' + VS.STATUS[effSt].cls + '">' + VS.STATUS[effSt].name +
          (n.takes && n.takes.length ? ' · v' + n.takes.length : '') + '</span></div>' +
      '<div class="vs-slots">' + slotCard('首帧', v.slots.first) + slotCard('尾帧', v.slots.last) + '</div>' +
      '<details class="vs-refs-details"' + ((v.slots.refImages.length + v.slots.refVideos.length + v.slots.refAudios.length) ? ' open' : '') + '>' +
        '<summary>参考图 ' + v.slots.refImages.length + '/' + (cap.maxRefImages == null ? '∞' : cap.maxRefImages) +
        ' · 参考视频 ' + v.slots.refVideos.length + '/' + (cap.maxRefVideos == null ? '∞' : cap.maxRefVideos) +
        ' · 参考音频 ' + v.slots.refAudios.length + '/' + (cap.maxRefAudios == null ? '∞' : cap.maxRefAudios) + '</summary>' +
        refStrip('参考图', v.slots.refImages, VS.REF_USES.image, cap.maxRefImages) +
        refStrip('参考视频', v.slots.refVideos, VS.REF_USES.video, cap.maxRefVideos) +
        refStrip('参考音频', v.slots.refAudios, VS.REF_USES.audio, cap.maxRefAudios) +
      '</details>' +
      conflictBtns + issues +
      '<div class="vs-pace"><span class="vs-pace-label">动作节奏</span>' +
        VS.PACE_ORDER.map(function (pid) {
          var pp = VS.PACE_PRESETS[pid];
          var active = (g.pace || 'normal') === pid;
          return '<button type="button" class="vs-mode' + (active ? ' active' : '') +
            '" data-vs-pace="' + pid + '" title="' + esc(pp.speed) + '">' + pp.name + '</button>';
        }).join('') +
        (g.pace === 'impact'
          ? '<label class="vs-impact-toggle"><input type="checkbox" id="vsImpactSlowmo"' +
            (g.impactSlowmo ? ' checked' : '') + '> 命中慢镜开关（默认关，只作用命中瞬间）</label>'
          : '') +
      '</div>' +
      '<div class="vs-actions">' +
        '<button type="button" class="vs-btn primary" id="vsExport">导出任务包</button>' +
        '<button type="button" class="vs-btn" id="vsImport">导入回包</button>' +
        '<button type="button" class="vs-btn pass" id="vsPass">通过</button>' +
        '<button type="button" class="vs-btn reject" id="vsReject">打回</button>' +
        (dep ? '<button type="button" class="vs-btn" id="vsRefreshTail">换新尾帧</button>' : '') +
        (v.split ? '<button type="button" class="vs-btn" id="vsSplit">拆段 ' + v.split.segments.join('+') + 's</button>' : '') +
      '</div>' +
      '<details class="vs-details"><summary>验收清单（通过前逐项勾）' +
        (n.config && n.config.forcedPass ? ' · 已强制通过' : '') + '</summary>' +
        (function () {
          var t = activeTake(n);
          var mcHtml = t && t.machineCheck
            ? '<div class="vs-convnotes">' + t.machineCheck.checks.map(function (c) {
                return '<div>' + (c.ok === true ? '✓' : c.ok === false ? '✕' : '·') + ' ' +
                  esc(c.name) + '：' + esc(c.note) + '</div>';
              }).join('') + '</div>'
            : '<div class="vs-convnotes">机器预检：暂无 take（生成/导入回包后自动预检魔数/时长）</div>';
          var checks = g.acceptChecks || {};
          return mcHtml + VS.ACCEPT_CHECKLIST.map(function (c) {
            return '<label class="vs-check"><input type="checkbox" data-accept="' + c.id + '"' +
              (checks[c.id] ? ' checked' : '') + '> ' + esc(c.label) +
              '<span class="vs-check-hint">' + esc(c.hint) + '</span></label>';
          }).join('') +
          '<div class="vs-convnotes">打回必须分类且只改 1 个变量（随机只换种子/动作改提示词/衔接重做首尾帧/果冻慢动作切武打档压时长）。</div>';
        })() +
      '</details>' +
      '<details class="vs-details"><summary>六段结构化提示词（统一源）' + (src.subjectLocked ? ' · 人物已锁定' : '') + '</summary>' +
        '<div class="vs-srcgrid">' + srcField('scene', '场景') + srcField('subject', '人物/主体') +
        srcField('setting', '地点光线') + srcField('beats', '节拍时间轴') +
        srcField('camera', '镜头语言') + srcField('sound', '声音/对白') +
        srcField('refsNote', '参考说明') + srcField('limits', '限制清单') + '</div>' +
        '<label class="vs-check"><input type="checkbox" id="vsSubjectLock"' + (src.subjectLocked ? ' checked' : '') + '> 人物描述锁定为全剧基准（逐字复用）</label>' +
      '</details>' +
      '<details class="vs-details"><summary>按模型预览：' + esc(cap.name) +
        (g.promptOverride && g.promptOverride[g.model] ? ' ●已人工改' : '') + '</summary>' +
        '<div class="vs-convnotes">' + conv.notes.map(function (x) { return '<div>· ' + esc(x) + '</div>'; }).join('') + '</div>' +
        '<textarea class="vs-preview" id="vsPreview" rows="6">' +
          esc((g.promptOverride && g.promptOverride[g.model]) || conv.text) + '</textarea>' +
        '<div class="vs-actions"><button type="button" class="vs-btn" id="vsSaveOverride">保存人工版</button>' +
        '<button type="button" class="vs-btn" id="vsResetOverride">重置自动转换</button></div>' +
      '</details>' +
      (n.takes && n.takes.length
        ? '<details class="vs-details"><summary>版本 takes（' + n.takes.length + '）</summary>' +
          n.takes.map(function (t, i) {
            return '<div class="vs-take' + (t.id === n.activeTakeId ? ' active' : '') + '">' +
              '<span>v' + (i + 1) + ' · ' + esc(t.model || '') + ' · ' + esc(VS.STATUS[t.status] ? VS.STATUS[t.status].name : t.status) +
              (t.rejectCat ? ' · ' + esc(t.rejectCat) : '') + (t.staleInput ? ' · 输入已过期' : '') + '</span>' +
              '<button type="button" class="vs-mini wide" data-vs-take="' + esc(t.id) + '">用此版</button></div>';
          }).join('') + '</details>'
        : '') +
    '</div>';
  }
  function bindVideoPanel(n, panel) {
    if (!VS || n.type !== 'video') return;
    var g = genCfg(n);
    var refresh = function () { renderNodes(); renderEdges(); save(); renderGenPanel(); };
    panel.querySelectorAll('[data-vs-mode]').forEach(function (b) {
      b.onclick = function () {
        var m = b.getAttribute('data-vs-mode');
        if (m === 'auto') { g.mode = 'auto'; g.modeLocked = false; }
        else { g.mode = m; g.modeLocked = true; }
        refresh();
        toast(m === 'auto' ? '模式按连线自动推断' : '模式锁定：' + VS.modeName(m));
      };
    });
    panel.querySelectorAll('[data-vs-conflict]').forEach(function (b) {
      b.onclick = function () {
        g.conflictChoice = b.getAttribute('data-vs-conflict');
        if (g.conflictChoice === 'keep-fl' && g.model === 'h3-ref2va') g.model = 'h3-fl2va';
        if (g.conflictChoice === 'keep-ref' && g.model === 'h3-fl2va') g.model = 'h3-ref2va';
        refresh();
      };
    });
    panel.querySelectorAll('[data-vs-remove]').forEach(function (b) {
      b.onclick = function () {
        pushHistory();
        ep().edges = ep().edges.filter(function (e) { return e.id !== b.getAttribute('data-vs-remove'); });
        refresh();
      };
    });
    panel.querySelectorAll('[data-vs-refuse]').forEach(function (sel) {
      sel.onchange = function () {
        var edge = ep().edges.filter(function (e) { return e.id === sel.getAttribute('data-vs-refuse'); })[0];
        if (edge) { edge.refUse = sel.value; save(); renderGenPanel(); }
      };
    });
    panel.querySelectorAll('[data-vs-move]').forEach(function (b) {
      b.onclick = function () {
        var edge = ep().edges.filter(function (e) { return e.id === b.getAttribute('data-edge'); })[0];
        if (!edge) return;
        var group = ep().edges.filter(function (e) {
          return e.to === n.id && VS.roleKind(e.role) === VS.roleKind(edge.role);
        }).sort(function (a, c) { return (a.order || 0) - (c.order || 0); });
        var idx = group.indexOf(edge), j = idx + parseInt(b.getAttribute('data-vs-move'), 10);
        if (j < 0 || j >= group.length) return;
        var tmp = group[idx].order; group[idx].order = group[j].order; group[j].order = tmp;
        if (group[idx].order === group[j].order) { group[idx].order = idx; group[j].order = j; }
        refresh();
      };
    });
    panel.querySelectorAll('[data-vs-pace]').forEach(function (b) {
      b.onclick = function () {
        g.pace = b.getAttribute('data-vs-pace');
        if (g.pace !== 'impact') g.impactSlowmo = false;
        var pp = VS.PACE_PRESETS[g.pace];
        if ((g.pace === 'combat' || g.pace === 'impact') && g.durationSec > pp.durMax) {
          g.durationSec = 2; g.duration = '2s';
          toast('已切「' + pp.name + '」，时长压到 2s（武打档1.5–2.5s防慢动作站桩）');
        } else toast('动作节奏：' + pp.name);
        refresh();
      };
    });
    if ($('vsImpactSlowmo')) $('vsImpactSlowmo').onchange = function () {
      g.impactSlowmo = this.checked; save(); renderGenPanel();
      toast(this.checked ? '命中慢镜已开（只作用命中瞬间）' : '命中慢镜已关（全程正常速度）');
    };
    panel.querySelectorAll('[data-accept]').forEach(function (cb) {
      cb.onchange = function () {
        g.acceptChecks = g.acceptChecks || {};
        g.acceptChecks[cb.getAttribute('data-accept')] = cb.checked;
        save();
      };
    });
    if ($('vsExport')) $('vsExport').onclick = function () { exportTaskPackage([n], 'single'); };
    if ($('vsImport')) $('vsImport').onclick = function () { $('resultsFileInput').click(); };
    if ($('vsPass')) $('vsPass').onclick = function () { passNode(n); };
    if ($('vsReject')) $('vsReject').onclick = function () { rejectNode(n); };
    if ($('vsRefreshTail')) $('vsRefreshTail').onclick = function () { refreshTailForNode(n); };
    if ($('vsSplit')) $('vsSplit').onclick = function () { splitNodeByDuration(n); };
    panel.querySelectorAll('[data-vs-src]').forEach(function (ta) {
      ta.addEventListener('input', function () {
        g.promptSrc[ta.getAttribute('data-vs-src')] = ta.value;
        if (ta.getAttribute('data-vs-src') === 'scene') n.prompt = ta.value;
        save();
      });
      ta.addEventListener('change', function () { renderGenPanel(); });
    });
    if ($('vsSubjectLock')) $('vsSubjectLock').onchange = function () {
      g.promptSrc.subjectLocked = this.checked; save();
      toast(this.checked ? '人物描述已锁定（各段逐字复用）' : '人物描述已解锁');
    };
    if ($('vsSaveOverride')) $('vsSaveOverride').onclick = function () {
      g.promptOverride[g.model] = $('vsPreview').value; save(); renderGenPanel();
      toast('已保存人工版提示词（源变更不静默覆盖）');
    };
    if ($('vsResetOverride')) $('vsResetOverride').onclick = function () {
      delete g.promptOverride[g.model]; save(); renderGenPanel();
    };
    panel.querySelectorAll('[data-vs-take]').forEach(function (b) {
      b.onclick = function () {
        var t = (n.takes || []).filter(function (x) { return x.id === b.getAttribute('data-vs-take'); })[0];
        if (!t) return;
        n.activeTakeId = t.id;
        if (t.outputVideo) { n.output = { kind: 'video', value: t.outputVideo }; }
        if (t.tailFrameDataUrl) n.outputImage = t.tailFrameDataUrl;
        n.evalStatus = t.status === 'passed' ? 'passed' : t.status;
        refresh();
        toast('已切换到该版本');
      };
    });
  }
  function renderGenPanel() {
    var panel = $('genPanel');
    var n = genNodeId ? nodeById(genNodeId) : null;
    if (!panel || !n) return;
    var g = genCfg(n), model = genModel(n);
    panel.hidden = false;
    panel.classList.toggle('expanded', genExpanded);
    panel.innerHTML =
      '<div class="gen-head" id="genHead"><span class="gen-grab" aria-hidden="true"></span><strong>' + esc(n.title) + '</strong>' +
        '<span class="gen-head-sub">' + (n.type === 'video' ? '视频生成器' : '图片生成器') + '</span>' +
        '<button type="button" class="icon-btn gen-expand-btn" id="genExpand" title="' + (genExpanded ? '缩小返回' : '展开大编辑') + '">' + icon('fit') + '</button>' +
        '<button type="button" class="gen-close-btn" id="genClose" title="关闭面板" aria-label="关闭面板">' + icon('x') + '</button></div>' +
      '<div class="gen-body">' +
      '<div class="gen-prompt-wrap"><textarea id="genPrompt" class="gen-prompt" rows="' + (genExpanded ? 6 : 2) + '" ' +
        'placeholder="描述镜头运动与主体动作… 输入 @ 引用画布素材/节点">' + esc(n.prompt || '') + '</textarea>' +
        '<div id="genAtMenu" class="gen-at-menu" hidden></div></div>' +
      '<div class="gen-tools">' +
        '<button type="button" class="gen-tool" id="genUpload">' + icon('upload') + '<span>上传</span></button>' +
        '<button type="button" class="gen-tool" id="genCanvasRef">' + icon('image') + '<span>画布</span></button>' +
        '<button type="button" class="gen-tool" id="genAtBtn"><span>@引用</span></button>' +
        '<button type="button" class="gen-tool gen-autolink' + (g.autoLink ? ' on' : '') + '" id="genAutoLink" title="智能引用：自动把上游文本/脚本内容拼入提示词与任务单">' + icon('sparkles') + '<span>智能引用·' + (g.autoLink ? '开' : '关') + '</span></button>' +
        (g.refs.length ? '<span class="gen-refs">' + g.refs.slice(-3).map(function (r) { return '<span class="gen-ref">@' + esc(r.title) + '</span>'; }).join('') + '</span>' : '') +
      '</div>' +
      videoPanelHtml(n) +
      '<details class="gen-more"><summary>风格 / 配色 / 构图 / 预设提示词</summary>' +
        '<div class="gen-cards">' + genCardHtml(n, 'style') + genCardHtml(n, 'color') + genCardHtml(n, 'comp') + '</div>' +
        '<button type="button" class="gen-tool" id="genPresetPrompt">' + icon('book') + '<span>预设提示词</span></button>' +
      '</details>' +
      '<div id="genPop" class="gen-pop" hidden></div>' +
      '<div class="gen-note">' + (canvasRefMode ? '画布参考选择中，无法生成；点画布节点选为参考，选完点顶部「返回节点」。' : '偏好模型写进任务单，实际执行走现有执行通道；偏好不可用时自动换可用模型并在自检说明。') + '</div>' +
      '</div>' +
      '<div class="gen-foot">' +
        '<button type="button" class="gen-model-btn" id="genModelBtn"><strong>' + esc(model.name) + '</strong><span>' + esc(model.desc) + '</span></button>' +
        '<button type="button" class="gen-param-btn" id="genParamBtn">' + esc(genParamText(n)) + '</button>' +
        '<button type="button" class="gen-run" id="genRun" ' + (canvasRefMode ? 'disabled title="画布参考选择中，无法生成"' : 'title="生成"') + '>' + icon('play') + '<span>生成</span></button>' +
      '</div>';
    hydrateIcons(panel);
    bindVideoPanel(n, panel);
    panel.querySelectorAll('[data-gen-card]').forEach(function (b) {
      b.onclick = function () { openGenPicker(b.getAttribute('data-gen-card')); };
    });
    $('genClose').onclick = function () {
      selectedNodeId = null; closeGenPanel(); renderNodes(); renderSelectionBar();
    };
    $('genExpand').onclick = function () { genExpanded = !genExpanded; renderGenPanel(); };
    $('genUpload').onclick = function () { uploadTargetNodeId = n.id; $('globalFileInput').click(); };
    $('genCanvasRef').onclick = function () { enterCanvasRefMode(n); };
    $('genAutoLink').onclick = function () { g.autoLink = !g.autoLink; save(); renderGenPanel(); toast('智能引用已' + (g.autoLink ? '开启：上游文本/脚本自动拼入提示词' : '关闭')); };
    $('genPresetPrompt').onclick = function () { openGenPicker('prompt'); };
    $('genAtBtn').onclick = function () {
      var t = $('genPrompt'); if (!t) return;
      t.focus(); t.value += (t.value && !/\s$/.test(t.value) ? ' ' : '') + '@';
      n.prompt = t.value;
      if (n.type === 'video' && VS) genCfg(n).promptSrc.scene = t.value;
      save(); maybeShowAtMenu(t);
    };
    var headEl = $('genHead'), touchY = null;
    if (headEl) {
      headEl.addEventListener('touchstart', function (e) { touchY = e.touches[0].clientY; }, { passive: true });
      headEl.addEventListener('touchend', function (e) {
        if (touchY != null && e.changedTouches[0].clientY - touchY > 56) {
          selectedNodeId = null; closeGenPanel(); renderNodes(); renderSelectionBar();
        }
        touchY = null;
      }, { passive: true });
    }
    $('genModelBtn').onclick = function () { toggleGenPop(genPop === 'model' ? null : 'model'); };
    $('genParamBtn').onclick = function () { toggleGenPop(genPop === 'params' ? null : 'params'); };
    $('genRun').onclick = function () { if (canvasRefMode) return toast('画布参考选择中，无法生成'); runNode(n.id); };
    var ta = $('genPrompt');
    ta.addEventListener('input', function () {
      n.prompt = ta.value;
      if (n.type === 'video' && VS) genCfg(n).promptSrc.scene = ta.value;
      save(); maybeShowAtMenu(ta);
    });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); $('genAtMenu').hidden = true; }
    });
    if (genPop) renderGenPop();
    positionGenPanel();
    requestAnimationFrame(positionGenPanel);
  }
  function toggleGenPop(kind) { genPop = kind; renderGenPop(); positionGenPanel(); }
  function renderGenPop() {
    var pop = $('genPop'); if (!pop) return;
    var n = genNodeId ? nodeById(genNodeId) : null;
    if (!n || !genPop) { pop.hidden = true; pop.innerHTML = ''; return; }
    var g = genCfg(n);
    pop.hidden = false;
    if (genPop === 'model') {
      var lastGroup = null;
      pop.innerHTML = '<div class="gen-pop-title">' + (n.type === 'video' ? '选择视频模型（能力表校验，素材不丢）' : '选择偏好模型（不可用自动换）') + '</div>' +
        (GEN_MODELS[n.type] || GEN_MODELS.image).map(function (m) {
          var gh = '';
          if (m.group && m.group !== lastGroup) { lastGroup = m.group; gh = '<div class="gen-pop-group">' + esc(m.group) + '</div>'; }
          return gh + '<button type="button" class="gen-model-item' + (g.model === m.id ? ' active' : '') + '" data-gen-model="' + m.id + '">' +
            '<strong>' + esc(m.name) + '</strong><span>' + esc(m.desc) + '</span></button>';
        }).join('');
      pop.querySelectorAll('[data-gen-model]').forEach(function (b) {
        b.onclick = function () {
          g.model = b.getAttribute('data-gen-model'); genPop = null; save(); renderNodes(); renderGenPanel();
          var msg = '模型：' + genModel(n).name;
          if (n.type === 'video' && VS) {
            var v = validateNode(n);
            if (v.errors.length) msg += '；⚠ ' + v.errors[0];
            else if (v.degradations.length) msg += '；⚠ 有降级项需确认';
          }
          toast(msg);
        };
      });
    } else if (genPop === 'params') {
      var group = function (label, key, opts) {
        return '<div class="gen-param-group"><span>' + label + '</span><div class="gen-param-opts">' +
          opts.map(function (o) {
            return '<button type="button" class="gen-param-opt' + (String(g[key]) === String(o) ? ' active' : '') + '" data-gen-param="' + key + '" data-val="' + esc(o) + '">' + esc(o) + '</button>';
          }).join('') + '</div></div>';
      };
      if (n.type === 'video' && VS) {
        var cap2 = VS.caps(g.model);
        var tierGroup = '<div class="gen-param-group"><span>档位</span><div class="gen-param-opts">' +
          ['draft', 'std', 'hero'].map(function (t) {
            return '<button type="button" class="gen-param-opt' + (g.resTier === t ? ' active' : '') +
              '" data-gen-param="resTier" data-val="' + t + '" title="' + esc(cap2.tiers[t]) + '">' +
              ({ draft: '草稿', std: '标准', hero: '精选' }[t]) + ' · ' + esc(cap2.tiers[t]) + '</button>';
          }).join('') + '</div></div>';
        pop.innerHTML = '<div class="gen-pop-title">生成参数 · ' + esc(cap2.name) +
            '（时长 ' + (cap2.duration.min == null ? '未核实' : cap2.duration.min + '–' + cap2.duration.max + 's') + '）</div>' +
          group('比例', 'ratio', GEN_RATIOS) + tierGroup +
          '<div class="gen-param-group"><span>时长秒</span><div class="gen-param-opts">' +
            [4, 5, 8, 10, 15, 20, 30].map(function (d) {
              return '<button type="button" class="gen-param-opt' + (g.durationSec === d ? ' active' : '') +
                '" data-gen-param="durationSec" data-val="' + d + '">' + d + 's</button>';
            }).join('') +
            '<input type="number" min="1" max="120" step="0.5" value="' + g.durationSec + '" id="genDurInput" class="gen-num" title="自定义时长秒">' +
          '</div></div>' +
          '<div class="gen-param-group"><span>动作节奏</span><div class="gen-param-opts">' +
            VS.PACE_ORDER.map(function (pid) {
              return '<button type="button" class="gen-param-opt' + ((g.pace || 'normal') === pid ? ' active' : '') +
                '" data-gen-param="pace" data-val="' + pid + '">' + VS.PACE_PRESETS[pid].name + '</button>';
            }).join('') + '</div></div>' +
          group('候选数', 'candidates', [1, 2, 3]) +
          group('衔接', 'linkMode', ['anchor', 'tail']) +
          (g.model.indexOf('seedance') === 0 ? group('引用线', 'seedanceLine', ['jimeng', 'api']) : '') +
          '<div class="gen-param-group"><span>种子</span><div class="gen-param-opts">' +
            '<input type="number" value="' + (g.seed == null ? '' : g.seed) + '" id="genSeedInput" class="gen-num wide" placeholder="空=随机">' +
            '<button type="button" class="gen-param-opt" id="genSeedDice">随机种子</button></div></div>' +
          '<div class="gen-note">衔接 anchor=关键帧锚定可批量 / tail=真尾帧串行；引用线 jimeng=@图片1 / api=图片1</div>';
        var durIn = $('genDurInput');
        if (durIn) durIn.onchange = function () {
          g.durationSec = Math.max(0.5, parseFloat(durIn.value) || 5);
          g.duration = g.durationSec + 's'; save(); renderNodes(); renderGenPanel();
          genPop = 'params'; renderGenPop(); positionGenPanel();
        };
        var seedIn = $('genSeedInput');
        if (seedIn) seedIn.onchange = function () {
          g.seed = seedIn.value === '' ? null : parseInt(seedIn.value, 10); save();
        };
        if ($('genSeedDice')) $('genSeedDice').onclick = function () {
          g.seed = Math.floor(Math.random() * 1000000000); save(); renderGenPop();
        };
      } else {
        pop.innerHTML = '<div class="gen-pop-title">生成参数</div>' +
          group('比例', 'ratio', GEN_RATIOS) +
          group('分辨率', 'res', ['1K', '2K', '4K']) +
          group('数量', 'count', [1, 2, 3, 4]);
      }
      pop.querySelectorAll('[data-gen-param]').forEach(function (b) {
        b.onclick = function () {
          var k = b.getAttribute('data-gen-param'), v = b.getAttribute('data-val');
          g[k] = (k === 'count' || k === 'candidates' || k === 'durationSec') ? parseFloat(v) : v;
          if (k === 'durationSec') g.duration = g.durationSec + 's';
          save(); renderNodes(); renderGenPanel(); genPop = 'params'; renderGenPop(); positionGenPanel();
        };
      });
    }
  }
  /* @引用：输入 @ 弹出画布节点/素材列表 */
  function genRefItems(n) {
    var items = ep().nodes.filter(function (x) { return x.id !== n.id; }).map(function (x) {
      return { kind: 'node', id: x.id, title: x.title, sub: (NODE_TYPES[x.type] || {}).name + '节点' };
    });
    (proj().assets || []).slice(0, 20).forEach(function (a) {
      items.push({ kind: 'asset', id: a.id, title: a.name, sub: '共享素材库' });
    });
    return items;
  }
  function insertGenRef(n, item, ta) {
    var g = genCfg(n);
    if (!g.refs.some(function (r) { return r.id === item.id; })) g.refs.push({ kind: item.kind, id: item.id, title: item.title });
    if (item.kind === 'node') {
      var exists = ep().edges.some(function (e) { return e.from === item.id && e.to === n.id; });
      if (!exists) connect(item.id, 'out', n.id, 'in');
    } else if (item.kind === 'asset') {
      /* @引用素材库素材：建上传节点并真连线（导出带本体），预览尾帧不绕验收门 */
      var asset = (proj().assets || []).filter(function (a) { return a.id === item.id; })[0];
      if (asset && asset.preview) {
        toast('这是预览素材（上游未验收），不可引用生成；上游通过后抽正式尾帧再引用');
        g.refs = g.refs.filter(function (r) { return r.id !== item.id; });
        return;
      }
      if (asset) {
        var up = addNode('upload', { x: n.x - 340, y: n.y,
          title: '引用 · ' + asset.name,
          prompt: '引用自项目共享素材库，已连线到「' + n.title + '」。',
          extra: { badge: asset.isTail ? '跨集首帧' : '共享素材', evalStatus: 'passed',
            output: { kind: asset.kind, value: asset.value },
            outputImage: asset.kind === 'image' ? asset.value : null,
            config: { ph: asset.ph || 'ph-img', isTail: !!asset.isTail, assetId: asset.id,
              fromNodeId: asset.fromNodeId || null, fromTakeId: asset.fromTakeId || null,
              pill: asset.isTail ? '★ 跨集尾帧' : '共享素材' } } });
        connect(up.id, 'out', n.id, 'in');
        selectedNodeId = n.id;
      }
    }
    if (ta) {
      var pos = ta.selectionStart || ta.value.length;
      var before = ta.value.slice(0, pos), after = ta.value.slice(pos);
      before = before.replace(/@[^@\s]*$/, '');
      ta.value = before + '@' + item.title + ' ' + after;
      n.prompt = ta.value;
      if (n.type === 'video' && VS) genCfg(n).promptSrc.scene = ta.value;
      ta.focus();
      var np = (before + '@' + item.title + ' ').length;
      try { ta.setSelectionRange(np, np); } catch (e) {}
    } else {
      n.prompt = ((n.prompt || '') + ' @' + item.title).trim();
      if (n.type === 'video' && VS) genCfg(n).promptSrc.scene = n.prompt;
    }
    renderNodes(); save();
    toast('已引用 @' + item.title + (item.kind === 'node' ? ' 并连线' : ''));
  }
  function maybeShowAtMenu(ta) {
    var menu = $('genAtMenu'); if (!menu) return;
    var n = genNodeId ? nodeById(genNodeId) : null; if (!n) return;
    var pos = ta.selectionStart || 0;
    var m = ta.value.slice(0, pos).match(/@([^@\s]*)$/);
    if (!m) { menu.hidden = true; return; }
    var q = m[1];
    var items = genRefItems(n).filter(function (i) { return !q || i.title.indexOf(q) >= 0; }).slice(0, 8);
    if (!items.length) { menu.hidden = true; return; }
    menu.hidden = false;
    menu.innerHTML = items.map(function (i, idx) {
      return '<button type="button" class="gen-at-item" data-at-idx="' + idx + '"><strong>@' + esc(i.title) + '</strong><span>' + esc(i.sub) + '</span></button>';
    }).join('');
    menu.querySelectorAll('[data-at-idx]').forEach(function (b) {
      b.onmousedown = function (e) {
        e.preventDefault();
        insertGenRef(n, items[parseInt(b.getAttribute('data-at-idx'), 10)], ta);
        menu.hidden = true;
        renderGenPanel();
        var t2 = $('genPrompt'); if (t2) t2.focus();
      };
    });
  }
  /* 风格/配色/构图/预设提示词选择器：标签+搜索+预览+取消/确定 */
  function openGenPicker(kind) {
    var n = genNodeId ? nodeById(genNodeId) : null; if (!n) return;
    var mask = $('genPicker'); if (!mask) return;
    var isPrompt = kind === 'prompt';
    var items = isPrompt
      ? PRESET_PROMPTS.map(function (p) { return { id: p.id, cat: p.cat, name: p.title, desc: p.body, frag: p.body, c1: '#F59E0B', c2: '#78350F' }; })
      : GEN_PRESETS[kind].items;
    var title = isPrompt ? '预设提示词' : ('选择' + GEN_PRESETS[kind].label);
    var cats = ['全部', '我的收藏', '最近使用'].concat(items.map(function (i) { return i.cat; }).filter(function (c, i, a) { return a.indexOf(c) === i; }));
    var cur = (!isPrompt && genCfg(n)[kind]) ? genCfg(n)[kind].id : null;
    var picked = items.filter(function (i) { return i.id === cur; })[0] || items[0];
    var activeCat = '全部', query = '';
    mask.hidden = false;
    function draw() {
      var favs = pickerFavList(kind), recents = pickerRecentList(kind);
      var list = items.filter(function (i) {
        var inCat = activeCat === '全部' || i.cat === activeCat ||
          (activeCat === '我的收藏' && favs.indexOf(i.id) >= 0) ||
          (activeCat === '最近使用' && recents.indexOf(i.id) >= 0);
        return inCat && (!query || i.name.indexOf(query) >= 0 || i.desc.indexOf(query) >= 0);
      });
      if (activeCat === '最近使用') list.sort(function (a, b) { return recents.indexOf(a.id) - recents.indexOf(b.id); });
      mask.innerHTML =
        '<div class="gen-picker-card" role="dialog" aria-label="' + esc(title) + '">' +
          '<div class="gen-picker-head"><strong>' + esc(title) + '</strong>' +
            '<input id="genPickerSearch" class="text-input gen-picker-search" placeholder="搜索" value="' + esc(query) + '"></div>' +
          '<div class="gen-picker-tabs">' + cats.map(function (c) {
            return '<button type="button" class="gen-picker-tab' + (c === activeCat ? ' active' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
          }).join('') + '</div>' +
          '<div class="gen-picker-preview" style="background:linear-gradient(135deg,' + picked.c1 + ',' + picked.c2 + ')">' +
            '<div class="gen-picker-preview-txt"><strong>' + esc(picked.name) + '</strong><span>' + esc(picked.desc) + '</span></div>' +
            '<button type="button" class="gen-picker-star' + (favs.indexOf(picked.id) >= 0 ? ' on' : '') + '" data-fav="' + picked.id + '" title="收藏/取消收藏">' + icon('star') + '</button></div>' +
          '<div class="gen-picker-list">' + (list.length ? list.map(function (i) {
            return '<div class="gen-picker-row"><button type="button" class="gen-picker-item' + (i.id === picked.id ? ' active' : '') + '" data-pick="' + i.id + '">' +
              '<span class="gen-picker-swatch" style="background:linear-gradient(135deg,' + i.c1 + ',' + i.c2 + ')"></span>' +
              '<span class="gen-card-txt"><strong>' + esc(i.name) + '</strong><span>' + esc(i.desc) + '</span></span></button>' +
              '<button type="button" class="gen-picker-star' + (favs.indexOf(i.id) >= 0 ? ' on' : '') + '" data-fav="' + i.id + '" title="收藏/取消收藏">' + icon('star') + '</button></div>';
          }).join('') : '<div class="muted-sm" style="padding:12px">' + (activeCat === '我的收藏' ? '还没有收藏，点条目右侧星标收藏' : (activeCat === '最近使用' ? '还没有最近使用记录，选一次就会出现在这里' : '没有匹配的预设')) + '</div>') + '</div>' +
          '<div class="gen-picker-foot"><button type="button" class="btn btn-ghost" id="genPickerCancel">取消</button>' +
            '<button type="button" class="btn btn-brand" id="genPickerOk">确定</button></div>' +
        '</div>';
      var search = $('genPickerSearch');
      search.oninput = function () { query = search.value; var v = search.value; draw(); var s2 = $('genPickerSearch'); s2.focus(); s2.setSelectionRange(v.length, v.length); };
      mask.querySelectorAll('[data-cat]').forEach(function (b) {
        b.onclick = function () { activeCat = b.getAttribute('data-cat'); draw(); };
      });
      mask.querySelectorAll('[data-pick]').forEach(function (b) {
        b.onclick = function () { picked = items.filter(function (i) { return i.id === b.getAttribute('data-pick'); })[0]; draw(); };
      });
      mask.querySelectorAll('[data-fav]').forEach(function (b) {
        b.onclick = function (ev) {
          ev.stopPropagation();
          var on = pickerToggleFav(kind, b.getAttribute('data-fav'));
          toast(on ? '已收藏到「我的收藏」' : '已取消收藏');
          draw();
        };
      });
      hydrateIcons(mask);
      $('genPickerCancel').onclick = function () { mask.hidden = true; mask.innerHTML = ''; };
      $('genPickerOk').onclick = function () {
        pickerTouchRecent(kind, picked.id);
        mask.hidden = true; mask.innerHTML = '';
        if (isPrompt) {
          n.prompt = ((n.prompt || '') + (n.prompt ? ' ' : '') + picked.frag).trim();
          if (n.type === 'video' && VS) genCfg(n).promptSrc.scene = n.prompt;
          toast('已插入预设提示词：' + picked.name);
        } else {
          genCfg(n)[kind] = { id: picked.id, name: picked.name, frag: picked.frag, c1: picked.c1, c2: picked.c2 };
          toast('已选' + GEN_PRESETS[kind].label + '：' + picked.name);
        }
        renderNodes(); save(); renderGenPanel();
      };
    }
    draw();
    mask.onclick = function (e) { if (e.target === mask) { mask.hidden = true; mask.innerHTML = ''; } };
  }
  /* 选择器收藏/最近（持久化在 state.pickerPrefs） */
  function pickerPrefs() {
    if (!state.pickerPrefs) state.pickerPrefs = { favs: {}, recents: {} };
    if (!state.pickerPrefs.favs) state.pickerPrefs.favs = {};
    if (!state.pickerPrefs.recents) state.pickerPrefs.recents = {};
    return state.pickerPrefs;
  }
  function pickerFavList(kind) { var f = pickerPrefs().favs; if (!f[kind]) f[kind] = []; return f[kind]; }
  function pickerRecentList(kind) { var r = pickerPrefs().recents; if (!r[kind]) r[kind] = []; return r[kind]; }
  function pickerToggleFav(kind, id) {
    var list = pickerFavList(kind), i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.unshift(id);
    save();
    return i < 0;
  }
  function pickerTouchRecent(kind, id) {
    var list = pickerRecentList(kind), i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    list.unshift(id);
    if (list.length > 8) list.length = 8;
    save();
  }

  /* 画布参考选择模式：顶部状态条 + 点画布节点选参考 + 生成禁用 */
  function enterCanvasRefMode(n) {
    canvasRefMode = { nodeId: n.id };
    renderCanvasRefBar();
    renderGenPanel();
    toast('画布参考选择中：点画布上的节点选为参考');
  }
  function exitCanvasRefMode(silent) {
    canvasRefMode = null;
    var bar = $('canvasRefBar'); if (bar) { bar.hidden = true; bar.innerHTML = ''; }
    if (!silent && genNodeId) renderGenPanel();
  }
  function renderCanvasRefBar() {
    var bar = $('canvasRefBar'); if (!bar || !canvasRefMode) return;
    var n = nodeById(canvasRefMode.nodeId);
    var count = n ? genCfg(n).refs.length : 0;
    bar.hidden = false;
    bar.innerHTML = '<span class="canvas-ref-txt">从画布选择参考（点节点加入，已选 ' + count + '）· 生成已禁用</span>' +
      '<button type="button" id="canvasRefBack">返回节点</button>' +
      '<button type="button" id="canvasRefExit">退出</button>';
    $('canvasRefBack').onclick = function () {
      var target = nodeById(canvasRefMode.nodeId);
      exitCanvasRefMode(true);
      if (target) { selectedNodeId = target.id; selectedEdgeId = null; renderNodes(); renderEdges(); renderSelectionBar(); renderGenPanel(); }
      toast('已返回节点，可继续生成');
    };
    $('canvasRefExit').onclick = function () { exitCanvasRefMode(); toast('已退出画布参考选择'); };
  }
  function canvasRefPick(nodeEl) {
    if (!canvasRefMode) return false;
    var target = nodeById(canvasRefMode.nodeId);
    var pickedId = nodeEl.getAttribute('data-node-id');
    if (!target || pickedId === target.id) { toast('不能引用自己，点其他节点'); return true; }
    var picked = nodeById(pickedId); if (!picked) return true;
    insertGenRef(target, { kind: 'node', id: picked.id, title: picked.title }, null);
    renderCanvasRefBar();
    renderGenPanel();
    return true;
  }
  /* 节点左右 + 手柄：引用生成上/下游节点 */
  function hidePlusMenu() { var m = $('plusMenu'); if (m) { m.hidden = true; m.innerHTML = ''; } }
  function openPlusMenu(node, side, clientX, clientY) {
    var menu = $('plusMenu'); if (!menu) return;
    var wrap = $('canvasWrap'), wr = wrap.getBoundingClientRect();
    var types = ['text', 'image', 'video', 'audio', 'director'];
    menu.hidden = false;
    menu.innerHTML = '<div class="plus-menu-title">' + (side === 'right' ? '引用该节点生成' : '添加上游并连入') + '</div>' +
      types.map(function (t) {
        return '<button type="button" class="plus-menu-item" data-plus-type="' + t + '">' + icon(NODE_TYPES[t].icon) +
          '<span>' + NODE_TYPES[t].name + '节点</span></button>';
      }).join('');
    hydrateIcons(menu);
    var mw = 190, mh = menu.offsetHeight || 240;
    menu.style.left = clamp(clientX - wr.left + (side === 'right' ? 14 : -mw - 14), 8, Math.max(8, wr.width - mw - 8)) + 'px';
    menu.style.top = clamp(clientY - wr.top - mh / 2, 8, Math.max(8, wr.height - mh - 8)) + 'px';
    menu.querySelectorAll('[data-plus-type]').forEach(function (b) {
      b.onclick = function () {
        var type = b.getAttribute('data-plus-type');
        hidePlusMenu();
        var sp = NODE_TYPES[type];
        var nn;
        if (side === 'right') {
          nn = addNode(type, { x: node.x + node.w + 110, y: node.y + (node.h - sp.h) / 2 });
          connect(node.id, node.type === 'director' ? 'out-image' : 'out', nn.id, 'in');
        } else {
          nn = addNode(type, { x: node.x - sp.w - 110, y: node.y + (node.h - sp.h) / 2 });
          connect(nn.id, type === 'director' ? 'out-image' : 'out', node.id, 'in');
        }
        selectedNodeId = nn.id; selectedEdgeId = null;
        renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); save();
        toast('已新建' + sp.name + '节点并连线');
      };
    });
  }



  /* ================= LibTV 第二批：rea-video 参考视频拆解 =================
     浏览器内抽帧 + 帧差切镜头（简化版场景检测）；反推提示词只给占位，需 Muse 看帧精修。
     VIDEO.md 导出参考 rea-video 的分层思路（卡片/概览/时间线/逐镜），自写格式。 */
  var breakdown = null; // { sourceNodeId, sourceName, src, duration, shots:[{start,end,thumb,prompt}] }
  function fmtTime(t) {
    t = Math.max(0, t || 0);
    var m = Math.floor(t / 60), sec = t - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
  }
  function videoNodeSrc(n) {
    if (!n) return null;
    if (n.output && n.output.kind === 'video' && n.output.value) return n.output.value;
    return n.outputVideo || null;
  }
  function openBreakdown(sourceNode) {
    var mask = $('breakdownPanel'); if (!mask) return;
    var vids = ep().nodes.filter(function (n) { return n.type === 'video' && videoNodeSrc(n); });
    breakdown = { sourceNodeId: null, sourceName: '', src: null, duration: 0, shots: [] };
    if (sourceNode && videoNodeSrc(sourceNode)) {
      breakdown.sourceNodeId = sourceNode.id; breakdown.sourceName = sourceNode.title; breakdown.src = videoNodeSrc(sourceNode);
    }
    mask.hidden = false;
    function draw(status) {
      mask.innerHTML = '<div class="gen-picker-card breakdown-card" role="dialog" aria-label="视频拆解">' +
        '<div class="gen-picker-head"><strong>视频拆解 · 参考视频逐镜头</strong>' +
        '<button type="button" class="icon-btn" id="bdClose" title="关闭（Esc）">' + icon('x') + '</button></div>' +
        '<div class="breakdown-note">浏览器内抽帧 + 帧差切镜头（简化版）。每镜反推提示词为占位，需 Muse 看帧精修，不假装已反推。</div>' +
        '<div class="breakdown-src"><span>来源：</span>' +
          (vids.length ? vids.map(function (n) {
            return '<button type="button" class="gen-param-opt' + (breakdown.sourceNodeId === n.id ? ' active' : '') + '" data-bd-node="' + n.id + '">' + esc(n.title) + '</button>';
          }).join('') : '<span class="muted-sm">画布上还没有带视频成品的视频节点</span>') +
          '<button type="button" class="gen-param-opt" id="bdUpload">上传视频</button></div>' +
        '<div class="breakdown-status" id="bdStatus">' + esc(status || (breakdown.src ? '已选「' + breakdown.sourceName + '」，点开始拆解' : '先选一个视频节点或上传视频')) + '</div>' +
        '<div class="breakdown-list" id="bdList">' + (breakdown.shots.length ? breakdown.shots.map(function (sh, idx) {
          return '<div class="breakdown-shot"><img src="' + sh.thumb + '" alt="镜' + (idx + 1) + '首帧">' +
            '<div class="breakdown-shot-txt"><strong>镜 ' + (idx + 1) + ' · ' + fmtTime(sh.start) + '–' + fmtTime(sh.end) + '（' + (sh.end - sh.start).toFixed(1) + 's）</strong>' +
            '<textarea class="breakdown-prompt" data-bd-prompt="' + idx + '" rows="2">' + esc(sh.prompt) + '</textarea></div></div>';
        }).join('') : '') + '</div>' +
        '<div class="gen-picker-foot">' +
          '<button type="button" class="btn btn-ghost" id="bdExport" ' + (breakdown.shots.length ? '' : 'disabled') + '>导出 VIDEO.md</button>' +
          '<button type="button" class="btn btn-ghost" id="bdLayout" ' + (breakdown.shots.length ? '' : 'disabled') + '>铺到画布</button>' +
          '<button type="button" class="btn btn-brand" id="bdAnalyze" ' + (breakdown.src ? '' : 'disabled') + '>开始拆解</button></div></div>';
      hydrateIcons(mask);
      $('bdClose').onclick = function () { mask.hidden = true; mask.innerHTML = ''; };
      $('bdUpload').onclick = function () { $('breakdownFileInput').click(); };
      mask.querySelectorAll('[data-bd-node]').forEach(function (b) {
        b.onclick = function () {
          var n = nodeById(b.getAttribute('data-bd-node'));
          breakdown.sourceNodeId = n.id; breakdown.sourceName = n.title; breakdown.src = videoNodeSrc(n); breakdown.shots = [];
          draw();
        };
      });
      mask.querySelectorAll('[data-bd-prompt]').forEach(function (ta) {
        ta.oninput = function () { breakdown.shots[parseInt(ta.getAttribute('data-bd-prompt'), 10)].prompt = ta.value; };
      });
      $('bdAnalyze').onclick = function () {
        draw('拆解中：抽帧切镜头…');
        analyzeBreakdown(function (err) {
          if (err) draw('拆解失败：' + err);
          else draw('拆解完成：共 ' + breakdown.shots.length + ' 镜（时长 ' + breakdown.duration.toFixed(1) + 's）。确认后铺到画布或导出 VIDEO.md');
        });
      };
      $('bdLayout').onclick = function () { layoutBreakdownToCanvas(); mask.hidden = true; mask.innerHTML = ''; };
      $('bdExport').onclick = function () { exportVideoMd(); };
    }
    draw();
    mask.onclick = function (e) { if (e.target === mask) { mask.hidden = true; mask.innerHTML = ''; } };
    breakdown._draw = draw;
  }
  function analyzeBreakdown(cb) {
    var v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    var done = false;
    function fail(msg) { if (!done) { done = true; cb(msg); } }
    v.onerror = function () { fail('视频加载失败（格式或跨域）'); };
    v.onloadedmetadata = function () {
      var duration = v.duration;
      if (!duration || !isFinite(duration)) return fail('读不到视频时长');
      breakdown.duration = duration;
      var step = Math.max(0.4, duration / 90);
      var times = [];
      for (var t = 0; t < duration; t += step) times.push(Math.min(t, Math.max(0, duration - 0.05)));
      var small = document.createElement('canvas'); small.width = 64; small.height = 36;
      var sctx = small.getContext('2d', { willReadFrequently: true });
      var thumbC = document.createElement('canvas');
      var samples = [], prev = null, idx = 0;
      function seekNext() {
        if (idx >= times.length) return finish();
        var target = times[idx];
        var onSeeked = function () {
          v.removeEventListener('seeked', onSeeked);
          try {
            sctx.drawImage(v, 0, 0, 64, 36);
            var data = sctx.getImageData(0, 0, 64, 36).data;
            var diff = 0;
            if (prev) {
              var sum = 0, count = 0;
              for (var i = 0; i < data.length; i += 16) { sum += Math.abs(data[i] - prev[i]) + Math.abs(data[i + 1] - prev[i + 1]) + Math.abs(data[i + 2] - prev[i + 2]); count += 3; }
              diff = count ? sum / count : 0;
            }
            prev = data;
            var tw = 256, th = Math.max(1, Math.round(256 * (v.videoHeight || 9) / (v.videoWidth || 16)));
            thumbC.width = tw; thumbC.height = th;
            thumbC.getContext('2d').drawImage(v, 0, 0, tw, th);
            samples.push({ t: target, diff: diff, thumb: thumbC.toDataURL('image/jpeg', 0.62) });
          } catch (e) { return fail('抽帧失败（跨域视频无法读像素）'); }
          idx++; seekNext();
        };
        v.addEventListener('seeked', onSeeked);
        try { v.currentTime = target; } catch (e) { v.removeEventListener('seeked', onSeeked); fail('定位帧失败'); }
      }
      function finish() {
        if (done) return; done = true;
        var cuts = [0], lastCut = 0;
        samples.forEach(function (sm) {
          if (sm.t > 0 && sm.diff > 30 && sm.t - lastCut >= 1.0) { cuts.push(sm.t); lastCut = sm.t; }
        });
        if (cuts.length === 1 && duration > 8) {
          var nSeg = Math.ceil(duration / 4);
          cuts = [];
          for (var k = 0; k < nSeg; k++) cuts.push(k * duration / nSeg);
        }
        breakdown.shots = cuts.map(function (start, i) {
          var end = i + 1 < cuts.length ? cuts[i + 1] : duration;
          var sm = samples.filter(function (x) { return x.t >= start - 0.01; })[0] || samples[samples.length - 1];
          return { start: start, end: end, thumb: sm ? sm.thumb : '',
            prompt: '【反推提示词占位 · 需 Muse 看帧精修】镜' + (i + 1) + ' ' + fmtTime(start) + '–' + fmtTime(end) + '：主体/场景/景别/运镜/光影待精修填写。' };
        });
        cb(null);
      }
      seekNext();
    };
    v.src = breakdown.src;
    setTimeout(function () { fail('拆解超时（视频过大或加载慢）'); }, 90000);
  }
  function layoutBreakdownToCanvas() {
    if (!breakdown || !breakdown.shots.length) return;
    pushHistory();
    var exist = ep().nodes;
    var baseX = exist.length ? Math.min.apply(null, exist.map(function (n) { return n.x; })) : 80;
    var baseY = exist.length ? Math.max.apply(null, exist.map(function (n) { return n.y + n.h; })) + 100 : 120;
    var srcNode = breakdown.sourceNodeId ? nodeById(breakdown.sourceNodeId) : null;
    var charN = makeNode('image', baseX, baseY, '人物资产 · 主角三视图占位',
      '角色卡逐字复用：主角长相/发型/服装/配色在此锁定，身份参考回此基准图不逐代传。',
      { badge: '人物资产占位', config: { ph: 'ph-img', pill: '角色卡 · 三视图' } });
    ep().nodes.push(charN);
    var prevVid = null, vidNodes = [];
    breakdown.shots.forEach(function (sh, idx) {
      var x = baseX + (idx + 1) * 420;
      var durSec = Math.round((sh.end - sh.start) * 10) / 10;
      var dur = durSec.toFixed(1) + 's';
      var paceId = VS ? VS.suggestPace(sh.prompt, proj().track) : 'normal';
      var beats = '起势：承接' + (idx ? '上镜尾帧位置/朝向' : '首帧站位') +
        '；加速：按原镜动作陡加速；命中：真接触+受击反冲+命中声对齐；收势停住留作下一镜首帧';
      var imgN = makeNode('image', x, baseY, '拆解镜' + (idx + 1) + (idx === 0 ? ' · 首帧' : ' · 尾帧目标'),
        sh.prompt, { badge: '拆解首帧', evalStatus: 'passed',
          output: { kind: 'image', value: sh.thumb }, outputImage: sh.thumb,
          config: { ph: 'ph-img', pill: fmtTime(sh.start) + ' 首帧' } });
      var vidN = makeNode('video', x, baseY + 300, '拆解镜' + (idx + 1) + ' · 视频',
        sh.prompt + '（原镜时长 ' + dur + '）' + beats,
        { badge: dur, config: { ph: 'ph-vid', pill: '拆解复刻 · ' + dur } });
      if (VS) {
        vidN.config.gen = VS.migrateGen({ pace: paceId, durationSec: durSec, duration: dur,
          linkMode: prevVid ? 'tail' : 'anchor',
          dependsOnNodeId: prevVid ? prevVid.id : null }, vidN, proj().ratio);
        vidN.config.gen.promptSrc.scene = sh.prompt;
        vidN.config.gen.promptSrc.beats = beats;
      }
      ep().nodes.push(imgN, vidN);
      ep().edges.push(makeEdge(charN.id, 'out', imgN.id, 'in', '参考图', 'edge-cross'));
      if (!prevVid) {
        var fe = makeEdge(imgN.id, 'out', vidN.id, 'in', '首帧', 'edge-image'); fe.order = 0;
        ep().edges.push(fe);
        if (srcNode) ep().edges.push(makeEdge(srcNode.id, 'out', imgN.id, 'in', '参考视频', 'edge-cross'));
      } else {
        var tailN = makeNode('image', x - 190, baseY + 300, '尾帧 · 拆解镜' + idx,
          '上镜通过后抽正式尾帧作本镜首帧（当前预览占位，下游锁定）。',
          { badge: '等上游验收', config: { ph: 'ph-tail', pill: '★ 尾帧→首帧', isTail: true,
            fromNodeId: prevVid.id, previewTail: true } });
        tailN.w = 160; tailN.h = 120;
        ep().nodes.push(tailN);
        ep().edges.push(makeEdge(prevVid.id, 'out', tailN.id, 'in', '提取尾帧', 'edge-cross'));
        var fe2 = makeEdge(tailN.id, 'out', vidN.id, 'in', '首帧', 'edge-image'); fe2.order = 0;
        ep().edges.push(fe2);
        var le = makeEdge(imgN.id, 'out', vidN.id, 'in', '尾帧', 'edge-image'); le.order = 0;
        ep().edges.push(le);
        if (vidN.config.gen) vidN.config.gen.dependsViaTailId = tailN.id;
      }
      vidNodes.push(vidN);
      prevVid = vidN;
      selectedNodeId = vidN.id;
    });
    var composeN = makeNode('compose', baseX + (breakdown.shots.length + 1) * 420, baseY + 300,
      '合成 · 拆解复刻全片', '按镜序选段合成（段序可调，音轨 WebAudio 混入）。',
      { badge: '选段合成', config: { ph: 'ph-compose', pill: '选段合成' } });
    ep().nodes.push(composeN);
    vidNodes.forEach(function (v, i) {
      var ce = makeEdge(v.id, 'out', composeN.id, 'in', '选段', 'edge-cross'); ce.order = i;
      ep().edges.push(ce);
    });
    renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); renderSidebar(); fitAll(); save();
    toast('已铺 ' + breakdown.shots.length + ' 镜拆解链（人物占位+尾帧接力锁定+合成节点，提示词占位需 Muse 精修）');
  }
  function exportVideoMd() {
    if (!breakdown || !breakdown.shots.length) return;
    var lines = [];
    lines.push('---');
    lines.push('title: ' + (breakdown.sourceName || '参考视频') + ' 拆解');
    lines.push('duration: ' + breakdown.duration.toFixed(1) + 's');
    lines.push('shots: ' + breakdown.shots.length);
    lines.push('made_mix: 未判定（实拍/AI/代码占比待 Muse 看帧判定）');
    lines.push('method: 浏览器抽帧+帧差切镜头（简化版，需人工/Muse 复核；完整拆片包走 rea-video decompose）');
    lines.push('confidence: low');
    lines.push('readers: [agent, 人工]');
    lines.push('source: ' + (breakdown.sourceName || '上传视频'));
    lines.push('---');
    lines.push('');
    lines.push('# VIDEO.md · ' + (breakdown.sourceName || '参考视频'));
    lines.push('');
    lines.push('## 概览');
    lines.push('- 来源：' + (breakdown.sourceName || '上传视频'));
    lines.push('- 时长：' + breakdown.duration.toFixed(1) + 's，共 ' + breakdown.shots.length + ' 镜');
    lines.push('- 讲什么/叙事线：待 Muse 看帧填写');
    lines.push('- 复刻概要：按下方时间线逐镜复刻；每镜提示词为占位，需 Muse 看首帧精修后再生成。');
    lines.push('- 要拿到的真实素材：待填写（角色/字形资产、场景、道具）');
    lines.push('- 不确定点：切点为帧差简化检测，可能漏切/多切；制作方式（实拍/AI/代码）未判定。');
    lines.push('');
    lines.push('## 地图');
    lines.push('- 本文件 | 卡片+概览+时间线+逐镜（画布简化版）；完整包（video/timeline.md、cast.md、sound.md、rhythm.md、remake.md、shots/）由 rea-video decompose 生成');
    lines.push('');
    lines.push('## 时间线');
    lines.push('');
    lines.push('| 镜 | 起止 | 时长 | story | seen | act | camera | overlay | made~ | material~ | remake | flag |');
    lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
    breakdown.shots.forEach(function (sh, i) {
      lines.push('| ' + (i + 1) + ' | ' + fmtTime(sh.start) + '–' + fmtTime(sh.end) + ' | ' + (sh.end - sh.start).toFixed(1) + 's | 待填 | 待看帧填写 | 待填 | 待填 | 待填 | 未判定 | 未判定 | 首帧图生视频 | 需 Muse 精修提示词并复核切点 |');
    });
    lines.push('');
    lines.push('## 逐镜');
    breakdown.shots.forEach(function (sh, i) {
      lines.push('');
      lines.push('### 镜 ' + (i + 1) + ' · ' + fmtTime(sh.start) + '–' + fmtTime(sh.end));
      lines.push('- 首帧：画布「拆解镜' + (i + 1) + ' · 首帧」节点');
      lines.push('- 提示词：' + sh.prompt);
      lines.push('- flag：需 Muse 精修反推提示词并复核切点');
    });
    lines.push('');
    var blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'VIDEO-' + safeFileName((breakdown.sourceName || '参考视频').replace(/\.[^.]+$/, '')) + '.md';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    toast('已导出 VIDEO.md');
  }

  /* ================= LibTV 第二批：全部功能菜单（分组 + 禁用原因） ================= */
  function dispatchNodeAction(node, action, label) {
    var sheet = {
      任务单版本: 1, 标准规范: '视频规范 v2026-12-22（空间 shi-pin-gui-fan）+ docs/规范-画布对应表.md', 动作: action, 动作说明: label,
      项目: proj().name, 分集: ep().name, 节点ID: node.id, 节点类型: node.type, 节点标题: node.title,
      提示词: node.prompt || '',
      引用链: incomingInputs(node.id).map(function (i) { return '←' + i.role + '·' + i.fromTitle; }),
      生成时间: new Date().toISOString(),
      执行说明: '由 Muse 调用对应模型/FFmpeg 完成「' + label + '」并回填至当前画布；前端未假装出图/出片。'
    };
    var blob = new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '功能任务单-' + action + '-' + node.title + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    state.tasks.unshift({ id: uid('t'), nodeId: node.id, title: node.title + ' · ' + label, status: 'queued', note: '已生成标准任务单交 Muse 执行', time: Date.now() });
    renderSidebar(); save();
    toast('已生成「' + label + '」任务单（由 Muse 执行后回填，未假装出图）');
  }
  function duplicateNode(n, dx, dy) {
    pushHistory();
    var c = JSON.parse(JSON.stringify(n));
    c.id = uid('n'); c.x += (dx == null ? 36 : dx); c.y += (dy == null ? 36 : dy);
    c.title += ' 副本';
    ep().nodes.push(c); selectedNodeId = c.id; selectedEdgeId = null;
    renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); save();
    return c;
  }
  function deleteNode(n) {
    pushHistory();
    var e = ep();
    e.nodes = e.nodes.filter(function (x) { return x.id !== n.id; });
    e.edges = e.edges.filter(function (x) { return x.from !== n.id && x.to !== n.id; });
    selectedNodeId = null; closeEditPanel();
    renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); renderSidebar(); save();
  }
  function featureItems(n) {
    var hasImg = !!(n && ((n.output && n.output.kind === 'image' && n.output.value) || n.outputImage));
    var hasVid = !!(n && ((n.output && n.output.kind === 'video' && n.output.value) || n.outputVideo));
    var isImg = n && n.type === 'image', isVid = n && n.type === 'video';
    function item(id, label, ok, reason, fn) { return { id: id, label: label, ok: !!ok, reason: ok ? '' : reason, fn: fn }; }
    return [
      { group: '图片处理', items: [
        item('img2img', '图生图', isImg, n ? '需要图片节点' : '需先选中节点', function () { dispatchNodeAction(n, 'img2img', '图生图'); }),
        item('img-hd', '图片高清', isImg, n ? '需要图片节点' : '需先选中节点', function () { dispatchNodeAction(n, 'image-upscale', '图片高清'); }),
        item('outpaint', '扩图', hasImg, '当前节点没有图片素材', function () { dispatchNodeAction(n, 'outpaint', '扩图'); }),
        item('inpaint', '局部重绘', hasImg, '当前节点没有图片素材', function () { dispatchNodeAction(n, 'inpaint', '局部重绘'); }),
        item('cutout', '抠图', hasImg, '当前节点没有图片素材', function () { dispatchNodeAction(n, 'cutout', '抠图'); }),
        item('relight', '打光', hasImg, '当前节点没有图片素材', function () { dispatchNodeAction(n, 'relight', '打光'); }),
        item('gen-video', '生成视频', isImg, n ? '需要图片节点作首帧' : '需先选中节点', function () {
          var v = addNode('video', { x: n.x + n.w + 110, y: n.y, title: '视频 · ' + n.title, prompt: n.prompt || '' });
          connect(n.id, 'out', v.id, 'in');
          selectedNodeId = v.id; renderNodes(); renderEdges(); renderSelectionBar(); save();
          toast('已新建视频节点并连首帧');
        })
      ] },
      { group: '视频处理', items: [
        item('vid-hd', '视频高清', isVid, n ? '需要视频节点' : '需先选中节点', function () { dispatchNodeAction(n, 'video-upscale', '视频高清'); }),
        item('vid-extend', '视频延长', hasVid, '当前节点没有视频素材', function () { dispatchNodeAction(n, 'video-extend', '视频延长'); }),
        item('vid-breakdown', '视频拆解（rea-video）', isVid, n ? '需要视频节点' : '需先选中节点', function () { openBreakdown(n); }),
        item('first-frame', '提首帧', hasVid, '当前节点没有视频素材', function () { extractEdgeFrame(n, 'first'); }),
        item('last-frame', '提尾帧', hasVid, '当前节点没有视频素材', function () { extractEdgeFrame(n, 'last'); }),
        item('tail-next', '尾帧接下一镜', isVid, n ? '需要视频节点' : '需先选中节点', function () { tailToNextShot(n); }),
        item('export-pkg', '导出任务包（含素材本体）', isVid, '需要视频节点', function () { exportTaskPackage([n], 'single'); }),
        item('export-pkg-all', '导出本集全部视频任务包', !!n, '需先选中节点', function () {
          exportTaskPackage(ep().nodes.filter(function (x) { return x.type === 'video'; }), 'batch');
        }),
        item('import-res', '导入 results 回包', !!n, '需先选中节点', function () { $('resultsFileInput').click(); }),
        item('split-dur', '时长超限拆段', isVid, '需要视频节点', function () { splitNodeByDuration(n); }),
        item('voice', '配音', !!n, '需先选中节点', function () { dispatchNodeAction(n, 'voiceover', '配音'); }),
        item('sfx', '音效', !!n, '需先选中节点', function () { dispatchNodeAction(n, 'sfx', '音效'); }),
        item('bgm', '配乐', !!n, '需先选中节点', function () { dispatchNodeAction(n, 'bgm', '配乐'); })
      ] },
      { group: '其他', items: [
        item('save-asset', '保存到资产库', !!n, '需先选中节点', function () {
          proj().assets.unshift({ id: uid('a'), kind: hasVid ? 'video' : 'image', isTail: !!(n.config && n.config.isTail), name: n.title, from: ep().name, epName: ep().name, ph: hasVid ? 'ph-vid' : 'ph-img', value: (n.output && n.output.value) || n.outputVideo || n.outputImage || null, createdAt: Date.now(), fromNodeId: n.id, preview: !!(n.config && n.config.previewTail) || n.evalStatus !== 'passed' });
          renderWorkspace(); save(); toast('已保存到项目共享素材库');
        }),
        item('download', '下载成品', !!(hasImg || hasVid), '当前节点没有成品可下载', function () { downloadNodeOutput(n); }),
        item('duplicate', '创建副本 Ctrl+D', !!n, '需先选中节点', function () { duplicateNode(n); }),
        item('delete', '删除 Delete', !!n, '需先选中节点', function () { deleteNode(n); })
      ] }
    ];
  }
  function openFeatureMenu() {
    var menu = $('featureMenu'); if (!menu) return;
    var n = selectedNodeId ? nodeById(selectedNodeId) : null;
    var groups = featureItems(n);
    menu.hidden = false;
    menu.innerHTML = '<div class="feature-head"><strong>全部功能</strong><span>' + (n ? esc(n.title) : '未选中节点') + '</span>' +
      '<button type="button" class="icon-btn" id="featureClose" title="关闭（Esc）">' + icon('x') + '</button></div>' +
      groups.map(function (g) {
        return '<div class="feature-group"><div class="feature-group-title">' + g.group + '</div>' +
          g.items.map(function (it) {
            return '<button type="button" class="feature-item' + (it.ok ? '' : ' disabled') + '" data-feature="' + it.id + '"' + (it.ok ? '' : ' disabled') + '>' +
              '<span>' + esc(it.label) + '</span>' + (it.ok ? '' : '<small>' + esc(it.reason) + '</small>') + '</button>';
          }).join('') + '</div>';
      }).join('');
    hydrateIcons(menu);
    $('featureClose').onclick = function () { menu.hidden = true; };
    menu.querySelectorAll('[data-feature]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-feature');
        var found = null;
        groups.forEach(function (g) { g.items.forEach(function (it) { if (it.id === id) found = it; }); });
        menu.hidden = true;
        if (found && found.ok && found.fn) found.fn();
      };
    });
  }

  function renderSelectionBar() {
    var bar = $('selectionBar');
    var n = selectedNodeId ? nodeById(selectedNodeId) : null;
    syncGenPanel(n);
    if (!n && !selectedEdgeId) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    function selBtn(id, ic, label, cls) {
      return '<button type="button" class="sel-act' + (cls ? ' ' + cls : '') + '" id="' + id + '">' +
        icon(ic) + '<span class="sel-label">' + label + '</span></button>';
    }
    function selHead(title) {
      return '<div class="sel-head"><span class="selection-name">' + esc(title) + '</span>' +
        '<button type="button" class="sel-close" id="selClose" aria-label="关闭菜单">' + icon('x') + '</button></div>';
    }
    function bindClose() {
      var c = $('selClose');
      if (c) c.onclick = function () {
        selectedNodeId = null; selectedEdgeId = null;
        closeEditPanel(); closeGenPanel(); renderNodes(); renderEdges(); renderSelectionBar();
      };
    }
    function bindDelete(node) {
      $('selDel').onclick = function () {
        pushHistory(); var e = ep();
        e.nodes = e.nodes.filter(function (x) { return x.id !== node.id; });
        e.edges = e.edges.filter(function (x) { return x.from !== node.id && x.to !== node.id; });
        selectedNodeId = null; closeEditPanel(); closeGenPanel();
        renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); renderSidebar(); save();
      };
    }
    if (selectedEdgeId && !n) {
      bar.innerHTML = selHead('已选连线') + '<div class="sel-grid">' +
        selBtn('selDelEdge', 'trash', '删除连线', 'danger') + '</div>';
      bindClose();
      $('selDelEdge').onclick = function () { pushHistory(); ep().edges = ep().edges.filter(function (e) { return e.id !== selectedEdgeId; }); selectedEdgeId = null; renderEdges(); renderSelectionBar(); save(); };
      return;
    }
    if (n.type === 'video') {
      bar.innerHTML = selHead(n.title) + '<div class="sel-grid">' +
        selBtn('selEdit', 'pencil', '编辑') +
        selBtn('vaNext', 'film', '接下一镜', 'primary') +
        selBtn('vaPass', 'check', '通过') +
        selBtn('vaReject', 'x', '打回') +
        selBtn('vaSave', 'folder', '存素材') +
        selBtn('vaFirst', 'camera', '提首帧') +
        selBtn('vaLast', 'camera', '提尾帧') +
        selBtn('vaDown', 'download', '下载') +
        selBtn('vaPkg', 'package', '任务包') +
        selBtn('vaRes', 'upload', '导入回包') +
        selBtn('vaAudio', 'audio', '提音轨') +
        selBtn('vaSplit', 'scissors', '分离') +
        selBtn('vaTrim', 'scissors', '截取') +
        selBtn('vaUp', 'sparkles', '超分') +
        selBtn('vaRepl', 'upload', '替换') +
        selBtn('vaBreak', 'list', '拆解') +
        selBtn('vaAll', 'more', '全部') +
        selBtn('selDel', 'trash', '删除', 'danger') +
        '</div>';
      bindClose();
      $('vaSave').onclick = function () {
        proj().assets.unshift({ id: uid('a'), kind: 'video', isTail: false, name: n.title, from: ep().name, epName: ep().name, ph: 'ph-vid', value: (n.output && n.output.value) || n.outputVideo || null, createdAt: Date.now(), fromNodeId: n.id, preview: n.evalStatus !== 'passed' });
        renderWorkspace(); save(); toast('已保存到项目共享素材库');
      };
      $('vaFirst').onclick = function () { extractEdgeFrame(n, 'first'); };
      $('vaLast').onclick = function () { extractEdgeFrame(n, 'last'); };
      $('vaAudio').onclick = function () { dispatchVideoAction(n, 'extract-audio', '提取音轨'); };
      $('vaSplit').onclick = function () { dispatchVideoAction(n, 'split-av', '分离音视频'); };
      $('vaTrim').onclick = function () { dispatchVideoAction(n, 'trim-clip', '截取片段'); };
      $('vaUp').onclick = function () { dispatchVideoAction(n, 'upscale', '超分 HD/4K'); };
      $('vaRepl').onclick = function () { uploadTargetNodeId = n.id; $('globalFileInput').click(); };
      $('vaNext').onclick = function () { tailToNextShot(n); };
      $('vaDown').onclick = function () { downloadNodeOutput(n); };
      $('vaBreak').onclick = function () { openBreakdown(n); };
      $('vaPass').onclick = function () { passNode(n); };
      $('vaReject').onclick = function () { rejectNode(n); };
      $('vaPkg').onclick = function () { exportTaskPackage([n], 'single'); };
      $('vaRes').onclick = function () { $('resultsFileInput').click(); };
      $('vaAll').onclick = function () { openFeatureMenu(); };
      $('selEdit').onclick = function () { openEditPanel(n.id); };
      bindDelete(n);
      return;
    }
    bar.innerHTML = selHead(n.title) + '<div class="sel-grid">' +
      (n.type === 'director'
        ? selBtn('selEdit', 'cube', '打开导演台', 'primary') + selBtn('selPreview', 'eye', '小窗预览')
        : n.type === 'compose'
          ? selBtn('selCompose', 'film', '选段合成', 'primary') + selBtn('selEdit', 'pencil', '编辑')
          : selBtn('selEdit', 'pencil', '编辑', 'primary') + selBtn('selPreview', 'eye', '预览')) +
      (n.type !== 'director' ? selBtn('selDown', 'download', '下载') : '') +
      selBtn('selSave', 'folder', '存素材') +
      selBtn('selDup', 'copy', '复制') +
      selBtn('selAll', 'more', '全部') +
      selBtn('selDel', 'trash', '删除', 'danger') +
      '</div>';
    bindClose();
    $('selEdit').onclick = function () { if (n.type === 'director') openDirectorForNode(n); else openEditPanel(n.id); };
    if ($('selPreview')) $('selPreview').onclick = function () {
      if (n.type === 'director') openDirectorForNode(n); else openEditPanel(n.id);
    };
    if ($('selCompose')) $('selCompose').onclick = function () { runNode(n.id); };
    if ($('selDown')) $('selDown').onclick = function () { downloadNodeOutput(n); };
    $('selSave').onclick = function () {
      var kind = n.type === 'image' || n.type === 'upload' ? 'image' : (n.type === 'audio' ? 'audio' : 'video');
      proj().assets.unshift({ id: uid('a'), kind: kind, isTail: !!(n.config && n.config.isTail), name: n.title, from: ep().name, epName: ep().name,
        ph: kind === 'image' ? 'ph-img' : 'ph-vid',
        value: (n.output && n.output.value) || n.outputImage || n.outputVideo || null, createdAt: Date.now(),
        fromNodeId: n.id, preview: !!(n.config && n.config.previewTail) || n.evalStatus !== 'passed' });
      renderWorkspace(); save(); toast('已保存到项目共享素材库');
    };
    $('selAll').onclick = function () { openFeatureMenu(); };
    $('selDup').onclick = function () { duplicateNode(n); };
    bindDelete(n);
  }

  /* 节点编辑浮层 / 移动端抽屉 (W07 / M07) */
  function openEditPanel(nodeId) {
    var n = nodeById(nodeId); if (!n) return;
    editingNodeId = nodeId;
    var panel = $('editPanel'); panel.hidden = false;
    var incoming = ep().edges.filter(function (e) { return e.to === nodeId; });
    var inHtml = incoming.length ? incoming.map(function (e) {
      var fn = nodeById(e.from);
      var roles = INPUT_ROLES.indexOf(e.role) >= 0 ? INPUT_ROLES : INPUT_ROLES.concat([e.role]);
      var opts = roles.map(function (r) { return '<option' + (e.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('');
      return '<div class="input-role-row"><span class="from-title">' + esc(fn ? fn.title : '上游') + '</span><select data-edge-role="' + esc(e.id) + '">' + opts + '</select></div>';
    }).join('') : '<div class="muted-sm">暂无连入节点，拖上游端口到这里即可连线。</div>';

    var modelOpts = MODEL_HINTS.map(function (m) { return '<option value="' + m.id + '"' + (n.executor === m.id ? ' selected' : '') + '>' + m.label + '</option>'; }).join('');
    panel.innerHTML =
      '<div class="edit-head"><h3>' + esc(n.title) + '</h3><button class="icon-btn" id="edClose">' + icon('x') + '</button></div>' +
      '<div class="edit-grid">' +
        '<div><label class="field-label">节点标题</label><input class="text-input" id="edTitle" value="' + esc(n.title) + '"></div>' +
        '<div><label class="field-label">生成模型</label><select class="select-input" id="edExec">' + modelOpts + '</select></div>' +
      '</div>' +
      '<label class="field-label">提示词 / 导演说明（写清景别、物理动作、光线）</label>' +
      '<textarea class="text-input" id="edPrompt" rows="3">' + esc(n.prompt) + '</textarea>' +
      '<label class="field-label">上游输入角色</label>' + inHtml +
      (function () {
        var last = n.provenance && n.provenance[0];
        if (!last) return '<div class="ref-chain-box"><strong style="font-size:12px">引用链</strong><div class="ref-line">尚未运行，运行后这里记录用了哪些上游。</div></div>';
        var stName = { done: '成功', failed: '失败', queued: '已派活', running: '运行中' }[last.status] || last.status;
        return '<div class="ref-chain-box"><strong style="font-size:12px">引用链（最近一次运行 · ' + esc(stName) + '）</strong>' +
          (last.inputs.length ? last.inputs.map(function (i) {
            return '<div class="ref-line">←<b>' + esc(i.role) + '</b>·' + esc(i.fromTitle) + (i.hasOutput ? '' : '（当时无成品）') + '</div>';
          }).join('') : '<div class="ref-line">无上游输入</div>') +
          (last.retryVariable ? '<div class="ref-line">重试变量：' + esc(last.retryVariable) + '</div>' : '') + '</div>';
      })() +
      (n.type === 'compose'
        ? '<div class="eval-box"><strong style="font-size:12px">合成段序（只认选段边，可上移/下移）</strong>' +
          (composeSegments(n).length ? composeSegments(n).map(function (seg, i) {
            return '<div class="input-role-row"><span class="from-title">' + (i + 1) + '. ' +
              esc(seg.title) + (seg.url ? '' : '（无成品）') + '</span>' +
              '<button type="button" class="vs-mini" data-seg-move="-1" data-edge="' + esc(seg.edge.id) + '" aria-label="上移">' + icon('chevronLeft') + '</button>' +
              '<button type="button" class="vs-mini" data-seg-move="1" data-edge="' + esc(seg.edge.id) + '" aria-label="下移">' + icon('chevronRight') + '</button></div>';
          }).join('') : '<div class="ref-line">暂无选段边：把视频节点连到合成节点（角色自动为选段）</div>') +
          '<div class="ref-line">音轨：浏览器合成用 WebAudio 混入各段音轨' +
          (n.config && n.config.composeNote ? '；上次：' + esc(n.config.composeNote) : '') +
          '。混不进去会明确标注并生成 FFmpeg 任务单。</div></div>'
        : '') +
      (n.dispatchNote
        ? '<div class="eval-box"><strong style="font-size:12px">派活说明（不覆盖产物）</strong>' +
          '<div class="ref-line" style="white-space:pre-wrap">' + esc(n.dispatchNote) + '</div></div>'
        : '') +
      '<div class="muted-sm" style="margin-top:8px">验收清单：首帧接尾帧 / 接触帧真碰到+受击反冲+命中最快 / 尾帧收势 / 轴线方向 / 身份人数肢体道具 / 参数核对（视频面板可逐项勾）</div>' +
      '<div class="eval-box"><strong style="font-size:12px">AI 五步自检（身份 / 人数 / 肢体 / 道具 / 连续性）</strong>' +
        '<div class="eval-box-row">' +
          '<button class="eval-btn ok' + (n.evalStatus === 'passed' ? ' active' : '') + '" id="evPass">✓ 通过验收</button>' +
          '<button class="eval-btn bad' + (n.evalStatus === 'rejected' ? ' active' : '') + '" id="evReject">✕ 分类打回</button>' +
          (n.type === 'video' ? '<button class="eval-btn" id="evTail">★ 截取尾帧入共享库</button><button class="eval-btn" id="evNext">尾帧接下一镜</button>' : '') +
        '</div>' +
      '</div>' +
      (n.type === 'video' && VS
        ? '<div class="eval-box"><strong style="font-size:12px">任务包 / 版本（状态：' +
          VS.STATUS[effectiveStatus(n)].name + '，takes ' + (n.takes || []).length + ' 版）</strong>' +
          '<div class="eval-box-row">' +
          '<button class="eval-btn" id="edExportPkg">导出任务包（含素材本体）</button>' +
          '<button class="eval-btn" id="edImportRes">导入回包</button>' +
          '<button class="eval-btn" id="edSplit">时长拆段</button>' +
          (upstreamDependency(n) ? '<button class="eval-btn" id="edRefreshTail">换新尾帧</button>' : '') +
          '</div>' +
          ((n.takes || []).map(function (t, i) {
            return '<div class="ref-line">v' + (i + 1) + ' · ' + esc(t.model || '') + ' · ' +
              esc(VS.STATUS[t.status] ? VS.STATUS[t.status].name : t.status) +
              (t.rejectCat ? ' · 打回:' + esc(t.rejectCat) : '') +
              (t.staleInput ? ' · 输入已过期' : '') + '</div>';
          }).join('') || '<div class="ref-line">暂无版本，生成/导入回包后自动记 take</div>') +
          '</div>'
        : '') +
      '<div class="edit-actions">' +
        '<button class="btn btn-ghost" id="edClose2">完成</button>' +
        (n.type === 'upload' ? '<button class="btn btn-ghost" id="edUpload">上传本地文件</button>' : '') +
        '<button class="btn btn-ghost" id="edDown">' + icon('download') + '<span>下载成品</span></button>' +
        '<button class="btn btn-brand" id="edRun">' + icon('play') + '<span>' + (n.type === 'compose' ? '合成成片' : (n.executor === 'local-demo' ? '本地演示运行' : '生成派活任务单')) + '</span></button>' +
      '</div>';

    $('edClose').onclick = $('edClose2').onclick = closeEditPanel;
    $('edTitle').oninput = function () { n.title = this.value; var te = nodesLayer.querySelector('[data-node-id="' + n.id + '"] .node-title-text'); if (te) te.textContent = this.value; save(); };
    $('edExec').onchange = function () { n.executor = this.value; renderNodes(); save(); };
    $('edPrompt').oninput = function () {
      n.prompt = this.value;
      if (n.type === 'video' && VS) genCfg(n).promptSrc.scene = this.value; /* 编辑面板与生成面板同源 */
      save();
    };
    $('edPrompt').onchange = function () { renderNodes(); if (genNodeId === n.id) renderGenPanel(); };
    panel.querySelectorAll('[data-seg-move]').forEach(function (b) {
      b.onclick = function () {
        var segs = composeSegments(n);
        var idx = segs.map(function (x) { return x.edge.id; }).indexOf(b.getAttribute('data-edge'));
        var j = idx + parseInt(b.getAttribute('data-seg-move'), 10);
        if (idx < 0 || j < 0 || j >= segs.length) return;
        segs.forEach(function (x, i) { x.edge.order = i; });
        segs[idx].edge.order = j; segs[j].edge.order = idx;
        renderEdges(); save(); openEditPanel(n.id);
        toast('段序已调整：' + composeSegments(n).map(function (x) { return x.title; }).join(' → '));
      };
    });
    panel.querySelectorAll('[data-edge-role]').forEach(function (sel) {
      sel.onchange = function () {
        var edge = ep().edges.filter(function (x) { return x.id === sel.getAttribute('data-edge-role'); })[0];
        if (!edge) return;
        var oldRole = edge.role;
        edge.role = sel.value;
        if (n.type === 'video' && VS) {
          var v5 = validateNode(n);
          var dup = v5.errors.filter(function (x) { return x.indexOf('重复连入') >= 0; });
          if (dup.length) {
            edge.role = oldRole; sel.value = oldRole;
            return toast('⛔ ' + dup[0] + '，已恢复原角色');
          }
          if (v5.errors.length) toast('⚠ 改后校验：' + v5.errors[0]);
        }
        renderEdges(); renderNodes(); save();
        if (genNodeId === n.id) renderGenPanel();
      };
    });
    $('evPass').onclick = function () { passNode(n); };
    $('evReject').onclick = function () { rejectNode(n); };
    if ($('edExportPkg')) $('edExportPkg').onclick = function () { exportTaskPackage([n], 'single'); };
    if ($('edImportRes')) $('edImportRes').onclick = function () { $('resultsFileInput').click(); };
    if ($('edSplit')) $('edSplit').onclick = function () { splitNodeByDuration(n); };
    if ($('edRefreshTail')) $('edRefreshTail').onclick = function () { refreshTailForNode(n); };
    if ($('evTail')) $('evTail').onclick = function () { extractTailFrame(n); };
    if ($('evNext')) $('evNext').onclick = function () { tailToNextShot(n); };
    if ($('edDown')) $('edDown').onclick = function () { downloadNodeOutput(n); };
    if ($('edUpload')) $('edUpload').onclick = function () { uploadTargetNodeId = n.id; $('globalFileInput').click(); };
    $('edRun').onclick = function () { runNode(n.id); };
    hydrateIcons(panel);
  }
  function closeEditPanel() { editingNodeId = null; $('editPanel').hidden = true; }

  /* 兼容旧入口：保留 extractTailFrame 引用（已升级支持提首帧+提尾帧） */

  /* 节点运行（复用 Executors.run） */
  function runNode(nodeId, opts) {
    opts = opts || {};
    var n = nodeById(nodeId); if (!n) return;
    if (n.type === 'director') return openDirectorForNode(n);
    if (runningNodes[nodeId]) return toast('这个节点正在运行中');
    if (n.type === 'video' && VS) {
      var vv = validateNode(n);
      if (vv && vv.errors.length) {
        return toast('⛔ 拦截：' + vv.errors.join('；'));
      }
      if (!opts.force && vv && vv.degradations.some(function (d) { return !d.acked; })) {
        var degOk = window.confirm('以下降级需确认（不静默降级）：\n· ' +
          vv.degradations.filter(function (d) { return !d.acked; }).map(function (d) { return d.text; }).join('\n· ') +
          '\n\n确认按降级运行？');
        if (!degOk) return toast('已取消，先处理降级项');
      }
    }
    if (!opts.force) {
      var issues = checkBeforeRun(n).filter(function (x) {
        return x.indexOf('【拦截】') !== 0 && x.indexOf('【降级需确认】') !== 0;
      });
      if (issues.length) {
        var ok = window.confirm('运行前检查发现问题：\n· ' + issues.join('\n· ') +
          '\n\n仍要强行运行吗？（可能浪费生成额度）');
        if (!ok) return toast('已取消运行，先补齐上游/首帧再跑');
      }
    }
    if (n.type === 'video') { n.evalStatus = 'running'; n.badge = '生成中'; }
    var inputs = incomingInputs(nodeId);
    if (n.type === 'compose') { runCompose(n, inputs, opts); return; }
    runningNodes[nodeId] = true; renderNodes();
    var isGenNode = n.type === 'image' || n.type === 'video';
    var task = { id: uid('t'), boardId: ep().id, nodeId: n.id, nodeType: n.type, title: n.title,
      prompt: isGenNode ? genFullPrompt(n) : n.prompt, executor: n.executor, inputs: inputs, retryVariable: opts.retryVariable || '',
      preferredModel: isGenNode ? (genModel(n).name + '（' + genModel(n).desc + '）') : '',
      genParams: isGenNode ? genParamText(n) : '',
      genRefs: isGenNode ? genCfg(n).refs.map(function (r) { return '@' + r.title; }) : [],
      autoLink: isGenNode ? !!genCfg(n).autoLink : false,
      autoLinkText: isGenNode ? autoLinkText(n) : '',
      videoSpec: n.type === 'video' && VS ? (function () {
        var v3 = validateNode(n), g3 = genCfg(n);
        return { model: g3.model, mode: v3.mode, durationSec: v3.effectiveDuration,
          ratio: v3.effectiveRatio, resTier: g3.resTier, seed: g3.seed,
          candidates: g3.candidates, degradations: v3.degradations.map(function (d) { return d.text; }),
          warnings: v3.warnings };
      })() : null };
    var p = (window.Executors && window.Executors.run) ? window.Executors.run(task) : Promise.resolve({ status: 'queued', note: '已生成任务说明', outputs: { dispatchNote: n.prompt, dispatch: true } });
    p.then(function (res) {
      /* blob 产物转本体 dataURL 再入节点（IndexedDB 持久化，不留 blob 地址） */
      var conv = [];
      if (res.outputs) {
        ['videoUrl', 'audioUrl'].forEach(function (k) {
          if (res.outputs[k]) conv.push(persistBlobValue(res.outputs[k]).then(function (v) { res.outputs[k] = v; }));
        });
      }
      return Promise.all(conv).then(function () { return res; });
    }).then(function (res) {
      delete runningNodes[nodeId];
      if (res.outputs && res.outputs.dispatchNote) {
        n.dispatchNote = res.outputs.dispatchNote; /* 派活文本另存，绝不覆盖媒体 output */
      } else if (res.outputs) {
        if (res.outputs.videoUrl) { n.output = { kind: 'video', value: res.outputs.videoUrl }; n.outputImage = res.outputs.imageDataUrl || n.outputImage; }
        else if (res.outputs.imageDataUrl) { n.output = { kind: 'image', value: res.outputs.imageDataUrl }; n.outputImage = res.outputs.imageDataUrl; }
        else if (res.outputs.audioUrl) { n.output = { kind: 'audio', value: res.outputs.audioUrl }; }
        else if (res.outputs.text) { n.output = { kind: 'text', value: res.outputs.text }; }
      }
      n.badge = res.status === 'done' ? '待验收' : (res.status === 'queued' ? '已派任务单' : '失败·可重试');
      if (n.type === 'video' && VS) {
        var g4 = genCfg(n);
        if (res.status === 'done') {
          var mc2 = VS.machineCheckTake(
            { output: res.outputs && res.outputs.videoUrl,
              tailFrame: res.outputs && res.outputs.imageDataUrl, expectedDuration: g4.durationSec },
            VS.caps(g4.model));
          addTake(n, { model: g4.model, mode: validateNode(n).mode, promptSnapshot: task.prompt,
            seed: g4.seed, params: { durationSec: g4.durationSec, ratio: g4.ratio, resTier: g4.resTier },
            inputRefs: inputs.map(function (i) { return { role: i.role, label: i.fromTitle, fromId: i.fromId }; }),
            outputVideo: res.outputs && res.outputs.videoUrl, tailFrameDataUrl: res.outputs && res.outputs.imageDataUrl,
            status: mc2.ok ? 'review' : 'rejected', rejectCat: mc2.ok ? null : 'machine',
            machineCheck: mc2 });
          n.evalStatus = mc2.ok ? 'review' : 'rejected';
          if (!mc2.ok) n.badge = '机器预检不过';
        } else if (res.status === 'queued') {
          if (n.evalStatus !== 'passed') n.evalStatus = 'queued'; /* 已通过版不因派活降级 */
        }
        else n.evalStatus = 'rejected';
      }
      recordProvenance(n, inputs, res.status, n.executor, opts.retryVariable);
      state.tasks.unshift({ id: task.id, nodeId: n.id, title: n.title, status: res.status,
        note: res.note, time: Date.now(), retryVariable: opts.retryVariable || '' });
      renderNodes(); renderSidebar(); save();
      toast(res.status === 'done' ? '产物已生成，进待验收（通过后才能抽正式尾帧）' : res.note);
      if (editingNodeId === nodeId) openEditPanel(nodeId);
    }).catch(function (err) {
      delete runningNodes[nodeId];
      n.badge = '失败·可重试';
      if (n.type === 'video') n.evalStatus = 'rejected';
      recordProvenance(n, inputs, 'failed', n.executor, opts.retryVariable);
      state.tasks.unshift({ id: task.id, nodeId: n.id, title: n.title, status: 'failed',
        note: '执行失败：' + (err && err.message ? err.message : String(err)),
        time: Date.now(), retryVariable: opts.retryVariable || '' });
      renderNodes(); renderSidebar(); save();
      toast('运行失败，已记入任务队列，可一键重试');
      if (editingNodeId === nodeId) openEditPanel(nodeId);
    });
  }

  /* 打开 3D 导演台（无选中导演台节点时自动打开/创建） */
  function openDirectorForNode(node) {
    if (!window.DirectorStage || !window.DirectorStage.open) return toast('导演台脚本未加载');
    if (!node) {
      node = ep().nodes.filter(function (n) { return n.type === 'director'; })[0];
      if (!node) node = addNode('director', { title: '3D 导演台 · 走位预演' });
    }
    window.DirectorStage.open(node, {
      onThemeToggle: function (next) { setTheme(next, true); },
      onSave: function (sceneData) {
        node.config = node.config || {};
        node.config.director = sceneData;
        node.badge = (sceneData.keyframes || []).length + ' 关键帧';
        renderNodes(); save();
      },
      onExport: function (payload) {
        node.config = node.config || {};
        node.config.director = payload.scene;
        node.prompt = payload.cameraPrompt;
        if (payload.imageDataUrl) {
          node.outputImage = payload.imageDataUrl;
          node.output = { kind: 'image', value: payload.imageDataUrl };
          proj().assets.unshift({ id: uid('a'), kind: 'image', isTail: false, name: node.title + ' · 构图图', from: '3D 导演台', epName: ep().name, ph: 'ph-dir', value: payload.imageDataUrl, createdAt: Date.now() });
        }
        if (payload.videoUrl) {
          node.outputVideo = payload.videoUrl;
          proj().assets.unshift({ id: uid('a'), kind: 'video', isTail: false, name: node.title + ' · 运镜视频', from: '3D 导演台', epName: ep().name, ph: 'ph-vid', value: payload.videoUrl, createdAt: Date.now(), fromNodeId: node.id, preview: false });
          persistBlobValue(payload.videoUrl).then(function (dataUrl) {
            if (dataUrl !== payload.videoUrl) {
              node.outputVideo = dataUrl;
              var a0 = proj().assets[0];
              if (a0 && a0.value === payload.videoUrl) a0.value = dataUrl;
              renderWorkspace(); save();
            }
          });
        }
        renderWorkspace(); save();
        toast('导演台产物已回填节点并存入项目共享素材库');
      }
    });
  }

  /* ================= 项目共享素材库视图 (W05 / M05) ================= */
  function renderAssetsView() {
    var p = proj();
    $('assetsViewTitle').textContent = p.name + ' · 项目共享素材库';
    var tabs = [['all', '全部'], ['tail', '★ 跨集尾帧'], ['image', '图片 / 三视图'], ['video', '视频 / 运镜']];
    $('assetsTabs').innerHTML = tabs.map(function (t) {
      return '<button class="asset-tab' + (activeAssetTab === t[0] ? ' active' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    $('assetsTabs').querySelectorAll('.asset-tab').forEach(function (b) {
      b.onclick = function () { activeAssetTab = b.getAttribute('data-tab'); renderAssetsView(); };
    });

    var list = (p.assets || []).filter(function (a) {
      if (activeAssetTab === 'all') return true;
      if (activeAssetTab === 'tail') return !!a.isTail;
      return a.kind === activeAssetTab;
    });
    var grid = $('assetsGrid'); grid.innerHTML = '';
    if (!list.length) {
      grid.innerHTML = '<div class="muted-sm" style="padding:28px">该分类暂无素材。可在画布上点视频节点「提尾帧」，或导出导演台构图图，也可直接点右上角上传。</div>';
      return;
    }
    list.forEach(function (a) {
      var card = document.createElement('div'); card.className = 'asset-card';
      var thumb = safeMediaSrc(a.value) && a.kind === 'image' ? '<img src="' + esc(a.value) + '" alt="">'
        : (safeMediaSrc(a.value) && a.kind === 'video' ? '<video src="' + esc(a.value) + '" muted></video>'
        : '<div class="node-media-ph ' + (a.ph || 'ph-img') + '">' + icon(a.kind === 'video' ? 'video' : 'image') + '</div>');
      card.innerHTML =
        '<div class="asset-card-thumb">' + thumb + '<span class="asset-badge' + (a.preview ? ' preview' : a.isTail ? ' tail' : '') + '">' +
          (a.preview ? '预览·未验收' : a.isTail ? '★ 跨集尾帧' : (a.kind === 'video' ? '视频' : a.kind === 'audio' ? '音频' : '图片')) + '</span></div>' +
        '<div class="asset-card-body"><strong>' + esc(a.name) + '</strong><span>' + esc(a.from || '') + ' · ' + esc(a.epName || '共用') +
          (a.preview ? ' · 预览素材不可作正式首帧' : '') + '</span>' +
          '<div class="asset-card-foot">' +
            '<button class="mini-btn primary" data-use="' + esc(a.id) + '">' +
              (a.preview ? '引用为预览（不可作首帧）' : '引用为当前集首帧') + '</button>' +
            '<button class="mini-btn" data-down="' + esc(a.id) + '">下载</button>' +
            '<button class="mini-btn danger" data-del="' + esc(a.id) + '">删</button>' +
          '</div>' +
        '</div>';
      grid.appendChild(card);
    });
    grid.querySelectorAll('[data-use]').forEach(function (b) {
      b.onclick = function () {
        var asset = p.assets.filter(function (x) { return x.id === b.getAttribute('data-use'); })[0];
        if (!asset) return;
        showView('canvas');
        var upNode = addNode('upload', {
          title: '引用 · ' + asset.name,
          prompt: '引用自项目共享素材库（' + (asset.epName || '共用') + '）' +
            (asset.preview ? '。预览素材：上游未验收，不可连作正式首帧。' : '，已真连线到视频节点。'),
          extra: { badge: asset.preview ? '预览·未验收' : asset.isTail ? '跨集首帧' : '共享素材',
            evalStatus: asset.preview ? 'draft' : 'passed',
            output: { kind: asset.kind, value: asset.value },
            outputImage: asset.kind === 'image' ? asset.value : null,
            config: { ph: asset.ph || 'ph-tail', isTail: !!asset.isTail, assetId: asset.id,
              fromNodeId: asset.fromNodeId || null, fromTakeId: asset.fromTakeId || null,
              previewTail: !!asset.preview,
              pill: asset.preview ? '预览尾帧' : asset.isTail ? '★ 跨集尾帧' : '共享素材' } }
        });
        if (asset.preview) {
          toast('已引用预览素材（带标注、未验收，不可连作正式首帧；上游通过后抽正式尾帧）');
          return;
        }
        /* 真连线：优先连到当前选中视频节点，否则本集第一个缺首帧的视频节点 */
        var target = (selectedNodeId && nodeById(selectedNodeId) && nodeById(selectedNodeId).type === 'video')
          ? nodeById(selectedNodeId)
          : ep().nodes.filter(function (x) {
              return x.type === 'video' && VS && !slotsForNode(x).first;
            })[0] || ep().nodes.filter(function (x) { return x.type === 'video'; })[0];
        if (target && connect(upNode.id, 'out', target.id, 'in')) {
          selectedNodeId = target.id; renderNodes(); renderSelectionBar();
          toast('已引用素材并真连线到「' + target.title + '」');
        } else {
          toast('已将素材引用进「' + ep().name + '」画布（本集暂无视频节点可连，建视频节点后拖线连入）');
        }
      };
    });
    grid.querySelectorAll('[data-down]').forEach(function (b) {
      b.onclick = function () {
        var asset = p.assets.filter(function (x) { return x.id === b.getAttribute('data-down'); })[0];
        if (!asset || !asset.value) return toast('这个素材只有占位记录，没有文件可下载');
        downloadUrl(asset.value, safeFileName(asset.name) + '.' + extOf(asset.value, asset.kind === 'video' ? 'mp4' : 'png'));
        toast('已开始下载素材');
      };
    });
    grid.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () { p.assets = p.assets.filter(function (x) { return x.id !== b.getAttribute('data-del'); }); renderAssetsView(); save(); };
    });
    hydrateIcons(grid);
  }

  /* ================= 右侧 Muse 导演助手 (双轨 / 经验账本 / 3上游Skill) ================= */
  function openAssistantTab(tab) {
    $('assistantPanel').classList.add('open');
    document.querySelectorAll('.as-tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-astab') === tab); });
    $('assistantSplitBody').hidden = tab !== 'split';
    $('assistantLessonsBody').hidden = tab !== 'lessons';
    $('assistantSkillsBody').hidden = tab !== 'skills';
    if (tab === 'lessons') renderLessonsTab();
    if (tab === 'skills') renderSkillsTab();
  }

  function splitIdeaShots(idea, count, pace) {
    /* 四格起势/加速/命中/收势 + end_pose + 受击反应 + 轴线方向跨镜传递（video-spec 纯逻辑） */
    if (VS && VS.planShots) {
      return VS.planShots(idea, { count: count, pace: pace, track: assistantTrack });
    }
    return [];
  }

  function renderLessonsTab() {
    var box = $('assistantLessonsBody');
    box.innerHTML =
      '<div class="assistant-note">避免「失败 → 放弃 → 再抽 → 又失败」。每次打回只改 <strong>1 个条件</strong>，写清根因与解法，开拍前先过一遍。</div>' +
      '<button class="btn btn-brand btn-sm btn-block" id="addLessonBtn" style="margin-bottom:10px">' + icon('plus') + '<span>新增一条避坑经验</span></button>' +
      state.lessons.map(function (l) {
        return '<div class="lesson-card"><span class="ltag">' + esc(l.cat) + '</span><strong>' + esc(l.title) + '</strong><p><b>成因：</b>' + esc(l.cause) + '<br><b>改法：</b>' + esc(l.fix) + '</p></div>';
      }).join('');
    $('addLessonBtn').onclick = function () {
      var t = window.prompt('翻车现象（如：转身后衣服变色）：'); if (!t) return;
      var f = window.prompt('下次怎么规避（具体到提示词/导演台/参考图顺序）：'); if (!f) return;
      state.lessons.unshift({ id: uid('l'), cat: '自定义经验', track: proj().track, title: t, cause: '待复盘补充', fix: f });
      renderLessonsTab(); save();
    };
  }

  function renderSkillsTab() {
    var box = $('assistantSkillsBody');
    /* 视频规范落地点（2026-12-22）：规范空间 shi-pin-gui-fan 是说明书，画布是执行，
       每条规范在画布的落点在此一一对应，生成时自动生效，不是摆设。 */
    var meta = (VS && VS.SPEC_META) || { name: '视频规范', version: '2026-12-22', spaceSlug: 'shi-pin-gui-fan' };
    var rows = ((VS && VS.SPEC_MAP) || []).map(function (r) {
      return '<div class="skill-link-card"><strong>' + esc(r.group) + ' · ' + esc(r.name) + '</strong>' +
        '<p>画布落点：' + esc(r.canvas) + '</p><p>状态：' + esc(r.status) + '</p></div>';
    }).join('');
    box.innerHTML =
      '<div class="assistant-note"><strong>' + esc(meta.name) + ' v' + esc(meta.version) + '</strong>（来源：规范空间 <code>' + esc(meta.spaceSlug) + '</code>）<br>' +
      '这里是规范在画布里的落地点：下面每条规则生成时自动生效。改规范先改规范空间，再同步画布、部署、真出片验证、回写状态。</div>' +
      rows +
      '<div class="assistant-note">仓库内已内置轻量化双轨技能 <code>skills/video-director/</code>。如需完整上游技能，可让 Muse 在环境里执行：</div>' +
      UPSTREAM_SKILLS.map(function (s) {
        return '<div class="skill-link-card"><strong>' + esc(s.name) + '</strong><p>' + esc(s.desc) + '</p><code class="skill-cmd">' + esc(s.cmd) + '</code></div>';
      }).join('');
  }


  /* ================= LibTV 第二批：右键菜单 / 快捷键面板 ================= */
  function hideCtxMenu() { var m = $('ctxMenu'); if (m) { m.hidden = true; m.innerHTML = ''; } }
  function openCtxMenu(clientX, clientY, node) {
    var menu = $('ctxMenu'); if (!menu) return;
    var wrap = $('canvasWrap'), wr = wrap.getBoundingClientRect();
    var items = node ? [
      { label: '编辑', key: 'Enter', fn: function () { if (node.type === 'director') openDirectorForNode(node); else openEditPanel(node.id); } },
      { label: '创建副本', key: 'Ctrl+D', fn: function () { duplicateNode(node); } },
      { label: '全部功能', key: '', fn: function () { openFeatureMenu(); } },
      { label: '下载成品', key: '', fn: function () { downloadNodeOutput(node); } },
      { label: '删除', key: 'Delete', fn: function () { deleteNode(node); } }
    ] : [
      { label: '添加文本节点', key: '1', fn: function () { addNode('text'); } },
      { label: '添加图片节点', key: '2', fn: function () { addNode('image'); } },
      { label: '添加视频节点', key: '3', fn: function () { addNode('video'); } },
      { label: '添加音频节点', key: '4', fn: function () { addNode('audio'); } },
      { label: '视频拆解', key: '', fn: function () { openBreakdown(null); } },
      { label: '适应全部节点', key: 'F', fn: function () { fitAll(); } },
      { label: '快捷键面板', key: 'Shift+?', fn: function () { openShortcutPanel(); } }
    ];
    menu.hidden = false;
    menu.innerHTML = items.map(function (it, idx) {
      return '<button type="button" class="ctx-item" data-ctx="' + idx + '"><span>' + esc(it.label) + '</span>' +
        (it.key ? '<kbd>' + esc(it.key) + '</kbd>' : '') + '</button>';
    }).join('');
    var mw = 210, mh = menu.offsetHeight || items.length * 38;
    menu.style.left = clamp(clientX - wr.left, 8, Math.max(8, wr.width - mw - 8)) + 'px';
    menu.style.top = clamp(clientY - wr.top, 8, Math.max(8, wr.height - mh - 8)) + 'px';
    menu.querySelectorAll('[data-ctx]').forEach(function (b) {
      b.onclick = function () { hideCtxMenu(); items[parseInt(b.getAttribute('data-ctx'), 10)].fn(); };
    });
  }
  var SHORTCUTS = [
    ['1 / 2 / 3 / 4', '添加文本 / 图片 / 视频 / 音频节点'],
    ['F', '适应全部节点'],
    ['Alt + 拖动节点', '复制节点并拖动副本'],
    ['Ctrl/Cmd + D', '创建选中节点副本'],
    ['Ctrl/Cmd + Z / Y', '撤销 / 重做'],
    ['Delete / Backspace', '删除选中节点'],
    ['Enter', '编辑选中节点'],
    ['Esc', '关闭面板 / 取消选中 / 退出画布参考'],
    ['滚轮 / Ctrl+滚轮 / 双指捏合', '缩放画布'],
    ['拖动空白', '平移画布'],
    ['Shift + ?', '打开本快捷键面板']
  ];
  function openShortcutPanel() {
    var mask = $('shortcutPanel'); if (!mask) return;
    mask.hidden = false;
    mask.innerHTML = '<div class="gen-picker-card shortcut-card" role="dialog" aria-label="快捷键">' +
      '<div class="gen-picker-head"><strong>快捷键</strong></div>' +
      '<div class="shortcut-list">' + SHORTCUTS.map(function (r) {
        return '<div class="shortcut-row"><kbd>' + esc(r[0]) + '</kbd><span>' + esc(r[1]) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="gen-picker-foot"><button type="button" class="btn btn-brand" id="shortcutClose">关闭</button></div></div>';
    $('shortcutClose').onclick = function () { mask.hidden = true; mask.innerHTML = ''; };
    mask.onclick = function (e) { if (e.target === mask) { mask.hidden = true; mask.innerHTML = ''; } };
  }

  /* ================= 指针与手势（Web + Mobile 触控） ================= */
  var drag = null, pointers = new Map(), pinchPrev = 0;
  vp.addEventListener('pointerdown', function (e) {
    if (e.target.closest('#dock,#selectionBar,#editPanel,#moreMenu,#minimapWrap,#genPanel,#genPicker,#plusMenu,#featureMenu,#ctxMenu,#canvasRefBar,#returnNodeBtn,#breakdownPanel,#shortcutPanel')) return;
    $('moreMenu').hidden = true;
    var fm = $('featureMenu'); if (fm) fm.hidden = true;
    hideCtxMenu();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (canvasRefMode) {
      var refNodeEl = e.target.closest('.node');
      if (refNodeEl) { canvasRefPick(refNodeEl); return; }
      return; // 选择模式中点空白不取消选中
    }

    var plusEl = e.target.closest('[data-plus]');
    if (plusEl) {
      var pNode = nodeById(plusEl.closest('.node').getAttribute('data-node-id'));
      if (pNode) openPlusMenu(pNode, plusEl.getAttribute('data-plus'), e.clientX, e.clientY);
      return;
    }
    hidePlusMenu();
    var actEl = e.target.closest('[data-act]');
    if (actEl) {
      var nodeEl0 = actEl.closest('.node');
      var nd0 = nodeById(nodeEl0.getAttribute('data-node-id'));
      var act = actEl.getAttribute('data-act');
      if (act === 'run') runNode(nd0.id);
      else if (act === 'director') openDirectorForNode(nd0);
      else if (act === 'tail') extractTailFrame(nd0);
      else if (act === 'tail-next') tailToNextShot(nd0);
      else if (act === 'pass') passNode(nd0);
      else if (act === 'reject') rejectNode(nd0);
      else if (act === 'img2img') { selectedNodeId = nd0.id; renderNodes(); renderSelectionBar(); dispatchNodeAction(nd0, 'img2img', '图生图'); }
      else if (act === 'img-hd') { selectedNodeId = nd0.id; renderNodes(); renderSelectionBar(); dispatchNodeAction(nd0, 'image-upscale', '图片高清'); }
      return;
    }

    var portEl = e.target.closest('.port');
    if (portEl) {
      e.stopPropagation();
      var nEl = portEl.closest('.node'), nid = nEl.getAttribute('data-node-id'), pt = portEl.getAttribute('data-port');
      if (pendingPort && pendingPort.nodeId !== nid) {
        if (pendingPort.port === 'in' && pt !== 'in') connect(nid, pt, pendingPort.nodeId, 'in');
        else if (pendingPort.port !== 'in' && pt === 'in') connect(pendingPort.nodeId, pendingPort.port, nid, 'in');
        pendingPort = null; renderEdges(); return;
      }
      pendingPort = { nodeId: nid, port: pt };
      drag = { kind: 'port', nodeId: nid, port: pt };
      try { vp.setPointerCapture(e.pointerId); } catch (err) {} return;
    }

    if (e.target.classList && e.target.classList.contains('edge-hit')) {
      selectedEdgeId = e.target.getAttribute('data-edge-id'); selectedNodeId = null;
      updateSelectionDom(); renderSelectionBar(); return;
    }

    var nodeEl = e.target.closest('.node');
    if (nodeEl && pointers.size === 1) {
      var n = nodeById(nodeEl.getAttribute('data-node-id'));
      if (e.altKey && n) { n = duplicateNode(n, 0, 0); toast('Alt+拖动：已复制节点，拖动的是副本'); }
      selectedNodeId = n.id; selectedEdgeId = null;
      drag = { kind: 'node', node: n, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false };
      updateSelectionDom(); renderSelectionBar();
      syncGenPanel(n);
      try { vp.setPointerCapture(e.pointerId); } catch (err) {} return;
    }

    if (pointers.size === 2) {
      var arr = Array.from(pointers.values());
      pinchPrev = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y); drag = null; return;
    }
    drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false };
    vp.classList.add('panning'); try { vp.setPointerCapture(e.pointerId); } catch (err) {}
  });
  vp.addEventListener('pointermove', function (e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      var arr = Array.from(pointers.values());
      var d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (pinchPrev > 0 && d > 0) zoomAt(d / pinchPrev, (arr[0].x + arr[1].x) / 2, (arr[0].y + arr[1].y) / 2);
      pinchPrev = d; return;
    }
    if (!drag) return;
    var DRAG_THRESHOLD = e.pointerType === 'touch' ? 8 : 4;
    if (drag.kind === 'pan') {
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      drag.moved = true;
      view.x = drag.ox + dx; view.y = drag.oy + dy; scheduleTransform(true);
    } else if (drag.kind === 'node') {
      var nx = e.clientX - drag.sx, ny = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(nx, ny) <= DRAG_THRESHOLD) return;
      drag.moved = true;
      drag.node.x = Math.round(drag.ox + nx / view.scale);
      drag.node.y = Math.round(drag.oy + ny / view.scale);
      var dom = nodesLayer.querySelector('[data-node-id="' + drag.node.id + '"]');
      if (dom) dom.style.transform = 'translate(' + (drag.node.x - drag.ox) + 'px,' + (drag.node.y - drag.oy) + 'px)';
      scheduleEdges(); scheduleMinimap(); scheduleTransform(false);
    } else if (drag.kind === 'port') {
      var src = nodeById(drag.nodeId);
      if (src) scheduleEdges({ from: portPos(src, drag.port), to: screenToWorld(e.clientX, e.clientY) });
    }
  });
  vp.addEventListener('pointerup', function (e) {
    pointers.delete(e.pointerId);
    vp.classList.remove('panning');
    if (drag && drag.kind === 'port') {
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var tp = el && el.closest('.port');
      if (tp) {
        var tn = tp.closest('.node').getAttribute('data-node-id'), tport = tp.getAttribute('data-port');
        if (drag.port !== 'in' && tport === 'in') connect(drag.nodeId, drag.port, tn, 'in');
        else if (drag.port === 'in' && tport !== 'in') connect(tn, tport, drag.nodeId, 'in');
      }
      pendingPort = null; renderEdges();
    } else if (drag && drag.kind === 'node' && drag.moved) {
      var dom2 = nodesLayer.querySelector('[data-node-id="' + drag.node.id + '"]');
      if (dom2) { dom2.style.transform = ''; dom2.style.left = drag.node.x + 'px'; dom2.style.top = drag.node.y + 'px'; }
      renderEdges(); drawMinimap(); save(); scheduleViewportRender();
    } else if (drag && drag.kind === 'pan' && !drag.moved) {
      selectedNodeId = null; selectedEdgeId = null; closeEditPanel(); closeGenPanel(); $('moreMenu').hidden = true;
      updateSelectionDom(); renderSelectionBar();
    } else if (drag && drag.kind === 'pan' && drag.moved) {
      applyTransform(); drawMinimap();
    }
    if (drag && drag.moved) vp._lastDragEnd = performance.now();
    drag = null;
  });
  vp.addEventListener('dblclick', function (e) {
    if (performance.now() - (vp._lastDragEnd || 0) < 350) return;
    var nodeEl = e.target.closest('.node');
    if (!nodeEl) return;
    var n = nodeById(nodeEl.getAttribute('data-node-id'));
    if (n.type === 'director') openDirectorForNode(n);
    else openEditPanel(n.id);
  });
  vp.addEventListener('wheel', function (e) {
    e.preventDefault();
    var delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    var factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0016));
    zoomAt(clamp(factor, 0.8, 1.25), e.clientX, e.clientY);
  }, { passive: false });
  vp.addEventListener('pointercancel', function (e) { pointers.delete(e.pointerId); drag = null; pinchPrev = 0; vp.classList.remove('panning'); });
  vp.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    var nodeEl = e.target.closest('.node');
    var node = nodeEl ? nodeById(nodeEl.getAttribute('data-node-id')) : null;
    if (node) { selectedNodeId = node.id; selectedEdgeId = null; updateSelectionDom(); renderSelectionBar(); }
    openCtxMenu(e.clientX, e.clientY, node);
  });
  $('returnNodeBtn').onclick = function () { fitAll(); toast('已返回节点'); };

  /* 小地图点击定位 */
  $('minimapWrap').addEventListener('pointerdown', function () { fitAll(); });

  /* ================= 侧栏抽屉 / 工具坞 / 顶栏绑定 ================= */
  function isMobile() { return window.innerWidth <= 768; }

  /* ---- 自定义选择器：全站不用原生 select 下拉（移动端深色大块丑） ---- */
  var sheetEl = null;
  function closeSheet() { if (sheetEl) { sheetEl.remove(); sheetEl = null; } }
  function openSheet(title, items, onPick) {
    closeSheet();
    sheetEl = document.createElement('div');
    sheetEl.className = 'pick-mask';
    sheetEl.innerHTML = '<div class="pick-sheet" role="dialog" aria-label="' + esc(title) + '">' +
      '<div class="pick-head"><strong>' + esc(title) + '</strong>' +
      '<button type="button" class="pick-close" aria-label="关闭">' + icon('x') + '</button></div>' +
      '<div class="pick-list">' + items.map(function (it, i) {
        return '<button type="button" class="pick-item' + (it.active ? ' active' : '') + '" data-pick="' + i + '">' +
          '<span class="pick-item-main"><span class="pick-item-title">' + esc(it.title) + '</span>' +
          (it.sub ? '<span class="pick-item-sub">' + esc(it.sub) + '</span>' : '') + '</span>' +
          (it.active ? '<span class="pick-check">' + icon('check') + '</span>' : '') + '</button>';
      }).join('') + '</div></div>';
    document.body.appendChild(sheetEl);
    hydrateIcons(sheetEl);
    sheetEl.addEventListener('pointerdown', function (e) { if (e.target === sheetEl) closeSheet(); });
    sheetEl.querySelector('.pick-close').onclick = closeSheet;
    sheetEl.querySelectorAll('[data-pick]').forEach(function (b) {
      b.onclick = function () { var it = items[+b.getAttribute('data-pick')]; closeSheet(); onPick(it); };
    });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  /* 分集选择：自定义底部小抽屉，当前集打勾，点外关闭 */
  function openEpisodePicker() {
    var p = proj(), active = ep();
    var items = p.episodes.map(function (item) {
      return { id: item.id, title: item.name, sub: item.nodes.length + ' 节点 · ' + (item.sub || '分集画布'), active: item.id === active.id };
    });
    items.push({ id: '__new', title: '新建一集画布', sub: '', active: false });
    items.push({ id: '__rename', title: '改名当前集', sub: active.name, active: false });
    items.push({ id: '__delete', title: '删除当前集', sub: '至少保留一集，可撤销', active: false });
    openSheet('切换分集', items, function (it) {
      if (it.id === '__new') { $('newEpBtn').click(); return; }
      if (it.id === '__rename') {
        var name = window.prompt('分集改名：', active.name);
        if (name && name.trim()) { active.name = name.trim(); renderWorkspace(); save(); }
        return;
      }
      if (it.id === '__delete') {
        if (p.episodes.length <= 1) return toast('至少保留一集');
        if (!window.confirm('删除分集「' + active.name + '」及其节点？此操作可撤销（Ctrl+Z）。')) return;
        pushHistory();
        p.episodes = p.episodes.filter(function (x) { return x.id !== active.id; });
        p.activeEpisodeId = p.episodes[0].id;
        selectedNodeId = null; closeEditPanel(); closeGenPanel();
        renderWorkspace(); fitAll(); save(); toast('已删除当前集');
        return;
      }
      if (it.id === active.id) return;
      p.activeEpisodeId = it.id; selectedNodeId = null; selectedEdgeId = null; closeEditPanel();
      closeMobileDrawer();
      if (state.viewMode !== 'canvas') showView('canvas'); else { renderWorkspace(); fitAll(); }
      save();
    });
  }

  /* 原生 select 全部换自定义按钮+小抽屉，值与 change 事件照常同步 */
  function enhanceSelect(sel) {
    if (sel.dataset.csDone) return;
    sel.dataset.csDone = '1';
    sel.classList.add('cs-hidden');
    sel.setAttribute('aria-hidden', 'true'); sel.tabIndex = -1;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'cs-btn';
    function syncLabel() {
      var o = sel.options[sel.selectedIndex];
      btn.innerHTML = '<span class="cs-btn-label">' + esc(o ? o.textContent : '') + '</span><span class="cs-btn-arrow">' + icon('chevronDown') + '</span>';
      hydrateIcons(btn);
    }
    syncLabel();
    sel.parentNode.insertBefore(btn, sel.nextSibling);
    sel.addEventListener('change', syncLabel);
    btn.onclick = function (e) {
      e.stopPropagation();
      var items = Array.prototype.map.call(sel.options, function (o) {
        return { value: o.value, title: o.textContent, active: o.value === sel.value };
      });
      var lab = sel.closest('div') && sel.closest('div').querySelector('.field-label');
      openSheet(lab ? lab.textContent : '请选择', items, function (it) {
        if (sel.value !== it.value) {
          sel.value = it.value;
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        syncLabel();
      });
    };
  }
  function enhanceAllSelects(root) {
    (root || document).querySelectorAll('select.select-input, .input-role-row select, select.vs-refuse').forEach(enhanceSelect);
  }
  enhanceAllSelects(document);
  var csTimer = 0;
  new MutationObserver(function () {
    clearTimeout(csTimer);
    csTimer = setTimeout(function () { enhanceAllSelects(document); }, 60);
  }).observe(document.body, { childList: true, subtree: true });

  /* 导演助手：点面板外关闭（移动端） */
  document.addEventListener('pointerdown', function (e) {
    var panel = $('assistantPanel');
    if (!panel || !panel.classList.contains('open')) return;
    if (panel.contains(e.target) || e.target.closest('#assistantTopBtn,#homeSkillsBtn')) return;
    panel.classList.remove('open');
  });
  function closeMobileDrawer() { $('leftPanel').classList.remove('mobile-open'); $('drawerBackdrop').hidden = true; }
  $('sidebarToggleBtn').onclick = function () {
    if (isMobile()) {
      var open = $('leftPanel').classList.toggle('mobile-open');
      $('drawerBackdrop').hidden = !open;
    } else {
      $('leftPanel').classList.toggle('collapsed');
      setTimeout(function () { applyTransform(); drawMinimap(); }, 220);
    }
  };
  $('sidebarCloseBtn').onclick = $('drawerBackdrop').onclick = closeMobileDrawer;
  $('brandHomeBtn').onclick = $('backHomeBtn').onclick = function () { closeMobileDrawer(); showView('home'); };
  $('crumbEpisodeBtn').onclick = openEpisodePicker;
  $('assetsTopBtn').onclick = function () { showView('assets'); };
  $('assetsBackCanvasBtn').onclick = function () { showView('canvas'); };
  $('assetsUploadBtn').onclick = function () { uploadTargetNodeId = null; $('globalFileInput').click(); };
  $('directorTopBtn').onclick = $('sidebarDirectorBtn').onclick = function () { closeMobileDrawer(); openDirectorForNode(); };
  $('themeBtn').onclick = $('homeThemeBtn').onclick = toggleTheme;
  $('homeNewProjectBtn').onclick = openNewProjectModal;
  $('homeSkillsBtn').onclick = function () { showView('canvas'); openAssistantTab('skills'); };
  $('newProjCloseBtn').onclick = $('newProjCancelBtn').onclick = closeNewProjectModal;
  $('newProjConfirmBtn').onclick = confirmNewProject;
  $('newProjTrackPicker').querySelectorAll('.track-card').forEach(function (c) {
    c.onclick = function () {
      newProjTrack = c.getAttribute('data-track');
      $('newProjTrackPicker').querySelectorAll('.track-card').forEach(function (x) { x.classList.toggle('active', x === c); });
    };
  });
  $('newEpBtn').onclick = function () {
    var p = proj(), idx = p.episodes.length + 1;
    var name = window.prompt('新集名称：', '第 ' + idx + ' 集'); if (!name) return;
    var e = { id: uid('ep'), name: name.trim(), sub: '新建分集画布', nodes: [makeNode('text', 80, 140, name.trim() + ' · 剧情', '可点左侧素材库一键引用上一集尾帧作为首帧。')], edges: [] };
    pushHistory(); p.episodes.push(e); p.activeEpisodeId = e.id;
    closeMobileDrawer(); showView('canvas'); toast('已新建「' + e.name + '」');
  };
  document.querySelectorAll('.sb-mini-tab').forEach(function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-panel');
      activeSubPanel = activeSubPanel === k ? null : k;
      renderSidebar();
    };
  });
  $('zoomInBtn').onclick = function () { zoomAt(1.18); };
  $('zoomOutBtn').onclick = function () { zoomAt(0.84); };
  $('zoomLabel').onclick = function () { view.scale = 1; applyTransform(); drawMinimap(); };
  $('undoBtn').onclick = undo; $('redoBtn').onclick = redo;
  $('assistantTopBtn').onclick = function () { $('assistantPanel').classList.toggle('open'); };
  $('assistantCloseBtn').onclick = function () { $('assistantPanel').classList.remove('open'); };
  document.querySelectorAll('.as-tab').forEach(function (b) { b.onclick = function () { openAssistantTab(b.getAttribute('data-astab')); }; });
  $('assistantTrackSeg').querySelectorAll('.seg-btn').forEach(function (b) {
    b.onclick = function () {
      assistantTrack = b.getAttribute('data-track');
      $('assistantTrackSeg').querySelectorAll('.seg-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      $('shotPaceSelect').value = assistantTrack === 'art' ? 'drama' : 'normal';
    };
  });
  var lastIdea = null;
  $('splitBtn').onclick = function () {
    lastIdea = $('ideaInput').value;
    var paceSel = $('shotPaceSelect');
    /* 打斗动词自动建议武打档（文戏不套快切：只有检测到打斗才切） */
    if (VS && paceSel.value === 'normal' && VS.suggestPace(lastIdea, assistantTrack) === 'combat') {
      paceSel.value = 'combat';
      toast('检测到打斗动词，已自动建议「武打快切」档（单镜1.5–2.5s防慢动作）');
    }
    lastShots = splitIdeaShots(lastIdea, Number($('shotCountSelect').value), paceSel.value);
    $('shotPreview').innerHTML = lastShots.map(function (s, idx) {
      return '<div class="shot-card"><div class="shot-card-head"><span class="shot-no">' + s.no + '</span><span>' +
        esc(s.title) + '</span><span class="shot-meta">' + esc(s.lens) + ' · ' + esc(s.dur) + ' · ' +
        esc(VS ? VS.PACE_PRESETS[s.pace].name : s.pace) + '</span></div>' +
        '<div class="shot-desc">' + esc(s.start_pose) + '<br>' + esc(s.accelerate) + '<br>' +
        esc(s.impact) + '<br>' + esc(s.receiver_reaction) + '<br>' + esc(s.end_pose) +
        '<br>轴线：' + esc(s.screen_left) + '在左 / ' + esc(s.screen_right) + '在右，' +
        esc(s.facing) + '，方向' + esc(s.motion_direction) +
        (s.fight_style ? '<br>流派：' + esc(s.fight_style) + ' · ' + esc(s.vfx) : '') +
        (s.ink ? '<br>水墨叙事快剪：意象转场、朱红贯穿、音乐节拍切镜（与武打快切分开）' : '') +
        (s.hook ? '<br>' + esc(s.hook) : '') +
        (s.crowd_rule ? '<br>' + esc(s.crowd_rule) : '') +
        (s.trajectory ? '<br>' + esc(s.trajectory) + '<br>' + esc(s.state_handoff) : '') +
        (s.splitHint ? '<br><strong>' + esc(s.splitHint) + '</strong>' : '') + '</div>' +
        '<textarea class="shot-edit" data-shot-idx="' + idx + '" rows="3" title="可编辑本镜描述">' +
        esc(s.desc) + '</textarea></div>';
    }).join('') + '<p class="muted-sm">每镜四格起势/加速/命中/收势，描述按节拍拆不复读整句。确认后点「铺到画布」：自动建人物资产占位+每镜脚本/首帧/视频+尾帧接力锁定+合成节点（不自动运行）。</p>';
  };
  $('generatePipelineBtn').onclick = function () {
    if (!lastShots || lastIdea !== $('ideaInput').value) {
      $('splitBtn').click();
      return toast('已生成拆镜预览，确认/编辑后再点「铺到画布」');
    }
    if (!lastShots.length) return;
    document.querySelectorAll('.shot-edit').forEach(function (ta) {
      var i = Number(ta.getAttribute('data-shot-idx'));
      if (lastShots[i]) lastShots[i].desc = ta.value;
    });
    pushHistory();
    var style = proj().styleContract || '';
    var exist = ep().nodes;
    var baseX = exist.length ? Math.min.apply(null, exist.map(function (n) { return n.x; })) : 80;
    var baseY = exist.length ? Math.max.apply(null, exist.map(function (n) { return n.y + n.h; })) + 90 : 120;
    /* 人物资产占位：角色卡逐字复用、身份参考回基准图 */
    var charN = makeNode('image', baseX, baseY, '人物资产 · 主角三视图占位',
      '角色卡（逐字复用，换装只改服装段）：主角长相/发型/服装/配色在此锁定。纯浅灰背景三视图（正面、侧面、背面）同比例站立，无文字无水印，作为全剧唯一身份基准，后续每镜身份参考回此图不逐代传。' +
      (style ? ' 风格契约：' + style : ''),
      { badge: '人物资产占位', config: { ph: 'ph-img', pill: '角色卡 · 三视图' } });
    ep().nodes.push(charN);
    var prevVid = null, vidNodes = [];
    lastShots.forEach(function (shot, idx) {
      var x = baseX + (idx + 1) * 420;
      var scriptN = makeNode('script', x, baseY, '脚本 · ' + shot.title,
        shot.desc + '（' + shot.lens + ' / ' + shot.dur + '）' + (style ? '\n风格契约：' + style : ''),
        { badge: '分镜脚本', executor: 'claude-self' });
      var imgN = makeNode('image', x, baseY + 260,
        '图片 · ' + shot.title + (idx === 0 ? '首帧' : '尾帧目标'),
        '按脚本生成' + (idx === 0 ? '首帧' : '尾帧目标图') + '：' + shot.desc +
          ' 收势：' + shot.end_pose + (style ? ' 风格契约：' + style : ''),
        { badge: idx === 0 ? '待生成首帧' : '尾帧目标', config: { ph: 'ph-img', pill: shot.lens + (idx === 0 ? ' · 首帧' : ' · 尾帧') } });
      var vidN = makeNode('video', x, baseY + 560, '视频 · ' + shot.title,
        shot.desc + '（' + shot.lens + ' / ' + shot.dur + '）',
        { badge: shot.dur, config: { ph: 'ph-vid', pill: shot.lens + ' · ' + shot.dur } });
      if (VS) {
        vidN.config.gen = VS.migrateGen({
          pace: shot.pace, impactSlowmo: shot.pace === 'impact',
          durationSec: shot.durationSec, duration: shot.dur,
          linkMode: prevVid ? 'tail' : 'anchor',
          dependsOnNodeId: prevVid ? prevVid.id : null
        }, vidN, proj().ratio);
        /* scene 只放本镜节拍（desc 全文在脚本节点），避免四格/打戏规则在导出提示词里重复注入稀释 */
        vidN.config.gen.promptSrc.scene = shot.beat || shot.desc;
        vidN.config.gen.promptSrc.beats = shot.start_pose + '；' + shot.accelerate + '；' +
          shot.impact + '；' + shot.receiver_reaction + '；' + shot.end_pose;
        vidN.config.gen.promptSrc.limits = '轴线：' + shot.screen_left + '画面左侧、' +
          shot.screen_right + '右侧，' + shot.facing + '，运动方向' + shot.motion_direction +
          '；一镜一个主动作' +
          (shot.crowd_rule ? '；' + shot.crowd_rule : '') +
          (shot.vfx && shot.vfx.indexOf('5层') >= 0 ? '；大招' : '');
        if (shot.ink && VS.INK_FRAG) vidN.config.gen.promptSrc.styleFrag = VS.INK_FRAG;
      }
      ep().nodes.push(scriptN, imgN, vidN);
      ep().edges.push(makeEdge(scriptN.id, 'out', imgN.id, 'in', '脚本', 'edge-text'));
      ep().edges.push(makeEdge(scriptN.id, 'out', vidN.id, 'in', '提示词', 'edge-text'));
      ep().edges.push(makeEdge(charN.id, 'out', imgN.id, 'in', '参考图', 'edge-cross'));
      if (!prevVid) {
        var fe = makeEdge(imgN.id, 'out', vidN.id, 'in', '首帧', 'edge-image'); fe.order = 0;
        ep().edges.push(fe);
      } else {
        /* 镜间尾帧依赖锁定：上镜→预览尾帧→本镜首帧，本镜图作尾帧目标（首尾帧模式） */
        var tailN = makeNode('image', x - 190, baseY + 560, '尾帧 · 镜' + idx,
          '上镜通过后抽正式尾帧作本镜首帧（当前预览占位，下游锁定等验收）。',
          { badge: '等上游验收', config: { ph: 'ph-tail', pill: '★ 尾帧→首帧', isTail: true,
            fromNodeId: prevVid.id, previewTail: true } });
        tailN.w = 160; tailN.h = 120;
        ep().nodes.push(tailN);
        ep().edges.push(makeEdge(prevVid.id, 'out', tailN.id, 'in', '提取尾帧', 'edge-cross'));
        var fe2 = makeEdge(tailN.id, 'out', vidN.id, 'in', '首帧', 'edge-image'); fe2.order = 0;
        ep().edges.push(fe2);
        var le = makeEdge(imgN.id, 'out', vidN.id, 'in', '尾帧', 'edge-image'); le.order = 0;
        ep().edges.push(le);
        if (vidN.config.gen) vidN.config.gen.dependsViaTailId = tailN.id;
      }
      vidNodes.push(vidN);
      prevVid = vidN;
      selectedNodeId = vidN.id;
    });
    /* 合成节点：选段边按镜序连好 */
    var composeN = makeNode('compose', baseX + (lastShots.length + 1) * 420, baseY + 560,
      '合成 · 全片', '按镜序选段合成成片（段序可在编辑面板调整，音轨 WebAudio 混入）。',
      { badge: '选段合成', config: { ph: 'ph-compose', pill: '选段合成' } });
    ep().nodes.push(composeN);
    vidNodes.forEach(function (v, i) {
      var ce = makeEdge(v.id, 'out', composeN.id, 'in', '选段', 'edge-cross'); ce.order = i;
      ep().edges.push(ce);
    });
    renderNodes(); renderEdges(); drawMinimap(); renderSelectionBar(); renderSidebar(); fitAll(); save();
    toast('已铺 ' + lastShots.length + ' 镜（人物占位+四格拆镜+尾帧接力锁定+合成节点，时长/动作档已写入，未自动运行）');
  };

  /* 工具坞 */
  $('dock').querySelectorAll('.dock-btn').forEach(function (b) {
    b.onclick = function () {
      var act = b.getAttribute('data-dock');
      if (act === 'add-text') addNode('text');
      else if (act === 'add-image') addNode('image');
      else if (act === 'add-video') addNode('video');
      else if (act === 'add-audio') addNode('audio');
      else if (act === 'assets') showView('assets');
      else if (act === 'director') openDirectorForNode();
      else if (act === 'arrange') arrangeLayout();
      else if (act === 'more') {
        var m = $('moreMenu'); m.hidden = !m.hidden;
        if (!m.hidden) {
          m.innerHTML =
            '<button class="more-item" id="mmAll">' + icon('sparkles') + '<span>全部功能（当前节点）</span></button>' +
            '<button class="more-item" id="mmBreak">' + icon('film') + '<span>视频拆解（rea-video）</span></button>' +
            '<button class="more-item" id="mmKeys">' + icon('list') + '<span>快捷键 Shift+?</span></button>' +
            '<button class="more-item" id="mmDir">' + icon('cube') + '<span>添加导演台节点</span></button>' +
            '<button class="more-item" id="mmScr">' + icon('script') + '<span>添加脚本节点</span></button>' +
            '<button class="more-item" id="mmCmp">' + icon('film') + '<span>添加合成节点</span></button>' +
            '<button class="more-item" id="mmUpl">' + icon('upload') + '<span>添加上传节点</span></button>' +
            '<button class="more-item" id="mmFit">' + icon('fit') + '<span>适应全部节点</span></button>' +
            '<button class="more-item" id="mmArr">' + icon('arrange') + '<span>自动整理布局</span></button>' +
            THEMES.map(function (t) {
              return '<button class="more-item" data-mm-theme="' + t.id + '">' + icon(t.id === 'warm-night' ? 'sun' : (t.id === 'warm' ? 'leaf' : 'moon')) +
                '<span>主题 · ' + t.name + '</span>' + (state.theme === t.id ? '<span class="more-cur">当前</span>' : '') + '</button>';
            }).join('') +
            '<button class="more-item" id="mmPkgAll">' + icon('download') + '<span>导出本集视频任务包</span></button>' +
            '<button class="more-item" id="mmRes">' + icon('upload') + '<span>导入 results 回包</span></button>' +
            '<button class="more-item" id="mmExport">' + icon('download') + '<span>导出项目备份</span></button>' +
            '<button class="more-item" id="mmImport">' + icon('upload') + '<span>导入项目备份</span></button>' +
            '<button class="more-item danger" id="mmReset">' + icon('trash') + '<span>重置为示例数据</span></button>';
          $('mmAll').onclick = function () { m.hidden = true; openFeatureMenu(); };
          $('mmBreak').onclick = function () { m.hidden = true; openBreakdown(selectedNodeId ? nodeById(selectedNodeId) : null); };
          $('mmKeys').onclick = function () { m.hidden = true; openShortcutPanel(); };
          $('mmDir').onclick = function () { addNode('director'); m.hidden = true; };
          $('mmScr').onclick = function () { addNode('script'); m.hidden = true; };
          $('mmCmp').onclick = function () { addNode('compose'); m.hidden = true; };
          $('mmUpl').onclick = function () { addNode('upload'); m.hidden = true; };
          $('mmFit').onclick = function () { fitAll(); m.hidden = true; };
          $('mmArr').onclick = function () { arrangeLayout(); m.hidden = true; };
          m.querySelectorAll('[data-mm-theme]').forEach(function (b) {
            b.onclick = function () {
              setTheme(b.getAttribute('data-mm-theme'), true);
              toast('已切换「' + themeName(state.theme) + '」主题（已记住你的选择）');
              m.hidden = true;
            };
          });
          $('mmPkgAll').onclick = function () { m.hidden = true; exportTaskPackage(ep().nodes.filter(function (x) { return x.type === 'video'; }), 'batch'); };
          $('mmRes').onclick = function () { m.hidden = true; $('resultsFileInput').click(); };
          $('mmExport').onclick = function () { exportProjectBackup(); m.hidden = true; };
          $('mmImport').onclick = function () { $('importProjectInput').click(); m.hidden = true; };
          $('mmReset').onclick = function () {
            if (!window.confirm('重置为初始《西游记》双集示例数据？')) return;
            localStorage.removeItem(STORAGE_KEY); state = sampleState(); state.theme = resolveTheme(); applyTheme(); showView('home'); m.hidden = true;
          };
          hydrateIcons(m);
        }
      }
    };
  });

  /* 文件上传（素材库 / 上传节点通用） */
  $('globalFileInput').onchange = function () {
    var f = this.files && this.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var kind = f.type.indexOf('video') >= 0 ? 'video' : (f.type.indexOf('audio') >= 0 ? 'audio' : 'image');
      if (uploadTargetNodeId) {
        var n = nodeById(uploadTargetNodeId);
        if (n && n.type === 'video') {
          /* 视频面板上传：建上传节点按文件类型连入（图→首/尾/参考，视频→参考视频，音频→参考音频） */
          var up = addNode('upload', { x: n.x - 340, y: n.y + (Math.random() - 0.5) * 80,
            title: '上传 · ' + f.name, prompt: '本地上传素材，连入视频节点。',
            extra: { badge: '已上传', evalStatus: 'passed',
              output: { kind: kind, value: rd.result },
              outputImage: kind === 'image' ? rd.result : null,
              config: { mediaKind: kind, ph: kind === 'video' ? 'ph-vid' : 'ph-img' } } });
          connect(up.id, 'out', n.id, 'in');
          selectedNodeId = n.id; renderNodes(); renderEdges(); renderSelectionBar();
        } else if (n) { n.output = { kind: kind, value: rd.result }; if (kind === 'image') n.outputImage = rd.result; n.badge = '已上传'; renderNodes(); if (n.type === 'image' || n.type === 'video') { selectedNodeId = n.id; renderSelectionBar(); } else openEditPanel(n.id); }
        uploadTargetNodeId = null;
      } else {
        proj().assets.unshift({ id: uid('a'), kind: kind, isTail: false, name: f.name, from: '本地上传', epName: '共用素材', value: rd.result, createdAt: Date.now() });
        if (state.viewMode === 'assets') renderAssetsView();
      }
      save(); toast('已添加素材：' + f.name);
    };
    rd.readAsDataURL(f);
    this.value = '';
  };

  $('breakdownFileInput').onchange = function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f || !breakdown) return;
    breakdown.sourceNodeId = null;
    breakdown.sourceName = f.name;
    breakdown.src = URL.createObjectURL(f);
    breakdown.shots = [];
    if (breakdown._draw) breakdown._draw('已选上传视频「' + f.name + '」（仅本次会话有效），点开始拆解');
  };

  $('importProjectInput').onchange = function () {
    var f = this.files && this.files[0];
    if (f) importProjectBackup(f);
    this.value = '';
  };
  var resultsInput = $('resultsFileInput');
  if (resultsInput) resultsInput.onchange = function () {
    var f = this.files && this.files[0];
    if (f) importResultsPackage(f);
    this.value = '';
  };

  /* 键盘快捷键 */
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var gp = $('genPicker');
      if (gp && !gp.hidden) { gp.hidden = true; gp.innerHTML = ''; return; }
      var sp = $('shortcutPanel');
      if (sp && !sp.hidden) { sp.hidden = true; sp.innerHTML = ''; return; }
      var bp = $('breakdownPanel');
      if (bp && !bp.hidden) { bp.hidden = true; bp.innerHTML = ''; return; }
      if (canvasRefMode) { exitCanvasRefMode(); toast('已退出画布参考选择'); return; }
      hidePlusMenu(); hideCtxMenu();
      var fm2 = $('featureMenu'); if (fm2) fm2.hidden = true;
      closeEditPanel(); $('moreMenu').hidden = true; closeNewProjectModal();
      if (genNodeId) { selectedNodeId = null; closeGenPanel(); renderNodes(); renderSelectionBar(); }
      return;
    }
    if (e.target.matches('input,textarea,select') || e.target.isContentEditable) return;
    var mod = e.ctrlKey || e.metaKey;
    var key = e.key.toLowerCase();
    if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && key === 'y') { e.preventDefault(); redo(); return; }
    if (state.viewMode !== 'canvas') return;
    if (mod && key === 'd') {
      e.preventDefault();
      var dn = selectedNodeId ? nodeById(selectedNodeId) : null;
      if (dn) { duplicateNode(dn); toast('已创建副本'); } else toast('先选中一个节点再按 Ctrl+D');
      return;
    }
    if (mod || e.altKey) return;
    if (e.key === '?') { e.preventDefault(); openShortcutPanel(); return; }
    if (key === 'f') { fitAll(); return; }
    var typeByKey = { '1': 'text', '2': 'image', '3': 'video', '4': 'audio' };
    if (typeByKey[e.key]) { addNode(typeByKey[e.key]); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      var delN = selectedNodeId ? nodeById(selectedNodeId) : null;
      if (delN) { e.preventDefault(); deleteNode(delN); toast('已删除节点'); }
      return;
    }
    if (e.key === 'Enter') {
      var en = selectedNodeId ? nodeById(selectedNodeId) : null;
      if (en) { if (en.type === 'director') openDirectorForNode(en); else openEditPanel(en.id); }
    }
  });
  window.addEventListener('resize', function () { applyTransform(); drawMinimap(); });

  /* 本地验证钩子：只暴露读/操作函数供无头实测，不含凭据 */
  window.__canvasTest = {
    state: function () { return state; }, ep: ep, proj: proj, nodeById: nodeById,
    addNode: addNode, connect: connect, validateNode: validateNode,
    effectiveStatus: effectiveStatus, genCfg: genCfg, passNode: passNode, rejectNode: rejectNode,
    exportTaskPackage: exportTaskPackage, importResultsPackage: importResultsPackage,
    splitNodeByDuration: splitNodeByDuration, refreshTailForNode: refreshTailForNode,
    tailToNextShot: tailToNextShot, renderNodes: renderNodes, renderEdges: renderEdges,
    view: function () { return view; }, lodTier: lodTier, fitAll: fitAll, applyTransform: applyTransform,
    select: function (id) { selectedNodeId = id; renderNodes(); renderSelectionBar(); },
    saveNow: function () { persistState(); },
    persistState: persistState, hydrateMediaIn: hydrateMediaIn,
    runCompose: runCompose, splitIdeaShots: splitIdeaShots,
    renderGenPanel: renderGenPanel, openEditPanel: openEditPanel,
    renderAssetsView: renderAssetsView, showView: showView,
    openAssistantTab: openAssistantTab, insertGenRef: insertGenRef
  };
  /* 初始化 */
  applyTheme();
  hydrateIcons(document);
  showView(state.viewMode || 'home');
  hydrateMediaIn(state).then(function () {
    markMediaLostBadges();
    if (state.viewMode === 'home') renderHome(); else renderWorkspace();
    save(); /* 旧 localStorage 内嵌媒体首次保存自动迁 IndexedDB */
  });
  /* 空闲时预加载导演台 UE 人偶模型，打开导演台不再干等 733KB */
  var preloadDirector = function () { if (window.DirectorStage && window.DirectorStage.preload) window.DirectorStage.preload(); };
  preloadDirector();
  setTimeout(preloadDirector, 600); /* 模块晚到时补一次（内部去重） */
})();
