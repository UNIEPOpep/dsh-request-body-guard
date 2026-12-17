// 纯策略：只计算报告与候选目标，不读附件、不修改消息、不执行卸载。
export const DEFAULTS = Object.freeze({ totalMiB: 8, imageMiB: 5, maxImages: 24, keepRecent: 5 });
const MiB = 1024 * 1024;
const encoder = new TextEncoder();
const estimateNote = '语义内容保守估算：UTF8(JSON.stringify(messages)) 加图片 base64 估算；'
  + '不是实测请求体，不含 schema/envelope。图片预算仅限制 base64 字节与张数；'
  + '总预算还包含文本与元数据。卸载可省 JSON 元数据未计入减重收益。';

function object(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${path} 必须是对象`);
  }
}

function integer(value, min, path) {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new RangeError(`${path} 必须是 >= ${min} 的安全整数`);
  }
}

function addBytes(left, right, path) {
  const total = left + right;
  if (!Number.isSafeInteger(total)) {
    throw new RangeError(`${path} 累加超出安全整数字节范围`);
  }
  return total;
}

function base64Bytes(bytes, path) {
  integer(bytes, 0, path);
  const estimate = 4 * Math.ceil(bytes / 3);
  if (!Number.isSafeInteger(estimate)) {
    throw new RangeError(`${path} 的 base64 估算超出安全整数字节范围`);
  }
  return estimate;
}

function attachmentId(value, path) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${path} 必须是非空字符串`);
  }
}

/** 合并默认配置并校验。MiB 可为小数；显式 undefined 也属于无效配置。 */
export function normalizeBudget(config = {}) {
  object(config, 'config');
  const budget = {};
  for (const key of Object.keys(DEFAULTS)) {
    budget[key] = Object.hasOwn(config, key) ? config[key] : DEFAULTS[key];
  }
  for (const key of ['totalMiB', 'imageMiB']) {
    const value = budget[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1024) {
      throw new RangeError(`${key} 必须是有限正数 MiB，且 <= 1024`);
    }
    // 拒绝乘换单位后变为 0 的极小正数，避免预算语义悄悄改变。
    if (value * MiB <= 0) throw new RangeError(`${key} 换算后必须大于 0 字节`);
  }
  integer(budget.maxImages, 1, 'maxImages');
  integer(budget.keepRecent, 0, 'keepRecent');
  if (budget.keepRecent > budget.maxImages) {
    throw new RangeError('keepRecent 必须 <= maxImages');
  }
  return budget;
}

function getLimits(budget) {
  return {
    totalBytes: budget.totalMiB * MiB,
    imageBytes: budget.imageMiB * MiB,
    maxImages: budget.maxImages,
    keepRecent: budget.keepRecent,
  };
}

/**
 * messages 为只读语义消息数组。只统计 user/tool 的未卸载 image 块。
 * images 保留 messageIndex 与 content index；调用方负责映射到实际事件 seq。
 * imageOnlyReductionInsufficient 表示：保护最近图片后，即使卸掉全部早期图片，
 * 仅按可节省的 base64 估算仍超总量预算；不是对最终序列化请求大小的保证。
 */
