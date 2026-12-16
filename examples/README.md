# 开发者模板与示例（DX-01 / DX-02 / DX-03）

本目录提供 M2-S3 的模块开发交付物，复制即可接入现有后端，不依赖代码生成器。

```text
examples/
├── README.md                 本文件：接入步骤、契约与演示账号
└── module-template/          可复制模块模板（controller/logic/dao/路由/迁移/OpenAPI/契约测试）
```

可直接编译的示例模块位于
[`backend/internal/modules/example`](../backend/internal/modules/example)：

- `module.go`：模块描述符（权限码、路由、菜单），演示注册约定。
- `service.go`：手机号字段加密、盲索引、脱敏与解密，演示 DATA-01/02/03。
- `module_test.go`：权限码格式、加解密与脱敏回归。

## DX-01 复制模板跑通

```bash
cd backend
cp ../examples/module-template/dao.go.tpl        internal/dao/<module>.go
cp ../examples/module-template/logic.go.tpl      internal/logic/<module>.go
cp ../examples/module-template/logic_test.go.tpl internal/logic/<module>_test.go
cp ../examples/module-template/controller.go.tpl internal/controller/<module>.go
# router.go.tpl / seed.go.tpl / consts.go.tpl / openapi.yaml.tpl 按片段合并
# migration.*.sql.tpl 复制为 migrations/{mysql,sqlite}/00NN_<module>.up.sql
```

全局替换 `__module__` / `__Module__` / `__MODULE__` / `__domain__` 后执行：

```bash
gofmt -w internal migrations
go build ./... && go vet ./... && go test ./...
```

`examples/module-template/README.md` 提供逐文件映射与必须同步修改的位置。

模板已包含：

| 文件 | 用途 |
| --- | --- |
| `module.go.tpl` | 权限码、路由、菜单描述符 |
| `consts.go.tpl` | 权限码与审计动作常量 |
| `controller.go.tpl` | HTTP 入参/响应与 `httpx` 错误封装 |
| `logic.go.tpl` | 业务规则、数据范围、审计事件与纯函数校验 |
| `dao.go.tpl` | 全部 SQL、分页与事务 Querier |
| `router.go.tpl` | 路由注册片段（含 OPS-03 门禁） |
| `seed.go.tpl` | 权限/菜单/角色授权片段 |
| `migration.mysql.sql.tpl` / `migration.sqlite.sql.tpl` | 双方言迁移 |
| `openapi.yaml.tpl` | 契约片段 |
| `logic_test.go.tpl` | 不依赖数据库的校验回归 |

接入后还必须修改：

1. `backend/migrations/runner.go` 的 `currentVersion` 前移一位。
2. `backend/internal/pkg/seed/seed.go` 登记权限、菜单并授权给对应角色。
3. `backend/internal/router/router.go` 用 `rt.secured` / `rt.securedBusiness` 注册路由。
4. `backend/contracts/openapi.yaml` 合并契约片段；`internal/router` 的契约测试会强制路由与契约一致。

## DX-02 示例业务模块

示例模块展示“示例即文档”：

- 敏感字段只存密文与盲索引，列表返回脱敏值；
- 删除/审批等写操作必须写审计；
- 导入复用 SYS-07 失败清单，导出复用 DATA-05 审批与水印；
- 不新增私有 SQL 方言分支，分页统一走 `dialect`。

## DX-03 API 文档与调试

- 契约源：`backend/contracts/openapi.yaml`（M2-S3 全部新增接口已收录）。
- 契约测试：`backend/internal/router` 在 `go test` 时校验 OpenAPI path/method 与路由完全一致；
  新增/删除接口不会“悄悄漂移”。
- 调试：Swagger UI 等外部工具直接加载该 YAML；服务端未内置 UI，避免生产暴露调试台。
- 前端类型：`frontend/src/lib/api/types.ts` 与契约同步维护，契约测试保证服务端不偏离。

## 演示账号（显式命令，非安装默认）

按 PRD DB-06 / AUTHZ-06，安装流程不写入演示账号。登录页的演示快捷方式需要显式初始化：

```bash
cd backend
go run ./cmd/server seed-demo -c manifest/config/config.yaml
# 生产环境默认拒绝，确需演示时加 -force
```

命令会创建/重置 `sysadmin`、`secadmin`、`auditor` 三个账号，口令统一为
`Gm@2026Sec!`，并分别绑定系统管理员、安全管理员、审计员角色。
账号不存在时登录返回 `UNAUTHENTICATED`（401），不会再出现 `INTERNAL_ERROR`。
