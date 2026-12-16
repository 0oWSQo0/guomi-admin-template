# guomi-admin-template V1.0 RC 安全验收报告

- 验收对象：`guomi-admin-template`（后端构建标识 `1.0.0-M2`，前端同仓）
- 验收类型：静态代码审查 + 针对性渗透测试
- 验收日期：2026-12-16
- 测试环境：Go 后端 + SQLite 测试档（`env=test`，配置/密钥/上传目录均位于 `/tmp/gmtest`，不影响仓库数据）；服务仅监听 `127.0.0.1`
- 约束遵守：**未修改任何业务代码、未提交、未推送**；测试账号与角色均为运行时创建

---

## 一、结论

**不通过，阻塞 RC 发布。**

存在 5 项必须在 RC 前修复的问题，其中 1 项为关键（Critical）提权，4 项为高危（High）越权/完整性缺陷，均已通过实际请求复现：

| 编号 | 等级 | 问题 | 阻塞 |
|---|---|---|---|
| R-01 | 严重 | 安全管理员可通过“角色继承”创建超级管理员等价角色并提权（实测获得 121 项权限） | 是 |
| R-02 | 高 | 系统管理员可重置安全管理员/审计员口令并接管其账号，三员分离被击穿（实测读取审计） | 是 |
| R-03 | 高 | 审计链未锚定尾部可被截断/重算，链校验仍返回 `valid=true`（实测） | 是 |
| R-04 | 高 | 数据权限仅约束读接口，写接口无对象级校验；未配置范围时默认放行全部（实测越权修改他人资料） | 是 |
| R-05 | 高 | 密钥轮换存在免审批直连接口，双人复核可被单角色绕过（实测单人轮换 `index_hmac`） | 是 |

R-06 ~ R-14 为中等风险，可在 RC 前完成风险接受或随首发补丁修复；R-15 ~ R-18 为低风险。

结论依据：上述问题直接违反“三员分离、最小权限、审计不可篡改、数据权限可控”四项验收口径，其中 R-01/R-02 可让单一管理员获得系统全部权限，属于发布阻断级缺陷。

---

## 二、测试范围与方法

覆盖用户指定的 9 个域：国密算法与密钥/证书生命周期、认证会话与 TOTP、RBAC/三员/数据权限、字段加密/盲索引/脱敏、审计链、导出审批与水印、文件上传、安装向导、配置与凭据存储。

方法：
1. 全量静态审查后端 `internal/{logic,controller,dao,pkg}` 与前端鉴权/水印实现；
2. 运行 `go build ./...`、`go vet ./...`、`go test ./...` 建立基线（全部通过）；
3. 启动独立测试实例，创建系统管理员/安全管理员/审计员/业务用户四类账号，逐项验证越权、注入、会话固定与重放、敏感信息泄露、上传绕过、水印移除、审计篡改；
4. 对审计库做受控写入（模拟已获取数据库写权限的攻击者），验证链校验的检测能力与盲区。

---

## 三、风险清单

### R-01【严重】角色继承导致安全管理员提权为超级管理员等价权限

