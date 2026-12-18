# ADR-002：UKey / 证书登录的本机代理契约与信任策略

- 状态：Proposed（V1.1 迭代 0 技术预研）
- 决策日期：2026-12-18
- 基线：`main` / V1.0.4
- 关联：AUTH-03、AUTH-05、N01；PRD V4.5 §AUTH-05

## 1. 背景

PRD 要求 V1.1 支持 GM/T 0016 智能密码钥匙：挑战—签名登录，私钥不出设备；校验
证书链、有效期与 OCSP/CRL；UKey 策略默认 `optional`，高权限角色默认
`required`，仅安全管理员可配置。V1.0 只预留策略和接口，不强制实机。

浏览器无法直接访问 UKey 的国密中间件，且生产通常由国密网关终止 TLS。因此需要
一个**本机代理**（桌面程序/浏览器扩展）作为 UKey 与后端之间的桥梁。

V1.0.4 已发布行为不能改变，故本迭代只交付默认关闭的后端骨架、契约与 mock 代理，
不接真实硬件、不改数据库 schema。

## 2. 决策

1. **本机代理 ↔ 后端使用普通 HTTPS JSON 契约**，不复用 mTLS 客户端证书：
   - 后端不信任代理声称的身份，一切以挑战签名和证书链为准；
   - 与现有网关/TLS 卸载方式兼容；
   - 证书状态、账号绑定、审计都在后端完成。
2. **一次性挑战绑定证书指纹、用途与账号**：
   - 登录挑战：`purpose=login`，可带用户名提示；
   - 绑定挑战：`purpose=bind`，必须来自已登录会话，绑定到 `userId`；
   - 挑战 2 分钟有效、单次使用、服务端保存，签名失败也立即作废。
3. **签名算法固定为 SM2-with-SM3**：代理对后端给出的 canonical message 做
   `sm2.SignASN1(..., sm2.DefaultSM2SignerOpts)`（默认 UID
   `1234567812345678`），后端用证书公钥 `sm2.VerifyASN1WithSM2` 验签。
4. **证书链校验使用 `smx509`**：信任根来自离线文件；校验链、有效期、CA 基本
   约束、数字签名用途与 SM2 公钥。
5. **吊销策略 fail-closed**：
   - 启用 UKey 时必须至少配置离线 CRL 或 OCSP；
   - CRL 必须校验签名、`nextUpdate` 与最大缓存时间，过期/不可验证即拒绝；
   - OCSP 通过 `OCSPChecker` 接口注入，`off|optional|required` 三态；
   - 没有可用吊销结论时拒绝登录，绝不“假定有效”。
6. **账号绑定默认文件存储（骨架）**：`data/ukey/bindings.json`，0600，原子写；
   同一证书不能绑定两个账号。V1.1 产品化时迁移为 `sys_ukey_binding` 表，字段
   保持不变。
7. **默认关闭**：`auth.ukey.enabled=false`；路由仍发布以保持契约稳定，逻辑层返回
   `FEATURE_DISABLED`（HTTP 404）。无配置、无文件时不触碰磁盘。

## 3. 接口契约（本机代理 ↔ 后端）

