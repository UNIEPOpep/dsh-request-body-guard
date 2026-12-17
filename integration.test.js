import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Host-only schema dependency is validated by the installed Host. These isolated tests
// exercise the exported runtime against the published registry and event contracts.
const schema = new Proxy(function () {}, { get: () => schema, apply: () => schema });
globalThis.__guardTestSchema = schema;
let source = await readFile(new URL('./index.js', import.meta.url), 'utf8');
source = source.replace("import z from '@deepseek-ai/schemastery';", 'const z = globalThis.__guardTestSchema;');
source = source.replace("'./core.js'", JSON.stringify(new URL('./core.js', import.meta.url).href));
source = source.replace("'./policy.js'", JSON.stringify(new URL('./policy.js', import.meta.url).href));
const { apply, readSnapshot } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
delete globalThis.__guardTestSchema;

const signal = () => new AbortController().signal;
function harness(overrides = {}) {
  const commands = new Map(), tools = new Map(), listeners = new Map(), cleanups = [];
  const session = {
    id: 'session-test', surface: { nodes: [10], contentGeneration: 0, replaceGeneration: 0 },
    deriveEventMessage: event => event.data,
    append: () => ({ seq: 11 }),
  };
  const agent = { id: session.id, session, runMaintenance: task => task(signal()) };
  const ctx = {
    fiber: { entry: 'local-request-body-guard' },
    get: () => undefined,
    agents: { get: id => id === agent.id ? agent : undefined, turnBoundaryOf: () => ({ openTurnStartSeq: null }) },
    sessions: { flush: async () => true },
    sessionQuery: { readSurface: async () => ({ session: { id: session.id }, events: [{ seq: 10, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: 'hello' }] } }] }) },
    commands: { register(definition) { commands.set(definition.name, definition); return () => commands.delete(definition.name); } },
    tools: { register(definition) { tools.set(definition.name, definition); return () => tools.delete(definition.name); } },
    on(name, listener, options) { listeners.set(name, { listener, options }); return () => listeners.delete(name); },
    effect(generator) { for (const cleanup of generator()) cleanups.push(cleanup); },
  };
  const config = { enabled: true, mode: 'observe', totalMiB: 8, imageMiB: 5, maxImages: 24, keepRecent: 5, providers: [], ...overrides };
  apply(ctx, config);
  return { ctx, agent, config, commands, tools, listeners, async close() { for (const cleanup of cleanups.reverse()) await cleanup(); } };
}
const options = extra => ({ provider: 'route', model: 'test', sessionId: 'session-test', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }], ...extra });
async function stream(h, input) {
  let called = false;
  async function* next() { called = true; yield { type: 'finish', reason: { kind: 'stop' } }; }
  const chunks = [];
  for await (const chunk of h.listeners.get('llm/stream').listener(input, next)) chunks.push(chunk);
  return { chunks, called };
}

test('observe records oversized frozen request, passes original next and removes registrations', async () => {
  const h = harness({ totalMiB: 0.001 });
  const input = Object.freeze(options({ messages: Object.freeze([{ role: 'user', content: [{ type: 'text', text: 'x'.repeat(2000) }] }]) }));
  const result = await stream(h, input);
  assert.equal(result.called, true);
  assert.deepEqual(h.listeners.get('llm/stream').options, { prepend: true });
  assert.equal(h.tools.size, 1);
  assert.equal(h.tools.has('request_body_reduce'), false);
  const report = await h.tools.get('request_body_check').execute({}, { agent: h.agent, signal: signal() });
  assert.equal(report.lastRequest.overTotal, true);
  assert.equal(JSON.stringify(report).includes('x'.repeat(100)), false);
  await h.close();
  assert.equal(h.commands.size, 0); assert.equal(h.tools.size, 0); assert.equal(h.listeners.size, 0);
});

