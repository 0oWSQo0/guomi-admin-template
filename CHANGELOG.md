# CHANGELOG

本文件记录对外可见的版本变更。版本号遵循语义化版本，预发布使用 `-RCn`。

## V1.0.0-RC3（2026-12-16）

Release Candidate 3，修复离线包前端安装缺陷并补充容器交付形态。

### 修复

- **D-04/BL-011 离线包前端安装**：`install.sh` 原先只识别 `frontend/dist`，
  而离线包把构建产物直接放在 `frontend/`，导致 `/opt/gm_cms/frontend` 为空。
  现同时兼容 `frontend/index.html` 与 `frontend/dist/index.html`，安装时统计
  文件数并在为空时中止；实机校验 amd64 包安装后为 **74 个文件**。
- 安装前新增离线包完整性检查（缺少前端产物直接失败）。
- 前端补充默认 `robots.txt`（禁止搜索引擎索引）与 `favicon.svg`，构成完整的
  74 个静态文件。

### 新增

- `backend/deploy/Dockerfile.prod`：多阶段生产镜像（Node 构建前端、Go 静态
  编译、Debian 运行镜像、非 root、`/data` 持久化、健康检查）。
- `.dockerignore` 与 `docs/container.md`：镜像构建/运行、与离线包的一致性及
  交付口径（离线包为主、镜像可选）。
- 版本统一为 **V1.0.0-RC3**，更新 CHANGELOG、发布说明、SBOM 与制品 SHA256。
- 重新构建 amd64/arm64 离线包。

### 兼容性

- 数据库 schema 仍为 0008，无新增迁移；升级/回滚方式不变。

## V1.0.0-RC2（2026-12-16）

Release Candidate 2，基于 RC1（`e2046dc`）合入前端对齐（`4b20b5c`）。

### 变更

- 版本统一为 **V1.0.0-RC2**：后端 `app.Version`、OpenAPI 与契约生成文件、前端
  包与界面、systemd 单元、配置样例与文档。
- 合入前端对齐：异步导入流程、合规四方映射展示、按后端契约重新生成
  `contract.generated.ts`、导入导出状态适配。
- 重新构建 amd64/arm64 离线包，前端 `dist` 为最新产物；更新整包 SHA256。
- 更新 CHANGELOG、发布说明与 SBOM（`docs/sbom-V1.0.0-RC2.json`）。

### 兼容性

- 数据库 schema 仍为 0008，无新增迁移；升级/回滚方式与 RC1 一致。

## V1.0.0-RC1（2026-12-16）

V1.0 发布硬化（Release Candidate 1），修复发布验收的 9 个阻塞项。

### 新增

- 部署/安装文档：单机与 MariaDB 10.11/11.4、systemd、nginx/TLS、离线安装、
  故障排查（`docs/deployment.md`）。
- 升级/回滚脚本与文档：`deploy/upgrade.sh`、`deploy/rollback.sh`、
  `docs/upgrade-rollback.md`；回滚默认二进制回退，明确禁止以 `migrate down`
  作为默认回滚。
- 备份/恢复脚本与文档：`deploy/backup.sh`、`deploy/restore.sh`、
  `docs/backup-restore.md`。
- 离线包补齐前端 `dist`、`brand.json`、nginx 配置、LICENSE、MariaDB 介质说明
  与整包 SHA256 清单，保持 amd64/arm64 双架构。
- `LICENSE`（Apache-2.0）、发布说明、第三方声明、CycloneDX SBOM 与依赖漏洞评估。
- `GM_TRUST_PROXY`、`GM_TRUSTED_PROXIES`、`security.cookieSecure` 配置项。

### 变更

- 版本统一为 **V1.0.0-RC1**：后端 `app.Version`、OpenAPI、前端包与界面、
  systemd 单元、文档。
- `install.sh`：优先使用 `mariadb` 客户端；`--prefix` 同步替换 systemd 路径；
  安装前校验二进制 SHA256；复制前端与品牌资产。
- 审计真实 IP 与安装来源限制只采信可信代理：`X-Forwarded-For` / `X-Real-IP`
  仅当直连对端命中 `server.trustedProxies` 时生效。
- 会话 Cookie `Secure` 可配置（`auto` 时在 TLS 或可信代理下自动开启）。
- README 更新为真实项目状态，移除占位说明。
- 依赖安全升级：`golang.org/x/crypto`、`golang.org/x/net`、`golang.org/x/text`
  等按漏洞评估结论升级（详见 `docs/vulnerability-assessment-V1.0.0-RC1.md`）。

### 安全

- 系统已安装但 `data/keys/keystore.json` 缺失时拒绝启动，不再静默重建密钥；
  `root.key` 存在而 `keystore.json` 缺失同样拒绝。
- 新增回归测试覆盖密钥缺失拒启动。

### 已知限制

- 生产模式要求硬件密码设备（SDF/PKCS#11）厂商驱动注册；驱动未到位时仅能以
  `dev/test` 运行软件密码模块。
- 前端为中文单语，i18n 仅预留 key。
- 详见发布说明“剩余项”。

## V1.0.0-M2

M2 阶段基线：版本化密钥、审计归档与锚定、合规证据包、数据分级/脱敏、导入导出、
布局与品牌、业务初始化向导。

## V1.0.0-M1

M1 阶段基线：认证、RBAC、审计链、安全基线、安装向导与单机 SQLite。
