// 批次0-4 纯逻辑单测：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
const sandbox = { module: { exports: {} }, console, TextEncoder, TextDecoder, Buffer, atob, btoa, Blob, Response, DecompressionStream };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL('../src/video-spec.js', import.meta.url), 'utf8'), sandbox);
const VS = sandbox.module.exports;
const inp = (role, id, extra) => Object.assign(
  { edgeId: 'e' + id, fromId: id, fromTitle: id, role, hasOutput: true,
    value: 'data:image/jpeg;base64,/9j/abc' }, extra || {});
const gen = (model, extra) => VS.migrateGen(Object.assign({ model, durationSec: 10 }, extra || {}),
  { type: 'video', prompt: '女主推门' }, '16:9');

test('旧数据迁移不丢', () => {
  const g = VS.migrateGen({ model: 'seedance', duration: '8s', res: '4K', refs: [{ id: 'x' }] },
    { type: 'video', prompt: '旧提示词' }, '9:16');
  assert.equal(g.model, 'seedance-2.0'); assert.equal(g.durationSec, 8);
  assert.equal(g.resTier, 'hero'); assert.equal(g.ratio, '9:16');
  assert.equal(g.promptSrc.scene, '旧提示词'); assert.equal(g.refs.length, 1);
  assert.equal(VS.migrateEvalStatus('pending'), 'draft');
});
test('首尾帧推断+H3三段式标签', () => {
  const g = gen('h3-fl2va');
  const v = VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a'), inp('尾帧','b')]) });
  assert.equal(v.mode, 'fl2v'); assert.deepEqual(v.errors, []);
  const c = VS.convertPrompt({ gen: g, effective: v.effective });
  assert.match(c.text, /integrated_multimodal_description/);
  assert.match(c.text, /<Picture 1>/); assert.match(c.text, /<Picture 2>/);
});
test('参考图>9拦截，素材保留', () => {
  const many = Array.from({ length: 10 }, (_, i) => inp('参考图', 'r' + i, { order: i }));
  const v = VS.validateGen({ gen: gen('h3-ref2va'), slots: VS.deriveSlots(many) });
  assert.ok(v.errors.some(e => e.includes('上限 9')));
  assert.equal(v.effective.refImages.length, 10);
});
test('音频单独：2.0拦截，2.5放行', () => {
  const s = VS.deriveSlots([inp('参考音频', 'au', { value: 'data:audio/wav;base64,AAAA' })]);
  assert.ok(VS.validateGen({ gen: gen('seedance-2.0'), slots: s }).errors.length);
  assert.deepEqual(VS.validateGen({ gen: gen('seedance-2.5'), slots: s }).errors, []);
});
test('首尾帧+全参考冲突未二选一拦截，选后落具体模式', () => {
  const s = VS.deriveSlots([inp('首帧','a'), inp('尾帧','b'), inp('参考图','c')]);
  const v = VS.validateGen({ gen: gen('h3-fl2va'), slots: s });
  assert.equal(v.conflict, true);
  assert.ok(v.errors.some(e => e.includes('未二选一'))); // 不导出 mode:conflict
  const vFl = VS.validateGen({ gen: gen('h3-fl2va', { conflictChoice: 'keep-fl' }), slots: s });
  assert.equal(vFl.mode, 'fl2v'); assert.deepEqual(vFl.errors, []);
  assert.equal(vFl.effective.refImages.length, 0);
  const g2 = gen('h3-ref2va', { conflictChoice: 'keep-ref' });
  const v2 = VS.validateGen({ gen: g2, slots: s });
  assert.equal(v2.mode, 'ref'); assert.equal(v2.effective.refImages.length, 3);
  assert.equal(v2.effective.refImages[2].convertedFrom, '尾帧');
});
test('Seedance引用与Muse六段式', () => {
  const s = VS.deriveSlots([inp('参考图','a'), inp('参考视频','b',{value:'data:video/mp4;base64,AAAA'})]);
  let g = gen('seedance-2.0');
  let v = VS.validateGen({ gen: g, slots: s });
  assert.match(VS.convertPrompt({ gen: g, effective: v.effective }).text, /@图片1/);
  g = gen('muse-video');
  v = VS.validateGen({ gen: g, slots: s });
  const c = VS.convertPrompt({ gen: g, effective: v.effective });
  assert.match(c.text, /【剧情节拍】/); assert.ok(v.degradations.some(d => d.code === 'muse-ref-video'));
});
test('时长拆段建议', () => {
  assert.deepEqual(VS.splitSuggestion(30, VS.caps('muse-video')).segments, [10,10,10]);
  assert.deepEqual(VS.splitSuggestion(30, VS.caps('h3-fl2va')).segments, [15,15]);
});
test('任务包带素材本体+jobs对齐脚本包，zip往返', () => {
  const g = gen('h3-ref2va');
  const slots = VS.deriveSlots([inp('参考图','r1'),
    inp('参考视频','v1',{value:'data:video/mp4;base64,AAAA'}),
    inp('参考音频','a1',{value:'data:audio/wav;base64,AAAA'})]);
  const v = VS.validateGen({ gen: g, slots, forExport: true });
  const pkg = VS.buildTaskPackage([{ node: { id: 'n1', title: '镜1' }, gen: g, validation: v,
    converted: VS.convertPrompt({ gen: g, effective: v.effective }), dependsOn: [], useUpstreamTail: false }], {});
  assert.equal(pkg.jobs[0].mode, 'r2v'); assert.equal(pkg.jobs[0].tier, 'standard');
  assert.deepEqual(pkg.jobs[0].ref_images, ['assets/n1_ref_image_1.jpg']);
  const un = VS.unzipStore(VS.zipStore(pkg.files));
  assert.ok(un['assets/n1_ref_image_1.jpg'].length > 0);
  assert.ok(un['jobs.jsonl']); assert.ok(un['manifest.json']);
});
test('锁定节点跳过并列清单，链式depends_on/use_upstream_tail', () => {
  const g = gen('h3-fl2va');
  const mk = (id, locked) => ({ node: { id, title: id }, gen: g,
    validation: VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a')]),
      lockedBy: locked ? '上游' : null }),
    converted: { text: 'x', notes: [] }, dependsOn: id === 'n2' ? ['n1'] : [],
    useUpstreamTail: id === 'n2' });
  const pkg = VS.buildTaskPackage([mk('n1'), mk('n2')], {});
  assert.deepEqual(pkg.jobs[1].depends_on, ['n1']);
  assert.equal(pkg.jobs[1].use_upstream_tail, true);
  const pkg2 = VS.buildTaskPackage([mk('n2', true)], {});
  assert.equal(pkg2.jobs.length, 0); assert.equal(pkg2.skipped.length, 1);
});
test('results回包解析', () => {
  const zip = VS.zipStore([
    { path: 'results.json', text: JSON.stringify({ results: [{ id: 'n1', rev: 'r1',
      output: 'outputs/n1.mp4', tail_frame: 'outputs/n1_tail.jpg' }] }) },
    { path: 'outputs/n1.mp4', bytes: new Uint8Array([0,1,2]) },
    { path: 'outputs/n1_tail.jpg', dataUrl: 'data:image/jpeg;base64,/9j/abc' }]);
  const res = VS.parseResultsPackage(zip);
  assert.equal(res[0].id, 'n1'); assert.match(res[0].output, /^data:video\/mp4/);
  assert.match(res[0].tailFrame, /^data:image\/jpeg/);
});