export function analyze(messages, budget = {}) {
  if (!Array.isArray(messages)) throw new TypeError('messages 必须是数组');
  const limits = getLimits(normalizeBudget(budget));
  const images = [];
  let imageBase64Bytes = 0;
  messages.forEach((message, messageIndex) => {
    object(message, `messages[${messageIndex}]`);
    if (message.role !== 'user' && message.role !== 'tool') return;
    if (!Array.isArray(message.content)) return;
    message.content.forEach((block, index) => {
      if (!block || block.type !== 'image') return;
      const path = `messages[${messageIndex}].content[${index}]`;
      object(block.attachment, `${path}.attachment`);
      const bytes = block.attachment.bytes;
      const estimate = base64Bytes(bytes, `${path}.attachment.bytes`);
      attachmentId(block.attachment.attachmentId, `${path}.attachment.attachmentId`);
      if (block.offloaded !== undefined && typeof block.offloaded !== 'boolean') {
        throw new TypeError(`${path}.offloaded 必须是布尔值`);
      }
      // 已卸载元数据仍验证，避免损坏数据在后续恢复时进入 NaN 计算。
      if (block.offloaded === true) return;
      imageBase64Bytes = addBytes(imageBase64Bytes, estimate, 'imageBase64Bytes');
      images.push({ messageIndex, index, bytes, attachmentId: block.attachment.attachmentId });
    });
  });
  let json;
  try {
    json = JSON.stringify(messages);
  } catch (error) {
    throw new TypeError(`messages 无法 JSON.stringify：${error.message}`);
  }
  if (typeof json !== 'string') throw new TypeError('messages 必须可 JSON.stringify 为字符串');
  const messageJsonBytes = encoder.encode(json).byteLength;
  const totalEstimateBytes = addBytes(messageJsonBytes, imageBase64Bytes, 'totalEstimateBytes');
  const retainedImages = images.length;
  const protectedCount = Math.min(retainedImages, limits.keepRecent);
  const removableCount = retainedImages - protectedCount;
  let removableBase64Bytes = 0;
  for (let i = 0; i < removableCount; i += 1) {
    removableBase64Bytes = addBytes(removableBase64Bytes,
      base64Bytes(images[i].bytes, `images[${i}].bytes`), 'removableBase64Bytes');
  }
  return {
    estimateNote,
    messageJsonBytes,
    imageBase64Bytes,
    totalEstimateBytes,
    retainedImages,
    images,
    limits,
    overTotal: totalEstimateBytes > limits.totalBytes,
    overImages: retainedImages > limits.maxImages,
    overImageBytes: imageBase64Bytes > limits.imageBytes,
    removableCount,
    protectedCount,
    imageOnlyReductionInsufficient:
      totalEstimateBytes - removableBase64Bytes > limits.totalBytes,
  };
}

/**
 * 返回计划，不执行卸载。seq/index 升序定义最早顺序，最近 keepRecent 张永远保护。
 * 普通模式只为图片 base64 字节/数量预算选最少的早期图片；totalMiB 只供 analyze。
 * aggressive=true 代表调用方已经取得本次手动授权，选择全部可移除早期图片。
 * remainingOverBudget 仅判断剩余图片预算；本函数没有文本或 envelope 上下文。
 */
export function planReduction(images, budget = {}, { aggressive = false } = {}) {
  if (!Array.isArray(images)) throw new TypeError('images 必须是数组');
  if (typeof aggressive !== 'boolean') throw new TypeError('aggressive 必须是布尔值');
  const limits = getLimits(normalizeBudget(budget));
  const positions = new Set();
  let remainingBytes = 0;
  const ordered = images.map((entry, entryIndex) => {
    const path = `images[${entryIndex}]`;
    object(entry, path);
    integer(entry.seq, 0, `${path}.seq`);
    integer(entry.index, 0, `${path}.index`);
    attachmentId(entry.attachmentId, `${path}.attachmentId`);
    remainingBytes = addBytes(remainingBytes,
      base64Bytes(entry.bytes, `${path}.bytes`), 'remainingBytes');
    const position = `${entry.seq}:${entry.index}`;
    if (positions.has(position)) throw new TypeError(`${path} 图片位置重复：${position}`);
    positions.add(position);
    return { seq: entry.seq, index: entry.index, bytes: entry.bytes,
      attachmentId: entry.attachmentId };
  }).sort((a, b) => a.seq - b.seq || a.index - b.index);
  const removableCount = Math.max(0, ordered.length - limits.keepRecent);
  const selected = [];
  const grouped = new Map();
  let estimatedFreedBytes = 0;
  for (let i = 0; i < removableCount; i += 1) {
    const over = ordered.length - selected.length > limits.maxImages
      || remainingBytes > limits.imageBytes;
    if (!aggressive && !over) break;
    const entry = ordered[i];
    selected.push(entry);
    const freed = base64Bytes(entry.bytes, `images[${i}].bytes`);
    estimatedFreedBytes = addBytes(estimatedFreedBytes, freed, 'estimatedFreedBytes');
    remainingBytes -= freed;
    if (!grouped.has(entry.seq)) grouped.set(entry.seq, []);
    grouped.get(entry.seq).push(entry.index);
  }
  const kept = ordered.slice(selected.length);
  return {
    targets: [...grouped].map(([seq, imageIndexes]) => ({ seq, imageIndexes })),
    selected,
    kept,
    estimatedFreedBytes,
    remainingOverBudget: kept.length > limits.maxImages || remainingBytes > limits.imageBytes,
  };
}
