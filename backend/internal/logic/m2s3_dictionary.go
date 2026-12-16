package logic

import (
	"context"
	"regexp"
	"strings"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

var dictionaryCodePattern = regexp.MustCompile(`^[a-z][a-z0-9_]{1,63}$`)

// DictionaryInput is the create/update payload (SYS-03).
type DictionaryInput struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	Category    string `json:"category"`
	Description string `json:"description"`
	Status      string `json:"status"`
}

// DictionaryItemInput is one enumeration value.
type DictionaryItemInput struct {
	Label  string `json:"label"`
	Value  string `json:"value"`
	Sort   int    `json:"sort"`
	Status string `json:"status"`
	Extra  string `json:"extra"`
}

// ListDictionaries returns dictionaries, filtered by keyword/status.
func (l *Logic) ListDictionaries(ctx context.Context, keyword, status string) ([]entity.Dictionary, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	out, err := store.ListDictionaries(ctx, strings.TrimSpace(keyword), strings.TrimSpace(status))
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if out == nil {
		out = []entity.Dictionary{}
	}
	return out, nil
}

// GetDictionary returns one dictionary with its items.
func (l *Logic) GetDictionary(ctx context.Context, id int64) (*entity.Dictionary, []entity.DictionaryItem, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, nil, errcode.InstallRequired
	}
	d, err := store.DictionaryByID(ctx, id)
	if err != nil {
		return nil, nil, errcode.Internal.Wrap(err)
	}
	if d == nil {
		return nil, nil, errcode.NotFound
	}
	items, err := store.ListDictionaryItems(ctx, id)
	if err != nil {
		return nil, nil, errcode.Internal.Wrap(err)
	}
	if items == nil {
		items = []entity.DictionaryItem{}
	}
	return d, items, nil
}

func validateDictionaryInput(in DictionaryInput, creating bool) error {
	if creating {
		in.Code = strings.TrimSpace(in.Code)
		if !dictionaryCodePattern.MatchString(in.Code) {
			return errcode.InvalidArgument.WithDetails(map[string]string{"code": "小写字母开头，2-64 位小写字母/数字/下划线"})
		}
	}
	if strings.TrimSpace(in.Name) == "" || len(in.Name) > 128 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 128 字符"})
	}
	if len(in.Description) > 512 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"description": "不超过 512 字符"})
	}
	switch in.Category {
	case "", "business", "system", "security":
	default:
		return errcode.InvalidArgument.WithDetails(map[string]string{"category": "仅支持 business/system/security"})
	}
	switch in.Status {
	case "", consts.StatusActive, consts.StatusDisabled:
	default:
		return errcode.InvalidArgument.WithDetails(map[string]string{"status": "仅支持 active/disabled"})
	}
	return nil
}

// CreateDictionary inserts one dictionary.
func (l *Logic) CreateDictionary(ctx context.Context, p *authctx.Principal, in DictionaryInput) (*entity.Dictionary, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if err := validateDictionaryInput(in, true); err != nil {
		return nil, err
	}
	if existing, err := store.DictionaryByCode(ctx, strings.TrimSpace(in.Code)); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if existing != nil {
		return nil, errcode.Conflict.WithDetails(map[string]string{"code": "字典编码已存在"})
	}
	now := Now()
	d := &entity.Dictionary{
		Code: strings.TrimSpace(in.Code), Name: strings.TrimSpace(in.Name),
		Category: defaultString(in.Category, "business"), Description: strings.TrimSpace(in.Description),
		Status: defaultString(in.Status, consts.StatusActive), CreatedBy: p.Username, CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertDictionary(ctx, store.DB, d)
	if err != nil {
		if dao.IsDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"code": "字典编码已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	d.ID = id
	ev := event(consts.ActionDictCreated, "dictionary", idStr(id))
	ev.Detail = map[string]any{"code": d.Code, "name": d.Name, "category": d.Category}
	l.record(ctx, ev)
	return d, nil
}

// UpdateDictionary edits one dictionary and records before/after values.
func (l *Logic) UpdateDictionary(ctx context.Context, p *authctx.Principal, id int64, in DictionaryInput) (*entity.Dictionary, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	d, err := store.DictionaryByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if d == nil {
		return nil, errcode.NotFound
	}
	if err := validateDictionaryInput(in, false); err != nil {
		return nil, err
	}
	before := map[string]any{"name": d.Name, "category": d.Category, "description": d.Description, "status": d.Status}
	d.Name = strings.TrimSpace(in.Name)
	d.Category = defaultString(in.Category, d.Category)
	d.Description = strings.TrimSpace(in.Description)
	d.Status = defaultString(in.Status, d.Status)
	d.UpdatedAt = Now()
	if err := store.UpdateDictionary(ctx, store.DB, d); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDictUpdated, "dictionary", idStr(id))
	ev.Detail = map[string]any{"code": d.Code, "before": before,
		"after": map[string]any{"name": d.Name, "category": d.Category, "description": d.Description, "status": d.Status}}
	l.record(ctx, ev)
	return d, nil
}

// DeleteDictionary removes a custom dictionary and its items.
func (l *Logic) DeleteDictionary(ctx context.Context, p *authctx.Principal, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	d, err := store.DictionaryByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if d == nil {
		return errcode.NotFound
	}
	if d.Builtin {
		return errcode.DictionaryInUse
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		return store.DeleteDictionary(ctx, q, id)
	}); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDictDeleted, "dictionary", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"code": d.Code, "name": d.Name, "actor": p.Username}
	l.record(ctx, ev)
	return nil
}

