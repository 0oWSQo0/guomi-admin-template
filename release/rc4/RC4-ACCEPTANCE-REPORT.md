# V1.0.0-RC4 发布阻塞复验报告

| 项目 | 内容 |
| --- | --- |
| 对象 | tag `v1.0.0-RC4`（annotated）→ commit `58bcf90` |
| 方式 | `git archive` 导出 tag 构建与实机部署；未改代码、未提交、未推送 |
| 环境 | Debian 13；MariaDB 11.4.14；Go 1.26.12；nginx 1.26.3；systemd 用 harness 模拟（PID1=tini） |
| 结论 | **可发 RC**：9/9 发布阻塞 PASS；36 个子检查 PASS 31 / PARTIAL 5，无 FAIL |
| 明细 | `release/rc4/rc4-blocker-recheck.csv`；制品哈希 `release/rc4/rc4-artifacts.sha256` |

## 1. 六项重点验证

| 重点 | 结果 | 证据 |
| --- | --- | --- |
| `/install/run` 用 DML 账号 | **PASS** | 运行账号仅有 SELECT/INSERT/UPDATE/DELETE；向导返回 **201**，installed=true |
| 升级后 `$PREFIX/frontend` | **PASS** | M2→RC4 实测 `/opt/gm_cms_m2/frontend` = **74** 文件，schema 0009 |
| 备份→恢复→audit-verify | **PASS** | 备份/恢复 exit=0；事件数 12→9；`audit-verify valid=true, headSeq=9` |
| nginx 按文档不再 403 | **PASS** | 按文档 `usermod -aG gmcms www-data` 后 `/`=200、assets=200 |
| kylin-verify 任意 cwd | **PASS** | 从 `/tmp` 调用 exit=0，审计链校验通过 |
| 连续两次构建 SHA256 | **PASS** | 两架构 `cmp` 完全相同，并与 `docs/artifacts-V1.0.0-RC4.sha256` 一致 |

## 2. 九个发布阻塞

| # | 阻塞 | 结果 | 说明 |
| --- | --- | --- | --- |
| 1 | 部署/安装文档 | **PASS** | 安装、nginx 组权限、kylin-verify 均按文档跑通 |
| 2 | 离线包完整性 | **PASS** | 74 前端文件、brand/nginx/LICENSE/MariaDB 说明齐全；包内 SHA 校验通过 |
| 3 | 版本与 tag 一致 | **PASS（P1 备注）** | 全栈 RC4；tag→58bcf90；发布哈希可复现；但工作区 HEAD 仍是 M2 |
| 4 | 升级/回滚 | **PASS（P1 备注）** | 前端 74、配置合并、0007→0009、回滚 M2 均通过；`--package tar.gz`/0700 目录有读取权限问题 |
| 5 | 备份/恢复/keys | **PASS** | 备份、恢复、审计链、keys 缺失拒绝启动全部通过 |
| 6 | govulncheck | **PASS** | `No vulnerabilities found`（Go 1.26.12） |
| 7 | Cookie/信任代理/真实 IP | **PASS** | Secure Cookie；会话 IP=203.0.113.9 |
| 8 | 发布材料 | **PASS** | LICENSE/CHANGELOG/RC4 notes/第三方/SBOM 齐全 |
| 9 | install.sh | **PASS** | mariadb 优先、prefix 同步、SHA256、DML 201 全部通过 |

### 2.1 部署/安装文档

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| DOC-02 | 文档齐全 | docs/deployment.md 等 5 份部署/升级/备份/验收文档齐全 | **PASS** |
| DOC-02 | 按文档安装 | install.sh + /install/run 返回 201，installed=true，frontend=74 | **PASS** |
| DOC-02 | nginx 按文档不再 403 | 按文档 usermod -aG gmcms www-data 后 / 与 assets 均 200 | **PASS** |
| DOC-02 | kylin-verify 任意 cwd | 从 /tmp 调用 exit=0，审计链校验通过 | **PASS** |

