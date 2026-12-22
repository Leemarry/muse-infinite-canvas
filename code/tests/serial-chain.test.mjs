// 规范↔画布全链串行验证（2026-12-22 Nathan：串不起来没意义）
// 链：找Skill→写进规范(SPEC_MAP)→同步画布默认(注入/预设)→导演助手拆镜(planShots)
// →铺节点(首尾帧/参考/风格)→导出任务包→mock生成回包→机器预检/验收打回
// →尾帧接力(depends_on/use_upstream_tail/下游锁定)→合成入口→结果回写规范状态
// 水墨叙事 + 打戏各走一遍。真模型生成未测，不宣称。
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
const sandbox = { module: { exports: {} }, console, TextEncoder, TextDecoder, Buffer, atob, btoa, Blob, Response, DecompressionStream };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL('../src/video-spec.js', import.meta.url), 'utf8'), sandbox);
const VS = sandbox.module.exports;
const appJs = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const MP4 = 'data:video/mp4;base64,' + Buffer.from([0,0,0,24,0x66,0x74,0x79,0x70,0x69,0x73,0x6f,0x6d,0,0,0,0]).toString('base64');
const inp = (role, id, extra) => Object.assign(
  { edgeId: 'e' + id, fromId: id, fromTitle: id, role, hasOutput: true, value: JPG }, extra || {});

function prep(node, gen, inputs, extra) {
  const slots = VS.deriveSlots(inputs);
  const validation = VS.validateGen({ gen, slots, forExport: true,
    lockedBy: extra && extra.lockedBy || null });
  const converted = VS.convertPrompt({ gen, effective: validation.effective });
  return Object.assign({ node, gen, validation, converted }, extra || {});
}

test('链1-2 规范在册：SPEC_MAP 含水墨/打戏/验收，指向规范空间', () => {
  assert.equal(VS.SPEC_META.spaceSlug, 'shi-pin-gui-fan');
  const names = VS.SPEC_MAP.map(x => x.name).join(' ');
  for (const k of ['水墨', '流派', '特效分层', '压力接力', '验收清单', '验收门', '防果冻'])
    assert.match(names, new RegExp(k), '规范缺 ' + k);
  for (const x of VS.SPEC_MAP) assert.ok(x.canvas && x.status, x.name + ' 无画布落点/状态');
});

test('链3-4 水墨：拆镜识别水墨→节点注入→任务包带首尾帧本体', () => {
  const shots = VS.planShots('国风水墨叙事快剪，梁祝一生：红盖头新娘静坐。铜镜前整理幞头。竹林轻跃追逐。朱门紧闭。化蝶飞向群山', { count: 3 });
  assert.equal(shots.length, 3);
  assert.ok(shots.every(s => s.ink), '水墨镜未标注');
  assert.match(shots[0].desc, /意象转场/);
  const gen = VS.migrateGen({ model: 'h3-fl2va', durationSec: 10,
    promptSrc: Object.assign(VS.emptyPromptSrc(shots[0].desc), { styleFrag: VS.INK_FRAG }) },
    { type: 'video', prompt: shots[0].desc }, '4:3');
  const p = prep({ id: 'ink1', title: '水墨镜1' }, gen, [inp('首帧', 'f1'), inp('尾帧', 'f2')]);
  assert.deepEqual(p.validation.errors, []);
  assert.equal(p.validation.mode, 'fl2v');
  const pkg = VS.buildTaskPackage([p], { project: '梁祝', episode: '串行验证' });
  assert.equal(pkg.jobs.length, 1);
  assert.ok(pkg.jobs[0].first_frame && pkg.jobs[0].last_frame, '首尾帧未进任务包');
  assert.ok(pkg.files.some(f => f.path.startsWith('assets/') && f.dataUrl === JPG), '素材本体未进包');
  assert.match(pkg.jobs[0].prompt, /水墨|意象/);
});

