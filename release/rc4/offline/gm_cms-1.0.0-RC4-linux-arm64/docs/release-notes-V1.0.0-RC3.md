# 发布说明 V1.0.0-RC3

- 版本：**V1.0.0-RC3**（Release Candidate 3）
- 发布日期：2026-12-16
- 基线：V1.0.0-RC2（`da57d69`）
- 许可证：Apache-2.0
- 构建工具链：Go 1.26.12（`go.mod` 固定 `toolchain go1.26.12`）

## 1. 本版本修复与变更

### 1.1 修复 D-04/BL-011：离线包前端未安装

根因：离线包将前端构建产物直接放在 `frontend/`（内容为 `index.html`、
`assets/` 等），而 `install.sh` 仅判断 `frontend/dist/`，导致
`/opt/gm_cms/frontend` 安装后为 0 文件。

修复：

- `install.sh` 同时识别 `frontend/index.html` 与 `frontend/dist/index.html`；
- 安装前检查离线包前端完整性，缺失直接失败；
- 安装后统计目标文件数，为 0 时中止并报错；
- 前端补充默认 `robots.txt` 与 `favicon.svg`，构成完整的 74 个静态文件；
- 实机校验：从 `gm_cms-1.0.0-RC3-linux-amd64.tar.gz` 解包执行安装逻辑后，
  `$PREFIX/frontend` 为 **74 个文件**（`index.html`、`assets/`、`favicon.svg`、
  `robots.txt` 齐全）。

### 1.2 生产镜像交付

- 新增 `backend/deploy/Dockerfile.prod`：Node 构建前端 → Go 静态编译 →
  Debian 运行镜像，非 root 用户，`/data` 持久化，内置 `/healthz` 健康检查。
- 新增 `.dockerignore` 与 [container.md](container.md)，明确交付口径：
  **离线包为主交付形态，容器镜像为可选形态**；镜像不内置 MariaDB 介质与
  HSM/SDF 厂商驱动。
- 本构建环境未安装 Docker，镜像未在本次验收中实际构建；构建命令与流水线
  要求见 [container.md](container.md)。

### 1.3 版本与发布材料

- 版本统一为 **V1.0.0-RC3**：后端 `app.Version`、OpenAPI 与契约生成文件、
  前端包与界面、systemd、配置样例、部署脚本与文档。
- 更新 CHANGELOG、本发布说明、SBOM（`docs/sbom-V1.0.0-RC3.json`）与
  制品校验值 `docs/artifacts-V1.0.0-RC3.sha256`。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.0-RC3-linux-amd64.tar.gz` | amd64 离线包（含 74 个前端文件） |
| `gm_cms-1.0.0-RC3-linux-arm64.tar.gz` | arm64 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |

校验值以发布渠道随附的 `SHA256SUMS` 为准；仓库内同步维护
`docs/artifacts-V1.0.0-RC3.sha256`。由于发布说明本身打包在离线包内，为避免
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
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run build` | 通过，产物进入离线包 |
| 离线包前端安装 | `$PREFIX/frontend` 74 个文件，`index.html` 存在 |
| 离线包内 `sha256sum -c SHA256SUMS` | 通过 |

## 4. 升级与回滚

- 迁移 schema 仍为 **0008**，RC3 无新增迁移。
- 升级：`deploy/upgrade.sh`，仅执行 `migrate up`。
- 回滚：`deploy/rollback.sh` 默认二进制回退；禁止把 `migrate down` 作为默认回滚。
- 数据回退：`deploy/backup.sh` 归档 + `deploy/restore.sh`。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 可溯源与签名

- 版本标签：`v1.0.0-RC3`（annotated tag）。
- 构建可复现要点：`CGO_ENABLED=0`、`-trimpath`、`-ldflags "-s -w"`，双架构交叉
  编译；离线包内 `SHA256SUMS` 覆盖所有文件。
- 签名建议（维护者持有 GPG/国密签名密钥时执行）：

```bash
git tag -s v1.0.0-RC3 -m "guomi-admin-template V1.0.0-RC3"
git verify-tag v1.0.0-RC3
sha256sum -c SHA256SUMS
gpg --detach-sign --armor SHA256SUMS   # 生成 SHA256SUMS.asc
```

- 本次构建环境未配置签名私钥，故标签为 annotated tag；制品完整性以
  `SHA256SUMS` 为准。

## 6. 已知限制

1. 生产密码设备（SDF/PKCS#11）厂商驱动尚未接入，生产验收暂以 `GM_ENV=test`
   + 软件密码模块执行。
2. 离线包默认不内置 MariaDB tar.gz，需通过 `MARIADB_DIR` 提供介质并校验
   `deploy/mariadb/SHA256SUMS`。
3. 容器镜像未在本次环境实际构建；需在具备 Docker/Buildx 的流水线构建并回填
   镜像 digest。镜像不内置 MariaDB 与硬件密码设备驱动。
4. 标签未签名，正式 GA 前由发布负责人补签并公布公钥指纹。
5. `brand.json` 中 ICP/版权为模板占位值，生产部署必须替换。
6. 前端依赖漏洞扫描尚未纳入发布门禁，计划 V1.1 补齐。
