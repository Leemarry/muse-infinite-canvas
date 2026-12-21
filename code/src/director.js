/* Muse 空间画布 · 3D 导演台 v3（Three.js WebGL + 真实 UE 人偶 GLB）
 * 核心能力：
 * - 零 CDN 本地 Three.js + Sketchfab Standard UE4 人偶网格（./assets/models/ue-mannequin-retopology.glb）
 * - 8 档素体骨骼缩放（男性/女性/宽厚/健壮/纤细/少年/儿童/二头身，参数对齐 framegendev rig-bones.ts）
 * - 实时程序化行走/奔跑动画（pose=行走/跑步 时四肢真实摆动 + 身体微起伏）+ 格斗/出拳/格挡/闪避/坐/蹲/跪
 * - 预置 5 大场景：森林（默认，小路+多层次松树/阔叶树/灌木/岩石）/ 荒原 / 街道 / 室内 / 棚拍(暗)
 * - 添加阵列（如 3×3 / 5×5 群演矩阵）+ 本地导入任意 .glb 模型（自动归一化缩放居中贴地）
 * - 0–60 秒时间线（修复旧版 Math.round 归零卡死 Bug！支持 60/120fps 丝滑播放预览）
 * - 真实导出 1280×720 PNG 构图图 & MP4/WebM 运镜参考视频（同时触发浏览器文件下载 + 回填节点 + 沉淀素材库 + 取消录制）
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/* 压缩版（meshopt+量化，167,504B）优先；原版 GLB 保留原样作回退，绝不删除/替换 */
const MODEL_URL = new URL('../assets/models/ue-mannequin-optimized-v2.glb', import.meta.url).href;
const MODEL_FALLBACK_URL = new URL('../assets/models/ue-mannequin-retopology.glb', import.meta.url).href;
const MODEL_SIZES = { [MODEL_URL]: 167504, [MODEL_FALLBACK_URL]: 750464 };
const CHEST_LOGO_MAT = 'SK_Mannequin_M_UE4Man_ChestLogo';
const METERS_TO_INCHES = 1 / 0.0254;

const uid = (p = 'd') => p + Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rad = (deg) => deg * (Math.PI / 180);
const focalToFov = (f) => 2 * Math.atan(12 / f) * (180 / Math.PI);
const fovToFocal = (deg) => 12 / Math.tan(deg * Math.PI / 360);
const cloneData = (o) => JSON.parse(JSON.stringify(o));

/* ==================== 骨骼契约（源自 framegendev spec/rig-bones.ts） ==================== */
const BONES = {
  pelvis: 'Bip001_Pelvis_03',
  spine: 'Bip001_Spine_04',
  spine1: 'Bip001_Spine1_05',
  neck: 'Bip001_Neck_06',
  head: 'Bip001_Head_055',
  leftClavicle: 'Bip001_L_Clavicle_07',
  rightClavicle: 'Bip001_R_Clavicle_031',
  leftUpperArm: 'Bip001_L_UpperArm_08',
  rightUpperArm: 'Bip001_R_UpperArm_032',
  leftForearm: 'Bip001_L_Forearm_09',
  rightForearm: 'Bip001_R_Forearm_033',
  leftHand: 'Bip001_L_Hand_010',
  rightHand: 'Bip001_R_Hand_034',
  leftThigh: 'Bip001_L_Thigh_057',
  rightThigh: 'Bip001_R_Thigh_061',
  leftCalf: 'Bip001_L_Calf_058',
  rightCalf: 'Bip001_R_Calf_062',
  leftFoot: 'Bip001_L_Foot_059',
  rightFoot: 'Bip001_R_Foot_063',
};

const BODY_TYPES = [
  { id: 'mannequin', label: '男性素体', scale: 1.0, limit: 90, bones: { [BONES.pelvis]: [1, 1.02, 1.02], [BONES.spine1]: [1, 1.02, 1.02] } },
  { id: 'female',    label: '女性素体', scale: 1.0, limit: 90, bones: { [BONES.pelvis]: [1, 1.04, 1.04], [BONES.spine]: [0.98, 0.9, 0.94], [BONES.spine1]: [0.98, 1, 1], [BONES.leftClavicle]: [0.92, 1, 1], [BONES.rightClavicle]: [0.92, 1, 1], [BONES.leftUpperArm]: [0.9, 0.9, 0.9], [BONES.rightUpperArm]: [0.9, 0.9, 0.9], [BONES.leftForearm]: [1, 0.88, 0.9], [BONES.rightForearm]: [1, 0.88, 0.9], [BONES.leftThigh]: [1, 0.96, 0.96], [BONES.rightThigh]: [1, 0.96, 0.96] } },
  { id: 'broad',     label: '宽厚素体', scale: 1.0, limit: 90, bones: { [BONES.pelvis]: [1.02, 1.12, 1.08], [BONES.spine1]: [1.02, 1.22, 1.1], [BONES.leftClavicle]: [1.12, 1, 1], [BONES.rightClavicle]: [1.12, 1, 1], [BONES.leftUpperArm]: [1, 1.12, 1.12], [BONES.rightUpperArm]: [1, 1.12, 1.12], [BONES.leftForearm]: [1, 1.08, 1.08], [BONES.rightForearm]: [1, 1.08, 1.08], [BONES.leftThigh]: [1.02, 1.1, 1.08], [BONES.rightThigh]: [1.02, 1.1, 1.08] } },
  { id: 'muscular',  label: '健壮素体', scale: 1.0, limit: 90, bones: { [BONES.pelvis]: [1, 1.04, 1.04], [BONES.spine]: [1.02, 1.1, 1.06], [BONES.spine1]: [1.02, 1.26, 1.1], [BONES.leftClavicle]: [1.16, 1, 1], [BONES.rightClavicle]: [1.16, 1, 1], [BONES.leftUpperArm]: [1, 1.18, 1.18], [BONES.rightUpperArm]: [1, 1.18, 1.18], [BONES.leftForearm]: [1, 1.12, 1.12], [BONES.rightForearm]: [1, 1.12, 1.12], [BONES.leftThigh]: [1, 1.12, 1.12], [BONES.rightThigh]: [1, 1.12, 1.12] } },
  { id: 'slim',      label: '纤细素体', scale: 1.0, limit: 90, bones: { [BONES.pelvis]: [0.98, 0.75, 0.9], [BONES.spine]: [0.98, 1, 1], [BONES.spine1]: [0.98, 1, 1], [BONES.leftClavicle]: [0.9, 1, 0.9], [BONES.rightClavicle]: [0.9, 1, 0.9], [BONES.leftUpperArm]: [0.96, 0.96, 0.96], [BONES.rightUpperArm]: [0.96, 0.96, 0.96], [BONES.leftForearm]: [1, 1, 0.78], [BONES.rightForearm]: [1, 1, 0.78], [BONES.leftThigh]: [1, 0.84, 0.84], [BONES.rightThigh]: [1, 0.84, 0.84] } },
  { id: 'teen',      label: '少年素体', scale: 0.88, limit: 90, bones: { [BONES.head]: [1.12, 1.12, 1.12], [BONES.pelvis]: [0.96, 0.94, 0.94], [BONES.spine1]: [0.96, 0.94, 0.94], [BONES.leftUpperArm]: [0.96, 0.9, 0.9], [BONES.rightUpperArm]: [0.96, 0.9, 0.9], [BONES.leftThigh]: [0.96, 0.9, 0.9], [BONES.rightThigh]: [0.96, 0.9, 0.9] } },
  { id: 'child',     label: '儿童素体', scale: 0.72, limit: 72, bones: { [BONES.head]: [1.34, 1.34, 1.34], [BONES.pelvis]: [0.88, 0.9, 0.9], [BONES.spine]: [1.2, 1.2, 1.2], [BONES.spine1]: [0.84, 0.86, 0.86], [BONES.leftUpperArm]: [0.84, 1.1, 1.1], [BONES.rightUpperArm]: [0.84, 1.1, 1.1], [BONES.leftForearm]: [1, 0.8, 0.8], [BONES.rightForearm]: [1, 0.8, 0.8], [BONES.leftThigh]: [0.7, 0.9, 0.9], [BONES.rightThigh]: [0.7, 0.9, 0.9], [BONES.leftCalf]: [0.82, 0.9, 0.9], [BONES.rightCalf]: [0.82, 0.9, 0.9] } },
  { id: 'chibi',     label: '二头身',   scale: 0.56, limit: 58, bones: { [BONES.head]: [4, 4, 4], [BONES.neck]: [0.72, 0.76, 0.76], [BONES.pelvis]: [0.92, 1.22, 1.22], [BONES.spine]: [0.68, 1, 1], [BONES.spine1]: [1, 0.9, 0.9], [BONES.leftClavicle]: [1.24, 0.9, 0.9], [BONES.rightClavicle]: [1.24, 0.9, 0.9], [BONES.leftUpperArm]: [1.2, 1.3, 1.3], [BONES.rightUpperArm]: [1.2, 1.3, 1.3], [BONES.leftForearm]: [0.7, 1, 1], [BONES.rightForearm]: [0.7, 1, 1], [BONES.leftHand]: [1.45, 1, 1], [BONES.rightHand]: [1.45, 1, 1], [BONES.leftThigh]: [0.62, 0.8, 0.8], [BONES.rightThigh]: [0.62, 0.8, 0.8], [BONES.leftCalf]: [0.7, 0.9, 0.9], [BONES.rightCalf]: [0.7, 0.9, 0.9], [BONES.leftFoot]: [1.06, 0.82, 1.16], [BONES.rightFoot]: [1.06, 0.82, 1.16] } },
];
const bodyTypeOf = (id) => BODY_TYPES.find((b) => b.id === id) || BODY_TYPES[0];
/* 组合式素体：性别 × 体型 × 年龄 独立选择，骨骼缩放乘法叠加。
   男性有胖子、女性有胖子、小孩同理——不再是 8 档单选。 */
const _bt = (id) => BODY_TYPES.find((b) => b.id === id);
const BODY_GENDERS = [
  { id: 'male', label: '男性', bones: _bt('mannequin').bones },
  { id: 'female', label: '女性', bones: _bt('female').bones },
];
const BODY_BUILDS = [
  { id: 'standard', label: '标准', bones: {} },
  { id: 'broad', label: '宽厚', bones: _bt('broad').bones },
  { id: 'muscular', label: '健壮', bones: _bt('muscular').bones },
  { id: 'slim', label: '纤细', bones: _bt('slim').bones },
  /* 胖：偏腹部/大腿/手臂围度，区别于宽厚偏骨架 */
  { id: 'fat', label: '胖', bones: { [BONES.pelvis]: [1.05, 1.28, 1.22], [BONES.spine]: [1.02, 1.3, 1.24], [BONES.spine1]: [1.02, 1.32, 1.24], [BONES.leftClavicle]: [1.04, 1, 1], [BONES.rightClavicle]: [1.04, 1, 1], [BONES.leftUpperArm]: [1, 1.22, 1.22], [BONES.rightUpperArm]: [1, 1.22, 1.22], [BONES.leftForearm]: [1, 1.14, 1.14], [BONES.rightForearm]: [1, 1.14, 1.14], [BONES.leftThigh]: [1.03, 1.24, 1.18], [BONES.rightThigh]: [1.03, 1.24, 1.18], [BONES.leftCalf]: [1, 1.12, 1.1], [BONES.rightCalf]: [1, 1.12, 1.1] } },
];
const BODY_AGES = [
  { id: 'adult', label: '成年', scale: 1.0, limit: 90, bones: {} },
  { id: 'teen', label: '少年', scale: _bt('teen').scale, limit: 90, bones: _bt('teen').bones },
  { id: 'child', label: '儿童', scale: _bt('child').scale, limit: 72, bones: _bt('child').bones },
  { id: 'chibi', label: '二头身', scale: _bt('chibi').scale, limit: 58, bones: _bt('chibi').bones },
];
const LEGACY_BODY_MAP = {
  mannequin: { gender: 'male', build: 'standard', age: 'adult' },
  female: { gender: 'female', build: 'standard', age: 'adult' },
  broad: { gender: 'male', build: 'broad', age: 'adult' },
  muscular: { gender: 'male', build: 'muscular', age: 'adult' },
  slim: { gender: 'female', build: 'slim', age: 'adult' },
  teen: { gender: 'male', build: 'standard', age: 'teen' },
  child: { gender: 'male', build: 'standard', age: 'child' },
  chibi: { gender: 'male', build: 'standard', age: 'chibi' },
};
function normalizePersonBody(p) {
  const valid = (list, id) => list.some((x) => x.id === id);
  if (!p.body || !valid(BODY_GENDERS, p.body.gender) || !valid(BODY_BUILDS, p.body.build) || !valid(BODY_AGES, p.body.age)) {
    const parts = typeof p.bodyType === 'string' ? p.bodyType.split('-') : [];
    if (parts.length === 3 && valid(BODY_GENDERS, parts[0]) && valid(BODY_BUILDS, parts[1]) && valid(BODY_AGES, parts[2])) {
      p.body = { gender: parts[0], build: parts[1], age: parts[2] };
    } else {
      p.body = { ...(LEGACY_BODY_MAP[p.bodyType] || LEGACY_BODY_MAP.mannequin) };
    }
  }
  p.bodyType = `${p.body.gender}-${p.body.build}-${p.body.age}`;
  return p.body;
}
function composeBody(p) {
  const body = normalizePersonBody(p);
  const g = BODY_GENDERS.find((x) => x.id === body.gender);
  const b = BODY_BUILDS.find((x) => x.id === body.build);
  const a = BODY_AGES.find((x) => x.id === body.age);
  const bones = {};
  [g.bones, b.bones, a.bones].forEach((src) => {
    Object.entries(src).forEach(([name, sc]) => {
      const cur = bones[name] || [1, 1, 1];
      bones[name] = [cur[0] * sc[0], cur[1] * sc[1], cur[2] * sc[2]];
    });
  });
  const buildLbl = b.id === 'standard' ? '' : b.label;
  const label = a.id === 'adult' ? `${buildLbl}${g.label}` : `${buildLbl}${g.label}${a.label}`;
  return { key: p.bodyType, label, scale: a.scale, limit: a.limit, bones, gender: g, build: b, age: a };
}