**位置**：[role.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/role.go#L91-L135)（CreateRole 父角色校验）、[role.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/role.go#L152-L175)（UpdateRole 仅防环）、[authz.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/authz.go#L84-L150)（有效角色继承）、[seed.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/seed/seed.go#L267-L295)（sec_admin 持有 `system:role:create/update` 与 `system:user:assign-role`）

**证据（实测）**：
1. 以 `sec_admin` 登录，`POST /api/v1/roles` 创建 `evilrole` 且 `parentId=1`（`super_admin` 的角色 ID），接口返回 `{"code":"OK","id":11,"parentId":1}`；
2. 以 `sec_admin` 将该角色授予普通账号 `tuser1`（`PUT /api/v1/users/6/roles` 返回成功）；
3. `tuser1` 登录后 `GET /api/v1/auth/me` 返回 `roles=["evilrole"]`、`permissions=121`（超级管理员全量权限数）；
4. 该账号随即成功访问审计事件（`200`，`total=58`）、修改安全配置（`200`）、创建新用户（`201`）。

**影响**：单一安全管理员即可铸造“超级管理员等价”账号，绕过“super_admin 仅用于安装期”的设计与三员分离；且 `effectiveRoleIDs` 对内置角色无“不可继承”限制，`UpdateRole` 也可把既有自定义角色的父级改为 `super_admin`，影响面更大。

**修复建议**：
- `CreateRole/UpdateRole` 禁止将父角色指向内置特权角色（`super_admin`，以及按需限制 `sys_admin/sec_admin/aud_admin`）；
- 在 `effectiveRoleIDs` 中禁止自定义角色继承内置三员角色，或对继承链做“权限不得超授予者”的上限校验；
- 为内置角色增加 `inheritable=false` 标记并在服务端强制执行；
- 对角色父级变更与授权变更增加双人复核与高危审计告警。

---

### R-02【高】三员口令重置无隔离，系统管理员可接管审计/安全账号

**位置**：[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L428-L482)（ResetPassword 无目标角色校验）、[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L369-L427)（SetUserStatus 同样无角色隔离）、[seed.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/seed/seed.go#L239-L264)（sys_admin 持有 `system:user:reset-password`）

**证据（实测）**：
1. `sys_admin` 会话调用 `POST /api/v1/users/3/reset-password` 为审计员设置新口令，返回 `{"code":"OK"}`；
2. 使用该口令登录 `aud2` 成功，强制改密后 `GET /api/v1/audit/events` 返回 `200` 且可读取审计记录；
3. 对 `sec_admin` 重复同样操作后，成功调用 `PUT /api/v1/config/security.login.failure_limit` 修改安全配置；
4. 另可用 `SetUserStatus` 停用除“最后一个审计员”外的其他三员账号（仅剩 1 个时被拦截）。

**影响**：三员分离在“账号控制面”失效。系统管理员无需授权权限即可冒充安全管理员或审计员，实现“运维 + 授权/审计”职责合一，属于典型的职责分离（SoD）绕过。

**修复建议**：
- 重置口令、启停账号、变更角色等操作，若目标账号持有内置三员角色，必须由另一名不同职责管理员复核（四眼）或走审批工单；
- 禁止 sys_admin 重置 sec_admin/aud_admin 的口令，或仅允许“重置为一次性凭据 + 强制双因子 + 通知审计员”；
- 对跨三员的账号操作记录不可忽略的高危审计事件并触发告警；
- 三员账号强制启用 TOTP（见 R-14）。

---

### R-03【高】审计链尾部可截断并可重算，校验仍判定通过

**位置**：[store.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/audit/store.go#L81-L160)（按 `batchSize` 锚定）、[store.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/audit/store.go#L287-L360)（Verify 仅按链状态 `last_seq` 遍历）、[store.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/audit/store.go#L128)（链哈希使用无密钥 `crypto.Hash`，未使用 `audit_hmac` 密钥）

**证据（实测）**：
1. 基线：`POST /api/v1/audit/verify` 返回 `{"valid":true,"checked":33,"anchorsChecked":3,"anchorsValid":3}`；
2. 直接删除最新一条事件（第 34 条，位于最后一个锚点之后），并把 `sys_audit_chain_state.last_seq/last_hash` 回写为第 33 条；
3. 再次校验返回 `{"valid":true,"checked":33,"to":33,"anchorsChecked":3,"anchorsValid":3,"reason":null}` —— **删除未被发现**；
4. 正向对照：仅修改第 5 条事件的 `actor_name`，校验返回 `{"valid":false,"brokenSeq":5,"reason":"记录内容哈希不匹配（疑似被篡改）"}`，说明锚定段检测有效。

**影响**：默认每 100 条才生成一次 SM2 锚定；最后一个锚点之后的“尾部”（低流量系统可能覆盖数天日志）可被删除、改写并用无密钥 SM3 重算整条链，校验依旧通过。攻击者可借此抹除导出、授权、密钥操作等近期高危审计证据。`audit_hmac` 密钥体系已定义但未用于链计算，属设计未闭环。

**修复建议**：
- 链哈希改为 `HMAC-SM3(audit_hmac_key, prev_hash || 记录)`，密钥由 HSM/密钥服务托管，杜绝离线重算；
- 缩短锚定周期（每条或每批 1~10 条）并对锚点做外部可信时间戳/WORM 存储，校验时要求“最新事件必须被某个锚点覆盖”；
- Verify 增加 `seq` 连续性、事件总数/首尾锚点覆盖检查，发现“尾部无锚点”直接告警；
- 数据库层对 `sys_audit_event` 撤销应用账号 UPDATE/DELETE 权限或加触发器，归档通过专用账号完成。

---

### R-04【高】数据权限只读生效、写接口缺对象级校验，且默认 fail-open

**位置**：[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L316-L367)（UpdateUser 无范围校验）、[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L369-L427)、[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L428-L482)、[user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L483-L520)（AssignRoles）；对照 [user.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/user.go#L106-L130) 读取路径调用了 `scopeAllowsUser`；[authz.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/authz.go#L145-L150)（未配置范围时 `All=true`）

**证据（实测）**：
1. 创建仅继承 `sys_admin` 权限的自定义角色，将数据范围设为 `self`（`PUT /roles/{id}/data-scope` 返回 `scope=self`），授予 `pwnuser`；
2. `pwnuser` 列表接口正确只返回自己（`total=1`）；
3. `pwnuser` 调用 `PUT /api/v1/users/2` 修改他人资料，响应 `404`，但以高权限会话复查发现 `displayName` 已被改为“越权修改成功”——**写操作实际成功**；
4. 另经代码确认，`ResetPassword`、`SetUserStatus`、`AssignRoles` 均未调用 `scopeAllowsUser`。

**影响**：任何获得 `system:user:update/status/reset-password/assign-role` 的自定义角色都可跨部门/跨范围修改、停用、重置口令或改派角色，形成水平越权；`404` 响应还会误导审计与前端。此外，角色未配置数据范围时默认返回“全部”，新角色默认越权，属 fail-open。

**修复建议**：
- 所有对象级写操作统一先做 `scopeAllowsUser`（及部门子树）校验，越权返回 404 且不落库；
- 默认数据范围改为 `self`（或显式 `deny`），仅在显式配置 `all` 时放开；
- 对越权尝试记录安全审计事件（当前无）；
- 增加集成测试覆盖“范围=self 用户无法写他人”。

---

### R-05【高】密钥轮换/销毁可绕过双人复核

**位置**：[router.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/router/router.go#L186-L189)（保留直连 rotate/archive/destroy）、[seed.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/seed/seed.go#L276-L278)（sec_admin 同时持有 rotate/generate/approve）、[crypto.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/crypto.go#L137-L175)

**证据（实测）**：
- `sec_admin` 直接调用 `POST /api/v1/crypto/keys/index_hmac/rotate`，返回 `{"code":"OK","version":3}`，全程无审批记录、无第二人参与；
- 审批流 `key-rotations` 虽实现“申请人≠审批人”，但直连接口始终可用；文档也承认该接口“保留（审计中 reviewedBy 为空）”。

**影响**：作为国密密钥生命周期核心控制的双人复核可被单角色绕过；同一安全管理员还可 `generate` 新密钥并 `rotate` 生效，审计中无法区分“审批轮换”与“直连轮换”。

**修复建议**：
- RC 前下线或默认禁用直连 rotate/archive/destroy，统一走审批流；
- 若必须保留应急接口，要求携带审批令牌/工单号，并强制 `reviewedBy` 非空；
- 职责拆分：`crypto:key:generate` 与 `crypto:key:approve` 不应授予同一内置角色；
- 轮换/销毁前后对受影响密文与盲索引生成影响评估报告。

---

### R-06【中】安装向导 `test-db` 未认证 SSRF/端口探测，且代理头可伪造

**位置**：[router.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/router/router.go#L97)（公开路由）、[install.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/install.go#L193-L260)（TestDB 可连任意 host/port）、[install.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/install.go#L139-L150)（仅正则校验主机名）、[controller.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/controller/controller.go#L75-L90)（XFF 直接信任）、[router.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/router/router.go#L378)

**证据**：安装未完成时，`POST /install/test-db` 无需认证；`host` 允许 `127.0.0.1`、内网段、任意域名，服务端会发起 MySQL 握手连接并回显连接错误，可被用作内网端口探测/数据库口令爆破。安装门禁仅依据来源 IP（默认仅私网/回环），而 `server.trustProxy=true` 时 `ClientIP` 无条件采信 `X-Forwarded-For`，攻击者可伪造 `127.0.0.1` 绕过门禁。

**修复建议**：安装接口仅允许 Unix Socket 或本机回环访问；目标 host 采用白名单/正则限制为私网并禁止回环与元数据地址；`trustProxy` 配置受信代理 CIDR 列表，非受信来源忽略 XFF；对 `test-db` 做频率限制与审计。

---

### R-07【中】`seed-demo` 生产防护判断错误，可写入固定口令三员账号

**位置**：[main.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/cmd/server/main.go#L502-L522)、[demo.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/demo.go#L15-L18)、[config.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/config/config.go#L308-L309)

**证据**：`server.env` 仅接受 `dev|test|prod`，但防护条件写成 `cfg.Server.Env == "production"`，该分支永远不成立。实测 `env=prod` 配置下执行 `gm_cms seed-demo`，程序未返回“生产环境禁止”，而是继续进入数据库连接阶段。命令成功时会使用固定口令 `Gm@2026Sec!` 创建/重置 `sysadmin/secadmin/auditor` 三个管理员账号，并将口令打印到 stdout；前端登录页也内置同一演示口令（DEV 构建可见）。

**影响**：一旦运维在prod误执行该命令，将产生三个已知口令的管理员账号，且覆盖既有三员口令，属“默认/弱口令”高危风险。

**修复建议**：改为 `cfg.IsProd()` 判断；生产编译期通过 build tag 移除 `seed-demo`；固定口令改为随机生成并一次性输出；启动时检测并拒绝演示账号存在于 prod。

---

### R-08【中】会话 Cookie 缺 `Secure`，TLS 默认关闭，令牌长期驻留 localStorage

**位置**：[controller/auth.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/controller/auth.go#L30-L45)、[client.ts](file:///workspace/guomi-admin-template-mrpdpic3/frontend/src/lib/api/client.ts#L122-L131)

**证据**：登录响应 `Set-Cookie: gm_session=...; Path=/; HttpOnly; SameSite=Strict`，无 `Secure`；服务默认 `tls.enabled=false`。前端将 Bearer 令牌写入 `localStorage`，任何同源 XSS 均可窃取。

**修复建议**：生产强制 TLS 并设置 `Secure`（可加 `__Host-` 前缀）；优先仅使用 HttpOnly Cookie，前端不再持久化令牌或改用内存态；补充 CSP 与 XSS 回归测试。

---

### R-09【中】审计写入失败 fail-open，高风险动作可无审计落库

**位置**：[env.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/app/env.go#L268-L280)

**证据**：`store.Append` 失败时仅写本地 journal 并记录日志，业务调用继续成功返回。若审计表被锁、磁盘满或数据库故障，密钥销毁、角色授权、导出审批等操作仍会生效。

**修复建议**：对高危动作（授权、密钥、导出、配置、账号）实现“审计失败即拒绝”（fail-closed）；本地 journal 也应哈希链化并纳入归档校验。

---

### R-10【中】上传仅校验扩展名，内容与病毒扫描均未生效

**位置**：[m2s3_file.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/m2s3_file.go#L84-L143)、[m2s3.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/controller/m2s3.go#L432-L451)

**证据（实测）**：
- 上传扩展名 `.pdf`、实际内容为 `<html><script>alert(document.domain)</script></html>` 且声明 `text/html`，返回 `{"code":"OK","mime":"text/html","ext":".pdf","scan":"skipped","scanMsg":"病毒扫描接口未接入（storage.scanCommand 为空）"}`；
- `.txt` 文件内含 `<?php system($_GET["c"]); ?>` 同样被接受；
- 正向：`.svg` 被拒、`../../../../tmp/pwn.txt` 文件名被 `filepath.Base` 归一化、20MB 上限生效、下载带 `Content-Disposition: attachment` 与 `nosniff`（未形成存储型 XSS）。

**影响**：可上传恶意文档/木马供内部下载传播；若后续接入预览/内联渲染，`text/html` 用户可控 MIME 会升级为存储型 XSS。

**修复建议**：按魔数校验真实类型并与扩展名白名单交叉校验；图片/PDF 重编码或剥离脚本；强制接入 AV 且扫描失败视为拒绝；MIME 由服务端按魔数生成，不采信上传头；对下载域名使用独立域或 `Content-Security-Policy: sandbox`。

---

### R-11【中】盲索引密钥轮换后旧索引失效，缺少自动重建

**位置**：[crypto.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/crypto.go#L137-L175)、用户检索使用当前活动 `index_hmac` 密钥（`IndexHMAC`）

**证据（实测）**：创建手机号为 `13800138000` 的用户并检索命中（`total=1`）；单人轮换 `index_hmac` 至 v3 后同一关键字检索返回 `total=0`，而直接读取该用户手机号/邮箱仍可正常解密。字段加密轮换因信封携带版本号不受影响。

**影响**：密钥轮换后按手机号/邮箱/用户名（盲索引）检索静默失效，可能被误判为“数据不存在”，影响业务与合规取证；现有 `data-encrypt` 回填命令可修复，但无提醒、无自动触发、无进度校验。

**修复建议**：轮换流程强制附带盲索引重建任务（分页回填 + 进度/失败重试），完成前禁止将新密钥标记为唯一活动版本；检索失败时提示“索引重建中”；补充轮换回归用例。

---

### R-12【中】凭据与密钥材料落盘保护不足，数据库账号权限过大

**位置**：[service.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/cryptosvc/service.go#L215-L232)（`root.key` 明文 0600）、[config.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/config/config.go#L397-L409)（DSN 直接字符串拼接）、`data/install.json` 明文保存运行时 DSN、[install.sh](file:///workspace/guomi-admin-template-mrpdpic3/backend/deploy/install.sh#L82-L102)

**证据**：
- 实测密钥目录 `root.key`（32B）与 `keystore.json` 均为 `0600`，但 `root.key` 为明文，软件模式下 KEK 可由同机文件推导，落盘加密对拥有文件读权限的攻击者仅为混淆；
- `install.json` 与运行时 DSN 明文包含数据库口令（权限 0600）；
- `DSNFromParts` 未转义口令，含 `@ : /` 等字符会破坏 DSN 或被用于参数注入；
- 部署脚本给应用账号授予 `DROP/ALTER/CREATE` 及审计表 `DELETE` 权限，安装后未自动回收。

**修复建议**：生产仅允许 HSM/密码机模式并移除 `allowSoftInProd` 逃生开关；数据库口令改为密钥服务托管或加密存储；DSN 使用 `mysql.Config.FormatDSN`；安装完成后自动降权（去除 DDL，审计表禁 UPDATE/DELETE）；提供权限自检。

---

### R-13【中】导出/页面水印可移除且字段不完整；摘要算法不一致

**位置**：[m2s3_export.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/m2s3_export.go#L64-L80)（水印参数）、[m2s3_export.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/m2s3_export.go#L449)、[m2s3_export.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/m2s3_export.go#L508)（SHA-256）、[watermark.ts](file:///workspace/guomi-admin-template-mrpdpic3/frontend/src/lib/watermark.ts#L5-L23)、[Watermark.tsx](file:///workspace/guomi-admin-template-mrpdpic3/frontend/src/components/layout/Watermark.tsx#L49)

**证据（实测）**：
- CSV 导出含两行 `# 导出水印 ...` 注释及末列 `导出水印`，删除末列/注释行即可完全去除，内容不受影响（审批与审计记录仍在，可追溯但水印本身无密码学绑定）；
- 前端水印组件只传入 `profile` 与时间，未传 `ip/traceId`，`dept` 也未提供，因此策略配置的 IP/TraceId/部门字段会被静默丢弃；
- 导出文件与上传文件摘要使用 `sha256.Sum256`，与系统的 SM3 国密口径不一致，且导出文件无 SM2 签名。

**修复建议**：明确水印为“威慑”而非完整性控制，并在验收文档中界定；导出文件追加 SM2 签名与 SM3 摘要，提供离线验签工具；补齐前端水印字段（dept/ip/traceId）并在服务端下发；对移除水印的二次传播依赖审计+文件指纹追责。

---

### R-14【中】三员账号默认未强制 TOTP，安全管理员可关闭他人 TOTP 要求

**位置**：[seed.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/seed/seed.go#L239-L312)（内置角色未设置 `TOTPRequired`）、[totp.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/totp.go#L303-L325)（仅保护 `super_admin`）、[router.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/router/router.go#L134)

**证据**：内置 `sys_admin/sec_admin/aud_admin` 的 `TOTPRequired` 默认 false，登录仅口令；`sec_admin` 可通过 `PUT /roles/{id}/totp` 关闭 `sys_admin`/`aud_admin`（及自身）的双因子要求，仅 `super_admin` 被硬编码保护。实测 TOTP 绑定、登录、一次性验证码与重放拒绝均正常（重放第二次返回 `TOTP_INVALID`）。

**修复建议**：内置三员角色安装时默认 `TOTPRequired=true` 且在完成绑定前限制业务访问；关闭三员 TOTP 需双人复核并记高危审计；`SetRoleTOTPRequired` 增加“不得降低内置管理员角色要求”的硬校验（不依赖角色 code 可绕过）。

---

### R-15【低】安装状态公开泄露 installId

**位置**：[install.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/install.go#L58-L90)

**证据（实测）**：未认证 `GET /install/status` 在已安装状态下返回 `{"installed":true,"installId":"d64e8ef9cff3c9cc0275ac337da68459","tokenRequired":false}`。

**修复建议**：安装完成后公开状态仅返回 `installed=true` 与版本，不返回 installId/内部路径；如需运维查询，走认证接口。

---

### R-16【低】登录错误可枚举账号状态

**位置**：[auth.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/logic/auth.go#L107-L136)

**证据**：不存在用户返回 `UNAUTHENTICATED`，禁用账号返回 `ACCOUNT_DISABLED`，锁定账号返回 `ACCOUNT_LOCKED`，可据此判定账号存在性与状态。

**修复建议**：对外统一为“用户名或口令错误”，仅在审计日志记录真实原因；对锁定提示改为通用文案。

---

### R-17【低】证书/证据包生命周期校验不完整

**位置**：[compliancepkg.go](file:///workspace/guomi-admin-template-mrpdpic3/backend/internal/pkg/compliancepkg/compliancepkg.go#L88-L105)、证书导入/吊销逻辑 `internal/logic/crypto.go`

**证据**：证据包验签使用“当前活动 audit_sign 密钥”，忽略信封中的 `publicKey`，密钥轮换后历史证据包无法验签；证书的有效期/用途/吊销仅在 TLS 校验链中使用，SM2 签名与加密操作不校验证书状态；导入私钥未校验与证书公钥匹配。

**修复建议**：验证时按 `kid/公钥指纹` 从可信密钥库取历史公钥；签名/加密前校验证书有效期、KeyUsage 与吊销状态；导入时校验私钥-证书配对。

---

### R-18【低】部署脚本口令拼接与回显

**位置**：[install.sh](file:///workspace/guomi-admin-template-mrpdpic3/backend/deploy/install.sh#L74-L102)

**证据**：`--db-pass` 值直接拼入 SQL heredoc（单引号未转义），恶意/含引号口令可造成 SQL 语法错误甚至注入；自动生成口令会 `echo` 到终端，可能进入 CI/运维日志。

**修复建议**：使用 `mysql --defaults-extra-file` 或参数化客户端；口令仅写 0600 文件并以“已生成，见文件”提示；对输入做字符集与长度校验。

---

## 四、控制域验收矩阵

| 控制域 | 结论 | 说明 |
|---|---|---|
| SM2/SM3/SM4 算法实现 | 通过 | SM4-GCM（随机 12B nonce）、SM2 加解密/签名、SM3 摘要/PBKDF2 使用正确，密文含 purpose AAD 与密钥版本 |
| 密钥/证书生命周期 | 部分通过 | 轮换后旧密文可解、密钥版本化；但双人复核可绕过（R-05）、盲索引不重建（R-11）、证书状态未参与业务加解密（R-17） |
| 认证会话 | 部分通过 | 服务端生成令牌并仅存 SM3 哈希、空闲/绝对超时、并发限制、改密/重置/改角色撤销会话；但 Cookie 无 Secure、令牌入 localStorage、无设备绑定（R-08） |
| TOTP | 部分通过 | 绑定需口令+验证码、验证码一次性（实测重放被拒）、恢复码单次、5 次失败失效；但三员默认不强制且可被关闭（R-14） |
| RBAC/三员 | 不通过 | 角色继承提权（R-01）、口令重置击穿分离（R-02）；API 层对内置角色的权限隔离（sys_admin 无授权/审计）本身有效 |
| 数据权限 | 不通过 | 读接口有效、写接口无对象级校验、默认 all（R-04） |
| 字段加密/盲索引/脱敏 | 部分通过 | SM4-GCM + SM3-HMAC 盲索引、信封版本化、列表脱敏与敏感字段权限生效；轮换后索引失效（R-11），自定义脱敏规则未驱动列表脱敏（低） |
| 审计链 | 不通过 | 内容篡改可检出、无删除 API（405）；但未锚定尾部可截断/重算（R-03），写失败 fail-open（R-09） |
| 导出审批与水印 | 部分通过 | 申请人≠审批人、待审批不可下载、水印强制写入、CSV 公式注入防护、审批/下载留痕；水印可去除、摘要 SHA-256、字段不完整（R-13） |
| 文件上传 | 部分通过 | 扩展名白名单、20MB 限制、随机存储名、路径穿越归一化、SVG 拒绝、下载 attachment+nosniff；内容/AV 未校验（R-10） |
| 安装向导 | 部分通过 | 安装令牌、TTL、一次性、失败回滚、已安装拒绝重装；test-db SSRF、XFF 伪造、状态泄露、demo 防护失效（R-06/R-07/R-15） |
| 配置与凭据存储 | 部分通过 | 配置项白名单与范围校验、prod 禁明文口令/软密码模块、文件 0600；DSN/root.key 明文、DSN 拼接、DB 权限过大（R-12） |

---

## 五、已验证有效的控制（建议保留并纳入回归）

1. **注入**：用户检索 `keyword=' OR 1=1--` 返回 `total=0`，全量 SQL 使用占位符，未发现拼接注入；`LIKE` 参数均绑定。
2. **会话固定**：登录前注入 `gm_session=attacker-fixed-token`，登录后服务端下发全新令牌，固定令牌无效。
3. **TOTP 重放**：同一验证码在第二次挑战中被拒（`TOTP_INVALID`），`LastUsedStep` 生效；绑定需口令会话，解绑需口令+验证码。
4. **越权 API 基线**：未认证访问 `/api/v1/users` 返回 401；sys_admin 访问审计/配置写/角色授权分别返回 403；导出“自审批”被拒。
5. **导出审批**：待审批下载被拒；审批后下载成功；CSV 对所有以 `= + - @` 开头/包含的单元格加 `'` 前缀，抑制公式注入。
6. **上传防护**：`.svg` 拒绝、路径穿越文件名归一化、超限拒绝、下载 `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`。
7. **审计内容篡改检测**：修改历史事件内容后 `verify` 精确定位 `brokenSeq=5`。
8. **密钥版本化**：`field_encrypt` 轮换后旧密文仍可解密。
9. **配置防篡改**：配置更新只允许白名单键，prod 禁止开启明文口令；审计事件记录键与新值。
10. **响应头**：未配置 CORS 通配，`Cross-Origin-Resource-Policy: same-origin`，降低跨站读取风险。

---

## 六、修复与复测建议

**RC 前必须完成（阻塞项）**
1. 封堵角色继承提权：内置角色不可继承 + 授权上限校验 + 回归用例（R-01）；
2. 三员账号操作隔离/双人复核（R-02）；
3. 审计链 HMAC 化、缩短锚定周期、校验尾部锚点覆盖、DB 层禁改删（R-03）；
4. 写接口统一对象级数据权限并默认 deny（R-04）；
5. 密钥轮换/销毁统一走审批，移除直连逃生口（R-05）。

**RC 前建议完成（可风险接受但需书面记录）**
6. 安装向导 SSRF/代理头加固（R-06）；
7. seed-demo 生产禁用与固定口令移除（R-07）；
8. Cookie Secure/TLS/令牌存储调整（R-08）；
9. 审计 fail-closed（R-09）；
10. 上传魔数校验+AV（R-10）；
11. 盲索引轮换重建（R-11）；
12. 凭据加密与 DB 降权（R-12）；
13. 水印/摘要国密一致性（R-13）；
14. 三员强制 TOTP（R-14）。

**复测清单**：创建 `sec_admin` 尝试以 `super_admin` 为父角色（应 403）；`sys_admin` 重置审计员口令（应 403/需审批）；删除审计尾部事件后 `verify` 必须失败；`scope=self` 用户写他人（应 404 且数据不变）；无审批直连轮换（应 403）；上传伪造 MIME 的 HTML/PDF（应拒）；轮换 `index_hmac` 后检索仍命中。

---

## 七、声明

- 本次验收未修改仓库任何代码，未执行任何 Git 提交或推送；
- 测试实例、数据库、密钥与上传文件均位于 `/tmp/gmtest`，测试服务已停止；
- 报告中的“实测”结论均来自本次测试环境的真实请求/数据库操作，生产环境复测时请使用独立测试库与测试账号。