test('链3-4 打戏：拆镜钩子/特效/压力/交接→注入不重复→参考图上限拦截', () => {
  const shots = VS.planShots('仙侠剑客一对多被围攻，拔剑横扫震退众人，大招剑气爆发清场', { pace: 'combat', count: 3 });
  assert.match(shots[0].hook, /0\.5秒/);
  assert.ok(shots.some(s => s.vfx), '无特效分层');
  assert.ok(shots.some(s => s.crowd_rule), '无压力接力');
  assert.ok(shots.some(s => s.state_handoff), '无状态交接');
  const gen = VS.migrateGen({ model: 'h3-ref2va', durationSec: 5, pace: 'combat',
    promptSrc: VS.emptyPromptSrc(shots[0].desc) }, { type: 'video', prompt: shots[0].desc }, '16:9');
  const refs = Array.from({ length: 10 }, (_, i) => inp('参考图', 'r' + i));
  const over = VS.validateGen({ gen, slots: VS.deriveSlots(refs), forExport: true });
  assert.ok(over.errors.length || over.degradations.length, '参考图超9未拦截/降级');
  const p = prep({ id: 'fight1', title: '打戏镜1' }, gen, refs.slice(0, 2));
  assert.deepEqual(p.validation.errors, []);
  const pkg = VS.buildTaskPackage([p], {});
  assert.match(pkg.jobs[0].prompt, /命中|接触/);
  assert.ok(pkg.jobs[0].prompt.length < 1600, '打戏提示词过长 ' + pkg.jobs[0].prompt.length);
});

test('链5-7 尾帧接力：下游 depends_on+use_upstream_tail，未通过锁定，已通过不重跑', () => {
  const mk = (id, title) => {
    const gen = VS.migrateGen({ model: 'h3-fl2va', durationSec: 5,
      promptSrc: VS.emptyPromptSrc(title + '动作') }, { type: 'video', prompt: title }, '16:9');
    return prep({ id, title }, gen, [inp('首帧', id + 'f')]);
  };
  const up = mk('s1', '镜1'), down = mk('s2', '镜2');
  down.dependsOn = ['s1']; down.useUpstreamTail = true;
  const pkg = VS.buildTaskPackage([up, down], {});
  const dj = pkg.jobs.find(j => j.id === 's2');
  assert.deepEqual(dj.depends_on, ['s1']);
  assert.equal(dj.use_upstream_tail, true);
  // 未通过：下游校验带 lockedBy 必须报错/锁定，不许抢跑导出
  const locked = prep({ id: 's2', title: '镜2' }, down.gen, [inp('首帧', 's2f')], { lockedBy: '镜1' });
  assert.ok(!locked.validation.ok || locked.validation.errors.length, '下游未锁定');
  // 已通过上游不重跑
  const passed = mk('s1', '镜1'); passed.alreadyPassed = true;
  const pkg2 = VS.buildTaskPackage([passed, down], {});
  assert.ok(!pkg2.jobs.some(j => j.id === 's1'), '已通过上游被重跑');
  assert.ok(pkg2.skipped.some(s => s.id === 's1'));
});

test('链6-8 mock回包→机器预检→打回分类→合成入口→经验回写', () => {
  const results = { results: [
    { id: 's1', status: 'review', output: MP4, tail_frame: JPG, duration: 5 },
    { id: 's2', status: 'failed', output: MP4, duration: 5 },
    { id: 's3', status: 'review', output: 'data:video/mp4;base64,aGVsbG8=', duration: 5 }
  ]};
  const zip = VS.zipStore([{ path: 'results.json', text: JSON.stringify(results) }]);
  const parsed = VS.parseResultsPackage(zip, 'results.zip');
  assert.equal(parsed.length, 3);
  const cap = VS.caps('h3-fl2va');
  assert.equal(VS.machineCheckTake({ ...parsed[0], expectedDuration: 5 }, cap).ok, true, '好回包预检应过');
  assert.equal(VS.machineCheckTake(parsed[1], cap).ok, false, 'failed 应打回');
  assert.equal(VS.machineCheckTake(parsed[2], cap).ok, false, '假 mp4 应打回');
  for (const k of ['jelly', 'slowmo', 'noimpact']) assert.ok(VS.REJECT_CATS[k], '打回分类缺 ' + k);
  assert.equal(VS.ACCEPT_CHECKLIST.length, 8);
  // 合成 + 经验回写 + 下游过期：app.js 必须有真入口（不是只有规范文字）
  for (const k of ['composeSegments', 'markDownstreamStale', 'state.lessons.unshift', 'SPEC_MAP'])
    assert.ok(appJs.includes(k), 'app.js 缺 ' + k);
});
