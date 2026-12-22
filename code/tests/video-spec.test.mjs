// 批次0-4 纯逻辑单测：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
const sandbox = { module: { exports: {} }, console, TextEncoder, TextDecoder, Buffer, atob, btoa };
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
test('首尾帧+全参考冲突降级不静默', () => {
  const s = VS.deriveSlots([inp('首帧','a'), inp('尾帧','b'), inp('参考图','c')]);
  const v = VS.validateGen({ gen: gen('h3-fl2va'), slots: s });
  assert.equal(v.conflict, true);
  assert.ok(v.degradations.some(d => d.code === 'fl-ref-conflict'));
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
