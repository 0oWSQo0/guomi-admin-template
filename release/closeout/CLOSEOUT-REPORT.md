# Post-GA 收口验证报告（D-10 五步安装向导 / D-15 契约 DTO）

- 验证日期：2026-12-16
- 目标提交：`e1cc553084ef040d656a304e7745b88777e53b13`（`origin/main` HEAD，D-15）
- 前置提交：`ee6c6d4a2fbc71d1b48a35773a5b07e88cf49fde`（D-10，父提交）
- GA 基线：`808f10c93f1b57909ce19504215e68b37e358484`，tag `v1.0.0` 仍指向该提交（符合预期）
- 最终结论：**D-10、D-15 均已完成，未发现回归；但需要单独出 V1.0.1**（理由见第 7 节）
- 声明：本轮**未修改任何代码、未 commit、未 push**；仅 `git fetch`（只读）与 `git archive` 导出构建。

---

## 1. HEAD 与两项提交核对 — PASS

| 核对项 | 结果 |
| --- | --- |
| `git fetch origin main --tags` | 成功；`refs/heads/main` = `e1cc5530…` |
| `origin/main` HEAD | `e1cc553084ef040d656a304e7745b88777e53b13` = 用户所述 `e1cc553` ✔ |
| D-10 提交 | `ee6c6d4a2fbc71d1b48a35773a5b07e88cf49fde`（2026-12-16 18:22:49 +0800，`fix(frontend): 安装向导按 PRD V4.5 §5.4.4 调整为五步（D-10）`），是 `e1cc553` 的**父提交** ✔ |
| D-15 提交 | `e1cc553084ef040d656a304e7745b88777e53b13`（2026-12-16 18:34:57 +0800，`docs(contract): 补齐全部接口的请求/响应 DTO 并纳入生成物（D-15）`） ✔ |
| tag `v1.0.0` | annotated tag → `808f10c93f1b57909ce19504215e68b37e358484`（GA），**未移动** ✔ |
| 提交链 | `808f10c`（GA）→ `ee6c6d4`（D-10）→ `e1cc553`（D-15，HEAD） |

说明：本沙箱仓库为 shallow clone，首次 `git log` 只见 `e1cc553`；执行 `git fetch --deepen=30` 后确认父子链完整，`ee6c6d4` 确实在 main 历史上（未做 checkout，工作区分支保持 `trae/agent-91372e00bbd9b263`，无 detached HEAD）。

**自 GA 以来全部变更仅 7 个文件**：

```
backend/contracts/contract.go
backend/contracts/contract_test.go
backend/contracts/openapi.yaml
frontend/mock/vite-plugin.ts
frontend/src/lib/api/contract.generated.ts
frontend/src/lib/api/types.ts
frontend/src/pages/Install.tsx
```

即：D-10 只动 `Install.tsx` + mock 插件 4 行；D-15 只动契约/生成物。**后端路由、控制器、server 入口零改动**（`git diff 808f10c e1cc553 -- backend/internal/router backend/cmd/server backend/internal/controller` 为空）。

---

## 2. 后端 `go build / vet / test` — PASS

导出 `git archive origin/main` 到 `/tmp/main`，Go toolchain 1.26.12（`go.mod` 要求 `go 1.26.0`）。

| 命令 | 结果 |
| --- | --- |
| `go build ./...` | 通过（53.7s，无输出） |
| `go vet ./...` | 通过（exit 0，无告警） |
| `go test ./...` | **全部 ok**，16 个含测试的包全通过，0 失败 |

关键包：

```
ok  gmcms.local/server/contracts              0.166s   ← D-15 契约/DTO/操作覆盖测试
ok  gmcms.local/server/internal/router        0.083s   ← 契约↔路由双向一致、权限声明测试
ok  gmcms.local/server/internal/integration 195.881s   ← 端到端集成
ok  gmcms.local/server/internal/pkg/config    0.100s
ok  gmcms.local/server/internal/pkg/cryptosvc 0.045s
...（其余 11 个包同样 ok，无 FAIL/SKIP 阻塞项）
```

D-15 新增的守护测试实际生效并被本次执行覆盖：

- `contracts.TestOperationCoverage`：schema ≥150、operations ≥160、bodies ≥50、每个操作必须有类型化 200 响应体、`$ref` 必须可解析；
- `contracts.TestGeneratedDTOsCoverSchemas`：**每个** component schema 必须生成 TS DTO；
- `contracts.TestGeneratedTSInSync`：仓库内 `contract.generated.ts` 必须与重新生成结果一致；
- `router.TestOpenAPIMatchesRoutes`：**双向**比对「契约声明但未实现」「已实现但契约缺失」；
- `router.TestSecuredRoutesDeclarePermission`：受保护路由必须声明权限。

