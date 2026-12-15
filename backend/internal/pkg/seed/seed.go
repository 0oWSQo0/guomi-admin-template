// Package seed installs the minimum production data set: built-in roles,
// permission codes, seed menus and security baseline parameters.
// It is idempotent and contains no demo accounts.
package seed

import (
	"context"
	"fmt"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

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
	{"crypto:key:list", "密钥台账查看", "CRYPTO", "api", "查看密钥版本与状态（不含密钥值）"},
	{"crypto:key:rotate", "密钥轮换", "CRYPTO", "api", "轮换工作密钥或签名密钥"},
	{"crypto:key:archive", "密钥归档", "CRYPTO", "api", "归档历史密钥版本"},
	{"crypto:key:destroy", "密钥销毁", "CRYPTO", "api", "销毁已轮换密钥版本"},
	{"crypto:cert:list", "证书查看", "CRYPTO", "api", "查看签名/加密证书与证书链"},
	{"crypto:cert:create", "证书导入", "CRYPTO", "api", "导入签名或加密证书"},
	{"crypto:cert:revoke", "证书吊销", "CRYPTO", "api", "吊销证书并拒绝握手"},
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
			"auth:me", "auth:logout", "auth:password",
			"system:user:list", "system:user:create", "system:user:update", "system:user:status", "system:user:reset-password",
			"system:role:list", "system:menu:list",
			"system:dept:list", "system:dept:create", "system:dept:update", "system:dept:delete",
			"system:position:list", "system:position:create", "system:position:update", "system:position:delete",
			"system:session:list", "system:session:revoke",
			"system:config:read", "system:license:read", "system:user:sensitive",
			"crypto:status:read", "crypto:key:list", "crypto:cert:list",
		},
		Menus: []string{"dashboard", "system", "system:user", "system:role", "system:menu", "system:dept", "system:position", "system:session", "system:config", "system:license", "crypto", "crypto:key", "crypto:cert", "profile"},
	},
	{
		Code: "sec_admin", Name: "安全管理员", Description: "负责角色授权与安全策略，不得查看审计",
		Permissions: []string{
			"auth:me", "auth:logout", "auth:password",
			"system:user:list", "system:user:assign-role",
			"system:role:list", "system:role:create", "system:role:update", "system:role:delete", "system:role:grant",
			"system:menu:list", "system:dept:list", "system:position:list",
			"system:config:read", "system:config:update",
			"system:license:read", "system:license:update",
			"crypto:status:read", "crypto:key:list", "crypto:key:rotate", "crypto:key:archive", "crypto:key:destroy",
			"crypto:cert:list", "crypto:cert:create", "crypto:cert:revoke",
		},
		Menus: []string{"dashboard", "system", "system:user", "system:role", "system:menu", "system:dept", "system:position", "system:config", "system:license", "crypto", "crypto:key", "crypto:cert", "profile"},
	},
	{
		Code: "aud_admin", Name: "审计员", Description: "只读审计与链校验，不得维护用户与授权",
		Permissions: []string{
			"auth:me", "auth:logout", "auth:password",
			"audit:event:list", "audit:event:read", "audit:event:export", "audit:verify", "audit:anchor:list",
			"audit:archive:list", "audit:archive:read",
		},
		Menus: []string{"dashboard", "audit", "audit:event", "audit:verify", "audit:archive", "profile"},
	},
	{
		Code: "biz_user", Name: "业务用户", Description: "默认业务访问角色",
		Permissions: []string{"auth:me", "auth:logout", "auth:password"},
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
	{"system.version", "1.0.0-M2", "产品版本"},
	{"system.bootstrap_completed", "0", "初始超级管理员是否完成降权"},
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

	configUpsert := d.UpsertClause([]string{"config_key"}, []string{"description"})
	for _, c := range configDefaults {
		if _, err := db.Exec(ctx, `INSERT INTO sys_config (config_key, config_value, description, updated_by)
			VALUES (?, ?, ?, 'seed')`+configUpsert,
			c.Key, c.Value, c.Description); err != nil {
			return fmt.Errorf("seed config %s: %w", c.Key, err)
		}
	}

	// Minimal organization root and one position, no demo users.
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
	return nil
}
