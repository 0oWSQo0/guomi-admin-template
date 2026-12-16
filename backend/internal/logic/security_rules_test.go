package logic

import (
	"testing"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/consts"
)

func TestThreeMemberTOTPEnforcedInProduction(t *testing.T) {
	prod := &Logic{Env: &app.Env{Cfg: &config.Config{Server: config.ServerConfig{Env: "prod"}}}}
	for _, code := range []string{consts.RoleSuperAdmin, consts.RoleSysAdmin, consts.RoleSecAdmin, consts.RoleAudAdmin} {
		if !prod.threeMemberTOTPEnforced([]entity.Role{{Code: code}}) {
			t.Fatalf("生产环境 %s 必须默认强制 TOTP", code)
		}
	}
	if prod.threeMemberTOTPEnforced([]entity.Role{{Code: consts.RoleBizUser}}) {
		t.Fatal("业务角色不应被强制 TOTP")
	}
	testEnv := &Logic{Env: &app.Env{Cfg: &config.Config{Server: config.ServerConfig{Env: "test"}}}}
	if testEnv.threeMemberTOTPEnforced([]entity.Role{{Code: consts.RoleAudAdmin}}) {
		t.Fatal("测试环境不应强制 TOTP，否则联调无法进行")
	}
	if !prod.totpRequiredByDefault() {
		t.Fatal("生产环境新建角色应默认要求 TOTP")
	}
	if testEnv.totpRequiredByDefault() {
		t.Fatal("测试环境新建角色不应默认要求 TOTP")
	}
}

func TestDutySeparationClassification(t *testing.T) {
	if err := enforceDutySeparation([]string{"auth:me", consts.PermUserUpdate, consts.PermRoleGrant}); err == nil {
		t.Fatal("系统管理与安全管理职责必须互斥")
	}
	if err := enforceDutySeparation([]string{"auth:me", "audit:event:list", consts.PermUserUpdate}); err == nil {
		t.Fatal("审计与系统管理职责必须互斥")
	}
	if err := enforceDutySeparation([]string{"auth:me", "audit:event:list"}); err != nil {
		t.Fatalf("单一职责应放行: %v", err)
	}
	if err := enforceDutySeparation([]string{"auth:me", consts.PermRoleGrant}); err != nil {
		t.Fatalf("单一安全职责应放行: %v", err)
	}
}
