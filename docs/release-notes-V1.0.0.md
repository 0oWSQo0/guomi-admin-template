# 发布说明 V1.0.0（GA）

- 版本：**V1.0.0**（General Availability）
- 发布日期：2026-12-16
- 基线：RC7（`fc045e8`），RC7 验收 9/9 PASS、0 阻塞
- 许可证：Apache-2.0
- 构建工具链：Go 1.26.12（`go.mod` 固定 `toolchain go1.26.12`）
- 数据库 schema：**0009**

## 1. 发布范围

V1.0.0 是国密合规后台管理系统模板的首个正式版本，覆盖：

- 单机/内网离线部署（systemd + 二进制 + 前端 dist + nginx 示例）；
- MariaDB 10.11/11.4 主支持，SQLite 仅单机/边缘/演示；
- 安装向导、认证与权限、审计链、国密算法与密钥管理、合规基线、
  业务初始化、导入导出等已验收能力；
- 升级/回滚、备份/恢复、故障排查与可复现构建文档；
- 可选容器交付形态（`Dockerfile.prod`）。

RC7 验收 9 项全部 PASS、0 阻塞；GA 相对 RC7 仅统一版本号与发布材料，
无业务逻辑变更。

## 2. 版本统一

以下位置均为 `1.0.0`：

- 后端 `app.Version` 与 `/api/v1/version`；
- OpenAPI `info.version` 与契约生成文件 `CONTRACT_VERSION`；
- 前端 `package.json` / `package-lock.json`、登录页与侧边栏版本展示、mock；
- systemd 单元、配置样例、部署/升级/回滚/备份脚本与文档；
- 容器镜像标签参数与文档。

## 3. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.0-linux-amd64.tar.gz` | amd64 GA 离线包（前端 74 文件） |
| `gm_cms-1.0.0-linux-arm64.tar.gz` | arm64 GA 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |
| `docs/artifacts-V1.0.0.sha256` | 仓库内同步的校验清单 |

```bash
sha256sum -c SHA256SUMS
```

发布说明打包在离线包内，故不内嵌自身哈希，以 `SHA256SUMS` 与
`docs/artifacts-V1.0.0.sha256` 为准。

## 4. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` / `go vet ./...` / `go test ./...` | 通过（含集成测试） |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run build` | 通过，74 个文件 |
| 离线包整包 `sha256sum -c` | 通过 |
| 包内 `sha256sum -c SHA256SUMS` | 通过 |
| 两次构建哈希比对 | 完全一致 |
| 二进制版本 | `gm_cms 1.0.0 (schema 0009)` |

## 5. 溯源与签名

- 版本标签：`v1.0.0`（annotated tag）。
- 构建可复现参数：`CGO_ENABLED=0`、`-trimpath`、`-buildvcs=false`、
  `-ldflags "-s -w -buildid="`；tar 固定 `mtime/owner/sort`；SBOM 固定时间戳
  与 UUIDv5。详见 [reproducible-build.md](reproducible-build.md)。
- 本次构建环境无 GPG 私钥，标签未签名。正式分发前由发布负责人补签：

```bash
# 1) 使用发布密钥签名标签（替换为实际密钥）
git tag -s v1.0.0 -m "guomi-admin-template V1.0.0" <commit>
git verify-tag v1.0.0

# 2) 签名制品清单
gpg --detach-sign --armor SHA256SUMS    # 生成 SHA256SUMS.asc
gpg --verify SHA256SUMS.asc SHA256SUMS

# 3) 公布公钥指纹
gpg --fingerprint <发布密钥>
```

如使用国密签名工具，请对 `SHA256SUMS` 生成 SM2 签名并随制品一同发布，
在交付说明中记录签名者、证书指纹与校验步骤。

## 6. 已知限制

1. **硬件密码设备未接入**：生产 SDF/PKCS#11 厂商驱动尚未提供，生产验收需
   `GM_ENV=test` + 软件密码模块；GA 后接入硬件时需完成驱动适配与复验。
2. **MariaDB 介质不随包**：离线包默认不内置 MariaDB tar.gz，交付时通过
   `MARIADB_DIR` 提供并校验 `deploy/mariadb/SHA256SUMS`。
3. **容器镜像未在发布环境构建**：`Dockerfile.prod` 已纳入版本管理，需在具备
   Docker/Buildx 的流水线构建并回填镜像 digest；镜像不内置 MariaDB 与 HSM 驱动。
4. **标签未签名**：本次为 annotated tag，需按第 5 节补签并公布指纹。
5. **品牌占位值**：`brand.json` 的 ICP/版权为模板值，生产部署必须替换。
6. **前端依赖漏洞门禁**：前端依赖扫描尚未纳入发布门禁，计划 V1.1 补齐。
7. **单机 SQLite 限制**：仅用于单机/边缘/演示，不适用于多实例或高并发生产。
