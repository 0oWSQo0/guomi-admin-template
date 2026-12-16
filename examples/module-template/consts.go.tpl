// 合并到 backend/internal/pkg/consts/consts.go。
const (
	Perm__Module__RecordList   = "__domain__:record:list"
	Perm__Module__RecordView   = "__domain__:record:view"
	Perm__Module__RecordCreate = "__domain__:record:create"
	Perm__Module__RecordUpdate = "__domain__:record:update"
	Perm__Module__RecordDelete = "__domain__:record:delete"
	Perm__Module__RecordImport = "__domain__:record:import"
	Perm__Module__RecordExport = "__domain__:record:export"
	Perm__Module__RecordApprove = "__domain__:record:approve"
)

// 合并到审计动作常量区。
const (
	Action__Module__RecordCreated  = "__MODULE___RECORD_CREATED"
	Action__Module__RecordUpdated  = "__MODULE___RECORD_UPDATED"
	Action__Module__RecordDeleted  = "__MODULE___RECORD_DELETED"
	Action__Module__RecordApproved = "__MODULE___RECORD_APPROVED"
)
