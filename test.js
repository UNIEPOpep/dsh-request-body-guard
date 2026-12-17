// 同进程运行内置node:test，兼容不能创建测试worker的Windows沙箱。
await import('./policy.test.js');
await import('./core.test.js');
await import('./integration.test.js');
await import('./ui-host.test.js');
await import('./client-model.test.js');
