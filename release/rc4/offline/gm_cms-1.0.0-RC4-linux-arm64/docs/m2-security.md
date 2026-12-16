# M2-S1 密码与数据安全实现说明

对应 Backlog：BL-040 ~ BL-048（CRYPTO-03/05/06/08、DATA-01/02/04、AUDIT-05、DB-02）。

## 1. 密码设备抽象（CRYPTO-03）

- 统一接口 `cryptosvc.Hardware`：随机数、SM4 加解密、SM3-HMAC、SM2 签名/验签、SM2 解密、生成/销毁密钥；密钥句柄（`keyRef`）可持久化，密钥值不出设备。
- 冻结两套厂商适配面：
  - `SDFDriver`：对应 GM/T 0018 的 `SDF_OpenDevice`、`SDF_GenerateRandom`、`SDF_GenerateKeyPair_ECC`、`SDF_Encrypt/Decrypt`、`SDF_CalculateMAC`、`SDF_InternalSign_ECC/Verify`、销毁密钥。
  - `PKCS11Driver`：对应 `C_Initialize/Finalize`、`C_OpenSession`、`C_Login`、`C_GenerateKeyPair`、`C_Encrypt/Decrypt`、`C_Sign/Verify`、`C_DestroyObject`。
- 设备到场后只需 `cryptosvc.RegisterHardware("sdf"|"pkcs11", factory)`，业务代码与接口不变。
- 连接池、超时、重试、健康检查位于 `hsmService`：`crypto.device.poolSize/timeoutMs/retries/healthCheckSeconds`。
- 未注册厂商驱动时启动失败并明确提示，不会静默降级为软件实现。
- **真机验证缺口**：未在真实 SDF/PKCS#11 设备上联调；当前以 `crypto.device.simulator=true` 的内存设备验证接口、池化、降级与故障注入。生产模式仍拒绝 `soft` Provider。

## 2. 密钥全生命周期（CRYPTO-06 / CRYPTO-07）

- 用途隔离：`field_encrypt`、`config_secret`、`audit_hmac`、`index_hmac`、`audit_sign`、`login_transport`，用途不匹配直接拒绝。
- 版本化：密文信封 `v1.<purpose>.<version>.<base64>`；轮换后旧版本仍可解密，归档后保留解密能力，销毁后无法解密。
- 台账：`sys_crypto_key` 仅存用途、版本、算法、Provider、状态与公钥；`CRYPTO_KEY_*` 审计事件随链签名锚定。
- 接口与界面均不提供密钥导出；`GET /api/v1/crypto/keys` 返回结构不含 wrapped/private 字段。

## 3. 降级策略（CRYPTO-08）

- 写操作（加密、签名、HMAC、生成/轮换密钥）在 Provider 不可用时快速失败（`CRYPTO_UNAVAILABLE`），不排队、不重试到超时。
- 读操作（解密、验签、摘要）在软件 Provider 下从内存密钥缓存继续；硬件 Provider 读取失败时由业务层将敏感字段置空并在响应标记 `cryptoDegraded`，绝不回退明文或软件算法。
- 断连演练：`crypto.device.simulator=true` 或测试注入；集成测试断言断连期间写请求失败且数据库无新增行、无明文。

## 4. 字段级加密与盲索引（DATA-01 / DATA-02）

- 已登记字段：`user.phone`、`user.email`；加密前绑定字段名，跨字段密文会被拒绝。
- 存储：SM4-GCM，密文含版本与用途；数据库直查只能看到密文。
- 盲索引：`HMAC-SM3(index_hmac, field:normalized)`，前缀 `bi1_`；手机号去分隔符、邮箱转小写。
- 查询：完整手机号/邮箱按盲索引精确命中；**模糊查询明确不支持**，前缀/片段不会命中（接口仍可用用户名、姓名模糊检索）。
- 存量升级：`gm_cms data-encrypt` 幂等回填密文与索引；`sys_user.email_index/phone_index` 已建索引。

## 5. 数据脱敏（DATA-04）

- 规则：姓名、手机号、邮箱、身份证、银行卡、地址（`internal/pkg/mask`）。
- 判定：持有 `system:user:sensitive` 或查询本人时返回明文；其他情况服务端在响应体中直接返回脱敏值（`masked=true`）。
- 内置角色：系统管理员持有敏感信息权限，安全管理员与审计员不持有。

## 6. 双证书（CRYPTO-05）

- `sys_certificate` 分离 `sign` / `encrypt` 用途；支持导入、证书链展示、吊销、30 天到期预警（`CRYPTO_CERT_EXPIRING` 审计）。
- 私钥如随证书导入，由密码服务包裹后存储，任何接口不返回。
- 吊销即时生效：启用 `server.tls.enabled` 且配置 `clientCAFile` 时，握手阶段查询吊销指纹并拒绝（`certmgr.PeerVerifier`）。无直连 TLS 时由国密网关承担；网关侧吊销同步列入交付说明。

## 7. 审计归档（AUDIT-05）

- 在线留存默认 180 天（不得低于 180）；每日 `audit.archiveHour` 自动归档，或 `gm_cms audit-archive` 手动执行。
- 归档文件 JSONL、权限 0444、SHA-256 记录于 `sys_audit_archive`；删除在线行后链校验以归档段头为锚点，批次 SM2 锚定仍可验证。
- 归档可检索：`GET /api/v1/audit/archives`、`GET /api/v1/audit/archives/{id}/events`。
- 手动归档不得晚于留存截止时间，防止提前转移在线证据。

