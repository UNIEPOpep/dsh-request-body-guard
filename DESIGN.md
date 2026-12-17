# 架构说明

本文说明请求体探测与减负（`dsh-request-body-guard`）1.0.0 的实现边界。包名为 `@uniepopep/dsh-request-body-guard`。

## 模块分工

完整目录见 [README：项目结构](./README.md#项目结构)。下表说明运行模块的职责；测试、开发脚本与工作流分别位于仓库根目录、`scripts/` 和 `.github/`，不随 npm 运行包分发。

| 模块 | 职责 |
| --- | --- |
| [policy.js](./policy.js) | 纯策略：校验预算、统计消息与图片、选择旧图候选，不读附件、不写会话 |
| [core.js](./core.js) | 合成发送前报告、维护报告缓存与预览令牌、复核并执行卸载 |
| [index.js](./index.js) | 连接 DSH 会话查询、维护锁、事件追加、持久化、人类命令与只读模型工具 |
| [client.js](./client.js) | 管理页、配置表单、侧栏入口、双语文案与交互状态 |
| [cordis.patch.yml](./cordis.patch.yml) | 注册插件和默认配置 |
| [package.json](./package.json) | 声明 Host/Client 导出、运行依赖、图标与发包白名单 |
| [locale/zh.json](./locale/zh.json)、[locale/en.json](./locale/en.json) | 插件中英文元数据；Client 交互文案由 `client.js` 维护 |

Host 通过注入的 `agents`、`sessions`、`sessionQuery`、`commands`、`tools` 服务工作。Client 使用宿主提供的 React 与界面扩展服务，并显式依赖 `remote.session`、`remote.commands`。

## 两条读取路径

**手动检查**先读取当前有效 surface 的事件，再通过 `deriveEventMessage` 得到消息投影。读取前后核对 surface 代次与事件序列，发现上下文漂移时拒绝本次结果。候选只来自当前有效投影中的 `user/message` 与 `tool/result` 图片，不选已卸载图片，也不从 shadowed 历史中挑图。

**发送前检查**使用 `llm/stream` 监听器读取冻结的 `GenerateOptions`，生成数字报告，不改写请求对象。启用 `enabled` 且 `providers` 为空或匹配当前 provider 时才进行该检查。默认 `observe` 在估算超预算后继续下游；`block` 对任一超预算标志返回 `REQUEST_BODY_BUDGET_EXCEEDED`。估算本身失败则返回 `REQUEST_BODY_CHECK_FAILED`，两种模式均停止该次下游调用。

监听器用 `{ prepend: true }` 注册。其他插件后注册的 prepend listener 仍可能排在它前面，因此不能把该监听器解释成不可绕过的全局网络闸门。

## 估算方法

基础估算为：

```text
消息估算 = UTF-8 字节数(JSON.stringify(messages))
每张保留图片的 Base64 估算 = 4 × ceil(附件字节数 / 3)
总估算 = 消息估算 + 保留图片 Base64 估算
```

只统计 `user`、`tool` 消息中未卸载的图片 Base64 与数量；完整消息 JSON 仍参与消息估算。附件字节元数据用于计算，不打开图片文件。

发送前报告在上述基础上增加可见 envelope 白名单的 JSON 字节估算：`system`、`tools`、`toolHistory`、`model`、`temperature`、`maxTokens`、`stop`、`reasoningEffort`。未知扩展与运行时对象不被当作传输内容。

这些结果标记为 `measurement: estimate-not-wire-bytes`。会话快照不含下一请求的动态系统提示和工具定义；发送前报告也不含供应商适配器最终裁图、重新封装、序列化和网络传输编码。它们不提供最终 wire bytes、token 数或服务端接收成功的保证。

## 预算与图片选择

默认启用检查，模式为 `observe`，总预算 8 MiB、图片 Base64 预算 5 MiB、图片上限 24 张、保护最近 5 张。供应商筛选默认空数组，表示所有路由。

普通预览按时间从旧到新选择图片，先满足图片字节与数量预算；若总估算也超限，则根据超出量增加旧图前缀。选择始终受 `keepRecent` 约束。`all-old` 预览选择全部非保护旧图，即使当前未超预算也可使用。

减重收益仅按选中图片的 Base64 估算累计，不额外承诺可省下多少 JSON 元数据。受保护图片、文字、工具定义等仍可能使总估算超限；预览通过剩余超限标志提示这一点，不强行卸载保护图片。

## 确认与持久化

检查和预览只读，允许目标会话运行。执行需要目标会话在线且空闲，并经过以下步骤：

1. 验证确认码存在、未过期、属于目标会话。
2. 检查目标会话空闲，再取得 `agent.runMaintenance` 维护锁。
3. 在锁内再次检查空闲并读取快照，验证指纹。
4. 先 flush，确认现有会话可保存；随后重读快照并再次核对指纹。
5. 消耗确认码，同步追加一条原生 `image/offload` 事件。
6. 再次 flush，保存成功才返回 `completed`。

指纹包含目标会话、surface 代次、有效消息、规范化预算和图片列表。确认码由随机字节产生，在内存中保留 10 分钟，不可跨会话使用；上下文或预算变化即失配。令牌在追加前消耗，避免追加后保存失败时重复写入。

若步骤 4 失败，不会追加卸载事件。若步骤 6 失败，返回 `applied-persistence-failed`，说明事件已经追加、持久化尚未确认，不能当作完全未执行。两种结果均不会删除原图附件、文字或原始消息。

## Client 与命令

`sidebar.panellist` 提供侧栏入口，`main` 承载独立管理页，`plugins.row.config` 承载原生配置表单。管理页通过人类命令 `/body-panel` 传递结构化请求，完成在线会话列表、检查、预览、执行与配置操作；不启动模型回合。

供人类直接使用的命令为 `/body-check`、`/body-reduce`、`/body-budget`。模型只能使用只读工具 `request_body_check`，没有对应的卸载工具。

Client 在切换会话、保存配置等操作时清理旧预览，忽略过时异步结果。配置保存经 DSH 配置编辑器完成；配置冲突保留草稿和读取时的 revision，避免无条件覆盖他人的配置。页面有异常边界；插件卸载时取消在途操作并释放注册。

## 数据生命周期

发送前缓存最多保留 128 个会话各自最近一份数字报告，超过上限淘汰较早条目。预览缓存同样有界，最多 128 条，按到期时间清理；报告与令牌都在插件重载后消失。

缓存报告排除图片列表、提示词和图片内容；预览令牌保存计划和消息指纹，不保存完整请求。插件不写独立请求报告文件。确认执行产生的 `image/offload` 由 DSH 原生会话事件持久化，影响后续上下文投影，不删除原始附件。

## 验证范围

运行 `node test.js`。现有 56 项 `node:test` 用例覆盖预算校验、字节估算、候选选择、确认码、维护锁、状态漂移、flush 失败、Host 命令与界面命令分发；测试使用隔离状态和服务替身，不代表所有真实供应商或 DSH 部署均已验证。

Client 额外执行纯转换函数与 lazy factory 注册/释放断言，检查插槽和双语键。它不渲染 React/DOM，不测浏览器布局或真实点击链路。真实 UI 验证需要在 DSH 页面中单独完成，不能用这组断言代替。