const DEFAULT_ARM_POSE = {
  [BONES.leftUpperArm]: [0, rad(25), 0],
  [BONES.rightUpperArm]: [0, rad(-25), 0],
  [BONES.leftForearm]: [0, 0, rad(25)],
  [BONES.rightForearm]: [0, 0, rad(25)],
};

const CHAR_COLORS = ['#4F8EF7', '#E0524D', '#E91E63', '#F2A900', '#9C4DCC', '#12B886', '#00B8D9', '#FF7A45'];

const POSES = {
  '站':   {},
  '走':   { animated: 'walk', 'leftShoulder.pitch': 22, 'rightShoulder.pitch': -22, 'leftHip.pitch': -22, 'rightHip.pitch': 22, 'leftKnee.bend': 12, 'rightKnee.bend': 6 },
  '跑':   { animated: 'run',  'body.pitch': 8, 'leftShoulder.pitch': 42, 'rightShoulder.pitch': -42, 'leftHip.pitch': -36, 'rightHip.pitch': 40, 'leftKnee.bend': 28, 'rightKnee.bend': 18 },
  '举手':   { highArm: true, 'rightShoulder.spread': 148, 'rightShoulder.pitch': 12, 'rightElbow.bend': 6, 'leftShoulder.pitch': -4, 'leftElbow.bend': 14 },
  '双手举': { highArm: true, 'leftShoulder.spread': -150, 'leftShoulder.pitch': 8, 'leftElbow.bend': 8, 'rightShoulder.spread': 150, 'rightShoulder.pitch': 8, 'rightElbow.bend': 8 },
  '招手':   { highArm: true, animated: 'wave', 'rightShoulder.spread': 112, 'rightShoulder.pitch': 16, 'rightElbow.bend': 56, 'leftShoulder.pitch': -6, 'leftElbow.bend': 14 },
  '坐':   { 'body.offsetY': -0.36, 'torso.pitch': -8, 'leftHip.pitch': 82, 'rightHip.pitch': 82, 'leftKnee.bend': 88, 'rightKnee.bend': 88 },
  '蹲':   { 'body.offsetY': -0.43, 'body.pitch': -24, 'torso.pitch': -20, 'head.pitch': 18, 'leftHip.pitch': 90, 'rightHip.pitch': 90, 'leftKnee.bend': 110, 'rightKnee.bend': 110, 'leftShoulder.pitch': 48, 'rightShoulder.pitch': 46, 'leftElbow.bend': 76, 'rightElbow.bend': 74 },
  '跪':   { 'body.offsetY': -0.42, 'body.pitch': -14, 'torso.pitch': -10, 'head.pitch': 10, 'leftHip.pitch': 68, 'leftKnee.bend': 86, 'rightHip.pitch': -15, 'rightKnee.bend': 80, 'rightFoot.pitch': 55 },
  '起势': { 'body.yaw': -14, 'body.pitch': 8, 'torso.yaw': 10, 'head.yaw': 10, 'leftShoulder.pitch': 48, 'leftShoulder.spread': -16, 'leftElbow.bend': 86, 'rightShoulder.pitch': 28, 'rightElbow.bend': 82, 'leftHip.spread': -18, 'rightHip.spread': 22, 'leftKnee.bend': 16, 'rightKnee.bend': 22 },
  '出拳': { 'body.yaw': 22, 'torso.yaw': 18, 'head.yaw': -24, 'rightShoulder.pitch': 84, 'rightElbow.bend': 8, 'leftShoulder.pitch': 36, 'leftElbow.bend': 90, 'leftHip.pitch': 18, 'rightHip.pitch': -22, 'leftKnee.bend': 20, 'rightKnee.bend': 12 },
  '格挡': { 'body.pitch': -8, 'leftShoulder.pitch': 62, 'leftShoulder.twist': 40, 'leftElbow.bend': 90, 'rightShoulder.pitch': 62, 'rightShoulder.twist': -40, 'rightElbow.bend': 90, 'leftHip.spread': -14, 'rightHip.spread': 14, 'leftKnee.bend': 18, 'rightKnee.bend': 18 },
  '踢击': { 'body.roll': -12, 'leftHip.pitch': -8, 'rightHip.pitch': 64, 'rightKnee.bend': 28, 'leftShoulder.pitch': 20, 'rightShoulder.pitch': -20, 'leftElbow.bend': 55, 'rightElbow.bend': 55 },
  '抱臂': { 'leftShoulder.pitch': 50, 'leftShoulder.spread': -55, 'leftShoulder.twist': 75, 'leftElbow.bend': 50, 'rightShoulder.pitch': 90, 'rightShoulder.spread': 55, 'rightShoulder.twist': -45, 'rightElbow.bend': 50 },
  '叉腰': { 'leftShoulder.pitch': -36, 'leftShoulder.twist': 80, 'leftElbow.bend': 86, 'rightShoulder.pitch': -36, 'rightShoulder.twist': -80, 'rightElbow.bend': 86 },
  '指':   { 'rightShoulder.pitch': 76, 'rightElbow.bend': 6, 'leftElbow.bend': 18 },
};
const POSE_ORDER = Object.keys(POSES);

const SCENES = {
  forest: { name: '森林', bg: '#C6D9CE', bgDark: '#0F1A16', fog: 0.018, ground: '#3C543A', grid: 0x6A8A68 },
  wild:   { name: '荒原', bg: '#D7B58C', bgDark: '#211912', fog: 0.014, ground: '#9A784D', grid: 0xC4A070 },
  street: { name: '街道', bg: '#BBD1E2', bgDark: '#121822', fog: 0.012, ground: '#4D5259', grid: 0x7A828C },
  indoor: { name: '室内', bg: '#DFD6C5', bgDark: '#1E1B18', fog: 0.010, ground: '#9E8D72', grid: 0xC0B096 },
  studio: { name: '暗棚', bg: '#0A0B0F', bgDark: '#08090C', fog: 0.000, ground: '#1A1D24', grid: 0x3E4352 },
};
const SHOTS = { '远景': 15, '全景': 9, '中景': 5.4, '近景': 3.2, '特写': 1.8 };
const PROP_TYPES = ['松树', '岩石', '石门', '木箱', '路灯', '桌椅'];

function normalizeLegacyPose(p) {
  if (!p) return '站';
  if (POSES[p]) return p;
  if (p === '闪避') return '格挡';
  return '站';
}

function defaultScene(type = 'forest') {
  const s = {
    type,
    duration: 10,
    showLabels: true,
    camera: { azimuth: 28, elevation: 14, distance: 8.5, focal: 35, shot: '全景', target: [0, 1.0, 0] },
    persons: [
      { id: uid('p'), name: '角色1', bodyType: 'male-standard-adult', body: { gender: 'male', build: 'standard', age: 'adult' }, x: 0, z: -3.2, rot: 0, scale: 1, pose: '走', color: CHAR_COLORS[0], visible: true }
    ],
    props: [],
    keyframes: [],
  };
  if (type === 'forest') {
    const pId = s.persons[0].id;
    s.keyframes = [
      { id: uid('k'), time: 0, persons: { [pId]: { x: 0, z: -3.5, rot: 0, pose: '走' } }, camera: { azimuth: 32, elevation: 14, distance: 8.5, focal: 35 } },
      { id: uid('k'), time: 5, persons: { [pId]: { x: 0.2, z: 0.5, rot: 6, pose: '走' } }, camera: { azimuth: 12, elevation: 11, distance: 6.2, focal: 42 } },
      { id: uid('k'), time: 10, persons: { [pId]: { x: -0.1, z: 4.2, rot: -4, pose: '站' } }, camera: { azimuth: -20, elevation: 13, distance: 7.4, focal: 50 } },
    ];
  } else if (type === 'wild') {
    s.props = [
      { id: uid('pr'), type: '石门', x: 0, z: -3.2, rot: 0, scale: 1, visible: true },
      { id: uid('pr'), type: '岩石', x: -2.8, z: -0.6, rot: 20, scale: 1.1, visible: true },
      { id: uid('pr'), type: '岩石', x: 2.9, z: 0.8, rot: -15, scale: 1.3, visible: true },
    ];
    const pId = s.persons[0].id;
    s.keyframes = [
      { id: uid('k'), time: 0, persons: { [pId]: { x: 0, z: -0.5, rot: 0, pose: '起势' } }, camera: { azimuth: -24, elevation: 13, distance: 9, focal: 35 } },
      { id: uid('k'), time: 5, persons: { [pId]: { x: 0.2, z: 0.3, rot: 12, pose: '出拳' } }, camera: { azimuth: 4, elevation: 11, distance: 5.5, focal: 50 } },
      { id: uid('k'), time: 10, persons: { [pId]: { x: 0.4, z: 1.0, rot: -8, pose: '格挡' } }, camera: { azimuth: 28, elevation: 14, distance: 8, focal: 38 } },
    ];
  } else if (type === 'street') {
    s.props = [
      { id: uid('pr'), type: '路灯', x: -2.5, z: -1, rot: 0, scale: 1, visible: true },
      { id: uid('pr'), type: '木箱', x: 2.2, z: 1, rot: 25, scale: 1, visible: true },
    ];
  } else if (type === 'indoor') {
    s.props = [
      { id: uid('pr'), type: '桌椅', x: -1.8, z: -0.6, rot: 20, scale: 1, visible: true },
      { id: uid('pr'), type: '木箱', x: 2.0, z: -1.2, rot: 0, scale: 1, visible: true },
    ];
  }
  return s;
}

/* ==================== GLB 单例加载 & 骨骼套姿势 ==================== */
let cachedGltfPromise = null;
let cachedGltfScene = null;
let modelLoadState = { status: 'idle', progress: 0, loaded: 0, total: 0, error: '', startedAt: 0, finishedAt: 0 };
const loadProgressListeners = new Set();
function notifyModelProgress() { loadProgressListeners.forEach((fn) => { try { fn(modelLoadState); } catch (e) {} }); }
async function fetchModelBuffer(url) {
  const expected = MODEL_SIZES[url] || 0;
  const report = (loaded, total) => {
    const t = total || expected;
    modelLoadState = Object.assign({}, modelLoadState, {
      status: 'loading', loaded, total: t,
      progress: t ? Math.min(0.99, loaded / t) : 0,
    });
    notifyModelProgress();
  };
  /* Cache Storage：二次打开直接读本地缓存，不再走网络 */
  let cache = null;
  try { if (window.caches) cache = await caches.open('muse-director-model-v1'); } catch (e) {}
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit) { const buf = await hit.arrayBuffer(); report(buf.byteLength, buf.byteLength); return buf; }
    } catch (e) {}
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = Number(res.headers.get('content-length')) || 0;
  let buf;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    const chunks = []; let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); loaded += value.byteLength;
      report(loaded, total); /* 无 content-length 时用已知体积估算，KB 实时增长不停 0% */
    }
    buf = await new Response(new Blob(chunks)).arrayBuffer();
  } else {
    buf = await res.arrayBuffer(); report(buf.byteLength, total);
  }
  if (cache) { try { await cache.put(url, new Response(buf.slice(0), { headers: { 'Content-Type': 'model/gltf-binary' } })); } catch (e) {} }
  return buf;
}
async function parseModel(url) {
  const buf = await fetchModelBuffer(url);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
  return gltf.scene;
}
function loadBaseMannequin(onProgress, forceRetry) {
  if (onProgress) loadProgressListeners.add(onProgress);
  if (cachedGltfScene) { modelLoadState = Object.assign({}, modelLoadState, { status: 'ready', progress: 1 }); notifyModelProgress(); return Promise.resolve(cachedGltfScene); }
  if (forceRetry) cachedGltfPromise = null;
  if (!cachedGltfPromise) {
    modelLoadState = { status: 'loading', progress: 0, loaded: 0, total: MODEL_SIZES[MODEL_URL], error: '', startedAt: performance.now(), finishedAt: 0, source: 'optimized' };
    notifyModelProgress();
    cachedGltfPromise = (async () => {
      try {
        return await Promise.race([
          parseModel(MODEL_URL),
          new Promise((_, rej) => setTimeout(() => rej(new Error('压缩版加载超时')), 20000)),
        ]);
      } catch (err1) {
        /* 压缩版失败自动回退原版 GLB */
        modelLoadState = Object.assign({}, modelLoadState, { status: 'loading', loaded: 0, total: MODEL_SIZES[MODEL_FALLBACK_URL], source: 'original-fallback' });
        notifyModelProgress();
        return parseModel(MODEL_FALLBACK_URL);
      }
    })().then((scene) => {
      cachedGltfScene = scene;
      modelLoadState = Object.assign({}, modelLoadState, { status: 'ready', progress: 1, loaded: modelLoadState.total, finishedAt: performance.now() });
      notifyModelProgress(); return scene;
    }).catch((err) => {
      cachedGltfPromise = null;
      modelLoadState = Object.assign({}, modelLoadState, { status: 'error', error: (err && err.message) || '网络或文件读取失败', finishedAt: performance.now() });
      notifyModelProgress(); return null;
    });
  }
  return cachedGltfPromise;
}
/* 模块一加载就预加载（不等空闲回调），打开导演台时多半已就绪 */
function preloadMannequin() { return loadBaseMannequin(); }
function modelState() { return Object.assign({}, modelLoadState, { url: MODEL_URL }); }
preloadMannequin();

