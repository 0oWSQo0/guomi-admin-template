# 发布说明 V1.0.0-RC4

- 版本：**V1.0.0-RC4**（Release Candidate 4）
- 发布日期：2026-12-16
- 基线：`907890b`（含 N-01 trustedProxies/config-migrate 修复）
- 许可证：Apache-2.0
- 构建工具链：Go 1.26.12（`go.mod` 固定 `toolchain go1.26.12`）

## 1. 相对 RC3 的修复

### 1.1 `/install/run` 不再 500 `INSTALL_MIGRATION_FAILED`

- 安装阶段：`install.sh` 使用独立迁移账号执行 `migrate up`（DDL），运行账号
  `gm_app` 仅保留 `SELECT/INSERT/UPDATE/DELETE`（DML）。
- 向导阶段：schema 已是当前版本（0009）时跳过 `runner.Up`，避免运行账号执行
  `CREATE TABLE IF NOT EXISTS schema_migration` 被拒绝；仅执行种子写入（DML）。
- 实机验证：初始化 MariaDB 10.11+、以迁移账号预建 schema、运行服务并调用
  `POST /install/run`，返回成功且 `installed=true`，无 500。
- 手工安装（未预迁移）仍保留 `migrate up` 路径。

### 1.2 `upgrade.sh` 前端识别与数量校验

- 同时识别 `frontend/index.html` 与 `frontend/dist/index.html`。
- 复制后统计 `$PREFIX/frontend` 文件数，少于 74 即失败并回退二进制。
- 升级完成后前端为 **74 个文件**（可用 `GM_FRONTEND_FILE_COUNT` 调整下限）。

### 1.3 备份/恢复权限

- `backup.sh`/`restore.sh` 优先读取 `/etc/gm_cms-migrator.env`，使用迁移账号
  执行 `mariadb-dump --routines --events --databases` 与 `CREATE DATABASE` 回灌。
- 迁移账号授权补充 `EVENT`；运行账号仍为 DML。
- 实机完成“备份 → 修改/删除 → 恢复”，恢复后 `audit-verify` 通过。

### 1.4 部署文档

- nginx 静态 403：补充 `usermod -aG gmcms www-data|nginx`、`chmod 0750`、
  `namei -l` 与验证命令。
- `kylin-verify.sh` 自动 `cd $PREFIX`，不再因调用目录不同导致审计链/健康检查
  误报；文档补充对应排查项。

### 1.5 前端类型修复与可复现构建

- 修复 `frontend/src/lib/api/types.ts` 仅重导出而未在本地导入 `DBInput`，导致
  `tsc -b` 失败、前端无法构建的问题。

- Go：`-trimpath -buildvcs=false -ldflags "-s -w -buildid="`。
- tar：`--sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner`。
- SBOM：固定时间戳与 UUIDv5；构建脚本固定 `TZ=UTC`、`SOURCE_DATE_EPOCH=0`。
- 连续两次构建 SHA256 完全一致，`docs/artifacts-V1.0.0-RC4.sha256` 与重建一致。
- 详见 [reproducible-build.md](reproducible-build.md)。

### 1.6 trustedProxies 修复

- 纳入 `907890b`：`server.trustedProxies` 同时支持 YAML 序列与逗号分隔标量，
  默认 `127.0.0.1/32,::1/128` 正确拆分；`upgrade.sh` 使用 `config-migrate`
  合并既有配置，保留原值与注释。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.0-RC4-linux-amd64.tar.gz` | amd64 离线包（前端 74 文件） |
| `gm_cms-1.0.0-RC4-linux-arm64.tar.gz` | arm64 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |

校验值以发布渠道随附的 `SHA256SUMS` 为准；仓库内同步维护
`docs/artifacts-V1.0.0-RC4.sha256`。发布说明打包在离线包内，故不内嵌自身哈希。

```bash
sha256sum -c SHA256SUMS
```

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` / `go vet ./...` / `go test ./...` | 通过 |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run build` | 通过，74 个文件 |
| `/install/run` 实机 | 成功（迁移账号 DDL + 运行账号 DML） |
| 备份 → 恢复实机 | 成功，`audit-verify` 通过 |
| 离线包内 `sha256sum -c SHA256SUMS` | 通过 |
| 两次构建哈希比对 | 完全一致 |

## 4. 升级与回滚

- schema 0009；`upgrade.sh` 仅执行 `migrate up`，使用迁移账号。
- 回滚默认二进制回退；禁止把 `migrate down` 作为默认回滚。
- 数据回退使用 `backup.sh` + `restore.sh`。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 可溯源与签名

- 版本标签：`v1.0.0-RC4`（annotated tag）。
- 制品完整性以 `SHA256SUMS` 与可复现构建为准。
- 签名建议：

```bash
git tag -s v1.0.0-RC4 -m "guomi-admin-template V1.0.0-RC4"
git verify-tag v1.0.0-RC4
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