const MP4_B64 = Buffer.concat([Buffer.from([0,0,0,24]), Buffer.from('ftypisom'), Buffer.alloc(32)]).toString('base64');
const WEBM_B64 = Buffer.concat([Buffer.from([0x1A,0x45,0xDF,0xA3]), Buffer.alloc(32)]).toString('base64');

test('导出校验：派活文本/http假素材/MIME对不上槽位拦截', () => {
  const fake = VS.validateGen({ gen: gen('seedance-2.0'), forExport: true,
    slots: VS.deriveSlots([inp('首帧','a',{ value: '「派活任务单」视频节点→其他 Muse' })]) });
  assert.ok(fake.errors.some(e => e.includes('不是媒体本体')));
  const http = VS.validateGen({ gen: gen('seedance-2.0'), forExport: true,
    slots: VS.deriveSlots([inp('参考图','a',{ value: 'https://example.com/x.jpg' })]) });
  assert.ok(http.errors.some(e => e.includes('http 链接不是本体')));
  const wrong = VS.validateGen({ gen: gen('seedance-2.0'), forExport: true,
    slots: VS.deriveSlots([inp('首帧','a',{ value: 'data:video/mp4;base64,' + MP4_B64 })]) });
  assert.ok(wrong.errors.some(e => e.includes('类型对不上槽位')));
  const ok = VS.validateGen({ gen: gen('seedance-2.0'), forExport: true,
    slots: VS.deriveSlots([inp('首帧','a')]) });
  assert.deepEqual(ok.errors, []);
});