function getBones(root) {
  const map = new Map();
  root.traverse((c) => { if (c.isBone) map.set(c.name, c); });
  return map;
}

function snapshotRest(root) {
  const rest = new Map();
  for (const [name, bone] of getBones(root)) {
    rest.set(name, {
      p: [bone.position.x, bone.position.y, bone.position.z],
      q: [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w],
      s: [bone.scale.x, bone.scale.y, bone.scale.z],
    });
  }
  return rest;
}

function controlsForPose(poseName, animPhase, isPlaying) {
  const base = POSES[normalizeLegacyPose(poseName)] || {};
  const ctrl = Object.assign({}, base);
  delete ctrl.animated;
  delete ctrl.highArm;
  ctrl._highArm = !!base.highArm;
  if (base.animated === 'walk' && isPlaying) {
    const w = Math.sin(animPhase * 4.4);
    const w2 = Math.sin(animPhase * 4.4 + Math.PI);
    ctrl['leftHip.pitch'] = w * 28;
    ctrl['rightHip.pitch'] = w2 * 28;
    ctrl['leftKnee.bend'] = Math.max(0, -w) * 32 + 6;
    ctrl['rightKnee.bend'] = Math.max(0, -w2) * 32 + 6;
    ctrl['leftShoulder.pitch'] = w2 * 26;
    ctrl['rightShoulder.pitch'] = w * 26;
    ctrl['leftElbow.bend'] = Math.max(0, w2) * 20 + 10;
    ctrl['rightElbow.bend'] = Math.max(0, w) * 20 + 10;
    ctrl['body.offsetY'] = Math.abs(Math.cos(animPhase * 4.4)) * 0.035;
    ctrl['body.yaw'] = Math.sin(animPhase * 4.4) * 5;
  } else if (base.animated === 'run' && isPlaying) {
    const w = Math.sin(animPhase * 7.8);
    const w2 = Math.sin(animPhase * 7.8 + Math.PI);
    ctrl['body.pitch'] = 10;
    ctrl['leftHip.pitch'] = w * 46;
    ctrl['rightHip.pitch'] = w2 * 46;
    ctrl['leftKnee.bend'] = Math.max(0, -w) * 62 + 12;
    ctrl['rightKnee.bend'] = Math.max(0, -w2) * 62 + 12;
    ctrl['leftShoulder.pitch'] = w2 * 48;
    ctrl['rightShoulder.pitch'] = w * 48;
    ctrl['leftElbow.bend'] = 68;
    ctrl['rightElbow.bend'] = 68;
    ctrl['body.offsetY'] = Math.abs(Math.sin(animPhase * 7.8)) * 0.09;
  } else if (base.animated === 'wave' && isPlaying) {
    ctrl['rightElbow.bend'] = 52 + Math.sin(animPhase * 6.5) * 22;
    ctrl['rightShoulder.spread'] = 112 + Math.sin(animPhase * 3.25) * 8;
  }
  return ctrl;
}

function applyRigPose(model, rest, person, controls) {
  const bt = person && person.bones ? person : composeBody(person || {});
  const lim = bt.limit;
  const armLim = controls._highArm ? 165 : lim;
  const a = (k) => rad(clamp(controls[k] || 0, -lim, lim));
  const aArm = (k) => rad(clamp(controls[k] || 0, -armLim, armLim));
  const neg = (v) => (v === 0 ? 0 : -v);
  const rots = {
    [BONES.pelvis]:        [a('body.yaw'), a('body.roll'), neg(a('body.pitch'))],
    [BONES.spine1]:        [a('torso.yaw'), a('torso.roll'), neg(a('torso.pitch'))],
    [BONES.head]:          [a('head.yaw'), a('head.roll'), a('head.pitch')],
    [BONES.leftUpperArm]:  [a('leftShoulder.twist'), aArm('leftShoulder.spread'), neg(aArm('leftShoulder.pitch'))],
    [BONES.rightUpperArm]: [a('rightShoulder.twist'), aArm('rightShoulder.spread'), neg(aArm('rightShoulder.pitch'))],
    [BONES.leftForearm]:   [0, 0, neg(a('leftElbow.bend'))],
    [BONES.rightForearm]:  [0, 0, neg(a('rightElbow.bend'))],
    [BONES.leftThigh]:     [a('leftHip.twist'), neg(a('leftHip.spread')), a('leftHip.pitch')],
    [BONES.rightThigh]:    [a('rightHip.twist'), neg(a('rightHip.spread')), a('rightHip.pitch')],
    [BONES.leftCalf]:      [0, 0, neg(a('leftKnee.bend'))],
    [BONES.rightCalf]:     [0, 0, neg(a('rightKnee.bend'))],
    [BONES.leftFoot]:      [a('leftFoot.twist'), a('leftFoot.roll'), a('leftFoot.pitch')],
    [BONES.rightFoot]:     [a('rightFoot.twist'), a('rightFoot.roll'), a('rightFoot.pitch')],
  };
  const baseScales = { [BONES.spine1]: [1, 1.02, 1.02] };
  const offsetY = Number.isFinite(controls['body.offsetY']) ? controls['body.offsetY'] : 0;
  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler(0, 0, 0, 'XYZ');

  for (const [name, bone] of getBones(model)) {
    const r = rest.get(name);
    if (!r) continue;
    bone.position.set(r.p[0], r.p[1], r.p[2]);
    bone.quaternion.set(r.q[0], r.q[1], r.q[2], r.q[3]);
    bone.scale.set(r.s[0], r.s[1], r.s[2]);
    if (name === BONES.pelvis && offsetY !== 0) {
      bone.position.z += offsetY * METERS_TO_INCHES;
    }
    const sc = bt.bones[name] || baseScales[name];
    if (sc) bone.scale.set(r.s[0] * sc[0], r.s[1] * sc[1], r.s[2] * sc[2]);
    const rot = rots[name];
    if (rot) {
      eTmp.set(rot[0], rot[1], rot[2], 'XYZ');
      bone.quaternion.multiply(qTmp.setFromEuler(eTmp));
    }
    const armDef = DEFAULT_ARM_POSE[name];
    if (armDef) {
      eTmp.set(armDef[0], armDef[1], armDef[2], 'XYZ');
      bone.quaternion.multiply(qTmp.setFromEuler(eTmp));
    }
  }
  model.updateMatrixWorld(true);
}

function alignGround(root) {
  const box = new THREE.Box3();
  for (let i = 0; i < 4; i++) {
    root.updateMatrixWorld(true);
    box.setFromObject(root);
    if (box.isEmpty() || !Number.isFinite(box.min.y)) break;
    const diff = -box.min.y;
    if (Math.abs(diff) < 1e-4) break;
    root.position.y += diff;
  }
  root.updateMatrixWorld(true);
  box.setFromObject(root);
  return Number.isFinite(box.max.y) ? box.max.y : 1.9;
}

/* ==================== 3D 场景装饰（真实森林 / 荒原 / 街道 / 室内 / 暗棚） ==================== */
function makeTree(height = 5.5, pine = true) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5C4030, roughness: 0.9 });
  const trunkH = height * (pine ? 0.34 : 0.44);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, trunkH, 8), trunkMat);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true; trunk.receiveShadow = true;
  g.add(trunk);

  if (pine) {
    const colors = [0x264B34, 0x2F5E3F, 0x3A704C];
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.35 - i * 0.32, height * (0.42 - i * 0.06), 9),
        new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.85 })
      );
      cone.position.y = trunkH + i * height * 0.22 + height * 0.14;
      cone.castShadow = true; cone.receiveShadow = true;
      g.add(cone);
    }
  } else {
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), new THREE.MeshStandardMaterial({ color: 0x3C6E47, roughness: 0.85 }));
    crown.position.y = trunkH + 1.1; crown.castShadow = true; g.add(crown);
  }
  return g;
}

function makePropMesh(p) {
  const g = new THREE.Group();
  if (p.type === '松树') {
    g.add(makeTree(5.6, true));
  } else if (p.type === '岩石') {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), new THREE.MeshStandardMaterial({ color: 0x6E6659, roughness: 0.92 }));
    rock.scale.set(1.2, 0.72, 1.0); rock.position.y = 0.4; rock.castShadow = true; rock.receiveShadow = true;
    g.add(rock);
  } else if (p.type === '石门') {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8A8A91, roughness: 0.85 });
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.8, 0.6), mat); l.position.set(-1.0, 1.4, 0); l.castShadow = true;
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.8, 0.6), mat); r.position.set(1.0, 1.4, 0); r.castShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.5, 0.75), mat); top.position.set(0, 2.95, 0); top.castShadow = true;
    g.add(l, r, top);
  } else if (p.type === '木箱') {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshStandardMaterial({ color: 0xA87A4A, roughness: 0.8 }));
    m.position.y = 0.45; m.castShadow = true; m.receiveShadow = true; g.add(m);
  } else if (p.type === '路灯') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3E434A, roughness: 0.5, metalness: 0.6 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8), poleMat); pole.position.y = 1.8; pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.08), poleMat); arm.position.set(0.4, 3.55, 0);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshStandardMaterial({ color: 0xFFE699, emissive: 0xF5B942, emissiveIntensity: 1.4 })); bulb.position.set(0.82, 3.44, 0);
    g.add(pole, arm, bulb);
  } else if (p.type === '桌椅') {
    const wood = new THREE.MeshStandardMaterial({ color: 0x8F633F, roughness: 0.75 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.85), wood); top.position.y = 0.75; top.castShadow = true;
    g.add(top);
    [[-0.6,-0.32],[0.6,-0.32],[-0.6,0.32],[0.6,0.32]].forEach(([x,z]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.08), wood); leg.position.set(x, 0.375, z); leg.castShadow = true; g.add(leg);
    });
  }
  return g;
}

function buildForestBackdrop() {
  const grp = new THREE.Group();
  const pathMat = new THREE.MeshStandardMaterial({ color: 0x7A6648, roughness: 0.96 });
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 48), pathMat);
  trail.rotation.x = -Math.PI / 2; trail.position.y = 0.012; trail.receiveShadow = true;
  grp.add(trail);
  /* 树木 InstancedMesh：16 棵树由约 62 个 Mesh 降为 5 个 draw call（去掉 2 棵贴相机轨道的，原版靠视锥剔除隐藏，实例化整组不剔除会糊屏） */
  const spots = [
    [-4.2, -9, 6.2, true], [4.5, -10, 6.8, true], [-6.8, -5, 7.2, true], [6.4, -4, 5.4, false],
    [-3.6, -2.5, 5.0, false], [3.9, -1.8, 6.5, true], [-7.5, 2, 7.5, true], [7.2, 2.5, 6.0, true],
    [-6.2, 9, 6.8, true], [5.8, 9.5, 6.4, true],
    [-9.5, -11, 7.8, true], [9.2, -8, 7.6, true], [-10, 5, 7.4, true], [10.2, 6, 7.0, true],
    [-2.5, -14, 7.5, true], [2.4, -14.5, 6.6, true],
  ];
  const dummy = new THREE.Object3D();
  const setInst = (mesh, i, x, y, z, ry, sx, sy, sz) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
  };
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.14, 0.24, 1, 7),
    new THREE.MeshStandardMaterial({ color: 0x5C4030, roughness: 0.9 }), spots.length);
  const pineSpots = spots.filter((s) => s[3]);
  const crownSpots = spots.filter((s) => !s[3]);
  const coneLayers = [0x264B34, 0x2F5E3F, 0x3A704C].map((c) => new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 8),
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }), pineSpots.length));
  const crowns = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1.3, 0),
    new THREE.MeshStandardMaterial({ color: 0x3C6E47, roughness: 0.85 }), crownSpots.length);
  spots.forEach(([x, z, h, pine], i) => {
    const trunkH = h * (pine ? 0.34 : 0.44);
    setInst(trunks, i, x, trunkH / 2, z, x * 1.7 + z * 0.9, 1, trunkH, 1);
  });
  pineSpots.forEach(([x, z, h], i) => {
    const trunkH = h * 0.34, ry = x * 1.7 + z * 0.9;
    coneLayers.forEach((mesh, l) => {
      const r = 1.35 - l * 0.32, ch = h * (0.42 - l * 0.06);
      setInst(mesh, i, x, trunkH + l * h * 0.22 + h * 0.14, z, ry, r, ch, r);
    });
  });
  crownSpots.forEach(([x, z, h], i) => {
    setInst(crowns, i, x, h * 0.44 + 1.1, z, x * 1.7 + z * 0.9, 1, 1, 1);
  });
  [trunks, crowns, ...coneLayers].forEach((m) => {
    m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; grp.add(m);
  });
  return grp;
}

