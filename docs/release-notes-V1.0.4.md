# 发布说明 V1.0.4

- 版本：**V1.0.4**（安装脚本健壮性版本）
- 发布日期：2026-12-17
- 基线：`1e87c04`（V1.0.3）
- 许可证：Apache-2.0
- 数据库 schema：**0009**
- 变更性质：**安装脚本与文档修复，无业务代码变更**

## 1. 本版本变更

### 1.1 数据库客户端探测（P2-1）

`install.sh` 原先只用 `command -v mariadb|mysql`，按 `deploy/mariadb/README.md`
把 bintar 装到 `/opt/mysql` 后仍会报“缺少 mariadb/mysql 客户端”并中止。
现按以下顺序探测，装完 bintar **无需修改 PATH**：

1. `--db-client <path>`（显式指定，优先）；
2. PATH 中的 `mariadb` / `mysql`；
3. `/opt/mysql/bin/mariadb`、`/usr/local/mysql/bin/mariadb`、
   `/usr/local/mariadb/bin/mariadb`、`/opt/mariadb/bin/mariadb`；
4. `/opt/mariadb-*/bin/mariadb` 等 bintar 解包目录。

未找到时给出明确提示与 `--db-client` 用法，不再只提示“可加 --skip-db”。

### 1.2 无 systemd 降级（P2-2）

原脚本把 `systemctl daemon-reload/enable/restart` 作为必经步骤，在容器/CI
（PID 1 非 systemd）中文件与库结构都已就绪却以 exit 1 中断，容易被误判为安装
失败。现检测 `/run/systemd/system`：

| 环境 | 行为 |
| --- | --- |
| 有 systemd | 行为不变：写入 unit、`daemon-reload`、`enable`、`restart` 并检查 active |
| 无 systemd | 跳过 unit 安装与服务启动，**安装视为成功（exit 0）**，打印 `/etc/gm_cms.env` 下的手工启动命令、安装向导入口与后续步骤 |

手工启动命令（脚本会按实际 prefix 打印）：

```bash
sudo bash -c 'set -a; . /etc/gm_cms.env; set +a; cd /opt/gm_cms; \
  exec runuser -u gmcms -- ./bin/gm_cms serve -c /opt/gm_cms/manifest/config/config.yaml'
```

### 1.3 文档与参数（P3）

- `docs/deployment.md`：明确 `data/install.token` 是 **JSON**，向导只填
  `token` 字段，并给出 `sudo jq -r .token ...` 取值命令。
- `install.sh` 新增 `--db-socket`，向客户端透传 `-S`，适配非默认 socket 路径
  与多实例；用法同步写入脚本头部与部署文档。
- `deploy/mariadb/README.md`：补充客户端探测与最小权限授权口径（运行账号仅
  DML、迁移账号 DDL）。
- `install.sh` 安装完成提示不再给出 `http://<IP>:8080/install`（该地址按
  V1.0.2 口径会 404），改为提示经 nginx 访问 `/install` 并说明 `:8080` 为纯 API。

### 1.4 版本统一

后端 `app.Version` 与 `/api/v1/version`、`sys_config` 版本种子、OpenAPI 与契约
生成文件、前端包/UI/mock、systemd、配置样例、nginx、Dockerfile、部署脚本与
文档统一为 `1.0.4`。

## 2. 发布制品

| 制品 | 说明 |
| --- | --- |
| `gm_cms-1.0.4-linux-amd64.tar.gz` | amd64 精简包（前端 74 文件） |
| `gm_cms-1.0.4-linux-arm64.tar.gz` | arm64 精简包 |
| `gm_cms-1.0.4-linux-amd64-full.tar.gz` | amd64 完整包（含 MariaDB 11.4.14 / 10.11.20 x86_64 介质） |
| `docs/artifacts-V1.0.4.sha256` | 精简包整包 SHA256 清单 |
| `docs/artifacts-V1.0.4-full.sha256` | 完整包整包 SHA256 清单 |

**arm64 完整包本期未发布**：上游 arm64 介质
`mariadb-<version>-rhel-8-aarch64-rpms.tar` 在 archive.mariadb.org（含 hasky
回源）、dlm.mariadb.com、清华/华为云/腾讯云镜像均为 404，且 downloads 官方
REST API 对 11.4.14 / 10.11.20 只列出 x86_64 bintar。为避免伪造介质，本期只
发布 amd64 完整包；取得官方介质后执行下列命令即可补出 arm64 完整包：

```bash
cd backend
MARIADB_DIR="$PWD/dist/mariadb-media" PKG_SUFFIX=-full \
  DIST="$PWD/dist/offline-full" ./deploy/build-offline.sh
```

校验值以 `docs/artifacts-V1.0.4*.sha256` 与各输出目录 `SHA256SUMS` 为准；
本说明随包分发，因此不内联包哈希。

```bash
sha256sum -c SHA256SUMS
cd gm_cms-1.0.4-linux-amd64 && sha256sum -c SHA256SUMS
cd deploy/mariadb && sha256sum -c SHA256SUMS   # 完整包
```

## 3. 验证结果

| 项 | 结果 |
| --- | --- |
| `go build ./...` / `go vet ./...` / `go test ./...` | 通过 |
| `govulncheck ./...` | No vulnerabilities found |
| 前端 `npm run audit:ci` | 通过（0 high/critical） |
| 前端 `npm run build` | 通过，74 文件 |
| 契约生成器二次执行 | 零 diff |
| 精简包整包/包内 `sha256sum -c` | 通过 |
| amd64 完整包整包/包内/介质 `sha256sum -c` | 通过 |
| 两次构建哈希比对（精简包、amd64 完整包） | 完全一致 |
| 非 systemd 容器完整包从零安装（不改 PATH、无手工步骤） | `install.sh` exit 0 |
| 安装向导 `/install/test-db`、`/install/run` | 通过 |
| 初始管理员登录与强制改密 | 通过（改密前业务接口返回 `PASSWORD_CHANGE_REQUIRED`） |
| `gm_cms audit-verify` | `valid=true`，头锚点与外部锚点校验通过 |
| 二进制版本 | `gm_cms 1.0.4 (schema 0009)` |

## 4. 兼容性与升级

- 与 V1.0.3 完全兼容：schema 0009，无迁移、无接口与配置变更。
- 本次只改安装脚本与文档，已安装实例无需变更；升级仍只替换二进制与前端。
- 详见 [upgrade-rollback.md](upgrade-rollback.md)。

## 5. 溯源与签名

- 版本标签：`v1.0.4`（annotated tag）。
- 环境无 GPG 私钥，标签未签名；补签与校验命令：

```bash
git tag -s v1.0.4 -m "guomi-admin-template V1.0.4"
git verify-tag v1.0.4
gpg --detach-sign --armor SHA256SUMS
gpg --verify SHA256SUMS.asc SHA256SUMS
```

## 6. 已知限制

1. 生产密码设备（SDF/PKCS#11）厂商驱动未接入。
2. arm64 完整包介质上游暂缺，本期仅发布 amd64 完整包。
3. 容器镜像需在具备 Docker/Buildx 的流水线构建并回填 digest。
4. `brand.json` 的 ICP/版权为模板占位值。
5. SQLite 仅适用于单机/边缘/演示。
6. 10 个 `x-reserved` schema 保留至 V1.1 清理，期间请勿直接删除。
