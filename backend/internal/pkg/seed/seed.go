// Package seed installs the minimum production data set: built-in roles,
// permission codes, seed menus and security baseline parameters.
// It is idempotent and contains no demo accounts.
package seed

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/modules"
	"gmcms.local/server/internal/pkg/baseline"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/dialect"
)

type permission struct {
	Code, Name, Module, Type, Description string
}

type menu struct {
	Code, Name, Path, Component, Icon, Type, Module string
	Parent                                          string
	Sort                                            int
	Visible                                         bool
}

var permissions = []permission{
	{"auth:me", "查看本人信息", "AUTH", "api", "登录用户查看自身信息"},
	{"auth:logout", "登出", "AUTH", "api", "注销当前会话"},
	{"auth:password", "修改口令", "AUTH", "api", "修改本人口令"},

	{"system:user:list", "用户列表", "SYS", "api", "查看用户"},
	{"system:user:create", "创建用户", "SYS", "api", "创建用户"},
	{"system:user:update", "编辑用户", "SYS", "api", "编辑用户资料与组织岗位"},
	{"system:user:status", "启停用户", "SYS", "api", "启用、锁定、停用用户"},
	{"system:user:reset-password", "重置口令", "SYS", "api", "管理员重置用户口令"},
	{"system:user:assign-role", "分配角色", "SYS", "api", "为用户授予或回收角色（安全管理员）"},

	{"system:role:list", "角色列表", "SYS", "api", "查看角色"},
	{"system:role:create", "创建角色", "SYS", "api", "创建自定义角色"},
	{"system:role:update", "编辑角色", "SYS", "api", "编辑角色与继承关系"},
	{"system:role:delete", "删除角色", "SYS", "api", "删除自定义角色"},
	{"system:role:grant", "角色授权", "SYS", "api", "授予角色菜单与权限（安全管理员）"},

	{"system:menu:list", "菜单查看", "SYS", "api", "查看种子菜单与模块注册菜单"},
	{"system:dept:list", "组织查看", "SYS", "api", "查看组织架构"},
	{"system:dept:create", "组织创建", "SYS", "api", "创建组织"},
	{"system:dept:update", "组织编辑", "SYS", "api", "调整组织"},
	{"system:dept:delete", "组织删除", "SYS", "api", "删除组织"},
	{"system:position:list", "岗位查看", "SYS", "api", "查看岗位"},
	{"system:position:create", "岗位创建", "SYS", "api", "创建岗位"},
	{"system:position:update", "岗位编辑", "SYS", "api", "编辑岗位"},
	{"system:position:delete", "岗位删除", "SYS", "api", "删除岗位"},
	{"system:session:list", "会话查看", "SYS", "api", "查看在线会话"},
	{"system:session:revoke", "强制下线", "SYS", "api", "吊销指定会话"},
	{"system:config:read", "安全配置查看", "SYS", "api", "查看安全基线参数"},
	{"system:config:update", "安全配置修改", "SYS", "api", "修改安全基线参数（安全管理员）"},
	{"system:license:read", "许可查看", "SYS", "api", "查看许可信息"},
	{"system:license:update", "许可导入", "SYS", "api", "导入许可文件（安全管理员）"},
	{"system:bootstrap:complete", "完成初始化降权", "SYS", "api", "初始超级管理员完成三员配置后强制降权"},
	{"system:user:sensitive", "查看用户完整个人信息", "SYS", "api", "响应中返回未脱敏的手机号与邮箱"},

	{"audit:event:list", "审计检索", "AUDIT", "api", "检索审计事件（审计员）"},
	{"audit:event:read", "审计详情", "AUDIT", "api", "查看审计事件详情（审计员）"},
	{"audit:event:export", "审计导出", "AUDIT", "api", "导出审计样本（审计员）"},
	{"audit:verify", "审计链校验", "AUDIT", "api", "校验审计链完整性（审计员）"},
	{"audit:anchor:list", "审计锚定查看", "AUDIT", "api", "查看批次签名锚定（审计员）"},
	{"audit:archive:list", "审计归档查看", "AUDIT", "api", "查看归档段元数据（审计员）"},
	{"audit:archive:read", "审计归档检索", "AUDIT", "api", "检索已归档审计事件（审计员）"},

	{"crypto:status:read", "密码服务状态", "CRYPTO", "api", "查看密码服务健康与降级状态"},
	{"crypto:alert:list", "密码告警查看", "CRYPTO", "api", "查看密码设备、证书与密钥告警（D-08）"},
	{"crypto:alert:ack", "密码告警确认", "CRYPTO", "api", "确认已受理的密码告警"},
	{"crypto:alert:close", "密码告警关闭", "CRYPTO", "api", "关闭已处置的密码告警"},
	{"crypto:alert:detect", "密码告警检测", "CRYPTO", "api", "手动触发密码设备与证书告警检测（D-16）"},
	{"crypto:key:list", "密钥台账查看", "CRYPTO", "api", "查看密钥版本与状态（不含密钥值）"},
	{"crypto:key:rotate", "密钥轮换", "CRYPTO", "api", "轮换工作密钥或签名密钥"},
	{"crypto:key:archive", "密钥归档", "CRYPTO", "api", "归档历史密钥版本"},
	{"crypto:key:destroy", "密钥销毁", "CRYPTO", "api", "销毁已轮换密钥版本"},
	{"crypto:cert:list", "证书查看", "CRYPTO", "api", "查看签名/加密证书与证书链"},
	{"crypto:cert:create", "证书导入", "CRYPTO", "api", "导入签名或加密证书"},
	{"crypto:cert:revoke", "证书吊销", "CRYPTO", "api", "吊销证书并拒绝握手"},
	{"crypto:cert:renew", "证书续期", "CRYPTO", "api", "更新签名或加密证书材料"},
	{"crypto:key:generate", "密钥生成", "CRYPTO", "api", "生成并激活新的密钥版本"},
	{"crypto:key:approve", "密钥轮换复核", "CRYPTO", "api", "复核他人发起的密钥轮换申请"},
	{"crypto:approval:list", "轮换申请查看", "CRYPTO", "api", "查看密钥轮换申请与复核记录"},

	{"crypto:device:view", "密码设备查看", "CRYPTO", "api", "查看密码设备注册与健康状态"},
	{"crypto:device:list", "密码设备列表", "CRYPTO", "api", "列出密码设备"},
	{"crypto:device:create", "密码设备登记", "CRYPTO", "api", "登记 SDF/PKCS#11 密码设备"},
	{"crypto:device:update", "密码设备编辑", "CRYPTO", "api", "编辑设备连接、配额与版本信息"},
	{"crypto:device:delete", "密码设备删除", "CRYPTO", "api", "删除设备注册（不销毁设备）"},
	{"crypto:device:test", "密码设备连接测试", "CRYPTO", "api", "探测设备端点与连通性"},

	{"data:field:view", "加密字段查看", "DATA", "api", "查看字段加密与盲索引策略"},
	{"data:field:list", "加密字段列表", "DATA", "api", "列出字段加密策略"},
	{"data:field:create", "加密字段新增", "DATA", "api", "声明敏感字段加密策略"},
	{"data:field:update", "加密字段编辑", "DATA", "api", "调整加密、盲索引与脱敏配置"},
	{"data:field:delete", "加密字段删除", "DATA", "api", "删除字段策略声明"},
	{"data:field:validate", "加密字段校验", "DATA", "api", "校验字段策略配置"},
	{"data:masking:view", "脱敏规则查看", "DATA", "api", "查看脱敏规则"},
	{"data:masking:list", "脱敏规则列表", "DATA", "api", "列出脱敏规则"},
	{"data:masking:create", "脱敏规则新增", "DATA", "api", "新增脱敏规则"},
	{"data:masking:update", "脱敏规则编辑", "DATA", "api", "编辑脱敏规则"},
	{"data:masking:delete", "脱敏规则删除", "DATA", "api", "删除自定义脱敏规则"},
	{"data:masking:preview", "脱敏示例校验", "DATA", "api", "对示例值执行脱敏预览"},

	{"system:database:view", "数据库实例查看", "SYS", "api", "查看数据库与方言配置"},
	{"system:database:list", "数据库实例列表", "SYS", "api", "列出数据库实例"},
	{"system:database:create", "数据库实例新增", "SYS", "api", "登记数据库实例"},
	{"system:database:update", "数据库实例编辑", "SYS", "api", "编辑数据库实例"},
	{"system:database:delete", "数据库实例删除", "SYS", "api", "删除数据库实例"},
	{"system:database:test", "数据库连接测试", "SYS", "api", "测试数据库连通性与版本"},
	{"system:database:migration:read", "迁移版本查看", "SYS", "api", "查看数据库迁移版本"},

	{"audit:policy:read", "归档策略查看", "AUDIT", "api", "查看留存与归档策略"},
	{"audit:policy:update", "归档策略更新", "AUDIT", "api", "调整留存天数与归档时间"},
	{"audit:archive:create", "立即归档", "AUDIT", "api", "手动触发审计归档"},
	{"audit:archive:verify", "归档恢复校验", "AUDIT", "api", "校验归档段摘要与链完整性"},

	{"auth:totp:manage", "双因子自助管理", "AUTH", "api", "绑定、解绑与查看本人口令+TOTP"},
	{"auth:totp:policy", "双因子策略配置", "AUTH", "api", "按角色要求启用 TOTP（安全管理员）"},
	{"auth:session:revoke-all", "会话全局吊销", "AUTH", "api", "吊销本人或指定用户全部会话"},

	{"authz:scope:view", "数据范围查看", "AUTHZ", "api", "查看角色与本人的数据权限范围"},
	{"authz:scope:manage", "数据范围配置", "AUTHZ", "api", "配置角色全部/部门/下级/本人/自定义范围"},
	{"authz:relation:view", "授权关系查询", "AUTHZ", "api", "查询角色—权限—菜单—用户授权关系"},
	{"authz:resource:view", "权限资源查看", "AUTHZ", "api", "查看权限资源目录与功能映射"},
	{"authz:decision:check", "授权决策检查", "AUTHZ", "api", "按权限码检查当前主体是否放行"},

	{"account:governance:view", "账户治理查看", "AUTHZ", "api", "查看默认、共享与长期未用账户发现项"},
	{"account:governance:scan", "账户治理扫描", "AUTHZ", "api", "触发默认与共享账户识别扫描"},
	{"account:governance:handle", "账户治理处置", "AUTHZ", "api", "停用、改名、重置口令或标记共享账号"},

	{"compliance:baseline:view", "合规基线查看", "COMP", "api", "查看 64 项基线、M 项与依据"},
	{"compliance:assessment:view", "合规自检查看", "COMP", "api", "查看自检批次、逐项结果与得分"},
	{"compliance:assessment:create", "合规自检创建", "COMP", "api", "发起新的合规自检批次"},
	{"compliance:assessment:update", "合规自检填报", "COMP", "api", "填报逐项 P/A/F/NA 与说明"},
	{"compliance:assessment:complete", "合规自检结论", "COMP", "api", "计算得分、M 项与结论并完成自检"},
	{"compliance:evidence:collect", "证据自动采集", "COMP", "api", "采集配置、密钥、证书、审计等证据"},
	{"compliance:evidence:export", "证据包导出", "COMP", "api", "导出带摘要与签名的证据包"},
	{"compliance:package:verify", "证据包验签", "COMP", "api", "离线校验证据包完整性与签名"},
	{"compliance:na:approve", "N/A 审批", "COMP", "api", "书面审批不适用项（安全管理员）"},

	{"export:request:view", "导出申请查看", "DATA", "api", "查看本人或全部导出申请"},
	{"export:request:create", "导出申请创建", "DATA", "api", "提交带用途说明的导出申请"},
	{"export:request:approve", "导出审批通过", "DATA", "api", "审批他人导出申请（安全管理员）"},
	{"export:request:reject", "导出审批拒绝", "DATA", "api", "拒绝导出申请并记录原因"},
	{"export:request:download", "导出下载", "DATA", "api", "下载已审批且未过期的水印导出文件"},

	{"data:watermark:view", "水印策略查看", "DATA", "api", "查看敏感页面水印范围与参数"},
	{"data:watermark:update", "水印策略配置", "DATA", "api", "按权限码配置强制水印参数"},

	{"system:dict:view", "字典查看", "SYS", "api", "查看系统与业务字典"},
	{"system:dict:create", "字典新增", "SYS", "api", "新增业务字典与字典项"},
	{"system:dict:update", "字典编辑", "SYS", "api", "编辑字典与字典项并记录前后值"},
	{"system:dict:delete", "字典删除", "SYS", "api", "删除自定义字典与字典项"},

	{"system:file:view", "文件查看", "SYS", "api", "查看附件元数据"},
	{"system:file:upload", "文件上传", "SYS", "api", "上传白名单类型附件"},
	{"system:file:download", "文件下载", "SYS", "api", "鉴权下载附件"},
	{"system:file:delete", "文件删除", "SYS", "api", "软删除附件元数据"},

	{"system:import:create", "数据导入", "SYS", "api", "上传 CSV 并生成失败清单"},
	{"system:import:view", "导入历史查看", "SYS", "api", "查看导入任务与失败明细"},

	{"system:layout:view", "布局查看", "SYS", "api", "查看角色默认布局"},
	{"system:layout:update", "布局配置", "SYS", "api", "配置角色默认布局"},
	{"system:layout:reset", "布局强制重置", "SYS", "api", "重置角色默认或用户布局覆盖"},

	{"system:business-init:view", "业务初始化查看", "SYS", "api", "查看业务初始化向导状态"},
	{"system:business-init:update", "业务初始化操作", "SYS", "api", "推进或完成业务初始化向导"},
	{"system:module:view", "模块注册查看", "SYS", "api", "查看已注册业务模块与路由清单（BL-023）"},
}

