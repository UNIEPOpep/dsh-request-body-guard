import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuard } from './core.js';
import { analyze } from './policy.js';

const MiB = 1048576;
const copy = value => structuredClone(value);
function frozen(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}
function stateWithImages(count = 8, bytes = 3, sameSeq = false) {
  const images = Array.from({ length: count }, (_, i) => ({
    seq: sameSeq ? 10 : i + 10,
    index: sameSeq ? i : 0,
    bytes,
    attachmentId: `attachment-${i}`,
  }));
  const blocks = images.map(image => ({
    type: 'image', attachment: { bytes, attachmentId: image.attachmentId },
  }));
  const messages = sameSeq
    ? [{ role: 'user', content: blocks }]
    : blocks.map(block => ({ role: 'user', content: [block] }));
  return { generation: 1, capturedThroughSeq: 10, images, messages };
}
function fixture({ state = stateWithImages(), config = { imageMiB: 24 / MiB } } = {}) {
  const calls = { snapshots: 0, maintain: 0, append: [], flush: 0 };
  const controls = { now: 1000, idle: true };
  const agent = { id: 'session-a', session: { id: 'surface-a' } };
  const deps = {
    config,
    snapshot: async () => {
      calls.snapshots++;
      if (controls.snapshotHook) await controls.snapshotHook(calls.snapshots);
      return copy(state);
    },
    maintain: async (owner, fn) => {
      assert.equal(owner, agent);
      calls.maintain++;
      if (controls.maintainHook) await controls.maintainHook();
      return fn(controls.maintenanceSignal);
    },
    append: (session, targets) => {
      assert.equal(session, agent.session);
      if (controls.appendError) throw controls.appendError;
      calls.append.push(copy(targets));
      return { seq: 501 };
    },
    flush: async session => {
      assert.equal(session, agent.session);
      calls.flush++;
      if (controls.flushHook) await controls.flushHook(calls.flush);
    },
    isIdle: () => controls.idle,
    now: () => controls.now,
  };
  return { guard: createGuard(deps), agent, state, config, calls, controls };
}

// 所有验证均从公开方法/返回报告观察，不依赖闭包内 Map 的实现。
test('observe 接受冻结 generate options，计算 tools/system 字节但不保存正文或修改输入', async () => {
  const f = fixture();
  const options = frozen({
    sessionId: f.agent.id, provider: 'mock', model: 'test-model',
    messages: [{ role: 'user', content: [{ type: 'text', text: '私有正文🚍' }] }],
    system: '私有系统提示',
    tools: [{ name: 'mock', parameters: { description: '私有工具描述', enum: ['公交🚍'] } }],
    maxTokens: 100, temperature: 0.5,
  });
  const before = copy(options);
  const report = f.guard.observe(options);
  const expectedEnvelope = Buffer.byteLength(JSON.stringify({
    system: options.system, tools: options.tools, model: options.model,
    temperature: options.temperature, maxTokens: options.maxTokens,
  }));
  assert.equal(report.envelopeEstimateBytes, expectedEnvelope);
  assert.equal(report.totalEstimateBytes,
    analyze(options.messages).totalEstimateBytes + expectedEnvelope);
  assert.equal(report.measurement, 'estimate-not-wire-bytes');
  assert.equal(report.scope, 'assembled-generate-options');
  assert.deepEqual(options, before);
  assert.equal(f.calls.snapshots, 0);
  assert.deepEqual(f.calls.append, []);
  const serialized = JSON.stringify(report);
  for (const text of ['私有正文', '私有系统提示', '私有工具描述']) {
    assert.equal(serialized.includes(text), false);
  }
  report.totalEstimateBytes = 0;
  const check = await f.guard.check(f.agent);
  assert.ok(check.lastRequest.totalEstimateBytes > 0);
  check.lastRequest.model = 'changed';
  assert.equal((await f.guard.check(f.agent)).lastRequest.model, 'test-model');
});

test('observe 包含工具时单独触发总预算，check 区分当前消息与最近请求范围', async () => {
  const f = fixture({ state: stateWithImages(0), config: { totalMiB: 100 / MiB } });
  const observed = f.guard.observe({ sessionId: f.agent.id, messages: [],
    tools: [{ description: '工具'.repeat(100) }] });
  assert.equal(observed.overTotal, true);
  const check = await f.guard.check(f.agent);
  assert.equal(check.overTotal, false);
  assert.equal(check.lastRequest.overTotal, true);
  assert.equal(check.scope, 'current-surface-without-next-request-system-and-tools');
  assert.equal(check.measurement, 'estimate-not-wire-bytes');
});

