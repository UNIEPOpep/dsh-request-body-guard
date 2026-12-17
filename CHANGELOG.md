# 更新记录

本文件记录请求体探测与减负（`dsh-request-body-guard`）的公开版本变更。

## [1.0.0] - 2026-12-17

首次公开发布，npm 包名为 `@uniepopep/dsh-request-body-guard`。

- 提供当前有效会话快照与发送前请求的体积估算，展示总量、图片 Base64、数量及预算状态。
- 默认以 `observe` 模式报告超预算；可选 `block` 按估算在本机阻止超预算的下游请求。两种模式均不会自动卸载图片。
- 提供在线会话管理页、原生配置表单，以及检查、普通预览、全部旧图预览和人工确认执行。
- 按旧图优先减负并保护最近图片；仅执行阶段要求目标会话空闲，通过维护锁、快照指纹和一次性确认码核对状态。
- 以 DSH 原生 `image/offload` 事件卸载图片投影，保留原图附件、文字、代码及原始消息，并明确报告持久化失败。
- 提供 `/body-check`、`/body-reduce`、`/body-budget` 人类命令与只读模型工具 `request_body_check`。
- 提供中文优先的使用、架构、贡献、安全与故障排查文档。

估算不代表最终网络请求体大小。现有测试入口含 56 项 `node:test` 用例与 Client 纯函数/注册断言，后者未渲染真实 UI。

[1.0.0]: https://github.com/UNIEPOpep/dsh-request-body-guard/releases/tag/v1.0.0
