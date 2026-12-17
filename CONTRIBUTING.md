# 参与贡献

这个插件的目标很集中：把估算说清楚，把图片减负交给用户确认。欢迎修复缺陷、补充测试和改善文档。

## 开始之前

- 发现问题：到 [GitHub Issues](https://github.com/UNIEPOpep/dsh-request-body-guard/issues) 附 DSH 版本、插件版本、操作系统、复现步骤和完整错误文字。
- 新功能或较大改动：先说明使用场景、现在的限制与预期行为，便于判断范围。
- 安全问题：按 [安全策略](./SECURITY.md) 私下报告，不要在公开 issue 上传敏感材料。

不需要提供真实会话原文。请用最小的虚构消息或元数据复现，隐藏图片、路径、用户标识和凭据。

## 开发环境

```bash
git clone https://github.com/UNIEPOpep/dsh-request-body-guard.git
cd dsh-request-body-guard
npm install
node test.js
```

项目使用 ES Modules 和 Node.js 内置测试框架，没有额外编译步骤。Host 依赖 `@deepseek-ai/schemastery`，浏览器侧 React 与界面服务由 DSH 提供。测试用 Node.js 版本应与所使用的 DSH 运行环境兼容。

需要本地交互验证时，将工作副本添加到测试用的 DSH profile：

```bash
dsh plugin --profile desktop add "$(pwd)"
```

`desktop` 是示例，请按实际 profile 替换。也可在插件管理界面选择工作副本目录。修改 Host 后重载插件；修改 Client 后确认插件已重载，并刷新已有页面。

## 修改应落在哪一层

先看 [README：项目结构](./README.md#项目结构) 定位文件，再按下表选择修改位置。

| 文件 | 适合的修改 |
| --- | --- |
| [policy.js](./policy.js) | 预算、字节估算和纯候选选择 |
| [core.js](./core.js) | 预览令牌、缓存、指纹、维护流程和持久化结果 |
| [index.js](./index.js) | DSH 服务适配、命令、工具、发送前监听 |
| [client.js](./client.js) | 表单、管理页、插槽、交互和中英文文案 |
| [locale/zh.json](./locale/zh.json)、[locale/en.json](./locale/en.json) | 插件中英文元数据 |
| [scripts/check.mjs](./scripts/check.mjs)、[scripts/verify-package.mjs](./scripts/verify-package.mjs) | 包约定与打包清单检查 |
| [.github/workflows/](./.github/workflows/)、[.github/scripts/](./.github/scripts/) | CI、静态分析与发布自动化 |
| [docs/](./docs/)、根目录 Markdown | 使用、故障排查、架构与维护文档 |

遵循现有 Host/Client 分工；界面使用 DSH 的组件、主题变量和生命周期清理方式。涉及宿主 API 时先核对实际接口，不以 mock 能通过作为接口存在的证据。

## 必须保留的行为边界

- 所有请求体大小都称为估算，不声称测得最终 wire bytes。
- 默认 `observe`，预算超限不自动修改会话；`block` 同样不自动卸图。
- 检查与预览只读、允许目标运行；仅确认执行要求空闲，并在维护锁内复核。
- 保留原图附件、原始消息、文字和代码；卸载写入原生 `image/offload` 事件。
- 模型工具只读，不增加可绕过人类确认的卸图入口。
- 令牌过期、上下文漂移、取消和配置重载均要明确处理；事件已追加但保存失败不能报成成功，也不能鼓励重复提交。

## 提交前验证

在仓库根目录运行以下门禁，并在 PR 中记录实际结果：

```bash
npm run check
npm test
npm run pack:dry
```

`npm test` 运行 [test.js](./test.js)，依次加载仓库根目录的五个测试文件。当前入口有 56 项 `node:test` 用例，覆盖策略、核心、Host 集成与管理页命令；Client 另有纯转换函数和 lazy factory 注册/释放断言。`check` 和 `pack:dry` 分别对应 [语法与包约定检查](./scripts/check.mjs) 和 [打包清单检查](./scripts/verify-package.mjs)。

**Client 注册断言不渲染 React/DOM，不是 UI 测试。** 涉及界面时，另行在 DSH 中检查侧栏入口、在线会话选择、运行中检查和预览、空闲确认、配置保存及错误文案，并记录哪些场景实际做过。不要把未做的交互或供应商验证写成已通过。

为新增行为或修复的缺陷添加能验证契约的断言。一个 PR 聚焦一件事，说明问题、改动后的行为与验证范围；界面变化可附脱敏截图。同步修正文档中受影响的默认值、命令和限制。

## 文档风格

使用中文优先、具体且可核验的说明。公开文档不写个人机器路径、会话标识、内部开发过程或未验证的兼容性承诺。公开版本变更写入 [更新记录](./CHANGELOG.md)，设计与数据一致性见 [架构说明](./DESIGN.md)。
