package logic

import (
	"context"
	"fmt"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// DemoPassword is shared by the login-page demo shortcuts. It is only used by
// the explicit `seed-demo` command; install never provisions demo accounts
// (PRD DB-06 / AUTHZ-06).
const DemoPassword = "Gm@2026Sec!"

// DemoAccount reports one provisioned demo account.
type DemoAccount struct {
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	Role        string `json:"role"`
	Action      string `json:"action"`
}

type demoSpec struct {
	Username, DisplayName, Role string
}

var demoSpecs = []demoSpec{
	{"sysadmin", "系统管理员", consts.RoleSysAdmin},
	{"secadmin", "安全管理员", consts.RoleSecAdmin},
	{"auditor", "审计员", consts.RoleAudAdmin},
}

// SeedDemoAccounts creates (or resets) the three demo administrators used by
// the login page. It is deliberately explicit so production installs stay free
// of default demo credentials.
func (l *Logic) SeedDemoAccounts(ctx context.Context) ([]DemoAccount, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	hash, err := l.Crypto.HashPassword(DemoPassword)
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	now := time.Now().UTC().Truncate(time.Millisecond)
	deptID, _ := store.DB.GetValue(ctx, "SELECT id FROM sys_department WHERE code = 'HQ'")
	positionID, _ := store.DB.GetValue(ctx, "SELECT id FROM sys_position WHERE code = 'ADMIN'")
	out := make([]DemoAccount, 0, len(demoSpecs))
	for _, spec := range demoSpecs {
		roleIDs, err := store.RoleIDsByCodes(ctx, []string{spec.Role})
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if len(roleIDs) == 0 {
			return nil, errcode.Internal.Wrap(fmt.Errorf("内置角色 %s 不存在，请先完成迁移与种子", spec.Role))
		}
		user, err := store.UserByUsername(ctx, spec.Username)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		action := "created"
		if user == nil {
			user = &entity.User{
				Username: spec.Username, DisplayName: spec.DisplayName,
				DeptID: deptID.Int64(), PositionID: positionID.Int64(), Status: consts.UserActive,
				PasswordHash: hash, PasswordUpdatedAt: now, CreatedAt: now, UpdatedAt: now,
			}
			id, err := store.InsertUser(ctx, store.DB, user)
			if err != nil {
				return nil, errcode.Internal.Wrap(err)
			}
			user.ID = id
			if err := store.SetUserRoles(ctx, store.DB, user.ID, roleIDs, "seed-demo"); err != nil {
				return nil, errcode.Internal.Wrap(err)
			}
		} else {
			action = "updated"
			if err := store.Tx(ctx, func(q dao.Querier) error {
				if err := store.UpdatePassword(ctx, q, user.ID, hash, false); err != nil {
					return err
				}
				if err := store.SetUserStatus(ctx, q, user.ID, consts.UserActive); err != nil {
					return err
				}
				return store.SetUserRoles(ctx, q, user.ID, roleIDs, "seed-demo")
			}); err != nil {
				return nil, errcode.Internal.Wrap(err)
			}
			_ = store.SetUserLockedUntil(ctx, user.ID, nil)
			_ = store.ClearLoginFailures(ctx, spec.Username)
		}
		out = append(out, DemoAccount{Username: spec.Username, DisplayName: spec.DisplayName, Role: spec.Role, Action: action})
	}
	ev := event(consts.ActionDemoSeeded, "user", strings.Join([]string{"sysadmin", "secadmin", "auditor"}, ","))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"accounts": out}
	l.record(ctx, ev)
	return out, nil
}
