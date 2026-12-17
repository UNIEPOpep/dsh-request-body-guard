# 维护者发布说明

仓库：[UNIEPOpep/dsh-request-body-guard](https://github.com/UNIEPOpep/dsh-request-body-guard)。npm 包：[`@uniepopep/dsh-request-body-guard`](https://www.npmjs.com/package/@uniepopep/dsh-request-body-guard)。首个公开版本为 `1.0.0`，许可证为 `AGPL-3.0-only`。

## 本地与 CI 门禁

仓库布局见 [README：项目结构](../README.md#项目结构)。运行入口在根目录，开发检查脚本位于 [scripts/](../scripts/)，CI、发布与静态分析工作流位于 [.github/workflows/](../.github/workflows/)，发布辅助脚本位于 [.github/scripts/](../.github/scripts/)。这些测试、开发脚本和工作流仅存在于源码仓库，不包含在 npm 安装包中；维护与发布操作应在完整 Git 工作副本中执行。

使用 Node.js 22 或更高版本。在仓库根目录运行：

```bash
npm run check
npm test
npm run pack:dry
node .github/scripts/verify-release.mjs --tag v1.0.0 --dry-run
```

`check` 检查 JavaScript 语法与包约定；`test` 运行 `node test.js`；`pack:dry` 执行 `npm pack --dry-run --json --ignore-scripts`，校验运行文件、清单、许可证、中英文本地化、详情页和 PNG 图标都在包里，并拒绝 `.github`、`.npmrc`、环境变量文件和私钥等文件。不会生成 tarball，也不会上传 npm。无需安装依赖即可运行现有隔离测试。

持续集成由 [ci.yml](../.github/workflows/ci.yml) 在推送 `main`、面向 `main` 的 PR 和手工触发时，在 Ubuntu、Windows、macOS 上使用 Node.js 22 跑完这三个门禁。[publish.yml](../.github/workflows/publish.yml) 负责标签验证与 npm 发布；[CodeQL](../.github/workflows/codeql.yml) 和 [OSSAR](../.github/workflows/ossar.yml) 为独立静态分析工作流。

## 首次发布与认证

本地 `npm whoami --registry https://registry.npmjs.org` 返回 401 表示当前本地 npm 会话未认证；它不能判断 GitHub Actions 的 OIDC 权限。其他包已配置的 trusted publisher 不会自动授权本包。

自动工作流只使用 npm Trusted Publishing，不读取 `NPM_TOKEN` 或其他长期发布 token，也不调用 `npm whoami` 作为 OIDC 前置条件。npm 官方要求 npm CLI 至少 `11.5.1`、Node.js 至少 `22.14.0`；发布 job 使用 Node.js 24 并检查 npm 版本，CI 和发布前验证使用 Node.js 22。详见 [npm 官方 Trusted Publishing 文档](https://docs.npmjs.com/trusted-publishers/)。

npm 官方 [`npm trust` 前置条件](https://docs.npmjs.com/cli/v12/commands/npm-trust#prerequisites)明确要求包已存在于 registry。因此尚未发布过的本包，先由维护者完成一次本地网页认证和首次发布，再配置本包的 trusted publisher。流程中的网页登录、双因素认证直接在 npm 或浏览器完成，不把密码、验证码或 Cookie 写入仓库、工作流或聊天：

```bash
npm login --auth-type=web --registry https://registry.npmjs.org
npm whoami --registry https://registry.npmjs.org
npm run check
npm test
npm run pack:dry
node .github/scripts/verify-release.mjs --tag v1.0.0 --dry-run
npm publish --access public --registry https://registry.npmjs.org
```

以上最后一条是真实发布命令；前面任一步失败立即停止。首次本地发布通常没有 GitHub Actions provenance，不要在本地强加 `--provenance`。首发后即可为后续新版本使用下方 OIDC 工作流并生成 provenance；已发布的 `1.0.0` 不能覆盖为另一份产物。不要为了创建包名而先发无功能占位版本。

首次发布后，进入本包 npm 页面 **Settings → Trusted publishing → Add trusted publisher → GitHub Actions**，填写：

| 字段 | 精确值 |
| --- | --- |
| Organization or user | `UNIEPOpep` |
| Repository | `dsh-request-body-guard` |
| Workflow filename | `publish.yml` |
| Environment | **留空** |

发布 job 只授予 `contents: read` 与 `id-token: write`，不设置 GitHub environment。若以后需要 environment，必须同时修改 npm trusted publisher 与工作流，让 OIDC claim 完全匹配。使用 GitHub 托管 runner；本流程不依赖自托管 runner。

## 发布 Release

先把准备发布的内容、准确版本与对应 `CHANGELOG.md` 小节提交到仓库。标签必须严格等于 `v` 加包版本，如 `v1.0.0`；CHANGELOG 必须包含 `## [1.0.0]`（可跟日期），`1.0.10` 不能替代 `1.0.0`。

下面是维护者的完整命令接口。确认当前分支、提交及远端正确后使用；推送和创建 Release 会修改 GitHub，发布 Release 会触发真实 npm 发布：

```bash
git status --short
npm run check
npm test
npm run pack:dry
node .github/scripts/verify-release.mjs --tag v1.0.0 --dry-run
git tag v1.0.0
git push origin main
git push origin v1.0.0
```

先通过手工 dry run 验证标签：

```bash
gh workflow run publish.yml --repo UNIEPOpep/dsh-request-body-guard --ref main -f tag=v1.0.0 -f dry_run=true
gh run list --repo UNIEPOpep/dsh-request-body-guard --workflow publish.yml
gh run watch RUN_ID --repo UNIEPOpep/dsh-request-body-guard --exit-status
```

创建 Release（`release: published`）会自动发布；单独推标签或保存 draft 不会发布：

```bash
gh release create v1.0.0 --repo UNIEPOpep/dsh-request-body-guard --verify-tag --title v1.0.0 --notes-file CHANGELOG.md
```

需要重跑已经存在的 Release，可手工触发真实发布：

```bash
gh workflow run publish.yml --repo UNIEPOpep/dsh-request-body-guard --ref main -f tag=v1.0.0 -f dry_run=false
```

`workflow_dispatch` 的 `dry_run` 默认 `true`；整个 publish job 会跳过，既不查询 registry，也不请求发布身份。正式发布会先验证标签、版本与 CHANGELOG，然后运行 `check`、`test`、`pack:dry`，固定已验证的提交 SHA，并在 publish job 中于 `npm publish` 前再次运行三个门禁。工作流只有 npm registry 明确返回 404 才视为未发布；401、5xx 和网络错误会中止。已存在的版本安全跳过，不尝试覆盖 npm 上的内容。

正式版使用 `npm publish --access public --provenance --tag latest`。包版本包含 SemVer 预发布部分（如 `1.1.0-rc.1`），或 GitHub Release 标为 prerelease 时，自动改用 `--tag next`。发布后最多轮询 30 次、每次间隔 10 秒，同时确认版本与 `latest`/`next` 标签；网络超时可能使总用时超过五分钟。

## 只读核验与失败处理

以下命令固定查询 npm 官方 registry，避免本机镜像延迟：

```bash
npm view @uniepopep/dsh-request-body-guard@1.0.0 version --registry https://registry.npmjs.org
npm view @uniepopep/dsh-request-body-guard dist-tags --json --registry https://registry.npmjs.org
npm view @uniepopep/dsh-request-body-guard@1.0.0 dist --json --registry https://registry.npmjs.org
node .github/scripts/npm-registry.mjs --mode exists --package @uniepopep/dsh-request-body-guard --version 1.0.0
node .github/scripts/npm-registry.mjs --mode verify --package @uniepopep/dsh-request-body-guard --version 1.0.0 --dist-tag latest
```

版本校验失败：检查标签指向的提交，不能只改 `main` 后重跑旧标签。OIDC 认证失败：核对本包的 owner/repository/workflow/environment、npm 版本和 `id-token: write`，不要把本地 401 当成 OIDC 测试结果。发布后轮询失败：先查 npm，可能包已经发布只是读路径延迟；重跑会跳过已存在版本。若版本已存在但 dist-tag 错误，工作流不会擅自改标签，维护者应先核对后再在 npm 管理页修正。已发布的版本不能覆盖，修复应使用新版本。
