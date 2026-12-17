import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  mode: { type: 'string' }, package: { type: 'string' },
  version: { type: 'string' }, 'dist-tag': { type: 'string', default: 'latest' },
} });
if (!['exists', 'verify'].includes(values.mode) || !values.package || !values.version) {
  throw new Error('用法：--mode exists|verify --package 包名 --version 版本 [--dist-tag latest|next]');
}
const spec = `${encodeURIComponent(values.package)}/${encodeURIComponent(values.version)}`;
async function get(path) {
  const response = await fetch(`https://registry.npmjs.org/${path}`, { signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`npm registry 查询失败：HTTP ${response.status}`);
  return response.json();
}
if (values.mode === 'exists') {
  // 只有明确的 404 才代表不存在；401/5xx/网络错误必须中止，不能误判为可发布。
  const data = await get(spec);
  if (data && data.version !== values.version) throw new Error('registry 返回了意外版本。');
  const exists = Boolean(data);
  console.log(exists ? `${values.package}@${values.version} 已发布，安全跳过。` : '版本尚未发布。');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `exists=${exists}\n`);
} else {
  let last = '未读取到版本';
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      const data = await get(spec);
      const tags = await get(`-/package/${encodeURIComponent(values.package)}/dist-tags`);
      last = `version=${data?.version ?? '(无)'} ${values['dist-tag']}=${tags?.[values['dist-tag']] ?? '(无)'}`;
      if (data?.version === values.version && tags?.[values['dist-tag']] === values.version) {
        console.log(`发布核验通过：${values.package}@${values.version}，${last}`);
        process.exit(0);
      }
    } catch (error) { last = error.message; }
    console.log(`registry 核验 ${attempt}/30：${last}；等待 10 秒。`);
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }
  throw new Error(`发布后轮询 30 次仍未确认 registry：${last}。先查 registry 再重跑，不要盲目更换版本。`);
}