var menus = []menu{
	{"dashboard", "工作台", "/dashboard", "dashboard/index", "layout-dashboard", "menu", "system", "", 10, true},
	{"system", "系统管理", "/system", "", "settings", "dir", "system", "", 20, true},
	{"system:user", "用户管理", "/system/users", "system/users", "users", "menu", "system", "system", 21, true},
	{"system:role", "角色管理", "/system/roles", "system/roles", "shield", "menu", "system", "system", 22, true},
	{"system:menu", "菜单查看", "/system/menus", "system/menus", "list-tree", "menu", "system", "system", 23, true},
	{"system:dept", "组织架构", "/system/departments", "system/departments", "building", "menu", "system", "system", 24, true},
	{"system:position", "岗位管理", "/system/positions", "system/positions", "briefcase", "menu", "system", "system", 25, true},
	{"system:session", "在线会话", "/system/sessions", "system/sessions", "monitor", "menu", "system", "system", 26, true},
	{"system:config", "安全基线", "/system/config", "system/config", "sliders", "menu", "system", "system", 27, true},
	{"system:license", "许可信息", "/system/license", "system/license", "file-badge", "menu", "system", "system", 28, true},
	{"audit", "审计中心", "/audit", "", "scroll-text", "dir", "audit", "", 30, true},
	{"audit:event", "审计检索", "/audit/events", "audit/events", "search", "menu", "audit", "audit", 31, true},
	{"audit:verify", "链完整性校验", "/audit/verify", "audit/verify", "shield-check", "menu", "audit", "audit", 32, true},
	{"audit:archive", "审计归档", "/audit/archives", "audit/archives", "archive", "menu", "audit", "audit", 33, true},
	{"crypto", "密码服务", "/crypto", "", "key-round", "dir", "crypto", "", 40, true},
	{"crypto:key", "密钥台账", "/crypto/keys", "crypto/keys", "key", "menu", "crypto", "crypto", 41, true},
	{"crypto:cert", "双证书管理", "/crypto/certificates", "crypto/certificates", "file-badge", "menu", "crypto", "crypto", 42, true},
	{"crypto:device", "密码设备", "/crypto/devices", "crypto/devices", "cpu", "menu", "crypto", "crypto", 43, true},
	{"crypto:approval", "轮换复核", "/crypto/approvals", "crypto/approvals", "user-check", "menu", "crypto", "crypto", 44, true},
	{"crypto:alert", "告警处置", "/crypto/alerts", "crypto/alerts", "bell", "menu", "crypto", "crypto", 45, true},
	{"data", "数据安全", "/data", "", "database", "dir", "data", "", 50, true},
	{"data:field", "加密字段", "/data/fields", "data/fields", "lock", "menu", "data", "data", 51, true},
	{"data:masking", "脱敏规则", "/data/masking", "data/masking", "eye-off", "menu", "data", "data", 52, true},
	{"system:database", "数据库与方言", "/system/database", "system/database", "database", "menu", "system", "system", 70, true},
	{"security", "身份与授权", "/security", "", "shield-check", "dir", "system", "", 60, true},
	{"security:totp", "双因子认证", "/security/totp", "security/totp", "key-round", "menu", "system", "security", 61, true},
	{"security:accounts", "账户治理", "/security/accounts", "security/accounts", "users", "menu", "system", "security", 62, true},
	{"security:data-scope", "数据权限", "/security/data-scope", "security/data-scope", "lock", "menu", "system", "security", 63, true},
	{"compliance", "合规自检", "/compliance", "", "file-check", "dir", "compliance", "", 65, true},
	{"compliance:self-check", "基线自检", "/compliance/self-check", "compliance/self-check", "list-checks", "menu", "compliance", "compliance", 66, true},
	{"compliance:evidence", "证据包", "/compliance/evidence", "compliance/evidence", "file-badge", "menu", "compliance", "compliance", 67, true},
	{"security:watermark", "水印策略", "/security/watermark", "security/watermark", "droplets", "menu", "system", "security", 64, true},
	{"system:dictionary", "数据字典", "/system/dictionary", "system/dictionary", "book-open", "menu", "system", "system", 71, true},
	{"system:files", "文件与附件", "/system/files", "system/files", "folder", "menu", "system", "system", 72, true},
	{"system:import-export", "导入导出", "/system/import-export", "system/import-export", "arrow-down-up", "menu", "system", "system", 73, true},
	{"system:layout", "布局下发", "/system/layout", "system/layout", "layout-panel-left", "menu", "system", "system", 74, true},
	{"system:business-init", "业务初始化", "/system/business-init", "system/business-init", "rocket", "menu", "system", "system", 75, true},
	{"profile", "个人中心", "/profile", "profile/index", "user", "menu", "system", "", 90, true},
}

