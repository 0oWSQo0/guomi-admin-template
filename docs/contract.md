# OpenAPI 契约与生成物

- 契约文件：`backend/contracts/openapi.yaml`
- 生成器：`go run ./cmd/gencontract`
- 生成物：`frontend/src/lib/api/contract.generated.ts`
- 当前 schema 数：181（V1.0.1 起；D-15 合并时为 175）

## 1. 约定

1. 所有接口的 `requestBody` 必须使用 `$ref`，禁止内联 object schema；
2. 修改 `openapi.yaml` 后必须重新生成契约并提交生成物；
3. CI/发布前再次执行生成器，工作区应无 diff（生成物零漂移）；
4. 未被任何操作引用的 schema 不直接删除，先标注并评估对外导出影响。

## 2. 保留（`x-reserved`）schema

以下 10 个 schema 当前未被 `paths` 直接引用，已在 `openapi.yaml` 中标注
`x-reserved: true` 与说明。保留原因是它们已进入生成的 TypeScript DTO，
直接删除会破坏既有导入或下游类型引用；V1.0.3 仅做标注，不删除。

| schema | 用途/保留原因 | 后续计划 |
| --- | --- | --- |
| `AuditQuery` | 审计查询条件，历史页面与导出使用 | V1.1 评估并入实际查询接口或迁移为前端本地类型 |
| `AuditQueryFilters` | 审计过滤条件集合，与 `AuditQuery` 配套 | V1.1 同上，随审计查询接口收敛 |
| `ComplianceControlItem` | 合规基线控制项，报告/清单页面使用 | V1.1 接入合规明细接口后转为正式响应 DTO |
| `ComplianceItemList` | 合规控制项列表包装 | V1.1 与 `ComplianceControlItem` 一并收敛 |
| `ContractInfoV1` | 契约版本/兼容性信息，版本展示预留 | V1.1 接入 `/api/v1/version` 扩展字段或移除 |
| `CryptoHealth` | 密码服务健康信息，前端仪表盘使用 | V1.1 接入密码健康接口响应 |
| `DatabaseInput` | 安装向导数据库连接输入 | V1.1 安装接口显式引用或改为前端表单类型 |
| `Error` | 通用错误响应，前端错误处理引用 | V1.1 统一错误响应 `$ref` 后转为正式引用 |
| `ErrorDetail` | 错误明细，与 `Error` 配套 | V1.1 同上 |
| `UserInput` | 用户创建/编辑输入，前端表单使用 | V1.1 用户接口显式引用或迁移为表单类型 |

## 3. 清理计划（V1.1）

1. 逐个确认前端/下游是否实际导入上述 DTO；
2. 能接入接口的转为正式 `$ref`，仅前端使用的迁移到前端本地类型；
3. 对确认无引用的 schema 增加一个版本的 deprecation 说明后再删除；
4. 删除时同步更新生成物、前端导入与契约测试，保持生成器零漂移。

在此之前，`x-reserved` schema 必须保留，不得以“未引用”为由直接删除。
