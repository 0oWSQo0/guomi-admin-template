package logic

import (
	"context"
	"strings"

	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// __Module__RecordInput is the create/update payload. Sensitive fields must be
// validated here and encrypted in the service before the dao persists them.
type __Module__RecordInput struct {
	Title string `json:"title"`
	// TODO: 增加字段；手机号/证件号等按 DATA-01 加密并建立盲索引。
	Note string `json:"note"`
}

// __Module__RecordView is returned to clients; ciphertext never leaves the API.
type __Module__RecordView struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	Note  string `json:"note"`
}

// List__Module__Records pages records with the caller's data scope applied.
func (l *Logic) List__Module__Records(ctx context.Context, p *authctx.Principal, page, size int) (map[string]any, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	_ = store
	_ = p
	// TODO: dao.List__Module__Records(ctx, filter)，并用 resolveDataScope 过滤。
	return map[string]any{"total": 0, "page": page, "size": size, "items": []__Module__RecordView{}}, nil
}

// Create__Module__Record writes one record and records an audit event.
func (l *Logic) Create__Module__Record(ctx context.Context, p *authctx.Principal, in __Module__RecordInput) (*__Module__RecordView, error) {
	if _, err := l.MustStore(); err != nil {
		return nil, errcode.InstallRequired
	}
	if err := validate__Module__RecordInput(in); err != nil {
		return nil, err
	}
	// TODO: 字段加密（cryptosvc.PurposeFieldEncrypt）→ dao 插入 → 返回脱敏视图。
	ev := event(consts.Action__Module__RecordCreated, "__module___record", "")
	ev.Detail = map[string]any{"title": in.Title, "actor": p.Username}
	l.record(ctx, ev)
	return &__Module__RecordView{Title: in.Title, Note: in.Note}, nil
}

// validate__Module__RecordInput is pure and covered by logic_test.go.tpl.
func validate__Module__RecordInput(in __Module__RecordInput) error {
	if strings.TrimSpace(in.Title) == "" {
		return errcode.InvalidArgument.WithDetails(map[string]string{"title": "不能为空"})
	}
	if len(in.Title) > 128 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"title": "不超过 128 字符"})
	}
	if len(in.Note) > 512 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"note": "不超过 512 字符"})
	}
	return nil
}