test('block returns native finish failure and never calls adapter', async () => {
  const h = harness({ mode: 'block', totalMiB: 0.001 });
  const result = await stream(h, options({ tools: [{ name: 'large', description: 'x'.repeat(3000), parameters: {} }] }));
  assert.equal(result.called, false);
  assert.equal(result.chunks[0].reason.failure.code, 'REQUEST_BODY_BUDGET_EXCEEDED');
  await h.close();
});

test('disabled or excluded provider forwards even invalid input untouched', async () => {
  for (const config of [{ enabled: false }, { providers: ['other-route'] }]) {
    const h = harness(config);
    assert.equal((await stream(h, options({ messages: null }))).called, true);
    await h.close();
  }
});

test('invalid metadata fails closed before provider', async () => {
  const h = harness();
  const result = await stream(h, options({ messages: [{ role: 'user', content: [{ type: 'image', attachment: { bytes: -1, attachmentId: 'invalid' } }] }] }));
  assert.equal(result.called, false);
  assert.equal(result.chunks[0].reason.failure.code, 'REQUEST_BODY_CHECK_FAILED');
  await h.close();
});

test('human commands have usage, read-only check and current config', async () => {
  const h = harness();
  const invoke = (name, rawInput = '') => h.commands.get(name).handler({ agent: h.agent, signal: signal(), rawInput });
  assert.equal((await invoke('body-check')).kind, 'success');
  assert.equal((await invoke('body-check', 'unexpected')).kind, 'error');
  assert.equal((await invoke('body-reduce')).kind, 'success');
  assert.equal((await invoke('body-reduce', 'apply 123')).kind, 'error');
  assert.match((await invoke('body-budget')).text, /observe/);
  assert.equal((await invoke('body-budget', 'set {"unknown":true}')).kind, 'error');
  assert.equal((await invoke('body-budget', 'set {"maxImages":1}')).kind, 'error');
  assert.equal((await invoke('body-budget', 'set {"mode":"invalid"}')).kind, 'error');
  await h.close();
});

test('configEditor receives complete merge and self-reload does not deadlock', async () => {
  const h = harness();
  let saved;
  h.ctx.get = key => key === 'configEditor' ? { edit: async (entry, change) => {
    assert.equal(entry, 'local-request-body-guard');
    saved = change({ retainedOther: true, totalMiB: 8 });
    await h.close();
  } } : undefined;
  const result = await h.commands.get('body-budget').handler({ agent: h.agent, signal: signal(), rawInput: 'set {"totalMiB":12}' });
  assert.equal(result.kind, 'success');
  assert.deepEqual(saved, { retainedOther: true, totalMiB: 12 });
});

test('snapshot reads canonical surface and rejects asynchronous changes', async () => {
  const h = harness();
  const state = await readSnapshot(h.ctx, h.agent.session, signal());
  assert.equal(state.messages.length, 1); assert.equal(state.images.length, 0);
  h.ctx.sessionQuery.readSurface = async () => {
    h.agent.session.surface.contentGeneration++;
    return { events: [{ seq: 10 }] };
  };
  await assert.rejects(readSnapshot(h.ctx, h.agent.session, signal()), /变化/);
  await h.close();
});

test('absent persistence writer rejects before image append', async () => {
  const h = harness({ maxImages: 1, keepRecent: 0 });
  let appended = 0;
  h.agent.session.append = () => { appended++; return { seq: 11 }; };
  h.ctx.sessions.flush = async () => false;
  h.ctx.sessionQuery.readSurface = async () => ({ events: [{ seq: 10, type: 'user/message', data: { role: 'user', content: [1, 2].map(n => ({ type: 'image', attachment: { bytes: 100, attachmentId: `image-${n}` } })) } }] });
  const invoke = rawInput => h.commands.get('body-reduce').handler({ agent: h.agent, signal: signal(), rawInput });
  const preview = await invoke('');
  const token = /apply ([a-f0-9]{32})/.exec(preview.text)[1];
  const result = await invoke(`apply ${token}`);
  assert.equal(result.kind, 'error'); assert.match(result.text, /持久化/); assert.equal(appended, 0);
  await h.close();
});
