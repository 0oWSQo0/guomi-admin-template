# V1.0.1 签收验证报告

- 验证日期：2026-12-16
- 提交：`dc7752ec45c96137b32d8773deb352d582e01c09`（用户简称 `dc7752e`，`release: V1.0.1（D-10/D-15，修复 nginx 安装深链与契约规范）`）
- Tag：`v1.0.1`（annotated，`5553d0b6cbd47c20b4d4f83c09cbc7ccf1bf66f2`）→ `dc7752e`
- 对比基线：`v1.0.0` = `808f10c`；`v1.0.1` 相对 GA 共 `ee6c6d4`（D-10）、`e1cc553`（D-15）、`dc7752e`（版本与修复）三次提交
- 最终结论：**7 项全部 PASS，可交付 V1.0.1**
- 声明：本轮**未修改任何代码、未 commit、未 push**；仅 `git fetch`（只读）与 `git archive` 导出构建。

---

## 1. tag / 版本 / 离线包三者一致 — PASS

| 维度 | 值 | 一致 |
| --- | --- | --- |
| `origin/main` HEAD | `dc7752e` | 基准 |
| tag `v1.0.1` | annotated `5553d0b6…` → `dc7752ec45c96137b32d8773deb352d582e01c09` | ✔ |
| 后端版本 | `app.Version = "1.0.1"`；`gm_cms version` → `gm_cms 1.0.1 (schema 0009)` | ✔ |
| 契约 | `info.version: 1.0.1`、`title: …API（V1.0.1）`；`CONTRACT_VERSION = "1.0.1"` | ✔ |
| 前端 | `package.json` 1.0.1（`package-lock.json` 同步） | ✔ |
| systemd / 配置 | `Description=国密合规后台管理系统模板 V1.0.1`；`manifest/config/config.yaml` 注释 V1.0.1 | ✔ |
| 离线包命名 | `gm_cms-1.0.1-linux-amd64.tar.gz`、`gm_cms-1.0.1-linux-arm64.tar.gz` | ✔ |
| 发布清单 | `docs/artifacts-V1.0.1.sha256` 两行（amd64/arm64），文件名与包名一致 | ✔ |
| 包内材料 | `docs/release-notes-V1.0.1.md`、`docs/sbom-V1.0.1.json`（`"version": "1.0.1"`）、`docs/vulnerability-assessment-V1.0.1.md`、包内 `CHANGELOG.md` 首条 = `V1.0.1（2026-12-16）` | ✔ |
| 残留检查 | 代码/脚本/前端/包内无 `1.0.0-RC` 残留（仅历史 release-notes-V1.0.0-RC*.md、vulnerability-assessment-V1.0.0-RC5.md 等历史文档保留旧版本名，属预期） | ✔ |

---

## 2. 后端 `go build / vet / test` — PASS

导出 `git archive dc7752e` → `/tmp/v101`，Go 1.26.12（`go.mod` 要求 1.26.0）。

| 命令 | 结果 |
| --- | --- |
| `go build ./...` | exit 0 |
| `go vet ./...` | exit 0，无告警 |
| `go test ./...` | **17 个含测试的包全部 ok，0 FAIL** |

```
ok  gmcms.local/server/cmd/server                0.060s
ok  gmcms.local/server/contracts                 0.400s   ← D-15 契约/DTO/操作覆盖
ok  gmcms.local/server/internal/integration    181.736s   ← 端到端集成
ok  gmcms.local/server/internal/router           0.081s   ← 契约↔路由双向一致
ok  gmcms.local/server/internal/pkg/{app,baseline,certmgr,compliancepkg,config,cryptosvc,fieldcrypt,installstate,mask,password,totp}  全 ok
```

---

## 3. 前端 `sync:api` 零 diff / `tsc` / `build` — PASS

| 检查 | 结果 |
| --- | --- |
| `npm ci` | exit 0 |
| `npm run sync:api` | `已生成 …contract.generated.ts（契约 1.0.1）` |
| **零 diff** | 生成前后对 `src/**` 全量 SHA256 比对：`diff` 为空，`contract.generated.ts`（`bce5ac63…`）、`types.ts`（`a2855ed2…`）及所有 `src` 文件逐字节一致 |
| `npx tsc -b` | exit 0，0 错误 |
| `npm run build` | 成功（688ms） |
| 产物数量 | **74** 文件（与 V1.0.0 一致） |

