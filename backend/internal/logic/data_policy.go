package logic

import (
	"context"
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/mask"
)

var identifierPattern = regexp.MustCompile(`^[a-z][a-z0-9_]{1,63}$`)
var keepExprPattern = regexp.MustCompile(`^keep\((\d+),(\d+)\)$`)

var dataLevels = map[string]bool{"public": true, "internal": true, "sensitive": true, "core": true}
var maskingTargets = map[string]bool{"name": true, "phone": true, "idcard": true, "bankcard": true, "address": true, "custom": true}
var maskingModes = map[string]bool{"server": true, "client": true}

// FieldPolicyView is the field-encryption policy DTO.
type FieldPolicyView struct {
	ID            int64     `json:"id"`
	TableName     string    `json:"tableName"`
	ColumnName    string    `json:"columnName"`
	Label         string    `json:"label"`
	Level         string    `json:"level"`
	Encrypted     bool      `json:"encrypted"`
	Algorithm     string    `json:"algorithm"`
	KeyAlias      string    `json:"keyAlias"`
	KeyVersion    int       `json:"keyVersion"`
	BlindIndex    bool      `json:"blindIndex"`
	IndexKeyAlias string    `json:"indexKeyAlias"`
	MaskRuleID    *int64    `json:"maskRuleId,omitempty"`
	MaskRuleName  string    `json:"maskRuleName,omitempty"`
	MaskingMode   string    `json:"maskingMode"`
	Status        string    `json:"status"`
	UpdatedBy     string    `json:"updatedBy"`
	UpdatedAt     time.Time `json:"updatedAt"`
}

// FieldPolicyInput is the create/update payload.
type FieldPolicyInput struct {
	TableName     string `json:"tableName"`
	ColumnName    string `json:"columnName"`
	Label         string `json:"label"`
	Level         string `json:"level"`
	Encrypted     *bool  `json:"encrypted"`
	Algorithm     string `json:"algorithm"`
	KeyAlias      string `json:"keyAlias"`
	KeyVersion    int    `json:"keyVersion"`
	BlindIndex    *bool  `json:"blindIndex"`
	IndexKeyAlias string `json:"indexKeyAlias"`
	MaskRuleID    *int64 `json:"maskRuleId"`
	MaskingMode   string `json:"maskingMode"`
	Status        string `json:"status"`
}

func (l *Logic) fieldPolicyView(ctx context.Context, p entity.DataFieldPolicy) FieldPolicyView {
	view := FieldPolicyView{
		ID: p.ID, TableName: p.TableName, ColumnName: p.ColumnName, Label: p.Label, Level: p.Level,
		Encrypted: p.Encrypted, Algorithm: p.Algorithm, KeyAlias: p.KeyAlias, KeyVersion: p.KeyVersion,
		BlindIndex: p.BlindIndex, IndexKeyAlias: p.IndexKeyAlias, MaskRuleID: p.MaskRuleID,
		MaskingMode: p.MaskingMode, Status: p.Status, UpdatedBy: p.UpdatedBy, UpdatedAt: p.UpdatedAt,
	}
	if p.MaskRuleID != nil && l.Store() != nil {
		if rule, err := l.Store().MaskingRuleByID(ctx, *p.MaskRuleID); err == nil && rule != nil {
			view.MaskRuleName = rule.Name
		}
	}
	return view
}

// ListFieldPolicies returns all declared field policies.
func (l *Logic) ListFieldPolicies(ctx context.Context) ([]FieldPolicyView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rows, err := store.ListFieldPolicies(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]FieldPolicyView, 0, len(rows))
	for _, p := range rows {
		out = append(out, l.fieldPolicyView(ctx, p))
	}
	return out, nil
}

