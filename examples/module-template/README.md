# 模块开发模板（DX-01）

模板按“片段”交付：分别复制到后端既有分层中，不需要代码生成器。复制后全局替换：

| 占位符 | 含义 | 示例 |
| --- | --- | --- |
| `__module__` | 小写模块标识 | `contract` |
| `__Module__` | Go 导出标识前缀 | `Contract` |
| `__MODULE__` | 大写常量标识 | `CONTRACT` |
| `__domain__` | 权限码第一段 | `contract` |

## 复制映射

| 模板文件 | 目标文件 |
| --- | --- |
| `dao.go.tpl` | `backend/internal/dao/__module__.go` |
| `logic.go.tpl` | `backend/internal/logic/__module__.go` |
| `logic_test.go.tpl` | `backend/internal/logic/__module___test.go` |
| `controller.go.tpl` | `backend/internal/controller/__module__.go` |
| `module.go.tpl` | `backend/internal/modules/__module__/module.go`（在 `init()` 中调用 `modules.Register`） |
| `router.go.tpl` | 转为 `modules.Route{Handler: ...}` 放进上面的模块描述符；核心 `internal/router` 不需要修改 |
| `seed.go.tpl` | 合并到 `backend/internal/pkg/seed/seed.go` 的权限/菜单/角色授权 |
| `migration.mysql.sql.tpl` | `backend/migrations/mysql/00NN___module__.up.sql` |
| `migration.sqlite.sql.tpl` | `backend/migrations/sqlite/00NN___module__.up.sql` |
| `openapi.yaml.tpl` | 合并到 `backend/contracts/openapi.yaml` |

同时补 down 迁移，并把 `backend/migrations/runner.go` 的 `currentVersion` 前移一位。
`internal/router` 的契约测试会强制 OpenAPI path/method 与路由完全一致。

新增模块只在 `backend/cmd/server/main.go` 增加一次空导入，路由由
`modules.Register` + `rt.Mount(modules.All()...)` 自动挂载，无需改核心路由。

## 复制后校验

```bash
cd backend
gofmt -w internal migrations
go build ./... && go vet ./... && go test ./...
```

`logic_test.go.tpl` 提供不依赖数据库的输入校验测试，复制后即可运行；
数据库回归建议参考 `internal/integration/m2s3_sqlite_test.go` 的写法补一条。

## 约定

- 业务代码不写 SQL，SQL 全部落在 `dao`，分页统一走 `dialect.Paginate`。
- 审计使用 `logic.event/failed` + `l.record`，禁止绕过审计写入。
- 导出必须走 DATA-05 申请/审批/水印；导入必须返回失败清单。
- 菜单与权限码在 `seed` 中登记，前端只按权限码装配。
- 敏感字段只存密文与盲索引，响应返回脱敏值；参考
  `backend/internal/modules/example/service.go`。
