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
    jelly: '果冻/软弹/没重量：只改动作描述——发力链蹬地拧腰胯、双脚踩实、身体结实有重量',
    slowmo: '慢动作拖沓/站桩对挥：只改时长与节奏——压到武打档1.5–2.5s、全程正常速度',
    noimpact: '打空气/无打击感：只改接触点——真碰到+受击后滑半步+火花尘环+命中声对齐',
    axis: '轴线/方向反打：只改站位锁定——左右站位与运动方向跨镜不变',
    vfx: '特效糊/大招无因果：只改特效层级——普通命中3层、重击4层、大招5层且离手→穿越→被挡→改变状态',
    crowd: '一对多排队送/人数乱：只改压力接力——始终一人压上、其余压缩空间，双威胁同框，人数锁定',
    other: '其他：看备注'
  };
  var REF_USES = {
    image: ['人物', '服装', '场景', '道具', '风格', '构图', '首帧转参考', '尾帧转参考'],
    video: ['运镜', '动作', '节奏', '转场'],
    audio: ['配音音色', '音乐', '音效', '环境']
  };
  var MAX_AUTO_RERUNS = 3;

  /* ================= 动作质量规则（防果冻/防慢动作/打击感/连贯，默认行为） =================
   * 提炼自 canvas-action-director / video-director / muse-video-skill / continuous_ai_video：
   * 一镜一个主动作、四格起势→加速→命中→收势、正常速度、真接触+受击反冲、尾帧接力、
   * 身份参考回基准图、角色卡逐字复用、风格契约全片一句、道具特征位置锁定。 */
  var PACE_PRESETS = {
    drama: { id: 'drama', name: '文戏舒缓', durMin: 4, durMax: 8, beatSec: 1.5,
      speed: '全程正常速度、舒缓呼吸感，禁止拖沓站桩，动作有完整起势与收势',
      feedback: '环境微动一行：衣袂、发丝、尘埃/水波随动作轻轻飘动（主体静则环境动）',
      negative: '换脸、人数变化、穿模、橡皮肢体、悬空滑行、文字字幕水印' },
    normal: { id: 'normal', name: '正常动作', durMin: 2.5, durMax: 5, beatSec: 1.0,
      speed: '全程正常速度，禁止全程慢动作；起势蓄力→陡加速→命中→收势停住，节奏干脆不拖沓',
      feedback: '命中要有反馈：接触点火花/尘环/水花、衣摆甩动、受击者后滑半步；发力链蹬地拧腰胯传到手臂/兵器；双脚踩实地面不滑行不悬空；身体结实有重量，禁止果冻软弹；环境微动：衣袂发丝尘埃随动作飘动；声音与命中帧对齐：破风声+撞击声落在接触瞬间',
      negative: '全程慢动作拖沓、果冻软弹、橡皮肢体、悬空滑行、打空气（必须真接触）、换脸、穿模、文字字幕水印' },
    combat: { id: 'combat', name: '武打快切', durMin: 1.5, durMax: 2.5, burstMin: 0.8, burstMax: 1.2, beatSec: 0.8,
      speed: '全程正常速度快切，禁止全程慢动作、禁止5秒站桩对挥；仅命中瞬间极短顿挫后立即恢复正常速度',
      feedback: '四格：起势蓄力→陡加速→命中（镜头轻震+火花/尘环/水花+衣摆甩动）→受击者后滑半步→收势停住；发力链蹬地拧腰胯传到手臂/兵器；双脚踩实地面不滑行不悬空；身体结实有重量，禁止果冻软弹；环境微动：衣袂发丝尘埃随动作飘动；声音与命中帧对齐：破风声+撞击声落在接触瞬间',
      negative: '慢动作拖沓、站桩对挥、果冻软弹、橡皮肢体、悬空滑行、打空气（必须真接触）、换脸、穿模、文字字幕水印' },
    impact: { id: 'impact', name: '命中慢镜', durMin: 1.5, durMax: 3, beatSec: 0.8, manual: true,
      speed: '全程正常速度，仅命中瞬间短暂慢镜（约0.2–0.3秒）后立即恢复正常速度，禁止全程慢动作',
      feedback: '四格：起势蓄力→陡加速→命中慢镜（接触点火花/尘环/水花定格放大、镜头轻震、衣摆甩动）→恢复正常速度受击者后滑半步→收势停住；发力链蹬地拧腰胯；双脚踩实不滑行不悬空；身体结实有重量，禁止果冻软弹；声音与命中帧对齐：破风声+撞击声落在接触瞬间',
      negative: '全程慢动作拖沓、果冻软弹、橡皮肢体、悬空滑行、打空气（必须真接触）、换脸、穿模、文字字幕水印' }
  };
  var PACE_ORDER = ['drama', 'normal', 'combat', 'impact'];
  var EMPTY_WORDS = ['高质量', '电影感', '史诗感', '8K', '8k', '流畅打斗'];
  var COMBAT_VERBS = ['打', '踢', '劈', '砍', '刺', '扫', '拳', '掌', '腿', '剑', '刀', '枪', '棍', '棒', '格挡', '闪避', '击', '撞', '摔', '擒', '挥', '斩', '挡', '躲', '攻', '战', '斗', '杀', '射', '箭'];
  var ACCEPT_CHECKLIST = [
    { id: 'head-tail', label: '首帧接上镜尾帧', hint: '人物位置/朝向/持物/光影与上镜尾帧一致，无跳变' },
    { id: 'contact', label: '接触帧真碰到', hint: '兵器/拳脚真接触，有受击反冲，命中瞬间是全镜最快一帧' },
    { id: 'tail-pose', label: '尾帧收势停住', hint: '收势完成态清晰，可作下一镜首帧' },
    { id: 'axis', label: '轴线方向不反打', hint: '左右站位、面朝方向、运动方向跨镜一致' },
    { id: 'identity', label: '身份/人数/肢体/道具', hint: '脸、发型、服装、人数、手部、道具与锚点物（怀中物）特征位置不变，不丢不换手' },
    { id: 'scene-dna', label: '场景DNA不穿帮', hint: '地标/光源方向/地面破坏状态跨镜一致，破坏只增不减' },
    { id: 'state-handoff', label: '状态交接单齐', hint: '尾帧位置/朝向/持手武器/伤势/破坏程度可直接接下一镜' },
    { id: 'params', label: '参数核对', hint: '时长/画幅/模型档位与任务包一致，声音与命中帧对齐' }
  ];
  function paceOf(gen) {
    var id = gen && gen.pace;
    if (id === 'impact' && !(gen && gen.impactSlowmo)) id = 'combat'; /* 命中慢镜手动开关默认关 */
    return PACE_PRESETS[id] || PACE_PRESETS.normal;
  }
  function combatScore(text) {
    var t = String(text || ''), n = 0;
    COMBAT_VERBS.forEach(function (v) { if (t.indexOf(v) >= 0) n++; });
    return n;
  }
  function suggestPace(text, track) {
    if (track === 'art') return 'drama';
    return combatScore(text) >= 2 ? 'combat' : 'normal';
  }

  /* 打戏全家桶对照补齐（2026-12-22）：流派/开场钩子/特效分层/一对多压力/场景DNA/状态交接。
   * 方法借鉴公开 skill 思路自写（seedance-fight-scenes 的2秒钩子与流派、silver 的压力接力与特效分层、
   * fight-scene-director 的轨迹站位），未复制原文、未安装外部 skill。 */
  /* 水墨风（Nathan 2026-12-22，以《梁祝》原片为准）：不是武打快，是把一生/完整故事压缩快放——
   * 几秒一镜意象蒙太奇、意象转场、朱红贯穿、音乐节拍切镜、一镜一个动作结束在完成态。
   * 与武打快切分开：这是叙事压缩，不是打斗加速。选了才注入，默认不强制。 */
  var INK_FRAG = '国风水墨叙事快剪：木版年画+老国漫水墨，粗黑墨线，宣纸纹理，朱红/靛蓝/赭黄/墨绿平涂色块，朱红色贯穿全片作情感线索';
  function isInkStyle(text) { return /水墨|墨色晕染|宣纸/.test(String(text || '')); }
  function inkInjectLine(text) {
    if (!isInkStyle(text)) return '';
    return '【水墨叙事快剪】把完整故事压缩快放：几秒一镜意象蒙太奇，每镜只讲一个人生节点，' +
      '意象转场衔接自然（上镜尾帧的物象引出下镜，如红盖头→铜镜→竹林→书页→朱门→化蝶），朱红物象跨镜复现串起情绪；' +
      '音乐节拍切镜，缓推/横移为主不乱摇，一镜一个动作并结束在完成态，尾帧留作下镜首帧；' +
      '人物粗黑墨线轮廓清楚不糊成一团，晕染只在背景与转场处，特效是墨迹晕染不是发光粒子；无台词靠画面与音乐叙事，禁止写实摄影感、禁止整幅糊成灰团。';
  }
  var FIGHT_STYLES = [
    { id: 'xianxia', name: '仙侠法术', keys: ['仙', '法术', '御剑', '灵力', '剑气', '阵法', '飞升', '天兵', '悟空', '金箍棒'],
      line: '仙侠打法：法术/剑气必须有来源与轨迹（起手结印或兵器蓄光→离体穿越→命中改变状态），衣袂发丝受气浪方向一致，禁止无来源满屏光污染' },
    { id: 'sword', name: '刀剑兵器', keys: ['剑', '刀', '斩', '劈', '刺', '格挡'],
      line: '兵器打法：写清持手、刃口朝向、挥砍弧线与格挡角度，碰撞火花沿接触点迸开，兵器反弹回收势，禁止兵器穿体/换手' },
    { id: 'staff', name: '长兵器', keys: ['枪', '棍', '棒', '矛', '戟', '横扫'],
      line: '长兵器打法：双手握点与力臂清楚，横扫带身体旋转与步法跟进，杆身弯曲回弹有重量，禁止杆身橡皮弯折' },
    { id: 'ranged', name: '远程射击', keys: ['射', '箭', '枪击', '炮', '狙'],
      line: '远程打法：瞄准线、弹道/箭道、命中点三点一线，射手有后坐与呼吸停顿，禁止弹道拐弯打空气' },
    { id: 'mecha', name: '机甲怪兽', keys: ['机甲', '怪兽', '巨兽', '机器人', '高达'],
      line: '重型打法：每一步地面震动尘土扬起，关节液压迟滞与金属摩擦声，动作慢半拍但力量大，禁止轻飘如纸' },
    { id: 'unarmed', name: '拳脚格斗', keys: ['拳', '掌', '踢', '腿', '摔', '擒', '肘', '膝'],
      line: '拳脚打法：步法先行、髋部旋转发力、接触点与受击部位对准，组合拳每一下都有落点与回收，禁止手脚穿模' }
  ];
  function detectFightStyle(text) {
    var t = String(text || '');
    for (var i = 0; i < FIGHT_STYLES.length; i++) {
      var st = FIGHT_STYLES[i];
      for (var k = 0; k < st.keys.length; k++) if (t.indexOf(st.keys[k]) >= 0) return st;
    }
    return null;
  }
  function isCrowdFight(text) {
    return /一对多|围攻|群战|众人|三人|四人|五人|天兵|士兵|群|围住|包围/.test(String(text || ''));
  }
  /* 赵子龙长坂坡参考片补缺（2026-12-22，暗黑水墨动漫/雨夜火海/怀抱阿斗/白马冲阵）：
   * 已有环境微动/道具锁定/0.5秒钩子不重复；只补持续氛围层、锚点物贯穿、坐骑冲阵，
   * 且按关键词条件注入，普通打戏不加长提示词（防稀释）。 */
  function hasBattleAtmo(text) {
    return /雨夜|暴雨|火海|战场|烟尘|硝烟|风沙|暴雪|烽火|火光冲天/.test(String(text || ''));
  }
  function hasAnchorProp(text) {
    return /怀抱|抱着|怀中|襁褓|阿斗|婴儿|背着孩子|护着孩子|信物|锚点物/.test(String(text || ''));
  }
  function hasMount(text) {
    return /骑马|白马|战马|坐骑|冲阵|骑乘|马背上/.test(String(text || ''));
  }
  function isUltimate(text) { return /大招|绝招|必杀|爆发|终极|全力一击/.test(String(text || '')); }
  /* 打戏注入行：仅打斗镜生效（武打/命中档或打斗动词够多），文戏不套 */
  function fightInjectLine(gen, text) {
    var pace = paceOf(gen);
    var t = String(text || '');
    if (!(pace.id === 'combat' || pace.id === 'impact' || combatScore(t) >= 3)) return '';
    var style = detectFightStyle(t);
    /* 精简版（2026-12-22 实测1258字重复注入稀释后收紧）：每条只说一遍，模型才吃得下 */
    var parts = ['【打戏导演】开场0.5秒钩子：眼部或武器特写起手，或交代谁打谁/距离/武器，不站桩'];
    if (style) parts.push(style.line);
    if (hasBattleAtmo(t)) parts.push('战场氛围层持续运动：雨幕/火光/烟尘全程不停且方向一致，勾人物轮廓但不遮挡接触点，禁止氛围忽有忽无');
    if (hasAnchorProp(t)) parts.push('锚点物贯穿：怀中物全程不丢、不换位、不换手，护物手固定另一手持械，跨镜位置与朝向一致');
    if (hasMount(t)) parts.push('坐骑冲阵：马步与骑手起伏同节奏，缰绳手不松，马蹄落点扬尘，冲势方向跨镜不变，禁止马腿滑行/骑手漂移');
    parts.push('命中中景保接触点入画，特写只给起势，峰值不乱摇');
    parts.push(isUltimate(t)
      ? '特效5层：蓄光→离手穿越→被挡→爆发→改变对手状态（击退/倒地）'
      : '特效3层：接触闪光+尘屑火花+衣摆甩动，重击加地面破坏，禁止糊成一团');
    if (isCrowdFight(t)) parts.push('一对多压力接力：不排队送，始终一人压上、其余压缩空间，双威胁同框，人数锁定');
    parts.push('场景DNA与破坏状态跨镜不变（只增不减）；尾帧交接位置/朝向/持手/伤势给下一镜');
    return parts.join('。') + '。';
  }
  function emptyWordHits(text) {
    var t = String(text || '');
    return EMPTY_WORDS.filter(function (w) { return t.indexOf(w) >= 0; });
  }
  /* 时长估算：对白句数×1.3 + 动作节拍×0.8–1.5（按档）；武打1.5–2.5s、爆发0.8–1.2s */
  function estimateShotDuration(opts) {
    opts = opts || {};
    var pace = PACE_PRESETS[opts.pace] || PACE_PRESETS.normal;
    var dialogue = opts.dialogueLines || 0;
    var beats = Math.max(1, opts.beats || 1);
    var sec = dialogue * 1.3 + beats * pace.beatSec;
    if (opts.burst && pace.burstMin) sec = Math.min(Math.max(sec, pace.burstMin), pace.burstMax);
    else sec = Math.min(Math.max(sec, pace.durMin), pace.durMax + dialogue * 1.3);
    return Math.round(sec * 10) / 10;
  }
  /* 动作质量注入行：每档绑定速度配比/反馈句/负面清单 + 连贯锁定行 */
  function paceInjectLine(gen, styleContract, text, styleFrag) {
    var pace = paceOf(gen);
    var fight = fightInjectLine(gen, text || '');
    /* 有打戏行时反馈收短，避免四格/接触点在正文、动作质量、打戏导演三处重复（实测稀释） */
    var feedback = fight
      ? '四格起势蓄力→陡加速→命中镜头轻震→受击后滑半步→收势；发力链蹬地拧腰胯，双脚踩实不滑行，身体结实有重量禁果冻，命中声与命中帧对齐'
      : pace.feedback;
    var lock = '锁定：脸/发型/服装、人数、道具与场景光线不变，身份参考回基准图、角色卡逐字复用' +
      (styleContract ? '；风格契约：' + styleContract : '') +
      '；尾帧收势作下一镜首帧，方向跨镜延续';
    var ink = inkInjectLine((styleFrag || '') + ' ' + (styleContract || '') + ' ' + (text || ''));
    /* 水墨叙事非打戏：不用命中/受击反馈（与红盖头静坐类镜头冲突），换叙事压缩口径 */
    var inkNarrative = ink && !fight;
    var speed = inkNarrative ? '叙事压缩快放：几秒一镜、音乐节拍切镜，镜内动作正常速度完整走完，不慢动作拖沓' : pace.speed;
    if (inkNarrative) feedback = '一镜一个动作结束在完成态，环境微动（烛光/衣袂/水波/书页随节拍轻动）';
    var negative = inkNarrative ? '慢动作拖沓、站桩空镜、换脸、穿模、写实摄影感、文字字幕水印' : pace.negative;
    return '【动作质量·' + pace.name + '】' + speed + '。' + feedback + '。' + lock +
      '。禁止：' + negative + '。' + (fight || '') + ink;
  }
  /* 导演助手拆镜：按节拍拆句（不整句复读）、每镜四格+end_pose+受击反应+轴线方向跨镜传递 */
  function planShots(idea, opts) {
    opts = opts || {};
    var track = opts.track || 'story';
    var paceId = opts.pace || suggestPace(idea, track);
    if (paceId === 'narrative') paceId = 'normal';
    if (paceId === 'ambient') paceId = 'drama';
    var pace = PACE_PRESETS[paceId] || PACE_PRESETS.normal;
    var clean = String(idea || '').trim() ||
      (track === 'art' ? '清晨薄雾漫过冷杉山谷，一束金光穿透云隙缓慢推进' : '主角跃入场中起势横扫，震退前排对手，稳落中轴收势');
    var clauses = clean.split(/[。；;！!？?\n]+/).map(function (x) { return x.trim(); })
      .filter(Boolean);
    if (clauses.length === 1) {
      var sub = clauses[0].split(/[，,、]+/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (sub.length > 1) clauses = sub;
    }
    var count = opts.count > 0 ? opts.count : Math.max(3, Math.min(6, clauses.length || 4));
    var lensList = track === 'art' ? ['24mm 远景', '35mm 全景', '50mm 中景', '85mm 局部']
      : ['28mm 全景', '35mm 中景', '50mm 近景', '24mm 跟拍'];
    var isCombat = paceId === 'combat' || paceId === 'impact';
    var fightStyle = isCombat ? detectFightStyle(clean) : null;
    var crowd = isCombat && isCrowdFight(clean);
    var ultimate = isCombat && isUltimate(clean);
    var shots = [];
    for (var i = 0; i < count; i++) {
      /* 节拍分配：子句轮流归镜，每镜只拿自己的节拍，不复读整句 */
      var mine = clauses.filter(function (_, k) { return k % count === i; });
      var beatText = mine.join('，') || clauses[i % clauses.length];
      var dialogue = (beatText.match(/[「“][^」”]*[」”]/g) || []).length +
        (/[说喊叫吼道]/.test(beatText) ? 1 : 0);
      var verbCount = combatScore(beatText);
      var burst = /爆发|一击|秒杀|瞬/.test(beatText);
      var dur = estimateShotDuration({ pace: paceId, beats: isCombat ? 2 : 2,
        dialogueLines: dialogue, burst: burst });
      var startPose = isCombat ? '起势：压低重心、右脚蹬地蓄力、视线锁住对手（画面左侧，面朝右）'
        : '起势：主体进入画面左侧站定，面朝右，呼吸放稳';
      var accelerate = isCombat ? '加速：拧腰胯陡加速出手，衣摆甩动，破风声起'
        : '加速：动作/光影缓慢推进，环境微动（衣袂/发丝/雾气）';
      var impact = isCombat ? '命中：真接触瞬间镜头轻震，火花/尘环迸开，撞击声与命中帧对齐' +
          (paceId === 'impact' ? '（仅此瞬间短暂慢镜，随即恢复正常速度）' : '（极短顿挫后恢复正常速度）')
        : '命中/落点：动作到达可见完成态，画面重心落稳';
      var receiver = isCombat ? '受击反应：对手被震得后滑半步、格挡兵器下沉、尘埃扬起'
        : '受击/环境反应：周围元素随动作轻轻回应（雾散/水波/枝叶）';
      var endPose = isCombat ? '收势停住：主角重心落稳、兵器停在身侧、视线仍锁对手，留作下一镜首帧'
        : '收势停住：画面定格在呼吸感完成态，留作下一镜首帧';
      shots.push({
        no: i + 1, lens: lensList[i % lensList.length], pace: paceId,
        dur: dur.toFixed(1) + 's', durationSec: dur,
        title: (track === 'art' ? '意境镜 ' : '分镜 ') + (i + 1),
        beat: beatText,
        start_pose: startPose, accelerate: accelerate, impact: impact,
        receiver_reaction: receiver, end_pose: endPose,
        screen_left: '主角', screen_right: isCombat ? '对手' : '环境/光源',
        facing: '主角面朝右' + (isCombat ? '、对手面朝左' : ''),
        motion_direction: '左→右（跨镜不变，不越轴）',
        splitHint: verbCount > 3 ? '本镜动作动词偏多（一镜一个主动作），建议拆镜' : '',
        fight_style: fightStyle ? fightStyle.name : '',
        ink: isInkStyle(clean),
        hook: (isCombat && i === 0) ? '开场钩子：0.5秒眼部或武器特写起手，或交代对手/距离/武器，直接进动作不站桩' : '',
        atmosphere_rule: (isCombat && hasBattleAtmo(clean)) ? '战场氛围层：雨幕/火光/烟尘持续运动方向一致，不遮挡接触点' : '',
        anchor_rule: (isCombat && hasAnchorProp(clean)) ? '锚点物贯穿：怀中物不丢不换位不换手，护物手固定' : '',
        mount_rule: (isCombat && hasMount(clean)) ? '坐骑冲阵：马步与骑手同节奏，缰绳手不松，冲势方向不变' : '',
        camera_rule: isCombat ? '命中用中景保接触点入画，特写只给起势，峰值不乱摇' : '',
        vfx: isCombat ? (ultimate ? '特效5层：蓄光→离手→被挡→爆发→状态改变' : '特效3层：接触闪光+尘屑火花+衣摆甩动') : '',
        crowd_rule: crowd ? '一对多压力接力：不排队送，双威胁同框，人数锁定' : '',
        trajectory: isCombat ? '轨迹：主角左起势→中轴命中→对手右后滑半步，主角收势停中轴' : '',
        state_handoff: isCombat ? '交接：尾帧位置/朝向/持手武器/伤势/破坏程度传下一镜' : '',
        desc: (i > 0 ? '承接镜' + i + '尾帧（位置/朝向/光影不变）。' : '') + beatText +
          '。' + startPose + '；' + accelerate + '；' + impact + '；' + receiver + '；' + endPose +
          '。轴线：主角在画面左侧面朝右' + (isCombat ? '、对手在右侧面朝左' : '') +
          '，运动方向左→右跨镜不变。' +
          (isCombat ? (fightStyle ? '流派：' + fightStyle.name + '。' : '') +
            (i === 0 ? '开场0.5秒眼部/武器特写或交代对手距离武器。' : '') +
            '命中中景保接触点，特效' + (ultimate ? '5层大招因果' : '3层') + '。' +
            (crowd ? '一对多压力接力不排队送。' : '') +
            (hasBattleAtmo(clean) ? '战场氛围层持续运动。' : '') +
            (hasAnchorProp(clean) ? '锚点物贯穿不丢不换手。' : '') +
            (hasMount(clean) ? '坐骑冲阵马步骑手同节奏。' : '') +
            '场景DNA与破坏状态跨镜不变，尾帧状态交接下一镜。' : '') +
          (isInkStyle(clean) ? '水墨叙事快剪：意象转场、朱红贯穿、音乐节拍切镜，一镜一个动作结束在完成态。' : '')
      });
    }
    return shots;
  }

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
      if (!g.pace || !PACE_PRESETS[g.pace]) g.pace = 'normal';
      if (g.impactSlowmo == null) g.impactSlowmo = false; /* 命中慢镜手动开关默认关 */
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
    } else if (mode === 'ref' && gen && gen.model === 'muse-video' && eff.last) {
      /* Muse 无真尾帧：首帧转参考图#1、尾帧转末位参考图（降级已确认才走到导出） */
      var conv2 = [];
      if (eff.first) conv2.push(Object.assign({}, eff.first, { role: '参考图', refUse: eff.first.refUse || '首帧转参考', convertedFrom: '首帧' }));
      conv2 = conv2.concat(eff.refImages);
      conv2.push(Object.assign({}, eff.last, { role: '参考图', refUse: eff.last.refUse || '尾帧转参考', convertedFrom: '尾帧' }));
      eff.refImages = conv2; eff.first = null; eff.last = null;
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
          : gen.conflictChoice === 'keep-fl' ? 'fl2v'
          /* 未二选一：能混用的模型确认降级后落具体模式 ref；不能混用的下方拦截，绝不导出 mode:conflict */
          : cap.mixFlRef === 'no' ? 'conflict' : 'ref') : inferred);
    if (cap.id === 'muse-video' && mode === 'fl2v') mode = 'ref'; /* Muse 无尾帧，降级落全参考 */
    if (gen.modeLocked && gen.mode && gen.mode !== 'auto' && inferred !== 'conflict' && inferred !== gen.mode) {
      warnings.push('模式已手动锁定为「' + modeName(gen.mode) + '」，与连线推断「' + modeName(inferred) + '」不一致，按锁定模式校验');
    }
    var conflict = !!(slots.last && hasRefGroup(slots));
    if (conflict) {
      if (cap.mixFlRef === 'no' && !gen.conflictChoice) {
        errors.push(cap.name + ' 首尾帧与全参考不能混用且未二选一：请在面板选「保首尾帧」或「保参考」后再生成/导出（不导出无效 conflict 模式）');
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
        errors.push('H3 FL2VA 不吃参考素材：切 Ref2VA 用全参考，或在冲突二选一里保首尾帧让参考组不导出');
      } else if (cap.id === 'h3-ref2va' && (mode === 'fl2v' || mode === 'i2v-first' || mode === 't2v')) {
        errors.push('H3 Ref2VA 只跑全参考：当前连线是「' + modeName(mode) + '」，切 FL2VA 或把图改连为参考图');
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
      var paceNow = paceOf(gen);
      if ((paceNow.id === 'combat' || paceNow.id === 'impact') && cap.duration.min > paceNow.maxSec) {
        warnings.push('武打档单镜应 ' + paceNow.minSec + '–' + paceNow.maxSec + 's，但 ' + cap.name +
          ' 最短 ' + cap.duration.min + 's 会拖成站桩：换支持短时长的模型，或生成后按命中段裁切');
      }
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
      var slotKind = function (i) {
        if (i === eff.first || i === eff.last || eff.refImages.indexOf(i) >= 0) return 'image';
        if (eff.refVideos.indexOf(i) >= 0) return 'video';
        return 'audio';
      };
      [eff.first, eff.last].concat(eff.refImages, eff.refVideos, eff.refAudios)
        .filter(Boolean).forEach(function (i) {
          var val = String(i.resolvedValue || i.value || '');
          var want = slotKind(i);
          if (!i.hasOutput || !val) {
            errors.push('素材本体缺失：「' + (i.fromTitle || i.fromId) + '」（' + i.role + '）上游无成品，任务包带不出本体');
          } else if (val.indexOf('blob:') === 0) {
            errors.push('素材是临时 blob 地址：「' + (i.fromTitle || i.fromId) + '」，导出前需转本体（画布导出会自动转，失败才报此错）');
          } else if (/^https?:\/\//.test(val)) {
            errors.push('素材是 http 链接不是本体：「' + (i.fromTitle || i.fromId) + '」（' + i.role + '），导出前抓取转本体失败已拦截，不把 URL 写成假文件');
          } else if (val.indexOf('data:') !== 0) {
            errors.push('素材不是媒体本体（疑似派活文本/占位）：「' + (i.fromTitle || i.fromId) + '」（' + i.role + '），已拦截不进任务包');
          } else {
            var mime = (val.match(/^data:([^;,]+)/) || [])[1] || '';
            if (mime.indexOf(want + '/') !== 0) {
              errors.push('素材类型对不上槽位：「' + (i.fromTitle || i.fromId) + '」（' + i.role + ' 需要 ' + want + '，实际 ' + (mime || '未知') + '），已拦截');
            }
          }
        });
    }
    /* 动作节奏档：题材门控（文戏不套快切、武打不套慢）+ 时长区间 + 空词黑名单 */
    var pace = paceOf(gen);
    var srcAll = gen.promptSrc ? [gen.promptSrc.scene, gen.promptSrc.beats, gen.promptSrc.subject].join(' ') : '';
    var cScore = combatScore(srcAll);
    if (pace.id === 'drama' && cScore >= 3) {
      warnings.push('检测到打斗动词，建议切「武打快切」档（当前文戏舒缓，武打不套慢）');
    }
    if ((pace.id === 'combat' || pace.id === 'impact') && srcAll && cScore === 0) {
      warnings.push('当前武打档但没检测到打斗动作，文戏不套快切，建议切「正常动作/文戏舒缓」');
    }
    if (dur > pace.durMax + 0.01 && (pace.id === 'combat' || pace.id === 'impact')) {
      warnings.push('时长 ' + dur + 's 超「' + pace.name + '」档区间 ' + pace.durMin + '–' + pace.durMax +
        's：武打单镜压到1.5–2.5s防慢动作站桩，或拆镜接力');
    }
    if (dur >= 5 && cScore >= 2 && pace.id !== 'drama') {
      warnings.push('打斗镜 ' + dur + 's 偏长：禁止5s站桩对挥，建议拆成1.5–2.5s快切接力');
    }
    var ew = emptyWordHits(srcAll + ' ' + (gen.negative || ''));
    if (ew.length) warnings.push('空词黑名单：' + ew.join('、') + '——换成可执行的物理描述（动作/接触/反馈），空词不产生打击感');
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
    var imgOffset = (eff.first ? 1 : 0) + (eff.last ? 1 : 0); /* 首/尾帧占号，参考图顺延不撞车 */
    return {
      first: eff.first ? lab('image', 0) : null,
      last: eff.last ? lab('image', eff.first ? 1 : 0) : null,
      images: eff.refImages.map(function (_, i) { return lab('image', i + imgOffset); }),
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
    /* 检测文本带 limits：单镜节拍可能不含一对多/大招词，铺画布把全场规则写在 limits 里 */
    var paceLine = paceInjectLine(gen, opts.styleContract || '', body + ' ' + (s.limits || ''), styleFrag);
    var text = '';
    if (cap.promptStyle === 'h3-fl') {
      var frameNote = eff.first && eff.last
        ? 'Continuous motion from ' + labels.first + ' (first frame) to ' + labels.last + ' (last frame). '
        : eff.first ? 'Start exactly from ' + labels.first + ' (first frame). ' : '';
      text = 'integrated_multimodal_description: [Shot 1] ' + frameNote + body + '。' + paceLine +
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
        '\ndetailed_description: [Shot 1] ' + body + '。' + paceLine + (s.refsNote ? '。' + s.refsNote : '') +
        (s.limits ? '。限制：' + s.limits : '') + (gen.negative ? '。禁止：' + gen.negative : '') +
        '\noverall_soundscape: ' + (s.sound || '环境音与动作拟音自然同步') +
        '\nnon_diegetic_music: N/A';
      notes.push('H3 Ref2VA 六段式；标签按参考组顺序自动编号，删/排序自动重编号');
    } else if (cap.promptStyle === 'seedance') {
      var rn = refsNoteAuto(eff, labels);
      var flNote = eff.first ? ('首帧=' + labels.first + (eff.last ? '，尾帧=' + labels.last : '') + '。') : '';
      text = flNote + body + '。' + paceLine +
        (rn ? '。参考用途：' + rn : '') + (s.refsNote ? '。' + s.refsNote : '') +
        (s.sound ? '。声音：' + s.sound : '') +
        (s.limits ? '。限制：' + s.limits : '') + (gen.negative ? '。禁止：' + gen.negative : '') +
        '。时长' + dur + '秒，画幅' + ratio + '。';
      notes.push('Seedance ' + (gen.seedanceLine === 'api' ? 'API线引用「图片1/视频1/音频1」' : '即梦线引用「@图片1/@视频1/@音频1」') +
        (cap.id !== 'seedance-2.0' && cap.id !== 'seedance-2.0-fast' ? '；该版本语法未逐字核，暂沿用2.0' : ''));
    } else if (cap.promptStyle === 'muse') {
      var museRefs = (eff.first ? labels.first + '为首帧锚点（' + (eff.first.fromTitle || '') + '，导出改ASCII名）；' : '') +
        eff.refImages.map(function (r, i) {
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
        '\n【动作质量】' + paceLine +
        '\n【限制】' + ([s.limits, gen.negative].filter(Boolean).join('；') || '无字幕无水印');
      notes.push('Muse 六段式定稿；参考图导出改 ASCII 名 ref1.jpg… 并附映射；接续优先 resume_from_snapshot_id');
    } else {
      text = body + '。' + paceLine + (s.sound ? '。声音：' + s.sound : '') +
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
  function sampleForHash(v) {
    v = String(v || '');
    if (v.length <= 300000) return v; /* 小素材全量 */
    var mid = Math.floor(v.length / 2);
    return v.length + '|' + v.slice(0, 100000) + '|' +
      v.slice(mid - 50000, mid + 50000) + '|' + v.slice(-100000);
  }
  function jobRev(node, gen, eff, promptText) {
    /* promptText 必须是最终提示词（含人工 override），否则改 override 回包不标 stale */
    var parts = [node.id, gen.model, gen.mode, gen.durationSec, gen.ratio, gen.resTier,
      gen.seed, gen.pace || 'normal', promptText];
    [eff.first, eff.last].concat(eff.refImages, eff.refVideos, eff.refAudios)
      .filter(Boolean).forEach(function (i) {
        parts.push(i.role + ':' + i.fromId + ':' + (i.refUse || '') + ':' +
          hashStr(sampleForHash(i.resolvedValue || i.value || '')));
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
      if (p.alreadyPassed) {
        /* 已通过上游只带尾帧作下游首帧，不重跑生成 job */
        skipped.push({ id: node.id, title: node.title, reason: '上游已通过，只带尾帧作首帧，不重跑' });
        return;
      }
      if (!v || !v.ok) {
        skipped.push({ id: node.id, title: node.title, reason: v ? v.errors.join('；') : '校验未通过' });
        return;
      }
      var eff = v.effective, cap = v.caps;
      var isMuse = cap.id === 'muse-video';
      var assetPath = function (item, roleName, idx, kind, museIdx) {
        if (!item) return null;
        var value = item.resolvedValue || item.value;
        /* Muse 包 assets 直接命名 ref1.jpg/ref2.jpg… 与提示词【参考图说明】编号一致 */
        var path = isMuse && museIdx != null
          ? 'assets/ref' + museIdx + '.' + extFromValue(value, kind)
          : 'assets/' + asciiId(node.id) + '_' + roleName + (idx != null ? (idx + 1) : '') +
            '.' + extFromValue(value, kind);
        files.push({ path: path, dataUrl: value, fromId: item.fromId, role: item.role,
          title: item.fromTitle || '', refUse: item.refUse || '', trim: item.trim || null,
          asciiName: isMuse && museIdx != null ? path.split('/').pop() : null });
        return path;
      };
      var museSeq = 0;
      var firstPath = assetPath(eff.first, 'first', null, 'image', isMuse && eff.first ? ++museSeq : null);
      var lastPath = assetPath(eff.last, 'last', null, 'image', null);
      var refImages = eff.refImages.map(function (r, i) {
        return assetPath(r, 'ref_image_', i, 'image', isMuse ? ++museSeq : null);
      });
      var refVideos = eff.refVideos.map(function (r, i) { return assetPath(r, 'ref_video_', i, 'video'); });
      var refAudios = eff.refAudios.map(function (r, i) { return assetPath(r, 'ref_audio_', i, 'audio'); });
      var override = gen.promptOverride && gen.promptOverride[gen.model];
      var promptText = override || p.converted.text;
      var rev = jobRev(node, gen, eff, promptText); /* rev 对 override 不盲 */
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
          job.ascii_ref_names = [firstPath].concat(refImages).filter(Boolean)
            .map(function (x) { return x.split('/').pop(); });
          job.ref_name_map = files.filter(function (f) { return f.asciiName; })
            .map(function (f) { return { file: f.path, ascii: f.asciiName, title: f.title, role: f.role }; });
          if (p.snapshotId) job.resume_from_snapshot_id = p.snapshotId;
        }
        job.canvas_pace = gen.pace || 'normal';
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
      assets: files.map(function (f) { return { path: f.path, fromId: f.fromId, role: f.role, title: f.title, refUse: f.refUse, trim: f.trim, asciiName: f.asciiName || null }; })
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
  /* 中央目录解析（兼容带 data descriptor 的流式 zip）；无中央目录时回退本地头扫描 */
  function zipEntries(bytes) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocd = -1;
    for (var i = bytes.length - 22; i >= 0 && i >= bytes.length - 66000; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    var entries = [];
    if (eocd >= 0) {
      var count = dv.getUint16(eocd + 10, true);
      var pos = dv.getUint32(eocd + 16, true);
      for (var k = 0; k < count && pos + 46 <= bytes.length; k++) {
        if (dv.getUint32(pos, true) !== 0x02014b50) break;
        var method = dv.getUint16(pos + 10, true);
        var compSize = dv.getUint32(pos + 20, true);
        var nameLen = dv.getUint16(pos + 28, true);
        var extraLen = dv.getUint16(pos + 30, true);
        var commentLen = dv.getUint16(pos + 32, true);
        var localOff = dv.getUint32(pos + 42, true);
        var name = bytesStr(bytes.subarray(pos + 46, pos + 46 + nameLen));
        var lNameLen = dv.getUint16(localOff + 26, true);
        var lExtraLen = dv.getUint16(localOff + 28, true);
        var dataStart = localOff + 30 + lNameLen + lExtraLen;
        entries.push({ name: name, method: method,
          data: bytes.subarray(dataStart, dataStart + compSize) });
        pos += 46 + nameLen + extraLen + commentLen;
      }
      if (entries.length) return entries;
    }
    var p2 = 0;
    while (p2 + 30 <= bytes.length && dv.getUint32(p2, true) === 0x04034b50) {
      var m2 = dv.getUint16(p2 + 8, true);
      var size2 = dv.getUint32(p2 + 18, true);
      var nl2 = dv.getUint16(p2 + 26, true);
      var el2 = dv.getUint16(p2 + 28, true);
      var nm2 = bytesStr(bytes.subarray(p2 + 30, p2 + 30 + nl2));
      var ds2 = p2 + 30 + nl2 + el2;
      entries.push({ name: nm2, method: m2, data: bytes.subarray(ds2, ds2 + size2) });
      p2 = ds2 + size2;
    }
    return entries;
  }
  function unzipStore(bytes) {
    var files = {};
    zipEntries(bytes).forEach(function (e) {
      if (e.method !== 0) throw new Error('zip 内「' + e.name + '」是 deflate 压缩，同步解包不支持；画布导入走异步解包（DecompressionStream）');
      files[e.name] = e.data;
    });
    if (!Object.keys(files).length) throw new Error('不是有效的 zip 包（无本地文件头）');
    return files;
  }
  /* 异步解包：store + deflate（DecompressionStream），回包不再只收 store zip */
  function unzipAsync(bytes) {
    var entries = zipEntries(bytes);
    if (!entries.length) return Promise.reject(new Error('不是有效的 zip 包（无本地文件头）'));
    var files = {};
    return entries.reduce(function (chain, e) {
      return chain.then(function () {
        if (e.method === 0) { files[e.name] = e.data; return; }
        if (e.method !== 8) throw new Error('zip 内「' + e.name + '」压缩方法 ' + e.method + ' 不支持（只支持 store/deflate）');
        if (typeof DecompressionStream === 'undefined') {
          throw new Error('此浏览器不支持 DecompressionStream，无法解 deflate 回包；请用 zip -0 重新打包');
        }
        var stream = new Blob([e.data]).stream()
          .pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).arrayBuffer().then(function (buf) {
          files[e.name] = new Uint8Array(buf);
        });
      });
    }, Promise.resolve()).then(function () { return files; });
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
    return resultsFromDoc(doc, files);
  }
  function parseResultsPackageAsync(bytes, fileName) {
    var isZip = bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4B;
    if (!isZip) return Promise.resolve(parseResultsPackage(bytes, fileName));
    return unzipAsync(bytes).then(function (files) {
      var key = Object.keys(files).filter(function (k) { return /(^|\/)results\.json$/.test(k); })[0];
      if (!key) throw new Error('回包 zip 里没有 results.json');
      return resultsFromDoc(JSON.parse(bytesStr(files[key])), files);
    });
  }
  function resultsFromDoc(doc, files) {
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
        machineCheck: Object.assign({}, r.machineCheck || r.machine_check || r.qc || {},
          r.duration != null ? { duration: r.duration } : {},
          r.width != null ? { width: r.width } : {},
          r.height != null ? { height: r.height } : {}),
        duration: r.duration != null ? r.duration : null,
        note: r.note || ''
      };
    });
  }

  function dataUrlHeadBytes(v, n) {
    var m = String(v || '').match(/^data:([^;,]*)(;base64)?,(.*)$/s);
    if (!m || !m[2]) return null;
    try { return base64Bytes(m[3].slice(0, Math.ceil((n || 16) * 4 / 3) + 4)); }
    catch (e) { return null; }
  }
  function containerMagic(v) {
    var b = dataUrlHeadBytes(v, 16);
    if (!b || b.length < 8) return null;
    var ascii = function (off, len) {
      var s = ''; for (var i = 0; i < len; i++) s += String.fromCharCode(b[off + i]); return s;
    };
    if (ascii(4, 4) === 'ftyp') return 'mp4'; /* mp4/mov 家族 */
    if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'webm'; /* EBML */
    if (b[0] === 0xFF && b[1] === 0xD8) return 'jpeg';
    if (b[0] === 0x89 && ascii(1, 3) === 'PNG') return 'png';
    if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
    if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return 'wav';
    return 'unknown';
  }
  /* 机器预检（回填时）：查容器魔数/status/时长比对，查不了标未测不假装 */
  function machineCheckTake(take, cap) {
    var mc = take.machineCheck || {};
    var checks = [];
    if (take.status === 'failed' || take.status === 'error') {
      checks.push({ name: '执行状态', ok: false, note: '回包 status=' + take.status + '，直接打回' });
    }
    var out = take.output || '';
    if (!out) checks.push({ name: '成片本体', ok: false, note: '无成片' });
    else if (/^https?:\/\//.test(out)) {
      checks.push({ name: '成片本体', ok: false, note: '成片是 http 链接不是本体，无法验魔数，已打回' });
    } else if (out.indexOf('blob:') === 0) {
      checks.push({ name: '成片本体', ok: null, note: '本地 blob 成片，魔数未测（转本体后可验）' });
    } else if (out.indexOf('data:') !== 0) {
      checks.push({ name: '成片本体', ok: false, note: '成片不是媒体本体（疑似文本/假文件）' });
    } else {
      var mime = (out.match(/^data:([^;,]+)/) || [])[1] || '';
      var magic = containerMagic(out);
      var expectMagic = mime === 'video/mp4' || mime === 'video/quicktime' ? 'mp4'
        : mime === 'video/webm' ? 'webm' : null;
      if (mime.indexOf('video/') !== 0) {
        checks.push({ name: '成片本体', ok: false, note: '成片 MIME 是 ' + (mime || '未知') + ' 不是视频' });
      } else if (expectMagic && magic !== expectMagic) {
        checks.push({ name: '容器魔数', ok: false,
          note: '声明 ' + mime + ' 但文件头是 ' + (magic || '读不到') + '（ftyp/EBML 对不上，疑似假文件）' });
      } else {
        checks.push({ name: '容器魔数', ok: true, note: magic + ' 文件头与 ' + mime + ' 一致' });
      }
    }
    checks.push({ name: '尾帧可抽/已带', ok: !!take.tailFrame, note: take.tailFrame ? '回包带尾帧' : '回包未带尾帧，画布可再抽（未测）' });
    var dur = mc.duration != null ? mc.duration : take.duration;
    var expectDur = take.expectedDuration;
    if (dur != null && expectDur) {
      var diff = Math.abs(dur - expectDur);
      checks.push({ name: '时长', ok: diff <= Math.max(1, expectDur * 0.25),
        note: dur + 's（期望 ' + expectDur + 's' + (diff > Math.max(1, expectDur * 0.25) ? '，偏差过大' : '') + '）' });
    } else if (dur != null) checks.push({ name: '时长', ok: true, note: dur + 's' });
    else checks.push({ name: '时长', ok: null, note: '未测（回包未报）' });
    if (mc.width != null || mc.height != null) {
      checks.push({ name: '分辨率', ok: mc.width > 0 && mc.height > 0,
        note: (mc.width || '?') + '×' + (mc.height || '?') });
    }
    if (mc.blackFrame != null) checks.push({ name: '黑帧', ok: !mc.blackFrame, note: mc.blackFrame ? '检出黑帧' : '无黑帧' });
    else checks.push({ name: '黑帧', ok: null, note: '未测' });
    if (cap && cap.audioOut) {
      checks.push({ name: '音轨', ok: mc.hasAudio != null ? !!mc.hasAudio : null,
        note: mc.hasAudio != null ? (mc.hasAudio ? '有音轨' : '无音轨') : '未测' });
    }
    var failed = checks.some(function (c) { return c.ok === false && c.name !== '尾帧可抽/已带'; });
    return { ok: !failed && !!take.output, checks: checks };
  }

  /* ================= 视频规范 ↔ 画布关联（2026-12-22，Nathan 定） =================
   * 规范空间（slug shi-pin-gui-fan）是说明书，画布是执行：规范每条必须在画布有落点，
   * 否则两个独立没意义。改规范流程：先改规范空间 → 同步画布代码（本表+注入/清单/预设）
   * → 部署空间 → 真出片验证 → 回写规范状态（已进画布/待验证/待做）。
   * 对应表全文见仓库 docs/规范-画布对应表.md；本表供画布内「规范/技能包」页渲染。 */
  var SPEC_META = {
    name: '视频规范', version: '2026-12-22', spaceSlug: 'shi-pin-gui-fan',
    doc: 'docs/规范-画布对应表.md',
    note: '规范空间看规则，画布里真制作；下面每条规则都已落进画布默认，生成时自动生效。'
  };
  var SPEC_MAP = [
    { group: '动作质量', name: '防果冻（身体结实有重量）', canvas: '节奏预设注入+负面清单，打回分类「果冻」', status: '已进画布·待真出片验证' },
    { group: '动作质量', name: '防全程慢动作（正常速度为主）', canvas: '动作节奏四档默认正常动作，命中慢镜手动开关默认关', status: '已进画布·待真出片验证' },
    { group: '动作质量', name: '打击感四格（起势→加速→命中→收势）', canvas: '拆镜每镜四格+受击反应，提示词注入接触点反馈', status: '已进画布·待真出片验证' },
    { group: '连贯性', name: '轴线/方向不反打', canvas: '拆镜轴线跨镜传递+验收清单项，打回分类「轴线」', status: '已进画布' },
    { group: '连贯性', name: '首尾帧验收门（通过才抽尾帧接下一镜）', canvas: '验收门状态机，未通过下游锁定，打回下游标过期', status: '已进画布' },
    { group: '连贯性', name: '状态交接单（位置/朝向/持手/伤势/破坏）', canvas: '拆镜交接行+验收清单项，尾帧接力传递', status: '已进画布' },
    { group: '模型对齐', name: 'H3/Seedance/Muse 首尾帧与参考图/视频/音频上限', canvas: 'MODEL_CAPS 能力表拦截/降级确认，任务包标注', status: '已进画布' },
    { group: '打戏', name: '流派打法（仙侠/刀剑/长兵器/远程/机甲/拳脚）', canvas: '流派库自动识别，打斗镜注入打法行', status: '已进画布·待真出片验证' },
    { group: '打戏', name: '开场钩子（0.5秒眼部/武器特写或交代对手/距离/武器）', canvas: '拆镜首镜钩子行+打戏注入', status: '已进画布' },
    { group: '打戏', name: '战场氛围层（雨/火/烟尘持续环境运动）', canvas: '关键词命中才注入打戏行+拆镜氛围行（赵子龙参考片补）', status: '已进画布·待真出片验证' },
    { group: '打戏', name: '锚点物贯穿（怀中物/武器不丢不换手）', canvas: '关键词命中才注入，护物手固定另一手持械（赵子龙参考片补）', status: '已进画布·待真出片验证' },
    { group: '打戏', name: '坐骑冲阵（马步与骑手同节奏）', canvas: '关键词命中才注入，缰绳手不松冲势不变（赵子龙参考片补）', status: '已进画布·待真出片验证' },
    { group: '打戏', name: '特效分层（普通3层/重击4层/大招5层因果）', canvas: '打戏注入按强度分层，打回分类「特效」', status: '已进画布·待真出片验证' },
    { group: '打戏', name: '一对多压力接力（不排队送）', canvas: '打戏注入双威胁同框+人数锁定，打回分类「一对多」', status: '已进画布·待真出片验证' },
    { group: '打戏', name: '场景DNA不穿帮（破坏只增不减）', canvas: '打戏注入+验收清单项', status: '已进画布' },
    { group: '打戏', name: '轨迹图（站位/人物+摄影机轨迹）', canvas: '目前只有文字轨迹行；轨迹图生图未做', status: '待做（可装 fight-scene-director 补）' },
    { group: '风格', name: '国风水墨叙事快剪（梁祝式意象蒙太奇）', canvas: '风格预设+示例提示词，选中才注入，与武打快切分开', status: '已进画布·待真出片验证' },
    { group: '验收', name: '验收清单8项+打回只改1个变量', canvas: '视频面板验收清单与打回分类，经验账本', status: '已进画布' }
  ];

  return {
    SPEC_META: SPEC_META, SPEC_MAP: SPEC_MAP,
    MODEL_CAPS: MODEL_CAPS, MODEL_ORDER: MODEL_ORDER, MODES: MODES, STATUS: STATUS,
    REJECT_CATS: REJECT_CATS, REF_USES: REF_USES, MAX_AUTO_RERUNS: MAX_AUTO_RERUNS,
    caps: caps, modelList: modelList, modeName: modeName,
    parseDuration: parseDuration, emptyPromptSrc: emptyPromptSrc,
    migrateGen: migrateGen, migrateEvalStatus: migrateEvalStatus,
    roleKind: roleKind, deriveSlots: deriveSlots, inferMode: inferMode,
    effectiveSlots: effectiveSlots, validateGen: validateGen,
    convertPrompt: convertPrompt, refLabels: refLabels, splitSuggestion: splitSuggestion,
    hashStr: hashStr, jobRev: jobRev, buildTaskPackage: buildTaskPackage, sortJobs: sortJobs,
    zipStore: zipStore, unzipStore: unzipStore, unzipAsync: unzipAsync,
    parseResultsPackage: parseResultsPackage, parseResultsPackageAsync: parseResultsPackageAsync,
    machineCheckTake: machineCheckTake, extFromValue: extFromValue,
    PACE_PRESETS: PACE_PRESETS, PACE_ORDER: PACE_ORDER, ACCEPT_CHECKLIST: ACCEPT_CHECKLIST,
    EMPTY_WORDS: EMPTY_WORDS, paceOf: paceOf, paceInjectLine: paceInjectLine,
    suggestPace: suggestPace, combatScore: combatScore, emptyWordHits: emptyWordHits,
    FIGHT_STYLES: FIGHT_STYLES, detectFightStyle: detectFightStyle,
    isCrowdFight: isCrowdFight, isUltimate: isUltimate, fightInjectLine: fightInjectLine,
    hasBattleAtmo: hasBattleAtmo, hasAnchorProp: hasAnchorProp, hasMount: hasMount,
    INK_FRAG: INK_FRAG, isInkStyle: isInkStyle, inkInjectLine: inkInjectLine,
    estimateShotDuration: estimateShotDuration, planShots: planShots,
    containerMagic: containerMagic
  };
});