func validateFieldInput(in FieldPolicyInput) error {
	if !identifierPattern.MatchString(strings.TrimSpace(in.TableName)) {
		return errcode.InvalidArgument.WithDetails(map[string]string{"tableName": "必须为合法表标识符"})
	}
	if !identifierPattern.MatchString(strings.TrimSpace(in.ColumnName)) {
		return errcode.InvalidArgument.WithDetails(map[string]string{"columnName": "必须为合法列标识符"})
	}
	if in.Level != "" && !dataLevels[in.Level] {
		return errcode.InvalidArgument.WithDetails(map[string]string{"level": "必须为 public/internal/sensitive/core"})
	}
	if in.Algorithm != "" && in.Algorithm != "SM4-GCM" {
		return errcode.InvalidArgument.WithDetails(map[string]string{
			"algorithm": "M2-S1 密码服务仅实现 SM4-GCM；SM4-CBC 需 Provider 支持后启用",
		})
	}
	if in.MaskingMode != "" && !maskingModes[in.MaskingMode] {
		return errcode.InvalidArgument.WithDetails(map[string]string{"maskingMode": "必须为 server 或 client"})
	}
	if in.Status != "" && in.Status != "enabled" && in.Status != "disabled" {
		return errcode.InvalidArgument.WithDetails(map[string]string{"status": "必须为 enabled 或 disabled"})
	}
	return nil
}

// ValidateFieldPolicy performs declarative checks and returns warnings instead
// of failing on advisory issues.
func (l *Logic) ValidateFieldPolicy(in FieldPolicyInput) map[string]any {
	errs := []string{}
	warnings := []string{}
	if err := validateFieldInput(in); err != nil {
		if apiErr, ok := err.(*errcode.Error); ok && apiErr.Details != nil {
			if details, ok := apiErr.Details.(map[string]string); ok {
				for _, v := range details {
					errs = append(errs, v)
				}
			}
		} else {
			errs = append(errs, err.Error())
		}
	}
	encrypted := true
	if in.Encrypted != nil {
		encrypted = *in.Encrypted
	}
	blind := false
	if in.BlindIndex != nil {
		blind = *in.BlindIndex
	}
	if blind && !encrypted {
		errs = append(errs, "启用盲索引前必须先启用字段加密")
	}
	if encrypted && strings.TrimSpace(in.KeyAlias) == "" {
		warnings = append(warnings, "未指定密钥别名，将使用默认 field_encrypt")
	}
	known := (in.TableName == "sys_user" && (in.ColumnName == "phone" || in.ColumnName == "email"))
	if !known {
		warnings = append(warnings, "该字段尚未在业务层注册自动加解密，仅声明配置，需同步实现读写路径")
	}
	return map[string]any{"valid": len(errs) == 0, "errors": errs, "warnings": warnings}
}