test('冲突确认降级后落具体模式（Seedance混用/Muse尾帧降级）', () => {
  const s = VS.deriveSlots([inp('首帧','a'), inp('尾帧','b'), inp('参考图','c')]);
  const sd = VS.validateGen({ gen: gen('seedance-2.0'), slots: s });
  assert.equal(sd.mode, 'ref'); assert.ok(sd.degradations.length);
  const muse = VS.validateGen({ gen: gen('muse-video'),
    slots: VS.deriveSlots([inp('首帧','a'), inp('尾帧','b')]) });
  assert.equal(muse.mode, 'ref');
  assert.equal(muse.effective.refImages.length, 2); // 首帧#1 + 尾帧末位
  assert.equal(muse.effective.refImages[1].convertedFrom, '尾帧');
});

test('Seedance首帧与参考图编号顺延不撞车', () => {
  const g = gen('seedance-2.0');
  const s = VS.deriveSlots([inp('首帧','a'), inp('尾帧','b'),
    inp('参考图','c',{order:0}), inp('参考图','d',{order:1})]);
  const v = VS.validateGen({ gen: g, slots: s });
  const c = VS.convertPrompt({ gen: g, effective: v.effective });
  assert.match(c.text, /首帧=@图片1，尾帧=@图片2/);
  assert.match(c.text, /@图片3 只参考/);
  assert.match(c.text, /@图片4 只参考/);
});

test('Muse包assets命名ref1.jpg起且映射表齐全', () => {
  const g = gen('muse-video');
  const s = VS.deriveSlots([inp('首帧','a'), inp('参考图','c',{order:0})]);
  const v = VS.validateGen({ gen: g, slots: s, forExport: true });
  const pkg = VS.buildTaskPackage([{ node: { id: 'n1', title: '镜1' }, gen: g, validation: v,
    converted: VS.convertPrompt({ gen: g, effective: v.effective }), dependsOn: [] }], {});
  assert.deepEqual(pkg.jobs[0].ascii_ref_names, ['ref1.jpg', 'ref2.jpg']);
  assert.ok(pkg.files.some(f => f.path === 'assets/ref1.jpg'));
  assert.ok(pkg.files.some(f => f.path === 'assets/ref2.jpg'));
  assert.equal(pkg.jobs[0].ref_name_map.length, 2);
  assert.match(pkg.jobs[0].prompt, /ref1\.jpg/);
});

test('已通过上游不生成job，只进跳过清单', () => {
  const g = gen('h3-fl2va');
  const mk = (id, extra) => Object.assign({ node: { id, title: id }, gen: g,
    validation: VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a')]) }),
    converted: { text: 'x', notes: [] }, dependsOn: [] }, extra || {});
  const pkg = VS.buildTaskPackage([mk('up', { alreadyPassed: true }), mk('down')], {});
  assert.equal(pkg.jobs.length, 1); assert.equal(pkg.jobs[0].id, 'down');
  assert.ok(pkg.skipped.some(x => x.id === 'up' && x.reason.includes('不重跑')));
});

test('rev对override不盲、素材尾部变化可检出', () => {
  const g = gen('seedance-2.0');
  const s = VS.deriveSlots([inp('首帧','a')]);
  const v = VS.validateGen({ gen: g, slots: s });
  const base = { node: { id: 'n1', title: '镜1' }, gen: g, validation: v,
    converted: { text: '自动版', notes: [] }, dependsOn: [] };
  const rev1 = VS.buildTaskPackage([base], {}).jobs[0].canvas_rev;
  g.promptOverride['seedance-2.0'] = '人工版';
  const rev2 = VS.buildTaskPackage([base], {}).jobs[0].canvas_rev;
  assert.notEqual(rev1, rev2);
  const big = 'data:image/jpeg;base64,' + 'A'.repeat(400000);
  const s2 = VS.deriveSlots([inp('首帧','a',{ value: big })]);
  const r1 = VS.jobRev({ id: 'n1' }, g, VS.effectiveSlots(s2, g, 'i2v-first'), 'x');
  const s3 = VS.deriveSlots([inp('首帧','a',{ value: big.slice(0, -1) + 'B' })]);
  const r2 = VS.jobRev({ id: 'n1' }, g, VS.effectiveSlots(s3, g, 'i2v-first'), 'x');
  assert.notEqual(r1, r2);
});