### 2.2 离线包完整性

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| PKG-05 | 前端 74 文件 | amd64/arm64 包内 frontend 均为 74 个文件 | **PASS** |
| PKG-05 | 品牌/nginx/LICENSE | manifest/brand.json、deploy/nginx/gm-cms.conf、LICENSE 均在包内 | **PASS** |
| PKG-05 | MariaDB 介质说明 | deploy/mariadb/README.md + init.sql，未内置介质已明确说明 | **PASS** |
| PKG-05 | 包内校验 | sha256sum -c SHA256SUMS 两包均 OK | **PASS** |

### 2.3 版本与 tag 一致

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| VER-02 | 版本一致性 | 后端/前端/UI/OpenAPI/unit/文档均 1.0.0-RC4 | **PASS** |
| VER-04 | tag 与提交 | v1.0.0-RC4 为 annotated tag，指向 58bcf90 | **PASS** |
| PKG-07 | 发布哈希一致 | 两次重建均 c9f5962c…/f6ae0f4e…，与 docs/artifacts 完全一致 | **PASS** |
| VER-04 | 工作区分支对齐 | 当前 HEAD=b8682ab 且版本为 1.0.0-M2，不在 RC4 tag 上 | **PARTIAL** |

### 2.4 升级/回滚

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| UPG-02 | 升级前端 | $PREFIX/frontend=74（M2→RC4 实测） | **PASS** |
| UPG-02 | 旧配置合并 | 缺少 trustedProxies/scanCommand 的旧 config 自动补齐 | **PASS** |
| UPG-02 | schema 迁移 | 0007→0009 成功 | **PASS** |
| UPG-03 | 二进制回滚 | rollback 回 M2，健康 ok，DB 保持 0009 | **PASS** |
| UPG-02 | 包目录可读性 | 从 /root 等 0700 目录或 --package tar.gz 时 gmcms 读模板 permission denied（P1）  | **PARTIAL** |

### 2.5 备份/恢复/keys

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| BKP-02 | 备份 | migrator 账号备份成功，归档 SHA256/db.sql/data.tar.gz 校验通过 | **PASS** |
| BKP-03 | 恢复 | restore.sh 恢复成功，服务健康 | **PASS** |
| BKP-03 | 审计链 | 恢复后 audit-verify valid=true headSeq=9 | **PASS** |
| BKP-03 | keys 缺失 | 整目录移走 data/keys 后拒绝启动，未重建密钥 | **PASS** |

### 2.6 govulncheck

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| SEC-01 | 漏洞扫描 | govulncheck：No vulnerabilities found（Go 1.26.12） | **PASS** |
| SEC-01 | SBOM | RC4 CycloneDX SBOM（396 组件）存在 | **PASS** |

### 2.7 代理会话与真实 IP

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| PROXY-06 | Cookie Secure | Set-Cookie: Secure; HttpOnly; SameSite=Strict | **PASS** |
| PROXY-07 | 真实 IP | 经 nginx 传 XFF 后 sys_session.ip=203.0.113.9 | **PASS** |
| PROXY-05 | nginx 静态页 | index 200，assets 200 | **PASS** |

### 2.8 发布材料

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| DOC-05 | 材料齐全 | LICENSE/CHANGELOG/RC4 发布说明/第三方声明/SBOM 均存在 | **PASS** |

### 2.9 install.sh

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| INST-06 | mariadb 客户端 | 系统仅有 mariadb（无 mysql），数据库初始化成功 | **PASS** |
| INST-07 | --prefix | 安装到 /opt/gm_cms_rc4，unit/env 路径一致 | **PASS** |
| INST-08 | SHA256 | 安装前 bin/gm_cms: OK | **PASS** |
| INST-01 | DML 安装 | /install/run 用仅 DML 运行账号返回 201 | **PASS** |

### 2.10 可重现构建与限制

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| PKG-04 | 连续两次构建 | 两次 amd64/arm64 tar.gz cmp 完全相同 | **PASS** |
| PKG-04 | 与发布值一致 | 重建哈希与 docs/artifacts-V1.0.0-RC4.sha256 完全一致 | **PASS** |

## 3. 遗留注意事项（不阻断 RC）