---

## 3. 前端 `sync:api` 零 diff / `tsc` / `build` — PASS

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 依赖安装 | `npm ci` | 282 包，exit 0 |
| 契约同步 | `npm run sync:api` | `已生成 ../frontend/src/lib/api/contract.generated.ts（契约 1.0.0）` |
| **零 diff** | 生成前后对 `src/**` 全量 SHA256 比对 | `diff` 为空：`contract.generated.ts`、`types.ts` 及全部 `src` 文件**逐字节一致**，无未提交漂移 |
| 类型检查 | `npx tsc -b` | exit 0，0 错误 |
| 生产构建 | `npm run build` | 成功，706ms |
| 产物数量 | `find dist -type f \| wc -l` | **74**（与 GA 发布的 `$PREFIX/frontend` 74 文件一致） |
| 单元测试（附加） | `npx vitest run` | 5 文件 / 23 用例全部通过 |

构建路由分包包含 `Install-DGqGSwk4.js 28.90 kB`（D-10 后向导 chunk 正常产出）。

---

## 4. 五步安装向导 — PASS（**真实后端**，非 mock）

### 4.1 环境与"真实后端"说明

- 后端：从 main 源码构建的离线包（`DIST=/tmp/dist-main`，版本仍是 `1.0.0`），用包内 `deploy/install.sh` 安装到 `/opt/gm_cms_main`，库 `gm_cms_main`，运行账号 `gm_app_main`（仅 `SELECT/INSERT/UPDATE/DELETE`），迁移账号 `gm_app_main_migrator`（DDL），预建结构 `0009`。
- 前端：**生产构建产物**（`npm run build` 的 `dist`）由 `vite preview` 提供，`GM_API_PROXY=http://127.0.0.1:8080` 使**mock 插件被显式禁用**（`mockApiPlugin` 在 `GM_API_PROXY` 存在时直接 return），`/api`、`/install` 代理到真实后端。
- 浏览器：沙箱桌面 Chrome（DISPLAY=:99）真实操作，页面 URL `http://127.0.0.1:4173/`。
- 因此本轮为**真实后端 + 生产前端 + 真实浏览器**，未使用 mock 数据。

### 4.2 五步实测

| 步骤 | 页面标题 | 操作 | 结果 |
| --- | --- | --- | --- |
| STEP 1 / 5 | 环境与许可 | 输入 `/opt/gm_cms_main/data/install.token`，点「校验令牌」 | PASS：状态变为「已通过，令牌已失效」，环境检测 5 项全 INFO（来源允许、SM2 公钥可用、禁止明文口令、MariaDB 11.4 要求、麒麟要求），许可信息显示 `1.0.0 / 0009` |
| STEP 2 / 5 | 数据库 | 填 `127.0.0.1:3306 / gm_cms_main / gm_app_main` + SM2 口令，点「测试连接」 | PASS：`服务端版本 11.8.9-MariaDB-0+deb13u1 from Debian`、`字符集 utf8mb4`、`建表权限 通过`（即 `privilegesOk=true`，D-17 未回归），提示「数据库连接成功」 |
| STEP 3 / 5 | 管理员与基线 | 账号 `gmadmin`、显示名、邮箱、初始口令 + 确认口令；口令 5 项强度校验全绿 | PASS：仅当 5 项校验通过时「下一步」可用 |
| STEP 4 / 5 | 执行初始化 | 复核 `127.0.0.1:3306/gm_cms_main`、`gmadmin`、`ROOT · 默认组织`、令牌已校验，点「开始安装」 | PASS：`POST /install/run` 成功，返回 **安装 ID `95fcb1376d9a4ed8d2097eb9f4c1cc37`** |
| STEP 5 / 5 | 完成锁定 | 读取完成页 | PASS：`安装完成，安装入口已关闭`、安装时间 `2026-12-16 18:55:33`、初始管理员 `gmadmin`、版本 `1.0.0`，提供「前往登录 / 校验安装锁」 |

### 4.3 安装后链路

| 检查 | 结果 |
| --- | --- |
| `GET /install/status` | `installed=true`、`tokenRequired=false`、`plaintextPasswordAllowed=false` |
| 安装锁 | `/opt/gm_cms_main/data/install.lock` 存在（`-rw-------`，125 B） |
| 登录 | 页面「前往登录」→ `/login` → `gmadmin` 登录成功，跳转 `/change-password`（提示"口令已被管理员重置"，服务端强制先改密） |
| 改密后 | `/dashboard` 正常渲染（工作台、侧栏菜单齐全，提示"业务初始化未完成，业务功能受限"，符合 OPS-03 预期） |
| 审计链 | `gm_cms audit-verify` → `valid=true, checked=5, headSeq=5, externalAnchorChecked=true` |
| 初始管理员 | `sys_user` 1 条（gmadmin） |