// ListDictionaryItems returns the values of one dictionary.
func (l *Logic) ListDictionaryItems(ctx context.Context, dictID int64) ([]entity.DictionaryItem, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if d, err := store.DictionaryByID(ctx, dictID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if d == nil {
		return nil, errcode.NotFound
	}
	items, err := store.ListDictionaryItems(ctx, dictID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if items == nil {
		items = []entity.DictionaryItem{}
	}
	return items, nil
}

func validateDictionaryItem(in DictionaryItemInput) error {
	if strings.TrimSpace(in.Label) == "" || len(in.Label) > 128 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"label": "不能为空且不超过 128 字符"})
	}
	if strings.TrimSpace(in.Value) == "" || len(in.Value) > 128 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"value": "不能为空且不超过 128 字符"})
	}
	switch in.Status {
	case "", consts.StatusActive, consts.StatusDisabled:
	default:
		return errcode.InvalidArgument.WithDetails(map[string]string{"status": "仅支持 active/disabled"})
	}
	if len(in.Extra) > 512 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"extra": "不超过 512 字符"})
	}
	return nil
}

// CreateDictionaryItem appends one value.
func (l *Logic) CreateDictionaryItem(ctx context.Context, p *authctx.Principal, dictID int64, in DictionaryItemInput) (*entity.DictionaryItem, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	d, err := store.DictionaryByID(ctx, dictID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if d == nil {
		return nil, errcode.NotFound
	}
	if err := validateDictionaryItem(in); err != nil {
		return nil, err
	}
	now := Now()
	item := &entity.DictionaryItem{
		DictID: dictID, Label: strings.TrimSpace(in.Label), Value: strings.TrimSpace(in.Value),
		Sort: in.Sort, Status: defaultString(in.Status, consts.StatusActive), Extra: strings.TrimSpace(in.Extra),
		CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertDictionaryItem(ctx, store.DB, item)
	if err != nil {
		if dao.IsDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"value": "同一字典内值必须唯一"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	item.ID = id
	ev := event(consts.ActionDictItemCreated, "dictionary_item", idStr(id))
	ev.Detail = map[string]any{"dictionary": d.Code, "value": item.Value}
	l.record(ctx, ev)
	return item, nil
}

// UpdateDictionaryItem edits one value.
func (l *Logic) UpdateDictionaryItem(ctx context.Context, p *authctx.Principal, dictID, itemID int64, in DictionaryItemInput) (*entity.DictionaryItem, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	d, err := store.DictionaryByID(ctx, dictID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if d == nil {
		return nil, errcode.NotFound
	}
	item, err := store.DictionaryItemByID(ctx, dictID, itemID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if item == nil {
		return nil, errcode.NotFound
	}
	if err := validateDictionaryItem(in); err != nil {
		return nil, err
	}
	before := map[string]any{"label": item.Label, "value": item.Value, "sort": item.Sort, "status": item.Status}
	item.Label = strings.TrimSpace(in.Label)
	item.Value = strings.TrimSpace(in.Value)
	item.Sort = in.Sort
	item.Status = defaultString(in.Status, item.Status)
	item.Extra = strings.TrimSpace(in.Extra)
	item.UpdatedAt = Now()
	if err := store.UpdateDictionaryItem(ctx, store.DB, item); err != nil {
		if dao.IsDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"value": "同一字典内值必须唯一"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDictItemUpdated, "dictionary_item", idStr(itemID))
	ev.Detail = map[string]any{"dictionary": d.Code, "before": before,
		"after": map[string]any{"label": item.Label, "value": item.Value, "sort": item.Sort, "status": item.Status}}
	l.record(ctx, ev)
	return item, nil
}

// DeleteDictionaryItem removes one value.
func (l *Logic) DeleteDictionaryItem(ctx context.Context, p *authctx.Principal, dictID, itemID int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	d, err := store.DictionaryByID(ctx, dictID)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if d == nil {
		return errcode.NotFound
	}
	item, err := store.DictionaryItemByID(ctx, dictID, itemID)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if item == nil {
		return errcode.NotFound
	}
	if err := store.DeleteDictionaryItem(ctx, store.DB, dictID, itemID); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDictItemDeleted, "dictionary_item", idStr(itemID))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"dictionary": d.Code, "value": item.Value, "actor": p.Username}
	l.record(ctx, ev)
	return nil
}
