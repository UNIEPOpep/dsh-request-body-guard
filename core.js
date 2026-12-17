import { createHash, randomBytes } from 'node:crypto';
import { analyze, normalizeBudget, planReduction } from './policy.js';

const TTL = 10 * 60 * 1000;
const MAX_REPORTS = 128;
const jsonBytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const aborted = signal => { if (signal?.aborted) throw new Error('操作已取消'); };

/** 只使用消息元信息进行估算，不保存完整请求；适配器最终传输体仍不可观测。 */
export function measureRequest(options, budget) {
  const report = analyze(options.messages, budget);
  // 白名单避免把 AbortSignal、运行时对象或未知扩展误当传输数据。
  const envelope = {};
  for (const key of ['system', 'tools', 'toolHistory', 'model', 'temperature', 'maxTokens', 'stop', 'reasoningEffort']) {
    if (options[key] !== undefined) envelope[key] = options[key];
  }
  const envelopeEstimateBytes = jsonBytes(envelope);
  return {
    ...report,
    images: undefined,
    envelopeEstimateBytes,
    totalEstimateBytes: report.totalEstimateBytes + envelopeEstimateBytes,
    overTotal: report.totalEstimateBytes + envelopeEstimateBytes > report.limits.totalBytes,
    measurement: 'estimate-not-wire-bytes',
    scope: 'assembled-generate-options',
    provider: options.provider,
    model: options.model,
    observedAt: new Date().toISOString(),
  };
}

export function overBudget(report) {
  return report.overTotal || report.overImages || report.overImageBytes;
}

/** 返回不含消息正文的报告；可存入内存或展示给用户。 */
function publicReport(report) {
  const { images: _images, ...rest } = report;
  return rest;
}

