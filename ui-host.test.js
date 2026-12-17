import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 独立进程内运行；真实Schemastery依赖由Host安装验证。
const schema = new Proxy(function () {}, { get: () => schema, apply: () => schema });
globalThis.__guardUiSchema = schema;
let source = await readFile(new URL('./index.js', import.meta.url), 'utf8');
source = source.replace("import z from '@deepseek-ai/schemastery';", 'const z = globalThis.__guardUiSchema;');
source = source.replace("'./core.js'", JSON.stringify(new URL('./core.js', import.meta.url).href));
source = source.replace("'./policy.js'", JSON.stringify(new URL('./policy.js', import.meta.url).href));
const { apply } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
delete globalThis.__guardUiSchema;
const signal = () => new AbortController().signal;

function harness(overrides = {}) {
  const commands = new Map(), tools = new Map(), cleanups = [];
  const states = new Map();
  let appended = 0, maintained = 0;
  const agents = ['caller', 'target'].map((id, n) => {
    const content = [1, 2, 3].map(i => ({ type: 'image', attachment: { attachmentId: `${id}-${i}`, bytes: 100 } }));
    states.set(id, [{ seq: 10, type: 'user/message', data: { role: 'user', content } }]);
    const session = { id, surface: { nodes: [10], contentGeneration: 0, replaceGeneration: 0 },
      deriveEventMessage: event => event.data,
      append(type, data) {
        assert.equal(type, 'image/offload'); appended++;
        for (const target of data.targets) for (const index of target.imageIndexes) content[index] = { ...content[index], offloaded: true };
        session.surface.contentGeneration++;
        return { seq: 20 };
      } };
    const agent = { id, session, status: n ? 'running' : 'idle',
      async runMaintenance(task) { maintained++; if (agent.status === 'running') throw new Error('agent already has active work'); return task(signal()); } };
    return agent;
  });
  const ctx = {
    fiber: { entry: 'guard-entry' }, get: name => name === 'sessionTitle' ? { get: session => session.id === 'caller' ? { title: '当前会话' } : undefined } : undefined,
    agents: { list: () => [...agents], get: id => agents.find(agent => agent.id === id),
      turnBoundaryOf: session => ({ openTurnStartSeq: agents.find(agent => agent.session === session).status === 'running' ? 1 : null }) },
    sessions: { flush: async () => true },
    sessionQuery: { readSurface: async id => ({ events: states.get(id) }) },
    commands: { register(def) { commands.set(def.name, def); return () => commands.delete(def.name); } },
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } },
    on: () => () => {}, effect(generator) { for (const cleanup of generator()) cleanups.push(cleanup); },
  };
  apply(ctx, { enabled: true, mode: 'observe', totalMiB: 8, imageMiB: 5, maxImages: 2, keepRecent: 1, providers: [], ...overrides });
  const h = { ctx, agents, states, commands, tools,
    get appended() { return appended; }, get maintained() { return maintained; },
    async call(request, caller = agents[0], callSignal = signal()) {
      const result = await commands.get('body-panel').handler({ agent: caller, rawInput: typeof request === 'string' ? request : JSON.stringify(request), signal: callSignal });
      return { result, body: JSON.parse(result.text) };
    }, async close() { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); } };
  return h;
}

test('UI list only exposes live ids, titles and busy state without message content', async () => {
  const h = harness();
  assert.equal(h.commands.get('body-panel').recordInput, false);
  const { body } = await h.call({ action: 'list' }, h.agents[1]);
  assert.deepEqual(body, { ok: true, data: [
    { id: 'caller', title: '当前会话', busy: false }, { id: 'target', title: 'target', busy: true },
  ] });
  assert.deepEqual([...h.tools.keys()], ['request_body_check']);
  await h.close();
});

test('UI checks and previews a busy target through a busy caller without maintenance or mutation', async () => {
  const h = harness();
  const check = await h.call({ action: 'check', sessionId: 'target' }, h.agents[1]);
  assert.equal(check.body.ok, true); assert.equal(check.body.data.sessionId, 'target');
  assert.equal(check.body.data.retainedImages, 3);
  const preview = await h.call({ action: 'preview', sessionId: 'target', aggressive: true }, h.agents[1]);
  assert.equal(preview.body.ok, true); assert.equal(preview.body.data.selectedCount, 2);
  assert.match(preview.body.data.token, /^[a-f0-9]{32}$/);
  assert.equal(h.maintained, 0); assert.equal(h.appended, 0);
  await h.close();
});

