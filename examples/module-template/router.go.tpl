// 合并到 backend/internal/router/router.go 的 register()。
// 先跑通列表与创建；其余路由按 controller/logic 补齐后用相同方式注册。
rt.secured("GET", "/api/v1/__module__/records", consts.Perm__Module__RecordList, h.List__Module__Records)
rt.securedBusiness("POST", "/api/v1/__module__/records", consts.Perm__Module__RecordCreate, h.Create__Module__Record)

// TODO: 详情/编辑/删除/审批/导入/导出
// rt.secured("GET", "/api/v1/__module__/records/{id}", consts.Perm__Module__RecordView, h.Get__Module__Record)
// rt.securedBusiness("PUT", "/api/v1/__module__/records/{id}", consts.Perm__Module__RecordUpdate, h.Update__Module__Record)
// rt.securedBusiness("DELETE", "/api/v1/__module__/records/{id}", consts.Perm__Module__RecordDelete, h.Delete__Module__Record)
// rt.securedBusiness("POST", "/api/v1/__module__/records/{id}/approve", consts.Perm__Module__RecordApprove, h.Approve__Module__Record)
// rt.securedBusiness("POST", "/api/v1/__module__/records/imports", consts.Perm__Module__RecordImport, h.Import__Module__Records)
// rt.securedBusiness("GET", "/api/v1/__module__/records/export", consts.Perm__Module__RecordExport, h.Export__Module__Records)
