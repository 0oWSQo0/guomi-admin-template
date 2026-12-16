# guomi-admin-template V1.0 RC 复测报告（N-01，907890b）

- 复测对象：`origin/main` `907890b`（fix(config): 拆分可信代理默认值并在升级时合并既有配置）
- 复测日期：2026-12-16
- 复测方式：独立目录构建（`/tmp/gmrc3`）→ 四种配置场景启动实测 → `config-migrate` 合并实测 → `go test ./...` 回归
- 约束：未修改代码、未提交、未推送；测试文件与运行数据均位于 `/tmp/gmrc3-test`

---

## 一、结论

**N-01 已修复，四种配置场景均可正常启动；`config-migrate` 行为符合预期。**

**安全侧：可以放行 RC。** 上一轮 d6725ab 的安全修复（三员互斥、跨员停用、CLI 轮换、审计外锚定、上传魔数、盲索引重建、fail-closed、TOTP、install 状态等）在 907890b 中仍然存在，`go test ./...` 全部通过，本轮未发现新增安全阻断项。

仍建议随发布说明书面接受/落实以下残余风险与部署条件（均非代码阻断）：
1. 上传 AV 仍未接入，生产必须配置 `storage.scanCommand`；
2. 审计外部锚定文件位于本机数据目录，删除后会静默重新播种，建议 WORM/远端锚定并告警；
3. fail-closed 下“触发审计故障的那一次变更”业务已落库但未留痕；
4. RC1 期间创建的历史违规角色不会被升级自动清理，建议启动/升级时扫描隔离；
5. `install.json`（0600）仍明文保存 DSN、`root.key`（0600）仍为明文密钥材料。

---

## 二、四种启动场景实测

构建版本：`1.0.0-RC3`。每场景启动后访问 `/healthz`，通过后立即停止。

| 场景 | 配置内容 | 结果 |
|---|---|---|
| 空配置 | 0 字节 `empty.yaml`，仅设置 `GM_ADMIN_PASSWORD`（其余全默认：`:8080`、dev、MySQL、默认目录） | **启动成功** `{"status":"ok","installed":false,"version":"1.0.0-RC3"}` |
| 空配置 + SQLite 引导 | 空文件 + env 指定 sqlite/数据目录/端口 | **启动成功** `{"status":"ok","installed":true}` |
| 出厂模板 | `manifest/config/config.yaml`（含 `trustedProxies` YAML 列表） | **启动成功** `{"status":"ok","installed":true}` |
| RC1 旧配置 | 无 `server.trustedProxies` 键，含自定义端口/库名/debug 日志 | **启动成功** `{"status":"ok","installed":true}` |
| 逗号分隔可信代理 | `trustedProxies: "127.0.0.1/32,::1/128"` 单行标量 | **启动成功** `{"status":"ok","installed":true}` |

实现核对：`internal/pkg/config/config.go:160-169` 的 `getList` 已同时支持 YAML 序列和逗号分隔标量，默认值 `"127.0.0.1/32,::1/128"` 会被正确拆分，不再出现上一轮的 `包含非法 CIDR` 启动错误。

---

## 三、`config-migrate` 实测

以 RC1 旧配置（自定义 `address=127.0.0.1:18573`、`database.name=/tmp/gmrc3-test/s3.db`、`log.level=debug`、首行中文注释）为对象，模板使用 `manifest/config/config.yaml`（打包时由 `build-offline.sh` 复制为 `config.example.yaml`）。

| 用例 | 结果 |
|---|---|
| `--dry-run` | 输出 33 个待新增键（`server.trustedProxies`、`server.tls.*`、`security.*`、`crypto.*`、`audit.*` 等）；文件 MD5 不变，未写入 |
| 实际合并 | `已合并 33 个新增配置项` |
| 既有值保留 | `address`、`database.name`、`log.level=debug`、首行注释全部保留 |
| 新键补齐 | `server.trustedProxies` 以 YAML 列表写入（`127.0.0.1/32`、`::1/128`），并补齐 `cookieSecure`、`installAllowPublic` 等 |
| 文件权限 | 合并后为 `-rw-------`（0600） |
| 幂等性 | 第二次执行返回“配置已包含模板全部配置项，未修改” |
| 合并后启动 | 使用合并后的配置启动成功：`{"status":"ok","version":"1.0.0-RC3"}` |

说明：源码树中默认模板路径 `manifest/config/config.example.yaml` 由 `deploy/build-offline.sh` 生成；`deploy/upgrade.sh:82-95` 在升级时显式传入 `--template` 并先备份原配置，合并失败会自动恢复原配置并回退二进制，流程正确。

---

## 四、安全回归确认

- `go test ./...` 全部通过（含 RC2 安全集成用例、TOTP prod 单测）；
- 上一轮关键修复点仍在代码中：
  - 全量权限拒绝/授予者权限上限：`internal/logic/role.go:276-296`
  - 与角色 code 无关的三员职责互斥：`internal/logic/role.go:362-382`
  - 跨三员停用拦截：`internal/logic/user.go:412`
  - 审计外部锚定回滚检测：`internal/pkg/audit/store.go:488`
  - 上传魔数/主动内容校验：`internal/logic/m2s3_file.go:66`
  - 盲索引轮换自动回填：`internal/logic/crypto.go:152`
- 本轮 907890b 未改动鉴权、审计、加密等安全核心逻辑，未引入回归。

---

## 五、放行建议

1. **安全侧可放行 RC**：无未闭环的安全阻断项；N-01 已关闭。
2. 发布前/发布说明中落实：
   - 生产部署必须配置 AV 扫描命令，否则上传项按“未接入 AV”风险接受；
   - 审计锚定文件纳入只追加/远端保护，并监控缺失；
   - 升级后执行一次角色权限合规扫描（历史全权角色）；
   - 明确 `install.json`/`root.key` 仅 0600 保护的残余风险；
   - 升级流程使用 `upgrade.sh`（内含 config-migrate 与失败回滚），避免直接替换二进制。
3. 建议下一轮仅做发布回归：空配置/旧配置启动、config-migrate 幂等、R-01 三条拒绝用例、审计回滚检测。

---

## 六、声明

- 未修改仓库源码，未提交、未推送；
- 所有测试实例已停止，配置、数据库、密钥与日志均位于 `/tmp/gmrc3-test`。
