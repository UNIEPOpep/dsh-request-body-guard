import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, normalizeBudget, analyze, planReduction } from './policy.js';

const MiB = 1024 * 1024;
const image = (bytes, attachmentId = 'a', extra = {}) => ({
  type: 'image', attachment: { bytes, attachmentId }, ...extra,
});
const record = (seq, index, bytes = 3) => ({
  seq, index, bytes, attachmentId: `image-${seq}-${index}`,
});
function freezeDeep(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
}

test('默认预算及部分配置合并，每次返回独立对象', () => {
  assert.deepEqual(DEFAULTS, { totalMiB: 8, imageMiB: 5, maxImages: 24, keepRecent: 5 });
  assert.deepEqual(normalizeBudget(), DEFAULTS);
  assert.deepEqual(normalizeBudget({ totalMiB: 2 }), { ...DEFAULTS, totalMiB: 2 });
  assert.notEqual(normalizeBudget(), normalizeBudget());
  assert.equal(normalizeBudget({ totalMiB: 1024, imageMiB: 0.25 }).imageMiB, 0.25);
});

test('拒绝非有限、非正、过大 MiB 与不合法计数配置', () => {
  for (const key of ['totalMiB', 'imageMiB']) {
    for (const value of [NaN, Infinity, -Infinity, 0, -1, 1024.001, '8', null, undefined]) {
      assert.throws(() => normalizeBudget({ [key]: value }), new RegExp(key));
    }
  }
  for (const value of [0, -1, 1.5, NaN, Infinity, '24', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => normalizeBudget({ maxImages: value }), /maxImages/);
  }
  for (const value of [-1, 1.5, NaN, Infinity, '5', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => normalizeBudget({ keepRecent: value }), /keepRecent/);
  }
  assert.throws(() => normalizeBudget({ maxImages: 4 }), /keepRecent/);
  assert.deepEqual(normalizeBudget({ maxImages: 1, keepRecent: 0 }), {
    ...DEFAULTS, maxImages: 1, keepRecent: 0,
  });
  for (const config of [null, [], 1, 'budget']) {
    assert.throws(() => normalizeBudget(config), /config/);
  }
});

test('消息 JSON 使用 UTF-8，emoji 与逐图 base64 的三字节边界估算准确', () => {
  const messages = [{ role: 'user', content: [
    { type: 'text', text: '公交🚍' },
    ...[0, 1, 2, 3, 4, 5, 6].map((bytes) => image(bytes, `a${bytes}`)),
  ] }];
  const report = analyze(messages);
  assert.equal(report.messageJsonBytes, Buffer.byteLength(JSON.stringify(messages), 'utf8'));
  assert.ok(report.messageJsonBytes > JSON.stringify(messages).length);
  assert.equal(report.imageBase64Bytes, 36);
  assert.equal(report.totalEstimateBytes, report.messageJsonBytes + 36);
  assert.equal(report.retainedImages, 7);
  assert.equal(report.protectedCount, 5);
  assert.equal(report.removableCount, 2);
  assert.match(report.estimateNote, /估算/);
  assert.match(report.estimateNote, /schema\/envelope/);
  assert.deepEqual(JSON.parse(JSON.stringify(report)), report);
});

test('offloaded 图片和 assistant 图片不计保留数与 base64，消息 JSON 仍完整计入', () => {
  const messages = [
    { role: 'user', content: [image(12, 'old', { offloaded: true }), image(3, 'user')] },
    { role: 'tool', content: [image(4, 'tool')] },
    { role: 'assistant', content: [image(NaN, null)] },
    { role: 'system', content: [image(100, 'system')] },
    { role: 'user', content: '普通消息' },
  ];
  const report = analyze(messages);
  assert.equal(report.retainedImages, 2);
  assert.equal(report.imageBase64Bytes, 12);
  assert.equal(report.messageJsonBytes, Buffer.byteLength(JSON.stringify(messages)));
  assert.deepEqual(report.images, [
    { messageIndex: 0, index: 1, bytes: 3, attachmentId: 'user' },
    { messageIndex: 1, index: 0, bytes: 4, attachmentId: 'tool' },
  ]);
});

test('limits、超限标志与边界等号区分 semantic total 和图片 base64 预算', () => {
  const messages = [{ role: 'user', content: [image(3)] }];
  const total = Buffer.byteLength(JSON.stringify(messages)) + 4;
  const report = analyze(messages, {
    totalMiB: total / MiB, imageMiB: 4 / MiB, maxImages: 1, keepRecent: 0,
  });
  assert.deepEqual(report.limits, { totalBytes: total, imageBytes: 4, maxImages: 1, keepRecent: 0 });
  assert.equal(report.overTotal, false);
  assert.equal(report.overImages, false);
  assert.equal(report.overImageBytes, false);
  const over = analyze(messages, { totalMiB: 1 / MiB, imageMiB: 3 / MiB });
  assert.equal(over.overTotal, true);
  assert.equal(over.overImageBytes, true);
  assert.equal(over.imageOnlyReductionInsufficient, true);
});

test('图片计数超限可以独立触发，卸早期图足以降低总量时不标记不足', () => {
  const messages = [{ role: 'user', content: Array.from({ length: 7 }, (_, i) => image(300, `${i}`)) }];
  const jsonBytes = Buffer.byteLength(JSON.stringify(messages));
  const report = analyze(messages, {
    maxImages: 6, keepRecent: 5, totalMiB: (jsonBytes + 2000) / MiB,
  });
  assert.equal(report.overImages, true);
  assert.equal(report.overTotal, true);
  assert.equal(report.imageOnlyReductionInsufficient, false);
});