/* ==================== 导出下载工具 ==================== */
function triggerDownload(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ==================== 样式 ==================== */
const CSS = [
  '.ds-root{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;background:var(--bg,#111113);color:var(--text,#F4F4F5);font-family:-apple-system,"PingFang SC","Noto Sans SC",sans-serif}',
  '.ds-head{height:54px;flex:none;display:flex;align-items:center;gap:7px;padding:0 12px;background:var(--surface,#1C1C20);border-bottom:1px solid var(--border,#2C2C34)}',
  '.ds-brand{display:inline-flex;align-items:center;gap:6px;font-weight:800;font-size:14px;white-space:nowrap}',
  '.ds-seg-mid{margin:0 auto;display:inline-flex;padding:3px;border-radius:10px;background:var(--subtle,#24242A);border:1px solid var(--border,#2C2C34);gap:2px}',
  '.ds-seg-mid button{height:26px;padding:0 11px;border-radius:7px;font-size:12px;font-weight:700;color:var(--text-2,#A1A1AA);background:none;border:none;cursor:pointer}',
  '.ds-seg-mid button.on{background:var(--surface,#1C1C20);color:var(--text,#F4F4F5);box-shadow:0 1px 4px rgba(0,0,0,.22)}',
  '.ds-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:31px;padding:0 10px;border-radius:9px;font-size:12px;font-weight:700;border:1px solid var(--border,#2C2C34);background:var(--surface,#1C1C20);color:var(--text,#F4F4F5);cursor:pointer;white-space:nowrap}',
  '.ds-btn:hover{filter:brightness(1.06)}',
  '.ds-btn.teal{background:#0891B2;border-color:#0891B2;color:#fff}',
  '.ds-btn.purple{background:#7C3AED;border-color:#7C3AED;color:#fff}',
  '.ds-btn.orange{background:#F97316;border-color:#F97316;color:#fff}',
  '.ds-btn.danger{background:#DC2626;border-color:#DC2626;color:#fff}',
  '.ds-btn.soft{background:var(--director-soft,rgba(8,145,178,.18));border-color:var(--director-border,rgba(34,211,238,.45));color:var(--director,#22D3EE)}',
  '.ds-btn:disabled{opacity:.5;cursor:default}',
  '.ds-icon-btn{width:30px;height:30px;border-radius:8px;border:1px solid var(--border,#2C2C34);background:var(--surface,#1C1C20);color:var(--text-2,#A1A1AA);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}',
  '.ds-body{flex:1;display:flex;min-height:0;gap:10px;padding:10px;overflow:hidden}',
  '.ds-left{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;min-height:0}',
  '.ds-stage{flex:1;min-height:240px;position:relative;border-radius:14px;overflow:hidden;border:1px solid var(--border,#2C2C34);background:#0A0B0F;touch-action:none}',
  '.ds-stage canvas{display:block;width:100%;height:100%}',
  '.ds-labels{position:absolute;inset:0;pointer-events:none;overflow:hidden}',
  '.ds-name-pill{position:absolute;transform:translate(-50%,-125%);padding:2px 8px;border-radius:99px;font-size:11px;font-weight:800;background:rgba(15,17,24,.82);color:#fff;white-space:nowrap;border:1px solid rgba(255,255,255,.18);box-shadow:0 2px 6px rgba(0,0,0,.3)}',
  '.ds-name-pill.on{background:#F97316;border-color:#fff}',
  '.ds-safe-frame{position:absolute;inset:8%;border:1.5px dashed rgba(255,255,255,.45);pointer-events:none}',
  '.ds-thirds{position:absolute;inset:8%;pointer-events:none;background:linear-gradient(to right,transparent 33.2%,rgba(255,255,255,.22) 33.3%,transparent 33.5%,transparent 66.5%,rgba(255,255,255,.22) 66.6%,transparent 66.8%),linear-gradient(to bottom,transparent 33.2%,rgba(255,255,255,.22) 33.3%,transparent 33.5%,transparent 66.5%,rgba(255,255,255,.22) 66.6%,transparent 66.8%)}',
  '.ds-float-top{position:absolute;left:10px;top:10px;display:flex;gap:4px;padding:4px;border-radius:10px;background:rgba(20,22,28,.82);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.12);z-index:4}',
  '.ds-float-top button{height:24px;padding:0 8px;border-radius:7px;font-size:11px;font-weight:700;color:#F4F4F5;background:none;border:none;cursor:pointer}',
  '.ds-float-top button.on{background:#0891B2;color:#fff}',
  '.ds-float-bot{position:absolute;left:10px;bottom:10px;padding:4px 10px;border-radius:99px;font-size:11px;font-weight:700;background:rgba(20,22,28,.82);color:#F4F4F5;pointer-events:none;border:1px solid rgba(255,255,255,.12);z-index:4}',
  '.ds-float-bot.playing{background:#F97316;border-color:#FDBA74}',
  '.ds-loading{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:12px 16px;border-radius:12px;background:rgba(17,24,39,.92);color:#fff;font-size:12.5px;font-weight:700;z-index:5;min-width:min(320px,86vw);text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.35)}',
  '.ds-loading-bar{height:6px;border-radius:99px;background:rgba(255,255,255,.22);margin-top:9px;overflow:hidden}',
  '.ds-loading-bar i{display:block;height:100%;width:0;background:#2DD4BF;border-radius:99px;transition:width .18s ease}',
  '.ds-loading-retry{margin-top:11px;min-height:44px;padding:0 20px;border-radius:10px;background:#0D9488;color:#fff;font-weight:800;font-size:13px}',
  '.ds-loading-retry:active{transform:scale(.97)}',
  '.ds-root button{touch-action:manipulation;-webkit-tap-highlight-color:transparent}',
  '.ds-root button:active{transform:scale(.97)}',
  '@media (max-width:760px){.ds-btn,.ds-icon-btn,.ds-pill,.ds-float-top button,.ds-tabs button{min-height:44px}.ds-float-top{max-width:calc(100% - 16px);overflow-x:auto}.ds-float-top button{padding:0 11px;white-space:nowrap;flex:none}.ds-slider-box input[type=range]{height:36px}}',
  '.ds-tl{flex:none;background:var(--surface,#1C1C20);border:1px solid var(--border,#2C2C34);border-radius:14px;padding:9px 12px 10px}',
  '.ds-tl-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px}',
  '.ds-play{width:32px;height:32px;border-radius:50%;border:none;background:#0891B2;color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}',
  '.ds-play.playing{background:#F97316}',
  '.ds-time{font-weight:800;font-size:12.5px;font-variant-numeric:tabular-nums;min-width:96px}',
  '.ds-kfc{font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--subtle,#24242A);color:var(--text-2,#A1A1AA)}',
  '.ds-ruler{display:flex;justify-content:space-between;padding:0 12px 3px 102px;font-size:10px;color:var(--muted,#71717A);font-variant-numeric:tabular-nums}',
  '.ds-tracks{position:relative;display:flex;flex-direction:column;gap:4px;touch-action:none}',
  '.ds-track-row{display:flex;align-items:center;height:28px;border-radius:8px;background:var(--inner,#151518);border:1px solid var(--border,#2C2C34)}',
  '.ds-track-lbl{width:94px;flex:none;padding:0 8px;font-size:10.5px;font-weight:700;color:var(--text-2,#A1A1AA);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-right:1px solid var(--border,#2C2C34)}',
  '.ds-track-lane{position:relative;flex:1;height:100%;margin:0 9px;cursor:pointer}',
  '.ds-kf{position:absolute;top:50%;width:10px;height:10px;transform:translate(-50%,-50%) rotate(45deg);background:#0891B2;border:1.5px solid #fff;cursor:pointer;border-radius:2px;z-index:3}',
  '.ds-kf.person{background:#F97316}',
  '.ds-playhead{position:absolute;top:0;bottom:0;left:0;width:2px;background:#A855F7;pointer-events:none;z-index:2}',
  '.ds-right{width:320px;flex:none;background:var(--surface,#1C1C20);border:1px solid var(--border,#2C2C34);border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;overflow-y:auto}',
  '.ds-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}',
  '.ds-tabs button{height:27px;border-radius:8px;font-size:12px;font-weight:700;background:var(--inner,#151518);color:var(--muted,#71717A);border:none;cursor:pointer}',
  '.ds-tabs button.on{background:var(--director-soft,rgba(8,145,178,.22));color:var(--director,#22D3EE)}',
  '.ds-sec-lbl{font-size:11px;font-weight:700;color:var(--muted,#71717A);margin-top:2px}',
  '.ds-pills{display:flex;flex-wrap:wrap;gap:5px}',
  '.ds-pill{height:25px;padding:0 9px;border-radius:8px;font-size:11.5px;font-weight:700;border:1px solid var(--border,#2C2C34);background:var(--inner,#151518);color:var(--text,#F4F4F5);cursor:pointer}',
  '.ds-pill.on{background:#0891B2;border-color:#0891B2;color:#fff}',
  '.ds-swatch{width:24px;height:24px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}',
  '.ds-swatch.on{border-color:#fff;box-shadow:0 0 0 2px #0891B2}',
  '.ds-slider-box{padding:7px 10px;border-radius:10px;background:var(--inner,#151518);border:1px solid var(--border,#2C2C34)}',
  '.ds-slider-top{display:flex;justify-content:space-between;font-size:11.5px;font-weight:700;margin-bottom:2px}',
  '.ds-slider-top span:last-child{color:#0891B2;font-variant-numeric:tabular-nums}',
  '.ds-slider-box input[type=range]{width:100%;accent-color:#0891B2}',
  '.ds-slider-note{font-size:10px;color:var(--muted,#71717A);margin-top:2px}',
  '.ds-obj-item{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border-radius:8px;background:var(--inner,#151518);border:1px solid var(--border,#2C2C34);cursor:pointer}',
  '.ds-obj-item.on{background:var(--director-soft,rgba(8,145,178,.22));border-color:var(--director-border,#22D3EE)}',
  '.ds-obj-item strong{display:block;font-size:11.5px}',
  '.ds-obj-item span{display:block;font-size:10px;color:var(--muted,#71717A)}',
  '.ds-prompt-box{margin-top:auto;padding:8px 10px;border-radius:10px;background:var(--inner,#151518);border:1px solid var(--border,#2C2C34);font-size:11px;line-height:1.45;color:var(--text-2,#A1A1AA)}',
  '.ds-prompt-box strong{display:block;font-size:10.5px;color:#0891B2;margin-bottom:2px}',
  '.ds-prog{height:6px;border-radius:99px;background:var(--subtle,#24242A);overflow:hidden;display:none;margin-top:5px}',
  '.ds-prog i{display:block;height:100%;width:0;background:#7C3AED}',
  '.ds-status-row{font-size:11px;color:var(--muted,#71717A);margin-top:4px;display:flex;justify-content:space-between;gap:8px;align-items:center}',
  '.ds-mob-foot,.ds-mob-only{display:none}',
  '@media (max-width:760px){',
  '  .ds-desk-only{display:none !important}',
  '  .ds-mob-only{display:inline-flex}',
  '  .ds-body{flex-direction:column;padding:8px;overflow-y:auto}',
  '  .ds-stage{height:260px;min-height:260px;flex:none}',
  '  .ds-ruler{display:none}',
  '  .ds-track-lbl{width:56px;font-size:9.5px}',
  '  .ds-right{width:auto;flex:none;overflow:visible}',
  '  .ds-mob-foot{display:flex;gap:7px;padding:9px 10px calc(9px + env(safe-area-inset-bottom));background:var(--surface,#1C1C20);border-top:1px solid var(--border,#2C2C34)}',
  '  .ds-mob-foot .ds-btn{flex:1;height:38px;border-radius:11px}',
  '}'
].join('\n');

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};

/* ==================== 关键帧插值 ==================== */
function captureKeyframe(scene, t) {
  const persons = {};
  scene.persons.forEach((p) => { persons[p.id] = { x: p.x, z: p.z, rot: p.rot, pose: p.pose }; });
  return {
    id: uid('k'),
    time: Number(t.toFixed(2)),
    persons,
    camera: { azimuth: scene.camera.azimuth, elevation: scene.camera.elevation, distance: scene.camera.distance, focal: scene.camera.focal },
  };
}

