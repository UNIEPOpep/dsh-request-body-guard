import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const args = ['pack', '--dry-run', '--json', '--ignore-scripts'];
// npm run 会提供 npm_execpath；直接 node 执行时也支持 Windows 的 npm.cmd。
const result = process.env.npm_execpath
  ? spawnSync(process.execPath, [process.env.npm_execpath, ...args], { encoding: 'utf8' })
  : spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
      encoding: 'utf8', shell: process.platform === 'win32',
    });
if (result.error || result.status !== 0) {
  throw new Error(`npm pack 预演失败：${result.error?.message || result.stderr || result.stdout}`);
}
const jsonStart = result.stdout.indexOf('[');
if (jsonStart < 0) throw new Error('npm pack 没有返回 JSON 清单。');
const packs = JSON.parse(result.stdout.slice(jsonStart));
if (packs.length !== 1) throw new Error('预期 npm pack 只返回一个包。');
const pack = packs[0];
if (pack.name !== pkg.name || pack.version !== pkg.version) throw new Error('打包元数据与 package.json 不一致。');
const files = new Set(pack.files.map(({ path }) => path.replaceAll('\\', '/')));
const required = [
  'package.json', 'index.js', 'client.js', 'core.js', 'policy.js', 'cordis.patch.yml',
  'README.md', 'CHANGELOG.md', 'LICENSE', 'locale/zh.json', 'locale/en.json',
  'docs/DETAIL.md', 'docs/assets/icon.png',
];
const missing = required.filter((file) => !files.has(file));
const forbidden = [...files].filter((file) =>
  /(^|\/)(\.git|\.github|node_modules|\.env(?:\..*)?|\.npmrc)(\/|$)/i.test(file)
  || /\.(?:pem|key|p12|pfx)$/i.test(file));
if (missing.length) throw new Error(`npm 包缺少必要文件：${missing.join('、')}`);
if (forbidden.length) throw new Error(`npm 包混入不应发布的文件：${forbidden.join('、')}`);
console.log(`打包预演通过：${pack.name}@${pack.version}，${files.size} 个文件，压缩后 ${pack.size} 字节。`);
for (const file of [...files].sort()) console.log(`  ${file}`);