test('坏 bytes 和 attachment 元数据明确抛错，包括已卸载图片', () => {
  for (const bytes of [NaN, Infinity, -Infinity, -1, 1.1, '3', null, undefined,
    Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => analyze([{ role: 'user', content: [image(bytes)] }]), /bytes/);
    assert.throws(() => planReduction([{ ...record(1, 0), bytes }]), /bytes/);
  }
  assert.throws(() => analyze([{ role: 'tool', content: [{ type: 'image' }] }]), /attachment/);
  assert.throws(() => analyze([{ role: 'user', content: [image(3, '')] }]), /attachmentId/);
  assert.throws(() => analyze([{ role: 'user', content: [image(NaN, 'a', {
    offloaded: true,
  })] }]), /bytes/);
  assert.throws(() => analyze([{ role: 'user', content: [image(3, 'a', {
    offloaded: 'false',
  })] }]), /offloaded/);
});

test('默认保护最近五图，按最早顺序只删到图片预算满足', () => {
  const images = Array.from({ length: 9 }, (_, i) => record(i, 0, 3));
  const plan = planReduction(images, { imageMiB: 28 / MiB });
  assert.deepEqual(plan.selected, images.slice(0, 2));
  assert.deepEqual(plan.kept, images.slice(2));
  assert.equal(plan.estimatedFreedBytes, 8);
  assert.equal(plan.remainingOverBudget, false);
  assert.deepEqual(plan.targets, [
    { seq: 0, imageIndexes: [0] }, { seq: 1, imageIndexes: [0] },
  ]);
});

test('超过 maxImages 时只选最少张数；同 seq 双图合并为一个卸载目标', () => {
  const images = [record(5, 0), record(5, 2), record(6, 0), record(7, 0)];
  const plan = planReduction(images, { maxImages: 2, keepRecent: 1 });
  assert.deepEqual(plan.targets, [{ seq: 5, imageIndexes: [0, 2] }]);
  assert.deepEqual(plan.selected, images.slice(0, 2));
  assert.equal(plan.remainingOverBudget, false);
});

test('按 seq/index 排最早先，aggressive 只选择最近五图以外的全部图片', () => {
  const images = Array.from({ length: 8 }, (_, i) => record(i, 0));
  assert.equal(planReduction(images).selected.length, 0);
  const plan = planReduction([...images].reverse(), {}, { aggressive: true });
  assert.deepEqual(plan.selected, images.slice(0, 3));
  assert.deepEqual(plan.kept, images.slice(3));
  assert.equal(plan.estimatedFreedBytes, 12);
});

test('保护图片本身超图片预算时保留保护，诚实报告剩余超限', () => {
  const images = Array.from({ length: 7 }, (_, i) => record(i, 0, 30));
  const plan = planReduction(images, { imageMiB: 4 / MiB });
  assert.deepEqual(plan.kept, images.slice(-5));
  assert.equal(plan.selected.length, 2);
  assert.equal(plan.remainingOverBudget, true);
});

test('纯文本超总预算不裁文本、不生成图片目标', () => {
  const messages = [{ role: 'user', content: [{ type: 'text', text: '文本🚍'.repeat(100) }] }];
  const original = structuredClone(messages);
  const report = analyze(messages, { totalMiB: 1 / MiB });
  assert.equal(report.overTotal, true);
  assert.equal(report.imageOnlyReductionInsufficient, true);
  assert.equal(report.removableCount, 0);
  const plan = planReduction([], { totalMiB: 1 / MiB });
  assert.deepEqual(plan.targets, []);
  assert.equal(plan.estimatedFreedBytes, 0);
  assert.equal(plan.remainingOverBudget, false);
  assert.deepEqual(messages, original);
});

test('只有语义总量超限不擅自删图；普通模式不使用 totalMiB 决定删除', () => {
  const images = Array.from({ length: 6 }, (_, i) => record(i, 0));
  assert.deepEqual(planReduction(images, { totalMiB: 1 / MiB }).selected, []);
});

test('冻结输入可运行，返回值与输入解耦，所有 API 均无 mutation', () => {
  const config = freezeDeep({ imageMiB: 8 / MiB, keepRecent: 1 });
  const images = freezeDeep([record(1, 0), record(2, 0), record(3, 0)]);
  const messages = freezeDeep([{ role: 'user', content: [image(3)] }]);
  const originals = structuredClone({ config, images, messages });
  const normalized = normalizeBudget(config);
  const report = analyze(messages, config);
  const plan = planReduction(images, config);
  normalized.imageMiB = 99;
  report.images[0].bytes = 100;
  plan.selected[0].bytes = 99;
  plan.kept[0].bytes = 88;
  assert.deepEqual({ config, images, messages }, originals);
});

test('计划输入、重复位置与非布尔 aggressive 显式验证', () => {
  assert.throws(() => analyze(null), /messages/);
  assert.throws(() => planReduction(null), /images/);
  assert.throws(() => planReduction([record(-1, 0)]), /seq/);
  assert.throws(() => planReduction([record(1, 0.5)]), /index/);
  assert.throws(() => planReduction([record(1, 0), record(1, 0)]), /重复/);
  assert.throws(() => planReduction([], {}, { aggressive: 'true' }), /aggressive/);
});