test('普通预览只选满足图片预算的最少旧图，保护五图且没有维护副作用', async () => {
  const f = fixture();
  const before = copy(f.state);
  const p = await f.guard.preview(f.agent, false);
  assert.equal(p.selectedCount, 2);
  assert.equal(p.keptCount, 6);
  assert.equal(p.estimatedFreedBytes, 8);
  assert.equal(p.remainingImageBudgetExceeded, false);
  assert.deepEqual(p.targets, [
    { seq: 10, imageIndexes: [0] }, { seq: 11, imageIndexes: [0] },
  ]);
  assert.equal(typeof p.token, 'string');
  assert.equal(f.calls.maintain, 0);
  assert.equal(f.calls.flush, 0);
  assert.deepEqual(f.calls.append, []);
  assert.deepEqual(f.state, before);
});

test('只有语义总量超预算时也预览最少旧图', async () => {
  const state = stateWithImages(8, 300);
  const total = analyze(state.messages).totalEstimateBytes;
  const f = fixture({ state, config: { totalMiB: (total - 401) / MiB } });
  const p = await f.guard.preview(f.agent, false);
  assert.equal(p.selectedCount, 2);
  assert.equal(p.keptCount, 6);
  assert.equal(p.estimatedFreedBytes, 800);
  assert.equal(p.totalBudgetMayRemainExceeded, false);
});

test('总量分支在图片数量本已超过24时不会构造 keepRecent>maxImages 的预算', async () => {
  const state = stateWithImages(30, 300);
  const total = analyze(state.messages).totalEstimateBytes;
  const f = fixture({ state, config: { totalMiB: (total - 2401) / MiB } });
  const p = await f.guard.preview(f.agent, false);
  assert.equal(p.selectedCount, 7);
  assert.equal(p.keptCount, 23);
  assert.equal(p.remainingImageBudgetExceeded, false);
  assert.equal(p.totalBudgetMayRemainExceeded, false);
});

test('aggressive 仅选全部早期图；同seq图片聚合卸载目标', async () => {
  const f = fixture({ state: stateWithImages(8, 3, true), config: {} });
  const ordinary = await f.guard.preview(f.agent, false);
  assert.equal(ordinary.token, null);
  const p = await f.guard.preview(f.agent, true);
  assert.equal(p.selectedCount, 3);
  assert.equal(p.keptCount, 5);
  assert.deepEqual(p.targets, [{ seq: 10, imageIndexes: [0, 1, 2] }]);
  const applied = await f.guard.apply(f.agent, p.token);
  assert.equal(applied.status, 'completed');
  assert.equal(applied.eventSeq, 501);
  assert.equal(applied.offloadedCount, 3);
  assert.equal(applied.keptCount, 5);
  assert.equal(applied.originalAttachmentsPreserved, true);
  assert.deepEqual(f.calls.append, [[{ seq: 10, imageIndexes: [0, 1, 2] }]]);
  assert.equal(f.calls.flush, 2);
});

test('保护图自身超限时只卸早期图并报告图片预算仍超限', async () => {
  const f = fixture({ config: { imageMiB: 1 / MiB } });
  const p = await f.guard.preview(f.agent, false);
  assert.equal(p.selectedCount, 3);
  assert.equal(p.keptCount, 5);
  assert.equal(p.remainingImageBudgetExceeded, true);
});

test('纯文本超限只报告不足，不生成可执行令牌也不裁文本', async () => {
  const state = { generation: 1, images: [], messages: [{ role: 'user',
    content: [{ type: 'text', text: '超限正文'.repeat(100) }] }] };
  const f = fixture({ state, config: { totalMiB: 1 / MiB } });
  const before = copy(state);
  const p = await f.guard.preview(f.agent, false);
  assert.equal(p.token, null);
  assert.equal(p.selectedCount, 0);
  assert.equal(p.totalBudgetMayRemainExceeded, true);
  assert.deepEqual(state, before);
  assert.deepEqual(f.calls.append, []);
});

test('跨会话不能使用预览令牌，原会话仍可正常执行', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  await assert.rejects(f.guard.apply({ id: 'session-b', session: {} }, p.token), /其他会话/);
  assert.equal(f.calls.maintain, 0);
  assert.equal((await f.guard.apply(f.agent, p.token)).status, 'completed');
});

test('预览令牌在到期边界失效，失效不执行维护或append', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  f.controls.now = Date.parse(p.expiresAt);
  await assert.rejects(f.guard.apply(f.agent, p.token), /已过期/);
  assert.equal(f.calls.maintain, 0);
  assert.deepEqual(f.calls.append, []);
});

for (const change of ['messages', 'config', 'generation', 'images']) {
  test(`${change} 变化使预览 stale，不能卸载旧计划`, async () => {
    const f = fixture();
    const p = await f.guard.preview(f.agent, false);
    if (change === 'messages') f.state.messages.push({ role: 'user', content: '新消息' });
    if (change === 'config') f.config.totalMiB = 9;
    if (change === 'generation') f.state.generation++;
    if (change === 'images') f.state.images[0].attachmentId = 'replacement';
    await assert.rejects(f.guard.apply(f.agent, p.token), /已变化/);
    assert.equal(f.calls.flush, 0);
    assert.deepEqual(f.calls.append, []);
  });
}

