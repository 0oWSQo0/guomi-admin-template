# CHANGELOG

本文件记录对外可见的版本变更。版本号遵循语义化版本，预发布使用 `-RCn`。

## V1.1 迭代 0（未发布，基线 V1.0.4）

技术预研与骨架：不接真实硬件、不改已发布行为，新能力默认关闭。

### 新增

- **HSM 厂商库加载预研（CRYPTO-03）**：比较 purego/dlopen、Go plugin、
  sidecar，推荐 purego/dlopen；新增 `internal/pkg/hsmload`（清单、路径/权限/
  SHA-256/符号校验）与 `gm_cms hsm-verify`；构建标签 `hsm_purego` 下用自建
  stub `.so` 验证 C ABI 调用链，默认 `CGO_ENABLED=0` 构建不引入加载器。
- **离线包厂商库布局（OPS-02）**：`build-offline.sh` 支持 `HSM_VENDOR_DIR`，
  打包为 `vendor/hsm/<vendor>/hsm.json + lib/*.so` 并生成独立 `SHA256SUMS`。
- **UKey 契约与后端骨架（AUTH-05）**：挑战—签名登录、账号绑定、证书链、
  离线 CRL/OCSP 策略、错误码与 OpenAPI 契约；`auth.ukey.enabled` 默认
  `false`，关闭时不触碰磁盘，路由返回 `FEATURE_DISABLED`。
- **mock 代理**：`internal/pkg/ukey/mockagent` 与
  `cmd/ukey-agent-mock gen|login|bind`，用于契约演示与测试。
- **文档**：ADR-001（HSM 加载）、ADR-002（UKey 契约）、V1.1 增量估算。

### 验证

- `CGO_ENABLED=0 go build ./...`、`go vet ./...`、`go test ./...` 通过；
- `CGO_ENABLED=0 go test -tags hsm_purego ./internal/pkg/hsmload/` 在提供 C
  编译器时通过（stub `.so` 调用链、摘要/符号/路径校验）；
- 契约测试与前端生成 DTO 同步。

### 已知限制

- HSM 仅验证加载链路，未实现真实 SDF/PKCS#11 语义，未接入
  `cryptosvc.NewHardware`；
- UKey 未接真实硬件；绑定为文件存储，挑战状态在进程内，限单节点；
- OCSP 仅定义接口，未实现网络请求；CRL 需离线分发。

## V1.0.4（2026-12-17）

安装脚本健壮性版本：修复非 PATH 介质客户端探测与无 systemd 环境安装中断，
**无业务代码变更**。

### 修复

- **P2-1 数据库客户端探测**：`install.sh` 原先只查 PATH，按
  `deploy/mariadb/README.md` 把 bintar 装到 `/opt/mysql` 后仍会因
  “缺少 mariadb/mysql 客户端”中止。现按 `--db-client` → PATH →
  `/opt/mysql/bin/mariadb`、`/usr/local/mysql/bin/mariadb`、
  `/opt/mariadb*/bin/mariadb` 顺序探测，装完 bintar 无需修改 PATH。
- **P2-2 无 systemd 降级**：`install.sh` 原先把 `systemctl daemon-reload/
  enable/restart` 作为必经步骤，在容器/CI（`/run/systemd/system` 不存在）中
  文件与库结构都已就绪却以 exit 1 中断。现检测 systemd：存在时行为不变；
  不存在时跳过 unit 安装与服务启动，**安装视为成功（exit 0）**，并打印
  `/etc/gm_cms.env` 下的手工启动命令、安装向导入口与后续步骤。

### 变更

- **P3-1 文档**：`docs/deployment.md` 明确 `data/install.token` 是 JSON，
  向导只填 `.token` 字段，并给出 `jq -r .token` 取值命令。
- **P3-2 脚本**：`install.sh` 新增 `--db-socket`，透传客户端 `-S`，适配非默认
  socket 路径与多实例；`deploy/mariadb/README.md` 同步说明最小权限授权口径。
- **P3-3 安装提示**：`install.sh` 完成提示不再输出 `http://<IP>:8080/install`
  （该地址按 V1.0.2 口径返回 404），改为提示经 nginx 访问 `/install`。
- 版本统一为 **1.0.4**（后端、OpenAPI、契约生成文件、前端包/UI、`sys_config`
  种子、systemd、配置、脚本与文档）。
- 更新 CHANGELOG、发布说明、SBOM（`docs/sbom-V1.0.4.json`）、依赖漏洞评估与
  artifacts 校验清单；重建精简包与完整包并复核可复现。

### 验证

- 非 systemd 容器用完整包从零复测：`install.sh` 未改 PATH、无手工步骤，
  exit 0；向导、登录、强制改密与 `audit-verify` 全部通过。

## V1.0.3（2026-12-17）

发布硬化版本：前端依赖审计纳入发布门禁，离线包形成精简/完整两种形态，
版本号统一。**无业务功能变更**。

### 新增

