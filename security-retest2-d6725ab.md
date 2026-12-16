# guomi-admin-template V1.0 RC 安全复测报告（第二轮，d6725ab）

- 复测对象：`origin/main` `d6725ab`（fix(backend): 修复安全复测三员互斥、跨员停用、CLI 轮换与审计外锚定及中危项）
- 复测日期：2026-12-16
- 复测方式：拉取最新 main → 独立目录构建 → 全新 SQLite 测试实例（`/tmp/gmrc2-test`，端口 18560）→ 原用例重放 + 中危项抽查
- 基线：`go build ./...` 通过；`go test ./...` 全部通过（含 RC2 集成测试）
- 约束：未修改代码、未提交、未推送

---

## 一、结论

**安全阻断项已全部闭环，但 RC 仍不能放行：存在 1 项新增启动回归。**

| 项目 | 结果 | 是否阻塞 |
|---|---|---|
| R-01 自定义角色全量权限 / 越权授予 / 三员互斥 | **已修复**：全量 121 权限、越权授予、跨职责组合均被拒 | 否 |
| 跨三员停用账号 | **已修复**：`sys_admin` 停用审计员/安全管理员均 403 | 否 |
| CLI `crypto-rotate` 生产禁用 | **已修复**：prod 下直接报错拒绝 | 否 |
| 审计外部锚定 | **已修复原用例**：恢复历史链头后 `valid=false`（锚定文件完好） | 否（见残余） |
| 中危项 9 项 | 7 项修复、1 项部分（AV 未接入）、1 项修复但残留 | 否（附条件） |
| **新增回归：`server.trustedProxies` 默认值非法** | **缺省/旧配置启动失败**，升级不更新既有 `config.yaml` | **是（部署阻断）** |

因此：**安全验收口径下可解除安全阻塞；但发布口径下 RC 仍阻塞**，需先修复 `trustedProxies` 默认值问题并重新验证启动与升级路径。

---

## 二、阻断项复测明细

### R-01 角色权限与三员互斥 —— 已修复

**实测（`sec_admin` 会话）**
1. 创建角色 `parentId=1`（super_admin）：`400 INVALID_ARGUMENT`，“父角色不能是超级管理员或三员角色”；
2. 提交数据库内全部 **121** 个权限码：`403 SOD_VIOLATION`，“角色不得拥有全部权限，请按三员职责拆分授权”；
3. 授予自身未持有的 `system:user:update`：`403 PERMISSION_DENIED`，“授予者不得授出自身未持有的权限”；
4. 授予 `system:role:grant + system:user:create`（安全+系统职责）：`403 SOD_VIOLATION`，“三员职责互斥：角色不得同时拥有系统管理、安全管理权限”；
5. 授予自身职责子集 `system:config:update + system:role:grant`：`200 OK`（符合预期）。

**超级管理员对照**
- `super_admin` 授予 `system:user:create + audit:event:list`：`403 SOD_VIOLATION`，“角色不得同时拥有审计、系统管理权限”；
- 只授予“审计读 + 用户读”这类中性只读权限：允许（设计上只读不计入职责）。

**实现位置**（`d6725ab`）：`internal/logic/role.go:276-296`（全量权限拒绝、授予者权限上限）、`internal/logic/role.go:362-382`（与角色 code 无关的职责互斥）、`internal/logic/role.go:457-459`（所有角色统一执行）。

**残余（升级路径，中危）**：升级不会重新校验既有角色的历史权限组合；RC1 期间创建的全权角色仍可能保留并可被分配。建议启动时扫描并隔离违反三员互斥的角色，或在 `AssignRoles` 时按有效权限复检。

---

### 跨三员停用账号 —— 已修复

**实测**
- `sys_admin` 停用审计员（id=4）：`403 SOD_VIOLATION`，“跨三员停用账号被禁止，请由同角色管理员处理”；
- `sys_admin` 停用安全管理员（id=3）：`403 SOD_VIOLATION`；
- `super_admin` 停用审计员：仍被“不得停用最后一名 aud_admin”拦截（仅 1 名审计员，符合设计）。

实现：`internal/logic/user.go:372-420`（跨员停用 + 最后一名保护）。

---

### CLI `crypto-rotate` 生产禁用 —— 已修复

**实测（prod 配置，MariaDB 不可达也不影响前置校验）**
- `gm_cms crypto-rotate -purpose index_hmac -c prod.yaml`
  → `错误: 生产环境禁止通过 CLI 直接轮换密钥，请使用双人申请/审批流程（POST /api/v1/crypto/key-rotations）`
- `gm_cms seed-demo -c prod.yaml`
  → `错误: 生产环境禁止写入演示账号；如确需演示请显式加 -force`

实现：`internal/cmd/server/main.go:591-595`（CLI 轮换）、`:557-559`（演示账号，已改用 `IsProd()`）。

---

### 审计外部锚定 —— 原用例已修复

**实测**
1. 基线校验：`{"valid":true,"headChecked":true,"externalAnchorChecked":true,"externalAnchorSeq":31}`；
2. 追加 3 条审计事件后：`externalAnchorSeq=35`；
3. 删除 seq>32 的事件、回写 `sys_audit_chain_state`，并恢复历史签名头到 seq=32（外部锚定文件不动）：
   `{"valid":false,"reason":"外部锚定计数 36 高于库内链头 32（疑似恢复历史链头）","headSeq":32,"externalAnchorSeq":36}`
   —— **原“恢复历史链头”攻击路径已封堵**；
4. 删除外部锚定文件后再校验：`{"valid":true,"externalAnchorChecked":false}`（见残余）。