test('UI defaults target to caller and refuses missing or offline target', async () => {
  const h = harness();
  assert.equal((await h.call({ action: 'check' })).body.data.sessionId, 'caller');
  assert.match((await h.call({ action: 'check', sessionId: 'offline' })).body.error, /不在线/);
  assert.match((await h.call({ action: 'apply' })).body.error, /确认码/);
  await h.close();
});

test('UI rejects malformed and unknown request fields as JSON errors', async () => {
  const h = harness();
  for (const request of ['{', 'null', '[]', { action: 'other' }, { action: 'list', hidden: true },
    { action: 'check', sessionId: '' }, { action: 'preview', aggressive: 1 }, { action: 'apply', token: 'bad' }]) {
    const { result, body } = await h.call(request);
    assert.equal(result.kind, 'error'); assert.equal(body.ok, false); assert.equal(typeof body.error, 'string');
  }
  await h.close();
});

test('UI apply uses maintenance, native projection, and a one-use session-bound token', async () => {
  const h = harness();
  const preview = (await h.call({ action: 'preview', aggressive: true })).body.data;
  const wrong = await h.call({ action: 'apply', sessionId: 'target', token: preview.token });
  assert.equal(wrong.body.ok, false); assert.equal(h.appended, 0);
  const result = await h.call({ action: 'apply', token: preview.token });
  assert.equal(result.body.ok, true); assert.equal(result.body.data.status, 'completed');
  assert.equal(result.body.data.offloadedCount, 2); assert.equal(result.body.data.originalAttachmentsPreserved, true);
  assert.equal(h.appended, 1); assert.equal(h.maintained, 1);
  assert.equal((await h.call({ action: 'apply', token: preview.token })).body.ok, false);
  await h.close();
});

test('UI busy apply is refused and does not consume preview', async () => {
  const h = harness();
  const preview = (await h.call({ action: 'preview', aggressive: true })).body.data;
  h.agents[0].status = 'running';
  assert.equal((await h.call({ action: 'apply', token: preview.token })).body.ok, false);
  assert.equal(h.appended, 0);
  h.agents[0].status = 'idle';
  assert.equal((await h.call({ action: 'apply', token: preview.token })).body.ok, true);
  await h.close();
});

test('UI apply surfaces post-append persistence failure and prevents retry', async () => {
  const h = harness(); let flushes = 0;
  h.ctx.sessions.flush = async () => ++flushes < 2;
  const preview = (await h.call({ action: 'preview', aggressive: true })).body.data;
  const result = await h.call({ action: 'apply', token: preview.token });
  assert.equal(result.body.ok, false); assert.match(result.body.error, /已追加.*持久化失败/);
  assert.equal(h.appended, 1);
  assert.equal((await h.call({ action: 'apply', token: preview.token })).body.ok, false);
  assert.equal(h.appended, 1); await h.close();
});

test('UI config is readable while busy and save preserves native profile fields without self-drain', async () => {
  const h = harness(); let saved;
  const originalGet = h.ctx.get;
  h.ctx.get = name => name === 'configEditor' ? { async edit(entry, transform) {
    assert.equal(entry, 'guard-entry'); saved = transform({ retainedOther: true });
    await h.close();
  } } : originalGet(name);
  assert.equal((await h.call({ action: 'config' }, h.agents[1])).body.data.mode, 'observe');
  const result = await h.call({ action: 'save', patch: { totalMiB: 12 } }, h.agents[1]);
  assert.deepEqual(saved, { retainedOther: true, totalMiB: 12 });
  assert.equal(result.body.ok, true); assert.equal(result.body.data.totalMiB, 12);
});

test('UI config validates whitelist and types before reaching editor', async () => {
  const h = harness(); let writes = 0;
  h.ctx.get = () => ({ edit: async () => { writes++; } });
  for (const patch of [null, [], { unknown: 1 }, { enabled: 'yes' }, { mode: 'auto' },
    { providers: [''] }, { totalMiB: -1 }, { totalMiB: 0.0001 }, { maxImages: 100001 },
    { maxImages: 0 }, { maxImages: 1, keepRecent: 2 }]) {
    assert.equal((await h.call({ action: 'save', patch })).body.ok, false);
  }
  assert.equal(writes, 0); await h.close();
});

test('UI cancelled calls return structured errors and missing config editor is explicit', async () => {
  const h = harness(); const controller = new AbortController(); controller.abort(new Error('已取消'));
  assert.match((await h.call({ action: 'list' }, h.agents[0], controller.signal)).body.error, /取消/);
  assert.match((await h.call({ action: 'save', patch: { totalMiB: 12 } })).body.error, /无法保存/);
  await h.close();
});
