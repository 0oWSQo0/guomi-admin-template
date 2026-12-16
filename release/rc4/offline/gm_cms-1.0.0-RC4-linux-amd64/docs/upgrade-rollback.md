# 升级与回滚指南（V1.0.0-RC4）

## 1. 原则

- 迁移（`migrations/`）是**向前兼容的增量**：只新增表/列/索引，不改写既有业务数据。
- 升级只执行 `gm_cms migrate up`；**禁止把 `gm_cms migrate down` 作为默认回滚手段**。
  `Down` 会按逆序删除表与数据，仅允许在已完成备份、明确接受数据丢失的演练环境中
  手工使用。
- 回滚默认是**二进制回退**：新版本已应用的增量迁移对旧版本二进制保持兼容，
  旧版本会忽略新增表/列。
- 需要连同数据回到某个时点时，用备份归档执行 `restore.sh`，而不是 `migrate down`。

## 2. 升级前检查

1. 阅读发布说明与 `CHANGELOG.md`，确认目标版本与 schema 版本。
2. 确认当前服务健康：`curl -fsS http://127.0.0.1:8080/healthz`。
3. 确认备份可用（升级脚本默认自动备份）：

```bash
sudo ./deploy/backup.sh --prefix /opt/gm_cms --out /var/backups/gm_cms
```

4. 预留维护窗口：升级会短暂停止服务。
5. 核对磁盘空间（新旧二进制、备份、前端产物）。

## 3. 使用升级脚本

```bash
tar -xzf gm_cms-1.0.0-RC4-linux-amd64.tar.gz
cd gm_cms-1.0.0-RC4-linux-amd64
sudo ./deploy/upgrade.sh --package . --prefix /opt/gm_cms
```

脚本流程：

1. 校验新二进制 `bin/gm_cms.sha256`；
2. 调用 `backup.sh` 备份数据库与 `data/`（含 `data/keys`）；
3. 将旧二进制保存为 `/opt/gm_cms/bin/gm_cms.rollback-<旧版本>`；
4. 停止服务，替换二进制/契约/前端/品牌/文档，保留现有 `config.yaml`；
5. 以 `gm_cms config-migrate` 将新版 `config.example.yaml` 中新增的配置项**追加**到现有 `config.yaml`（既有值与注释不变，旧文件先备份为 `config.yaml.bak-<时间戳>`，失败自动恢复）；
6. 以 `gmcms` 用户、使用 `/etc/gm_cms-migrator.env` 的迁移账号（DDL）执行
   `gm_cms migrate up`；运行账号仅有 DML 权限，不参与迁移；
7. 启动服务并检查 `/healthz`；失败则自动回退二进制并重启旧版本。

> RC1/RC2 的 `config.yaml` 缺少 `server.trustedProxies`、`storage.scanCommand` 等后续新增项。新版本已为缺省项提供安全默认值（可信代理由 `127.0.0.1/32,::1/128` 补齐），`upgrade.sh` 也会自动合并模板；如需人工检查可执行
> `sudo -u gmcms /opt/gm_cms/bin/gm_cms config-migrate --path /opt/gm_cms/manifest/config/config.yaml --template /opt/gm_cms/manifest/config/config.example.yaml --dry-run` 只列出将要新增的键。

常用参数：

| 参数 | 说明 |
| --- | --- |
| `--package <目录或tar.gz>` | 新版本离线包 |
| `--prefix <路径>` | 安装目录，默认 `/opt/gm_cms` |
| `--skip-backup` | 跳过自动备份（不推荐） |

## 4. 手工升级（脚本不可用时）

```bash
sudo systemctl stop gm_cms
sudo cp -a /opt/gm_cms/bin/gm_cms /opt/gm_cms/bin/gm_cms.rollback-$(/opt/gm_cms/bin/gm_cms version | awk '{print $2}')
sudo install -m 0755 -o gmcms -g gmcms ./bin/gm_cms /opt/gm_cms/bin/gm_cms
sudo install -m 0644 ./contracts/openapi.yaml /opt/gm_cms/contracts/openapi.yaml
sudo cp -a ./frontend/dist/. /opt/gm_cms/frontend/
sudo -u gmcms env $(grep -v '^#' /etc/gm_cms-migrator.env | xargs) \
  /opt/gm_cms/bin/gm_cms migrate up
sudo systemctl start gm_cms
curl -fsS http://127.0.0.1:8080/healthz
```

## 5. 回滚

### 5.1 二进制回滚（默认，推荐）

```bash
sudo ./deploy/rollback.sh --prefix /opt/gm_cms --to-version <旧版本>
# 或不指定版本，选择最近一次 rollback 备份:
sudo ./deploy/rollback.sh --prefix /opt/gm_cms
```

脚本只替换二进制并重启服务，**不执行 `migrate down`**。数据库保留升级后的结构，
旧版本可继续读写既有表。

### 5.2 数据回滚（需要时）

```bash
sudo ./deploy/restore.sh \
  --backup /var/backups/gm_cms/gm_cms-backup-YYYYmmdd-HHMMSS.tar.gz \
  --prefix /opt/gm_cms --yes
```

`restore.sh` 会停止服务、把现有 `data/` 改名为 `data.bak.<时间戳>`、恢复数据库
与密钥库后启动服务。详细说明见 [backup-restore.md](backup-restore.md)。

## 6. 升级后验证

```bash
sudo /opt/gm_cms/bin/gm_cms version
sudo /opt/gm_cms/bin/gm_cms migrate status
sudo /opt/gm_cms/bin/gm_cms audit-verify
sudo ./deploy/kylin-verify.sh --prefix /opt/gm_cms --base-url https://<域名>
```

检查项：版本号、迁移状态、审计链、前端静态资源、登录与关键业务接口。

## 7. 版本兼容与已知限制

- 升级前版本需为 V1.0 系列（schema 0001–0008）；跨大版本需先按对应发布说明
  逐级升级。
- 生产模式仍要求硬件密码设备（SDF/PKCS#11）驱动注册；软件密码模块仅用于
  `dev/test`。硬件适配器未到位时，生产验收应保持 `GM_ENV=test` 或等待设备接入。
- `migrate down` 不在任何自动化脚本中使用；发布验收将检查这一点。
