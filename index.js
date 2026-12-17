import z from '@deepseek-ai/schemastery';
import { createGuard, formatCheck, overBudget } from './core.js';
import { normalizeBudget } from './policy.js';

export const name = 'request-body-guard';
export const inject = ['agents', 'sessions', 'sessionQuery', 'commands', 'tools'];
export const Config = z.object({
  enabled: z.boolean().default(true).description('启用发送前检查'),
  mode: z.union(['observe', 'block']).default('observe').description('observe只检查；block按估算本地阻断超预算请求。均不会自动卸载图片'),
  totalMiB: z.number().min(0.001).max(1024).default(8).description('总请求估算预算MiB，不是最终传输体实测'),
  imageMiB: z.number().min(0.001).max(1024).default(5).description('图片base64估算预算MiB'),
  maxImages: z.number().min(1).max(100000).step(1).default(24).description('最多保留的请求图片数量'),
  keepRecent: z.number().min(0).max(100000).step(1).default(5).description('手动减重保护的最近图片数量，不得大于maxImages'),
  providers: z.array(z.string()).default([]).description('参与发送前检查的provider路由名；留空代表所有路由'),
});

/** 经过官方read seam取surface，再在一次同步区间内应用已提交消息投影。 */
export async function readSnapshot(ctx, session, signal) {
  signal?.throwIfAborted();
  const generation = session.surface.contentGeneration;
  const observation = await ctx.sessionQuery.readSurface(session.id);
  signal?.throwIfAborted();
  const nodes = session.surface.nodes;
  if (generation !== session.surface.contentGeneration || nodes.length !== observation.events.length
    || nodes.some((seq, index) => seq !== observation.events[index].seq)) {
    throw new Error('上下文读取期间发生变化，请重新检查');
  }
  const messages = [];
  const images = [];
  for (const event of observation.events) {
    const message = session.deriveEventMessage(event);
    if (!message) continue;
    messages.push(message);
    if (event.type !== 'user/message' && event.type !== 'tool/result') continue;
    let index = 0;
    for (const block of message.content) {
      if (block.type !== 'image') continue;
      if (!block.offloaded) images.push({ seq: event.seq, index, bytes: block.attachment.bytes,
        attachmentId: block.attachment.attachmentId });
      index++;
    }
  }
  return {
    generation: [session.surface.replaceGeneration, session.surface.contentGeneration],
    capturedThroughSeq: observation.capturedThroughSeq,
    messages,
    images,
  };
}