test('机器预检：魔数/status=failed/时长比对', () => {
  const cap = VS.caps('seedance-2.0');
  const good = VS.machineCheckTake({ output: 'data:video/mp4;base64,' + MP4_B64,
    tailFrame: 'data:image/jpeg;base64,/9j/abc', expectedDuration: 5,
    machineCheck: { duration: 5.2 } }, cap);
  assert.equal(good.ok, true);
  const fake = VS.machineCheckTake({ output: 'data:video/mp4;base64,' + WEBM_B64,
    tailFrame: 'x' }, cap);
  assert.equal(fake.ok, false);
  assert.ok(fake.checks.some(c => c.name === '容器魔数' && c.ok === false));
  const failed = VS.machineCheckTake({ status: 'failed',
    output: 'data:video/mp4;base64,' + MP4_B64, tailFrame: 'x' }, cap);
  assert.equal(failed.ok, false);
  const durBad = VS.machineCheckTake({ output: 'data:video/mp4;base64,' + MP4_B64,
    tailFrame: 'x', expectedDuration: 5, machineCheck: { duration: 12 } }, cap);
  assert.equal(durBad.ok, false);
  const http = VS.machineCheckTake({ output: 'https://example.com/v.mp4', tailFrame: 'x' }, cap);
  assert.equal(http.ok, false);
});

test('回包deflate zip可解（DecompressionStream）', async () => {
  const { deflateRawSync } = await import('node:zlib');
  const files = [
    { path: 'results.json', text: JSON.stringify({ results: [{ id: 'n1', status: 'failed',
      output: 'outputs/n1.mp4', duration: 5 }] }) },
    { path: 'outputs/n1.mp4', bytes: Buffer.from(MP4_B64, 'base64') }];
  // 手工组 deflate zip（本地头+中央目录）
  const chunks = [], central = []; let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.path);
    const data = f.bytes ? Buffer.from(f.bytes) : Buffer.from(f.text);
    const comp = deflateRawSync(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(name.length, 26);
    chunks.push(head, name, comp);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += 30 + name.length + comp.length;
  }
  const cenSize = central.reduce((a, c) => a + c.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...chunks, ...central, end]);
  const res = await VS.parseResultsPackageAsync(new Uint8Array(zip));
  assert.equal(res[0].id, 'n1'); assert.equal(res[0].status, 'failed');
  assert.match(res[0].output, /^data:video\/mp4/);
  assert.equal(VS.machineCheckTake(res[0], VS.caps('seedance-2.0')).ok, false);
});

test('动作档注入：防果冻/防慢动作/打击感/锁定行进提示词', () => {
  const g = gen('seedance-2.0', { pace: 'combat', durationSec: 2 });
  const v = VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a')]) });
  const c = VS.convertPrompt({ gen: g, effective: v.effective, styleContract: '东方暗金写实' });
  for (const kw of ['正常速度', '禁止全程慢动作', '起势蓄力', '陡加速', '镜头轻震', '后滑半步',
    '蹬地拧腰胯', '踩实', '果冻', '命中帧对齐', '身份参考回基准图', '角色卡', '东方暗金写实', '打空气']) {
    assert.ok(c.text.includes(kw), '缺注入词: ' + kw);
  }
  const drama = gen('seedance-2.0', { pace: 'drama' });
  const cd = VS.convertPrompt({ gen: drama, effective: v.effective });
  assert.ok(!cd.text.includes('武打快切'));
  assert.ok(cd.text.includes('文戏舒缓'));
  // 命中慢镜开关默认关：pace=impact 但未开开关按武打档
  assert.equal(VS.paceOf({ pace: 'impact', impactSlowmo: false }).id, 'combat');
  assert.equal(VS.paceOf({ pace: 'impact', impactSlowmo: true }).id, 'impact');
});