| 编号 | 级别 | 问题 | 建议 |
| --- | --- | --- | --- |
| P1-1 | P1 | `upgrade.sh` 的 `config-migrate` 以 gmcms 运行；若离线包位于 `/root` 等 0700 目录或使用 `--package tar.gz`（mktemp 0700），读取模板报 permission denied | 将模板复制到 `$PREFIX` 后再合并，或对临时目录 `chmod a+rX`；文档注明解压到 gmcms 可读目录 |
| P1-2 | P1 | 当前工作区 HEAD=`b8682ab` 为 M2，不在 RC4 tag 上 | CI 必须从 tag 构建；发布分支对齐 tag，避免误用工作区 |
| P2-1 | P2 | tag 为 annotated 但未 GPG 签名；制品未签名 | GA 前补 `git verify-tag`/`gpg --detach-sign` |
| P2-2 | P2 | 离线包不含 MariaDB 介质/HSM 驱动；arm64 未实机执行；本轮未重跑 MariaDB 10.11 | 与发布说明已知限制一致；GA 前补 arm64 与 10.11 实机 |
| P2-3 | P2 | nginx 仍需人工执行 `usermod -aG gmcms www-data` | 文档已写明；可考虑 install.sh 自动检测或输出提示 |

## 4. RC4 制品清单

| # | 路径 | 大小(bytes) | SHA256 |
| --- | --- | ---: | --- |
| 1 | `release/rc4/offline/gm_cms-1.0.0-RC4-linux-amd64.tar.gz` | 8,174,355 | `c9f5962c3847283b0f09be9269af1fd7884e9dc1eb11034684aca90ed116b56c` |
| 2 | `release/rc4/offline/gm_cms-1.0.0-RC4-linux-arm64.tar.gz` | 7,406,366 | `f6ae0f4ec3b1e7e32f6c5aa1f46667f21720a1588e98c13818d385c96a7464be` |
| 3 | `release/rc4/offline/SHA256SUMS` | 204 | `73c476812854aba28073aac924f37375aaa5a465c056a40479e3ea1cd7f1629a` |
| 4 | `release/rc4/offline/gm_cms-1.0.0-RC4-linux-amd64/bin/gm_cms` | 19,009,662 | `5e4f3645e2583b74bccd9e2d1a4d76ef5b2072b1cbd2e6493cb65328af49e732` |
| 5 | `release/rc4/offline/gm_cms-1.0.0-RC4-linux-arm64/bin/gm_cms` | 17,367,166 | `2328fb7f036b45b084025ff14f4a9be93cfe62d0cee07d233efd78248cd1b844` |

发布渠道 `docs/artifacts-V1.0.0-RC4.sha256` 的 amd64/arm64 值与上表**完全一致**；连续两次构建产物 `cmp` 相同。
两个架构包内 `frontend/` 均为 74 个文件；`bin/gm_cms` 版本 `1.0.0-RC4 (schema 0009)`。

## 5. 关键实机输出

```text
DB 账号: GRANT SELECT, INSERT, UPDATE, DELETE ON gm_cms_rc4.*（无 DDL）
/install/run -> 201 installed=true

M2 -> RC4: 1.0.0-M2 (0007) -> 1.0.0-RC4 (0009); frontend=74
rollback -> 1.0.0-M2，health status=ok，DB 保持 0009

backup -> /tmp/rc4-backups/gm_cms-backup-20261216-145122.tar.gz
restore -> exit 0; events 12 -> 9
audit-verify -> "valid": true, "headSeq": 9

nginx: index=200, assets=200
kylin-verify (/tmp): PASS 审计链校验通过，EXIT=0
govulncheck: No vulnerabilities found.
build x2: c9f5962c… / f6ae0f4e…（与发布值一致）
keys missing: 拒绝启动，错误信息明确，未重建 keystore
```

## 6. 限制

- systemd 生命周期由 harness 模拟；真实 systemd/麒麟 SELinux 未覆盖。
- arm64 仅静态校验，无 arm 实机。
- 本轮 MariaDB 仅 11.4.14，未重跑 10.11。
- 未执行完整 69 项非阻塞回归；本报告聚焦 9 个阻塞与 6 项重点。

## 7. 发布建议

**可发 RC**。建议在 RC 发布说明中补充 P1-1（升级包目录需 gmcms 可读）与 P1-2（从 tag 构建）两条注意事项；GA 前修复 P1-1、对齐发布分支、补签名与 arm64/10.11 实机回归。