// CreateFieldPolicy declares a new sensitive column.
func (l *Logic) CreateFieldPolicy(ctx context.Context, p *authctx.Principal, in FieldPolicyInput) (*FieldPolicyView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if err := validateFieldInput(in); err != nil {
		return nil, err
	}
	encrypted := true
	if in.Encrypted != nil {
		encrypted = *in.Encrypted
	}
	blind := false
	if in.BlindIndex != nil {
		blind = *in.BlindIndex
	}
	if blind && !encrypted {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"blindIndex": "启用盲索引前必须先启用字段加密"})
	}
	if existing, err := store.FieldPolicyByColumn(ctx, in.TableName, in.ColumnName); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if existing != nil {
		return nil, errcode.Conflict.WithDetails(map[string]string{"column": "该字段策略已存在"})
	}
	now := time.Now().UTC()
	rec := entity.DataFieldPolicy{
		TableName: strings.TrimSpace(in.TableName), ColumnName: strings.TrimSpace(in.ColumnName),
		Label: strings.TrimSpace(in.Label), Level: defaultString(in.Level, "sensitive"), Encrypted: encrypted,
		Algorithm: defaultString(in.Algorithm, "SM4-GCM"), KeyAlias: defaultString(in.KeyAlias, "field_encrypt"),
		KeyVersion: in.KeyVersion, BlindIndex: blind, IndexKeyAlias: defaultString(in.IndexKeyAlias, "index_hmac"),
		MaskRuleID: in.MaskRuleID, MaskingMode: defaultString(in.MaskingMode, "server"),
		Status: defaultString(in.Status, "enabled"), UpdatedBy: p.Username, CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertFieldPolicy(ctx, store.DB, &rec)
	if err != nil {
		if isDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"column": "该字段策略已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	rec.ID = id
	ev := event(consts.ActionDataFieldCreated, "data_field", idStr(id))
	ev.Detail = map[string]any{"table": rec.TableName, "column": rec.ColumnName, "encrypted": encrypted, "blindIndex": blind}
	l.record(ctx, ev)
	view := l.fieldPolicyView(ctx, rec)
	return &view, nil
}

// UpdateFieldPolicy edits a policy. Table and column are immutable.
func (l *Logic) UpdateFieldPolicy(ctx context.Context, p *authctx.Principal, id int64, in FieldPolicyInput) (*FieldPolicyView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.FieldPolicyByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	if in.Encrypted != nil {
		rec.Encrypted = *in.Encrypted
	}
	if in.BlindIndex != nil {
		rec.BlindIndex = *in.BlindIndex
	}
	if in.Algorithm != "" {
		if err := validateFieldInput(in); err != nil {
			return nil, err
		}
		rec.Algorithm = in.Algorithm
	}
	if in.KeyAlias != "" {
		rec.KeyAlias = in.KeyAlias
	}
	if in.KeyVersion > 0 {
		rec.KeyVersion = in.KeyVersion
	}
	if in.IndexKeyAlias != "" {
		rec.IndexKeyAlias = in.IndexKeyAlias
	}
	if in.MaskRuleID != nil {
		rec.MaskRuleID = in.MaskRuleID
	}
	if in.MaskingMode != "" {
		if !maskingModes[in.MaskingMode] {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"maskingMode": "必须为 server 或 client"})
		}
		rec.MaskingMode = in.MaskingMode
	}
	if in.Status != "" {
		if in.Status != "enabled" && in.Status != "disabled" {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"status": "必须为 enabled 或 disabled"})
		}
		rec.Status = in.Status
	}
	if rec.BlindIndex && !rec.Encrypted {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"blindIndex": "启用盲索引前必须先启用字段加密"})
	}
	rec.UpdatedBy = p.Username
	rec.UpdatedAt = time.Now().UTC()
	if err := store.UpdateFieldPolicy(ctx, store.DB, rec); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDataFieldUpdated, "data_field", idStr(id))
	ev.Detail = map[string]any{"table": rec.TableName, "column": rec.ColumnName}
	l.record(ctx, ev)
	view := l.fieldPolicyView(ctx, *rec)
	return &view, nil
}

// DeleteFieldPolicy removes a declaration; the encrypted column itself is not
// touched, so callers must migrate data first.
func (l *Logic) DeleteFieldPolicy(ctx context.Context, p *authctx.Principal, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	rec, err := store.FieldPolicyByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return errcode.NotFound
	}
	if err := store.DeleteFieldPolicy(ctx, store.DB, id); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDataFieldDeleted, "data_field", idStr(id))
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"table": rec.TableName, "column": rec.ColumnName}
	l.record(ctx, ev)
	return nil
}