统一响应包络与现有 API 一致：`{code,message,traceId,data}`。

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/ukey/challenge` | 公开、限流 | 申请登录挑战 |
| POST | `/api/v1/auth/ukey/login` | 公开、限流 | 提交签名完成登录，返回 `LoginResult` 并设置会话 Cookie |
| POST | `/api/v1/auth/ukey/bind/challenge` | 已登录 | 申请绑定挑战 |
| POST | `/api/v1/auth/ukey/bind` | 已登录 | 提交签名完成绑定 |
| GET | `/api/v1/auth/ukey` | 已登录 | 当前账号绑定列表 |
| DELETE | `/api/v1/auth/ukey/{fingerprint}` | 已登录 | 解绑当前账号的证书 |

### 3.1 申请登录挑战

```json
{
  "certChain": ["-----BEGIN CERTIFICATE-----\n...leaf...", "-----BEGIN CERTIFICATE-----\n...ca..."],
  "username": "alice"
}
```

`certChain` 为 PEM 数组（也接受 base64 DER），叶子证书在前；`username` 可选，
用于缩小绑定账号范围。

响应 `data`：

```json
{
  "challengeId": "16 字节 hex",
  "purpose": "login",
  "nonce": "base64",
  "message": "base64(canonical)",
  "algorithm": "SM2-with-SM3",
  "fingerprint": "SM3(leaf DER) hex",
  "subject": "CN=alice,O=gmcms",
  "expiresAt": "2026-12-18T12:00:00Z"
}
```

canonical message 固定为（UTF-8，无尾随换行）：

```text
gmcms-ukey-v1
purpose=<login|bind>
challenge=<challengeId>
nonce=<base64>
fingerprint=<sm3-hex>
user=<username 或空>
```

### 3.2 完成登录

```json
{
  "challengeId": "...",
  "certChain": ["-----BEGIN CERTIFICATE-----..."],
  "signature": "base64(SM2 ASN.1 signature)"
}
```

后端步骤：消费挑战 → 重新校验证书链/有效期/吊销 → 指纹必须与挑战一致 →
SM2 验签 → 按指纹查绑定账号 → 校验用户名（如提供）→ 检查账号状态/锁定 →
建立与口令登录相同的不透明会话，并写审计（`AUTH_LOGIN_SUCCESS`，
`detail.method=ukey`、`certFingerprint`）。

### 3.3 绑定

`POST /bind/challenge` 请求体只需 `certChain`，服务端把挑战绑定到当前
`userId`；`POST /bind` 请求体增加 `label`。绑定成功写
`AUTH_UKEY_BOUND` 审计；解绑写 `AUTH_UKEY_UNBOUND`。

### 3.4 错误码

| 错误码 | HTTP | 含义 |
| --- | --- | --- |
| `FEATURE_DISABLED` | 404 | `auth.ukey.enabled=false` |
| `UKEY_INVALID` | 401 | 证书链、签名或请求不合法（不区分细节） |
| `UKEY_CERT_EXPIRED` | 401 | 证书过期或尚未生效 |
| `UKEY_CERT_REVOKED` | 401 | CRL/OCSP 判定吊销 |
| `UKEY_REVOCATION_STALE` | 503 | CRL 过期/签名不可验/OCSP 不可用，fail-closed |
| `UKEY_CHALLENGE_EXPIRED` | 401 | 挑战不存在、已使用或过期 |
| `UKEY_NOT_BOUND` | 401 | 证书未绑定账号或账号不匹配 |
| `UKEY_BINDING_CONFLICT` | 409 | 证书已绑定其他账号 |

## 4. 实现与验证

代码：

- `backend/internal/pkg/ukey`：挑战、证书链、CRL/OCSP 策略、绑定、文件存储；
- `backend/internal/pkg/ukey/mockagent`：生成 mock SM2 CA/leaf、签名、签发 CRL；
- `backend/cmd/ukey-agent-mock`：`gen|login|bind` 三个子命令，驱动真实 HTTP 契约；
- `backend/internal/logic/ukey.go`、`backend/internal/controller/ukey.go`、路由与
  OpenAPI 契约。

单元测试覆盖：

- 绑定 → 登录 → 挑战重放拒绝；
- 同一证书绑定另一账号冲突；
- 挑战用户名与绑定账号不一致拒绝；
- CRL 吊销、CRL 过期 fail-closed；
- 错误签名、挑战过期；
- 默认关闭不触碰磁盘；
- 启用但未配置 CRL/OCSP 时启动失败。

运行：

```bash
cd backend
CGO_ENABLED=0 go test ./internal/pkg/ukey/...
```

## 5. 备选方案

| 方案 | 结论 | 原因 |
| --- | --- | --- |
| 浏览器 WebCrypto/PKCS#11 | 拒绝 | 浏览器无法直接调用国密 UKey 中间件；跨平台驱动差异不可控 |
| 直接 mTLS 客户端证书 | 不作为主路径 | 生产由国密网关终止 TLS，后端拿不到证书；账号绑定与吊销 UX 难做 |
| 厂商中间件直连后端 | 拒绝 | 每厂商一套协议，无法统一契约与审计 |
| 本机代理 + 挑战签名 | **推荐** | 私钥不出设备；后端统一校验与审计；与网关解耦 |

## 6. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 本机代理分发/升级/权限 | 用户无法登录 | 签名安装包、自动更新、最小权限；保留口令+TOTP 兜底 |
| Windows/麒麟 UKey 驱动差异 | 兼容性问题 | 代理内置厂商 SDK 适配层；V1.1 实机矩阵测试 |
| 离线 CRL 更新不及时 | 吊销失效 | 定期带外更新 + 最大缓存时间；高安全场景要求 OCSP/网关联动 |
| OCSP 在内网不可达 | 登录失败 | `optional` 模式由 CRL 兜底；`required` 明确拒绝并告警 |
| 多节点挑战/绑定状态 | 负载均衡下失败 | V1.1 产品化改为数据库/Redis 共享；当前骨架限单节点 |
| 证书指纹算法/编码不一致 | 绑定错配 | 固定 SM3(leaf DER) 小写 hex；契约与测试固化 |
| 账号枚举 | 信息泄露 | 统一 `UKEY_INVALID`/`UKEY_NOT_BOUND`，不返回证书是否存在细节 |
| 时钟偏移 | 有效期/挑战误判 | 60 秒时钟容差；NTP 要求写入部署文档 |

## 7. 对工期的影响

| 工作项 | 估算（人天） | 说明 |
| --- | --- | --- |
| 本迭代 0 契约 + 后端骨架 + mock 代理 | 已完成 | 约 2–3 人天量级，不进入功能估算 |
| 后端产品化（DB 迁移、角色策略、OCSP 适配、多节点） | 6–8 | 含策略引擎与审计 |
| 本机代理（Windows/麒麟、安装/升级） | 8–10 | 实机驱动适配是主要不确定性 |
| 前端（绑定管理、策略配置、登录引导） | 4–5 | 复用现有认证页面框架 |
| 实机联调与兼容性矩阵 | 6–8 | 至少 2 家 UKey、2 个 OS |
| 安全测试与密评证据 | 4–5 | 挑战重放、吊销、证书链、审计 |

合计约 **28–36 人天**（不含 V1.1 其他需求），详见
[V1.1 估算](../V1.1-estimation.md)。

## 8. 待拍板事项

1. 本机代理形态：独立桌面程序、浏览器扩展，还是随 UKey 厂商中间件分发；
2. 首批 UKey 厂商/型号与目标 OS（Windows 版本、麒麟 V10 架构）；
3. 信任根与 CRL 的离线分发责任方与更新频率；
4. OCSP 是否必须（内网隔离环境下可能需要网关代理或仅 CRL）；
5. 高权限角色 `required` 的适用范围与灰度策略；
6. V1.1 是否引入 `sys_ukey_binding` 迁移（当前骨架为文件存储）。
