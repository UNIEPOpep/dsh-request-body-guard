<p align="center">
  <img src="docs/assets/icon.png" alt="请求体探测与减负" width="104" height="104">
</p>

<h1 align="center">DSH Request Body Guard   请求体探测与减负</h1>

<p align="center">
  <strong>先看清请求体，再决定如何减负</strong><br></p>

<p align="center">
  <img src="https://img.shields.io/badge/DeepSeek Harness-%E2%89%A50.2.2--rc.2-blue" alt="DeepSeek Harness">
  <a href="https://github.com/UNIEPOpep/dsh-request-body-guard/releases/latest"><img src="https://img.shields.io/npm/v/@uniepopep/dsh-request-body-guard?style=flat&label=Latest%20Release&color=4D6BFE" alt="Latest Release"></a>
  <img src="https://img.shields.io/npm/dt/@uniepopep/dsh-request-body-guard?style=flat&label=Total%20Downloads&color=4D6BFE" alt="Total downloads">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue" alt="License"></a>
  <a href="https://github.com/UNIEPOpep/dsh-request-body-guard/actions/workflows/ci.yml"><img src="https://github.com/UNIEPOpep/dsh-request-body-guard/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/UNIEPOpep/dsh-request-body-guard"><img src="https://img.shields.io/github/stars/UNIEPOpep/dsh-request-body-guard?style=social" alt="Stars"></a>
</p>

> DeepSeek Harness 插件，用于估算会话和发送前请求体的体积，按预算提示或阻断超限请求体，并让你预览、确认减负。

---

## 它解决什么问题

你是否遇到过`request body too large`报错，哪怕已经用上了各种自动压缩插件？

你是否迫不得已仓促开新对话，浪费新建缓存的token，或者浪费时间重新搭上下文？

这个插件做的事（当前版本专注请求体**图片减负**）：
- **请求体探测：** 查看请求体大小总估算、图片 Base64 大小估算、图片数量、预算及最近发送前报告
- **经授权减负：** 查看优先卸载旧图的候选方案，核对卸载数量、保留数量、预计减少体积，**用户手动确认执行**
- **自定义配置：** 用户可自定义是否启用发送前检查、观察/阻断模式、请求体总预算、图片预算、保留图片数量上限等

## 使用方法

1. 在左侧栏面板列表打开 **请求体探测与减负**；
2. 选择在线会话，点击 **检查**，查看请求体大小总估算、图片 Base64 大小估算、图片数量、预算及最近发送前报告；
3. 点击 **预览减重**，查看优先卸载旧图的候选方案；需要清理全部非保护旧图时，选择 **预览全部旧图**；
4. 核对卸载数量、保留数量、预计减少体积；
5. 等目标会话空闲后，点击 **确认执行**。

 图片减负需要你明确确认；原图附件保留，文字、代码与原始消息不删除。报告中的大小是估算值，不是最终网络请求体的实测值。
 
**检查和预览允许目标会话正在运行，只有执行卸载要求目标会话空闲。** 未在线的会话请先在侧栏打开一遍。

预览有效期为 10 分钟，仅对应目标会话且只可使用一次。上下文、图片或预算变化后需要重新预览；插件重载也会清空预览。

## 预算与模式

在左侧栏面板列表**请求体探测与减负**中编辑配置。

| 配置 | 默认值 | 含义 |
| --- | --- | --- |
| `enabled` | `true` | 启用发送前检查 |
| `mode` | `observe` | **默认是 `observe`模式：仅观察，对超预算也放行，不会自动卸载图片。** `block`模式会**自动阻断**超预算请求体。两种模式都不会自动卸图。 |
| `totalMiB` | `8` | 请求体大小总预算，单位 MiB |
| `imageMiB` | `5` | 保留图片的 Base64 大小预算，单位 MiB |
| `maxImages` | `24` | 保留图片数量上限 |
| `keepRecent` | `5` | 保护最近的图片数量 |
| `providers` | `[]` | 空数组检查所有供应商路由；非空时按 provider 标识精确匹配 |

1 MiB = 1,048,576 字节。`keepRecent` 不能大于 `maxImages`。关闭 `enabled` 只关闭发送前监听中的检查，手动检查和预览仍可使用。