type roleDef struct {
	Code, Name, Description string
	Permissions             []string
	Menus                   []string
}

func allPermissionCodes() []string {
	out := make([]string, 0, len(permissions))
	for _, p := range permissions {
		out = append(out, p.Code)
	}
	return out
}

func allMenuCodes() []string {
	out := make([]string, 0, len(menus))
	for _, m := range menus {
		out = append(out, m.Code)
	}
	return out
}

var roles = []roleDef{
	{
		Code: "super_admin", Name: "初始超级管理员", Description: "仅用于初始化与三员配置，完成后强制降权",
		Permissions: allPermissionCodes(), Menus: allMenuCodes(),
	},
	{
		Code: "sys_admin", Name: "系统管理员", Description: "负责组织、用户、菜单与运行维护，不得授权与查看审计",
		Permissions: []string{
			"auth:me", "auth:logout", "auth:password", "auth:totp:manage", "auth:session:revoke-all",
			"system:user:list", "system:user:create", "system:user:update", "system:user:status", "system:user:reset-password",
			"system:role:list", "system:menu:list",
			"system:dept:list", "system:dept:create", "system:dept:update", "system:dept:delete",
			"system:position:list", "system:position:create", "system:position:update", "system:position:delete",
			"system:session:list", "system:session:revoke",
			"system:config:read", "system:license:read", "system:user:sensitive",
			"system:module:view",
			"crypto:status:read", "crypto:alert:list", "crypto:alert:ack", "crypto:alert:close", "crypto:alert:detect", "crypto:key:list", "crypto:cert:list",
			"crypto:device:view", "crypto:device:list",
			"data:field:view", "data:field:list", "data:masking:view", "data:masking:list",
			"system:database:view", "system:database:list", "system:database:create", "system:database:update",
			"system:database:delete", "system:database:test", "system:database:migration:read",
			"authz:scope:view", "authz:relation:view", "authz:resource:view",
			"account:governance:view", "account:governance:scan", "account:governance:handle",
			"compliance:baseline:view", "compliance:assessment:view",
			"export:request:view", "export:request:create", "export:request:download",
			"data:watermark:view",
			"system:dict:view", "system:dict:create", "system:dict:update", "system:dict:delete",
			"system:file:view", "system:file:upload", "system:file:download", "system:file:delete",
			"system:import:create", "system:import:view",
			"system:layout:view", "system:layout:update",
			"system:business-init:view", "system:business-init:update",
		},
		Menus: []string{"dashboard", "system", "system:user", "system:role", "system:menu", "system:dept", "system:position", "system:session", "system:config", "system:license", "system:database", "system:dictionary", "system:files", "system:import-export", "system:layout", "system:business-init", "crypto", "crypto:key", "crypto:cert", "crypto:device", "crypto:alert", "data", "data:field", "data:masking", "security", "security:totp", "security:accounts", "security:data-scope", "security:watermark", "compliance", "compliance:self-check", "profile"},
	},
	{
		Code: "sec_admin", Name: "安全管理员", Description: "负责角色授权与安全策略，不得查看审计",
		Permissions: []string{
			"auth:me", "auth:logout", "auth:password", "auth:totp:manage", "auth:totp:policy", "auth:session:revoke-all",
			"system:user:list", "system:user:assign-role",
			"system:role:list", "system:role:create", "system:role:update", "system:role:delete", "system:role:grant",
			"system:menu:list", "system:dept:list", "system:position:list",
			"system:config:read", "system:config:update",
			"system:license:read", "system:license:update", "system:module:view",
			"crypto:status:read", "crypto:alert:list", "crypto:alert:ack", "crypto:alert:close", "crypto:alert:detect", "crypto:key:list", "crypto:key:rotate", "crypto:key:archive", "crypto:key:destroy",
			"crypto:cert:list", "crypto:cert:create", "crypto:cert:revoke", "crypto:cert:renew",
			"crypto:key:generate", "crypto:key:approve", "crypto:approval:list",
			"crypto:device:view", "crypto:device:list", "crypto:device:create", "crypto:device:update",
			"crypto:device:delete", "crypto:device:test",
			"data:field:view", "data:field:list", "data:field:create", "data:field:update", "data:field:delete",
			"data:field:validate", "data:masking:view", "data:masking:list", "data:masking:create",
			"data:masking:update", "data:masking:delete", "data:masking:preview",
			"authz:scope:view", "authz:scope:manage", "authz:relation:view", "authz:resource:view", "authz:decision:check",
			"account:governance:view", "account:governance:scan", "account:governance:handle",
			"compliance:baseline:view", "compliance:assessment:view", "compliance:assessment:create",
			"compliance:assessment:update", "compliance:assessment:complete", "compliance:evidence:collect",
			"compliance:evidence:export", "compliance:package:verify", "compliance:na:approve",
			"export:request:view", "export:request:create", "export:request:approve", "export:request:reject", "export:request:download",
			"data:watermark:view", "data:watermark:update",
			"system:dict:view", "system:layout:view", "system:layout:update", "system:layout:reset",
			"system:business-init:view", "system:business-init:update",
		},
		Menus: []string{"dashboard", "system", "system:user", "system:role", "system:menu", "system:dept", "system:position", "system:config", "system:license", "system:layout", "system:business-init", "crypto", "crypto:key", "crypto:cert", "crypto:device", "crypto:approval", "crypto:alert", "data", "data:field", "data:masking", "security", "security:totp", "security:accounts", "security:data-scope", "security:watermark", "compliance", "compliance:self-check", "compliance:evidence", "profile"},
	},
	{
		Code: "aud_admin", Name: "审计员", Description: "只读审计与链校验，不得维护用户与授权",
		Permissions: []string{
			"auth:me", "auth:logout", "auth:password", "auth:totp:manage",
			"audit:event:list", "audit:event:read", "audit:event:export", "audit:verify", "audit:anchor:list",
			"audit:archive:list", "audit:archive:read", "audit:archive:create", "audit:archive:verify",
			"audit:policy:read", "audit:policy:update",
			"authz:relation:view", "authz:resource:view",
			"account:governance:view",
			"crypto:alert:list", "system:module:view",
			"compliance:baseline:view", "compliance:assessment:view", "compliance:evidence:export",
			"compliance:package:verify",
			"export:request:view", "export:request:download",
			"data:watermark:view", "system:dict:view", "system:file:view", "system:file:download",
			"system:business-init:view",
		},
		Menus: []string{"dashboard", "audit", "audit:event", "audit:verify", "audit:archive", "crypto:alert", "compliance", "compliance:self-check", "compliance:evidence", "system:business-init", "profile"},
	},
	{
		Code: "biz_user", Name: "业务用户", Description: "默认业务访问角色",
		Permissions: []string{"auth:me", "auth:logout", "auth:password", "auth:totp:manage", "auth:session:revoke-all"},
		Menus:       []string{"dashboard", "profile"},
	},
}