function applyAt(scene, t) {
  const kfs = (scene.keyframes || []).slice().sort((a, b) => a.time - b.time);
  if (!kfs.length) return;
  let a = null, b = null;
  for (const k of kfs) {
    if (k.time <= t) a = k;
    if (!b && k.time >= t) b = k;
  }
  a = a || b; b = b || a;
  const r = (b.time - a.time) > 1e-4 ? clamp((t - a.time) / (b.time - a.time), 0, 1) : 0;
  scene.persons.forEach((p) => {
    const pa = a.persons[p.id], pb = b.persons[p.id];
    if (pa && pb) {
      p.x = lerp(pa.x, pb.x, r);
      p.z = lerp(pa.z, pb.z, r);
      p.rot = lerp(pa.rot, pb.rot, r);
      p.pose = r < 0.5 ? pa.pose : pb.pose;
    } else if (pa || pb) {
      const q = pa || pb;
      p.x = q.x; p.z = q.z; p.rot = q.rot; p.pose = q.pose;
    }
  });
  ['azimuth', 'elevation', 'distance', 'focal'].forEach((k) => {
    scene.camera[k] = lerp(a.camera[k], b.camera[k], r);
  });
}

function buildCameraPrompt(scene) {
  const cam = scene.camera;
  const kfs = (scene.keyframes || []).slice().sort((a, b) => a.time - b.time);
  let move = '固定机位';
  if (kfs.length >= 2) {
    const a = kfs[0].camera, b = kfs[kfs.length - 1].camera, parts = [];
    if (Math.abs(b.azimuth - a.azimuth) > 5) parts.push(b.azimuth > a.azimuth ? '向右环绕跟拍' : '向左环绕跟拍');
    if (b.distance < a.distance - 0.5) parts.push('推近');
    else if (b.distance > a.distance + 0.5) parts.push('拉远');
    if (Math.abs(b.focal - a.focal) > 4) parts.push(`焦段 ${Math.round(a.focal)}→${Math.round(b.focal)}mm`);
    const walked = scene.persons.some((p) => {
      const pa = kfs[0].persons[p.id], pb = kfs[kfs.length - 1].persons[p.id];
      return pa && pb && Math.hypot(pb.x - pa.x, pb.z - pa.z) > 0.6;
    });
    if (walked) parts.push('人物沿路径移动');
    move = parts.length ? parts.join('，') : '微幅呼吸运镜';
  }
  const activeCount = scene.persons.filter((p) => p.visible !== false).length;
  const first = scene.persons[0];
  const who = activeCount > 2
    ? `${activeCount} 名素体群演阵列`
    : scene.persons.filter((p) => p.visible !== false).map((p) => `${p.name}(${composeBody(p).label}·${normalizeLegacyPose(p.pose)})`).join('、') || '无人物';
  return `${(SCENES[scene.type] || SCENES.forest).name}场景，${who}；${cam.shot || '全景'} ${Math.round(cam.focal)}mm（竖直 FOV ${focalToFov(cam.focal).toFixed(0)}°），距主体 ${cam.distance.toFixed(1)}m，运镜：${move}，时长 ${scene.duration} 秒（0–60s 可调）。严格参考导出的运镜视频生成。`;
}

