# 发布说明 V1.0.0-RC2

- 版本：**V1.0.0-RC2**（Release Candidate 2）
- 发布日期：2026-12-16
- 基线：V1.0.0-RC1（`e2046dc`）
- 合入：前端对齐 `4b20b5c`（异步导入、生成契约、合规四方映射）
- 许可证：Apache-2.0
- 构建工具链：Go 1.26.12（`go.mod` 固定 `toolchain go1.26.12`）

## 1. 相对 RC1 的变更

- **版本统一为 V1.0.0-RC2**：后端 `app.Version`、OpenAPI、契约生成文件、前端
  包与界面、Systemd 单元、配置样例与文档。
- **合入前端对齐**（`4b20b5c`）：
  - 对齐后端 `84703be` 的异步导入流程；
  - 重新生成 `frontend/src/lib/api/contract.generated.ts`（契约版本 RC2）；
  - 合规基线与评估页面补齐四方映射展示；
  - 导入导出页面适配异步任务状态。
- **重新构建**：amd64/arm64 离线包，前端 `dist` 为最新构建产物。
- **发布材料更新**：CHANGELOG、本发布说明、SBOM（RC2）与制品校验值。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.0-RC2-linux-amd64.tar.gz` | amd64 离线包（含最新前端 dist） |
| `gm_cms-1.0.0-RC2-linux-arm64.tar.gz` | arm64 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |

校验值以发布渠道随附的 `SHA256SUMS` 为准；仓库内同步维护
`docs/artifacts-V1.0.0-RC2.sha256`。由于发布说明本身打包在离线包内，为避免
自引用导致哈希漂移，此处不内嵌最终哈希。

```bash
sha256sum -c SHA256SUMS
```

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` | 通过 |
| `go vet ./...` | 通过 |
| `go test ./...` | 通过（含集成测试） |
| `govulncheck ./...` | No vulnerabilities found（沿用 RC1 依赖基线） |
| 前端 `npm run build` | 通过，产物进入离线包 |
| 离线包内 `sha256sum -c SHA256SUMS` | 通过 |

## 4. 升级与回滚

- 迁移 schema 仍为 **0008**，RC2 无新增迁移。
- 升级：`deploy/upgrade.sh`，仅执行 `migrate up`。
- 回滚：`deploy/rollback.sh` 默认二进制回退；禁止把 `migrate down` 作为默认回滚。
- 数据回退：使用 `deploy/backup.sh` 归档 + `deploy/restore.sh`。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 可溯源与签名

- 版本标签：`v1.0.0-RC2`（annotated tag）。
- 构建可复现要点：`CGO_ENABLED=0`、`-trimpath`、`-ldflags "-s -w"`，双架构交叉
  编译；离线包内 `SHA256SUMS` 覆盖所有文件。
- 签名建议（维护者持有 GPG/国密签名密钥时执行）：

```bash
git tag -s v1.0.0-RC2 -m "guomi-admin-template V1.0.0-RC2"
git verify-tag v1.0.0-RC2
sha256sum -c SHA256SUMS
gpg --detach-sign --armor SHA256SUMS   # 生成 SHA256SUMS.asc
```

- 本次构建环境未配置签名私钥，故标签为 annotated tag；制品完整性以
  `SHA256SUMS` 为准。

## 6. 已知限制（沿用 RC1）

1. 生产密码设备（SDF/PKCS#11）厂商驱动尚未接入，生产验收暂以 `GM_ENV=test`
   + 软件密码模块执行。
2. 离线包默认不内置 MariaDB tar.gz，需通过 `MARIADB_DIR` 提供介质并校验
   `deploy/mariadb/SHA256SUMS`。
3. 标签未签名，正式 GA 前由发布负责人补签并公布公钥指纹。
4. `brand.json` 中 ICP/版权为模板占位值，生产部署必须替换。
5. 前端依赖漏洞扫描尚未纳入发布门禁，计划 V1.1 补齐。