---

## 4. nginx `GET /install` 深链与 `/install/*` API — PASS

### 4.1 部署方式（真实环境）

- 用 `set -a; . /etc/gm_cms.env` 停止旧的 1.0.0 实例释放 8080 后，将 V1.0.1 离线包 `install.sh` 安装到 `/opt/gm_cms_v101`（库 `gm_cms_v101`，运行账号 `gm_app_v101` 仅 DML，迁移账号独立 DDL，预建结构 `0009`）。
- nginx 1.26.3：直接使用包内 `deploy/nginx/gm-cms.conf`（仅替换 `server_name localhost`、`root /opt/gm_cms_v101/frontend`），自签 TLS 证书 `/etc/gm_cms/tls/server.{crt,key}`，`nginx -t` 通过；按文档将 `www-data` 加入 `gmcms` 组解决 0750 目录 403。

### 4.2 深链与 API 实测（全部经 nginx，HTTPS）

| 请求 | 结果 |
| --- | --- |
| `GET /install` | **200**，返回前端 `index.html`（修复前为后端 404） |
| `GET /install/` | **200**，返回 `index.html` |
| `GET /install/status` | 200，JSON；安装前 `installed=false / version=1.0.1 / tokenRequired=true`，安装后 `installed=true / tokenRequired=false` |
| `POST /install/token/verify` | 200 `{"valid":true}` |
| `POST /install/test-db` | 200 `{"serverVersion":"11.8.9-MariaDB…","charset":"utf8mb4","database":"gm_cms_v101","privilegesOk":true,"ddlProbe":false,"schemaVersion":"0009","notice":"结构已是最新，仅校验连接、版本与 DML 权限，未执行 DDL"}` |
| `POST /install/run` | **201** `{"installed":true,"installId":"4f7d822b6ae748141e414bffce4b3e66","version":"1.0.1","bootstrapRequired":true}` |
| `POST /api/v1/auth/login`（SM2 密文） | 200，返回会话令牌，`mustChangePassword=true` |
| `GET /healthz` / `GET /login` / `GET /assets/index-*.js` | 200 / 200 / 200 |
| 真实浏览器（Chrome，https://127.0.0.1/install） | 页面正常渲染「系统已完成安装 / 版本 1.0.1 / 库结构版本 0009」，**不再 404** |

### 4.3 修复内容

`backend/deploy/nginx/gm-cms.conf` 由 `location /install { proxy_pass … }` 调整为：

```
location = /install   { try_files /index.html =404; add_header Cache-Control "no-store"; }
location = /install/  { try_files /index.html =404; add_header Cache-Control "no-store"; }
location /install/    { proxy_pass http://gm_cms_backend; … }
```

页面走 SPA、`/install/*` API 仍代理后端，行为符合预期。

### 4.4 非阻塞观察（P3，文档）

`docs/deployment.md` §4.1 仍写「浏览器访问 `http://<服务器IP>:8080/install`（或经 nginx 的 HTTPS 地址）」。后端是纯 API（无静态文件服务），直连 8080 的 `/install` 仍为 404，只有 nginx 入口可用；建议后续把该行改为「经 nginx 的 HTTPS 地址访问 `/install`」。

---

## 5. 契约 181 schema / 生成物零 diff / 128 路径 169 操作零变更 — PASS

| 指标 | GA `808f10c` | `e1cc553` | **V1.0.1 `dc7752e`** |
| --- | --- | --- | --- |
| paths | 128 | 128 | **128（0 变更）** |
| operations | 169 | 169 | **169（0 增删）** |
| components.schemas | 28 | 175 | **181（+6）** |

