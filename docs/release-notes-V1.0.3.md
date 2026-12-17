# 发布说明 V1.0.3

- 版本：**V1.0.3**（发布硬化版本）
- 发布日期：2026-12-17
- 基线：`010a300`（含 `d46bbc7` 前端依赖审计门禁）
- 许可证：Apache-2.0
- 数据库 schema：**0009**
- 变更性质：**依赖审计门禁 + 离线包双形态 + 版本统一 + 文档**，无业务功能变更

## 1. 本版本变更

### 1.1 前端依赖漏洞审计门禁

此前 Go 侧已有 `govulncheck` 门禁，前端 `npm audit` 仅手工执行、不阻断发布。
V1.0.3 起前端依赖漏洞审计成为发布门禁：

| 脚本 | 范围 | 行为 |
| --- | --- | --- |
| `npm run audit` | prod + dev 全量 | 输出清单，不阻断 |
| `npm run audit:prod` | 仅生产依赖 | 输出清单，不阻断 |
| `npm run audit:ci` | prod + dev 全量 | `--audit-level=high`，high/critical 存在时失败 |

- 阈值：`high` / `critical` 必须升级或书面例外放行；`moderate` 及以下记录不阻断。
- 默认使用支持审计接口的 `https://registry.npmjs.org`（npmmirror 等镜像未实现
  `/-/npm/v1/security/audits`，会返回 404）；私有源用
  `AUDIT_REGISTRY=https://<your-registry>` 覆盖。
- 当前基线：prod 82 / dev 237 个依赖，0 漏洞（含 0 high/critical），本期未改动
  任何依赖版本，lockfile 与可复现构建保持一致。

详见 [依赖漏洞评估](vulnerability-assessment-V1.0.3.md) 第 4 节。

### 1.2 离线包双形态：精简包与完整包

同一构建脚本输出两种形态，均覆盖 amd64 / arm64：

| 形态 | 包名 | 内容差异 |
| --- | --- | --- |
| 精简包 | `gm_cms-1.0.3-linux-<arch>.tar.gz` | 二进制、前端、契约、脚本与文档，不含数据库介质 |
| 完整包 | `gm_cms-1.0.3-linux-<arch>-full.tar.gz` | 额外包含 `deploy/mariadb/` 下的官方介质 |

完整包介质版本：MariaDB **11.4.14** / **10.11.20**。amd64 使用官方
`linux-systemd-x86_64` 二进制包；arm64 使用官方 `rhel-8-aarch64-rpms.tar`
RPM 集合（上游不发布 aarch64 通用 bintar），适配麒麟 V10 SP3 aarch64。

```bash
# 精简包
cd backend && ./deploy/build-offline.sh
# 完整包
MARIADB_DIR="$PWD/dist/mariadb-media" PKG_SUFFIX=-full \
  DIST="$PWD/dist/offline-full" ./deploy/build-offline.sh
```

包内 `deploy/mariadb/` 自带 `SHA256SUMS`，安装前应逐个校验介质哈希。介质版本、
放置路径与两种形态的差异说明见 `deploy/mariadb/README.md`，安装步骤见
[部署与安装指南](deployment.md)。

### 1.3 版本统一

以下位置统一为 `1.0.3`：

- 后端 `app.Version`、`/api/v1/version` 与 `sys_config` 版本种子；
- OpenAPI `info.version` 与契约生成文件 `CONTRACT_VERSION`；
- 前端 `package.json` / `package-lock.json`、登录页与侧边栏版本展示、mock；
- systemd 单元、配置样例、nginx 示例、Dockerfile、部署/升级/回滚/备份/恢复
  脚本与文档。

### 1.4 文档

- 更新 CHANGELOG、本发布说明、SBOM（`docs/sbom-V1.0.3.json`）、依赖漏洞评估与
  artifacts 校验清单。
- README 的“构建离线包”章节改为精简包 / 完整包两种形态的说明与命令。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.3-linux-amd64.tar.gz` | amd64 精简离线包（前端 74 文件） |
| `gm_cms-1.0.3-linux-arm64.tar.gz` | arm64 精简离线包 |
| `gm_cms-1.0.3-linux-amd64-full.tar.gz` | amd64 完整离线包（含 MariaDB 11.4.14 / 10.11.20 bintar） |
| `gm_cms-1.0.3-linux-arm64-full.tar.gz` | arm64 完整离线包（含 MariaDB 11.4.14 / 10.11.20 官方 RPM 集合） |
| `SHA256SUMS` | 各输出目录下的整包 SHA256 清单 |
| `docs/artifacts-V1.0.3.sha256` | 精简包校验清单（与 `dist/offline/SHA256SUMS` 一致） |
| `docs/artifacts-V1.0.3-full.sha256` | 完整包校验清单（与 `dist/offline-full/SHA256SUMS` 一致） |

本发布说明随包分发，因此**不在文档中内联包的 SHA256**，校验值以
`docs/artifacts-V1.0.3.sha256`、`docs/artifacts-V1.0.3-full.sha256` 与各输出
目录的 `SHA256SUMS` 为准。

```bash
sha256sum -c SHA256SUMS              # 整包
sha256sum -c docs/artifacts-V1.0.3.sha256
cd gm_cms-1.0.3-linux-amd64 && sha256sum -c SHA256SUMS   # 包内
cd deploy/mariadb && sha256sum -c SHA256SUMS             # 介质（完整包）
```

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` / `go vet ./...` / `go test ./...` | 通过 |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run audit:ci` | 通过（0 high/critical） |
| 前端 `npm run build` | 通过，74 个文件 |
| 契约生成器二次执行 | 零 diff |
| 精简包整包/包内 `sha256sum -c` | 通过 |
| 完整包整包/包内 `sha256sum -c`（含介质） | 通过 |
| 两次构建哈希比对（精简包/完整包） | 完全一致 |
| 二进制版本 | `gm_cms 1.0.3 (schema 0009)` |
| arm64 二进制架构 | `ELF 64-bit LSB, ARM aarch64` |

## 4. 兼容性与升级

- 与 V1.0.2 完全兼容：schema 0009，无迁移、无接口与配置变更。
- 升级仅替换二进制与前端；混用精简包与完整包不影响已安装实例，完整包仅多出
  数据库介质，供离线环境部署 MariaDB 使用。
- 回滚默认二进制回退，不执行 `migrate down`。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 溯源与签名

- 版本标签：`v1.0.3`（annotated tag）。
- 环境无 GPG 私钥，标签未签名；补签与校验命令：

```bash
git tag -s v1.0.3 -m "guomi-admin-template V1.0.3"
git verify-tag v1.0.3
gpg --detach-sign --armor SHA256SUMS
gpg --verify SHA256SUMS.asc SHA256SUMS
gpg --fingerprint <发布密钥>
```

## 6. 已知限制

与 V1.0.2 相同，未因本版本变化：

1. 生产密码设备（SDF/PKCS#11）厂商驱动未接入。
2. 精简离线包不内置 MariaDB 介质与 HSM 驱动；需数据库介质时改用完整包。
3. 容器镜像需在具备 Docker/Buildx 的流水线构建并回填 digest。
4. `brand.json` 的 ICP/版权为模板占位值。
5. SQLite 仅适用于单机/边缘/演示。
6. 10 个 `x-reserved` schema 保留至 V1.1 清理，期间请勿直接删除。