// MaskingRuleView is the masking rule DTO.
type MaskingRuleView struct {
	ID             int64     `json:"id"`
	Name           string    `json:"name"`
	Target         string    `json:"target"`
	Pattern        string    `json:"pattern"`
	MaskExpr       string    `json:"maskExpr"`
	ExampleBefore  string    `json:"exampleBefore"`
	ExampleAfter   string    `json:"exampleAfter"`
	AppliesToRoles []string  `json:"appliesToRoles"`
	Mode           string    `json:"mode"`
	Builtin        bool      `json:"builtin"`
	Enabled        bool      `json:"enabled"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

// MaskingRuleInput is the create/update payload.
type MaskingRuleInput struct {
	Name           string   `json:"name"`
	Target         string   `json:"target"`
	Pattern        string   `json:"pattern"`
	MaskExpr       string   `json:"maskExpr"`
	ExampleBefore  string   `json:"exampleBefore"`
	ExampleAfter   string   `json:"exampleAfter"`
	AppliesToRoles []string `json:"appliesToRoles"`
	Mode           string   `json:"mode"`
	Enabled        *bool    `json:"enabled"`
}

func encodeRoles(roles []string) string {
	if len(roles) == 0 {
		return "[]"
	}
	raw, _ := json.Marshal(roles)
	return string(raw)
}

func decodeRoles(raw string) []string {
	out := []string{}
	if strings.TrimSpace(raw) == "" {
		return out
	}
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		for _, part := range strings.Split(raw, ",") {
			if s := strings.TrimSpace(part); s != "" {
				out = append(out, s)
			}
		}
	}
	return out
}

func (l *Logic) maskingRuleView(r entity.DataMaskingRule) MaskingRuleView {
	return MaskingRuleView{
		ID: r.ID, Name: r.Name, Target: r.Target, Pattern: r.Pattern, MaskExpr: r.MaskExpr,
		ExampleBefore: r.ExampleBefore, ExampleAfter: r.ExampleAfter, AppliesToRoles: decodeRoles(r.AppliesToRoles),
		Mode: r.Mode, Builtin: r.Builtin, Enabled: r.Enabled, UpdatedAt: r.UpdatedAt,
	}
}

func validateMaskingInput(in MaskingRuleInput) error {
	if strings.TrimSpace(in.Name) == "" || len([]rune(in.Name)) > 128 {
		return errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 128 字"})
	}
	if !maskingTargets[in.Target] {
		return errcode.InvalidArgument.WithDetails(map[string]string{"target": "必须为 name/phone/idcard/bankcard/address/custom"})
	}
	if in.Mode != "" && !maskingModes[in.Mode] {
		return errcode.InvalidArgument.WithDetails(map[string]string{"mode": "必须为 server 或 client"})
	}
	if in.Target == "custom" && strings.TrimSpace(in.MaskExpr) == "" && strings.TrimSpace(in.ExampleAfter) == "" {
		return errcode.InvalidArgument.WithDetails(map[string]string{"maskExpr": "自定义规则需提供 maskExpr（keep(n,m)）或示例输出"})
	}
	return nil
}

// ListMaskingRules returns all rules.
func (l *Logic) ListMaskingRules(ctx context.Context) ([]MaskingRuleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rows, err := store.ListMaskingRules(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]MaskingRuleView, 0, len(rows))
	for _, r := range rows {
		out = append(out, l.maskingRuleView(r))
	}
	return out, nil
}

// CreateMaskingRule adds a rule.
func (l *Logic) CreateMaskingRule(ctx context.Context, p *authctx.Principal, in MaskingRuleInput) (*MaskingRuleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if err := validateMaskingInput(in); err != nil {
		return nil, err
	}
	if existing, err := store.MaskingRuleByName(ctx, in.Name); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if existing != nil {
		return nil, errcode.Conflict.WithDetails(map[string]string{"name": "规则名称已存在"})
	}
	now := time.Now().UTC()
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}
	rec := entity.DataMaskingRule{
		Name: strings.TrimSpace(in.Name), Target: in.Target, Pattern: in.Pattern, MaskExpr: in.MaskExpr,
		ExampleBefore: in.ExampleBefore, ExampleAfter: in.ExampleAfter, AppliesToRoles: encodeRoles(in.AppliesToRoles),
		Mode: defaultString(in.Mode, "server"), Builtin: false, Enabled: enabled, UpdatedBy: p.Username,
		CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertMaskingRule(ctx, store.DB, &rec)
	if err != nil {
		if isDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"name": "规则名称已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	rec.ID = id
	ev := event(consts.ActionMaskRuleCreated, "data_masking_rule", idStr(id))
	ev.Detail = map[string]any{"name": rec.Name, "target": rec.Target, "mode": rec.Mode}
	l.record(ctx, ev)
	view := l.maskingRuleView(rec)
	return &view, nil
}

// UpdateMaskingRule edits a rule. Built-in rules keep their target.
func (l *Logic) UpdateMaskingRule(ctx context.Context, p *authctx.Principal, id int64, in MaskingRuleInput) (*MaskingRuleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.MaskingRuleByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	if s := strings.TrimSpace(in.Name); s != "" && s != rec.Name {
		if other, err := store.MaskingRuleByName(ctx, s); err != nil {
			return nil, errcode.Internal.Wrap(err)
		} else if other != nil {
			return nil, errcode.Conflict.WithDetails(map[string]string{"name": "规则名称已存在"})
		}
		rec.Name = s
	}
	if in.Target != "" && !rec.Builtin {
		rec.Target = in.Target
	}
	if in.Pattern != "" {
		rec.Pattern = in.Pattern
	}
	if in.MaskExpr != "" {
		rec.MaskExpr = in.MaskExpr
	}
	if in.ExampleBefore != "" {
		rec.ExampleBefore = in.ExampleBefore
	}
	if in.ExampleAfter != "" {
		rec.ExampleAfter = in.ExampleAfter
	}
	if in.AppliesToRoles != nil {
		rec.AppliesToRoles = encodeRoles(in.AppliesToRoles)
	}
	if in.Mode != "" {
		if !maskingModes[in.Mode] {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"mode": "必须为 server 或 client"})
		}
		rec.Mode = in.Mode
	}
	if in.Enabled != nil {
		rec.Enabled = *in.Enabled
	}
	if err := validateMaskingInput(MaskingRuleInput{
		Name: rec.Name, Target: rec.Target, MaskExpr: rec.MaskExpr, ExampleAfter: rec.ExampleAfter, Mode: rec.Mode,
	}); err != nil {
		return nil, err
	}
	rec.UpdatedBy = p.Username
	rec.UpdatedAt = time.Now().UTC()
	if err := store.UpdateMaskingRule(ctx, store.DB, rec); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionMaskRuleUpdated, "data_masking_rule", idStr(id))
	ev.Detail = map[string]any{"name": rec.Name, "enabled": rec.Enabled}
	l.record(ctx, ev)
	view := l.maskingRuleView(*rec)
	return &view, nil
}

// DeleteMaskingRule removes a custom rule.
func (l *Logic) DeleteMaskingRule(ctx context.Context, p *authctx.Principal, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	rec, err := store.MaskingRuleByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return errcode.NotFound
	}
	if rec.Builtin {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "内置脱敏规则不可删除，可停用"})
	}
	if err := store.DeleteMaskingRule(ctx, store.DB, id); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionMaskRuleDeleted, "data_masking_rule", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"name": rec.Name}
	l.record(ctx, ev)
	return nil
}

// MaskingPreviewInput validates a rule against an example value.
type MaskingPreviewInput struct {
	Target        string `json:"target"`
	MaskExpr      string `json:"maskExpr"`
	ExampleBefore string `json:"exampleBefore"`
	ExampleAfter  string `json:"exampleAfter"`
	Mode          string `json:"mode"`
}

// PreviewMasking applies the built-in rule (or a keep(n,m) expression) to an
// example so that operators can validate a rule before saving it.
func (l *Logic) PreviewMasking(in MaskingPreviewInput) map[string]any {
	before := in.ExampleBefore
	after := ""
	supported := true
	switch in.Target {
	case "name":
		after = mask.Name(before)
	case "phone":
		after = mask.Phone(before)
	case "idcard":
		after = mask.IDCard(before)
	case "bankcard":
		after = mask.BankCard(before)
	case "address":
		after = mask.Address(before)
	default:
		if m := keepExprPattern.FindStringSubmatch(strings.TrimSpace(in.MaskExpr)); len(m) == 3 {
			prefix, _ := strconv.Atoi(m[1])
			suffix, _ := strconv.Atoi(m[2])
			after = keepMask(before, prefix, suffix)
		} else if strings.TrimSpace(in.ExampleAfter) != "" {
			after = in.ExampleAfter
		} else {
			supported = false
			after = before
		}
	}
	matches := true
	if strings.TrimSpace(in.ExampleAfter) != "" {
		matches = in.ExampleAfter == after
	}
	return map[string]any{
		"before": before, "after": after, "matchesExample": matches,
		"supported": supported, "mode": defaultString(in.Mode, "server"),
	}
}

func keepMask(value string, prefix, suffix int) string {
	runes := []rune(value)
	if prefix < 0 {
		prefix = 0
	}
	if suffix < 0 {
		suffix = 0
	}
	if prefix+suffix >= len(runes) {
		return strings.Repeat("*", len(runes))
	}
	return string(runes[:prefix]) + strings.Repeat("*", len(runes)-prefix-suffix) + string(runes[len(runes)-suffix:])
}

func defaultString(v, def string) string {
	if strings.TrimSpace(v) == "" {
		return def
	}
	return v
}