/** 适配Session read seam在入口注入，便于用真实维护语义做集成验证。 */
export function createGuard({ config, snapshot, maintain, append, flush, isIdle, now = Date.now }) {
  const reports = new Map();
  const previews = new Map();
  const budget = () => normalizeBudget(config);
  const reap = () => {
    for (const [key, value] of previews) if (value.expiresAt <= now()) previews.delete(key);
    while (reports.size > MAX_REPORTS) reports.delete(reports.keys().next().value);
    while (previews.size > MAX_REPORTS) previews.delete(previews.keys().next().value);
  };
  function fingerprint(sessionId, state) {
    return digest({ sessionId, generation: state.generation,
      messages: state.messages, budget: budget(), images: state.images });
  }
  function observe(options) {
    const report = publicReport(measureRequest(options, budget()));
    // 不保存调用者可变引用、提示词及图片内容。
    if (options.sessionId) {
      reports.delete(options.sessionId);
      reports.set(options.sessionId, clone(report));
    }
    reap();
    return report;
  }
  async function check(agent, signal) {
    aborted(signal);
    const state = await snapshot(agent.session, signal);
    aborted(signal);
    const report = analyze(state.messages, budget());
    return {
      sessionId: agent.id,
      ...publicReport(report),
      measurement: 'estimate-not-wire-bytes',
      scope: 'current-surface-without-next-request-system-and-tools',
      lastRequest: clone(reports.get(agent.id) ?? null),
    };
  }
  async function preview(agent, aggressive, signal) {
    aborted(signal);
    // 预览只读取当前快照；执行时再核对指纹并获取空闲维护锁。
    const state = await snapshot(agent.session, signal);
    aborted(signal);
    const b = budget();
    let plan = planReduction(state.images, b, { aggressive });
    const before = analyze(state.messages, b);
    // 图片预算尚未触发但总量超限时，按总量超出值选择最少数量旧图。
    if (!aggressive && before.overTotal && state.images.length > b.keepRecent) {
      const required = before.totalEstimateBytes - before.limits.totalBytes;
      if (plan.estimatedFreedBytes < required) {
        let freed = 0;
        let count = 0;
        const removable = state.images.slice(0, state.images.length - b.keepRecent);
        for (const image of removable) {
          freed += 4 * Math.ceil(image.bytes / 3);
          count++;
          if (freed >= required && count >= plan.selected.length) break;
        }
        // 使用策略函数的聚合和合法性检查，以精确保留数表达选中的前缀。
        plan = planReduction(state.images, { ...b, keepRecent: state.images.length - count }, { aggressive: true });
      }
    }
    reap();
    const token = randomBytes(16).toString('hex');
    const entry = {
      sessionId: agent.id, fingerprint: fingerprint(agent.id, state), plan: clone(plan),
      expiresAt: now() + TTL,
    };
    if (plan.selected.length > 0) previews.set(token, entry);
    return {
      sessionId: agent.id,
      token: plan.selected.length > 0 ? token : null,
      expiresAt: new Date(entry.expiresAt).toISOString(),
      selectedCount: plan.selected.length, keptCount: plan.kept.length,
      estimatedFreedBytes: plan.estimatedFreedBytes,
      remainingImageBudgetExceeded: plan.remainingOverBudget,
      estimatedTotalAfterBytes: Math.max(0, before.totalEstimateBytes - plan.estimatedFreedBytes),
      totalBudgetMayRemainExceeded: before.totalEstimateBytes - plan.estimatedFreedBytes > before.limits.totalBytes,
      targets: plan.targets,
      measurement: 'estimate-not-wire-bytes',
      originalAttachmentsPreserved: true,
    };
  }
  async function apply(agent, token, signal) {
    reap();
    const entry = previews.get(token);
    if (!entry || entry.sessionId !== agent.id) throw new Error('确认码无效、已使用、已过期或属于其他会话；请重新预览');
    if (!isIdle(agent)) throw new Error('会话正在运行；请等待当前回合结束后执行');
    aborted(signal);
    return maintain(agent, async maintenanceSignal => {
      aborted(signal); aborted(maintenanceSignal);
      if (!isIdle(agent)) throw new Error('会话正在运行，未执行减重');
      const state = await snapshot(agent.session, maintenanceSignal);
      if (entry.fingerprint !== fingerprint(agent.id, state)) throw new Error('上下文或预算已变化；请重新预览');
      aborted(signal); aborted(maintenanceSignal);
      await flush(agent.session);
      aborted(signal); aborted(maintenanceSignal);
      // flush让出执行权后再校验；追加到持久日志前不允许状态漂移。
      const fresh = await snapshot(agent.session, maintenanceSignal);
      if (entry.fingerprint !== fingerprint(agent.id, fresh)) throw new Error('上下文已变化；请重新预览');
      aborted(signal); aborted(maintenanceSignal);
      // append为同步原子操作。先消耗令牌，避免保存失败后重复卸载。
      previews.delete(token);
      const event = append(agent.session, entry.plan.targets);
      try {
        await flush(agent.session);
      } catch {
        return { status: 'applied-persistence-failed', sessionId: agent.id, eventSeq: event.seq,
          offloadedCount: entry.plan.selected.length,
          message: '卸载事件已追加，但持久化失败；不要重复提交，请检查会话保存状态', originalAttachmentsPreserved: true };
      }
      return { status: 'completed', sessionId: agent.id, eventSeq: event.seq,
        offloadedCount: entry.plan.selected.length, keptCount: entry.plan.kept.length,
        estimatedFreedBytes: entry.plan.estimatedFreedBytes, originalAttachmentsPreserved: true };
    });
  }
  return { observe, check, preview, apply, dispose() { reports.clear(); previews.clear(); } };
}

export function formatCheck(report) {
  const mib = bytes => `${(bytes / 1048576).toFixed(2)} MiB`;
  const flags = [report.overTotal && '总估算', report.overImageBytes && '图片字节', report.overImages && '图片张数'].filter(Boolean);
  const lines = [
    `请求体检查：${flags.length ? `超预算（${flags.join('、')}）` : '当前估算未超预算'}`,
    `估算 ${mib(report.totalEstimateBytes)} / ${mib(report.limits.totalBytes)}；图片 base64 ${mib(report.imageBase64Bytes)} / ${mib(report.limits.imageBytes)}；${report.retainedImages} 张 / ${report.limits.maxImages} 张；保护最近 ${report.limits.keepRecent} 张。`,
    '以上是估算，不是网络实测；当前上下文检查不含下一次动态组装的系统提示和工具定义。',
  ];
  if (report.lastRequest) lines.push(`最近发送前估算：${mib(report.lastRequest.totalEstimateBytes)}（${report.lastRequest.observedAt}，含工具与系统提示）。`);
  if (flags.length) lines.push('输入 /body-reduce 预览减重；/body-reduce all-old 预览所有可卸载旧图。');
  return lines.join('\n');
}
