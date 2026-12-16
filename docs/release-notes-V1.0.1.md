# 发布说明 V1.0.1

- 版本：**V1.0.1**（维护版本）
- 发布日期：2026-12-16
- 基线：`e1cc553`（D-10、D-15 已合入）
- 许可证：Apache-2.0
- 构建工具链：Go 1.26.12（`go.mod` 固定 `toolchain go1.26.12`）
- 数据库 schema：**0009**

## 1. 本版本变更

### 1.1 D-10：安装向导五步

前端步骤条统一为五步：

1. 环境与许可（原“许可”“环境检测”合并）；
2. 数据库；
3. 管理员与基线；
4. 执行初始化；
5. 完成锁定。

后端状态机保留六个逻辑状态，前端五步不会反向裁剪后端校验。

### 1.2 D-15：契约 DTO 补齐

- 全部接口补齐请求/响应 DTO，合并时共 **175 个 schema**；
- 前端契约生成文件覆盖全部 DTO，手写类型仅保留 `LoginResult`、`Profile`
  两个 UI 扩展例外；
- P3 将 7 个内联 requestBody 改为 `$ref`，新增 6 个请求 DTO 后共 **181 个
  schema**。

### 1.3 P2：nginx 安装深链

- 修复前：`location /install` 是前缀匹配，`GET /install` 页面请求被代理到
  后端，返回 404。
- 修复后：
  - `location = /install`、`location = /install/` 回落到前端 `index.html`；
  - `location /install/` 仍代理到后端，供 `/install/run` 等 API 使用；
  - `location /` 不变，从根路径进入的行为保持一致。

### 1.4 P3：OpenAPI 规范化

- 7 个内联 requestBody 全部改为 `$ref`：
  `AuditVerifyInput`、`SessionRevokeAllInput`、`TOTPDisableInput`、
  `CryptoCertificateRenewInput`、`CryptoCertificateRevokeInput`、
  `FileUploadInput`（附件上传与导入上传复用）。
- 10 个未被接口直接引用的 schema 标注 `x-reserved: true` 与说明：
  `AuditQuery`、`AuditQueryFilters`、`ComplianceControlItem`、
  `ComplianceItemList`、`ContractInfoV1`、`CryptoHealth`、`DatabaseInput`、
  `Error`、`ErrorDetail`、`UserInput`；保留生成 DTO 以兼容既有导入。
- 重新生成 `contract.generated.ts` 后再次执行生成器，输出零 diff。

### 1.5 版本统一

以下位置统一为 `1.0.1`：

- 后端 `app.Version` 与 `/api/v1/version`；
- OpenAPI `info.version` 与契约 `CONTRACT_VERSION`；
- 前端 `package.json` / `package-lock.json`、登录页与侧边栏版本展示、mock；
- systemd、配置样例、部署/升级/回滚/备份脚本与文档。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.1-linux-amd64.tar.gz` | amd64 离线包（前端 74 文件） |
| `gm_cms-1.0.1-linux-arm64.tar.gz` | arm64 离线包 |
| `SHA256SUMS` | 两个离线包的 SHA256 清单 |
| `docs/artifacts-V1.0.1.sha256` | 仓库内同步的校验清单 |

```bash
sha256sum -c SHA256SUMS
```

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` / `go vet ./...` / `go test ./...` | 通过（含契约与集成测试） |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run build` | 通过，74 个文件 |
| nginx 配置 | 已修复安装深链；本环境无 nginx，未执行 `nginx -t`，上线前请在目标机校验 |
| OpenAPI 内联 requestBody | 0 个 |
| 契约生成器二次执行 | 零 diff |
| 离线包整包/包内 `sha256sum -c` | 通过 |
| 两次构建哈希比对 | 完全一致 |
| 二进制版本 | `gm_cms 1.0.1 (schema 0009)` |

## 4. 升级与回滚

- 与 V1.0.0 相同：schema 0009，无新增迁移；升级仅 `migrate up`。
- 回滚默认二进制回退，禁止把 `migrate down` 作为默认回滚。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 可复现与溯源

- 可复现参数：`CGO_ENABLED=0`、`-trimpath`、`-buildvcs=false`、
  `-ldflags "-s -w -buildid="`；tar 固定 `mtime/owner/sort`；SBOM 固定时间戳
  与 UUIDv5。
- 版本标签：`v1.0.1`（annotated tag）。
- 环境无 GPG 私钥，标签未签名；补签与校验命令：

```bash
git tag -s v1.0.1 -m "guomi-admin-template V1.0.1"
git verify-tag v1.0.1
gpg --detach-sign --armor SHA256SUMS
gpg --verify SHA256SUMS.asc SHA256SUMS
gpg --fingerprint <发布密钥>
```

## 6. 已知限制

1. 生产密码设备（SDF/PKCS#11）厂商驱动未接入，生产验收以 `GM_ENV=test` +
   软件密码模块执行。
2. 离线包不内置 MariaDB 介质与 HSM 驱动。
3. 容器镜像需在具备 Docker/Buildx 的流水线构建并回填 digest。
4. `brand.json` 的 ICP/版权为模板占位值，生产部署必须替换。
5. 前端依赖漏洞扫描尚未纳入发布门禁（V1.1）。
6. SQLite 仅适用于单机/边缘/演示，不适用于多实例或高并发生产。