### 4.4 一处非阻塞观察（GA 既有，非本次引入）

nginx 示例把 `location /install` 整体代理到后端，而后端只有 `GET /install/status`、`POST /install/token/verify|test-db|run` 四个接口，**没有 GET /install 的 SPA 回退**：直接访问 `http://<host>/install` 会返回 404；从 `/` 进入时由前端路由（BrowserRouter）跳转到 `/install`，向导本身可正常使用。

`git diff 808f10c e1cc553 -- backend/deploy/nginx/gm-cms.conf` 为空，说明该行为在 GA 已存在，**不是 D-10/D-15 引入的回归**，建议列入 V1.0.1 的 P2（nginx 增加 `location = /install` 回退 index.html，或文档改为从首页进入）。

---

## 5. 契约 schema / 操作覆盖率与路由零变更 — PASS

### 5.1 规模对比（openapi.yaml）

| 指标 | GA `808f10c` | main `e1cc553` | 变化 |
| --- | --- | --- | --- |
| paths | 128 | 128 | **0** |
| operations | 169 | 169 | **0（零增删）** |
| components.schemas | 28 | **175** | **+147** |
| 有 requestBody 的操作 | 62 | 65 | +3（补齐 DTO，非新增路由） |

`operations added: []` / `operations removed: []` / `schemas removed: []` —— **无任何路由删除、改名或新增**。

### 5.2 覆盖率

| 检查 | 结果 |
| --- | --- |
| 有类型化响应体的操作 | 164 / 169；剩余 5 个为文件流或规范本体（`GET /api/v1/audit/export`、`…/assessments/{id}/package`、`…/export-requests/{id}/download`、`…/files/{id}/download`、`GET /openapi.yaml`），属合理豁免 |
| 请求体类型化 | 65 个操作含 requestBody：58 个用 `$ref` 命名 DTO，7 个用内联 `type: object`（`DELETE /auth/totp`、`POST /audit/verify`、`POST /files`、`POST /imports`、`POST /crypto/certificates/{id}/renew|revoke`、`POST /auth/sessions/revoke-all`）|
| DTO 生成 | `contract.generated.ts` 导出 176 个类型声明，覆盖全部 175 个 schema；`TestGeneratedDTOsCoverSchemas` 通过 |
| 生成物同步 | `sync:api` 零 diff；`TestGeneratedTSInSync` 通过 |
| 契约 ↔ 路由 | `TestOpenAPIMatchesRoutes` 双向零差异通过（169 个操作全部一一对应） |
| 前端调用 ⊆ 契约 | `endpoints.ts` 中 117 个 `/api/v1/...` 路径字面量全部能匹配契约 paths（0 个未匹配） |
| 未引用 schema | 10 个（`AuditQuery`、`AuditQueryFilters`、`ComplianceControlItem`、`ComplianceItemList`、`ContractInfoV1`、`CryptoHealth`、`DatabaseInput`、`Error`、`ErrorDetail`、`UserInput`）——多为历史/别名 DTO，不阻塞 |

**D-15 完成度结论**：schema 175 达标、全部生成 TS DTO、请求/响应 DTO 基本补齐；遗留 7 个内联请求体与 10 个未引用 schema 属 P3 收尾项，不影响接口可用性与前端类型安全。

---

## 6. 是否存在回归

| 维度 | 结论 |
| --- | --- |
| 后端构建/静态检查/测试 | 无回归（build/vet/test 全绿，含集成 195s） |
| 前端类型与构建 | 无回归（tsc 0 错，dist 74 文件与 GA 相同，vitest 23/23） |
| 契约 | 无回归（operation 零增删，schema 只增不减，$ref 全部可解析） |
| 路由 | 无回归（router/controller/server 零改动；契约↔路由双向一致测试通过） |
| 安装链路 | 无回归（install.sh → 五步向导 → 登录 → 改密 → 工作台全通；`privilegesOk=true`，D-17 未回退；`audit-verify valid=true`） |
| 发布身份 | **存在问题**（见 7.1） |

---

## 7. 是否需要单独出 V1.0.1 — **需要**

### 7.1 判断依据（发布身份冲突）