实现：`internal/pkg/audit/store.go:62-160`（`dataDir/audit-head.anchor` 追加式签名链头）、`:478-510`（锚定序号/哈希/签名与库内链头比对）。

**残余风险（中危）**
- 锚定文件位于本机 `dataDir`（0600）。若攻击者同时具备主机文件写权限，删除锚定文件后 `verify` 会以当前（被回滚的）链头**静默重新播种**并返回 `valid=true`。
- 建议：锚定文件放到独立只追加介质/WORM/远端日志服务，或至少提供启动时“锚定文件缺失即告警”与离线副本；删除锚定文件必须被记录为高危事件。

---

## 三、中危项复测

| 项目 | 结果 | 证据 |
|---|---|---|
| `seed-demo` prod 判断 | **已修复** | `env=prod` 下返回“生产环境禁止写入演示账号”，不再进入数据库连接 |
| 审计写失败 fail-closed | **已修复** | 人为制造 seq 冲突后：第 1 次变更返回 200 但审计写失败，第 2 次变更返回 `503 AUDIT_UNAVAILABLE`；读接口仍 200 |
| 上传魔数/主动内容 | **已修复** | HTML 内容伪装 `.pdf` → `400 FILE_TYPE_REJECTED`（内容与扩展名不匹配）；含 `<?php` 的 `.txt` → `400`（文本含可主动执行标记）；真实 PDF → `201` |
| 上传 AV | **部分修复** | 真实 PDF 仍返回 `scan:"skipped"`（`storage.scanCommand` 为空），AV 仍是集成点，生产须显式接入 |
| 盲索引轮换后检索 | **已修复** | 手机号 `13900139001` 轮换前 `total=1`；经审批轮换 `index_hmac` 后仍 `total=1`（自动回填重建） |
| `root.key`/`install.json` 权限 | **已修复** | 均为 `-rw-------`（0600）；`install.json` 仍明文保存 DSN（仅权限层面要求已满足） |
| 数据库最小权限 | **已修复** | 运行账号仅 `SELECT,INSERT,UPDATE,DELETE`；迁移账号独立持有 DDL（`deploy/install.sh:118-128`） |
| 三员 TOTP 强制 | **已修复（生产）** | `threeMemberTOTPEnforced` 在 prod 对 super_admin 与三员强制 TOTP（`internal/logic/totp.go:76-90`），并有单元测试覆盖；dev/test 按设计不强制 |
| `/install/status` 去 installId | **已修复** | 未认证响应：`{"installed":true,"installId":null,"tokenRequired":false}` |

**fail-closed 残余（低）**：触发审计故障的那一次变更在业务落库后才写审计，因此该次操作返回成功但未被记录；后续变更才被拒绝。若要求“写审计失败则业务回滚”，需将审计写入纳入同一事务或改为前置审计。

**上传残余（条件）**：魔数/主动内容校验已生效，但 AV 未接入；验收需在部署基线中强制 `storage.scanCommand`，否则“AV”项只能按风险接受处理。

---

## 四、新增回归（RC 阻塞）

### N-01【高】`server.trustedProxies` 缺省值不可解析，缺省/旧配置启动失败

**现象**：使用未显式配置 `server.trustedProxies` 的合法配置启动，进程直接退出：
```
错误: server.trustedProxies 包含非法 CIDR "127.0.0.1/32,::1/128"
```

**根因**：`internal/pkg/config/config.go:168-171` 使用
`getList("server.trustedProxies", "127.0.0.1/32,::1/128")`，
默认值是逗号拼接的**单个字符串**，`Strings()` 不会按逗号切分，随后 `parseTrustedProxies` 将整串当 CIDR 解析失败（`config.go:437`）。

**影响**
- 任何最小配置（只写 address/env/database）无法启动；
- `deploy/upgrade.sh` 只更新 `config.example.yaml`，不会改写既有 `manifest/config/config.yaml`；从 RC1 升级的实例因旧配置没有该键，**升级后服务无法启动**；
- 打包的 `manifest/config/config.yaml` 已包含列表，因此“全新安装且使用模板配置”不受影响，问题集中在升级与自定义配置场景。

**修复建议**：默认值改为显式列表（如 `[]string{"127.0.0.1/32","::1/128"}`），或在 `getList` 中对字符串按逗号切分；同时为旧配置提供迁移/兼容默认，并补充“缺省配置启动”和“RC1 配置升级启动”用例。

---

## 五、复测结论与放行条件

1. **安全阻断项 R-01~R-05 及上轮所列中危项均已闭环**（AV 接入为部署条件，非代码阻断）；
2. **RC 仍阻塞**：N-01 导致缺省配置和 RC1 升级配置无法启动，属发布级回归；
3. 放行条件：
   - 修复 N-01，并验证“无 `trustedProxies` 的旧配置”与“模板配置”均可启动；
   - 书面接受残余风险：锚定文件本机可删除（建议 WORM/远端）、AV 未接入需生产配置、fail-closed 首次操作未审计、历史违规角色未自动清理；
   - 下一轮复测仅需回归：启动/升级、原 R-01 三条拒绝用例、审计锚定回滚、`seed-demo`/CLI prod 拒绝。

---

## 六、声明

- 未修改仓库源码，未提交、未推送；
- 测试实例、SQLite 库、密钥、上传与锚定文件均位于 `/tmp/gmrc2-test`，服务已停止；
- 审计库篡改（删事件、回写链状态、恢复历史链头、制造 seq 冲突）仅用于验证检测与 fail-closed 能力。