## 8. SQLite 兼容（DB-02 / DB-04）

- `database.driver=sqlite` 为单机/边缘/演示模式；开发、测试、生产统一 MariaDB。
- 纯 Go 驱动、无 cgo；启用 WAL、busy_timeout、foreign_keys；方言差异（分页、Upsert、行锁、迁移目录）由 `internal/pkg/dialect` 与 `migrations/{mysql,sqlite}` 隔离。
- 单机首启：`GM_DB_DRIVER=sqlite GM_DB_NAME=/var/lib/gm_cms/gm_cms.db GM_ADMIN_PASSWORD=... gm_cms serve`，自动建库、迁移、种子与初始管理员（首次登录强制改密）。
- 限制：单写并发、无数据库 TDE、备份需停机或使用 SQLite 在线备份；不适用于多节点集群。

## 9. 验证与剩余缺口

- 已通过：`go build ./...`、`go vet ./...`、单元测试、SQLite 全链路集成测试、MariaDB 集成测试（M1 回归 + M2）。
- 真机缺口：SDF/PKCS#11 设备联调、性能压测、网关侧证书吊销同步、生产 TLS 套件与国密网关握手验证。

## 10. 控制台契约补齐（M2-S1 第二批）

为消除前端 M2-S1 页面 mock，新增以下契约，已配置权限种子与迁移 `0005_contracts`：

| 模块 | 接口 | 权限 |
|---|---|---|
| 密码设备 | `GET/POST /api/v1/crypto/devices`、`GET/PUT/DELETE /api/v1/crypto/devices/{id}`、`POST .../{id}/test` | `crypto:device:view/list/create/update/delete/test` |
| 字段加密 | `GET/POST /api/v1/data/fields`、`PUT/DELETE .../{id}`、`POST .../validate` | `data:field:view/list/create/update/delete/validate` |
| 脱敏规则 | `GET/POST /api/v1/data/masking-rules`、`PUT/DELETE .../{id}`、`POST .../preview` | `data:masking:view/list/create/update/delete/preview` |
| 多库 | `GET/POST /api/v1/databases`、`GET/PUT/DELETE .../{id}`、`POST .../{id}/test`、`GET .../{id}/migrations` | `system:database:view/list/create/update/delete/test/migration:read` |
| 密钥生成 | `POST /api/v1/crypto/keys` | `crypto:key:generate` |
| 证书续期 | `POST /api/v1/crypto/certificates/{id}/renew` | `crypto:cert:renew` |
| 轮换复核 | `GET/POST /api/v1/crypto/key-rotations`、`POST .../{id}/approve`、`POST .../{id}/reject` | `crypto:approval:list`、`crypto:key:rotate`、`crypto:key:approve` |
| 归档策略 | `GET/PUT /api/v1/audit/archive-policy`、`POST /api/v1/audit/archives`、`POST .../{id}/verify` | `audit:policy:read/update`、`audit:archive:create/verify` |

### 口径与冲突说明

- **SM4-CBC**：前端 mock 提供 CBC 选项，PRD DATA-01 允许“实现支持时用 SM4-GCM”。当前 Provider 仅实现 GCM，契约对 CBC 明确报错；不以前端 mock 为准。
- **密码设备连接测试**：无厂商适配器时仅做 TCP 可达性探测或模拟端点校验，不伪造设备身份；协议握手需真机适配器。
- **多库**：达梦/金仓/openGauss 允许登记配置（DB-03 为 P1），连接测试返回“未接入驱动”，不返回虚假成功。
- **双人复核**：原有 `POST /crypto/keys/{purpose}/rotate` 保留（审计中 `reviewedBy` 为空）；合规路径为 `key-rotations` 申请 + 他人复核，批准后执行轮换并写入 `sys_crypto_key.reviewed_by/reviewed_at`。
- **证书续期**：按 PRD CRYPTO-05 的“更新”实现为 `renew`，保留证书 ID 与用途；已吊销证书必须重新导入。
- **数据库口令**：前端 mock 未包含口令字段，契约以只写 `password` 接收并由密码服务包裹存储，前端需补输入项后才能真实连接。
- **告警页**：`crypto/alerts` 不在本批 8 项范围内，仍为前端 mock。

## 11. 已知限制（功能验收遗留）

- **证据包版式（D-03）**：COMP-04 本轮只交付 JSON 信封（payload + SM3 摘要 + SM2 签名）及其离线验签，PDF/Excel 版式不在本轮范围；如需版式文件，应在后续迭代基于同一 payload 渲染并复用相同的摘要与签名口径。
- **离线验签信任根**：验签使用部署内的审计签名公钥，信封内 `publicKey` 仅作展示；离线环境需通过带外渠道分发公钥后再验签，不能信任信封自带的公钥。
- **导入异步（D-02）**：`POST /api/v1/imports` 返回 202 + jobId，需轮询 `GET /api/v1/imports/{id}` 与 `/{id}/errors`；任务进程内串行执行，进程重启会丢失未完成任务（不落原始文件）。
- **模块注册（BL-023）**：业务模块通过 `internal/modules.Register` 自注册，`cmd/server` 启动时统一 `Mount`；新增模块仍需在 `cmd/server` 增加一次空导入，核心路由无需修改。