test('预flush让出执行后上下文变化再次校验，禁止追加', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  f.controls.flushHook = async () => { f.state.messages.push({ role: 'user', content: '新消息' }); };
  await assert.rejects(f.guard.apply(f.agent, p.token), /上下文已变化/);
  assert.equal(f.calls.flush, 1);
  assert.deepEqual(f.calls.append, []);
});

test('预先取消的check/preview/apply不读消息或执行维护', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  const controller = new AbortController();
  controller.abort();
  const readsBefore = f.calls.snapshots;
  await assert.rejects(f.guard.check(f.agent, controller.signal), /取消/);
  await assert.rejects(f.guard.preview(f.agent, false, controller.signal), /取消/);
  await assert.rejects(f.guard.apply(f.agent, p.token, controller.signal), /取消/);
  assert.equal(f.calls.snapshots, readsBefore);
  assert.equal(f.calls.maintain, 0);
  assert.deepEqual(f.calls.append, []);
});

test('维护信号取消以及预flush中取消均阻止append', async () => {
  for (const phase of ['maintenance', 'flush']) {
    const f = fixture();
    const p = await f.guard.preview(f.agent, false);
    const controller = new AbortController();
    if (phase === 'maintenance') {
      controller.abort();
      f.controls.maintenanceSignal = controller.signal;
    } else {
      f.controls.flushHook = async () => controller.abort();
    }
    await assert.rejects(f.guard.apply(f.agent, p.token, phase === 'flush'
      ? controller.signal : undefined), /取消/);
    assert.deepEqual(f.calls.append, []);
  }
});

test('busy会话允许只读preview，但拒绝apply，维护锁内再次busy也拒绝', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  f.controls.idle = false;
  const busyPreview = await f.guard.preview(f.agent, false);
  assert.equal(busyPreview.selectedCount, p.selectedCount);
  assert.deepEqual(f.calls.append, []);
  await assert.rejects(f.guard.apply(f.agent, p.token), /正在运行/);
  assert.equal(f.calls.maintain, 0);
  f.controls.idle = true;
  f.controls.maintainHook = async () => { f.controls.idle = false; };
  await assert.rejects(f.guard.apply(f.agent, p.token), /正在运行/);
  assert.deepEqual(f.calls.append, []);
});

test('首次flush失败不append；修复保存后原预览仍可执行', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  f.controls.flushHook = async () => { throw new Error('preflush failed'); };
  await assert.rejects(f.guard.apply(f.agent, p.token), /preflush failed/);
  assert.deepEqual(f.calls.append, []);
  f.controls.flushHook = undefined;
  assert.equal((await f.guard.apply(f.agent, p.token)).status, 'completed');
  assert.equal(f.calls.append.length, 1);
});

test('append后flush失败明确报告已应用但未持久化，重复令牌不重做', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  f.controls.flushHook = async count => { if (count === 2) throw new Error('save failed'); };
  const result = await f.guard.apply(f.agent, p.token);
  assert.equal(result.status, 'applied-persistence-failed');
  assert.equal(result.eventSeq, 501);
  assert.equal(result.offloadedCount, 2);
  assert.match(result.message, /不要重复提交/);
  assert.equal(result.originalAttachmentsPreserved, true);
  await assert.rejects(f.guard.apply(f.agent, p.token), /已使用/);
  assert.equal(f.calls.append.length, 1);
  assert.equal(f.calls.maintain, 1);
});

test('成功执行的令牌只能用一次', async () => {
  const f = fixture();
  const p = await f.guard.preview(f.agent, false);
  await f.guard.apply(f.agent, p.token);
  await assert.rejects(f.guard.apply(f.agent, p.token), /已使用/);
  assert.equal(f.calls.append.length, 1);
  assert.equal(f.calls.flush, 2);
});

test('dispose释放已缓存报告与确认令牌', async () => {
  const f = fixture();
  f.guard.observe({ sessionId: f.agent.id, messages: [] });
  const p = await f.guard.preview(f.agent, false);
  f.guard.dispose();
  assert.equal((await f.guard.check(f.agent)).lastRequest, null);
  await assert.rejects(f.guard.apply(f.agent, p.token), /确认码无效/);
  assert.deepEqual(f.calls.append, []);
});

test('报告与预览缓存有界，通过公开行为验证旧条目淘汰', async () => {
  const f = fixture();
  for (let i = 0; i < 140; i++) {
    f.guard.observe({ sessionId: `session-${i}`, messages: [] });
  }
  assert.equal((await f.guard.check({ ...f.agent, id: 'session-0' })).lastRequest, null);
  assert.ok((await f.guard.check({ ...f.agent, id: 'session-139' })).lastRequest);
  const first = await f.guard.preview(f.agent, false);
  let last;
  for (let i = 0; i < 140; i++) last = await f.guard.preview(f.agent, false);
  await assert.rejects(f.guard.apply(f.agent, first.token), /确认码无效/);
  assert.equal((await f.guard.apply(f.agent, last.token)).status, 'completed');
  assert.equal(f.calls.append.length, 1);
});
