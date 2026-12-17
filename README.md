<p align="center">
  <img src="docs/assets/icon.png" alt="请求体探测与减负" width="104" height="104">
</p>

<h1 align="center">请求体探测与减负</h1>

<p align="center">
  <strong>先看清请求负担，再决定卸载哪些旧图片。</strong><br>
  dsh-request-body-guard
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@uniepopep/dsh-request-body-guard"><img src="https://img.shields.io/npm/v/@uniepopep/dsh-request-body-guard?style=flat&color=4D6BFE" alt="npm version"></a>
  <a href="https://github.com/UNIEPOpep/dsh-request-body-guard/issues"><img src="https://img.shields.io/github/issues/UNIEPOpep/dsh-request-body-guard?style=flat" alt="GitHub issues"></a>
</p>

DSH 插件，用于估算会话和发送前请求的体积，按预算提示或阻断超限请求，并让你预览、确认卸载旧图片。

**默认是 `observe`：超预算仍继续请求，不会自动卸载图片。** 图片减负需要你明确确认；原图附件保留，文字、代码与原始消息不删除。报告中的大小是估算值，不是最终网络请求体的实测值。

## 安装

通过 DSH 插件管理器安装 npm 包：

```bash
dsh plugin --profile desktop add @uniepopep/dsh-request-body-guard
```

这里的 `desktop` 是示例 profile；使用其他 profile 时换成自己的名称。也可在插件管理界面中添加包名 `@uniepopep/dsh-request-body-guard`。安装后确认插件已启用，并刷新现有 DSH 页面以加载 Client。

## 先检查，再减负

1. 在左侧栏面板列表打开 **请求体探测与减负**。
2. 选择在线会话，点击 **检查**，查看总估算、图片 Base64 估算、图片数量、预算及最近发送前报告。
3. 点击 **预览减重**，查看按旧图优先计算的候选方案；需要清理全部非保护旧图时，选择 **预览全部旧图**。
4. 核对卸载数量、保留数量、预计减少体积，以及卸载后仍可能超限的提示。
5. 等目标会话空闲后，点击 **确认执行**。

**检查和预览允许目标会话正在运行，只有执行卸载要求空闲。** 这些界面操作不启动模型回合。未在线的会话请先在侧栏打开。

预览有效期为 10 分钟，仅对应目标会话且只可使用一次。上下文、图片或预算变化后需要重新预览；插件重载也会清空预览。

## 预算与模式

在 **设置 → 插件 → 请求体探测与减负 → 配置** 中编辑预算，管理页也提供预算表单。保存配置无需模型参与，也不要求目标会话空闲。

| 配置 | 默认值 | 含义 |
| --- | --- | --- |
| `enabled` | `true` | 启用发送前检查 |
| `mode` | `observe` | 超预算时报告并继续；`block` 按估算在本机停止下游请求 |
| `totalMiB` | `8` | 总估算预算，单位 MiB |
| `imageMiB` | `5` | 保留图片的 Base64 估算预算，单位 MiB |
| `maxImages` | `24` | 保留图片数量上限 |
| `keepRecent` | `5` | 保护最近的图片数量 |
| `providers` | `[]` | 空数组检查所有供应商路由；非空时按 provider 标识精确匹配 |

1 MiB = 1,048,576 字节。`keepRecent` 不能大于 `maxImages`。关闭 `enabled` 只关闭发送前监听中的检查，手动检查和预览仍可使用。

两种模式都不会自动卸图。`observe` 对超预算放行；若消息或图片元数据非法而无法估算，两种模式都会返回 `REQUEST_BODY_CHECK_FAILED`。`block` 超预算时返回 `REQUEST_BODY_BUDGET_EXCEEDED`，不会替你修改历史。

## 如何理解估算

| 报告 | 统计范围 | 主要边界 |
| --- | --- | --- |
| 当前会话快照 | 当前有效上下文的消息 JSON 与保留图片 | 不含下一次请求才动态生成的系统提示和工具定义 |
| 最近发送前报告 | Host 在 `llm/stream` 入口可见的消息、系统提示、工具等请求字段 | 不可见供应商适配器后续裁图、封装与传输编码 |

图片体积按附件字节数换算 Base64 大小，不读取原图内容。总估算还包括消息 JSON 和可见元数据，因此卸载图片后总量仍可能超预算。文字或工具定义占用过大时，请使用 DSH 原生上下文精简功能。

`block` 依据本插件观察到的请求生效，不能保证所有供应商最终请求均低于限制，也不能保证服务端接受请求。详见 [架构与计量边界](./DESIGN.md)。

## 命令与模型工具

日常使用以界面为主，也保留以下人类命令；它们直接执行，不启动模型：

| 命令 | 用途 |
| --- | --- |
| `/body-check` | 检查当前会话，并查看可用的最近发送前报告 |
| `/body-reduce` | 预览按旧图优先满足预算的卸载方案 |
| `/body-reduce all-old` | 预览全部非保护旧图 |
| `/body-reduce apply <token>` | 确认执行对应预览 |
| `/body-budget` | 查看配置 |
| `/body-budget set <JSON object>` | 校验并保存配置补丁 |

模型工具 `request_body_check` 只读，可检查当前或指定在线会话，**没有卸图执行权限**。

## 数据与保存

图片减负通过 DSH 原生 `image/offload` 事件改变后续上下文投影，原图附件和原始历史保留。它不等于删除原图，也不以释放磁盘空间为目标。

发送前报告只在内存中保存，最多保留 128 个会话各自最近一份报告；插件重载后清空。报告不保存消息正文或图片内容。卸载事件由 DSH 会话历史持久化。

执行在维护锁中复核预览，并检查保存结果。如果出现“卸载事件已追加，但持久化失败”，本次确认码已消耗，不能把它当作未执行再次提交；请先检查会话保存状态。处理方法见 [故障排查](./docs/troubleshooting.md)。

## 开发与验证

```bash
git clone https://github.com/UNIEPOpep/dsh-request-body-guard.git
cd dsh-request-body-guard
npm install
node test.js
```

宿主依赖 `@deepseek-ai/schemastery`，Client 使用 DSH 提供的 React。源码直接作为插件入口，无需额外编译。

现有测试入口包含 56 项 `node:test` 用例，并执行 Client 纯函数和注册断言。**Client 注册检查不渲染 React/DOM，不代表真实 UI、浏览器交互或视觉验收通过。** 贡献前请阅读 [参与贡献](./CONTRIBUTING.md)。

## 文档与反馈

- [功能说明](./docs/DETAIL.md)：界面、命令、配置和操作边界。
- [架构说明](./DESIGN.md)：估算方式、数据流、确认令牌与持久化。
- [故障排查](./docs/troubleshooting.md)：空闲要求、过期预览、超预算和保存失败。
- [更新记录](./CHANGELOG.md)：公开版本变更。
- [安全策略](./SECURITY.md)：数据访问范围与漏洞报告方式。

普通问题请到 [GitHub Issues](https://github.com/UNIEPOpep/dsh-request-body-guard/issues)，附 DSH 版本、插件版本、操作系统、操作步骤和脱敏后的错误文字。不要提交原始会话、图片或凭据。

## 许可证

Copyright (C) 2026 [UNIEPOpep](https://github.com/UNIEPOpep)。本项目以 **GNU Affero General Public License v3.0 only（AGPL-3.0-only）** 发布，完整条款见 [LICENSE](./LICENSE)。

使用、修改与分发须遵守许可证，包括适用的源代码提供义务；将修改版作为网络服务提供给他人时，也请核对 AGPL 的相应要求。
