# 备份与恢复指南（V1.0.0-RC6）

## 1. 备份范围

| 内容 | 路径 | 说明 |
| --- | --- | --- |
| MariaDB 业务库 | `gm_cms` | 用户、角色、权限、审计、合规、业务数据 |
| 密钥库 | `/opt/gm_cms/data/keys/root.key`、`keystore.json` | **最关键**；丢失将无法解密历史字段与审计签名 |
| 安装状态 | `/opt/gm_cms/data/install.json`、`install.lock` | 含运行期 DSN，务必按机密数据保护 |
| 上传/导出 | `/opt/gm_cms/data/uploads`、`data/exports` | 附件与导出件 |
| 审计归档 | `/opt/gm_cms/data/audit-archive` | 已归档审计证据 |
| 配置 | `/etc/gm_cms.env`、`/etc/gm_cms-migrator.env`、`manifest/config/config.yaml` | 含运行/迁移账号口令与部署参数 |
| 二进制版本 | `bin/gm_cms version` | 记录升级基线 |

> 备份归档包含密钥与数据库口令，必须存放在加密介质或受控目录，禁止随工单、
> 聊天工具或代码仓库流转。

权限说明：运行账号 `gm_app` 仅有 DML 权限；`backup.sh`/`restore.sh` 会优先读取
`/etc/gm_cms-migrator.env`，使用迁移账号完成 `--routines --events --databases`
导出与 `CREATE DATABASE` 回灌（迁移账号已授予 `EVENT`、`LOCK TABLES`、`CREATE`
等）。若该文件不存在则回退到 `/etc/gm_cms.env`，可能因权限不足失败。

## 2. 执行备份

```bash
sudo ./deploy/backup.sh --prefix /opt/gm_cms --out /var/backups/gm_cms
```

产物：

```text
/var/backups/gm_cms/gm_cms-backup-YYYYmmdd-HHMMSS.tar.gz
/var/backups/gm_cms/SHA256SUMS
```

归档内部：`db.sql`、`data.tar.gz`、`gm_cms.env`、`config.yaml`、`version.txt`、
`SHA256SUMS`。目录权限 0700、文件 0600。

建议策略：

- 每日全量 + 升级/变更前强制备份；
- 至少保留 30 天，并按合规要求异地保存；
- 定期演练恢复（在隔离环境验证 `audit-verify` 与关键业务数据）。

## 3. 恢复

```bash
sudo ./deploy/restore.sh \
  --backup /var/backups/gm_cms/gm_cms-backup-YYYYmmdd-HHMMSS.tar.gz \
  --prefix /opt/gm_cms --yes
```

流程：校验归档 SHA256 → 停止服务 → 现有 `data/` 改名为 `data.bak.<时间戳>` →
恢复 `data/` 与数据库 → 启动服务。恢复**不执行** `migrate down`。

恢复后：

```bash
sudo /opt/gm_cms/bin/gm_cms audit-verify
sudo ./deploy/kylin-verify.sh --prefix /opt/gm_cms
```

确认无误后，可离线保存或删除 `data.bak.<时间戳>`。

## 4. 密钥库丢失/损坏

应用启动时会检查：**系统已安装但 `data/keys/keystore.json` 缺失时拒绝启动**，
不会静默重建密钥（重建会使历史加密字段、审计签名全部失效）。同样，若
`root.key` 存在而 `keystore.json` 缺失也会拒绝启动并提示恢复。

处置：

1. 立即停止写入，保留现场（不要删除 `data/keys` 下任何文件）；
2. 从最近备份恢复 `data/keys/root.key` 与 `data/keys/keystore.json`；
3. 若密钥确实不可恢复，只能按“数据丢失”处理：新建密钥库并重新录入加密数据，
   同时按安全事件流程上报；不得直接让系统自动重建后继续运行。

## 5. 数据库单表/单库恢复

```bash
# 查看归档内容
tar -tzf gm_cms-backup-*.tar.gz

# 仅提取数据库
tar -xzf gm_cms-backup-*.tar.gz -C /tmp
mysql -u gm_app -p gm_cms < /tmp/<stamp>/db.sql
```

恢复前请停止应用写入；大库恢复后执行 `ANALYZE TABLE` 并复核审计链。

## 6. 备份介质与保留

- 本地 `0700` 目录 + 异地加密副本；
- 记录每次备份的 SHA256 与版本号，纳入变更单；
- 升级前备份与升级记录一并归档，便于审计追溯。