/* ==================== 打开导演台 ==================== */
export function open(node, opts = {}) {
  const saved = node && node.config && node.config.director;
  let scene = saved && Array.isArray(saved.persons) ? cloneData(saved) : defaultScene('forest');
  if (!scene.keyframes) scene.keyframes = [];
  if (!scene.camera.target) scene.camera.target = [0, 1.0, 0];
  if (!SCENES[scene.type]) scene.type = 'forest';
  scene.duration = clamp(Number(scene.duration) || 10, 1, 60);
  if (scene.showLabels == null) scene.showLabels = true;
  scene.persons.forEach((p) => {
    normalizePersonBody(p);
    p.pose = normalizeLegacyPose(p.pose);
    if (p.visible == null) p.visible = true;
  });

  let selectedId = scene.persons[0]?.id || null;
  let activeTab = 'camera'; // camera | person | prop | scene
  let directorView = false;
  let showGrid = true;
  let playing = false;
  let looping = true;
  let playTime = 0; // 真实连续浮点时间！不再被 Math.round 归零冻结
  let lastFrameTs = 0;
  let rafId = 0;
  let baseGltf = null;
  let exporting = false;
  let cancelExport = false;

  if (!document.getElementById('ds-v3-style')) {
    const st = el('style'); st.id = 'ds-v3-style'; st.textContent = CSS; document.head.appendChild(st);
  }

  /* ---------- DOM ---------- */
  const root = el('div', 'ds-root');
  const head = el('header', 'ds-head');
  const backBtn = el('button', 'ds-btn', '✕ <span class="ds-desk-only">返回画布</span>');
  const brand = el('div', 'ds-brand', `3D 导演台 · <span id="dsScName">${SCENES[scene.type].name}</span>`);
  const segMid = el('div', 'ds-seg-mid ds-desk-only');
  const dirViewBtn = el('button', '', '导演视角');
  const camViewBtn = el('button', 'on', '机位视角');
  segMid.append(dirViewBtn, camViewBtn);
  const mobViewBtn = el('button', 'ds-btn soft ds-mob-only', '机位视角');
  const themeBtn = el('button', 'ds-icon-btn', document.documentElement.getAttribute('data-theme') === 'warm-night' ? '☀' : '☾');
  themeBtn.title = '切换主题：黑白经典 / 暖纸 / 暖夜护眼';
  const saveBtnTop = el('button', 'ds-btn ds-desk-only', '保存');
  const pngBtnTop = el('button', 'ds-btn teal ds-desk-only', '导出构图图');
  const vidBtnTop = el('button', 'ds-btn purple ds-desk-only', '导出参考视频');
  head.append(backBtn, brand, segMid, mobViewBtn, themeBtn, saveBtnTop, pngBtnTop, vidBtnTop);
  root.appendChild(head);

  const body = el('div', 'ds-body');
  const left = el('div', 'ds-left');
  const stage = el('div', 'ds-stage');
  const labelsLayer = el('div', 'ds-labels');
  const safeFrame = el('div', 'ds-safe-frame');
  const thirds = el('div', 'ds-thirds');
  const loadingEl = el('div', 'ds-loading');
  loadingEl.innerHTML = '<div class="ds-loading-txt">正在加载 UE 人偶…</div><div class="ds-loading-bar"><i></i></div><button type="button" class="ds-loading-retry" hidden>重试加载人偶</button>';
  const loadingTxt = loadingEl.querySelector('.ds-loading-txt');
  const loadingBar = loadingEl.querySelector('.ds-loading-bar i');
  const loadingRetry = loadingEl.querySelector('.ds-loading-retry');

  const floatTop = el('div', 'ds-float-top');
  const ftPerson = el('button', '', '+ 角色');
  const ftCrowd = el('button', '', '+ 阵列');
  const ftGlb = el('button', '', '导入GLB');
  const ftGrid = el('button', 'on', '九宫格');
  const ftLbl = el('button', scene.showLabels ? 'on' : '', '标签');
  const ftShadow = el('button', 'on', '阴影');
  floatTop.append(ftPerson, ftCrowd, ftGlb, ftGrid, ftLbl, ftShadow);
  const floatBot = el('div', 'ds-float-bot', '');
  stage.append(labelsLayer, safeFrame, thirds, floatTop, floatBot, loadingEl);
  left.appendChild(stage);

  /* 时间线 (0–60 秒) */
  const tl = el('div', 'ds-tl');
  const tlBar = el('div', 'ds-tl-bar');
  const playBtn = el('button', 'ds-play', '▶');
  const loopBtn = el('button', 'ds-btn soft', '循环');
  const timeLbl = el('span', 'ds-time', '00.0 / 10.0s');
  const kfCountLbl = el('span', 'ds-kfc', '◆ 0 帧');
  const durQuick = el('div', 'ds-pills ds-desk-only');
  [5, 10, 15, 30, 60].forEach((d) => {
    const b = el('button', 'ds-pill' + (scene.duration === d ? ' on' : ''), d + 's');
    b.onclick = () => {
      scene.duration = d;
      scene.keyframes = scene.keyframes.filter((k) => k.time <= d);
      playTime = Math.min(playTime, d);
      syncAll();
    };
    durQuick.appendChild(b);
  });
  const spacer = el('span'); spacer.style.marginLeft = 'auto';
  const kfDelBtn = el('button', 'ds-btn ds-desk-only', '删最近帧');
  const kfAddBtn = el('button', 'ds-btn teal', '◆ 打关键帧');
  tlBar.append(playBtn, loopBtn, timeLbl, kfCountLbl, durQuick, spacer, kfDelBtn, kfAddBtn);

  const ruler = el('div', 'ds-ruler');
  const tracks = el('div', 'ds-tracks');
  const camRow = el('div', 'ds-track-row');
  camRow.appendChild(el('div', 'ds-track-lbl', '主机位轨道'));
  const camLane = el('div', 'ds-track-lane');
  const camHead = el('div', 'ds-playhead'); camLane.appendChild(camHead);
  camRow.appendChild(camLane);

  const perRow = el('div', 'ds-track-row');
  perRow.appendChild(el('div', 'ds-track-lbl', '角色/阵列轨道'));
  const perLane = el('div', 'ds-track-lane');
  const perHead = el('div', 'ds-playhead'); perLane.appendChild(perHead);
  perRow.appendChild(perLane);
  tracks.append(camRow, perRow);

  const prog = el('div', 'ds-prog', '<i></i>');
  const statusRow = el('div', 'ds-status-row');
  const statusText = el('span', '', '就绪：支持 0–60 秒时间线播放与 1280×720 导出');
  const cancelBtn = el('button', 'ds-btn danger', '取消录制'); cancelBtn.style.display = 'none';
  statusRow.append(statusText, cancelBtn);
  tl.append(tlBar, ruler, tracks, prog, statusRow);
  left.appendChild(tl);
  body.appendChild(left);

  /* 右侧检查器 */
  const right = el('aside', 'ds-right');
  const tabBar = el('div', 'ds-tabs');
  const tabBtns = {};
  [['camera', '机位'], ['person', '角色'], ['prop', '道具'], ['scene', '场景']].forEach(([k, lbl]) => {
    const b = el('button', k === activeTab ? 'on' : '', lbl);
    b.onclick = () => { activeTab = k; renderInspector(); };
    tabBtns[k] = b; tabBar.appendChild(b);
  });
  const inspBody = el('div'); inspBody.style.cssText = 'display:flex;flex-direction:column;gap:7px';
  const promptBox = el('div', 'ds-prompt-box');
  right.append(tabBar, inspBody, promptBox);
  body.appendChild(right);
  root.appendChild(body);

  const mobFoot = el('div', 'ds-mob-foot');
  const mobSave = el('button', 'ds-btn', '保存');
  const mobPng = el('button', 'ds-btn teal', '导出构图图');
  const mobVid = el('button', 'ds-btn purple', '导出参考视频');
  mobFoot.append(mobSave, mobPng, mobVid);
  root.appendChild(mobFoot);

  const glbInput = el('input'); glbInput.type = 'file'; glbInput.accept = '.glb'; glbInput.hidden = true;
  root.appendChild(glbInput);
  document.body.appendChild(root);

  /* ---------- Three.js 场景搭建 ---------- */
  const isMobileStage = window.innerWidth <= 760 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !isMobileStage, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  } catch (e) {
    loadingEl.style.display = 'block';
    loadingTxt.textContent = '当前浏览器无法创建 WebGL，导演台 3D 无法显示。请换浏览器或开启硬件加速后重试。';
    loadingRetry.hidden = false;
    loadingRetry.textContent = '关闭导演台';
    loadingRetry.onclick = () => root.remove();
    statusText.textContent = 'WebGL 不可用';
    return { close: () => root.remove() };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileStage ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = isMobileStage ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  stage.insertBefore(renderer.domElement, stage.firstChild);

  const threeScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(focalToFov(scene.camera.focal), 16 / 9, 0.1, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49;

  /* 柔和三点布光 */
  const hemiLight = new THREE.HemisphereLight(0xFFFFFF, 0x3D3E45, 1.05);
  threeScene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xFFF6E6, 1.85);
  sunLight.position.set(10, 16, 10);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobileStage ? 512 : 1024, isMobileStage ? 512 : 1024);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = isMobileStage ? 40 : 60;
  const shadowRange = isMobileStage ? 12 : 18;
  sunLight.shadow.camera.left = -shadowRange; sunLight.shadow.camera.right = shadowRange;
  sunLight.shadow.camera.top = shadowRange; sunLight.shadow.camera.bottom = -shadowRange;
  threeScene.add(sunLight);
  const rimLight = new THREE.DirectionalLight(0x88CCFF, 0.55);
  rimLight.position.set(-10, 8, -10);
  threeScene.add(rimLight);

  let groundMesh = null, gridHelper = null, envGroup = null, pathLine = null, camCone = null;
  const personEntries = new Map(); // id -> { root, model, rest, materials, bodyType, height, labelEl }
  const propEntries = new Map();   // id -> Group
  const customModels = [];

  function rebuildEnvironment() {
    if (groundMesh) threeScene.remove(groundMesh);
    if (gridHelper) threeScene.remove(gridHelper);
    if (envGroup) threeScene.remove(envGroup);
    const meta = SCENES[scene.type] || SCENES.forest;
    const isDark = document.documentElement.getAttribute('data-theme') === 'warm-night';
    const bgHex = isDark ? meta.bgDark : meta.bg;
    threeScene.background = new THREE.Color(bgHex);
    threeScene.fog = meta.fog > 0 ? new THREE.FogExp2(bgHex, meta.fog) : null;

    groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshStandardMaterial({ color: meta.ground, roughness: 0.95 })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = true;
    threeScene.add(groundMesh);

    gridHelper = new THREE.GridHelper(isMobileStage ? 40 : 60, isMobileStage ? 20 : 60, meta.grid, meta.grid);
    gridHelper.material.transparent = true;
    gridHelper.material.opacity = scene.type === 'studio' ? 0.5 : 0.22;
    gridHelper.position.y = 0.008;
    threeScene.add(gridHelper);

    envGroup = new THREE.Group();
    if (scene.type === 'forest') envGroup.add(buildForestBackdrop());
    threeScene.add(envGroup);
  }

  function buildOrSyncPerson(p) {
    let entry = personEntries.get(p.id);
    const combo = composeBody(p);
    if (!entry) {
      const root = new THREE.Group();
      root.userData = { id: p.id, kind: 'person' };
      const lbl = el('div', 'ds-name-pill', p.name);
      labelsLayer.appendChild(lbl);
      const entryObj = { root, model: null, rest: null, materials: [], bodyType: combo.key, height: 1.9, labelEl: lbl };

      if (baseGltf) {
        const model = cloneSkinned(baseGltf);
        const rest = snapshotRest(model);
        const mats = [];
        model.traverse((ch) => {
          ch.frustumCulled = false;
          if (ch.isSkinnedMesh || ch.isMesh) {
            ch.castShadow = true; ch.receiveShadow = true;
            const orig = Array.isArray(ch.material) ? ch.material : [ch.material];
            const copied = orig.map((m) => { const c = m.clone(); mats.push(c); return c; });
            ch.material = Array.isArray(ch.material) ? copied : copied[0];
          }
        });
        root.add(model);
        entryObj.model = model;
        entryObj.rest = rest;
        entryObj.materials = mats;
      } else {
        /* 仅当 GLB 未加载成功时的平滑胶囊人体兜底（绝非方块像素人） */
        const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.65 });
        const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.5, 6, 12), mat); torso.position.y = 1.25; torso.castShadow = true;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 14), mat); head.position.y = 1.72; head.castShadow = true;
        const l1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.62, 6, 10), mat); l1.position.set(-0.12, 0.45, 0);
        const l2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.62, 6, 10), mat); l2.position.set(0.12, 0.45, 0);
        root.add(torso, head, l1, l2);
        entryObj.materials = [mat];
      }
      threeScene.add(root);
      personEntries.set(p.id, entryObj);
      entry = entryObj;
    }

    const bt = combo; entry.bodyType = combo.key;
    entry.root.visible = p.visible !== false;
    entry.root.position.set(p.x, 0, p.z);
    entry.root.rotation.y = rad(p.rot || 0);
    const sc = (p.scale || 1) * bt.scale;
    entry.root.scale.set(sc, sc, sc);
    entry.labelEl.textContent = p.name;
    entry.labelEl.classList.toggle('on', p.id === selectedId);

    const nextCol = new THREE.Color(p.color || CHAR_COLORS[0]);
    entry.materials.forEach((m) => {
      if (m.name === CHEST_LOGO_MAT) return;
      if (m.color) { m.color.copy(nextCol); m.roughness = 0.68; m.metalness = 0.04; }
    });
    if (entry.model && entry.rest) {
      const isAnim = (p.pose === '走' || p.pose === '跑' || p.pose === '招手') && playing;
      const poseKey = `${combo.key}|${p.pose}|${isAnim ? Math.floor(playTime * 30) : 's'}`;
      if (entry.poseKey !== poseKey) {
        entry.poseKey = poseKey;
        applyRigPose(entry.model, entry.rest, combo, controlsForPose(p.pose, playTime, playing));
        if (!isAnim || entry.height === 1.9) {
          entry.height = alignGround(entry.root);
        }
      }
      entry.root.position.x = p.x;
      entry.root.position.z = p.z;
    }
  }

  function syncObjects() {
    const aliveP = new Set(scene.persons.map((p) => p.id));
    for (const [id, ent] of personEntries.entries()) {
      if (!aliveP.has(id)) { threeScene.remove(ent.root); ent.labelEl.remove(); personEntries.delete(id); }
    }
    scene.persons.forEach(buildOrSyncPerson);

    const alivePr = new Set(scene.props.map((p) => p.id));
    for (const [id, grp] of propEntries.entries()) {
      if (!alivePr.has(id)) { threeScene.remove(grp); propEntries.delete(id); }
    }
    scene.props.forEach((p) => {
      let grp = propEntries.get(p.id);
      if (!grp) { grp = makePropMesh(p); grp.userData = { id: p.id, kind: 'prop' }; threeScene.add(grp); propEntries.set(p.id, grp); }
      grp.visible = p.visible !== false;
      grp.position.set(p.x, 0, p.z);
      grp.rotation.y = rad(p.rot || 0);
      const s = p.scale || 1; grp.scale.set(s, s, s);
    });

    /* 更新导演视角里的路径弧线 & 机位视锥（播放中每 20 帧才重建几何，避免每帧新建） */
    if (playing && (syncObjects._tick = (syncObjects._tick || 0) + 1) % 20 !== 0) return;
    if (pathLine) { threeScene.remove(pathLine); pathLine.geometry.dispose(); pathLine.material.dispose(); pathLine = null; }
    if (camCone) threeScene.remove(camCone);
    if (scene.keyframes.length >= 2) {
      const kfs = scene.keyframes.slice().sort((a, b) => a.time - b.time);
      const p0 = scene.persons[0];
      const pts = kfs.map((k) => {
        const kp = p0 && k.persons[p0.id];
        return kp ? new THREE.Vector3(kp.x, 0.08, kp.z) : new THREE.Vector3(0, 0.08, 0);
      });
      if (pts.some((v, i) => i > 0 && v.distanceTo(pts[0]) > 0.2)) {
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        pathLine = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: 0x06B6D4, dashSize: 0.35, gapSize: 0.22 }));
        pathLine.computeLineDistances();
        threeScene.add(pathLine);
      }
    }
  }

  function applyCameraFromState() {
    const c = scene.camera;
    const t = c.target || [0, 1.0, 0];
    const az = rad(c.azimuth);
    const elv = rad(clamp(c.elevation, -2, 78));
    const dist = directorView ? c.distance * 1.65 : c.distance;
    const eyeElv = directorView ? rad(clamp(c.elevation + 18, 16, 70)) : elv;
    camera.fov = directorView ? 48 : focalToFov(c.focal);
    camera.updateProjectionMatrix();
    camera.position.set(
      t[0] + dist * Math.cos(eyeElv) * Math.sin(az),
      Math.max(0.4, t[1] + dist * Math.sin(eyeElv)),
      t[2] + dist * Math.cos(eyeElv) * Math.cos(az)
    );
    controls.target.set(t[0], t[1], t[2]);
    controls.update();
  }

  function updateLabels() {
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    const tmp = new THREE.Vector3();
    for (const ent of personEntries.values()) {
      if (!scene.showLabels || !ent.root.visible || exporting) {
        ent.labelEl.style.display = 'none';
        continue;
      }
      tmp.set(ent.root.position.x, Math.max(1.2, ent.height + 0.16), ent.root.position.z);
      tmp.project(camera);
      if (tmp.z > 1 || tmp.z < -1) { ent.labelEl.style.display = 'none'; continue; }
      ent.labelEl.style.display = 'block';
      ent.labelEl.style.left = ((tmp.x * 0.5 + 0.5) * w) + 'px';
      ent.labelEl.style.top = ((-tmp.y * 0.5 + 0.5) * h) + 'px';
    }
  }

  function resize() {
    const w = Math.max(120, stage.clientWidth);
    const h = Math.max(120, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (typeof requestRender === 'function') requestRender();
  }

  function renderFrame() {
    renderer.render(threeScene, camera);
    updateLabels();
    const fbCls = 'ds-float-bot' + (playing ? ' playing' : '');
    if (floatBot.className !== fbCls) floatBot.className = fbCls;
    const fbTxt = playing
      ? `▶ 实时播放 ${playTime.toFixed(1)}s / ${scene.duration}s · ${Math.round(scene.camera.focal)}mm`
      : `16:9 · ${Math.round(scene.camera.focal)}mm · ${scene.camera.shot || '全景'} · 拖空白环绕 / 拖人偶摆位`;
    if (floatBot.textContent !== fbTxt) floatBot.textContent = fbTxt;
  }

  /* ---------- UI 同步 ---------- */
  function selPerson() { return scene.persons.find((p) => p.id === selectedId) || scene.persons[0] || null; }
  function selProp() { return scene.props.find((p) => p.id === selectedId) || null; }

  function syncTimeline(light) {
    const dur = scene.duration;
    if (light) {
      const ratioL = clamp((playTime / dur) * 100, 0, 100) + '%';
      camHead.style.left = ratioL; perHead.style.left = ratioL;
      timeLbl.textContent = `${playTime < 10 ? '0' : ''}${playTime.toFixed(1)} / ${dur < 10 ? '0' : ''}${dur.toFixed(1)}s`;
      return;
    }
    const kfs = scene.keyframes.slice().sort((a, b) => a.time - b.time);
    camLane.querySelectorAll('.ds-kf').forEach((e) => e.remove());
    perLane.querySelectorAll('.ds-kf').forEach((e) => e.remove());
    ruler.innerHTML = '';
    for (let i = 0; i <= 5; i++) ruler.appendChild(el('span', '', (dur * i / 5).toFixed(1) + 's'));
    kfs.forEach((k) => {
      const pct = clamp((k.time / dur) * 100, 0, 100) + '%';
      const mc = el('div', 'ds-kf'); mc.style.left = pct; mc.title = `${k.time.toFixed(1)}s`;
      mc.onpointerdown = (ev) => { ev.stopPropagation(); playTime = k.time; applyAt(scene, playTime); syncAll(); };
      camLane.appendChild(mc);
      const mp = el('div', 'ds-kf person'); mp.style.left = pct;
      mp.onpointerdown = (ev) => { ev.stopPropagation(); playTime = k.time; applyAt(scene, playTime); syncAll(); };
      perLane.appendChild(mp);
    });
    const ratio = clamp((playTime / dur) * 100, 0, 100) + '%';
    camHead.style.left = ratio; perHead.style.left = ratio;
    timeLbl.textContent = `${playTime < 10 ? '0' : ''}${playTime.toFixed(1)} / ${dur < 10 ? '0' : ''}${dur.toFixed(1)}s`;
    kfCountLbl.textContent = `◆ ${kfs.length} 帧`;
    Array.from(durQuick.children).forEach((b) => b.classList.toggle('on', Number(b.textContent.replace('s', '')) === dur));
  }

  function makeSlider(label, valText, min, max, step, val, onInput, note) {
    const box = el('div', 'ds-slider-box');
    const top = el('div', 'ds-slider-top', `<span>${label}</span><span>${valText}</span>`);
    const inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val;
    inp.oninput = () => {
      top.lastChild.textContent = onInput(parseFloat(inp.value));
      promptBox.innerHTML = '<strong>自动同步运镜提示词</strong>' + buildCameraPrompt(scene);
    };
    box.append(top, inp);
    if (note) box.appendChild(el('div', 'ds-slider-note', note));
    return box;
  }

  /* 组合式素体选择器：性别 / 体型 / 年龄 三行独立胶囊 */
  function appendBodyPicker(person) {
    normalizePersonBody(person);
    inspBody.appendChild(el('div', 'ds-sec-lbl', `素体组合：${composeBody(person).label}（性别×体型×年龄）`));
    [['性别', BODY_GENDERS, 'gender'], ['体型', BODY_BUILDS, 'build'], ['年龄', BODY_AGES, 'age']].forEach(([lbl, list, key]) => {
      const row = el('div', 'ds-pills');
      row.appendChild(el('span', 'ds-slider-note', lbl));
      list.forEach((opt) => {
        const b = el('button', 'ds-pill' + (person.body[key] === opt.id ? ' on' : ''), opt.label);
        b.dataset.bodyKey = key; b.dataset.bodyVal = opt.id;
        b.onclick = () => { person.body[key] = opt.id; normalizePersonBody(person); syncObjects(); renderInspector(); };
        row.appendChild(b);
      });
      inspBody.appendChild(row);
    });
  }
  function renderInspector() {
    Object.keys(tabBtns).forEach((k) => tabBtns[k].classList.toggle('on', k === activeTab));
    inspBody.innerHTML = '';

    if (activeTab === 'camera') {
      inspBody.appendChild(el('div', 'ds-sec-lbl', '景别预设'));
      const sr = el('div', 'ds-pills');
      Object.keys(SHOTS).forEach((sh) => {
        const b = el('button', 'ds-pill' + (scene.camera.shot === sh ? ' on' : ''), sh);
        b.onclick = () => { scene.camera.shot = sh; scene.camera.distance = SHOTS[sh]; applyCameraFromState(); syncInspectorAndPrompt(); };
        sr.appendChild(b);
      });
      inspBody.appendChild(sr);
      inspBody.appendChild(makeSlider('焦段 ↔ 视角 FOV', `${Math.round(scene.camera.focal)}mm · ${focalToFov(scene.camera.focal).toFixed(0)}°`, 14, 135, 1, scene.camera.focal, (v) => { scene.camera.focal = v; applyCameraFromState(); return `${Math.round(v)}mm · ${focalToFov(v).toFixed(0)}°`; }, '单滑杆实时联动（24mm 画幅高公式）'));
      inspBody.appendChild(makeSlider('机位距离', `${scene.camera.distance.toFixed(1)} m`, 1.4, 24, 0.1, scene.camera.distance, (v) => { scene.camera.distance = v; scene.camera.shot = '自定义'; applyCameraFromState(); return `${v.toFixed(1)} m`; }));

      const cp = selPerson();
      if (cp) appendBodyPicker(cp);

      inspBody.appendChild(el('div', 'ds-sec-lbl', `场景对象（${scene.persons.length + scene.props.length}）`));
      const listWrap = el('div'); listWrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;max-height:175px;overflow-y:auto';
      scene.persons.slice(0, 12).concat(scene.props).forEach((o) => {
        const isP = !!(o.bodyType || o.body);
        const item = el('div', 'ds-obj-item' + (o.id === selectedId ? ' on' : ''));
        item.innerHTML = `<div><strong>${o.name || o.type}</strong><span>${isP ? composeBody(o).label + ' · ' + o.pose : o.x.toFixed(1) + ', ' + o.z.toFixed(1)}</span></div>`;
        item.onclick = () => { selectedId = o.id; syncObjects(); renderInspector(); };
        listWrap.appendChild(item);
      });
      if (scene.persons.length > 12) listWrap.appendChild(el('div', 'ds-slider-note', `…另有 ${scene.persons.length - 12} 名群演`));
      inspBody.appendChild(listWrap);
    } else if (activeTab === 'person') {
      const topRow = el('div', 'ds-pills');
      const addP = el('button', 'ds-btn soft', '+ 添加角色');
      addP.onclick = () => {
        const n = scene.persons.length + 1;
        const p = { id: uid('p'), name: '角色' + n, bodyType: 'male-standard-adult', body: { gender: 'male', build: 'standard', age: 'adult' }, x: (n % 5 - 2) * 1.1, z: Math.floor(n / 5) * 1.1, rot: 0, scale: 1, pose: '站', color: CHAR_COLORS[(n - 1) % CHAR_COLORS.length], visible: true };
        scene.persons.push(p); selectedId = p.id; syncAll();
      };
      const addCrowd = el('button', 'ds-btn teal', '+ 添加阵列 (3×3)');
      addCrowd.onclick = () => spawnCrowd(3, 3, 1.35);
      const addBigCrowd = el('button', 'ds-btn', '5×5 群演');
      addBigCrowd.onclick = () => spawnCrowd(5, 5, 1.3);
      const delP = el('button', 'ds-btn', '删除选中');
      delP.onclick = () => {
        scene.persons = scene.persons.filter((p) => p.id !== selectedId);
        selectedId = scene.persons[0]?.id || null; syncAll();
      };
      topRow.append(addP, addCrowd, addBigCrowd, delP);
      inspBody.appendChild(topRow);

      /* 通用白模预设入口（B7）：5 个绑骨白模各约 8.6MB，超仓库资产红线且为 Mixamo 骨骼，
         不内置进仓库；点预设走本地 GLB 导入，导入后自动归一化贴地可摆位运镜。
         如实标注：导入白模为静态模型，UE 姿势库不作用于它；UE 人偶原文件不动。 */
      inspBody.appendChild(el('div', 'ds-sec-lbl', '通用白模预设（本地导入 GLB）'));
      const wmRow = el('div', 'ds-pills');
      [['成年男', 'whitemodel-adult-male.glb'], ['成年女', 'whitemodel-adult-female.glb'],
       ['小孩', 'whitemodel-child.glb'], ['老年男', 'whitemodel-elderly-male.glb'],
       ['老年女', 'whitemodel-elderly-female.glb']].forEach(([label, file]) => {
        const b = el('button', 'ds-pill', label + '白模');
        b.title = '选择本地文件 ' + file + ' 导入（静态摆位，姿势库不作用于白模）';
        b.onclick = () => {
          statusText.textContent = `白模预设「${label}」：请选择本地 ${file} 导入（约 8.6MB，未内置仓库）；导入后自动贴地，可摆位/运镜/导出构图，UE 姿势库不作用于白模。`;
          glbInput.click();
        };
        wmRow.appendChild(b);
      });
      inspBody.appendChild(wmRow);
      inspBody.appendChild(el('div', 'ds-slider-note', '白模文件在 hunyuan-whitemodel 目录；减面压缩+骨骼重定向后才内置发布（待做）。'));

      const p = selPerson();
      if (p) {
        appendBodyPicker(p);

        inspBody.appendChild(el('div', 'ds-sec-lbl', '姿势（含行走/奔跑实时循环与武打）'));
        const pr = el('div', 'ds-pills');
        POSE_ORDER.forEach((pose) => {
          const b = el('button', 'ds-pill' + (p.pose === pose ? ' on' : ''), pose);
          b.onclick = () => { p.pose = pose; syncObjects(); renderInspector(); };
          pr.appendChild(b);
        });
        inspBody.appendChild(pr);

        inspBody.appendChild(el('div', 'ds-sec-lbl', '配色'));
        const cr = el('div', 'ds-pills');
        CHAR_COLORS.forEach((c) => {
          const sw = el('button', 'ds-swatch' + (p.color === c ? ' on' : ''));
          sw.style.background = c;
          sw.onclick = () => { p.color = c; syncObjects(); renderInspector(); };
          cr.appendChild(sw);
        });
        inspBody.appendChild(cr);
        inspBody.appendChild(makeSlider('水平 X', p.x.toFixed(1) + ' m', -12, 12, 0.1, p.x, (v) => { p.x = v; syncObjects(); return v.toFixed(1) + ' m'; }));
        inspBody.appendChild(makeSlider('纵深 Z', p.z.toFixed(1) + ' m', -12, 12, 0.1, p.z, (v) => { p.z = v; syncObjects(); return v.toFixed(1) + ' m'; }));
        inspBody.appendChild(makeSlider('朝向角度', Math.round(p.rot) + '°', -180, 180, 1, p.rot, (v) => { p.rot = v; syncObjects(); return Math.round(v) + '°'; }));
      }
    } else if (activeTab === 'prop') {
      inspBody.appendChild(el('div', 'ds-sec-lbl', '添加道具 / 模型库'));
      const pr = el('div', 'ds-pills');
      PROP_TYPES.forEach((t) => {
        const b = el('button', 'ds-pill', '+ ' + t);
        b.onclick = () => {
          const item = { id: uid('pr'), type: t, x: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 3, rot: 0, scale: 1, visible: true };
          scene.props.push(item); selectedId = item.id; syncAll();
        };
        pr.appendChild(b);
      });
      const impBtn = el('button', 'ds-btn teal', '本地导入 .glb 模型');
      impBtn.onclick = () => glbInput.click();
      inspBody.append(pr, impBtn);
      const sp = selProp();
      if (sp) {
        const del = el('button', 'ds-btn', `删除道具：${sp.type}`);
        del.onclick = () => { scene.props = scene.props.filter((x) => x.id !== sp.id); selectedId = scene.persons[0]?.id || null; syncAll(); };
        inspBody.appendChild(del);
        inspBody.appendChild(makeSlider('大小', sp.scale.toFixed(2) + '×', 0.4, 2.6, 0.05, sp.scale, (v) => { sp.scale = v; syncObjects(); return v.toFixed(2) + '×'; }));
      }
    } else if (activeTab === 'scene') {
      inspBody.appendChild(el('div', 'ds-sec-lbl', '预置场景（推荐「森林」行走参考）'));
      const scRow = el('div', 'ds-pills');
      Object.keys(SCENES).forEach((k) => {
        const b = el('button', 'ds-pill' + (scene.type === k ? ' on' : ''), SCENES[k].name);
        b.onclick = () => {
          scene = defaultScene(k);
          selectedId = scene.persons[0]?.id || null;
          playTime = 0;
          root.querySelector('#dsScName').textContent = SCENES[k].name;
          rebuildEnvironment();
          applyCameraFromState();
          syncAll();
        };
        scRow.appendChild(b);
      });
      inspBody.appendChild(scRow);
      inspBody.appendChild(makeSlider('总时长（0–60 秒）', `${scene.duration.toFixed(1)} s`, 1, 60, 0.5, scene.duration, (v) => {
        scene.duration = v;
        scene.keyframes = scene.keyframes.filter((k) => k.time <= v);
        playTime = Math.min(playTime, v);
        syncTimeline();
        return `${v.toFixed(1)} s`;
      }, '最长支持 60 秒；行走长镜建议 10–20s，武打快切 2–4s'));
    }

    promptBox.innerHTML = '<strong>自动同步运镜提示词</strong>' + buildCameraPrompt(scene);
  }

  function syncInspectorAndPrompt() {
    renderInspector();
  }

  function syncAll() {
    renderInspector();
    syncTimeline();
    syncObjects();
    requestRender();
  }

  function spawnCrowd(rows, cols, spacing) {
    const startIdx = scene.persons.length;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = startIdx + r * cols + c;
        const x = (c - (cols - 1) / 2) * spacing;
        const z = (r - (rows - 1) / 2) * spacing - 1.2;
        scene.persons.push({
          id: uid('p'),
          name: '角色' + (idx + 1),
          bodyType: 'male-standard-adult', body: { gender: 'male', build: 'standard', age: 'adult' },
          x: Number(x.toFixed(2)),
          z: Number(z.toFixed(2)),
          rot: 0, scale: 1, pose: '站',
          color: CHAR_COLORS[idx % CHAR_COLORS.length],
          visible: true,
        });
      }
    }
    statusText.textContent = `已添加 ${rows}×${cols} 群演阵列（当前共 ${scene.persons.length} 名 UE 素体）`;
    syncAll();
  }

  /* ---------- 按需渲染：静止不跑 RAF，播放/交互/阻尼时才连续 ---------- */
  let disposed = false;
  let frameScheduled = false;
  let renderCount = 0;
  function requestRender() {
    if (disposed || frameScheduled || document.hidden) return;
    frameScheduled = true;
    rafId = requestAnimationFrame(animate);
  }
  function animate(ts) {
    frameScheduled = false;
    if (disposed || document.hidden) return;
    const dt = lastFrameTs ? Math.min(0.1, (ts - lastFrameTs) / 1000) : 0;
    lastFrameTs = ts;
    if (playing && !exporting) {
      playTime += dt;
      if (playTime >= scene.duration) {
        if (looping) playTime = playTime % scene.duration;
        else { playTime = scene.duration; setPlaying(false); }
      }
      applyAt(scene, playTime);
      applyCameraFromState();
      syncObjects();
      syncTimeline(true);
      renderFrame(); renderCount++; root.setAttribute('data-render-count', String(renderCount));
      if (playing) requestRender();
    } else {
      const damping = controls.update();
      renderFrame(); renderCount++; root.setAttribute('data-render-count', String(renderCount));
      if (damping) requestRender();
    }
  }
  function onVisibility() { if (!document.hidden) { lastFrameTs = performance.now(); requestRender(); } }
  document.addEventListener('visibilitychange', onVisibility);
  controls.addEventListener('change', requestRender);

  function setPlaying(v) {
    playing = v;
    playBtn.textContent = v ? '⏸' : '▶';
    playBtn.classList.toggle('playing', v);
    if (!v) syncObjects();
    lastFrameTs = performance.now();
    requestRender();
  }

  /* ---------- 事件绑定 ---------- */
  playBtn.onclick = () => {
    if (!playing && playTime >= scene.duration - 0.01) playTime = 0;
    setPlaying(!playing);
  };
  loopBtn.onclick = () => { looping = !looping; loopBtn.classList.toggle('soft', looping); };
  dirViewBtn.onclick = () => { directorView = true; dirViewBtn.classList.add('on'); camViewBtn.classList.remove('on'); mobViewBtn.textContent = '导演视角'; applyCameraFromState(); };
  camViewBtn.onclick = () => { directorView = false; camViewBtn.classList.add('on'); dirViewBtn.classList.remove('on'); mobViewBtn.textContent = '机位视角'; applyCameraFromState(); };
  mobViewBtn.onclick = () => { directorView = !directorView; mobViewBtn.textContent = directorView ? '导演视角' : '机位视角'; dirViewBtn.classList.toggle('on', directorView); camViewBtn.classList.toggle('on', !directorView); applyCameraFromState(); };
  ftPerson.onclick = () => { activeTab = 'person'; renderInspector(); };
  ftCrowd.onclick = () => spawnCrowd(3, 3, 1.35);
  ftGlb.onclick = () => glbInput.click();
  ftGrid.onclick = () => { showGrid = !showGrid; thirds.style.display = showGrid ? 'block' : 'none'; ftGrid.classList.toggle('on', showGrid); };
  ftLbl.onclick = () => { scene.showLabels = !scene.showLabels; ftLbl.classList.toggle('on', scene.showLabels); updateLabels(); requestRender(); };
  ftShadow.onclick = () => {
    renderer.shadowMap.enabled = !renderer.shadowMap.enabled;
    ftShadow.classList.toggle('on', renderer.shadowMap.enabled);
    threeScene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
    statusText.textContent = renderer.shadowMap.enabled ? '阴影已开' : '阴影已关（更流畅）';
    requestRender();
  };
  themeBtn.onclick = () => {
    const order = ['classic', 'warm', 'warm-night'];
    const cur = document.documentElement.getAttribute('data-theme');
    const next = order[(order.indexOf(cur) + 1) % order.length];
    document.documentElement.setAttribute('data-theme', next);
    themeBtn.textContent = next === 'warm-night' ? '☀' : '☾';
    if (opts.onThemeToggle) opts.onThemeToggle(next);
    rebuildEnvironment();
  };
  kfAddBtn.onclick = () => {
    scene.keyframes = scene.keyframes.filter((k) => Math.abs(k.time - playTime) > 0.08);
    scene.keyframes.push(captureKeyframe(scene, playTime));
    scene.keyframes.sort((a, b) => a.time - b.time);
    statusText.textContent = `已在 ${playTime.toFixed(1)}s 记录关键帧（共 ${scene.keyframes.length} 帧）`;
    syncAll();
  };
  kfDelBtn.onclick = () => {
    if (!scene.keyframes.length) return;
    const near = scene.keyframes.slice().sort((a, b) => Math.abs(a.time - playTime) - Math.abs(b.time - playTime))[0];
    scene.keyframes = scene.keyframes.filter((k) => k.id !== near.id);
    syncAll();
  };

  /* 拖时间轴 */
  let scrubbing = false;
  function scrub(ev) {
    const r = camLane.getBoundingClientRect();
    playTime = clamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1) * scene.duration;
    applyAt(scene, playTime); applyCameraFromState(); syncObjects(); syncTimeline(); requestRender();
  }
  tracks.onpointerdown = (ev) => { scrubbing = true; tracks.setPointerCapture(ev.pointerId); scrub(ev); };
  tracks.onpointermove = (ev) => { if (scrubbing) scrub(ev); };
  tracks.onpointerup = () => { scrubbing = false; };

  /* 点选人物 + 在地面上直接拖拽摆位 */
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const mouse = new THREE.Vector2();
  let draggingObj = null;

  function setMouse(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    mouse.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
  }
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    setMouse(ev);
    raycaster.setFromCamera(mouse, camera);
    const targets = [...Array.from(personEntries.values()).map((e) => e.root), ...Array.from(propEntries.values())];
    const hits = raycaster.intersectObjects(targets, true);
    if (hits.length) {
      let obj = hits[0].object;
      while (obj && !obj.userData?.id) obj = obj.parent;
      if (obj && obj.userData?.id) {
        selectedId = obj.userData.id;
        draggingObj = scene.persons.find((p) => p.id === selectedId) || scene.props.find((p) => p.id === selectedId) || null;
        controls.enabled = false;
        syncObjects(); renderInspector();
      }
    }
  });
  window.addEventListener('pointermove', (ev) => {
    if (!draggingObj) return;
    setMouse(ev);
    raycaster.setFromCamera(mouse, camera);
    const hitPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
      draggingObj.x = clamp(hitPt.x, -16, 16);
      draggingObj.z = clamp(hitPt.z, -16, 16);
      syncObjects(); requestRender();
    }
  });
  window.addEventListener('pointerup', () => {
    if (draggingObj) { draggingObj = null; controls.enabled = true; }
  });

  /* 本地导入任意 GLB 模型并归一化贴地 */
  glbInput.onchange = () => {
    const file = glbInput.files && glbInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      new GLTFLoader().parse(reader.result, '', (gltf) => {
        const obj = gltf.scene;
        const b = new THREE.Box3().setFromObject(obj);
        const sz = new THREE.Vector3(); b.getSize(sz);
        if (sz.y > 1e-4) obj.scale.multiplyScalar(1.8 / sz.y);
        const b2 = new THREE.Box3().setFromObject(obj);
        obj.position.x -= (b2.min.x + b2.max.x) / 2;
        obj.position.z -= (b2.min.z + b2.max.z) / 2;
        obj.position.y -= b2.min.y;
        obj.position.x += (Math.random() - 0.5) * 3;
        threeScene.add(obj);
        customModels.push(obj);
        statusText.textContent = `已导入本地模型：${file.name}`;
      }, () => { statusText.textContent = `模型解析失败：${file.name}`; });
    };
    reader.readAsArrayBuffer(file);
    glbInput.value = '';
  };

  /* ---------- 真实导出（触发浏览器下载 + 回填节点 + 沉淀素材库） ---------- */
  function captureCleanPng() {
    const prevW = renderer.domElement.width, prevH = renderer.domElement.height;
    const prevAsp = camera.aspect;
    exporting = true;
    safeFrame.style.display = 'none'; thirds.style.display = 'none';
    renderer.setSize(1280, 720, false);
    camera.aspect = 16 / 9; camera.updateProjectionMatrix();
    renderer.render(threeScene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    renderer.setSize(prevW, prevH, false);
    camera.aspect = prevAsp; camera.updateProjectionMatrix();
    safeFrame.style.display = 'block'; thirds.style.display = showGrid ? 'block' : 'none';
    exporting = false;
    return dataUrl;
  }

  function doExportPng() {
    const url = captureCleanPng();
    const fname = `director-${scene.type}-${Math.round(playTime)}s.png`;
    triggerDownload(url, fname);
    if (opts.onExport) opts.onExport({ imageDataUrl: url, videoUrl: null, videoFormat: null, cameraPrompt: buildCameraPrompt(scene), scene: cloneData(scene) });
    statusText.textContent = `✓ 已下载并回填构图图：${fname}`;
  }

  function doExportVid() {
    if (exporting) return;
    if (typeof MediaRecorder === 'undefined') {
      statusText.textContent = '当前浏览器不支持视频录制，请改用「导出构图图」';
      return;
    }
    const mimes = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const mime = mimes.find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
    if (!mime) { statusText.textContent = '当前浏览器无可用视频编码器'; return; }
    const fmt = mime.includes('mp4') ? 'mp4' : 'webm';

    const coverUrl = captureCleanPng();
    setPlaying(false);
    exporting = true; cancelExport = false;
    const prevTime = playTime;
    const prevW = renderer.domElement.width, prevH = renderer.domElement.height;
    const prevAsp = camera.aspect;
    safeFrame.style.display = 'none'; thirds.style.display = 'none';
    [pngBtnTop, vidBtnTop, mobPng, mobVid].forEach((b) => { b.disabled = true; });
    cancelBtn.style.display = '';
    prog.style.display = 'block';
    renderer.setSize(1280, 720, false);
    camera.aspect = 16 / 9; camera.updateProjectionMatrix();

    const rec = new MediaRecorder(renderer.domElement.captureStream(30), { mimeType: mime, videoBitsPerSecond: 5000000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const startTs = performance.now();

    rec.onstop = () => {
      exporting = false; playTime = prevTime;
      applyAt(scene, playTime); applyCameraFromState(); syncObjects();
      renderer.setSize(prevW, prevH, false);
      camera.aspect = prevAsp; camera.updateProjectionMatrix();
      safeFrame.style.display = 'block'; thirds.style.display = showGrid ? 'block' : 'none';
      [pngBtnTop, vidBtnTop, mobPng, mobVid].forEach((b) => { b.disabled = false; });
      cancelBtn.style.display = 'none'; prog.style.display = 'none'; prog.firstChild.style.width = '0';
      if (cancelExport) { statusText.textContent = '已取消录制'; return; }
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      const videoUrl = URL.createObjectURL(blob);
      const fname = `director-${scene.type}-${scene.duration}s.${fmt}`;
      triggerDownload(videoUrl, fname);
      if (opts.onExport) opts.onExport({ imageDataUrl: coverUrl, videoUrl, videoFormat: fmt, cameraPrompt: buildCameraPrompt(scene), scene: cloneData(scene) });
      statusText.textContent = `✓ 已下载并回填参考视频：${fname}`;
    };

    rec.start(200);
    statusText.textContent = `正在录制 ${fmt.toUpperCase()}（1280×720 · 30fps · ${scene.duration}s）…`;
    (function step() {
      if (cancelExport || disposed) { rec.stop(); return; }
      const elapsed = (performance.now() - startTs) / 1000;
      playTime = Math.min(elapsed, scene.duration);
      applyAt(scene, playTime);
      applyCameraFromState();
      playing = true; syncObjects(); playing = false;
      renderer.render(threeScene, camera);
      prog.firstChild.style.width = Math.min(100, (elapsed / scene.duration) * 100) + '%';
      if (elapsed >= scene.duration) { setTimeout(() => rec.stop(), 100); return; }
      requestAnimationFrame(step);
    })();
  }

  cancelBtn.onclick = () => { cancelExport = true; };
  pngBtnTop.onclick = mobPng.onclick = doExportPng;
  vidBtnTop.onclick = mobVid.onclick = doExportVid;

  function close() {
    disposed = true;
    cancelAnimationFrame(rafId);
    document.removeEventListener('visibilitychange', onVisibility);
    setPlaying(false);
    if (opts.onSave) opts.onSave(cloneData(scene));
    renderer.dispose();
    controls.dispose();
    root.remove();
    window.removeEventListener('resize', resize);
  }
  backBtn.onclick = saveBtnTop.onclick = mobSave.onclick = close;
  window.addEventListener('resize', resize);

  /* ---------- 启动 ---------- */
  rebuildEnvironment();
  resize();
  applyCameraFromState();
  syncAll();
  lastFrameTs = performance.now();
  requestRender();

  let loadSettled = false;
  function showModelState(st) {
    if (loadSettled && st.status === 'ready') return;
    if (st.status === 'ready') return;
    if (st.status === 'error') {
      loadingEl.style.display = 'block';
      loadingTxt.textContent = 'UE 人偶加载失败：' + (st.error || '未知错误') + '。当前是胶囊占位，不是正式模型。';
      loadingBar.style.width = Math.round((st.progress || 0) * 100) + '%';
      loadingRetry.hidden = false;
      statusText.textContent = '人偶加载失败，可点重试；胶囊仅为占位';
      return;
    }
    loadingEl.style.display = 'block';
    loadingRetry.hidden = true;
    const pct = Math.round((st.progress || 0) * 100);
    const kb = ' 已下载 ' + Math.round((st.loaded || 0) / 1024) + '/' + Math.round((st.total || 167504) / 1024) + 'KB';
    loadingTxt.textContent = '正在加载 UE 人偶 ' + pct + '%' + kb + '（胶囊为占位，加载完自动替换）';
    loadingBar.style.width = pct + '%';
  }
  function startModelLoad(forceRetry) {
    loadSettled = false;
    showModelState(modelLoadState.status === 'error' && !forceRetry ? modelLoadState : Object.assign({}, modelLoadState, { status: 'loading' }));
    const slowTimer = setTimeout(() => {
      if (!loadSettled && modelLoadState.status === 'loading') loadingTxt.textContent += ' · 网络较慢，继续等待中';
    }, 8000);
    loadBaseMannequin(showModelState, forceRetry).then((gltf) => {
      clearTimeout(slowTimer);
      if (disposed) return;
      loadSettled = true;
      baseGltf = gltf;
      if (gltf) {
        loadingEl.style.display = 'none';
        for (const ent of personEntries.values()) { threeScene.remove(ent.root); ent.labelEl.remove(); }
        personEntries.clear();
        syncObjects();
        statusText.textContent = '✓ 已加载真实 UE 人偶 GLB（组合素体 / 实时行走 / 阵列 / 0–60s）';
        requestRender();
      } else {
        showModelState(modelLoadState);
      }
    });
  }
  loadingRetry.onclick = () => startModelLoad(true);
  startModelLoad(false);

  return { close };
}

window.DirectorStage = { open, preload: preloadMannequin, modelState, focalToFov, fovToFocal, BODY_TYPES, BODY_GENDERS, BODY_BUILDS, BODY_AGES, normalizePersonBody, composeBody };
