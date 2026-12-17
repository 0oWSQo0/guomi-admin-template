# V1.0.2 文档补丁 — 轻量签收报告

- 验证日期：2026-12-17
- 提交：`b483423b39e2bea5041ef75448ccbe7a2c9e871e`（`release: V1.0.2 文档补丁（8080 纯 API 安装入口、Mock 04 前缀、x-reserved 说明、版本统一）`）
- Tag：`v1.0.2`（annotated `4913079a2a780801d7a3fa87970ccfd9cbf0c906`）→ `b483423`
- 基线：`v1.0.1` = `dc7752ec45c96137b32d8773deb352d582e01c09`
- 最终结论：**6 项全部 PASS，可交付 V1.0.2**
- 声明：本轮**未修改任何代码、未 commit、未 push**；仅 `git fetch`（只读）与 `git archive` 导出构建。

---

## 1. tag / 版本 / 包名三者一致 — PASS

| 维度 | 值 | 一致 |
| --- | --- | --- |
| `origin/main` HEAD | `b483423b39e2bea5041ef75448ccbe7a2c9e871e` | 基准 |
| tag `v1.0.2` | annotated `4913079a…` → `b483423` | ✔ |
| 后端版本 | `app.Version = "1.0.2"`；二进制 `gm_cms 1.0.2 (schema 0009)` | ✔ |
| 契约 | `info.version: 1.0.2`、`title: …API（V1.0.2）`；`CONTRACT_VERSION = "1.0.2"` | ✔ |
| 前端 | `package.json` / `package-lock.json` 1.0.2；界面 `Nav.tsx`、`Login.tsx` 显示 V1.0.2 | ✔ |
| 种子与 mock | `seed.go` `system.version=1.0.2`；mock `data.ts` / `vite-plugin.ts` 1.0.2 | ✔ |
| systemd / 容器 | `Description=…V1.0.2`；`Dockerfile.prod` `ARG VERSION=1.0.2` | ✔ |
| 离线包命名 | `gm_cms-1.0.2-linux-amd64.tar.gz`、`gm_cms-1.0.2-linux-arm64.tar.gz` | ✔ |
| 发布清单 | `docs/artifacts-V1.0.2.sha256` 两行，文件名与包名一致 | ✔ |
| 包内材料 | `docs/contract.md`、`release-notes-V1.0.2.md`、`sbom-V1.0.2.json`、`vulnerability-assessment-V1.0.2.md`；`CHANGELOG.md` 首条 `V1.0.2（2026-12-17）` | ✔ |
| 包内契约 | `contracts/openapi.yaml` = 1.0.2 / 181 schema / 128 paths；`frontend` **74** 文件 | ✔ |

---

## 2. `git diff v1.0.1..v1.0.2` 变更分类 — PASS（无功能代码改动）

35 个文件，`+3444 / −66`（新增行数主要来自 `docs/sbom-V1.0.2.json` 3112 行、`release-notes-V1.0.2.md` 119 行、`docs/contract.md` 41 行）。

| 类别 | 文件 | 说明 |
| --- | --- | --- |
| 文档（修改） | `README.md`、`CHANGELOG.md`、`docs/{deployment,backup-restore,container,reproducible-build,third-party-notices,upgrade-rollback}.md`、`backend/docs/dependency-admission.md`、`backend/deploy/mariadb/README.md` | 版本号统一 + §4.1/排查表/Mock 说明 |
| 文档（新增） | `docs/contract.md`、`docs/release-notes-V1.0.2.md`、`docs/vulnerability-assessment-V1.0.2.md`、`docs/sbom-V1.0.2.json`、`docs/artifacts-V1.0.2.sha256` | 发布材料 |
| 版本号 | `backend/internal/app/env.go`（1 行）、`backend/internal/pkg/seed/seed.go`（1 行）、`backend/deploy/{Dockerfile.prod,gm_cms.service,backup.sh,restore.sh,rollback.sh,upgrade.sh,build-offline.sh,nginx/gm-cms.conf}`（注释/行内版本串）、`backend/manifest/config/config.yaml`、`frontend/package.json`、`frontend/package-lock.json`、`frontend/src/components/layout/Nav.tsx`、`frontend/src/pages/Login.tsx`、`frontend/mock/data.ts`、`frontend/mock/vite-plugin.ts` | 纯字符串替换 |
| 契约与生成物 | `backend/contracts/openapi.yaml`（3 行：描述/title/version）、`frontend/src/lib/api/contract.generated.ts`（`CONTRACT_VERSION` + `CONTRACT_SHA256`）、`frontend/src/lib/api/types.ts`（4 处注释版本） | 无 schema/路径/操作增删 |