test('题材门控与空词黑名单警告', () => {
  const g = gen('seedance-2.0', { pace: 'drama' });
  g.promptSrc.scene = '主角挥剑劈砍，踢飞对手，高质量电影感流畅打斗';
  const v = VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a')]) });
  assert.ok(v.warnings.some(w => w.includes('武打快切')));
  assert.ok(v.warnings.some(w => w.includes('空词黑名单')));
  assert.equal(VS.suggestPace('挥剑劈砍格挡', 'story'), 'combat');
  assert.equal(VS.suggestPace('挥剑劈砍格挡', 'art'), 'drama');
});

test('拆镜四格+轴线传递+时长估算+不整句复读', () => {
  const shots = VS.planShots('悟空跃过南天门，金箍棒横扫震退天兵，稳落石门中轴收势',
    { count: 3, pace: 'combat', track: 'story' });
  assert.equal(shots.length, 3);
  for (const sh of shots) {
    assert.ok(sh.start_pose && sh.accelerate && sh.impact && sh.end_pose && sh.receiver_reaction);
    assert.equal(sh.motion_direction, '左→右（跨镜不变，不越轴）');
    assert.ok(sh.durationSec >= 1.5 && sh.durationSec <= 2.5);
  }
  assert.ok(!shots[0].desc.includes('稳落石门')); // 按节拍拆，不复读整句
  assert.equal(VS.estimateShotDuration({ pace: 'combat', beats: 2, burst: true }), 1.2);
  assert.ok(VS.estimateShotDuration({ pace: 'drama', beats: 2, dialogueLines: 2 }) >= 4);
  assert.equal(VS.ACCEPT_CHECKLIST.length, 8);
});

test('打戏全家桶补齐：流派/钩子/特效分层/压力接力/场景DNA/状态交接', () => {
  assert.equal(VS.detectFightStyle('悟空金箍棒横扫天兵').name, '仙侠法术');
  assert.equal(VS.detectFightStyle('挥剑格挡').name, '刀剑兵器');
  assert.equal(VS.isCrowdFight('一人围攻三人'), true);
  const g = gen('seedance-2.0', { pace: 'combat' });
  g.promptSrc.scene = '主角被三人围攻，挥剑格挡后放出大招击退众人';
  const v = VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a')]) });
  const c = VS.convertPrompt({ gen: g, effective: v.effective });
  assert.match(c.text, /开场0\.5秒/); assert.match(c.text, /特效5层/);
  assert.match(c.text, /压力接力/); assert.match(c.text, /场景DNA/);
  assert.match(c.text, /尾帧交接/); assert.match(c.text, /命中中景保接触点/);
  const shots = VS.planShots('悟空金箍棒横扫天兵，震退前排，稳落中轴收势',
    { count: 3, pace: 'combat', track: 'story' });
  assert.equal(shots[0].fight_style, '仙侠法术');
  assert.match(shots[0].hook, /开场钩子/);
  assert.match(shots[0].trajectory, /轨迹/);
  assert.match(shots[0].desc, /场景DNA/);
  // 文戏不套打戏注入
  const gd = gen('seedance-2.0', { pace: 'drama' });
  gd.promptSrc.scene = '女主推门看雨';
  const vd = VS.validateGen({ gen: gd, slots: VS.deriveSlots([inp('首帧','a')]) });
  assert.ok(!VS.convertPrompt({ gen: gd, effective: vd.effective }).text.includes('打戏导演'));
});

test('赵子龙参考片补缺：氛围层/锚点物/眼部钩子/坐骑冲阵，条件注入不加长普通打戏', () => {
  const g = gen('seedance-2.0', { pace: 'combat' });
  g.promptSrc.scene = '雨夜火海长坂坡，赵子龙怀抱红襁褓阿斗，骑白马持长枪冲阵，一对多横扫敌兵';
  const v = VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a')]) });
  const c = VS.convertPrompt({ gen: g, effective: v.effective });
  assert.match(c.text, /眼部或武器特写/);
  assert.match(c.text, /战场氛围层持续运动/);
  assert.match(c.text, /锚点物贯穿：怀中物全程不丢、不换位、不换手/);
  assert.match(c.text, /坐骑冲阵：马步与骑手起伏同节奏/);
  const shots = VS.planShots(g.promptSrc.scene, { count: 3, pace: 'combat', track: 'story' });
  assert.match(shots[0].hook, /眼部或武器特写/);
  assert.ok(shots[0].atmosphere_rule && shots[0].anchor_rule && shots[0].mount_rule);
  assert.match(shots[0].desc, /锚点物贯穿/);
  // 普通打戏无关键词不注入三条，避免提示词稀释
  const g2 = gen('seedance-2.0', { pace: 'combat' });
  g2.promptSrc.scene = '主角挥剑格挡，横扫震退对手';
  const v2 = VS.validateGen({ gen: g2, slots: VS.deriveSlots([inp('首帧','a')]) });
  const t2 = VS.convertPrompt({ gen: g2, effective: v2.effective }).text;
  assert.ok(!t2.includes('战场氛围层') && !t2.includes('锚点物贯穿') && !t2.includes('坐骑冲阵'));
});