- **前端依赖漏洞审计门禁**：`npm run audit` / `audit:prod` 输出清单，
  `npm run audit:ci` 以 `--audit-level=high` 阻断发布（覆盖 prod + dev）；
  默认使用支持审计接口的 `registry.npmjs.org`，私有源可用 `AUDIT_REGISTRY`
  覆盖。当前基线 prod 82 / dev 237 个依赖，0 漏洞（含 0 high/critical）。
- **离线包双形态**：同一构建脚本输出精简包
  `gm_cms-1.0.3-linux-<arch>.tar.gz` 与完整包
  `gm_cms-1.0.3-linux-<arch>-full.tar.gz`（`MARIADB_DIR` + `PKG_SUFFIX=-full`）；
  完整包内置 MariaDB 11.4.14 / 10.11.20 介质，amd64 为官方
  `linux-systemd-x86_64` bintar，arm64 为官方 `rhel-8-aarch64-rpms.tar`，
  包内 `deploy/mariadb/SHA256SUMS` 随介质生成。

### 变更

- 版本统一为 **1.0.3**（后端 `app.Version`、OpenAPI、契约生成文件、前端包/UI、
  `sys_config` 版本种子、systemd、配置、脚本与文档）。
- 更新 CHANGELOG、发布说明、SBOM（`docs/sbom-V1.0.3.json`）、依赖漏洞评估
  （新增前端审计门禁章节）与 artifacts 校验清单。
- README 的“构建离线包”章节改为精简包 / 完整包两种形态的说明与命令。

### 验证

- 精简包与完整包均重建 amd64/arm64，连续两次构建 SHA256 一致；
  整包、包内与介质 `sha256sum -c` 全部通过。

## V1.0.2（2026-12-17）

文档补丁版本，仅修正部署/联调/契约说明与版本号，**无功能变更**。

### 文档

- `docs/deployment.md` 新增 §4.1：后端 `:8080` 是纯 API，不托管前端，
  直连 `http://<IP>:8080/install` 返回 404 属预期；安装向导必须经 nginx
  （或前端静态服务）访问，并补充对应故障排查条目。
- README 增加“前端联调（Mock）”说明：Mock 对 SM2 密文按后端 gmsm 约定
  兼容 `04` 未压缩点前缀，仅本地联调使用。
- 新增 `docs/contract.md`：说明 10 个 `x-reserved` schema 的保留原因、
  影响面与 V1.1 清理计划，明确当前版本不删除。

### 变更

- 版本统一为 **1.0.2**（后端、OpenAPI、契约生成文件、前端包/UI、systemd、
  配置、脚本与文档）。
- 更新 CHANGELOG、发布说明、SBOM、漏洞评估与 amd64/arm64 离线包。
- 新增含 MariaDB 11.4.14 / 10.11.20 介质的完整离线包
  （`gm_cms-1.0.2-linux-<arch>-full.tar.gz`）：amd64 为官方 bintar，arm64 为
  官方 `rhel-8-aarch64-rpms.tar` RPM 集合；精简包与已发布制品不变。

## V1.0.1（2026-12-16）

维护版本，纳入 D-10 安装向导五步与 D-15 契约 DTO 补齐，并修复 nginx 安装深链、
OpenAPI 内联请求体/未引用 schema 问题。

### 修复

- **P2 nginx 安装深链**：`location /install` 原先把页面请求也代理到后端，导致
  `GET /install` 404。现 `= /install`、`= /install/` 回落前端 `index.html`，
  `/install/*` API 仍代理后端；从 `/` 进入的行为不变。
- **P3 OpenAPI 契约**：7 个内联 requestBody 改为 `$ref`
  （`AuditVerifyInput`、`SessionRevokeAllInput`、`TOTPDisableInput`、
  `CryptoCertificateRenewInput`、`CryptoCertificateRevokeInput`、
  `FileUploadInput`）；10 个未被接口引用的 schema 标注 `x-reserved` 与说明，
  保留生成 DTO 以兼容既有导入。重新生成契约后再次执行生成器零 diff。

### 变更

- 纳入 **D-10**：安装向导前端五步（环境与许可 → 数据库 → 管理员与基线 →
  执行初始化 → 完成锁定），后端保留六状态机。
- 纳入 **D-15**：契约补齐全部接口请求/响应 DTO，合并时共 **175 个 schema**；
  P3 新增 6 个请求 DTO 后为 181 个。
- 版本统一为 **1.0.1**（后端、OpenAPI、契约生成文件、前端包/UI、systemd、
  配置、脚本与文档）。
- 更新 CHANGELOG、发布说明、SBOM、漏洞评估与 amd64/arm64 离线包。

## V1.0.0（2026-12-16）

正式发布（GA）。基于 RC7（`fc045e8`），RC7 验收 9/9 PASS、0 阻塞。

### 变更

- 版本号由 `1.0.0-RC7` 统一为 **`1.0.0`**：后端 `app.Version`、OpenAPI 与
  契约生成文件、前端包与界面、systemd、配置样例、部署脚本与文档。
- 更新 CHANGELOG、GA 发布说明、SBOM（`docs/sbom-V1.0.0.json`）与
  `docs/artifacts-V1.0.0.sha256`。
- 重新构建 amd64/arm64 GA 离线包；确定性构建参数不变，重复构建哈希一致。

