# 依赖准入卡（V1.0.0-RC5）

对应 Backlog：**BL-012 DX-05 建立依赖准入与复用审查**（验收：新增依赖均有准入卡；无重复造轮子）。
本文件是后端依赖的唯一准入清单，新增或升级依赖必须先更新本卡并通过评审。M2-S1 新增 SQLite 纯 Go 驱动相关条目。

## 准入结论

| 依赖 | 版本 | 用途 | 许可证 | 结论 | 复用说明 |
| --- | --- | --- | --- | --- | --- |
| Go 工具链 | 1.26.12（模块 `go 1.26.0`） | 编译与运行 | BSD-3-Clause | 准入 | 标准工具链，静态编译，无 CGO；固定补丁版本以消除标准库漏洞 |
| github.com/gogf/gf/v2 | v2.9.6 | 配置（gcfg）、数据库访问（gdb） | MIT | 准入 | PRD 指定 GoFrame；不引入第二套 ORM/配置库 |
| github.com/gogf/gf/contrib/drivers/mysql/v2 | v2.9.6 | gdb 的 MariaDB/MySQL 驱动适配 | MIT | 准入 | 与 GoFrame 主版本严格对齐 |
| github.com/go-sql-driver/mysql | v1.7.1 | 驱动底座、DSN 安全拼装（`mysql.Config`） | MPL-2.0 | 准入 | 仅用于 DSN 构造；业务 SQL 全部参数化 |
| github.com/emmansun/gmsm | v0.41.1 | SM2 / SM3 / SM4 国密算法 | MIT | 准入 | 国密算法唯一实现；禁止在业务层另引算法库；已修复 GO-2026-4694 |
| golang.org/x/crypto | v0.60.0 | PBKDF2（口令派生） | BSD-3-Clause | 准入 | 仅使用 `pbkdf2` 子包；哈希原语为 SM3 |
| golang.org/x/net | v0.64.0 | HTTP/2 等间接依赖 | BSD-3-Clause | 准入（间接） | 由 GoFrame/OTel 引入，随安全升级更新 |
| golang.org/x/time | v0.12.0 | 进程内令牌桶限流 | BSD-3-Clause | 准入 | 单节点限流足够；集群化在 M2 评估 Redis |
| go.opentelemetry.io/otel 及 sdk/trace/metric/log | v1.47.0 | 追踪与资源初始化（间接） | Apache-2.0 | 准入（间接） | 由 GoFrame 引入；已修复多项 OTel 安全通告 |
| gopkg.in/yaml.v3 | v3.0.1 | OpenAPI 契约一致性测试解析 | MIT/Apache-2.0 | 准入（仅测试） | 不进入运行时二进制逻辑 |
| github.com/gogf/gf/contrib/drivers/sqlite/v2 | v2.9.6 | gdb 的 SQLite 方言驱动（单机/边缘/演示） | MIT | 准入（DB-02） | 与 GoFrame 主版本严格对齐；开发/测试/生产仍统一 MariaDB |
| github.com/glebarez/go-sqlite | v1.21.2 | 纯 Go SQLite 驱动，避免 cgo | MIT | 准入（间接） | 由 GoFrame sqlite 驱动引入，禁止业务直接引用 |
| modernc.org/sqlite / libc / memory 等 | v1.23.1 等 | 纯 Go SQLite 运行时（间接） | BSD-3-Clause | 准入（间接） | 仅随 sqlite 驱动进入，静态编译 |

## 明确不引入

| 能力 | 决定 | 原因 |
| --- | --- | --- |
| JWT 库 | 不引入 | 会话使用服务端不透明令牌 + SM3 摘要存储，可即时吊销，避免 JWT 撤销难题 |
| Redis / 分布式缓存 | M1 不引入 | 单节点部署；限流与封禁为进程内实现，降级路径已在代码注释说明 |
| HSM / SDF / PKCS#11 厂商 SDK | 暂未引入 | M2-S1 已冻结 SDF（GM/T 0018）与 PKCS#11 适配接口；厂商与数量待启动会决策，设备到场后仅注册适配器，不新增业务依赖；开发/测试使用内置模拟设备 |
| 硬件密码设备 | 暂未接入 | 生产模式仍拒绝软件 Provider；真机联调与压测为未关闭的真机验证缺口 |
| 其他国密库（如 tjfoc/gmsm） | 不引入 | 避免重复造轮子与算法实现分叉 |
| 前端 UI 依赖 | 不在本次后端范围 | M1 前端由独立任务交付 |

## 安全与合规审查要点

1. **算法集中**：SM2/SM3/SM4 仅出现在 `internal/pkg/cryptosvc`，业务代码只调用语义接口，静态检查可验证。
2. **密钥分层**：`root.key`(0600) → KEK → 用途隔离 DEK；密钥文件目录 0700，禁止入库、禁止日志输出。M2 起密钥版本化，`sys_crypto_key` 仅存元数据，任何接口不返回密钥值。
3. **生产限制**：`server.env=prod` 且 `crypto.provider=soft` 时进程拒绝启动（`CRYPTO_SOFT_FORBIDDEN`）。
4. **供应链**：全部依赖版本写入 `go.mod`/`go.sum`，构建使用 `-trimpath`、`CGO_ENABLED=0`；离线包内提供二进制 SHA256。SQLite 驱动为纯 Go 实现，`CGO_ENABLED=0` 仍成立。
5. **升级门禁**：升级任一依赖需提交本卡变更 + `go mod verify` + `go test ./...` + 集成测试结果；涉及密码学依赖须额外评审算法参数与侧信道风险。
6. **漏洞扫描**：发布前执行 `govulncheck ./...` 并留存报告；V1.0.0-RC5 已达到 0 个可达漏洞，详见 `docs/vulnerability-assessment-V1.0.0-RC5.md`。

## 维护

- 责任人：后端负责人（本卡随代码评审更新）。
- 复核周期：每个 M 迭代结束；出现高危漏洞通告时立即复核。
