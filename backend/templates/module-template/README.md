# 模块开发模板（DX-01）

复制本目录到 `backend/internal/modules/<module>`，把文件名中的 `.tpl` 去掉，
并全局替换：

| 占位符 | 含义 | 示例 |
| --- | --- | --- |
| `__module__` | 小写模块包名 | `contract` |
| `__MODULE__` | 大写模块标识 | `CONTRACT` |
| `__domain__` | 权限码第一段 | `contract` |

需要同步修改的位置：

1. `migrations/{mysql,sqlite}/00NN___module__.up.sql`（同时补 down 脚本，
   并把 `migrations/runner.go` 的 `currentVersion` 前移一位）。
2. `internal/pkg/seed/seed.go`：权限、菜单与角色授权只加在对应角色上；
   超级管理员通过 `allPermissionCodes()` 自动获得。
3. `internal/router/router.go`：使用 `rt.secured` / `rt.securedBusiness`
   注册路由；写操作一律带权限码。
4. `contracts/openapi.yaml`：新增 path 与 schema；`internal/router/contract_test.go`
   会强制契约与路由完全一致。
5. `internal/modules/example/` 是可直接编译的示例，`service.go` 演示
   字段加密、盲索引与脱敏，其余能力复用 DATA-05/SYS-07 现有服务。

约定：

- 业务代码不写 SQL，SQL 全部落在 `dao`；不直接操作 `cryptosvc` 之外的算法。
- 审计使用 `logic.event/failed` + `l.record`，禁止绕过审计写入。
- 导出必须走 `DATA-05` 申请/审批/水印；导入必须返回失败清单。
- 菜单与权限码在 `seed` 中登记，前端只按权限码装配。

模板中的 `__module__` 文件覆盖 controller / logic / dao / 路由 / 迁移 /
OpenAPI / 契约测试，复制后先跑 `go build ./... && go test ./...`。