var configDefaults = []struct {
	Key, Value, Description string
}{
	{"security.password.min_length", "8", "口令最小长度，不得低于 8"},
	{"security.password.expire_days", "90", "口令有效期（天），不得高于 180"},
	{"security.password.history", "5", "不得重复的最近口令数"},
	{"security.login.failure_limit", "5", "连续失败锁定阈值"},
	{"security.login.lock_minutes", "30", "账号锁定时长（分钟）"},
	{"security.session.idle_minutes", "30", "会话空闲超时（分钟），不得高于 60"},
	{"security.session.absolute_hours", "8", "会话绝对有效期（小时）"},
	{"security.session.max_concurrent", "3", "单账号最大并发会话数"},
	{"security.password.allow_plaintext", "false", "是否允许明文口令传输（仅开发）"},
	{"audit.retention_days", "180", "审计在线留存天数，不得低于 180"},
	{"audit.anchor_batch", "100", "审计批次签名锚定间隔"},
	{"crypto.provider", "soft", "密码服务提供者（soft/sdf/pkcs11）"},
	{"crypto.field_encryption", "enabled", "个人信息字段加密开关（强制启用）"},
	{"audit.archive_retention_days", "180", "审计归档保留天数，不得低于 180"},
	{"audit.auto_archive", "true", "是否每日自动归档"},
	{"audit.archive_hour", "2", "每日自动归档小时（0-23）"},
	{"audit.archive_max_batch", "50000", "单次归档最大事件数"},
	{"system.version", "1.0.0-RC6", "产品版本"},
	{"system.bootstrap_completed", "0", "初始超级管理员是否完成降权"},
	{"security.totp.enabled", "true", "双因子 TOTP 能力开关，生产环境三员账号强制启用"},
	{"security.totp.default_required", "true", "三员与新建角色默认要求 TOTP（生产环境强制，开发/测试可关闭）"},
	{"security.totp.challenge_minutes", "5", "口令通过后二次校验挑战有效期（分钟）"},
	{"security.totp.max_attempts", "5", "TOTP 连续失败锁定阈值"},
	{"security.totp.window", "1", "TOTP 允许的时间窗口步数"},
	{"security.governance.long_unused_days", "180", "长期未登录判定天数"},
	{"compliance.baseline_version", "baseline-v1.0", "合规自检基线版本"},
	{"security.export.approval_required", "true", "导出必须经他人审批（四眼原则）"},
	{"security.export.ttl_hours", "24", "已审批导出文件可下载时长（小时）"},
	{"security.watermark.export_fields", "name,account,time,ip,traceId", "导出水印强制字段"},
	{"system.file_scanner", "disabled", "病毒扫描对接状态（disabled 时记录 skipped）"},
	{"system.business_init_completed", "0", "OPS-03 业务初始化向导是否完成"},
}