`observe` 对超预算放行；若消息或图片元数据非法而无法估算，两种模式都会返回 `REQUEST_BODY_CHECK_FAILED`。`block` 超预算时返回 `REQUEST_BODY_BUDGET_EXCEEDED`，不会替你卸载。

### 如何理解估算

| 报告 | 统计范围 | 主要边界 |
| --- | --- | --- |
| 当前会话快照 | 当前有效上下文的消息 JSON 与保留图片 | 不含下一次请求才动态生成的系统提示和工具定义 |
| 最近发送前报告 | Host 在 `llm/stream` 入口可见的消息、系统提示、工具等请求字段 | 不可见供应商适配器后续裁图、封装与传输编码 |

图片体积按附件字节数换算 Base64 大小，不读取原图内容。总估算还包括消息 JSON 和可见元数据，因此卸载图片后总量仍可能因文字或工具定义占用过大超预算。

`block` 依据本插件观察到的请求生效，不能保证所有供应商最终请求均低于限制，也不能保证服务端接受请求。详见 [架构与计量边界](./DESIGN.md)。

## 命令与模型工具

日常使用以界面为主，也保留以下命令；它们可以在对话框中直接执行，不消耗token：

| 命令 | 用途 |
| --- | --- |
| `/body-check` | 检查当前会话，并查看可用的最近发送前报告 |
| `/body-reduce` | 预览优先卸载旧图的卸载方案 |
| `/body-reduce all-old` | 预览全部非保护旧图 |
| `/body-reduce apply <token>` | 确认执行对应预览 |
| `/body-budget` | 查看配置 |
| `/body-budget set <JSON object>` | 校验并保存配置补丁 |

模型工具 `request_body_check` 只读，可检查当前或指定在线会话，**没有卸载执行权限**。

## 数据与保存

图片卸载减负通过 DSH 原生 `image/offload` 事件改变后续上下文投影，原图附件和原始历史保留。它不等于删除原图，也不以释放磁盘空间为目标。

发送前报告只在内存中保存，最多保留 128 个会话各自最近一份报告；插件重载后清空。报告不保存消息正文或图片内容。卸载事件由 DSH 会话历史持久化。

执行在维护锁中复核预览，并检查保存结果。如果出现“卸载事件已追加，但持久化失败”，本次确认码已消耗，不能把它当作未执行再次提交；请先检查会话保存状态。处理方法见 [故障排查](./docs/troubleshooting.md)。

## 快速开始

### 从 npm 安装

```bash
dsh plugin --profile desktop add @uniepopep/dsh-request-body-guard
```
用 pnpm 直接装也一样（profile 里的包名就是 npm 包名）：

```bash
pnpm add @uniepopep/dsh-request-body-guard --dir ~/.dsh/profiles/desktop
```

这里的 `desktop` 是示例 profile；使用其他 profile 时换成自己的名称。也可在插件管理界面中添加包名 `@uniepopep/dsh-request-body-guard`。安装后确认插件已启用，并刷新现有 DSH 页面以加载 Client。

### 从本地目录安装

```bash
dsh plugin --profile desktop add </path/to/dsh-request-body-guard>
```

也可以直接在插件管理界面里填「本地插件目录」的绝对路径。

## 兼容性

| 项目             | 要求                                                  |
| ---------------- | ----------------------------------------------------- |
| DeepSeek Harness | ≥ 0.2.2-rc.2（插件作者的版本；更早的版本不保证可用） |
| 平台             | Web / 桌面端（作者为桌面端，Web端未测试）             |
| 宿主依赖         | 仅 DSH 原生依赖，不引入任何第三方运行时          |

## 项目结构