test('水墨叙事快剪（梁祝式）：一生压缩意象蒙太奇，与武打快切分开，默认不强制', () => {
  const g = gen('seedance-2.0', { pace: 'normal' });
  g.promptSrc.scene = '红盖头下新娘静坐，烛光摇曳';
  g.promptSrc.styleFrag = VS.INK_FRAG;
  const v = VS.validateGen({ gen: g, slots: VS.deriveSlots([inp('首帧','a')]) });
  const c = VS.convertPrompt({ gen: g, effective: v.effective });
  assert.match(c.text, /【水墨叙事快剪】/); assert.match(c.text, /意象蒙太奇/);
  assert.match(c.text, /朱红/); assert.match(c.text, /音乐节拍切镜/);
  assert.match(c.text, /结束在完成态/); assert.ok(!c.text.includes('打戏导演'));
  // 水墨不是武打流派：打戏识别不被水墨劫持
  assert.equal(VS.detectFightStyle('水墨剑客挥剑横斩').name, '刀剑兵器');
  const shots = VS.planShots('水墨叙事：红盖头静坐，铜镜微笑，竹林追逐，朱门紧闭，化蝶远去',
    { count: 5, pace: 'normal', track: 'story' });
  assert.equal(shots[0].ink, true); assert.match(shots[0].desc, /水墨叙事快剪/);
  // 没选水墨不注入
  const g2 = gen('seedance-2.0', { pace: 'normal' });
  g2.promptSrc.scene = '新娘静坐';
  const v2 = VS.validateGen({ gen: g2, slots: VS.deriveSlots([inp('首帧','a')]) });
  assert.ok(!VS.convertPrompt({ gen: g2, effective: v2.effective }).text.includes('水墨叙事快剪'));
  // 铺画布口径导出长度收紧：打戏全注入仍 <900 字且四格只出现一次
  const sh = VS.planShots('悟空跃过南天门，金箍棒横扫震退三名天兵，稳落石门中轴收势',
    { count: 3, pace: 'combat', track: 'story' })[0];
  const g3 = gen('h3-fl2va', { pace: 'combat', durationSec: sh.durationSec });
  g3.promptSrc.scene = sh.beat;
  g3.promptSrc.beats = [sh.start_pose, sh.accelerate, sh.impact, sh.receiver_reaction, sh.end_pose].join('；');
  g3.promptSrc.limits = '轴线左→右；一镜一个主动作；' + sh.crowd_rule;
  const v3 = VS.validateGen({ gen: g3, slots: VS.deriveSlots([]) });
  const t3 = VS.convertPrompt({ gen: g3, effective: v3.effective, styleContract: '东方暗金写实电影' }).text;
  assert.ok(t3.length < 900, '导出字数 ' + t3.length);
  assert.equal(t3.split('压低重心').length - 1, 1);
  assert.match(t3, /打戏导演/); assert.match(t3, /压力接力/);
});

test('视频规范↔画布对应表：每条有落点、来源指向规范空间', () => {
  assert.equal(VS.SPEC_META.spaceSlug, 'shi-pin-gui-fan');
  assert.match(VS.SPEC_META.version, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(VS.SPEC_MAP.length >= 12);
  for (const r of VS.SPEC_MAP) {
    assert.ok(r.group && r.name && r.canvas && r.status, JSON.stringify(r));
  }
  const names = VS.SPEC_MAP.map(r => r.name).join(' ');
  for (const k of ['防果冻', '慢动作', '打击感', '首尾帧验收门', '水墨', '验收清单']) assert.ok(names.includes(k), k);
  // 待做项必须明说，不许假装已落地
  const todo = VS.SPEC_MAP.filter(r => r.status.startsWith('待做'));
  assert.ok(todo.some(r => r.name.includes('轨迹图')));
});
