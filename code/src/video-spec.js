/* Muse 无限画布 · 视频三模型对齐核心（批次0-4，2026-12-22）
 * 纯逻辑层：MODEL_CAPS 能力表 / 统一字段迁移 / 槽位派生 / 三级校验 /
 * 提示词按模型转换 / 任务包(jobs+assets+manifest, zip) / results 回包解析。
 * 浏览器挂 window.VideoSpec，Node 下 module.exports（可单测）。
 * 依据：《画布三模型对齐规格》《统一画布规格设计》《画布-H3生成调度方案》，
 * jobs 字段对齐 autodl-h3-pipeline-work（depends_on/use_upstream_tail/review 分类）。
 * 未核实项一律标注 unverified，不编造：校验走保守拦截/降级确认，绝不静默降级。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.VideoSpec = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* ================= 批次0：MODEL_CAPS 能力表 =================
   * maxRef* = 硬上限（超了拦截）；softRefImages = 软上限（超了降级确认）；
   * null = 未核实/不设硬上限（只警告标注）。modes: t2v/i2v-first/fl2v/ref。 */
  var MODEL_CAPS = {
    'h3-fl2va': {
      id: 'h3-fl2va', name: 'MiniMax H3 · 首尾帧 FL2VA', group: '本地 H3 (4090)',
      desc: '文生/首帧/首尾帧，像素级锚点，8步Turbo',
      modes: ['t2v', 'i2v-first', 'fl2v'],
      maxRefImages: 0, maxRefVideos: 0, maxRefAudios: 0, audioAlone: false,
      mixFlRef: 'no', duration: { min: 4, max: 15 },
      ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
      tiers: { draft: '草稿 960×544/8步', std: '标准 1344×768/8步Turbo', hero: '精选 1344×768/20步无LoRA' },
      promptStyle: 'h3-fl', audioOut: true, seed: true,
      unverified: ['画幅比例集未官方核实，按白名单保守映射']
    },
    'h3-ref2va': {
      id: 'h3-ref2va', name: 'MiniMax H3 · 全参考 Ref2VA', group: '本地 H3 (4090)',
      desc: '参考图≤9/视频≤3/音频≤3 定人物动作音色，4步Turbo',
      modes: ['ref'],
      maxRefImages: 9, maxRefVideos: 3, maxRefAudios: 3, audioAlone: false,
      mixFlRef: 'no', duration: { min: 4, max: 15 },
      ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
      tiers: { draft: '草稿 960×544/4步Turbo', std: '标准 1344×768/4步Turbo', hero: '精选 1344×768（hero步数待实测）' },
      promptStyle: 'h3-ref', audioOut: true, seed: true,
      unverified: ['画幅比例集、hero档步数待首跑实测']
    },
    'muse-video': {
      id: 'muse-video', name: 'Muse Video（内置）', group: 'Muse',
      desc: '约10秒，六段式，参考图锁脸弱，无尾帧/参考视频/音频输入',
      modes: ['t2v', 'i2v-first', 'ref'],
      maxRefImages: null, softRefImages: 3, maxRefVideos: 0, maxRefAudios: 0, audioAlone: false,
      mixFlRef: 'degrade', duration: { min: 1, max: 10, note: '约10秒不可控，时长仅作分段规划' },
      ratios: ['16:9', '9:16'],
      tiers: { draft: '无档位（提示词声明画幅）', std: '无档位（提示词声明画幅）', hero: '无档位（提示词声明画幅）' },
      promptStyle: 'muse', audioOut: true, seed: false, asciiNames: true,
      unverified: ['参考图张数上限文件未提及（暂按≤3软提示）', '首帧锚定与参考图区别、分辨率/帧率文件未提及']
    },
    'seedance-2.0': {
      id: 'seedance-2.0', name: 'Seedance 2.0', group: '云端 Seedance',
      desc: '全模态参考≤9/3/3，4–15秒，最高4K',
      modes: ['t2v', 'i2v-first', 'fl2v', 'ref'],
      maxRefImages: 9, maxRefVideos: 3, maxRefAudios: 3, audioAlone: false,
      mixFlRef: 'warn-unverified', duration: { min: 4, max: 15 },
      ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      tiers: { draft: '480p', std: '720p', hero: '1080p–4K' },
      promptStyle: 'seedance', audioOut: true, seed: null,
      unverified: ['首尾帧+全参考同请求混用未确认，暂警告分开']
    },
    'seedance-2.0-fast': {
      id: 'seedance-2.0-fast', name: 'Seedance 2.0 Fast', group: '云端 Seedance',
      desc: '2.0快速档，480p/720p',
      modes: ['t2v', 'i2v-first', 'fl2v', 'ref'],
      maxRefImages: 9, maxRefVideos: 3, maxRefAudios: 3, audioAlone: false,
      mixFlRef: 'warn-unverified', duration: { min: 4, max: 15 },
      ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      tiers: { draft: '480p', std: '720p', hero: '720p（Fast上限）' },
      promptStyle: 'seedance', audioOut: true, seed: null,
      unverified: ['首尾帧+全参考混用未确认']
    },
    'seedance-2.5': {
      id: 'seedance-2.5', name: 'Seedance 2.5', group: '云端 Seedance',
      desc: '4–30秒，参考≤30/10/10，音频可单独传',
      modes: ['t2v', 'i2v-first', 'fl2v', 'ref'],
      maxRefImages: 30, maxRefVideos: 10, maxRefAudios: 10, audioAlone: true,
      mixFlRef: 'warn-unverified', duration: { min: 4, max: 30 },
      ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      tiers: { draft: '480p', std: '720p', hero: '1080p–4K' },
      promptStyle: 'seedance', audioOut: true, seed: null,
      unverified: ['2.5引用语法未逐字核，暂沿用2.0并标注', '首尾帧+全参考混用未确认']
    },
    'seedance-2.5-flash': {
      id: 'seedance-2.5-flash', name: 'Seedance 2.5 Flash', group: '云端 Seedance',
      desc: '参考≤10/5/5，480p/720p',
      modes: ['t2v', 'i2v-first', 'fl2v', 'ref'],
      maxRefImages: 10, maxRefVideos: 5, maxRefAudios: 5, audioAlone: true,
      mixFlRef: 'warn-unverified', duration: { min: 4, max: 30 },
      ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      tiers: { draft: '480p', std: '720p', hero: '720p（Flash上限）' },
      promptStyle: 'seedance', audioOut: true, seed: null,
      unverified: ['引用语法暂沿用2.0']
    },
    'seedance-2.6': {
      id: 'seedance-2.6', name: 'Seedance 2.6', group: '云端 Seedance',
      desc: '720p/1080p/4K，参考≤30/10/10',
      modes: ['t2v', 'i2v-first', 'fl2v', 'ref'],
      maxRefImages: 30, maxRefVideos: 10, maxRefAudios: 10, audioAlone: true,
      mixFlRef: 'warn-unverified', duration: { min: 4, max: 30 },
      ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      tiers: { draft: '720p（无480p）', std: '1080p', hero: '4K' },
      promptStyle: 'seedance', audioOut: true, seed: null,
      unverified: ['引用语法暂沿用2.0', '2.6 Flash是否官方存在未确认，未列入']
    },
    'seedance-1.x': {
      id: 'seedance-1.x', name: 'Seedance 1.x（历史）', group: '云端 Seedance',
      desc: '历史兼容：方舟已下线（第三方口径），无声/1.5音画',
      modes: ['t2v', 'i2v-first', 'fl2v'],
      maxRefImages: 0, maxRefVideos: 0, maxRefAudios: 0, audioAlone: false,
      mixFlRef: 'no', duration: { min: 2, max: 12 },
      ratios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      tiers: { draft: '480p', std: '720p', hero: '1080p' },
      promptStyle: 'seedance', audioOut: false, seed: null, historical: true,
      unverified: ['Pro Fast是否支持尾帧未确认', '下线官方公告原文未核']
    },
    'kling': placeholder('kling', '可灵 Kling'),
    'veo': placeholder('veo', 'Veo'),
    'sora': placeholder('sora', 'Sora')
  };
  function placeholder(id, name) {
    return {
      id: id, name: name + '（占位未适配）', group: '云端占位',
      desc: '能力未适配，仅任务单透传并标注',
      modes: ['t2v', 'i2v-first', 'fl2v', 'ref'],
      maxRefImages: null, maxRefVideos: null, maxRefAudios: null, audioAlone: null,
      mixFlRef: 'warn-unverified', duration: { min: null, max: null },
      ratios: null, tiers: { draft: '未适配', std: '未适配', hero: '未适配' },
      promptStyle: 'plain', audioOut: null, seed: null, placeholder: true,
      unverified: ['能力表未适配，参数透传，执行方须自行核对上限']
    };
  }
  var MODEL_ORDER = ['h3-fl2va', 'h3-ref2va', 'muse-video', 'seedance-2.0', 'seedance-2.0-fast',
    'seedance-2.5', 'seedance-2.5-flash', 'seedance-2.6', 'seedance-1.x', 'kling', 'veo', 'sora'];
  var MODES = [
    { id: 't2v', name: '文生' }, { id: 'i2v-first', name: '首帧' },
    { id: 'fl2v', name: '首尾帧' }, { id: 'ref', name: '全参考' }
  ];
  var STATUS = {
    draft: { name: '草稿', cls: 'st-draft' }, queued: { name: '排队中', cls: 'st-queued' },
    running: { name: '生成中', cls: 'st-running' }, review: { name: '待验收', cls: 'st-review' },
    passed: { name: '已通过', cls: 'st-passed' }, rejected: { name: '已打回', cls: 'st-rejected' },
    stale: { name: '已过期', cls: 'st-stale' }, locked: { name: '等上游验收', cls: 'st-locked' }
  };
  /* 打回分类对齐脚本包 review.py REJECT_CATEGORIES（+机器预检） */
  var REJECT_CATS = {
    random: '随机翻车（变形/手部）：只换种子重跑',
    motion: '动作/运镜不对：改提示词再跑',
    continuity: '衔接跳：重做首尾帧图，或改首尾帧模式',
    quality: '画质不够：升档（草稿→标准→精选）',
    identity: '人物不一致：切全参考模式加参考图',
    audio: '声音问题：改声音段/参考音频',
    machine: '机器预检不过（时长/分辨率/黑帧/无音轨）',
    other: '其他：看备注'
  };
  var REF_USES = {
    image: ['人物', '服装', '场景', '道具', '风格', '构图', '首帧转参考', '尾帧转参考'],
    video: ['运镜', '动作', '节奏', '转场'],
    audio: ['配音音色', '音乐', '音效', '环境']
  };
  var MAX_AUTO_RERUNS = 3;

  function caps(modelId) { return MODEL_CAPS[modelId] || MODEL_CAPS['seedance-2.0']; }
  function modelList() {
    return MODEL_ORDER.map(function (id) {
      var c = MODEL_CAPS[id];
      return { id: c.id, name: c.name, desc: c.desc, group: c.group };
    });
  }

  /* ================= 统一字段 + 旧数据迁移（不丢） ================= */
  function parseDuration(v, fallback) {
    if (typeof v === 'number' && isFinite(v) && v > 0) return v;
    var m = String(v == null ? '' : v).match(/([\d.]+)/);
    return m ? parseFloat(m[1]) : (fallback || 5);
  }
  function emptyPromptSrc(scene) {
    return { scene: scene || '', subject: '', setting: '', beats: '', camera: '',
      sound: '', refsNote: '', limits: '', styleFrag: '', subjectLocked: false };
  }
  function migrateGen(g, node, projectRatio) {
    g = g || {};
    var isVideo = !node || node.type === 'video';
    /* 旧模型 id 迁移：seedance→2.0主力（1.x留历史项手动选），claude-default→muse-video */
    if (isVideo) {
      if (!g.model || g.model === 'seedance') { g.migratedFromModel = g.model || null; g.model = 'seedance-2.0'; }
      else if (g.model === 'claude-default') { g.migratedFromModel = g.model; g.model = 'muse-video'; }
      else if (!MODEL_CAPS[g.model]) { g.migratedFromModel = g.model; g.model = 'seedance-2.0'; }
    } else if (!g.model) g.model = 'seedream-5.5';
    if (!g.ratio) g.ratio = projectRatio || '16:9';
    if (!g.res) g.res = '2K';
    if (!g.count) g.count = 1;
    if (!g.duration) g.duration = '5s';
    if (!Array.isArray(g.refs)) g.refs = [];
    if (g.autoLink == null) g.autoLink = true;
    if (isVideo) {
      if (!g.mode) g.mode = 'auto';
      if (g.modeLocked == null) g.modeLocked = false;
      if (g.durationSec == null) g.durationSec = parseDuration(g.duration, 5);
      if (!g.resTier) g.resTier = g.res === '4K' ? 'hero' : (g.res === '1K' ? 'draft' : 'std');
      if (!g.promptSrc || typeof g.promptSrc !== 'object') {
        g.promptSrc = emptyPromptSrc(node ? (node.prompt || '') : '');
      } else {
        var base = emptyPromptSrc('');
        Object.keys(base).forEach(function (k) { if (g.promptSrc[k] == null) g.promptSrc[k] = base[k]; });
      }
      if (!g.promptOverride || typeof g.promptOverride !== 'object') g.promptOverride = {};
      if (g.seed === undefined) g.seed = null;
      if (!g.candidates) g.candidates = 1;
      if (g.negative == null) g.negative = '';
      if (!g.linkMode) g.linkMode = 'anchor';
      if (g.conflictChoice === undefined) g.conflictChoice = null;
      if (!g.seedanceLine) g.seedanceLine = 'jimeng';
      if (g.rejectCount == null) g.rejectCount = 0;
    }
    return g;
  }
  function migrateEvalStatus(s) {
    if (!s || s === 'pending') return 'draft';
    return STATUS[s] ? s : 'draft';
  }

  /* ================= 槽位派生（边是真相源） =================
   * inputs: [{edgeId,fromId,fromTitle,fromType,role,order,refUse,trim,hasOutput,value,kind}] */
  function roleKind(role) {
    if (role === '首帧' || role === '首帧(跨集)' || role === '尾帧接首帧') return 'first';
    if (role === '尾帧') return 'last';
    if (role === '参考图' || role === '构图') return 'refImage';
    if (role === '参考视频') return 'refVideo';
    if (role === '参考音频' || role === '音频') return 'refAudio';
    return 'other';
  }
  function deriveSlots(inputs) {
    var slots = { first: null, last: null, refImages: [], refVideos: [], refAudios: [],
      dupFirst: [], dupLast: [], others: [] };
    var sorted = (inputs || []).slice().sort(function (a, b) {
      var oa = a.order == null ? 1e9 : a.order, ob = b.order == null ? 1e9 : b.order;
      return oa - ob;
    });
    sorted.forEach(function (i) {
      var k = roleKind(i.role);
      if (k === 'first') { if (!slots.first) slots.first = i; else slots.dupFirst.push(i); }
      else if (k === 'last') { if (!slots.last) slots.last = i; else slots.dupLast.push(i); }
      else if (k === 'refImage') slots.refImages.push(i);
      else if (k === 'refVideo') slots.refVideos.push(i);
      else if (k === 'refAudio') slots.refAudios.push(i);
      else slots.others.push(i);
    });
    return slots;
  }
  function hasRefGroup(s) { return s.refImages.length + s.refVideos.length + s.refAudios.length > 0; }
  function inferMode(slots) {
    var ref = hasRefGroup(slots);
    if (slots.last && ref) return 'conflict';
    if (ref) return 'ref';
    if (slots.first && slots.last) return 'fl2v';
    if (slots.last) return 'fl2v';
    if (slots.first) return 'i2v-first';
    return 't2v';
  }
  /* 冲突二选一后的有效槽位：keep-fl 参考组标灰不导出；keep-ref 首/尾转参考图 */
  function effectiveSlots(slots, gen, mode) {
    var eff = { first: slots.first, last: slots.last,
      refImages: slots.refImages.slice(), refVideos: slots.refVideos.slice(),
      refAudios: slots.refAudios.slice(), excluded: [] };
    var conflict = slots.last && hasRefGroup(slots);
    if (conflict && gen && gen.conflictChoice === 'keep-fl') {
      eff.excluded = eff.refImages.concat(eff.refVideos, eff.refAudios);
      eff.refImages = []; eff.refVideos = []; eff.refAudios = [];
    } else if (conflict && gen && gen.conflictChoice === 'keep-ref') {
      var conv = [];
      if (eff.first) conv.push(Object.assign({}, eff.first, { role: '参考图', refUse: eff.first.refUse || '首帧转参考', convertedFrom: '首帧' }));
      conv = conv.concat(eff.refImages);
      if (eff.last) conv.push(Object.assign({}, eff.last, { role: '参考图', refUse: eff.last.refUse || '尾帧转参考', convertedFrom: '尾帧' }));
      eff.refImages = conv; eff.first = null; eff.last = null;
    } else if (mode === 'ref' && eff.first && !eff.last) {
      /* 全参考模式下首帧边转参考图#1（Ref2VA 参考图非精确首帧，须标注） */
      eff.refImages = [Object.assign({}, eff.first, { role: '参考图', refUse: eff.first.refUse || '首帧转参考', convertedFrom: '首帧' })]
        .concat(eff.refImages);
      eff.first = null;
    } else if (mode === 't2v') {
      eff.excluded = [eff.first, eff.last].filter(Boolean)
        .concat(eff.refImages, eff.refVideos, eff.refAudios);
      eff.first = null; eff.last = null; eff.refImages = []; eff.refVideos = []; eff.refAudios = [];
    }
    return eff;
  }

  function nearestRatio(ratio, allowed) {
    if (!allowed || !allowed.length || ratio === '智能' || allowed.indexOf(ratio) >= 0) return ratio;
    var val = function (r) {
      var p = String(r).split(':').map(Number);
      return p.length === 2 && p[1] ? p[0] / p[1] : 16 / 9;
    };
    var v = val(ratio), best = allowed[0], bd = 1e9;
    allowed.forEach(function (r) { var d = Math.abs(Math.log(val(r) / v)); if (d < bd) { bd = d; best = r; } });
    return best;
  }
  function splitSuggestion(durationSec, cap) {
    if (!cap.duration.max || durationSec <= cap.duration.max) return null;
    var n = Math.ceil(durationSec / cap.duration.max);
    var each = Math.round((durationSec / n) * 10) / 10;
    var segs = [];
    for (var i = 0; i < n; i++) segs.push(i === n - 1 ? Math.round((durationSec - each * (n - 1)) * 10) / 10 : each);
    return { count: n, segments: segs, max: cap.duration.max };
  }

  /* ================= 三级校验：errors拦截 / degradations需确认 / warnings自动映射标注 ================= */
  function validateGen(opts) {
    opts = opts || {};
    var gen = opts.gen || {};
    var slots = opts.slots || deriveSlots([]);
    var cap = caps(gen.model);
    var errors = [], warnings = [], degradations = [];
    var inferred = inferMode(slots);
    var mode = gen.modeLocked && gen.mode && gen.mode !== 'auto' ? gen.mode
      : (inferred === 'conflict' ? (gen.conflictChoice === 'keep-ref' ? 'ref'
          : gen.conflictChoice === 'keep-fl' ? 'fl2v' : 'conflict') : inferred);
    if (gen.modeLocked && gen.mode && gen.mode !== 'auto' && inferred !== 'conflict' && inferred !== gen.mode) {
      warnings.push('模式已手动锁定为「' + modeName(gen.mode) + '」，与连线推断「' + modeName(inferred) + '」不一致，按锁定模式校验');
    }
    var conflict = !!(slots.last && hasRefGroup(slots));
    if (conflict) {
      if (cap.mixFlRef === 'no' && !gen.conflictChoice) {
        degradations.push({ code: 'fl-ref-conflict', text: cap.name + ' 首尾帧与全参考不能混用：请二选一——保首尾帧（参考组标灰不导出）或保参考（首/尾转参考图，落点不保证）' });
      } else if (cap.mixFlRef === 'warn-unverified') {
        degradations.push({ code: 'fl-ref-unverified', text: cap.name + ' 首尾帧+全参考同请求混用未确认：建议分开，确认后按混用导出并标注' });
      } else if (cap.mixFlRef === 'degrade') {
        degradations.push({ code: 'fl-ref-degrade', text: cap.name + ' 无真尾帧：尾帧降级为末位参考图，落点不保证' });
      }
      if (gen.conflictChoice) {
        degradations.push({ code: 'fl-ref-choice', acked: true,
          text: '冲突已按你的选择处理：' + (gen.conflictChoice === 'keep-fl' ? '保首尾帧，参考组不导出' : '保参考，首/尾转参考图') });
      }
    }
    var eff = effectiveSlots(slots, gen, mode === 'conflict' ? 'fl2v' : mode);
    if (mode === 't2v' && eff.excluded.length) {
      degradations.push({ code: 't2v-ignore-refs', text: '文生模式将忽略已连入的 ' + eff.excluded.length + ' 个素材（素材保留不删）' });
    }
    if (slots.dupFirst.length) errors.push('「首帧」重复连入 ' + (slots.dupFirst.length + 1) + ' 条，只应保留 1 条');
    if (slots.dupLast.length) errors.push('「尾帧」重复连入 ' + (slots.dupLast.length + 1) + ' 条，只应保留 1 条');
    if (slots.last && !slots.first && mode === 'fl2v') warnings.push('只有尾帧没有首帧，建议补首帧');
    if (mode === 'ref' && slots.first && !slots.last) {
      warnings.push('全参考模式：首帧图转参考图#1（非像素级锚点）');
    }
    /* 模型模式兼容 */
    if (mode !== 'conflict' && cap.modes.indexOf(mode) < 0) {
      if (cap.id === 'h3-fl2va' && mode === 'ref') {
        if (!gen.conflictChoice) degradations.push({ code: 'model-mode', text: 'H3 FL2VA 不吃参考素材：切 Ref2VA 用全参考，或保首尾帧让参考组不导出' });
      } else if (cap.id === 'h3-ref2va' && (mode === 'fl2v' || mode === 'i2v-first' || mode === 't2v')) {
        degradations.push({ code: 'model-mode', text: 'H3 Ref2VA 只跑全参考：当前连线是「' + modeName(mode) + '」，切 FL2VA 或把图改连为参考图' });
      } else if (cap.id === 'muse-video' && mode === 'fl2v') {
        degradations.push({ code: 'muse-last-frame', text: 'Muse 无尾帧输入：尾帧降级为末位参考图+文字声明，落点不保证' });
      } else {
        errors.push(cap.name + ' 不支持「' + modeName(mode) + '」模式');
      }
    }
    /* 参考组上限 */
    var checkLimit = function (label, count, max, soft) {
      if (max != null && count > max) {
        errors.push(label + ' ' + count + ' 个，超过 ' + cap.name + ' 上限 ' + max + '（素材保留，删减或换模型后才能生成/导出）');
      } else if (soft != null && count > soft) {
        degradations.push({ code: 'soft-limit', text: label + ' ' + count + ' 个超过软提示 ' + soft + '（' + cap.name + ' 上限未核实），确认后继续' });
      } else if (max == null && soft == null && count > 0 && cap.placeholder) {
        warnings.push(label + '上限未适配（占位模型），任务单透传标注');
      }
    };
    checkLimit('参考图', eff.refImages.length, cap.maxRefImages, cap.softRefImages);
    checkLimit('参考视频', eff.refVideos.length, cap.maxRefVideos, null);
    checkLimit('参考音频', eff.refAudios.length, cap.maxRefAudios, null);
    if (cap.id === 'muse-video' && eff.refVideos.length) {
      degradations.push({ code: 'muse-ref-video', text: 'Muse 不吃参考视频：降级抽首/中/尾3帧转参考图+运镜文字（人工补），确认后导出标注' });
    }
    if (cap.id === 'muse-video' && eff.refAudios.length) {
      degradations.push({ code: 'muse-ref-audio', text: 'Muse 不接受音频输入：参考音频降级为声音氛围文字，确认后导出标注' });
    }
    /* 音频单独参考 */
    var hasVisual = !!(eff.first || eff.last || eff.refImages.length || eff.refVideos.length);
    if (eff.refAudios.length && !hasVisual) {
      if (cap.audioAlone === false) errors.push('参考音频不能单独作参考（' + cap.name + '），须至少配 1 张图或 1 个视频');
      else if (cap.audioAlone === null) warnings.push('音频单独参考是否支持未核实（占位模型）');
    }
    /* 时长 */
    var dur = parseDuration(gen.durationSec, 5);
    var effDur = dur, split = null;
    if (cap.duration.min != null && dur < cap.duration.min) {
      effDur = cap.duration.min;
      warnings.push('时长 ' + dur + 's 低于 ' + cap.name + ' 下限，钳到 ' + effDur + 's（成片可裁切）');
    }
    if (cap.duration.max != null && dur > cap.duration.max) {
      split = splitSuggestion(dur, cap);
      effDur = cap.duration.max;
      degradations.push({ code: 'duration-split',
        text: '时长 ' + dur + 's 超 ' + cap.name + ' 上限 ' + cap.duration.max + 's：建议拆 ' +
          split.count + ' 段（' + split.segments.join('+') + 's）接力，或确认钳到 ' + effDur + 's 导出' });
    }
    if (cap.duration.note) warnings.push(cap.duration.note);
    /* 比例 */
    var ratio = gen.ratio || '16:9';
    var effRatio = ratio;
    if (cap.ratios && ratio !== '智能' && cap.ratios.indexOf(ratio) < 0) {
      effRatio = nearestRatio(ratio, cap.ratios);
      warnings.push('比例 ' + ratio + ' 不在 ' + cap.name + ' 支持集，映射为最近的 ' + effRatio);
    }
    if (ratio === '智能') warnings.push('比例「智能」=跟随首帧图，无首帧时按 16:9');
    /* 锁定/过期/上游成品 */
    if (opts.lockedBy) errors.push('等上游验收：上游「' + opts.lockedBy + '」未通过，本节点锁定，禁止生成/导出');
    if (opts.stale) errors.push('已过期：上游已重做，旧尾帧链保留；先「换新尾帧」再生成/导出');
    if (opts.forExport) {
      [eff.first, eff.last].concat(eff.refImages, eff.refVideos, eff.refAudios)
        .filter(Boolean).forEach(function (i) {
          if (!i.hasOutput || !i.value) errors.push('素材本体缺失：「' + (i.fromTitle || i.fromId) + '」（' + i.role + '）上游无成品，任务包带不出本体');
          else if (String(i.value).indexOf('blob:') === 0 && !i.resolvedValue) {
            errors.push('素材是临时 blob 地址：「' + (i.fromTitle || i.fromId) + '」，导出前需转本体（画布导出会自动转，失败才报此错）');
          }
        });
    }
    if (cap.historical) warnings.push(cap.name + '：历史兼容，方舟已下线（第三方口径，未核官方原文）');
    (cap.unverified || []).forEach(function (u) { warnings.push('未核实：' + u); });
    return {
      mode: mode, inferredMode: inferred, conflict: conflict, slots: slots, effective: eff,
      errors: errors, warnings: warnings, degradations: degradations,
      effectiveDuration: effDur, effectiveRatio: effRatio, split: split, caps: cap,
      ok: errors.length === 0
    };
  }
  function modeName(m) {
    var f = MODES.filter(function (x) { return x.id === m; })[0];
    return f ? f.name : (m === 'conflict' ? '冲突态' : m);
  }

  /* ================= 提示词统一源 → 按模型转换（纯函数） ================= */
  function srcText(gen, nodePrompt) {
    var s = (gen && gen.promptSrc) || emptyPromptSrc(nodePrompt || '');
    if (!s.scene && nodePrompt) s = Object.assign({}, s, { scene: nodePrompt });
    return s;
  }
  function refLabels(eff, style, gen) {
    /* 返回 {images:[label],videos:[],audios:[],first,last} 与有效槽位同序 */
    var lab = function (kind, i) {
      if (style === 'h3-fl' || style === 'h3-ref') {
        return '<' + (kind === 'image' ? 'Picture' : kind === 'video' ? 'Video' : 'Audio') + ' ' + (i + 1) + '>';
      }
      if (style === 'seedance') {
        var cn = kind === 'image' ? '图片' : kind === 'video' ? '视频' : '音频';
        return (gen && gen.seedanceLine === 'api' ? '' : '@') + cn + (i + 1);
      }
      if (style === 'muse') return '参考图' + (i + 1) + '（ref' + (i + 1) + '.jpg）';
      return (kind === 'image' ? '图片' : kind === 'video' ? '视频' : '音频') + (i + 1);
    };
    return {
      first: eff.first ? lab('image', 0) : null,
      last: eff.last ? lab('image', eff.first ? 1 : 0) : null,
      images: eff.refImages.map(function (_, i) { return lab('image', i); }),
      videos: eff.refVideos.map(function (_, i) { return lab('video', i); }),
      audios: eff.refAudios.map(function (_, i) { return lab('audio', i); })
    };
  }
  function refsNoteAuto(eff, labels) {
    var lines = [];
    eff.refImages.forEach(function (r, i) {
      lines.push(labels.images[i] + ' 只参考' + (r.refUse || '画面') + '（' + (r.fromTitle || '') + '）');
    });
    eff.refVideos.forEach(function (r, i) {
      lines.push(labels.videos[i] + ' 只参考' + (r.refUse || '运镜/动作') + '（' + (r.fromTitle || '') + '）');
    });
    eff.refAudios.forEach(function (r, i) {
      lines.push(labels.audios[i] + ' 只参考' + (r.refUse || '音色') + '（' + (r.fromTitle || '') + '）');
    });
    return lines.join('；');
  }
  function convertPrompt(opts) {
    opts = opts || {};
    var gen = opts.gen || {};
    var cap = caps(gen.model);
    var eff = opts.effective || effectiveSlots(opts.slots || deriveSlots([]), gen, opts.mode);
    var s = srcText(gen, opts.prompt);
    var styleFrag = [s.styleFrag, opts.styleFrag].filter(Boolean).join('；');
    var labels = refLabels(eff, cap.promptStyle, gen);
    var notes = [];
    var dur = opts.effectiveDuration || parseDuration(gen.durationSec, 5);
    var ratio = opts.effectiveRatio || gen.ratio || '16:9';
    var body = [s.scene, s.subject, s.setting, s.beats, s.camera].filter(Boolean).join('。');
    if (styleFrag && body.indexOf(styleFrag) < 0) body += (body ? '。' : '') + styleFrag;
    var text = '';
    if (cap.promptStyle === 'h3-fl') {
      var frameNote = eff.first && eff.last
        ? 'Continuous motion from ' + labels.first + ' (first frame) to ' + labels.last + ' (last frame). '
        : eff.first ? 'Start exactly from ' + labels.first + ' (first frame). ' : '';
      text = 'integrated_multimodal_description: [Shot 1] ' + frameNote + body +
        (s.limits ? '。限制：' + s.limits : '') + (gen.negative ? '。禁止：' + gen.negative : '') +
        '\noverall_soundscape: ' + (s.sound || '环境音与动作拟音自然同步') +
        '\nnon_diegetic_music: N/A';
      notes.push('H3 FL2VA 三段式；首/尾帧标签 ' + [labels.first, labels.last].filter(Boolean).join(' / '));
    } else if (cap.promptStyle === 'h3-ref') {
      var defs = [];
      eff.refImages.forEach(function (r, i) {
        defs.push('<Subject ' + (i + 1) + '> 的' + (r.refUse || '外观') + '来自 ' + labels.images[i] + '（' + (r.fromTitle || '') + '）');
      });
      eff.refVideos.forEach(function (r, i) { defs.push(labels.videos[i] + ' 定' + (r.refUse || '运镜/动作')); });
      eff.refAudios.forEach(function (r, i) { defs.push(labels.audios[i] + ' 定' + (r.refUse || '音色')); });
      text = 'subject_definitions: ' + (defs.join('。') || '无参考主体') +
        '\nsummary: [reference generation] ' + (s.scene || body) +
        '\nretention_analysis: ' + (eff.refImages.map(function (_, i) { return '<Subject ' + (i + 1) + '>: fully_preserved'; }).join('. ') || 'N/A') +
        '\ndetailed_description: [Shot 1] ' + body + (s.refsNote ? '。' + s.refsNote : '') +
        (s.limits ? '。限制：' + s.limits : '') + (gen.negative ? '。禁止：' + gen.negative : '') +
        '\noverall_soundscape: ' + (s.sound || '环境音与动作拟音自然同步') +
        '\nnon_diegetic_music: N/A';
      notes.push('H3 Ref2VA 六段式；标签按参考组顺序自动编号，删/排序自动重编号');
    } else if (cap.promptStyle === 'seedance') {
      var rn = refsNoteAuto(eff, labels);
      var flNote = eff.first ? ('首帧=' + labels.first + (eff.last ? '，尾帧=' + labels.last : '') + '。') : '';
      text = flNote + body +
        (rn ? '。参考用途：' + rn : '') + (s.refsNote ? '。' + s.refsNote : '') +
        (s.sound ? '。声音：' + s.sound : '') +
        (s.limits ? '。限制：' + s.limits : '') + (gen.negative ? '。禁止：' + gen.negative : '') +
        '。时长' + dur + '秒，画幅' + ratio + '。';
      notes.push('Seedance ' + (gen.seedanceLine === 'api' ? 'API线引用「图片1/视频1/音频1」' : '即梦线引用「@图片1/@视频1/@音频1」') +
        (cap.id !== 'seedance-2.0' && cap.id !== 'seedance-2.0-fast' ? '；该版本语法未逐字核，暂沿用2.0' : ''));
    } else if (cap.promptStyle === 'muse') {
      var museRefs = eff.refImages.map(function (r, i) {
        return labels.images[i] + '只参考' + (r.refUse || '画面') + '（原名：' + (r.fromTitle || '') + '，导出改ASCII名）';
      }).join('；');
      if (eff.last) museRefs += (museRefs ? '；' : '') + '结尾画面须接近最后一张参考图（尾帧降级，落点不保证）';
      if (eff.refVideos.length) museRefs += (museRefs ? '；' : '') + '参考视频已降级抽首/中/尾3帧，运镜靠文字描述（人工补）';
      text = '【时长/画幅】约' + dur + '秒，' + ratio +
        '\n【场景】' + (s.scene || '') +
        '\n【人物】' + (s.subject || '（无人物或见参考图）') +
        '\n【场景细节】' + (s.setting || '') +
        '\n【剧情节拍】' + (s.beats || body) +
        '\n【镜头语言】' + (s.camera || '') + (styleFrag ? '。' + styleFrag : '') +
        '\n【声音】' + (s.sound || '合成音效与环境音') +
        (eff.refAudios.length ? '（参考音频已降级为氛围文字）' : '') +
        '\n【对白语言】台湾腔国语（如有对白）' +
        '\n【参考图说明】' + (museRefs || s.refsNote || '无参考图') +
        '\n【限制】' + ([s.limits, gen.negative].filter(Boolean).join('；') || '无字幕无水印');
      notes.push('Muse 六段式定稿；参考图导出改 ASCII 名 ref1.jpg… 并附映射；接续优先 resume_from_snapshot_id');
    } else {
      text = body + (s.sound ? '。声音：' + s.sound : '') +
        (s.limits ? '。限制：' + s.limits : '') + '。时长' + dur + '秒，画幅' + ratio + '。';
      notes.push('占位模型未适配：提示词透传，执行方自行核对引用语法与上限');
    }
    return { text: text, notes: notes, labels: labels };
  }

  /* ================= rev/hash（回包匹配，变了标 stale） ================= */
  function hashStr(str) {
    var h1 = 2166136261, h2 = 5381;
    str = String(str || '');
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 16777619);
      h2 = ((h2 << 5) + h2 + c) | 0;
    }
    return (h1 >>> 0).toString(16) + '-' + (h2 >>> 0).toString(16) + '-' + str.length;
  }
  function jobRev(node, gen, eff, convertedText) {
    var parts = [node.id, gen.model, gen.mode, gen.durationSec, gen.ratio, gen.resTier,
      gen.seed, convertedText];
    [eff.first, eff.last].concat(eff.refImages, eff.refVideos, eff.refAudios)
      .filter(Boolean).forEach(function (i) {
        parts.push(i.role + ':' + i.fromId + ':' + (i.refUse || '') + ':' +
          hashStr(String(i.resolvedValue || i.value || '').slice(0, 200000)));
      });
    return hashStr(parts.join('|'));
  }

  /* ================= 任务包：jobs + assets 本体 + manifest ================= */
  function extFromValue(value, kind) {
    var m = String(value || '').match(/^data:([^;,]+)/);
    var map = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
      'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/wav': 'wav', 'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };
    if (m && map[m[1]]) return map[m[1]];
    var m2 = String(value || '').split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/);
    if (m2) return m2[1].toLowerCase();
    return kind === 'video' ? 'mp4' : kind === 'audio' ? 'wav' : 'jpg';
  }
  function asciiId(id) { return String(id || 'node').replace(/[^a-zA-Z0-9_-]/g, '_'); }
  /* prepared: [{node, gen, validation, converted:{text,notes}, dependsOn:[nodeId], useUpstreamTail:bool}]
   * 返回 {manifest, jobs, files:[{path, dataUrl|text}], skipped:[{id,reason}]}；锁定/报错节点进 skipped 清单不导出 */
  function buildTaskPackage(prepared, meta) {
    meta = meta || {};
    var jobs = [], files = [], skipped = [], manifestJobs = [];
    var included = {};
    (prepared || []).forEach(function (p) { if (p.validation && p.validation.ok) included[p.node.id] = true; });
    (prepared || []).forEach(function (p) {
      var node = p.node, gen = p.gen, v = p.validation;
      if (!v || !v.ok) {
        skipped.push({ id: node.id, title: node.title, reason: v ? v.errors.join('；') : '校验未通过' });
        return;
      }
      var eff = v.effective, cap = v.caps;
      var assetPath = function (item, roleName, idx, kind) {
        if (!item) return null;
        var value = item.resolvedValue || item.value;
        var path = 'assets/' + asciiId(node.id) + '_' + roleName + (idx != null ? (idx + 1) : '') +
          '.' + extFromValue(value, kind);
        files.push({ path: path, dataUrl: value, fromId: item.fromId, role: item.role,
          title: item.fromTitle || '', refUse: item.refUse || '', trim: item.trim || null });
        return path;
      };
      var firstPath = assetPath(eff.first, 'first', null, 'image');
      var lastPath = assetPath(eff.last, 'last', null, 'image');
      var refImages = eff.refImages.map(function (r, i) { return assetPath(r, 'ref_image_', i, 'image'); });
      var refVideos = eff.refVideos.map(function (r, i) { return assetPath(r, 'ref_video_', i, 'video'); });
      var refAudios = eff.refAudios.map(function (r, i) { return assetPath(r, 'ref_audio_', i, 'audio'); });
      var rev = jobRev(node, gen, eff, p.converted.text);
      var override = gen.promptOverride && gen.promptOverride[gen.model];
      var promptText = override || p.converted.text;
      var dependsOn = (p.dependsOn || []).filter(function (d) { return included[d]; });
      var job;
      if (cap.id === 'h3-fl2va' || cap.id === 'h3-ref2va') {
        /* 与脚本包 jobs.example.jsonl 字段对齐，runner 可直接吃 */
        job = {
          id: node.id,
          mode: cap.id === 'h3-ref2va' ? 'r2v' : (v.mode === 'fl2v' ? 'flf' : v.mode === 'i2v-first' ? 'i2v' : 't2v'),
          tier: gen.resTier === 'hero' ? 'quality' : gen.resTier === 'draft' ? 'draft' : 'standard',
          duration: v.effectiveDuration,
          prompt: promptText
        };
        if (firstPath) job.first_frame = firstPath;
        if (lastPath) job.last_frame = lastPath;
        if (refImages.length) job.ref_images = refImages;
        if (refVideos.length) job.ref_videos = refVideos;
        if (refAudios.length) job.ref_audios = refAudios;
      } else {
        job = {
          id: node.id, model: gen.model, mode: v.mode,
          duration: v.effectiveDuration, ratio: v.effectiveRatio, res_tier: gen.resTier,
          tier_label: cap.tiers[gen.resTier] || gen.resTier,
          prompt: promptText
        };
        if (firstPath) job.first_frame = firstPath;
        if (lastPath) job.last_frame = lastPath;
        if (refImages.length) job.ref_images = refImages;
        if (refVideos.length) job.ref_videos = refVideos;
        if (refAudios.length) job.ref_audios = refAudios;
        if (cap.id.indexOf('seedance') === 0) job.seedance_line = gen.seedanceLine || 'jimeng';
        if (cap.id === 'muse-video') {
          job.ascii_ref_names = refImages.map(function (_, i) { return 'ref' + (i + 1) + '.jpg'; });
          if (p.snapshotId) job.resume_from_snapshot_id = p.snapshotId;
        }
      }
      if (gen.seed != null && cap.seed) job.seed = gen.seed;
      if (dependsOn.length) job.depends_on = dependsOn;
      if (p.useUpstreamTail && dependsOn.length) job.use_upstream_tail = true;
      if (gen.candidates > 1) job.candidates = gen.candidates;
      /* 画布侧追溯字段（runner 忽略未知字段） */
      job.canvas_rev = rev;
      job.canvas_hash = rev;
      job.canvas_title = node.title;
      job.canvas_model = gen.model;
      job.canvas_mode = v.mode;
      job.canvas_link_mode = gen.linkMode || 'anchor';
      job.canvas_degradations = v.degradations.map(function (d) { return d.text; });
      job.canvas_warnings = v.warnings.slice();
      job.canvas_prompt_notes = p.converted.notes.slice();
      if (override) job.canvas_prompt_override = true;
      jobs.push(job);
      manifestJobs.push({ id: node.id, title: node.title, model: gen.model, mode: v.mode,
        rev: rev, hash: rev, depends_on: dependsOn, use_upstream_tail: !!job.use_upstream_tail,
        degradations: job.canvas_degradations, warnings: v.warnings });
      p._rev = rev;
    });
    /* 排序：独立先行填空、同模型排一起、链式按依赖拓扑（不抢跑由 depends_on+验收门保证） */
    jobs = sortJobs(jobs);
    var manifest = {
      package_version: 1, kind: meta.kind || 'generic',
      created_at: new Date().toISOString(),
      project: meta.project || '', episode: meta.episode || '',
      note: '素材本体在 assets/（修旧任务单500字截断传不出图）；degradations 为已确认降级，执行方不得静默再降级；' +
        '回包 results.json 按 id+canvas_rev/hash 匹配，变了画布标 stale。H3 包 jobs.jsonl 可直接喂 autodl-h3-pipeline-work runner。',
      jobs: manifestJobs, skipped: skipped,
      assets: files.map(function (f) { return { path: f.path, fromId: f.fromId, role: f.role, title: f.title, refUse: f.refUse, trim: f.trim }; })
    };
    var outFiles = [
      { path: 'manifest.json', text: JSON.stringify(manifest, null, 2) },
      { path: 'jobs.jsonl', text: jobs.map(function (j) { return JSON.stringify(j); }).join('\n') + (jobs.length ? '\n' : '') },
      { path: 'jobs.json', text: JSON.stringify(jobs, null, 2) },
      { path: 'README.txt', text: '任务包：jobs.jsonl 一行一条；assets/ 为素材本体；manifest.json 含 rev/hash/degradations/跳过清单。\n' +
        '生成完回包：results.json + outputs/ 成片与尾帧，打 zip 导入画布「导入回包」。results 格式见 manifest.note 与画布文档。\n' }
    ].concat(files);
    return { manifest: manifest, jobs: jobs, files: outFiles, skipped: skipped };
  }
  function sortJobs(jobs) {
    var byId = {};
    jobs.forEach(function (j) { byId[j.id] = j; });
    var depth = {};
    var calc = function (j, seen) {
      if (depth[j.id] != null) return depth[j.id];
      if (seen[j.id]) return 0;
      seen[j.id] = true;
      var d = 0;
      (j.depends_on || []).forEach(function (dep) {
        if (byId[dep]) d = Math.max(d, calc(byId[dep], seen) + 1);
      });
      depth[j.id] = d;
      return d;
    };
    return jobs.slice().sort(function (a, b) {
      var da = calc(a, {}), db = calc(b, {});
      if (da !== db) return da - db;
      var ma = a.canvas_model || '', mb = b.canvas_model || '';
      return ma < mb ? -1 : ma > mb ? 1 : 0;
    });
  }

  /* ================= ZIP（store 无压缩，浏览器/Node 通用） ================= */
  var CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = [];
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        CRC_TABLE[n] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function strBytes(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return new Uint8Array(Buffer.from(s, 'utf8'));
  }
  function bytesStr(b) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(b);
    return Buffer.from(b).toString('utf8');
  }
  function base64Bytes(b64) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesBase64(bytes) {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    var s = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(s);
  }
  function fileBytes(f) {
    if (f.bytes) return f.bytes;
    if (f.text != null) return strBytes(f.text);
    if (f.dataUrl) {
      var m = String(f.dataUrl).match(/^data:([^;,]*)(;base64)?,(.*)$/s);
      if (m) return m[2] ? base64Bytes(m[3]) : strBytes(decodeURIComponent(m[3]));
      return strBytes(String(f.dataUrl));
    }
    return new Uint8Array(0);
  }
  function zipStore(files) {
    var chunks = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = strBytes(f.path), data = fileBytes(f), crc = crc32(data);
      var head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true);
      head.setUint16(6, 0x0800, true); head.setUint16(8, 0, true);
      head.setUint32(14, crc, true); head.setUint32(18, data.length, true);
      head.setUint32(22, data.length, true); head.setUint16(26, name.length, true);
      chunks.push(new Uint8Array(head.buffer), name, data);
      var cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true);
      cen.setUint32(24, data.length, true); cen.setUint16(28, name.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cenSize = central.reduce(function (a, c) { return a + c.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
    var all = chunks.concat(central, [new Uint8Array(end.buffer)]);
    var total = all.reduce(function (a, c) { return a + c.length; }, 0);
    var out = new Uint8Array(total), pos = 0;
    all.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }
  /* 只解 store 方法（本画布导出的包与脚本回包约定 store；deflate 包明确报错不假装） */
  function unzipStore(bytes) {
    var files = {}, pos = 0;
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    while (pos + 30 <= bytes.length && dv.getUint32(pos, true) === 0x04034b50) {
      var method = dv.getUint16(pos + 8, true);
      var size = dv.getUint32(pos + 18, true);
      var nameLen = dv.getUint16(pos + 26, true);
      var extraLen = dv.getUint16(pos + 28, true);
      var name = bytesStr(bytes.subarray(pos + 30, pos + 30 + nameLen));
      var dataStart = pos + 30 + nameLen + extraLen;
      if (method !== 0) throw new Error('zip 内「' + name + '」是压缩存储(method=' + method + ')，本画布只解 store 包；请用 zip -0 重新打包回包');
      files[name] = bytes.subarray(dataStart, dataStart + size);
      pos = dataStart + size;
    }
    if (!Object.keys(files).length) throw new Error('不是有效的 zip 包（无本地文件头）');
    return files;
  }
  function mimeFromPath(path) {
    var ext = String(path).split('.').pop().toLowerCase();
    return { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
      wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', json: 'application/json' }[ext] ||
      'application/octet-stream';
  }
  function bytesDataUrl(bytes, path) {
    return 'data:' + mimeFromPath(path) + ';base64,' + bytesBase64(bytes);
  }

  /* ================= results 回包解析 =================
   * 约定：zip(store) 内 results.json + outputs/*；或单个 results JSON。
   * results: [{id|nodeId, rev|canvas_rev, hash|canvas_hash, status, output, tail_frame,
   *            seed, snapshot_id, machineCheck:{ok,...}, note}]，output/tail_frame 为包内路径或 dataURL。 */
  function parseResultsPackage(bytes, fileName) {
    var isZip = bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4B;
    var doc, files = {};
    if (isZip) {
      files = unzipStore(bytes);
      var key = Object.keys(files).filter(function (k) { return /(^|\/)results\.json$/.test(k); })[0];
      if (!key) throw new Error('回包 zip 里没有 results.json');
      doc = JSON.parse(bytesStr(files[key]));
    } else {
      doc = JSON.parse(bytesStr(bytes));
    }
    var list = Array.isArray(doc) ? doc : (doc.results || doc.jobs || []);
    if (!Array.isArray(list) || !list.length) throw new Error('results.json 里没有 results 数组');
    var resolve = function (v) {
      if (!v || typeof v !== 'string') return null;
      if (v.indexOf('data:') === 0 || v.indexOf('http') === 0) return v;
      var hit = files[v] || files[Object.keys(files).filter(function (k) {
        return k.endsWith('/' + v) || v.endsWith('/' + k);
      })[0]];
      return hit ? bytesDataUrl(hit, v) : null;
    };
    return list.map(function (r) {
      return {
        id: r.id || r.nodeId || r.node_id,
        rev: r.rev || r.canvas_rev || null,
        hash: r.hash || r.canvas_hash || null,
        status: r.status || 'review',
        output: resolve(r.output || r.output_video || r.video),
        outputPath: r.output || r.output_video || r.video || null,
        tailFrame: resolve(r.tail_frame || r.tailFrame),
        seed: r.seed != null ? r.seed : null,
        snapshotId: r.snapshot_id || r.snapshotId || null,
        machineCheck: r.machineCheck || r.machine_check || r.qc || null,
        note: r.note || ''
      };
    });
  }

  /* 机器预检（回填时）：只查能查的，查不了标未测不假装 */
  function machineCheckTake(take, cap) {
    var mc = take.machineCheck || {};
    var checks = [];
    checks.push({ name: '成片本体', ok: !!take.output, note: take.output ? '已回填' : '无成片' });
    checks.push({ name: '尾帧可抽/已带', ok: !!take.tailFrame, note: take.tailFrame ? '回包带尾帧' : '回包未带尾帧，画布可再抽（未测）' });
    if (mc.duration != null) checks.push({ name: '时长', ok: true, note: mc.duration + 's' });
    else checks.push({ name: '时长', ok: null, note: '未测（回包未报）' });
    if (mc.blackFrame != null) checks.push({ name: '黑帧', ok: !mc.blackFrame, note: mc.blackFrame ? '检出黑帧' : '无黑帧' });
    else checks.push({ name: '黑帧', ok: null, note: '未测' });
    if (cap && cap.audioOut) {
      checks.push({ name: '音轨', ok: mc.hasAudio != null ? !!mc.hasAudio : null,
        note: mc.hasAudio != null ? (mc.hasAudio ? '有音轨' : '无音轨') : '未测' });
    }
    var failed = checks.some(function (c) { return c.ok === false && c.name !== '尾帧可抽/已带'; });
    return { ok: !failed && !!take.output, checks: checks };
  }

  return {
    MODEL_CAPS: MODEL_CAPS, MODEL_ORDER: MODEL_ORDER, MODES: MODES, STATUS: STATUS,
    REJECT_CATS: REJECT_CATS, REF_USES: REF_USES, MAX_AUTO_RERUNS: MAX_AUTO_RERUNS,
    caps: caps, modelList: modelList, modeName: modeName,
    parseDuration: parseDuration, emptyPromptSrc: emptyPromptSrc,
    migrateGen: migrateGen, migrateEvalStatus: migrateEvalStatus,
    roleKind: roleKind, deriveSlots: deriveSlots, inferMode: inferMode,
    effectiveSlots: effectiveSlots, validateGen: validateGen,
    convertPrompt: convertPrompt, refLabels: refLabels, splitSuggestion: splitSuggestion,
    hashStr: hashStr, jobRev: jobRev, buildTaskPackage: buildTaskPackage, sortJobs: sortJobs,
    zipStore: zipStore, unzipStore: unzipStore, parseResultsPackage: parseResultsPackage,
    machineCheckTake: machineCheckTake, extFromValue: extFromValue
  };
});
