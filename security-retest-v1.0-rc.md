# guomi-admin-template V1.0 RC 安全复测报告

- 复测对象：`origin/main` 最新提交 `e2046dc`（release: V1.0.0-RC1 发布硬化；仓库为浅克隆，`e4649de`、`84703be` 已包含在最终提交中）
- 复测日期：2026-12-16
- 复测方式：拉取最新 main → 独立目录构建 → 全新 SQLite 测试实例 → 按原用例逐条重放 + 中危项抽查
- 基线：`go build ./...`、`go vet ./...` 通过；`go test ./...` 全部通过（integration 134s）
- 约束：未修改任何代码、未提交、未推送；测试数据库/密钥/上传/导出均位于 `/tmp/gmrc-test`

---

## 一、复测结论

**仍阻塞 RC。**

| 编号 | 原风险 | 复测结果 | 是否阻塞 |
|---|---|---|---|
| R-01 | 父角色指向 super_admin 提权 | **原用例已修复，但存在等效提权**：安全管理员可创建自定义角色并直接授予全部 121 项权限，再分配给普通用户，实测获得超级管理员等价能力 | **是** |
| R-02 | 跨三员重置口令后登录对方账号 | 已修复：`sys_admin` 重置审计员/安全管理员口令均返回 403 SOD，目标口令未变 | 否 |
| R-03 | 删除审计尾部事件并回写 chain_state | 原用例已修复：截断尾部、删除签名链头均被检出；但“回滚到历史已签名链头”仍可通过，属残余风险 | 否（需记录残余风险） |
| R-04 | `scope=self` 越权写他人 | 已修复：越权写/重置均返回 403 且数据未变；未配置范围默认 `self` | 否 |
| R-05 | 直连密钥生成/轮换绕过审批 | API 已修复：rotate 与 generate 均返回 `APPROVAL_REQUIRED`，审批流可用；CLI `crypto-rotate` 仍为单人直连（需主机权限），属残余风险 | 否（需处置 CLI） |

R-01 的根因未闭环：`enforceSeparation` 只对内置角色 code 生效，自定义角色可把 `audit:*`、`system:user:*`、`system:config:*`、`crypto:*` 组合进同一角色，绕过三员分立。该路径与原始 R-01 影响相同（单一安全管理员即可铸造全权账号），因此仍属发布阻断项。

---

## 二、5 个阻断项复测明细

### R-01 角色继承提权 —— 原用例修复，等效路径仍可利用（阻塞）

**已修复部分（实测）**
1. `sec_admin` 创建角色并指定 `parentId=1`（super_admin）：
   `400 {"code":"INVALID_ARGUMENT","details":{"parentId":"父角色不能是超级管理员或三员角色"}}`
2. 先创建普通角色再改父级为 super_admin：
   `400 {"code":"INVALID_ARGUMENT","details":{"parentId":"父角色链不能包含超级管理员或三员角色"}}`
