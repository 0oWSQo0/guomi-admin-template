package logic

import (
	"context"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/errcode"
)

// ListMenus returns every registered menu (seed menus plus module registrations).
func (l *Logic) ListMenus(ctx context.Context) ([]entity.Menu, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	menus, err := store.ListMenus(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	return menus, nil
}

// MyMenus returns the menu tree granted to the current user.
func (l *Logic) MyMenus(ctx context.Context, p *authctx.Principal) ([]MenuNode, error) {
	return l.UserMenuTree(ctx, p.UserID)
}
