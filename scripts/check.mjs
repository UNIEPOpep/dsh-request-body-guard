import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
assert.equal(pkg.name, '@uniepopep/dsh-request-body-guard');
assert.equal(pkg.private, undefined);
assert.equal(pkg.icon, './docs/assets/icon.png');
const patch = readFileSync(new URL('cordis.patch.yml', root), 'utf8');
assert.ok(patch.includes(pkg.name));
const client = readFileSync(new URL('client.js', root), 'utf8');
assert.ok(client.includes(`id: '${pkg.name}'`));
for (const dir of ['', 'scripts/']) {
  for (const file of readdirSync(new URL(dir || './', root)).filter(f => /\.(?:mjs|js)$/.test(f))) {
    const result = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(dir + file, root))], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
}
for (const lang of ['zh', 'en']) {
  const meta = JSON.parse(readFileSync(new URL(`locale/${lang}.json`, root), 'utf8')).meta;
  assert.equal(meta.title, lang === 'zh' ? '请求体探测与减负' : 'dsh-request-body-guard');
  assert.ok(meta.description);
}
const png = readFileSync(new URL('docs/assets/icon.png', root));
assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
assert.equal(png.readUInt32BE(16), 256);
assert.equal(png.readUInt32BE(20), 256);
console.log('语法、包名引用、双语元数据和图标检查通过。');
