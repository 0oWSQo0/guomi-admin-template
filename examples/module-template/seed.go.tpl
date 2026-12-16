// 合并到 backend/internal/pkg/seed/seed.go。

// 1) permissions 数组追加：
{"__domain__:record:list", "__module__ 记录查看", "__MODULE__", "api", "查看记录"},
{"__domain__:record:view", "__module__ 记录详情", "__MODULE__", "api", "查看单条记录"},
{"__domain__:record:create", "__module__ 记录新增", "__MODULE__", "api", "新增记录"},
{"__domain__:record:update", "__module__ 记录编辑", "__MODULE__", "api", "编辑记录并记录前后值"},
{"__domain__:record:delete", "__module__ 记录删除", "__MODULE__", "api", "删除记录"},
{"__domain__:record:import", "__module__ 记录导入", "__MODULE__", "api", "CSV 导入并返回失败清单"},
{"__domain__:record:export", "__module__ 记录导出", "__MODULE__", "api", "提交导出申请（复用 DATA-05）"},
{"__domain__:record:approve", "__module__ 记录审批", "__MODULE__", "api", "审批记录（禁止自审）"},

// 2) menus 数组追加（父菜单可按模块调整）：
{"__module__", "__module__ 模块", "/__module__", "", "boxes", "dir", "__module__", "", 80, true},
{"__module__:record", "记录", "/__module__/records", "__module__/records", "list", "menu", "__module__", "__module__", 81, true},

// 3) 在对应内置角色的 Permissions/Menus 中授权（示例为系统管理员）：
"__domain__:record:list", "__domain__:record:view", "__domain__:record:create",
"__domain__:record:update", "__domain__:record:delete", "__domain__:record:import",
"__domain__:record:export",
// Menus: "__module__", "__module__:record"

// 超级管理员由 allPermissionCodes() 自动获得，不需要逐项添加。