**功能代码零改动的证据**

- 后端 `git diff --name-only v1.0.1 v1.0.2 -- backend/migrations backend/internal` 只有 2 个文件；
- `git diff --numstat -- '*.go'` = `env.go 1/1`、`seed.go 1/1`，均为版本常量；
- `controller / dao / logic / router / model / pkg(除 seed) / migrations` **均无变更**；
- `openapi.yaml` 仅 3 行版本字符串变化 → schema 181、paths 128、operations 169 与 V1.0.1 完全相同；
- 前端 `src` 变化仅 `Nav.tsx`/`Login.tsx` 的版本显示文本与 `types.ts` 注释。

---

## 3. `docs/deployment.md` §4.1 与排查表表述 — PASS

### 3.1 §4.1 访问入口（原文要点）

> 后端 `:8080` 是**纯 API 服务**，不托管前端静态文件，也没有 `/install` 页面路由。直接访问 `http://<服务器IP>:8080/install` 会返回 **404**，这是预期行为，不是安装失败。
>
> 安装向导必须经 nginx（或其它前端静态服务）访问：
> `浏览器 → https://<域名>/install`（nginx 返回前端 index.html）、`https://<域名>/install/run`（nginx 代理到 127.0.0.1:8080）
>
> 浏览器访问 `https://<域名>/install`；若暂未配置域名/TLS，可用 nginx 的内网地址（例如 `http://<服务器IP>/install`），不要把 8080 端口直接暴露给浏览器。
> 仅调试前端时可用 `npm run dev` 的 Vite 静态服务；生产与验收必须使用 nginx 入口。

核对与实现一致：

| 表述 | 代码/实测依据 |
| --- | --- |
| 8080 纯 API、无静态服务、无 `/install` 页面路由 | 后端仅注册 `GET /install/status`、`POST /install/{token/verify,test-db,run}`；`cmd/server`、`router` 无静态文件服务 |
| 直连 8080 `/install` 返回 404 | V1.0.1 签收实测：`8080/install -> 404`、`8080/install/status -> 200` |
| 向导只走 nginx | nginx 配置 `location = /install` / `= /install/` 回落 `index.html`、`location /install/` 代理后端；V1.0.1 实测 `https://…/install → 200` |
| 成功后安装入口关闭（返回 410） | `errcode.InstallClosed{Status: http.StatusGone}` = 410 |

### 3.2 故障排查表 §9（原文）

> | 直连 `:8080/install` 返回 404 | 8080 是纯 API，不提供安装页面；改经 nginx 访问 `https://<域名>/install`，并确认 nginx 的 `location = /install` 已回落 `index.html`、`/install/*` 已代理到后端 |

与 `backend/deploy/nginx/gm-cms.conf` 的实际指令（`location = /install`、`location = /install/`、`location /install/`）一致，排查动作可执行。

**结论**：两处表述准确、互相自洽，且与 V1.0.1 实测行为一致。

---

## 4. `docs/contract.md` 覆盖 10 个 `x-reserved` schema 与 V1.1 计划 — PASS

`docs/contract.md`（41 行）包含：契约文件/生成器/生成物路径、当前 schema 数 181、4 条通用约定、10 行保留 schema 表格（schema｜用途/保留原因｜后续计划）、V1.1 清理计划 4 步。

校验结果：