3. 代码侧另有兜底：有效角色解析遇到特权父角色时停止继承（[logic.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/logic.go#L132-L149)）。

**仍可利用（实测，等效提权）**
1. `sec_admin` 创建无父角色 `evilrole2`，调用 `PUT /api/v1/roles/6/permissions` 提交数据库内全部 **121** 个权限码，返回 `200 OK`；
2. `sec_admin` 将 `evilrole2` 授予普通用户 `tuserx`（`user:assign-role` 为安全管理员既有权限），返回成功；
3. `tuserx` 登录后 `/api/v1/auth/me` 返回 `roles=["evilrole2"]`、`permissions=121`；
4. 该账号实测可读取审计事件（`200`，`total=28`）、修改安全配置（`200`）。

**根因**：[role.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/role.go#L254) 调用 `enforceSeparation(role.Code, cleaned)`，而 [role.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/role.go#L273-L317) 仅对 `sys_admin/sec_admin/aud_admin` 三个内置 code 做互斥判断；自定义角色 code 直接跳过。同时未校验“授予权限 ⊆ 授予者权限”。

**修复建议**
- 将三员互斥规则改为**与角色 code 无关**的权限组合校验：同一角色不得同时包含 `audit:*` 与 `system:user:create/update/status/reset-password`、`system:config:update`、`crypto:*`、`system:role:grant` 等互斥组；
- `SetRolePermissions` 增加“授予者权限上限”校验（不得授予调用者自身不具备的权限），并对 `super_admin` 专属权限做白名单；
- `AssignRoles` 在分配前复核目标角色的权限组合；
- 增加回归用例：自定义角色尝试授予全部权限应被拒绝。

---

### R-02 跨三员重置口令 —— 已修复

**实测**
1. `sys_admin` 重置审计员（id=7）：`403 SOD_VIOLATION`，提示“跨三员口令重置被禁止”；
2. `sys_admin` 重置安全管理员（id=6）：`403 SOD_VIOLATION`；
3. 使用被尝试设置的新口令登录审计员：`401 UNAUTHENTICATED`；原口令登录仍成功，说明口令未被修改；
4. 控制器已传入调用者主体（[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/controller/user.go#L116-L137)），逻辑层按目标角色 code 校验（[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L437-L470)）。

**残余（中危，未阻塞单项）**
- `sys_admin` 仍可跨三员停用账号：`PUT /api/v1/users/7/status {"status":"disabled"}` 返回 `200`，审计员被停用；随后已恢复。
- 建议在 `SetUserStatus` 增加与口令重置相同的跨三员校验，或要求同角色/双人复核；同时限制 `AssignRoles` 的跨三员角色分配。

**注意**：R-01 未闭环时，`sys_admin` 还能重置“持有自定义全权角色”的账号，从而间接获得全权，需与 R-01 一并修复。

---

### R-03 审计链尾部截断 —— 原用例已修复，存在回滚残余

**实测基线**
`POST /api/v1/audit/verify` → `{"valid":true,"checked":48,"headChecked":true,"headSeq":48,"anchorsChecked":4}`。

**原攻击路径（已封堵）**
1. 追加 3 条事件后，删除尾部事件并回写 `sys_audit_chain_state` 到旧 seq，保留签名链头：
   `{"valid":false,"reason":"签名链头计数 53 与链状态 49 不一致（疑似尾部截断）"}`
2. 直接删除 `sys_audit_head` 行：
   `{"valid":false,"reason":"缺少签名链头，无法证明链尾完整性"}`

**残余风险（中危）**
1. 基线时保存当时的签名链头（seq=49）；
2. 追加事件后删除新增事件、回写 `chain_state` 到 49，并恢复此前保存的合法签名链头；
3. `verify` 返回 `{"valid":true,"headSeq":49,"anchorsChecked":4,"anchorsValid":4}` —— **回滚到历史已签名状态无法检出**。
   攻击者需同时具备“历史链头快照 + 数据库写权限”，但审计“不可篡改”的强要求下仍应外锚定。

**附加观察（与 R-09 叠加）**
在上述回滚状态下继续写入事件时，锚点批次号冲突（`UNIQUE constraint failed: sys_audit_anchor.batch_no`），服务端日志出现 **22 次** `audit append failed`，涉及 `CRYPTO_KEY_ROTATED`、`CRYPTO_ROTATION_APPROVED`、`DATA_EXPORT_APPROVED/DOWNLOADED`、`AUTH_TOTP_POLICY_CHANGED` 等高风险动作，但业务接口仍全部返回成功（fail-open）。

**建议**
- 对链头/批次锚点做外部可信锚定（TSA 时间戳、WORM、独立审计库），使“回滚到历史签名头”可被外部单调计数发现；
- 恢复/回滚流程提供锚点对账工具，锚点批次冲突时明确告警并阻断高风险操作；
- 结合 R-09 将高风险动作改为审计失败即拒绝。

---

### R-04 数据范围越权写 —— 已修复

**实测**
1. 自定义角色 `scopedrole` 授予 `system:user:list/update`，数据范围设为 `self`，分配给 `usr09`；
2. `usr09` 列表接口只返回自己：`{"total":1,"users":["usr09"]}`；
3. `usr09` 修改审计员资料（id=7）：`403 PERMISSION_DENIED`，`details.reason="目标用户不在当前数据权限范围内"`；
4. 以高权限复查审计员 `displayName` 仍为“审计员D”（未被修改）；
5. `usr09` 重置审计员口令：`403 PERMISSION_DENIED`；
6. 未配置数据范围的新角色 `noscope`：列表仅返回自己（`total=1`），验证安全默认 `self` 生效；`sys_admin`（种子显式 `all`）列表 `total=10`，无功能回退。

对应实现：[authz.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/authz.go#L145-L155)（默认 self）、[authz.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/authz.go#L318-L335)（`ensureUserInScope`）、[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L328)（UpdateUser）、#L389（SetUserStatus）、#L452（ResetPassword）、#L526（AssignRoles）。

**残余（低）**：`UpdateUser` 未校验“目标新部门是否在调用者范围内”，可将范围内用户改到范围外部门；建议补充。

---

### R-05 直连密钥轮换绕过审批 —— API 已修复，CLI 残留

**实测**
1. `POST /api/v1/crypto/keys/index_hmac/rotate` → `403 APPROVAL_REQUIRED`；
2. `POST /api/v1/crypto/keys {"purpose":"index_hmac"}`（密钥生成）→ `403 APPROVAL_REQUIRED`；
3. 审批流：`POST /api/v1/crypto/key-rotations` → `pending`；另一账号 `approve` → `approved`，`resultVersion=2`，审计记录完整（`reviewedBy=admin`）。

**残余（中危）**
- 本地 CLI 仍可直接轮换：`gm_cms crypto-rotate -purpose ...` 内部调用 `RotateKey(..., "cli")`，无审批、无复核人（[main.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/cmd/server/main.go#L578-L596)）。需主机 shell 权限，但等效于绕过双人复核。
- 建议生产构建禁用该命令，或强制携带审批单号/复核人参数；`archive/destroy` 亦建议纳入审批。

---

## 三、中危项抽查结果

| 项目 | 状态 | 证据 |
|---|---|---|
| `seed-demo` 生产判断 | **未修复** | [main.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/cmd/server/main.go#L561) 仍比较 `cfg.Server.Env == "production"`，而合法值为 `prod`；以 `env=prod` 配置执行 `seed-demo` 未被拦截，继续进入数据库连接阶段 |
| Cookie `Secure` | **已修复** | 登录响应：`Set-Cookie: gm_session=...; HttpOnly; Secure; SameSite=Strict`（`cookieSecure=auto` 且启用可信代理时自动开启）。残余：prod 未强制 `auto/true`，显式 `false` 仍可关闭 |
| `TrustProxy` / XFF 伪造 | **已修复** | 可信代理改为 CIDR 白名单（[config.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/config/config.go#L446-L463)）；本机不在 `trustedProxies` 时携带 `X-Forwarded-For: 203.0.113.50` 登录，审计记录 IP 仍为 `127.0.0.1`，伪造被忽略 |
| 审计写失败 fail-open | **未修复** | [env.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/app/env.go#L276-L279) 仍仅记录日志；实测 22 次审计写入失败期间，密钥轮换、导出审批/下载、TOTP 策略变更等接口均返回成功 |
| 上传扩展名与 AV | **未修复** | `.pdf` 文件实际内容为 HTML、声明 `text/html`，返回 `{"code":"OK","mime":"text/html","ext":".pdf","scan":"skipped","scanMsg":"病毒扫描接口未接入"}`；仍仅校验扩展名，无魔数校验、无 AV（[m2s3_file.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/m2s3_file.go#L152-L155)） |
| 盲索引轮换后检索 | **未修复** | 手机号 `13900139000` 轮换前检索 `total=1`；经审批轮换 `index_hmac` 后检索 `total=0`，而直接读取该用户手机号/邮箱仍正常解密；无自动重建/提示 |
| DSN/root.key 明文与 DB 权限 | **未修复** | `root.key` 仍为明文 32B（0600）；`data/install.json` 明文保存运行时 DSN（MySQL 模式含口令）；部署脚本仍授予 `SELECT,INSERT,UPDATE,DELETE,CREATE,ALTER,INDEX,DROP,REFERENCES`（[install.sh](file:///workspace/guomi-admin-template-mrpdpic3/backend/deploy/install.sh#L119)）。改进项：部署脚本新增二进制 SHA256 校验 |
| 水印字段完整性/可移除 | **部分修复** | 导出改为“首行普通表头 + 每行末列水印 + 末尾注释”，删除末列后 10 行业务数据完整可读（水印仍可移除）；前端水印仍只传 `profile`+时间，`ip/traceId/dept` 未填充（[Watermark.tsx](file:///workspace/guomi-admin-template-mrpdpic3/frontend/src/components/layout/Watermark.tsx#L49)） |
| 三员 TOTP 强制 | **未修复** | `sysd/secd/audd` 的 `totpRequired` 均为 `false`；`sec_admin` 可通过 `PUT /roles/4/totp` 将审计员角色设为 `true` 再设回 `false`（均 200），仅 `super_admin` 被硬编码保护（[totp.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/totp.go#L303-L325)） |
| 安装状态泄露 installId | **未修复** | 未认证 `GET /install/status` 仍返回 `{"installed":true,"installId":"444841fe...","tokenRequired":false}`（[install.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/install.go#L58-L78)） |

---

## 四、复测通过项（建议纳入回归）

1. 构建、vet、全量测试通过；
2. R-02 跨三员口令重置被 SOD 拦截，目标口令未变；
3. R-04 写接口对象级数据权限生效、越权返回 403 且不落库、未配置范围默认 `self`；
4. R-03 删除尾部事件/删除链头均被 `verify` 检出，签名链头机制有效；
5. R-05 API 直连 rotate/generate 均需审批，审批流与复核人记录正常；
6. Cookie `Secure` 自动启用；可信代理白名单使 XFF 伪造失效；
7. 管理员种子数据范围显式 `all`，业务用户 `self`，无功能回退；
8. 导出水印改为每行携带，删除首行不再移除全部归属信息。

---

## 五、修复优先级

**RC 前必须完成**
1. 修复 R-01 等效提权：对**所有角色**（含自定义角色）执行三员权限组合互斥，并限制“授予权限不得超出授予者权限”；补充“自定义角色授予全部权限应被拒绝”的回归用例。

**RC 前建议完成（可书面风险接受）**
2. R-02 残余：`SetUserStatus`/`AssignRoles` 增加跨三员隔离或双人复核；
3. R-03 残余：链头/锚点外锚定，回滚后锚点冲突告警与对账工具；
4. R-05 残余：禁用或审批化 CLI `crypto-rotate`；
5. R-09：高风险动作审计失败即拒绝；
6. R-10：上传魔数校验与 AV 接入；
7. R-11：盲索引轮换自动重建；
8. R-12：数据库口令加密存储、root.key 托管、安装后 DB 降权；
9. R-13：前端水印补齐 dept/ip/traceId，导出增加 SM2 签名/SM3 摘要；
10. R-14：内置三员默认强制 TOTP，关闭需双人复核；
11. R-07：`seed-demo` 改用 `IsProd()`，生产构建移除演示口令；
12. R-15：安装完成后公开状态不再返回 installId。

**复测用例（下一轮）**
- `sec_admin` 创建自定义角色并 `PUT permissions` 提交全部权限码 → 必须拒绝；
- `sec_admin` 将含审计+用户+配置权限的角色授予任意用户 → 必须拒绝；
- `sys_admin` 停用审计员 → 必须拒绝或需复核；
- 删除审计尾部事件、删除链头、回滚历史链头 → 前两者必须失败，回滚应被外部锚点发现；
- `scope=self` 用户写他人、改部门、重置口令 → 全部 403 且数据不变；
- 无审批 `rotate/generate` 与 CLI `crypto-rotate` → 全部拒绝。

---

## 六、声明

- 本次复测未修改仓库源码，未提交、未推送；
- 测试服务实例、SQLite 数据库、密钥、上传与导出文件均位于 `/tmp/gmrc-test`，测试服务已停止；
- 复测中的数据库篡改（删除事件、回写链状态、恢复历史链头）仅用于验证审计链检测能力，生产环境请使用独立测试库复现。
