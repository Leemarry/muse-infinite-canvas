/* Muse无限画布 · 执行器（独立版）
独立部署版没有 Muse / Gemini 账号能力：除「本地演示」在浏览器本地
真生成演示产物外，其余执行器只生成结构化派活任务单，交给对应
Muse / Gemini 执行后回填，绝不假装生成。
安全红线：不收集、不保存任何 cookie / token / 密钥；任务单里不含凭据。 */
(function () {
  'use strict';

  var list = [
    { id: 'local-demo', name: '本地演示'},
    { id: 'claude-self', name: '本 Muse'},
    { id: 'claude-mail', name: '其他 Muse 邮箱派活'},
    { id: 'gemini-web', name: 'Gemini 网页队列'}
  ];

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i); h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(seed) {
    var s = seed || 1;
    return function () {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  function summary(text, n) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > n? t.slice(0, n) + '…': t;
  }
  function wrapText(ctx, text, x, y, maxW, lh, maxLines) {
    var lines = [], line = '';
    String(text).split('').forEach(function (ch) {
      if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch;}
      else line += ch;
    });
    if (line) lines.push(line);
    lines.slice(0, maxLines).forEach(function (l, i) { ctx.fillText(l, x, y + i * lh);});
  }

  /* 本地演示图：按提示词哈希生成渐变构图，明确标注演示图 */
  function demoImage(task, w, h, phase) {
    w = w || 1280; h = h || 720; phase = phase || 0;
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    var rand = rng(hash(task.prompt || task.title || '演示'));
    var hue = Math.floor(rand() * 360);
    var grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'hsl(' + hue + ',55%,72%)');
    grad.addColorStop(1, 'hsl(' + ((hue + 70) % 360) + ',60%,45%)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 14; i++) {
      var cx = rand() * w, cy = rand() * h * 0.85, r = 30 + rand() * 150;
      ctx.beginPath();
      ctx.arc(cx + Math.sin(phase * 2 + i) * 24, cy + Math.cos(phase * 1.6 + i) * 16, r, 0, Math.PI * 2);
      ctx.fillStyle = 'hsla(' + ((hue + i * 28) % 360) + ',65%,' + (55 + rand() * 25) + '%,0.35)';
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(30,28,26,0.55)';
    ctx.fillRect(0, h - 150, w, 150);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 40px system-ui, "PingFang SC", sans-serif';
    ctx.fillText('本地演示图（非 AI 生成）', 40, h - 96);
    ctx.font = '28px system-ui, "PingFang SC", sans-serif';
    wrapText(ctx, summary(task.prompt || task.title, 90), 40, h - 48, w - 80, 36, 1);
    return c;
  }

  /* 本地演示视频：canvas captureStream + MediaRecorder，3 秒 */
  function demoVideo(task) {
    return new Promise(function (resolve, reject) {
      if (typeof MediaRecorder === 'undefined') {
        reject(new Error('此浏览器不支持 MediaRecorder，无法生成演示视频')); return;
      }
      var mimes = ['video/mp4;codecs=avc1.640028', 'video/mp4',
        'video/webm;codecs=vp9', 'video/webm'];
      var mime = mimes.filter(function (m) {
        try { return MediaRecorder.isTypeSupported(m);} catch (e) { return false;}})[0];
      if (!mime) { reject(new Error('此浏览器无可用视频编码')); return;}
      var format = mime.indexOf('mp4') >= 0? 'mp4': 'webm';
      var c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      var ctx = c.getContext('2d');
      var rec = new MediaRecorder(c.captureStream(30),
      { mimeType: mime, videoBitsPerSecond: 4000000});
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data);};
      rec.onerror = function (e) { reject(new Error('录制失败：' + (e.error || e)));};
      rec.onstop = function () {
        var blob = new Blob(chunks, { type: mime.split(';')[0]});
        resolve({ url: URL.createObjectURL(blob), format: format});
      };
      var start = performance.now(), dur = 3000;
      rec.start(200);
      (function frame() {
        var t = performance.now() - start;
        var img = demoImage(task, 1280, 720, t / 1000);
        ctx.drawImage(img, 0, 0);
        ctx.fillStyle = 'rgba(255,255,255,.9)';
        ctx.font = 'bold 30px system-ui, sans-serif';
        ctx.fillText('演示视频 ' + format.toUpperCase() + ' · ' + (t / 1000).toFixed(1) + 's', 40, 56);
        if (t >= dur) { setTimeout(function () { rec.stop();}, 100); return;}
        requestAnimationFrame(frame);
      })();
    });
  }

  /* 本地演示音频：WebAudio（OfflineAudioContext）合成提示音，编码为 WAV blob */
  function encodeWav(data, sr) {
    var n = data.length;
    var buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    var wstr = function (off, str) {
      for (var i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); };
    wstr(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); wstr(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    wstr(36, 'data'); v.setUint32(40, n * 2, true);
    for (var k = 0; k < n; k++) {
      v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, data[k])) * 32767, true);
    }
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  function demoAudio(task) {
    var sr = 44100, dur = 1.2;
    var base = 440 + (hash(task.prompt || '') % 220);
    var Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Offline) {
      var n = Math.floor(sr * dur), data = new Float32Array(n);
      [0, 0.3, 0.6].forEach(function (off, i) {
        var freq = base * [1, 1.25, 1.5][i], start = Math.floor(off * sr);
        for (var j = 0; j < sr * 0.45 && start + j < n; j++) {
          data[start + j] += Math.sin(2 * Math.PI * freq * j / sr) * 0.5 * Math.exp(-j / (sr * 0.14));
        }
      });
      return Promise.resolve(encodeWav(data, sr));
    }
    var ctx = new Offline(1, Math.floor(sr * dur), sr);
    [0, 0.3, 0.6].forEach(function (off, i) {
      var osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = base * [1, 1.25, 1.5][i];
      gain.gain.setValueAtTime(0.5, off);
      gain.gain.exponentialRampToValueAtTime(0.001, off + 0.45);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(off); osc.stop(off + 0.5);
    });
    return ctx.startRendering().then(function (rendered) {
      return encodeWav(rendered.getChannelData(0), sr);
    });
  }

  function demoText(task) {
    var inputs = (task.inputs || []).map(function (i) {
      return '- ' + i.fromTitle + '（角色：' + i.role + '，类型：' + i.kind + '）';
    }).join('\n') || '- （无上游输入）';
    return '「本地演示草稿 · 非 AI 生成」\n\n标题：' + (task.title || '未命名') +
    '\n\n提示词：' + (task.prompt || '（空）') +
    '\n\n上游输入：\n' + inputs +
    '\n\n结构化草稿：\n1. 开场：一句话点明主题。\n2. 主体：按提示词展开 2–3 个要点。' +
    '\n3. 结尾：回收开场，给出结论。\n\n（切换到 Muse / Gemini 执行器可生成派活任务单，' +
    '由对应账号真正生成后回填。）';
  }

  function runLocalDemo(task) {
    var note = '本地演示产物，由浏览器本地代码生成，非 AI 生成。';
    var type = task.nodeType || '';
    if (type === 'video') {
      return demoVideo(task).then(function (v) {
        return { status: 'done', note: note + '视频格式：' + v.format.toUpperCase() + '，3 秒。',
          outputs: { videoUrl: v.url, videoFormat: v.format,
            imageDataUrl: demoImage(task).toDataURL('image/png')}};
      });
    }
    if (type === 'audio') {
      return demoAudio(task).then(function (url) {
        return { status: 'done', note: note + '音频为 WebAudio 合成提示音 WAV。',
          outputs: { audioUrl: url, text: '演示提示音（WAV）' } };
      });
    }
    if (type === 'text' || type === 'script') {
      return Promise.resolve({ status: 'done', note: note,
        outputs: { text: demoText(task)}});
    }
    /* image 及其余类型默认出图 */
    return Promise.resolve({ status: 'done', note: note,
      outputs: { imageDataUrl: demoImage(task).toDataURL('image/png'),
        text: '演示图：' + summary(task.prompt || task.title, 60)}});
  }

  /* 派活任务单：结构化 JSON，下载文件 + 返回摘要。绝不含任何凭据。 */
  function expectedOutput(nodeType) {
    var map = {
      image: '回填一张图片（PNG/JPG），并附一句话说明与提示词的对应关系',
      video: '回填一段视频（优先 MP4/H.264），注明时长、分辨率与首尾帧对应关系',
      text: '回填中文文本正文',
      script: '回填结构化中文脚本（分段/分镜）',
      audio: '回填一段音频文件，注明时长与用途',
      compose: '按连入顺序用 FFmpeg 合成多段视频为一条成片（保留音轨），回填 MP4 并注明总时长与段序'
    };
    return map[nodeType] || '回填与节点类型相符的产物，并附说明';
  }
  function buildTaskSheet(task, executor) {
    var target = { 'claude-self': '本 Muse（在 Muse 里打开本画布时由它直接执行）',
      'claude-mail': '其他 Muse（把本任务单发到它的 Muse 邮箱派活）',
      'gemini-web': 'Gemini 网页版（在浏览器里粘贴提示词生成后回填）'}[executor] || executor;
    return {
      任务单版本: 1,
      任务ID: task.id, 画布ID: task.boardId, 节点ID: task.nodeId,
      节点类型: task.nodeType, 节点标题: task.title,
      执行器: executor, 交给谁: target,
      偏好模型: task.preferredModel || '（未指定）',
      生成参数: task.genParams || '（未指定）',
      引用素材: task.genRefs || [],
      智能引用: task.autoLink ? ('开：' + (task.autoLinkText || '上游文本/脚本已拼入提示词')) : '关',
      模型说明: '偏好模型仅为用户偏好；该模型不可用时自动换可用模型生成，并在自检说明中写明实际使用的模型。',
      提示词: task.prompt || '',
      视频规格: task.videoSpec || null,
      输入: (task.inputs || []).map(function (i) {
        var isMedia = typeof i.value === 'string' &&
          (i.value.indexOf('data:') === 0 || i.value.indexOf('blob:') === 0);
        return { 来源节点: i.fromTitle, 角色: i.role, 类型: i.kind,
          用途: i.refUse || '', 顺序: i.order,
          内容: (isMedia || /^https?:\/\//.test(String(i.value || '')) || String(i.value || '').indexOf('idb:') === 0)
            ? '（素材本体见任务包 assets/，请用画布「导出任务包」带本体；本任务单不内嵌大媒体）'
            : i.value };
      }),
      引用链: (task.inputs || []).map(function (i) {
        return '←' + (i.role || '参考') + '·' + i.fromTitle +
          (i.hasOutput ? '（上游已有成品）' : '（上游尚无成品）');
      }),
      重试变量: task.retryVariable || '（首次运行，非重试）',
      期望回填格式: expectedOutput(task.nodeType),
      自评估要求: '交付前自查：是否紧扣提示词、上游输入角色（首帧/尾帧/参考图/参考视频）' +
      '是否用对、画面是否干净无水印无多余文字；不合格先重做再回填，并说明偏差。',
      安全说明: '本任务单不含任何账号、cookie、token 或密钥；不要把凭据写进回填内容。',
      生成时间: new Date().toISOString()
    };
  }
  function downloadSheet(sheet, task) {
    var blob = new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '派活任务单-' + (task.title || task.nodeId || task.id || '任务') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href);}, 4000);
  }
  function runDispatch(task, executor) {
    var sheet = buildTaskSheet(task, executor);
    downloadSheet(sheet, task);
    var text = '「派活任务单」' + sheet.节点标题 + '（' + sheet.节点类型 + '）→ ' + sheet.交给谁 +
    '\n提示词：' + summary(sheet.提示词, 120) +
    '\n期望回填：' + sheet.期望回填格式 +
    '\n任务单 JSON 已下载，交给对应 Muse/Gemini 执行后把产物回填到本节点。';
    /* 派活文本另存 dispatchNote，绝不覆盖节点媒体 output（防假图片进任务包） */
    return { status: 'queued',
      note: '已生成派活任务单，交给对应 Muse/Gemini 执行后回填。' +
      '独立版无账号生成能力，未假装生成；任务单不含任何凭据。',
      outputs: { dispatchNote: text, dispatch: true }, taskSheet: sheet};
  }

  function run(task) {
    task = task || {};
    return Promise.resolve().then(function () {
      if (!task.executor || task.executor === 'local-demo') return runLocalDemo(task);
      if (['claude-self', 'claude-mail', 'gemini-web'].indexOf(task.executor) >= 0) {
        return runDispatch(task, task.executor);
      }
      return { status: 'failed', note: '未知执行器：' + task.executor, outputs: {}};
    }).catch(function (err) {
      return { status: 'failed',
        note: '执行失败：' + (err && err.message? err.message: String(err)),
        outputs: {}};
    });
  }

  window.Executors = { list: list, run: run, buildTaskSheet: buildTaskSheet };
})();
