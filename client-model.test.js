import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// 只验证真实 lazy factory 的注册与释放；不模拟 React/DOM，也不声称完成视觉验收。
const source = await readFile(new URL('./client.js', import.meta.url), 'utf8');
// 直接运行 Client 中同一段纯转换函数，不复制解析算法，也不执行组件。
const defaultsStart = source.indexOf('    const defaults =');
const defaultsEnd = source.indexOf('    const copy =', defaultsStart);
const conversionStart = source.indexOf('    const draftOf =');
const conversionEnd = source.indexOf('    function unwrap(', conversionStart);
assert.ok(defaultsStart >= 0 && defaultsEnd > defaultsStart
  && conversionStart >= 0 && conversionEnd > conversionStart);
const conversion = vm.runInNewContext(source.slice(defaultsStart, defaultsEnd)
  + source.slice(conversionStart, conversionEnd) + '\n({ draftOf, patchOf })');
const providers = ['openai', 'anthropic', 'provider-n', '中文供应商'];
assert.equal(conversion.draftOf({ providers }).providers, providers.join('\n'));
assert.deepEqual(Array.from(conversion.patchOf(conversion.draftOf({ providers })).providers), providers);
assert.deepEqual(Array.from(conversion.patchOf({ ...conversion.draftOf({}),
  providers: ' openai\n anthropic,openai\n' }).providers), ['openai', 'anthropic']);
assert.deepEqual(Array.from(conversion.patchOf(conversion.draftOf({ providers: [] })).providers), []);
for (const patch of [{ totalMiB: '' }, { imageMiB: 0 }, { maxImages: 1.5 }, { keepRecent: -1 }]) {
  assert.equal(conversion.patchOf({ ...conversion.draftOf({}), ...patch }), null);
}
let lazy;
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(value) { lazy = value; } } } });
assert.equal(lazy.id, '@uniepopep/dsh-request-body-guard');
const required = [];
const plugin = lazy.factory(name => {
  required.push(name);
  // 注册时不调用任何 React API；渲染由真实浏览器验收。
  return Object.freeze({});
});
assert.deepEqual(required, ['react']);
assert.deepEqual(Array.from(plugin.inject), ['slots', 'layout', 'locale', 'remote', 'remote.session', 'remote.commands']);
// Cordis 对 remote 子命名空间分别检查注入权限；仅注入父服务不足以访问它们。
for (const [, namespace] of source.matchAll(/ctx\.remote\.([A-Za-z]+)\./g)) {
  assert.ok(plugin.inject.includes('remote.' + namespace), `missing remote dependency: ${namespace}`);
}
const registrations = [];
const cleanups = [];
const locales = [];
const ctx = {
  layout: {}, remote: {},
  effect(callback) { cleanups.push(callback()); },
  locale: {
    register(ns, dicts) {
      locales.push({ ns, dicts });
      return () => { locales.pop(); };
    },
  },
  slots: {
    inject(owner, callback) { cleanups.push(callback()); },
    register(options, component) {
      assert.equal(typeof component, 'function');
      const entry = { ...options };
      registrations.push(entry);
      return () => { registrations.splice(registrations.indexOf(entry), 1); };
    },
  },
};
plugin.apply(ctx);
assert.equal(registrations.length, 3);
assert.equal(registrations.find(row => row.name === 'main').key, 'body-budget-guard');
assert.equal(registrations.find(row => row.name === 'plugins.row.config').key,
  '@uniepopep/dsh-request-body-guard#local-request-body-guard');
assert.equal(registrations.find(row => row.name === 'sidebar.panellist').id, 'body-budget-guard');
assert.equal(typeof registrations.find(row => row.name === 'sidebar.panellist').label, 'function');
assert.equal(registrations.some(row => row.name === 'sidebar.footer.action'), false);
assert.equal(registrations.some(row => row.name === 'conversation.composer.dock'), false);
assert.deepEqual(Object.keys(locales[0].dicts.zh).sort(), Object.keys(locales[0].dicts.en).sort());
assert.ok(Object.values(locales[0].dicts.zh).every(value => typeof value === 'string' && value));
assert.ok(Object.values(locales[0].dicts.en).every(value => typeof value === 'string' && value));
for (const cleanup of cleanups.reverse()) cleanup?.();
assert.equal(registrations.length, 0);
assert.equal(locales.length, 0);
console.log('Client lazy factory、三处插槽、双语键与注册释放检查通过；未渲染 UI。');