- 新增 6 个命名 DTO：`AuditVerifyInput`、`CryptoCertificateRenewInput`、`CryptoCertificateRevokeInput`、`FileUploadInput`、`SessionRevokeAllInput`、`TOTPDisableInput` —— 正好对应 1.0.0 中 7 个内联请求体（`POST /imports` 复用 `FileUploadInput`）。
- 65 个含 requestBody 的操作**全部使用 `$ref`**，内联 `type: object` 数量 = **0**（1.0.0 为 7）。
- 169 个操作**全部**有 200 响应体（`ops without 200 content: []`）。
- 全部 181 个 schema 生成 TS DTO，`sync:api` 零 diff，`contracts.TestGeneratedTSInSync` / `TestGeneratedDTOsCoverSchemas` / `TestOperationCoverage` / `router.TestOpenAPIMatchesRoutes` 全部通过。
- 仍未被任何操作直接引用的 schema 10 个（`AuditQuery`、`AuditQueryFilters`、`ComplianceControlItem`、`ComplianceItemList`、`ContractInfoV1`、`CryptoHealth`、`DatabaseInput`、`Error`、`ErrorDetail`、`UserInput`），与 1.0.0 相同，属遗留清理项（P3），不影响交付。

---

## 6. 两次构建 SHA256 一致 — PASS

| 检查 | 结果 |
| --- | --- |
| 第 1 次构建（`DIST=/tmp/v101-dist1`） | amd64 `d233f9a2eeb8d6ebd89631ccb9f9041404771e77af3451eaf41ab5b2caf4e05f`；arm64 `4047855745cc3b4a59ca1fe4d04a5432bb49576a1b8563f98c4b7852b44d0828` |
| 第 2 次构建（`DIST=/tmp/v101-dist2`） | 与第 1 次**完全相同**（`cmp` 两架构均 IDENTICAL） |
| 与 `docs/artifacts-V1.0.1.sha256` | `sha256sum -c` 两行均 **OK**（逐字节一致） |
| 包内自校验 | `sha256sum -c bin/gm_cms.sha256` → OK；`sha256sum -c SHA256SUMS` → OK |
| 包内容 | `frontend` **74** 文件；`contracts/openapi.yaml` = 181 schema / 128 paths / `info.version 1.0.1`；二进制 `gm_cms 1.0.1 (schema 0009)` |

---

## 7. 结论：**可交付**

1. **tag / 版本 / 离线包三者一致**：`v1.0.1` → `dc7752e`；代码、契约、前端、systemd、配置、包名、SBOM、CHANGELOG、release notes 全为 1.0.1。
2. 后端 `build / vet / test` 全绿（17 个含测试包 ok，集成 181.7s）。
3. 前端 `sync:api` 零 diff、`tsc` 0 错、`build` 74 文件。
4. nginx 下 `GET /install`、`/install/` 深链 **200**（不再是 404），`/install/status|token/verify|test-db|run` 与 `/api`、`/healthz`、`/assets` 全部正常；`/install/run` 经 nginx 返回 201，`test-db` `privilegesOk=true / ddlProbe=false / schema 0009`。
5. 契约 181 schema、128 路径 / 169 操作零变更，65 个请求体全部 `$ref`，生成物零 diff。
6. 两次独立构建 SHA256 一致，且与 `docs/artifacts-V1.0.1.sha256` 完全相同。

**遗留非阻塞项（建议下个版本或文档修订处理）**

| 级别 | 项 |
| --- | --- |
| P3 | `docs/deployment.md` §4.1 仍写可直连 `http://<IP>:8080/install`；后端无静态服务，直连仍 404，建议改为仅 nginx 入口 |
| P3 | 10 个 schema 未被任何操作引用（`UserInput`、`DatabaseInput`、`AuditQuery` 等），建议清理或标注 |
| P3 | `frontend/mock/vite-plugin.ts` 的 SM2 `04` 前缀兼容仅影响本地 mock 联调，建议在文档中注明 |

---

## 8. 验证环境

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器（非麒麟，功能验证） |
| 数据库 | MariaDB 11.8.9 |
| 反向代理 | nginx 1.26.3（自签 TLS，HTTP 80 → 301 → HTTPS 443） |
| 工具链 | Go 1.26.12、Node 22.23.4 / npm 10.9.9 |
| systemd | 容器无 PID1，使用 stub harness（daemon-reload/enable/restart/is-active） |
| 安装前缀 | `/opt/gm_cms_v101`（库 `gm_cms_v101`，运行账号 `gm_app_v101` 仅 DML） |
| 浏览器 | 桌面 Chrome 157，`https://127.0.0.1/install`（自签证书已手动信任） |
| 构建产物 | `/tmp/v101-dist1`、`/tmp/v101-dist2`（两次构建哈希一致） |
