import { readFileSync, appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  tag: { type: 'string' }, prerelease: { type: 'boolean', default: false },
  'dry-run': { type: 'boolean', default: false },
} });
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
if (pkg.name !== '@uniepopep/dsh-request-body-guard' || pkg.private === true) {
  throw new Error('发布包必须是公开的 @uniepopep/dsh-request-body-guard。');
}
const semver = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const version = pkg.version;
const match = typeof version === 'string' && version.match(semver);
if (!match || match[4]?.split('.').some((part) => /^[0-9]+$/.test(part) && /^0[0-9]/.test(part))) {
  throw new Error(`无效的 SemVer 版本：${version}`);
}
if (values.tag !== `v${version}`) throw new Error(`标签 ${values.tag} 与 package.json 的 v${version} 不一致。`);
const hasChangelogHeading = readFileSync('CHANGELOG.md', 'utf8').split(/\r?\n/).some((line) => {
  const heading = line.match(/^##[ \t]+(?:\[([^\]]+)\]|([^ \t]+))(?:[ \t]+.*)?$/);
  return heading && (heading[1] ?? heading[2]) === version;
});
if (!hasChangelogHeading) throw new Error(`CHANGELOG.md 缺少 ## [${version}] 小节。`);
const outputs = {
  version, package: pkg.name,
  dist_tag: match[4] || values.prerelease ? 'next' : 'latest',
  should_publish: String(!values['dry-run']),
};
for (const [key, value] of Object.entries(outputs)) {
  console.log(`${key}=${value}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}
