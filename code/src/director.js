/* Muse无限画布 · 导演台（独立版）
   自研软件投影渲染：Canvas2D 画低多边形盒体，面排序 + 简单光照。
   人物为代码拼的低模小人，未使用任何 UE 人偶资产。零外部依赖。 */
(function () {
  'use strict';
  var uid = function () { return 'd' + Math.random().toString(36).slice(2, 9); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  /* 焦段→FOV：按 24mm 高画幅的竖直公式 FOV = 2*atan(12/focal)（角度） */
  function focalToFov(f) { return 2 * Math.atan(12 / f) * 180 / Math.PI; }
  function fovToFocal(deg) { return 12 / Math.tan(deg * Math.PI / 360); }

  var SCENES = {
    indoor: { name: '室内', sky: ['#E9E2D4', '#D8CDB6'], ground: '#B9A888', grid: 'rgba(90,75,55,.35)' },
    street: { name: '街道', sky: ['#BFD9E8', '#E8EFEA'], ground: '#8E9296', grid: 'rgba(50,55,60,.35)' },
    wild:   { name: '荒原', sky: ['#F2D9B0', '#EFE3C8'], ground: '#C2A06B', grid: 'rgba(110,85,45,.35)' }
  };
  var POSES = ['站', '坐', '走', '指'];
  var PROP_TYPES = ['桌椅', '木箱', '石门', '路灯', '树木'];
  var SHOTS = { '远景': 18, '全景': 10, '中景': 6, '近景': 3.5, '特写': 1.8 };
  var COLORS = ['#E85D2A', '#2E7DA6', '#4E9A51', '#8E5EA2', '#C9A227', '#555555'];

  function preset(type) {
    var s = { type: type, duration: 5,
      camera: { azimuth: 35, elevation: 18, distance: 10, focal: 35, shot: '全景', target: [0, 1, 0] },
      persons: [{ id: uid(), name: '人物1', x: 0, z: 0, rot: 0, scale: 1, pose: '站', color: COLORS[0] }],
      props: [], keyframes: [] };
    if (type === 'indoor') s.props = [
      { id: uid(), type: '桌椅', x: -1.8, z: -0.6, rot: 20, scale: 1 },
      { id: uid(), type: '木箱', x: 2, z: -1.4, rot: 0, scale: 1 }];
    if (type === 'street') s.props = [
      { id: uid(), type: '路灯', x: -2.4, z: -1, rot: 0, scale: 1 },
      { id: uid(), type: '树木', x: 2.6, z: -1.6, rot: 0, scale: 1 },
      { id: uid(), type: '木箱', x: 1.6, z: 1.2, rot: 30, scale: 1 }];
    if (type === 'wild') s.props = [
      { id: uid(), type: '石门', x: 0, z: -3, rot: 0, scale: 1 },
      { id: uid(), type: '树木', x: -3, z: -1, rot: 0, scale: 1.2 },
      { id: uid(), type: '木箱', x: 2.2, z: 0.6, rot: 15, scale: 1 }];
    return s;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- 3D 基础 ---------- */
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp(Math.round((n >> 16 & 255) * f), 0, 255),
        g = clamp(Math.round((n >> 8 & 255) * f), 0, 255),
        b = clamp(Math.round((n & 255) * f), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  /* 盒体：中心 c、半尺寸 h、绕 Y 旋转 rot(度) → 6 个面 */
  function box(faces, cx, cy, cz, hx, hy, hz, rot, color) {
    var a = (rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), pts = [];
    [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].forEach(function (p) {
      var x = p[0] * hx, z = p[2] * hz;
      pts.push([cx + x * ca + z * sa, cy + p[1] * hy, cz - x * sa + z * ca]);
    });
    [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]].forEach(function (f) {
      faces.push({ pts: f.map(function (i) { return pts[i]; }), color: color });
    });
  }
  /* 两点之间的肢体盒（简化朝向：以竖直为参考求侧向） */
  function limb(faces, p1, p2, w, color) {
    var d = [p2[0]-p1[0], p2[1]-p1[1], p2[2]-p1[2]];
    var len = Math.hypot(d[0], d[1], d[2]) || 0.001; d = d.map(function (v) { return v / len; });
    var ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    var u = [d[1]*ref[2]-d[2]*ref[1], d[2]*ref[0]-d[0]*ref[2], d[0]*ref[1]-d[1]*ref[0]];
    var ul = Math.hypot(u[0], u[1], u[2]) || 1; u = u.map(function (v) { return v / ul * w; });
    var v = [d[1]*u[2]-d[2]*u[1], d[2]*u[0]-d[0]*u[2], d[0]*u[1]-d[1]*u[0]];
    var vl = Math.hypot(v[0], v[1], v[2]) || 1; v = v.map(function (x) { return x / vl * w; });
    var corner = function (p, su, sv) { return [p[0]+u[0]*su+v[0]*sv, p[1]+u[1]*su+v[1]*sv, p[2]+u[2]*su+v[2]*sv]; };
    var a = [corner(p1,1,1), corner(p1,-1,1), corner(p1,-1,-1), corner(p1,1,-1)];
    var b = [corner(p2,1,1), corner(p2,-1,1), corner(p2,-1,-1), corner(p2,1,-1)];
    for (var i = 0; i < 4; i++) {
      var j = (i + 1) % 4;
      faces.push({ pts: [a[i], a[j], b[j], b[i]], color: color });
    }
    faces.push({ pts: b, color: color });
  }
  function rotY(p, deg) {
    var a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    return [p[0] * ca + p[2] * sa, p[1], -p[0] * sa + p[2] * ca];
  }
  /* 低模小人：头/躯干盒 + 四肢，姿势决定关节角（局部坐标，前方 +Z） */
  function personFaces(faces, p) {
    var s = p.scale || 1, col = p.color || COLORS[0];
    var skin = '#E8B98F', dark = '#3B3833';
    var J = { // 关节：髋、肩、头心、肘L/R、手L/R、膝L/R、脚L/R
      hip: [0, 0.95, 0], shoulder: [0, 1.42, 0], head: [0, 1.68, 0],
      elbowL: [-0.34, 1.12, 0], handL: [-0.38, 0.82, 0.02],
      elbowR: [0.34, 1.12, 0], handR: [0.38, 0.82, 0.02],
      kneeL: [-0.14, 0.5, 0], footL: [-0.15, 0.04, 0.06],
      kneeR: [0.14, 0.5, 0], footR: [0.15, 0.04, 0.06] };
    if (p.pose === '坐') {
      J.hip = [0, 0.55, 0]; J.shoulder = [0, 1.02, -0.04]; J.head = [0, 1.28, -0.04];
      J.kneeL = [-0.16, 0.55, 0.42]; J.footL = [-0.16, 0.04, 0.44];
      J.kneeR = [0.16, 0.55, 0.42]; J.footR = [0.16, 0.04, 0.44];
      J.elbowL = [-0.34, 0.74, 0.05]; J.handL = [-0.3, 0.6, 0.36];
      J.elbowR = [0.34, 0.74, 0.05]; J.handR = [0.3, 0.6, 0.36];
    } else if (p.pose === '走') {
      J.kneeL = [-0.14, 0.52, 0.3]; J.footL = [-0.14, 0.05, 0.52];
      J.kneeR = [0.14, 0.48, -0.18]; J.footR = [0.14, 0.12, -0.45];
      J.elbowL = [-0.34, 1.14, -0.22]; J.handL = [-0.36, 0.88, -0.4];
      J.elbowR = [0.34, 1.14, 0.24]; J.handR = [0.36, 0.9, 0.42];
    } else if (p.pose === '指') {
      J.elbowR = [0.36, 1.4, 0.3]; J.handR = [0.38, 1.44, 0.66];
    }
    var W = function (q) { var r = rotY([q[0]*s, q[1]*s, q[2]*s], p.rot || 0); return [r[0]+p.x, r[1], r[2]+p.z]; };
    var hip = W(J.hip), sh = W(J.shoulder);
    limb(faces, hip, sh, 0.17 * s, col);                                   // 躯干
    box(faces, W(J.head)[0], W(J.head)[1], W(J.head)[2], 0.14*s, 0.16*s, 0.14*s, p.rot, skin); // 头
    var hair = W([J.head[0], J.head[1] + 0.1, J.head[2] - 0.02]);
    box(faces, hair[0], hair[1], hair[2], 0.15*s, 0.07*s, 0.15*s, p.rot, dark); // 发
    [['elbowL','handL',-0.24], ['elbowR','handR',0.24]].forEach(function (arm) {
      var sho = W([arm[2], J.shoulder[1] - 0.04, J.shoulder[2]]);
      limb(faces, sho, W(J[arm[0]]), 0.07 * s, col);
      limb(faces, W(J[arm[0]]), W(J[arm[1]]), 0.06 * s, skin);
    });
    [['kneeL','footL',-0.13], ['kneeR','footR',0.13]].forEach(function (leg) {
      var hp = W([leg[2], J.hip[1], J.hip[2]]);
      limb(faces, hp, W(J[leg[0]]), 0.09 * s, dark);
      limb(faces, W(J[leg[0]]), W(J[leg[1]]), 0.075 * s, dark);
    });
  }
  function propFaces(faces, p) {
    var s = p.scale || 1, x = p.x, z = p.z, r = p.rot || 0;
    var L = function (lx, lz) { var q = rotY([lx*s, 0, lz*s], r); return [x + q[0], z + q[2]]; };
    if (p.type === '桌椅') {
      box(faces, x, 0.74*s, z, 0.65*s, 0.04*s, 0.42*s, r, '#9A6B45');
      [[-0.55,-0.32],[0.55,-0.32],[-0.55,0.32],[0.55,0.32]].forEach(function (c) {
        var q = L(c[0], c[1]); box(faces, q[0], 0.36*s, q[1], 0.04*s, 0.36*s, 0.04*s, r, '#7A5334'); });
      var c1 = L(0, 0.85);
      box(faces, c1[0], 0.46*s, c1[1], 0.24*s, 0.03*s, 0.24*s, r, '#8A5F3D');
      var c2 = L(0, 1.08);
      box(faces, c2[0], 0.78*s, c2[1], 0.24*s, 0.34*s, 0.03*s, r, '#8A5F3D');
      [[-0.2,0.66],[0.2,0.66],[-0.2,1.04],[0.2,1.04]].forEach(function (c) {
        var q = L(c[0], c[1]); box(faces, q[0], 0.22*s, q[1], 0.03*s, 0.22*s, 0.03*s, r, '#6E4B2E'); });
    } else if (p.type === '木箱') {
      box(faces, x, 0.4*s, z, 0.4*s, 0.4*s, 0.4*s, r, '#B0824F');
      box(faces, x, 0.82*s, z, 0.42*s, 0.04*s, 0.42*s, r, '#8F6539');
    } else if (p.type === '石门') {
      var a = L(-0.9, 0), b = L(0.9, 0);
      box(faces, a[0], 1.3*s, a[1], 0.28*s, 1.3*s, 0.3*s, r, '#8D8D93');
      box(faces, b[0], 1.3*s, b[1], 0.28*s, 1.3*s, 0.3*s, r, '#83838A');
      box(faces, x, 2.78*s, z, 1.35*s, 0.24*s, 0.36*s, r, '#97979E');
    } else if (p.type === '路灯') {
      box(faces, x, 1.5*s, z, 0.06*s, 1.5*s, 0.06*s, r, '#4A4D52');
      var q = L(0.35, 0);
      box(faces, q[0], 3.02*s, q[1], 0.38*s, 0.05*s, 0.06*s, r, '#4A4D52');
      var q2 = L(0.68, 0);
      box(faces, q2[0], 2.9*s, q2[1], 0.16*s, 0.09*s, 0.12*s, r, '#F5C860');
    } else if (p.type === '树木') {
      box(faces, x, 0.7*s, z, 0.13*s, 0.7*s, 0.13*s, r, '#6E4B2E');
      box(faces, x, 1.9*s, z, 0.75*s, 0.65*s, 0.75*s, r + 15, '#4E7D46');
      box(faces, x, 2.7*s, z, 0.5*s, 0.5*s, 0.5*s, r + 40, '#5C8F52');
    }
  }

  /* 相机基向量与投影 */
  function cameraBasis(cam) {
    var az = cam.azimuth * Math.PI / 180, el = clamp(cam.elevation, -5, 80) * Math.PI / 180;
    var t = cam.target || [0, 1, 0], d = cam.distance;
    var eye = [t[0] + d * Math.cos(el) * Math.sin(az), t[1] + d * Math.sin(el),
               t[2] + d * Math.cos(el) * Math.cos(az)];
    var fwd = [t[0]-eye[0], t[1]-eye[1], t[2]-eye[2]];
    var fl = Math.hypot(fwd[0], fwd[1], fwd[2]) || 1; fwd = fwd.map(function (v) { return v / fl; });
    var right = [fwd[2], 0, -fwd[0]];
    var rl = Math.hypot(right[0], right[2]) || 1; right = [right[0]/rl, 0, right[2]/rl];
    var up = [right[1]*fwd[2]-right[2]*fwd[1], right[2]*fwd[0]-right[0]*fwd[2], right[0]*fwd[1]-right[1]*fwd[0]];
    return { eye: eye, fwd: fwd, right: right, up: up };
  }
  function render(ctx, w, h, scene) {
    var meta = SCENES[scene.type] || SCENES.indoor;
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, meta.sky[0]); grad.addColorStop(1, meta.sky[1]);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    var cam = scene.camera, basis = cameraBasis(cam);
    var f = (h / 2) / Math.tan(focalToFov(cam.focal) * Math.PI / 360);
    var project = function (p) {
      var dx = p[0]-basis.eye[0], dy = p[1]-basis.eye[1], dz = p[2]-basis.eye[2];
      var cz = dx*basis.fwd[0] + dy*basis.fwd[1] + dz*basis.fwd[2];
      if (cz < 0.15) return null;
      var cx = dx*basis.right[0] + dy*basis.right[1] + dz*basis.right[2];
      var cy = dx*basis.up[0] + dy*basis.up[1] + dz*basis.up[2];
      return { x: w/2 + cx * f / cz, y: h/2 - cy * f / cz, z: cz };
    };
    /* 地面 + 网格 */
    var R = 16, corners = [[-R,0,-R],[R,0,-R],[R,0,R],[-R,0,R]].map(project);
    if (corners.every(Boolean)) {
      ctx.beginPath(); corners.forEach(function (c, i) { i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y); });
      ctx.closePath(); ctx.fillStyle = meta.ground; ctx.fill();
    }
    ctx.strokeStyle = meta.grid; ctx.lineWidth = 1;
    for (var gi = -R; gi <= R; gi += 2) {
      [[ [gi,0,-R],[gi,0,R] ], [ [-R,0,gi],[R,0,gi] ]].forEach(function (seg) {
        var a = project(seg[0]), b = project(seg[1]);
        if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      });
    }
    /* 收集面并按深度排序（画家算法） */
    var faces = [];
    scene.props.forEach(function (p) { propFaces(faces, p); });
    scene.persons.forEach(function (p) { personFaces(faces, p); });
    var light = [-0.45, 0.8, 0.4];
    var drawn = [];
    faces.forEach(function (face) {
      var pts = face.pts.map(project);
      if (pts.some(function (p) { return !p; })) return;
      var a = face.pts[0], b = face.pts[1], c = face.pts[2];
      var u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
      var n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
      var nl = Math.hypot(n[0], n[1], n[2]) || 1;
      var diff = Math.abs((n[0]*light[0] + n[1]*light[1] + n[2]*light[2]) / nl);
      var depth = pts.reduce(function (s, p) { return s + p.z; }, 0) / pts.length;
      drawn.push({ pts: pts, depth: depth, fill: shade(face.color, 0.62 + 0.5 * diff) });
    });
    drawn.sort(function (a, b) { return b.depth - a.depth; });
    drawn.forEach(function (d) {
      ctx.beginPath();
      d.pts.forEach(function (p, i) { i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
      ctx.closePath(); ctx.fillStyle = d.fill; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.14)'; ctx.lineWidth = 1; ctx.stroke();
    });
    /* 选中标记与拖拽命中点 */
    var hits = [];
    scene.persons.concat(scene.props).forEach(function (o) {
      var p = project([o.x, 0.9 * (o.scale || 1), o.z]);
      if (p) hits.push({ id: o.id, x: p.x, y: p.y });
    });
    return { hits: hits, basis: basis, f: f };
  }

  /* ---------- 关键帧 ---------- */
  function capture(scene, time) {
    var persons = {};
    scene.persons.forEach(function (p) {
      persons[p.id] = { x: p.x, z: p.z, rot: p.rot, pose: p.pose }; });
    return { id: uid(), time: Math.round(time * 30) / 30, persons: persons,
      camera: { azimuth: scene.camera.azimuth, elevation: scene.camera.elevation,
        distance: scene.camera.distance, focal: scene.camera.focal } };
  }
  function applyAt(scene, time) {
    var kfs = scene.keyframes.slice().sort(function (a, b) { return a.time - b.time; });
    if (!kfs.length) return;
    var before = null, after = null;
    kfs.forEach(function (k) { if (k.time <= time) before = k; if (!after && k.time >= time) after = k; });
    var a = before || after, b = after || before;
    var t = (b.time - a.time) > 0.0001 ? clamp((time - a.time) / (b.time - a.time), 0, 1) : 0;
    scene.persons.forEach(function (p) {
      var pa = a.persons[p.id], pb = b.persons[p.id];
      if (pa && pb) { p.x = lerp(pa.x, pb.x, t); p.z = lerp(pa.z, pb.z, t);
        p.rot = lerp(pa.rot, pb.rot, t); p.pose = t < 0.5 ? pa.pose : pb.pose; }
      else if (pa || pb) { var q = pa || pb; p.x = q.x; p.z = q.z; p.rot = q.rot; p.pose = q.pose; }
    });
    ['azimuth', 'elevation', 'distance', 'focal'].forEach(function (k) {
      scene.camera[k] = lerp(a.camera[k], b.camera[k], t); });
  }
  function cameraPrompt(scene) {
    var cam = scene.camera, kfs = scene.keyframes.slice().sort(function (a, b) { return a.time - b.time; });
    var move = '固定机位';
    if (kfs.length >= 2) {
      var a = kfs[0].camera, b = kfs[kfs.length - 1].camera, parts = [];
      if (Math.abs(b.azimuth - a.azimuth) > 4) parts.push(b.azimuth > a.azimuth ? '机位向右环绕' : '机位向左环绕');
      if (b.distance < a.distance - 0.4) parts.push('推近'); else if (b.distance > a.distance + 0.4) parts.push('拉远');
      if (b.elevation > a.elevation + 4) parts.push('升起俯拍'); else if (b.elevation < a.elevation - 4) parts.push('降低机位');
      if (Math.abs(b.focal - a.focal) > 4) parts.push(b.focal > a.focal ? '焦段变长（压缩空间）' : '焦段变短（广角扩张）');
      var moved = scene.persons.some(function (p) {
        var pa = kfs[0].persons[p.id], pb = kfs[kfs.length - 1].persons[p.id];
        return pa && pb && Math.hypot(pb.x - pa.x, pb.z - pa.z) > 0.3; });
      if (moved) parts.push('人物在画面中移动');
      move = parts.length ? parts.join('，') : '固定机位';
    }
    var who = scene.persons.map(function (p) { return p.name + '（' + p.pose + '）'; }).join('、') || '无人物';
    var props = scene.props.map(function (p) { return p.type; }).join('、') || '无道具';
    return '场景：' + (SCENES[scene.type] || {}).name + '；人物：' + who + '；道具：' + props +
      '；景别：' + (cam.shot || '全景') + '；焦段：' + Math.round(cam.focal) + 'mm；竖直FOV：' +
      focalToFov(cam.focal).toFixed(1) + '°；机位距离：' + cam.distance.toFixed(1) +
      '米；运镜：' + move + '；时长：' + scene.duration + '秒。按参考视频的构图与运镜生成。';
  }

  /* ---------- 界面 ---------- */
  var ICON = {
    close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 4l13 8-13 8z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 5v14M16 5v14"/></svg>',
    cam: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/></svg>',
    film: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v14M16 5v14M3 10h5M3 14h5M16 10h5M16 14h5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
  };
  var CSS = [
    '.ds-root{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;',
    'background:#F3F1EC;color:#3B3833;font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}',
    'html[data-theme="dark"] .ds-root{background:#232120;color:#EFEAE3}',
    '.ds-head{display:flex;align-items:center;gap:8px;padding:10px 12px;flex-wrap:wrap}',
    '.ds-title{font-weight:700;font-size:16px;margin-right:auto;display:inline-flex;align-items:center;gap:6px}',
    '.ds-btn{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:6px 12px;border-radius:10px;',
    'border:1px solid rgba(128,120,110,.45);background:#fff;color:#3B3833;font-size:14px;cursor:pointer;touch-action:manipulation}',
    'html[data-theme="dark"] .ds-btn{background:#2F2C2A;color:#EFEAE3}',
    '.ds-btn.on{background:#E85D2A;border-color:#E85D2A;color:#fff}',
    '.ds-btn:disabled{opacity:.5}',
    '.ds-main{flex:1;display:flex;min-height:0}',
    '.ds-view{flex:1;position:relative;min-width:0;touch-action:none}',
    '.ds-view canvas{position:absolute;inset:0;width:100%;height:100%;display:block}',
    '.ds-hint{position:absolute;left:10px;bottom:8px;font-size:12px;opacity:.75;pointer-events:none}',
    '.ds-panel{width:300px;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:12px}',
    '.ds-card{background:#fff;border:1px solid rgba(128,120,110,.3);border-radius:12px;padding:10px}',
    'html[data-theme="dark"] .ds-card{background:#2F2C2A}',
    '.ds-card h4{margin:0 0 8px;font-size:14px}',
    '.ds-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
    '.ds-row label{font-size:13px;min-width:64px}',
    '.ds-row input[type=range]{flex:1;min-width:90px;min-height:32px}',
    '.ds-val{font-size:13px;min-width:74px;text-align:right;font-variant-numeric:tabular-nums}',
    '.ds-sw{width:34px;height:34px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}',
    '.ds-sw.on{border-color:#E85D2A}',
    '.ds-tl{padding:8px 12px 12px}',
    '.ds-track{position:relative;height:44px;border-radius:10px;background:rgba(128,120,110,.18);touch-action:none}',
    '.ds-kf{position:absolute;top:50%;width:16px;height:16px;background:#E85D2A;transform:translate(-50%,-50%) rotate(45deg);',
    'border-radius:3px;cursor:pointer;border:2px solid #fff}',
    '.ds-kf.on{background:#2E7DA6}',
    '.ds-head2{position:absolute;top:0;bottom:0;width:2px;background:#E85D2A;pointer-events:none}',
    '.ds-prog{height:8px;border-radius:4px;background:rgba(128,120,110,.25);overflow:hidden;display:none}',
    '.ds-prog i{display:block;height:100%;background:#E85D2A;width:0}',
    '@media (max-width:760px){.ds-main{flex-direction:column}.ds-view{min-height:46vh}',
    '.ds-panel{width:auto;flex:1}}'
  ].join('');

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function btn(label, icon) {
    var b = el('button', 'ds-btn', (icon || '') + '<span>' + label + '</span>');
    b.type = 'button'; return b;
  }

  function open(node, opts) {
    opts = opts || {};
    var saved = node && node.config && node.config.director;
    var scene = saved && saved.persons ? clone(saved) : preset('indoor');
    if (!scene.keyframes) scene.keyframes = [];
    if (!scene.camera.target) scene.camera.target = [0, 1, 0];
    var selectedId = scene.persons[0] ? scene.persons[0].id : null;
    var time = 0, playing = false, looping = true, raf = 0, lastTs = 0;
    var exporting = false, cancelExport = false, lastHits = [], lastBasis = null, lastF = 1;

    if (!document.getElementById('ds-style')) {
      var st = el('style'); st.id = 'ds-style'; st.textContent = CSS; document.head.appendChild(st);
    }
    var root = el('div', 'ds-root');
    var head = el('div', 'ds-head');
    head.appendChild(el('span', 'ds-title', ICON.cam + '<span>导演台</span>'));
    var sceneBtns = {};
    Object.keys(SCENES).forEach(function (k) {
      var b = btn(SCENES[k].name);
      b.onclick = function () {
        var keep = { camera: scene.camera, duration: scene.duration };
        scene = preset(k); scene.camera = keep.camera; scene.duration = keep.duration;
        selectedId = scene.persons[0].id; time = 0; syncAll();
      };
      sceneBtns[k] = b; head.appendChild(b);
    });
    var closeBtn = btn('关闭保存', ICON.close); head.appendChild(closeBtn);
    root.appendChild(head);

    var main = el('div', 'ds-main');
    var view = el('div', 'ds-view');
    var canvas = el('canvas'); view.appendChild(canvas);
    view.appendChild(el('div', 'ds-hint', '单指拖空处旋转机位 · 拖人物/道具摆位 · 双指或滚轮缩放'));
    main.appendChild(view);
    var panel = el('div', 'ds-panel');
    main.appendChild(panel);
    root.appendChild(main);

    /* 面板：人物 / 道具 / 选中 / 机位 */
    var cardPerson = el('div', 'ds-card', '<h4>人物</h4>');
    var rowP = el('div', 'ds-row');
    var addPerson = btn('添加人物', ICON.plus);
    addPerson.onclick = function () {
      var n = scene.persons.length + 1;
      var p = { id: uid(), name: '人物' + n, x: (n - 1) * 1.2 - 0.6, z: 0.4, rot: 0,
        scale: 1, pose: '站', color: COLORS[(n - 1) % COLORS.length] };
      scene.persons.push(p); selectedId = p.id; syncAll();
    };
    var delPerson = btn('删除选中人物');
    delPerson.onclick = function () {
      scene.persons = scene.persons.filter(function (p) { return p.id !== selectedId; });
      selectedId = scene.persons[0] ? scene.persons[0].id : null; syncAll();
    };
    rowP.appendChild(addPerson); rowP.appendChild(delPerson); cardPerson.appendChild(rowP);
    var poseRow = el('div', 'ds-row'); poseRow.style.marginTop = '8px';
    var poseBtns = {};
    POSES.forEach(function (pose) {
      var b = btn(pose);
      b.onclick = function () { var p = selPerson(); if (p) { p.pose = pose; syncAll(); } };
      poseBtns[pose] = b; poseRow.appendChild(b);
    });
    cardPerson.appendChild(poseRow);
    var colorRow = el('div', 'ds-row'); colorRow.style.marginTop = '8px';
    colorRow.appendChild(el('label', null, '衣服颜色'));
    var swatches = COLORS.map(function (c) {
      var b = el('button', 'ds-sw'); b.type = 'button'; b.style.background = c;
      b.onclick = function () { var p = selPerson(); if (p) { p.color = c; syncAll(); } };
      colorRow.appendChild(b); return b;
    });
    cardPerson.appendChild(colorRow);
    panel.appendChild(cardPerson);

    var cardProp = el('div', 'ds-card', '<h4>道具</h4>');
    var rowProp = el('div', 'ds-row');
    PROP_TYPES.forEach(function (t) {
      var b = btn(t, ICON.plus);
      b.onclick = function () {
        var p = { id: uid(), type: t, x: Math.random() * 2 - 1, z: -0.8, rot: 0, scale: 1 };
        scene.props.push(p); selectedId = p.id; syncAll();
      };
      rowProp.appendChild(b);
    });
    var delProp = btn('删除选中道具');
    delProp.onclick = function () {
      scene.props = scene.props.filter(function (p) { return p.id !== selectedId; });
      selectedId = scene.persons[0] ? scene.persons[0].id : null; syncAll();
    };
    rowProp.appendChild(delProp); cardProp.appendChild(rowProp);
    panel.appendChild(cardProp);

    var cardSel = el('div', 'ds-card', '<h4>选中对象</h4>');
    var selName = el('div', null, '未选中'); selName.style.fontSize = '13px';
    cardSel.appendChild(selName);
    function sliderRow(card, label, min, max, step, get, set, fmt) {
      var row = el('div', 'ds-row');
      row.appendChild(el('label', null, label));
      var input = el('input'); input.type = 'range';
      input.min = min; input.max = max; input.step = step;
      var val = el('span', 'ds-val');
      input.oninput = function () { set(parseFloat(input.value)); val.textContent = fmt(get()); draw(); };
      row.appendChild(input); row.appendChild(val); card.appendChild(row);
      return { sync: function () { input.value = get(); val.textContent = fmt(get()); } };
    }
    var selObj = function () {
      return scene.persons.concat(scene.props).filter(function (o) { return o.id === selectedId; })[0] || null; };
    var selPerson = function () {
      return scene.persons.filter(function (p) { return p.id === selectedId; })[0] || null; };
    var rotSlider = sliderRow(cardSel, '朝向', -180, 180, 1,
      function () { var o = selObj(); return o ? o.rot : 0; },
      function (v) { var o = selObj(); if (o) o.rot = v; },
      function (v) { return Math.round(v) + '°'; });
    var scaleSlider = sliderRow(cardSel, '大小', 0.4, 2.2, 0.05,
      function () { var o = selObj(); return o ? o.scale : 1; },
      function (v) { var o = selObj(); if (o) o.scale = v; },
      function (v) { return v.toFixed(2) + '×'; });
    panel.appendChild(cardSel);

    var cardCam = el('div', 'ds-card', '<h4>机位</h4>');
    var shotRow = el('div', 'ds-row'); var shotBtns = {};
    Object.keys(SHOTS).forEach(function (name) {
      var b = btn(name);
      b.onclick = function () {
        scene.camera.shot = name; scene.camera.distance = SHOTS[name]; syncAll(); };
      shotBtns[name] = b; shotRow.appendChild(b);
    });
    cardCam.appendChild(shotRow);
    /* 焦段与 FOV 双显示同步：FOV = 2*atan(12/focal)，竖直方向 */
    var focalSlider = sliderRow(cardCam, '焦段', 14, 135, 1,
      function () { return scene.camera.focal; },
      function (v) { scene.camera.focal = v; },
      function (v) { return Math.round(v) + 'mm · ' + focalToFov(v).toFixed(1) + '°'; });
    var distSlider = sliderRow(cardCam, '机位距离', 1.2, 24, 0.1,
      function () { return scene.camera.distance; },
      function (v) { scene.camera.distance = v; scene.camera.shot = '自定义'; },
      function (v) { return v.toFixed(1) + ' 米'; });
    cardCam.appendChild(el('div', null,
      'FOV 为竖直视角，按 24mm 画幅高换算：FOV = 2·atan(12 ÷ 焦段)。'));
    cardCam.lastChild.style.cssText = 'font-size:12px;opacity:.75;margin-top:6px';
    panel.appendChild(cardCam);

    var cardExport = el('div', 'ds-card', '<h4>导出（双端口回填）</h4>');
    var rowEx = el('div', 'ds-row');
    var pngBtn = btn('导出构图图', ICON.cam);
    var vidBtn = btn('导出参考视频', ICON.film);
    var cancelBtn = btn('取消导出'); cancelBtn.style.display = 'none';
    rowEx.appendChild(pngBtn); rowEx.appendChild(vidBtn); rowEx.appendChild(cancelBtn);
    cardExport.appendChild(rowEx);
    var prog = el('div', 'ds-prog', '<i></i>'); prog.style.marginTop = '8px';
    cardExport.appendChild(prog);
    var exNote = el('div', null, '构图图 1280×720 PNG；参考视频按时间线逐帧录制，优先 MP4(H.264)，不支持时降级 WebM 并标注。');
    exNote.style.cssText = 'font-size:12px;opacity:.75;margin-top:6px';
    cardExport.appendChild(exNote);
    panel.appendChild(cardExport);

    /* 时间线 */
    var tl = el('div', 'ds-tl');
    var tlRow = el('div', 'ds-row');
    var playBtn = btn('播放', ICON.play);
    var loopBtn = btn('循环'); loopBtn.classList.add('on');
    var kfAdd = btn('在此刻加关键帧', ICON.plus);
    var kfDel = btn('删除附近关键帧');
    var timeLabel = el('span', 'ds-val', '0.0 / 5.0 秒');
    tlRow.appendChild(playBtn); tlRow.appendChild(loopBtn);
    tlRow.appendChild(kfAdd); tlRow.appendChild(kfDel); tlRow.appendChild(timeLabel);
    var durRow = el('div', 'ds-row');
    durRow.appendChild(el('label', null, '时长'));
    var durInput = el('input'); durInput.type = 'range';
    durInput.min = 1; durInput.max = 15; durInput.step = 0.5;
    var durVal = el('span', 'ds-val');
    durInput.oninput = function () {
      scene.duration = parseFloat(durInput.value);
      scene.keyframes = scene.keyframes.filter(function (k) { return k.time <= scene.duration; });
      time = Math.min(time, scene.duration); syncAll();
    };
    durRow.appendChild(durInput); durRow.appendChild(durVal);
    tl.appendChild(tlRow); tl.appendChild(durRow);
    var track = el('div', 'ds-track'); track.style.marginTop = '6px';
    var playhead = el('div', 'ds-head2'); track.appendChild(playhead);
    tl.appendChild(track);
    root.appendChild(tl);
    document.body.appendChild(root);

    function draw() {
      var r = view.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.max(50, Math.round(r.width)), h = Math.max(50, Math.round(r.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr; canvas.height = h * dpr;
      }
      var ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var out = render(ctx, w, h, scene);
      lastHits = out.hits; lastBasis = out.basis; lastF = out.f;
      var sel = lastHits.filter(function (x) { return x.id === selectedId; })[0];
      if (sel) {
        ctx.beginPath(); ctx.arc(sel.x, sel.y, 30, 0, Math.PI * 2);
        ctx.strokeStyle = '#E85D2A'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    function syncTimeline() {
      track.querySelectorAll('.ds-kf').forEach(function (e) { e.remove(); });
      scene.keyframes.forEach(function (k) {
        var m = el('div', 'ds-kf' + (Math.abs(k.time - time) < 0.02 ? ' on' : ''));
        m.style.left = (k.time / scene.duration * 100) + '%';
        m.title = k.time.toFixed(2) + ' 秒';
        m.onpointerdown = function (ev) {
          ev.stopPropagation(); time = k.time; applyAt(scene, time); syncAll(); };
        track.appendChild(m);
      });
      playhead.style.left = (time / scene.duration * 100) + '%';
      timeLabel.textContent = time.toFixed(1) + ' / ' + scene.duration.toFixed(1) + ' 秒';
      durInput.value = scene.duration; durVal.textContent = scene.duration.toFixed(1) + ' 秒';
    }
    function syncAll() {
      Object.keys(sceneBtns).forEach(function (k) {
        sceneBtns[k].classList.toggle('on', scene.type === k); });
      var p = selPerson(), o = selObj();
      Object.keys(poseBtns).forEach(function (k) {
        poseBtns[k].classList.toggle('on', !!p && p.pose === k);
        poseBtns[k].disabled = !p; });
      swatches.forEach(function (b, i) {
        b.classList.toggle('on', !!p && p.color === COLORS[i]); b.disabled = !p; });
      selName.textContent = o ? ('已选中：' + (o.name || o.type) +
        '（位置 ' + o.x.toFixed(1) + ', ' + o.z.toFixed(1) + '）') : '未选中（点画面中的人物或道具）';
      Object.keys(shotBtns).forEach(function (k) {
        shotBtns[k].classList.toggle('on', scene.camera.shot === k); });
      rotSlider.sync(); scaleSlider.sync(); focalSlider.sync(); distSlider.sync();
      syncTimeline(); draw();
    }

    /* 播放：30fps 吸附 */
    function tick(ts) {
      if (!playing) return;
      if (lastTs) {
        time += (ts - lastTs) / 1000;
        if (time >= scene.duration) {
          if (looping) time = time % scene.duration;
          else { time = scene.duration; setPlaying(false); }
        }
        time = Math.round(time * 30) / 30;
        applyAt(scene, time); syncAll();
      }
      lastTs = ts;
      if (playing) raf = requestAnimationFrame(tick);
    }
    function setPlaying(v) {
      playing = v; lastTs = 0;
      playBtn.innerHTML = (v ? ICON.pause : ICON.play) + '<span>' + (v ? '暂停' : '播放') + '</span>';
      if (v) raf = requestAnimationFrame(tick); else cancelAnimationFrame(raf);
    }
    playBtn.onclick = function () {
      if (!playing && time >= scene.duration) time = 0;
      setPlaying(!playing);
    };
    loopBtn.onclick = function () { looping = !looping; loopBtn.classList.toggle('on', looping); };
    kfAdd.onclick = function () {
      var t = Math.round(time * 30) / 30;
      scene.keyframes = scene.keyframes.filter(function (k) { return Math.abs(k.time - t) > 0.001; });
      scene.keyframes.push(capture(scene, t));
      scene.keyframes.sort(function (a, b) { return a.time - b.time; });
      syncAll();
    };
    kfDel.onclick = function () {
      if (!scene.keyframes.length) return;
      var nearest = scene.keyframes.slice().sort(function (a, b) {
        return Math.abs(a.time - time) - Math.abs(b.time - time); })[0];
      scene.keyframes = scene.keyframes.filter(function (k) { return k.id !== nearest.id; });
      syncAll();
    };
    var scrubbing = false;
    function scrubTo(ev) {
      var r = track.getBoundingClientRect();
      var ratio = clamp((ev.clientX - r.left) / r.width, 0, 1);
      time = Math.round(ratio * scene.duration * 30) / 30;
      applyAt(scene, time); syncAll();
    }
    track.onpointerdown = function (ev) { scrubbing = true; track.setPointerCapture(ev.pointerId); scrubTo(ev); };
    track.onpointermove = function (ev) { if (scrubbing) scrubTo(ev); };
    track.onpointerup = function () { scrubbing = false; };

    /* 视口手势：拖对象（地面平面）/ 拖空处环绕 / 双指缩放 / 滚轮 */
    var pointers = new Map(), dragObj = null, pinchDist = 0;
    function groundPoint(ev) {
      if (!lastBasis) return null;
      var r = canvas.getBoundingClientRect();
      var nx = (ev.clientX - r.left - r.width / 2) / lastF;
      var ny = (r.height / 2 - (ev.clientY - r.top)) / lastF;
      var dir = [0, 1, 2].map(function (i) {
        return lastBasis.fwd[i] + lastBasis.right[i] * nx + lastBasis.up[i] * ny; });
      if (Math.abs(dir[1]) < 0.0001) return null;
      var t = -lastBasis.eye[1] / dir[1];
      if (t <= 0) return null;
      return [lastBasis.eye[0] + dir[0] * t, lastBasis.eye[2] + dir[2] * t];
    }
    canvas.onpointerdown = function (ev) {
      canvas.setPointerCapture(ev.pointerId);
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pointers.size === 1) {
        var r = canvas.getBoundingClientRect();
        var px = ev.clientX - r.left, py = ev.clientY - r.top;
        var hit = lastHits.slice().sort(function (a, b) {
          return Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py); })[0];
        if (hit && Math.hypot(hit.x - px, hit.y - py) < 44) {
          selectedId = hit.id; dragObj = selObj(); syncAll();
        } else dragObj = null;
      } else if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        dragObj = null;
      }
    };
    canvas.onpointermove = function (ev) {
      if (!pointers.has(ev.pointerId)) return;
      var prev = pointers.get(ev.pointerId);
      var dx = ev.clientX - prev.x, dy = ev.clientY - prev.y;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0 && d > 0) {
          scene.camera.distance = clamp(scene.camera.distance * pinchDist / d, 1.2, 24);
          scene.camera.shot = '自定义';
        }
        pinchDist = d; syncAll(); return;
      }
      if (dragObj) {
        var g = groundPoint(ev);
        if (g) { dragObj.x = clamp(g[0], -12, 12); dragObj.z = clamp(g[1], -12, 12); syncAll(); }
      } else {
        scene.camera.azimuth += dx * 0.35;
        scene.camera.elevation = clamp(scene.camera.elevation + dy * 0.25, -5, 80);
        draw();
      }
    };
    var endPointer = function (ev) { pointers.delete(ev.pointerId); dragObj = null; };
    canvas.onpointerup = endPointer; canvas.onpointercancel = endPointer;
    canvas.onwheel = function (ev) {
      ev.preventDefault();
      scene.camera.distance = clamp(scene.camera.distance * (ev.deltaY > 0 ? 1.1 : 0.9), 1.2, 24);
      scene.camera.shot = '自定义'; syncAll();
    };

    /* 导出 */
    function renderOffscreen(atTime) {
      var c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      var backup = clone(scene);
      if (atTime != null) applyAt(scene, atTime);
      render(c.getContext('2d'), 1280, 720, scene);
      scene = backup;
      return c;
    }
    function deliver(imageDataUrl, videoUrl, videoFormat) {
      var payload = { imageDataUrl: imageDataUrl, videoUrl: videoUrl,
        videoFormat: videoFormat, cameraPrompt: cameraPrompt(scene), scene: clone(scene) };
      if (opts.onExport) opts.onExport(payload);
      exNote.textContent = '已导出并回填：构图图 PNG' +
        (videoUrl ? ' + 参考视频 ' + videoFormat.toUpperCase() : '（未录视频）') + '。';
    }
    pngBtn.onclick = function () {
      var url = renderOffscreen(time).toDataURL('image/png');
      deliver(url, null, null);
    };
    vidBtn.onclick = function () {
      if (exporting) return;
      if (typeof MediaRecorder === 'undefined') {
        exNote.textContent = '此浏览器不支持 MediaRecorder，无法录制参考视频；构图图仍可导出。';
        return;
      }
      var mimes = ['video/mp4;codecs=avc1.640028', 'video/mp4',
                   'video/webm;codecs=vp9', 'video/webm'];
      var mime = mimes.filter(function (m) {
        try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } })[0];
      if (!mime) { exNote.textContent = '此浏览器无可用视频编码，无法录制参考视频。'; return; }
      var format = mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
      var imageDataUrl = renderOffscreen(0).toDataURL('image/png');
      var c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      var ctx = c.getContext('2d');
      var stream = c.captureStream(30);
      var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      exporting = true; cancelExport = false;
      vidBtn.disabled = true; pngBtn.disabled = true;
      cancelBtn.style.display = ''; prog.style.display = 'block';
      exNote.textContent = '正在录制参考视频（' + format.toUpperCase() + '，1280×720，30fps）…';
      var backup = clone(scene), start = performance.now();
      rec.onstop = function () {
        scene = backup; exporting = false;
        vidBtn.disabled = false; pngBtn.disabled = false;
        cancelBtn.style.display = 'none'; prog.style.display = 'none';
        prog.firstChild.style.width = '0';
        if (cancelExport) { exNote.textContent = '已取消导出。'; syncAll(); return; }
        var blob = new Blob(chunks, { type: mime.split(';')[0] });
        deliver(imageDataUrl, URL.createObjectURL(blob), format);
        syncAll();
      };
      rec.start(200);
      (function frame() {
        if (cancelExport) { rec.stop(); return; }
        var t = (performance.now() - start) / 1000;
        if (t >= scene.duration) {
          applyAt(scene, scene.duration); render(ctx, 1280, 720, scene);
          setTimeout(function () { rec.stop(); }, 120); return;
        }
        applyAt(scene, Math.round(t * 30) / 30);
        render(ctx, 1280, 720, scene);
        prog.firstChild.style.width = (t / scene.duration * 100) + '%';
        requestAnimationFrame(frame);
      })();
    };
    cancelBtn.onclick = function () { cancelExport = true; };

    function close() {
      setPlaying(false);
      if (opts.onSave) opts.onSave(clone(scene));
      root.remove();
      window.removeEventListener('resize', draw);
    }
    closeBtn.onclick = close;
    window.addEventListener('resize', draw);
    syncAll();
    return { close: close };
  }

  window.DirectorStage = { open: open, focalToFov: focalToFov, fovToFocal: fovToFocal };
})();
