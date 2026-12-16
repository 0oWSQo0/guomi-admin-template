# 发布说明 V1.0.0-RC6

- 版本：**V1.0.0-RC6**（Release Candidate 6）
- 发布日期：2026-12-16
- 基线：`a8fb16e`（D-17 修复）
- 许可证：Apache-2.0
- 构建工具链：Go 1.26.12（`go.mod` 固定 `toolchain go1.26.12`）

## 1. 相对 RC5 的变更

### 1.1 D-17：SHOW GRANTS 权限误判

- MariaDB 对同一用户常返回多行授权（`GRANT USAGE ON *.*` + 库级 DML），
  原逻辑只检查首行，导致运行账号被误判为缺少 DML 权限。
- 现汇总 `SHOW GRANTS` 全部结果行后判定 `SELECT/INSERT/UPDATE/DELETE`，
  运行账号仅 DML 时安装流程可正常通过。
- 新增单元测试与 MariaDB 集成测试覆盖多行授权场景。

### 1.2 版本与发布材料

- 版本统一为 **V1.0.0-RC6**：后端 `app.Version`、OpenAPI 与契约生成文件、
  前端包与界面、systemd、配置样例、脚本与文档。
- 更新 CHANGELOG、本发布说明、SBOM（`docs/sbom-V1.0.0-RC6.json`）与
  `docs/artifacts-V1.0.0-RC6.sha256`。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.0-RC6-linux-amd64.tar.gz` | amd64 离线包（前端 74 文件） |
| `gm_cms-1.0.0-RC6-linux-arm64.tar.gz` | arm64 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |

校验值以发布渠道随附的 `SHA256SUMS` 为准；仓库内同步维护
`docs/artifacts-V1.0.0-RC6.sha256`。发布说明打包在离线包内，故不内嵌自身哈希。

```bash
sha256sum -c SHA256SUMS
```

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` / `go vet ./...` / `go test ./...` | 通过（含 D-17 单元与集成测试） |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run build` | 通过，74 个文件 |
| 离线包内 `sha256sum -c SHA256SUMS` | 通过 |
| 两次构建哈希比对 | 完全一致 |

## 4. 升级与回滚

- schema 0009，无新增迁移。
- 升级：`deploy/upgrade.sh`，仅执行 `migrate up`（使用迁移账号）。
- 回滚：`deploy/rollback.sh` 默认二进制回退；禁止把 `migrate down` 作为默认回滚。
- 数据回退：`deploy/backup.sh` + `deploy/restore.sh`。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 可复现与溯源

- 可复现构建参数沿用 RC4/RC5：`-trimpath -buildvcs=false -ldflags "-s -w -buildid="`，
  tar 固定 mtime/owner/sort，SBOM 固定时间戳与 UUIDv5；详见
  [reproducible-build.md](reproducible-build.md)。
- 版本标签：`v1.0.0-RC6`（annotated tag）。
- 签名建议（维护者持有 GPG/国密密钥时）：

```bash
git tag -s v1.0.0-RC6 -m "guomi-admin-template V1.0.0-RC6"
git verify-tag v1.0.0-RC6
gpg --detach-sign --armor SHA256SUMS
```

- 本次环境无签名私钥，标签为 annotated tag。

## 6. 已知限制

1. 生产密码设备（SDF/PKCS#11）厂商驱动未接入，生产验收以 `GM_ENV=test` +
   软件密码模块执行。
2. 离线包不内置 MariaDB 介质与 HSM 驱动。
3. 容器镜像需在具备 Docker/Buildx 的流水线构建并回填 digest。
4. `brand.json` 的 ICP/版权为模板占位值，生产部署必须替换。
5. 前端依赖漏洞扫描尚未纳入发布门禁（V1.1）。