### 兼容性

- 数据库 schema 0009，与 RC5–RC7 一致，无新增迁移。
- 升级/回滚方式不变：升级仅 `migrate up`，回滚默认二进制回退。
- 从任意 RC 版本可直接升级，配置合并与前端安装逻辑与 RC7 相同。

### 已知限制

见 [GA 发布说明](docs/release-notes-V1.0.0.md) 第 6 节。

## V1.0.0-RC7（2026-12-16）

Release Candidate 7，修复 `upgrade.sh` 配置模板路径导致的 P1-1 升级失败。

### 修复

- **P1-1 配置合并 permission denied**：`config-migrate --template` 原先指向
  `$SRC/manifest/config/config.example.yaml`；当 `--package` 为 tar.gz（解包到
  0700 临时目录）或包目录本身为 0700 时，运行账号 `gmcms` 无法遍历，升级以
  `exit=1` 失败。
- 改为使用脚本已安装到 `$PREFIX/manifest/config/config.example.yaml` 的副本，
  并显式设置 `gmcms:gmcms / 0644`；模板缺失时才回退到包内路径。
- 已在「包目录位于 0700 目录」与「`--package` tar.gz」两种场景实机验证：
  升级 `exit=0`、前端 74 个文件、schema 由 0008 升至 0009。

### 变更

- 版本统一为 **V1.0.0-RC7**，更新 CHANGELOG、发布说明、SBOM、漏洞评估。
- 重新构建 amd64/arm64 离线包，确定性构建参数不变。

## V1.0.0-RC6（2026-12-16）

Release Candidate 6，纳入后端 `a8fb16e`（D-17）。

### 修复

- **D-17 权限探测**：`SHOW GRANTS` 汇总用户全部授权行后再判定，修复多行授权
  （如 `GRANT USAGE` + 库级 DML）被误判为缺少 DML 权限的问题；补充单元测试
  与 MariaDB 集成用例。
- 安装流程在运行账号仅有 DML 权限时可正确通过权限校验并完成种子写入。

### 变更

- 版本统一为 **V1.0.0-RC6**，更新 CHANGELOG、发布说明、SBOM、漏洞评估。
- 重新构建 amd64/arm64 离线包；确定性构建参数不变，`docs/artifacts` 与
  重复构建一致。

## V1.0.0-RC5（2026-12-16）

Release Candidate 5，纳入后端 `40756bf`（D-12/D-13/D-16）。

### 修复

- **D-12 安装结构探测**：schema 已是最新版本时跳过 DDL 探测/迁移，运行账号
  优先，避免仅有 DML 权限时安装失败；补充对应集成测试。
- **D-13**：安装流程在结构已存在时优先使用运行账号，降低对迁移账号的依赖。
- **D-16**：密码告警支持手动检测（`POST /api/v1/crypto/alerts/detect`），
  按需执行密码服务健康与证书到期探测，结果幂等并记录审计。
- 同步 OpenAPI、前端契约与密码告警页面。

### 变更

- 版本统一为 **V1.0.0-RC5**，更新 CHANGELOG、发布说明、SBOM、漏洞评估。
- 重新构建 amd64/arm64 离线包；确定性构建参数不变，`docs/artifacts` 与
  重复构建一致。

## V1.0.0-RC4（2026-12-16）

Release Candidate 4，修复 RC3 复验 4 个 FAIL，并纳入 `907890b` 可信代理修复。

### 修复

- **安装迁移账号**：`install.sh` 以迁移账号（DDL）预建 schema，运行账号仅保留
  DML；`/install/run` 在 schema 已是最新时跳过 `migrate up`，不再因运行账号缺少
  `CREATE` 权限返回 500 `INSTALL_MIGRATION_FAILED`。实机完成安装向导全流程。
- **升级前端**：`upgrade.sh` 同时识别 `frontend/index.html` 与
  `frontend/dist/index.html`，复制后校验至少 74 个文件，避免再次出现空前端。
- **备份/恢复权限**：`backup.sh`/`restore.sh` 优先使用 `/etc/gm_cms-migrator.env`
  的迁移账号，覆盖 `EVENT`、`CREATE DATABASE` 等权限；迁移账号授权补充 `EVENT`。
  实机完成备份 → 恢复并校验审计链。
- **部署文档**：补充 nginx 静态 403 的组权限处理（`usermod -aG gmcms`）与
  `kylin-verify` 自动切换 cwd 的说明，按文档可一次装通。
- **可复现构建**：固定 Go build id/VCS、tar mtime/owner/sort、SBOM 时间戳与
  UUID，`docs/artifacts` 与重复构建一致；详见 `docs/reproducible-build.md`。
- **前端构建**：修复 `types.ts` 未在本地导入 `DBInput` 导致 `tsc` 失败的问题。

### 变更

- 纳入 `907890b`：`server.trustedProxies` 同时支持 YAML 序列与逗号分隔标量，
  升级时用 `config-migrate` 合并既有配置。
- 版本统一为 **V1.0.0-RC4**，更新 CHANGELOG、发布说明、SBOM、漏洞评估与
  amd64/arm64 离线包。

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