| 证据 | 值 |
| --- | --- |
| tag `v1.0.0` | `808f10c`（GA 内容，已发布） |
| main HEAD | `e1cc553`（含 D-10 + D-15，**内容与 tag 不同**） |
| 代码/契约/前端版本号 | 仍是 `1.0.0`（`gm_cms 1.0.0 (schema 0009)`，`package.json` 1.0.0，OpenAPI 1.0.0） |
| 从 main 构建的离线包 | `gm_cms-1.0.0-linux-amd64.tar.gz` = `95d73aff7ca95174fcac8a93f2c75c5470a13442f81b0229bb3975c59744879a`<br>`gm_cms-1.0.0-linux-arm64.tar.gz` = `97108d7e0ac844b193d69c2377746a82d35574a924502c90b7b291cef5ea7337` |
| 已发布清单 `docs/artifacts-V1.0.0.sha256` | `67bf1df8601996d46220c69299b17f622b03c23674b123615747bca9d6180245` / `b9c4b6646381d8ca85cf0d8f23fb94045e0800c1a51f032345d4d0929ee100e9` |
| CHANGELOG / 发布说明 | 最新条目仍是 `V1.0.0（2026-12-16） GA`，未记录 D-10/D-15 |

即：**同名同版本、不同内容、不同哈希**。若直接把 main 构建物当 1.0.0 交付，会与已 GA 的制品产生溯源冲突（同一版本号两套 SHA256），违反第 3 轮已通过的"tag/版本/离线包三者一致"阻塞项；GA 现场已按 `67bf1df8…` 验收，不能覆盖。

### 7.2 建议 V1.0.1 范围（最小必要）

1. 版本号 bump 到 `1.0.1`：`app.Version`、OpenAPI `info.version`、`CONTRACT_VERSION`、`frontend/package.json`、systemd `Description`、`manifest/config/config.yaml` 注释、包名与 `docs/artifacts-V1.0.1.sha256`。
2. `CHANGELOG.md` 增加 `V1.0.1`：D-10（向导五步，PRD V4.5 §5.4.4）、D-15（契约 schema 28→175，operations 169 不变，DTO 生成物入库）；补 release notes。
3. 重跑构建并生成新清单（两次构建一致）；tag `v1.0.1`。
4. 顺带处理（可选，非阻塞）：
   - P2：nginx `location = /install` 回退 `index.html`（或文档改为从首页进入），修复 `/install` 深链 404；
   - P3：7 个内联请求体补命名 DTO；清理/合并 10 个未引用 schema（`UserInput`/`DatabaseInput`/`AuditQuery` 等）；
   - P3：`frontend/mock/vite-plugin.ts` 的 SM2 `04` 前缀兼容（D-10 附带修改）建议在文档中说明仅影响 mock 联调。

### 7.3 不建议的做法

- 不建议把 `v1.0.0` tag 移动到 `e1cc553`（GA 已按 `808f10c` 交付并留档，移动 tag 会破坏已发布溯源）。
- 不建议在版本号仍为 `1.0.0` 的情况下发布 main 构建物。

---

## 8. 验证环境

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器（非麒麟，功能验证） |
| 数据库 | MariaDB 11.8.9（Debian 源） |
| 工具链 | Go 1.26.12（`go.mod` 要求 1.26.0）、Node 22.23.4 / npm 10.9.9 |
| systemd | 容器无 PID1，使用 stub harness（daemon-reload/enable/restart/is-active） |
| 安装前缀 | `/opt/gm_cms_main`（库 `gm_cms_main`，运行账号 `gm_app_main` 仅 DML） |
| 浏览器 | 桌面 Chrome 157（DISPLAY=:99），页面 `http://127.0.0.1:4173/`（生产构建 + 代理真实后端） |
| 构建产物 | `/tmp/dist-main/gm_cms-1.0.0-linux-{amd64,arm64}.tar.gz` |

---

## 9. 结论

1. **D-10 完成**：安装向导已按五步（环境与许可 / 数据库 / 管理员与基线 / 执行初始化 / 完成锁定）实现，真实后端 + 生产前端 + 真实浏览器全链路通过，`privilegesOk=true`（D-17 无回退），安装锁、强制改密、工作台均正常。
2. **D-15 完成**：契约 schema 由 28 扩到 **175**，operations 保持 **169（零增删）**，全部 schema 生成 TS DTO 且 `sync:api` 零 diff，契约↔路由双向一致，`go test` 全绿。
3. **无回归**：后端 build/vet/test、前端 tsc/build（74 文件）/vitest、路由与契约、安装链路全部通过。
4. **需要单独出 V1.0.1**：main 与已发布 `v1.0.0` 内容不同但版本号相同，构建物哈希与 `docs/artifacts-V1.0.0.sha256` 不一致，必须通过 V1.0.1 正式承载 D-10/D-15 并重算制品清单。