export function apply(ctx, config) {
  normalizeBudget(config);
  const active = new Set();
  const guard = createGuard({
    config,
    snapshot: (session, signal) => readSnapshot(ctx, session, signal),
    maintain: (agent, operation) => agent.runMaintenance(operation),
    append: (session, targets) => session.append('image/offload', { targets }),
    flush: async session => {
      if (!await ctx.sessions.flush(session)) throw new Error('会话没有持久化写入器，无法确认保存');
    },
    isIdle: agent => ctx.agents.turnBoundaryOf(agent.session).openTurnStartSeq === null,
  });
  function tracked(operation) {
    active.add(operation);
    void operation.then(() => active.delete(operation), () => active.delete(operation));
    return operation;
  }
  const command = (handler, track = true) => invocation => {
    const operation = Promise.resolve().then(async () => {
      try {
        invocation.signal.throwIfAborted();
        return await handler(invocation);
      } catch (error) { return { kind: 'error', text: error instanceof Error ? error.message : '请求体探测与减负执行失败' }; }
    });
    // configEditor重载本插件时不得等待正在保存配置的命令自身。
    return track ? tracked(operation) : operation;
  };
  const displayConfig = () => ({ enabled: config.enabled, mode: config.mode, ...normalizeBudget(config), providers: [...config.providers] });
  async function saveConfig(patch, signal) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('配置必须为JSON对象');
    const keys = ['enabled', 'mode', 'totalMiB', 'imageMiB', 'maxImages', 'keepRecent', 'providers'];
    if (Object.keys(patch).some(key => !keys.includes(key))) throw new Error('配置含未知字段');
    const candidate = { ...displayConfig(), ...patch };
    normalizeBudget(candidate);
    if (candidate.totalMiB < 0.001 || candidate.imageMiB < 0.001
      || candidate.maxImages > 100000 || candidate.keepRecent > 100000) throw new Error('配置超出插件表单允许范围');
    if (typeof candidate.enabled !== 'boolean' || !['observe', 'block'].includes(candidate.mode)
      || !Array.isArray(candidate.providers) || candidate.providers.some(value => typeof value !== 'string' || !value.trim())) throw new Error('enabled/mode/providers格式不合法');
    const entry = ctx.fiber.entry;
    const editor = ctx.get('configEditor');
    if (entry === undefined || editor === undefined) throw new Error('当前profile无法保存配置，请使用插件设置页');
    signal.throwIfAborted();
    await editor.edit(entry, current => ({ ...current, ...patch }));
    return candidate;
  }
  async function panel(invocation) {
    try {
      invocation.signal.throwIfAborted();
      const request = JSON.parse(invocation.rawInput);
      const fields = ['action', 'sessionId', 'token', 'aggressive', 'patch'];
      const actions = ['list', 'check', 'preview', 'apply', 'config', 'save'];
      if (!request || typeof request !== 'object' || Array.isArray(request)
        || Object.keys(request).some(key => !fields.includes(key)) || !actions.includes(request.action)) throw new Error('面板请求格式不合法');
      if (request.sessionId !== undefined && (typeof request.sessionId !== 'string' || !request.sessionId.trim())) throw new Error('sessionId必须为非空字符串');
      if (request.aggressive !== undefined && typeof request.aggressive !== 'boolean') throw new Error('aggressive必须为布尔值');
      if (request.token !== undefined && (typeof request.token !== 'string' || !/^[a-f0-9]{32}$/.test(request.token))) throw new Error('确认码格式不合法');
      const run = async () => {
        if (request.action === 'config') return displayConfig();
        if (request.action === 'save') return saveConfig(request.patch, invocation.signal);
        if (request.action === 'list') {
          const titles = ctx.get('sessionTitle');
          return ctx.agents.list().map(agent => ({ id: agent.id,
            title: titles?.get(agent.session)?.title ?? agent.id,
            busy: agent.status === 'running' || ctx.agents.turnBoundaryOf(agent.session).openTurnStartSeq !== null }));
        }
        const agent = request.sessionId === undefined ? invocation.agent : ctx.agents.get(request.sessionId);
        if (!agent) throw new Error('会话不在线；请先打开目标会话');
        if (request.action === 'check') return guard.check(agent, invocation.signal);
        if (request.action === 'preview') return guard.preview(agent, request.aggressive ?? false, invocation.signal);
        if (request.token === undefined) throw new Error('执行减重需要预览确认码');
        const result = await guard.apply(agent, request.token, invocation.signal);
        if (result.status !== 'completed') throw new Error(result.message ?? '减重未完成');
        return result;
      };
      // 保存会重载本插件；只跟踪其余面板操作，避免等待保存自身。
      const data = await (request.action === 'save' ? run() : tracked(run()));
      return { kind: 'success', text: JSON.stringify({ ok: true, data }) };
    } catch (error) {
      return { kind: 'error', text: JSON.stringify({ ok: false,
        error: error instanceof Error ? error.message : '请求体探测与减负执行失败' }) };
    }
  }
  ctx.effect(function* () {
    yield async () => { await Promise.allSettled(active); guard.dispose(); };
    yield ctx.commands.register({ name: 'body-panel', description: '请求体面板的人类操作接口',
      recordInput: false, input: { hint: '{"action":"list|check|preview|apply|config|save"}' }, handler: panel });
    yield ctx.commands.register({ name: 'body-check', description: '检查当前会话请求体估算与图片预算', handler: command(async invocation => {
      if (invocation.rawInput.trim()) return { kind: 'error', text: '用法：/body-check' };
      const report = await guard.check(invocation.agent, invocation.signal);
      return { kind: 'success', text: formatCheck(report) };
    }) });
    yield ctx.commands.register({ name: 'body-reduce', description: '预览并手动卸载旧图片；保留原始附件',
      input: { hint: '留空预览；all-old预览全部旧图；apply <确认码>执行' },
      handler: command(async invocation => {
        const raw = invocation.rawInput.trim();
        if (!raw || raw === 'all-old') {
          const result = await guard.preview(invocation.agent, raw === 'all-old', invocation.signal);
          return { kind: 'success', text: result.token
            ? `减重预览：卸载 ${result.selectedCount} 张，保留 ${result.keptCount} 张；预计释放 ${(result.estimatedFreedBytes / 1048576).toFixed(2)} MiB。\n原始附件保留；确认码10分钟有效，上下文变化即失效。\n执行：/body-reduce apply ${result.token}\n${result.totalBudgetMayRemainExceeded ? '卸载后总估算仍可能超预算，需要压缩文字上下文。' : '估算不代表最终传输大小。'}`
            : '当前图片不需要减重，或全部属于受保护的最近图片；没有变更。' };
        }
        const match = /^apply ([a-f0-9]{32})$/.exec(raw);
        if (!match) return { kind: 'error', text: '用法：/body-reduce [all-old] 或 /body-reduce apply <确认码>' };
        const result = await guard.apply(invocation.agent, match[1], invocation.signal);
        return { kind: result.status === 'completed' ? 'success' : 'error', sourceEventSeq: result.eventSeq,
          text: result.status === 'completed'
            ? `已卸载 ${result.offloadedCount} 张旧图片，保留 ${result.keptCount} 张；原始附件仍可回读。事件 ${result.eventSeq} 已保存。`
            : result.message };
      }) });
    yield ctx.commands.register({ name: 'body-budget', description: '查看或配置请求体探测与减负预算',
      input: { hint: '留空显示配置；set {"totalMiB":8,"imageMiB":5,"keepRecent":5}' },
      handler: command(async invocation => {
        const raw = invocation.rawInput.trim();
        if (!raw) return { kind: 'success', text: `${JSON.stringify(displayConfig(), null, 2)}\n修改：/body-budget set <JSON对象>；也可在插件设置页编辑。` };
        if (!raw.startsWith('set ')) return { kind: 'error', text: '用法：/body-budget 或 /body-budget set <JSON对象>' };
        await saveConfig(JSON.parse(raw.slice(4)), invocation.signal);
        return { kind: 'success', text: '请求体探测与减负配置已保存；插件将重新加载，已有确认码失效。' };
      }, false) });
    yield ctx.tools.register({
      name: 'request_body_check', description: '只读检查DSH在线会话的请求体大小估算、图片预算与最近发送前报告。省略sessionId检查当前会话。不卸载图片；人类可用/body-reduce预览及确认减重。',
      parameters: { type: 'object', properties: { sessionId: { type: 'string' } }, additionalProperties: false },
      output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
      execute: (args, exec) => tracked((async () => {
        exec.signal.throwIfAborted();
        const agent = args.sessionId ? ctx.agents.get(args.sessionId) : exec.agent;
        if (!agent) throw new Error('会话不在线；请先打开目标会话');
        return guard.check(agent, exec.signal);
      })()),
    });
    yield ctx.on('llm/stream', async function* (options, next) {
      if (!config.enabled || (config.providers.length && !config.providers.includes(options.provider))) { yield* next(); return; }
      let report;
      try { report = guard.observe(options); }
      catch {
        yield { type: 'finish', reason: { kind: 'error', failure: { code: 'REQUEST_BODY_CHECK_FAILED', message: '请求体检查失败：消息或图片元数据不合法；请用 /body-check 查看，未发送上游。' } } };
        return;
      }
      if (config.mode === 'block' && overBudget(report)) {
        yield { type: 'finish', reason: { kind: 'error', failure: { code: 'REQUEST_BODY_BUDGET_EXCEEDED', message: `请求体估算超预算（${(report.totalEstimateBytes / 1048576).toFixed(2)} MiB，${report.retainedImages} 张图片）。未发送上游；使用 /body-check 检查，/body-reduce 手动减重，/body-budget 调整预算。` } } };
        return;
      }
      yield* next();
    }, { prepend: true });
  }, 'request-body-guard lifecycle');
}