// Run seeds permissions, menus, roles, mappings and baseline configuration.
// Upsert syntax is supplied by the dialect so the same seed works on MariaDB
// and on the SQLite single-node profile.
func Run(ctx context.Context, db gdb.DB, d dialect.Dialect) error {
	if d == nil {
		d = dialect.MariaDB{}
	}
	now := time.Now().UTC()
	permUpsert := d.UpsertClause([]string{"code"}, []string{"name", "module", "type", "description"})
	for _, p := range permissions {
		if _, err := db.Exec(ctx, `INSERT INTO sys_permission (code, name, module, type, description)
			VALUES (?, ?, ?, ?, ?)`+permUpsert,
			p.Code, p.Name, p.Module, p.Type, p.Description); err != nil {
			return fmt.Errorf("seed permission %s: %w", p.Code, err)
		}
	}
	// BL-023: business modules contribute their permission codes through the
	// registry, so a new module never requires touching this seed list.
	for _, mod := range modules.All() {
		for _, code := range mod.Permissions {
			if _, err := db.Exec(ctx, `INSERT INTO sys_permission (code, name, module, type, description)
				VALUES (?, ?, ?, 'api', ?)`+permUpsert,
				code, mod.Name+"-"+code, strings.ToUpper(mod.ID), "模块 "+mod.ID+" 注册的权限"); err != nil {
				return fmt.Errorf("seed module permission %s: %w", code, err)
			}
		}
	}
	menuUpsert := d.UpsertClause([]string{"code"},
		[]string{"parent_id", "name", "path", "component", "icon", "type", "sort", "visible", "module"})

	menuID := map[string]int64{}
	// Two passes so parents exist before children.
	for pass := 0; pass < 2; pass++ {
		for _, m := range menus {
			if pass == 0 && m.Parent != "" {
				continue
			}
			var parentID int64
			if m.Parent != "" {
				parentID = menuID[m.Parent]
			}
			if _, err := db.Exec(ctx, `INSERT INTO sys_menu (parent_id, code, name, path, component, icon, type, sort, visible, status, module, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`+menuUpsert,
				parentID, m.Code, m.Name, m.Path, m.Component, m.Icon, m.Type, m.Sort, m.Visible, m.Module, now); err != nil {
				return fmt.Errorf("seed menu %s: %w", m.Code, err)
			}
			if menuID[m.Code] == 0 {
				v, err := db.GetValue(ctx, "SELECT id FROM sys_menu WHERE code = ?", m.Code)
				if err != nil {
					return err
				}
				menuID[m.Code] = v.Int64()
			}
		}
	}

	roleID := map[string]int64{}
	roleUpsert := d.UpsertClause([]string{"code"}, []string{"name", "description", "builtin"})
	for _, r := range roles {
		if _, err := db.Exec(ctx, `INSERT INTO sys_role (parent_id, code, name, description, builtin, status, created_at, updated_at)
			VALUES (0, ?, ?, ?, 1, 'active', ?, ?)`+roleUpsert,
			r.Code, r.Name, r.Description, now, now); err != nil {
			return fmt.Errorf("seed role %s: %w", r.Code, err)
		}
		v, err := db.GetValue(ctx, "SELECT id FROM sys_role WHERE code = ?", r.Code)
		if err != nil {
			return err
		}
		roleID[r.Code] = v.Int64()
	}

	permID := map[string]int64{}
	rows, err := db.GetAll(ctx, "SELECT id, code FROM sys_permission")
	if err != nil {
		return err
	}
	for _, row := range rows {
		permID[row["code"].String()] = row["id"].Int64()
	}

	for _, r := range roles {
		rid := roleID[r.Code]
		if _, err := db.Exec(ctx, "DELETE FROM sys_role_permission WHERE role_id = ?", rid); err != nil {
			return err
		}
		for _, code := range r.Permissions {
			pid, ok := permID[code]
			if !ok {
				return fmt.Errorf("role %s references unknown permission %s", r.Code, code)
			}
			if _, err := db.Exec(ctx, "INSERT INTO sys_role_permission (role_id, permission_id) VALUES (?, ?)", rid, pid); err != nil {
				return err
			}
		}
		if _, err := db.Exec(ctx, "DELETE FROM sys_role_menu WHERE role_id = ?", rid); err != nil {
			return err
		}
		for _, code := range r.Menus {
			mid, ok := menuID[code]
			if !ok {
				return fmt.Errorf("role %s references unknown menu %s", r.Code, code)
			}
			if _, err := db.Exec(ctx, "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)", rid, mid); err != nil {
				return err
			}
		}
	}

	// Secure-by-default row scope: administrator roles are explicitly "all";
	// business users only see themselves. Existing administrator tuning is kept.
	dataScopes := []struct {
		Code, Scope string
	}{
		{consts.RoleSuperAdmin, "all"},
		{consts.RoleSysAdmin, "all"},
		{consts.RoleSecAdmin, "all"},
		{consts.RoleAudAdmin, "all"},
		{consts.RoleBizUser, "self"},
	}
	for _, ds := range dataScopes {
		rid := roleID[ds.Code]
		if rid == 0 {
			continue
		}
		exists, err := db.GetValue(ctx, "SELECT COUNT(*) FROM sys_role_data_scope WHERE role_id = ?", rid)
		if err != nil {
			return err
		}
		if exists.Int() > 0 {
			continue
		}
		if _, err := db.Exec(ctx, `INSERT INTO sys_role_data_scope (role_id, scope, custom_dept_ids, updated_by, updated_at)
			VALUES (?, ?, '', 'seed', ?)`, rid, ds.Scope, now); err != nil {
			return fmt.Errorf("seed data scope %s: %w", ds.Code, err)
		}
	}

	configUpsert := d.UpsertClause([]string{"config_key"}, []string{"description"})
	for _, c := range configDefaults {
		if _, err := db.Exec(ctx, `INSERT INTO sys_config (config_key, config_value, description, updated_by)
			VALUES (?, ?, ?, 'seed')`+configUpsert,
			c.Key, c.Value, c.Description); err != nil {
			return fmt.Errorf("seed config %s: %w", c.Key, err)
		}
	}

	// Minimal organization root and one position, no demo users.
	type builtinMask struct {
		Name, Target, Before, After string
	}
	builtinMasks := []builtinMask{
		{"姓名脱敏", "name", "张三", "张*"},
		{"手机号脱敏", "phone", "13800138000", "138****8000"},
		{"身份证脱敏", "idcard", "110101199001011234", "110101********1234"},
		{"银行卡脱敏", "bankcard", "6222021234567890", "************7890"},
		{"地址脱敏", "address", "北京市海淀区中关村大街1号", "北京市海淀区***"},
	}
	maskUpsert := d.UpsertClause([]string{"name"},
		[]string{"target", "pattern", "mask_expr", "example_before", "example_after", "applies_to_roles", "mode", "builtin", "enabled"})
	for _, m := range builtinMasks {
		if _, err := db.Exec(ctx, `INSERT INTO sys_data_masking_rule
			(name, target, pattern, mask_expr, example_before, example_after, applies_to_roles, mode, builtin, enabled, updated_by, created_at, updated_at)
			VALUES (?, ?, '', '', ?, ?, '[]', 'server', 1, 1, 'seed', ?, ?)`+maskUpsert,
			m.Name, m.Target, m.Before, m.After, now, now); err != nil {
			return fmt.Errorf("seed masking rule %s: %w", m.Name, err)
		}
	}
	itemUpsert := d.UpsertClause([]string{"id"},
		[]string{"category", "title", "requirement", "evidence_method", "mandatory", "weight", "baseline_version", "sort"})
	for _, it := range baseline.Items() {
		if _, err := db.Exec(ctx, `INSERT INTO sys_compliance_item
			(id, category, title, requirement, evidence_method, mandatory, weight, baseline_version, sort)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`+itemUpsert,
			it.ID, it.Category, it.Title, it.Requirement, it.EvidenceMethod,
			d.Boolean(it.Mandatory), it.Weight, baseline.Version, it.ID); err != nil {
			return fmt.Errorf("seed compliance item %d: %w", it.ID, err)
		}
	}
	deptUpsert := d.UpsertClause([]string{"code"}, []string{"name"})
	if _, err := db.Exec(ctx, `INSERT INTO sys_department (parent_id, name, code, path, leader, sort, status, created_at, updated_at)
		VALUES (0, '总部', 'HQ', '/1', '', 1, 'active', ?, ?)`+deptUpsert, now, now); err != nil {
		return err
	}
	deptID, err := db.GetValue(ctx, "SELECT id FROM sys_department WHERE code = 'HQ'")
	if err != nil {
		return err
	}
	posUpsert := d.UpsertClause([]string{"code"}, []string{"name"})
	if _, err := db.Exec(ctx, `INSERT INTO sys_position (dept_id, name, code, sort, status, created_at, updated_at)
		VALUES (?, '管理员', 'ADMIN', 1, 'active', ?, ?)`+posUpsert, deptID.Int64(), now, now); err != nil {
		return err
	}

	// P-01: mandatory watermark scopes (sensitive pages only). Existing rows are
	// never overwritten so administrator tuning survives re-seeding.
	watermarkScopes := []string{
		"system:user:list", "system:dept:list", "system:role:list",
		"audit:event:list", "crypto:key:list", "crypto:cert:list",
		"export:request:view", "compliance:evidence:export",
	}
	for _, code := range watermarkScopes {
		if _, ok := permID[code]; !ok {
			return fmt.Errorf("watermark policy references unknown permission %s", code)
		}
		exists, err := db.GetValue(ctx, "SELECT COUNT(*) FROM sys_watermark_policy WHERE permission_code = ?", code)
		if err != nil {
			return err
		}
		if exists.Int() > 0 {
			continue
		}
		if _, err := db.Exec(ctx, `INSERT INTO sys_watermark_policy
			(permission_code, enabled, opacity, rotate, fields, include_export, updated_by, updated_at)
			VALUES (?, 1, 12, -22, 'name,account,time', 1, 'seed', ?)`, code, now); err != nil {
			return fmt.Errorf("seed watermark %s: %w", code, err)
		}
	}

	// SYS-03: built-in dictionaries (no demo accounts).
	type dictSeed struct {
		Code, Name, Category, Description string
		Items                             [][2]string
	}
	dictSeeds := []dictSeed{
		{"user_status", "用户状态", "system", "账号生命周期状态",
			[][2]string{{"启用", "active"}, {"锁定", "locked"}, {"停用", "disabled"}, {"待激活", "pending"}}},
		{"export_status", "导出状态", "system", "导出申请流转状态",
			[][2]string{{"待审批", "pending"}, {"已通过", "approved"}, {"已拒绝", "rejected"}, {"已下载", "downloaded"}, {"已过期", "expired"}}},
		{"account_issue_type", "账户治理问题类型", "security", "默认与共享账户识别类型",
			[][2]string{{"默认口令", "default_password"}, {"共享账户", "shared_account"}, {"长期未用", "long_unused"}}},
	}
	for _, ds := range dictSeeds {
		var dictID int64
		v, err := db.GetValue(ctx, "SELECT id FROM sys_dictionary WHERE code = ?", ds.Code)
		if err != nil {
			return err
		}
		if v.Int64() == 0 {
			res, err := db.Exec(ctx, `INSERT INTO sys_dictionary (code, name, category, description, status, builtin, created_by, created_at, updated_at)
				VALUES (?, ?, ?, ?, 'active', 1, 'seed', ?, ?)`, ds.Code, ds.Name, ds.Category, ds.Description, now, now)
			if err != nil {
				return fmt.Errorf("seed dictionary %s: %w", ds.Code, err)
			}
			dictID, err = res.LastInsertId()
			if err != nil {
				return err
			}
		} else {
			dictID = v.Int64()
		}
		for i, item := range ds.Items {
			existing, err := db.GetValue(ctx, "SELECT COUNT(*) FROM sys_dictionary_item WHERE dict_id = ? AND value = ?", dictID, item[1])
			if err != nil {
				return err
			}
			if existing.Int() > 0 {
				continue
			}
			if _, err := db.Exec(ctx, `INSERT INTO sys_dictionary_item (dict_id, label, value, sort, status, extra, created_at, updated_at)
				VALUES (?, ?, ?, ?, 'active', '', ?, ?)`,
				dictID, item[0], item[1], i+1, now, now); err != nil {
				return fmt.Errorf("seed dictionary item %s/%s: %w", ds.Code, item[1], err)
			}
		}
	}

	// OPS-03: the business initialisation wizard starts pending after seeding.
	initCount, err := db.GetValue(ctx, "SELECT COUNT(*) FROM sys_business_init")
	if err != nil {
		return err
	}
	if initCount.Int() == 0 {
		steps := `[{"key":"organization","title":"组织架构与岗位确认","status":"pending"},` +
			`{"key":"three_admins","title":"三员账号启用与职责确认","status":"pending"},` +
			`{"key":"crypto","title":"证书与密码设备配置","status":"pending"},` +
			`{"key":"policy","title":"安全策略与许可确认","status":"pending"},` +
			`{"key":"review","title":"管理员复核并完成","status":"pending"}]`
		if _, err := db.Exec(ctx, `INSERT INTO sys_business_init (id, status, current_step, steps, completed_at, updated_by, updated_at)
			VALUES (1, 'pending', 'organization', ?, NULL, 'seed', ?)`, steps, now); err != nil {
			return fmt.Errorf("seed business init: %w", err)
		}
	}
	return nil
}