```text
dsh-request-body-guard/
├── index.js                    # Host 入口：服务适配、命令、工具与发送前检查
├── client.js                   # Client 入口：管理页、配置表单与侧栏入口
├── core.js                     # 报告缓存、预览令牌与卸载执行流程
├── policy.js                   # 预算校验、体积估算与旧图候选选择
├── cordis.patch.yml            # 插件注册与默认配置
├── package.json                # 包元数据、导出、依赖与 npm 脚本
├── locale/                     # 插件中英文元数据
│   ├── zh.json
│   └── en.json
├── test.js                     # 统一测试入口
├── policy.test.js              # 预算与候选选择测试
├── core.test.js                # 报告、预览与执行流程测试
├── integration.test.js         # Host 集成测试
├── ui-host.test.js             # 管理页 Host 命令测试
├── client-model.test.js        # Client 纯函数与注册断言（不渲染 UI）
├── scripts/
│   ├── check.mjs               # 语法、包约定、双语元数据与图标检查
│   ├── verify-package.mjs      # npm 实际打包清单检查
│   └── make-icon.py            # PNG 图标生成（需要 Python 与 Pillow）
├── .github/
│   ├── workflows/
│   │   ├── ci.yml             # 三平台检查、测试与打包预演
│   │   ├── publish.yml        # 标签校验与 npm 发布
│   │   ├── codeql.yml         # CodeQL 分析
│   │   └── ossar.yml          # OSSAR 静态分析
│   └── scripts/
│       ├── verify-release.mjs # 标签、版本与更新记录校验
│       └── npm-registry.mjs   # npm 版本存在性与发布结果核验
├── docs/
│   ├── DETAIL.md              # 插件详情与操作说明
│   ├── troubleshooting.md     # 故障排查
│   ├── releasing.md           # 维护者发布说明
│   └── assets/icon.png        # 插件图标
├── README.md                  # 项目入口与使用说明
├── DESIGN.md                  # 架构、数据流与一致性边界
├── CONTRIBUTING.md            # 开发、贡献与验证约定
├── SECURITY.md                # 安全边界与漏洞报告
├── CHANGELOG.md               # 公开版本更新记录
└── LICENSE                    # AGPL-3.0-only 许可证
```

源码直接作为插件入口，无需额外编译。模块职责见 [架构说明](./DESIGN.md#模块分工)，修改与验证约定见 [参与贡献](./CONTRIBUTING.md)，工作流与发包步骤见 [维护者发布说明](./docs/releasing.md)。

以上是源码仓库布局；npm 安装包按 [package.json](./package.json) 的 `files` 白名单收录运行文件、图标和公开文档，不包含测试、开发脚本或 GitHub 工作流。

## 开发与验证

```bash
git clone https://github.com/UNIEPOpep/dsh-request-body-guard.git
cd dsh-request-body-guard
npm install
node test.js
```

宿主依赖 `@deepseek-ai/schemastery`，Client 使用 DSH 提供的 React。源码直接作为插件入口，无需额外编译。

现有测试入口包含 56 项 `node:test` 用例，并执行 Client 纯函数和注册断言。**Client 注册检查不渲染 React/DOM，不代表真实 UI、浏览器交互或视觉验收通过。** 

## 参与贡献

欢迎 issue 和 PR。贡献前请阅读 [参与贡献](./CONTRIBUTING.md)。提交前请确保：

1. 本地测试通过
2. 新增行为有对应的断言
3. **尽量不**引入运行时依赖

有大改动先开个 issue 聊聊，避免白写。

## 文档与反馈

- [功能说明](./docs/DETAIL.md)：界面、命令、配置和操作边界。
- [架构说明](./DESIGN.md)：估算方式、数据流、确认令牌与持久化。
- [故障排查](./docs/troubleshooting.md)：空闲要求、过期预览、超预算和保存失败。
- [更新记录](./CHANGELOG.md)：公开版本变更。
- [安全策略](./SECURITY.md)：数据访问范围与漏洞报告方式。

普通问题请到 [GitHub Issues](https://github.com/UNIEPOpep/dsh-request-body-guard/issues)，附 DSH 版本、插件版本、操作系统、复现步骤和报错信息。不要提交原始会话、图片或凭据。

## 许可证

Copyright (C) 2026 [UNIEPOpep](https://github.com/UNIEPOpep)。

本项目以 **GNU Affero General Public License v3.0** 发布，全文见 [LICENSE](./LICENSE)。

你可以自由使用、修改、分发，包括商用；条件是保留作者署名、版权与许可证声明，并且如果你把它作为网络服务提供给他人使用，必须同样以 AGPL-3.0 公开你修改后的源代码。完整条款以 LICENSE 为准。
