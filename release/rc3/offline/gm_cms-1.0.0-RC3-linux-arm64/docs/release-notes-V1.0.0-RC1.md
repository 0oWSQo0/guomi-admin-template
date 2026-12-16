# 发布说明 V1.0.0-RC1

- 版本：**V1.0.0-RC1**（Release Candidate 1）
- 发布日期：2026-12-16
- 许可证：Apache-2.0
- 数据库：MariaDB 10.11（最低）/ 11.4（推荐）；SQLite 仅非生产单机
- 构建工具链：Go 1.26.12（`go.mod` 固定 `toolchain go1.26.12`）

## 1. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.0-RC1-linux-amd64.tar.gz` | amd64 离线包（含前端 dist、脚本、文档、品牌与 nginx 配置） |
| `gm_cms-1.0.0-RC1-linux-arm64.tar.gz` | arm64 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |

校验值以发布渠道随附的 `SHA256SUMS` 为准；仓库内同步维护
`docs/artifacts-V1.0.0-RC1.sha256`。由于发布说明本身打包在离线包内，为避免
自引用导致哈希漂移，此处不内嵌最终哈希。

校验：

```bash
sha256sum -c SHA256SUMS
```

## 2. 本版本修复的 9 个发布阻塞

1. **部署/安装文档**：新增 `docs/deployment.md`，覆盖单机与 MariaDB 10.11/11.4、
   systemd、nginx/TLS、离线安装与故障排查；README 移除占位说明。
2. **离线包补齐**：前端 `dist`、`brand.json`、nginx 配置、LICENSE、MariaDB 介质
   说明、整包 SHA256；保持 amd64/arm64 双架构。
3. **版本统一**：后端 `app.Version`、OpenAPI、前端包与界面、systemd、文档统一为
   V1.0.0-RC1；打 `v1.0.0-RC1` 标签。
4. **升级/回滚**：新增 `deploy/upgrade.sh`、`deploy/rollback.sh` 与
   `docs/upgrade-rollback.md`；回滚默认二进制回退，明确禁止以 `migrate down`
   作为默认回滚。
5. **备份/恢复**：新增 `deploy/backup.sh`、`deploy/restore.sh` 与
   `docs/backup-restore.md`；系统已安装但 `data/keys` 缺失时拒绝启动，不静默
   重建密钥。
6. **安装脚本**：`install.sh` 支持 `mariadb` 客户端、`--prefix` 与 systemd 路径
   同步、安装前 SHA256 校验。
7. **代理场景**：Cookie `Secure` 可配置（`security.cookieSecure` /
   `GM_COOKIE_SECURE`）；新增 `GM_TRUST_PROXY`、`GM_TRUSTED_PROXIES`；审计真实
   IP 与安装来源限制只采信配置代理。
8. **发布材料**：LICENSE、CHANGELOG、发布说明、第三方声明、CycloneDX SBOM。
9. **依赖漏洞**：`govulncheck` 处置前 6 个可达漏洞，升级 gmsm/otel/x-net/
   x-crypto/x-sys/x-text 并固定 Go 1.26.12 后为 0；详见漏洞评估。

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` | 通过 |
| `go vet ./...` | 通过 |
| `go test ./...` | 通过（含集成测试） |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run build` | 通过，产物进入离线包 |

## 4. 升级说明

- 迁移 schema 仍为 **0008**，本版本无新增迁移。
- 升级使用 `deploy/upgrade.sh`，仅执行 `migrate up`；回滚使用
  `deploy/rollback.sh`（二进制回退）。需要数据回退时使用备份 + `restore.sh`。
- 升级前请阅读 [upgrade-rollback.md](upgrade-rollback.md) 并完成备份。

## 5. 可溯源与签名

- 发布提交与标签：`v1.0.0-RC1`（annotated tag，指向本版本文档与代码提交）。
- 构建可复现要点：`CGO_ENABLED=0`、`-trimpath`、`-ldflags "-s -w"`，双架构交叉
  编译；离线包内 `SHA256SUMS` 覆盖所有文件。
- 签名建议（维护者持有 GPG/国密签名密钥时执行，并在发布渠道公布公钥指纹）：

```bash
git tag -s v1.0.0-RC1 -m "guomi-admin-template V1.0.0-RC1"
git verify-tag v1.0.0-RC1
sha256sum -c SHA256SUMS
gpg --detach-sign --armor SHA256SUMS   # 生成 SHA256SUMS.asc
```

- 本次构建环境未配置签名私钥，故标签为 annotated tag；制品完整性以 `SHA256SUMS`
  为准。正式 GA 发布前应由发布负责人补签并归档公钥指纹。

## 6. 已知限制与剩余项

1. **生产密码设备**：生产模式要求 SDF（GM/T 0018）或 PKCS#11 厂商驱动注册；
   当前仓库仅提供抽象与模拟器，硬件适配器需在设备到场后接入。生产验收暂以
   `GM_ENV=test` + 软件密码模块执行。
2. **SM9**：已升级到修复版本，但业务未使用 SM9；后续如启用需单独评审。
3. **国际化**：中文单语，仅预留 i18n key（V1.0 范围外）。
4. **MariaDB 介质**：默认构建不内置 tar.gz，需通过 `MARIADB_DIR` 提供并校验
   SHA256；离线交付时请确认介质随包。
5. **标签签名**：见第 5 节，需发布负责人补签。
6. **前端依赖审计**：本次以 `npm audit` 之外的锁文件与 SBOM 为准；V1.1 将把
   前端依赖漏洞扫描纳入发布门禁。
