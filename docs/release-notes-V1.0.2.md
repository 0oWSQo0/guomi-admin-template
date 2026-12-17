# 发布说明 V1.0.2

- 版本：**V1.0.2**（文档补丁版本）
- 发布日期：2026-12-17
- 基线：`dc7752e`（V1.0.1）
- 许可证：Apache-2.0
- 数据库 schema：**0009**
- 变更性质：**仅文档与说明，无功能变更**

## 1. 本版本变更

### 1.1 安装入口说明（P3）

- 明确后端 `:8080` 是纯 API 服务，不托管前端静态文件，也没有 `/install`
  页面路由；直连 `http://<IP>:8080/install` 返回 **404** 属预期行为。
- 安装向导必须经 nginx（或前端静态服务）访问：
  - `https://<域名>/install` → nginx 返回前端 `index.html`；
  - `https://<域名>/install/run` 等 → nginx 代理到 `127.0.0.1:8080`。
- `docs/deployment.md` 新增 §4.1，并在故障排查表增加
  “直连 `:8080/install` 返回 404”的排查步骤。

### 1.2 前端 Mock 联调说明（P3）

- README 增加“前端联调（Mock）”：
  Mock 插件对 SM2 密文按后端 gmsm 约定兼容 `04` 未压缩点前缀，解密前会
  自行去除；该行为仅用于本地联调，生产必须使用真实后端。

### 1.3 `x-reserved` schema 说明（P3）

- 新增 `docs/contract.md`，逐项说明 10 个未被操作直接引用的 schema
  （`AuditQuery`、`AuditQueryFilters`、`ComplianceControlItem`、
  `ComplianceItemList`、`ContractInfoV1`、`CryptoHealth`、`DatabaseInput`、
  `Error`、`ErrorDetail`、`UserInput`）的保留原因：
  这些 schema 已进入生成的 TypeScript DTO，直接删除会破坏既有导入。
- 明确 V1.1 计划：逐项确认引用 → 接入接口或迁移为前端本地类型 →
  标记弃用后再删除；V1.0.2 不删除。

### 1.4 版本统一

以下位置统一为 `1.0.2`：

- 后端 `app.Version` 与 `/api/v1/version`；
- OpenAPI `info.version` 与契约 `CONTRACT_VERSION`；
- 前端 `package.json` / `package-lock.json`、登录页与侧边栏版本展示、mock；
- systemd、配置样例、部署/升级/回滚/备份脚本与文档。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.2-linux-amd64.tar.gz` | amd64 离线包（前端 74 文件） |
| `gm_cms-1.0.2-linux-arm64.tar.gz` | arm64 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |
| `docs/artifacts-V1.0.2.sha256` | 仓库内同步的校验清单 |

完整离线包（含 MariaDB 介质，与精简包并行发布，不覆盖上述制品）：

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.2-linux-amd64-full.tar.gz` | amd64 完整包（含 MariaDB 11.4.14 / 10.11.20 bintar） |
| `gm_cms-1.0.2-linux-arm64-full.tar.gz` | arm64 完整包（含 MariaDB 11.4.14 / 10.11.20 官方 RPM 集合） |
| `docs/artifacts-V1.0.2-full.sha256` | 完整包 SHA256 校验清单 |

介质版本：MariaDB **11.4.14** / **10.11.20**；amd64 使用官方
`linux-systemd-x86_64` 二进制包，arm64 使用官方 `rhel-8-aarch64-rpms.tar`
RPM 集合（上游不发布 aarch64 通用 bintar）。介质版本、放置路径与精简包/
完整包差异见 `deploy/mariadb/README.md`。

```bash
sha256sum -c SHA256SUMS
```

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` / `go vet ./...` / `go test ./...` | 通过 |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run build` | 通过，74 个文件 |
| 契约生成器二次执行 | 零 diff |
| 离线包整包/包内 `sha256sum -c` | 通过 |
| 完整包整包/包内 `sha256sum -c`（含介质） | 通过 |
| 两次构建哈希比对（精简包/完整包） | 完全一致 |
| 二进制版本 | `gm_cms 1.0.2 (schema 0009)` |

## 4. 兼容性与升级

- 与 V1.0.1 完全兼容：schema 0009，无迁移、无接口与配置变更。
- 升级仅替换二进制与前端；回滚默认二进制回退，不执行 `migrate down`。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 溯源与签名

- 版本标签：`v1.0.2`（annotated tag）。
- 环境无 GPG 私钥，标签未签名；补签与校验命令：

```bash
git tag -s v1.0.2 -m "guomi-admin-template V1.0.2"
git verify-tag v1.0.2
gpg --detach-sign --armor SHA256SUMS
gpg --verify SHA256SUMS.asc SHA256SUMS
gpg --fingerprint <发布密钥>
```

## 6. 已知限制

与 V1.0.1 相同，未因本补丁变化：

1. 生产密码设备（SDF/PKCS#11）厂商驱动未接入。
2. 离线包不内置 MariaDB 介质与 HSM 驱动。
3. 容器镜像需在具备 Docker/Buildx 的流水线构建并回填 digest。
4. `brand.json` 的 ICP/版权为模板占位值。
5. 前端依赖漏洞扫描尚未纳入发布门禁（V1.1）。
6. SQLite 仅适用于单机/边缘/演示。
7. 10 个 `x-reserved` schema 保留至 V1.1 清理，期间请勿直接删除。