| 检查 | 结果 |
| --- | --- |
| `openapi.yaml` 中 `x-reserved: true` 的 schema 数 | **10** |
| 名单 | `AuditQuery`、`AuditQueryFilters`、`ComplianceControlItem`、`ComplianceItemList`、`ContractInfoV1`、`CryptoHealth`、`DatabaseInput`、`Error`、`ErrorDetail`、`UserInput` |
| 与"未被任何操作引用"的 schema 集合比对 | **完全相等**（脚本比对 `x-reserved == unreferenced: True`） |
| `docs/contract.md` 是否逐个覆盖 | 是，10 行表格一一对应，且给出各自 V1.1 处置方式 |
| 是否含 V1.1 计划 | 是，`## 3. 清理计划（V1.1）`：确认引用 → 能接接口的转 `$ref` → 仅前端使用的迁移为本地类型 → 无引用者先 deprecation 一个版本再删除，并要求同步生成物与契约测试 |
| 与契约实际规模一致 | 181 schema / 128 paths / 169 operations，`info.version 1.0.2` |

---

## 5. 两个包 SHA256 与发布值一致、两次构建可复现 — PASS

| 检查 | amd64 | arm64 |
| --- | --- | --- |
| 第 1 次构建 | `9461d6fbf7ae2803a1d314da757a2c150add7cde4215aa800e66784e2d493da2` | `8f1b8217f08d0165f2589283344434b814537a2f66c6b7b7a94a8c6046ebbada` |
| 第 2 次构建 | 同上 | 同上 |
| `cmp` 两次产物 | IDENTICAL | IDENTICAL |
| `docs/artifacts-V1.0.2.sha256` | **OK** | **OK** |
| 包内 `sha256sum -c SHA256SUMS` | OK | — |
| 包内 `frontend` | 74 文件 | — |
| 包内二进制 | `gm_cms 1.0.2 (schema 0009)` | — |

附带校验：前端 `npm ci` → `sync:api` 生成后 `contract.generated.ts` 逐字节不变（零 diff），`tsc -b` 0 错误，`build` 产物 74 文件。

---

## 6. 结论：**可交付**

1. `v1.0.2` tag、代码/契约/前端/种子/包名/发布材料全部为 **1.0.2**，包名与 `artifacts-V1.0.2.sha256` 一致。
2. 相对 `v1.0.1` 仅文档、发布材料、版本号与契约生成物变更；**无功能代码改动**（`.go` 仅 2 处版本常量，路由/控制器/迁移/前端逻辑零变更）。
3. `docs/deployment.md` §4.1 与故障排查表关于"8080 纯 API、安装向导只走 nginx"的表述**准确且与实现一致**（含 410 关闭行为）。
4. `docs/contract.md` 完整覆盖 10 个 `x-reserved` schema（与 openapi 标注逐一对应）并给出 V1.1 清理计划。
5. 两次独立构建 SHA256 完全一致，且与发布清单逐字节相符；包内自校验通过。

**说明（轻量签收口径）**：因本轮无功能代码变更，未重跑 `go test` 全量集成（V1.0.1 已 17 包全绿，且本版 `.go` 仅改版本常量、后端可正常构建）；如需归档完整回归，可在 V1.0.2 发布流水线上补跑一次 `go test ./...`。

**非阻塞观察**：`docs/contract.md` 提到"当前 schema 数：181（V1.0.1 起；D-15 合并时为 175）"，表述准确，无需修改。

---

## 7. 验证环境

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器 |
| 工具链 | Go 1.26.12（`GOPROXY=proxy.golang.org`）、Node 22.23.4 / npm 10.9.9 |
| 构建 | `DIST=/tmp/v102-dist1`、`/tmp/v102-dist2`，`SOURCE_DATE_EPOCH=0` + `tar --sort=name --mtime=@0` |
| 源码 | `git archive v1.0.2` → `/tmp/v102`（未 checkout，工作区分支保持 `trae/agent-91372e00bbd9b263`） |
