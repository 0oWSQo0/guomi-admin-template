package logic

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/brand"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// Brand returns the replaceable brand manifest (P-08).
func (l *Logic) Brand() (brand.Manifest, error) {
	m, err := brand.Load(l.Cfg.Brand.File)
	if err != nil {
		return brand.Manifest{}, errcode.Internal.Wrap(err)
	}
	return m, nil
}

// BusinessInitStep is one OPS-03 wizard step.
type BusinessInitStep struct {
	Key       string     `json:"key"`
	Title     string     `json:"title"`
	Status    string     `json:"status"`
	Note      string     `json:"note"`
	UpdatedBy string     `json:"updatedBy,omitempty"`
	UpdatedAt *time.Time `json:"updatedAt,omitempty"`
}

// BusinessInitView is the wizard state returned to the SPA.
type BusinessInitView struct {
	Status      string             `json:"status"`
	CurrentStep string             `json:"currentStep"`
	Steps       []BusinessInitStep `json:"steps"`
	CompletedAt *time.Time         `json:"completedAt,omitempty"`
	Enforce     bool               `json:"enforce"`
}

func businessInitTemplates() []BusinessInitStep {
	return []BusinessInitStep{
		{Key: "organization", Title: "组织架构与岗位确认", Status: "pending"},
		{Key: "three_admins", Title: "三员账号启用与职责确认", Status: "pending"},
		{Key: "crypto", Title: "证书与密码设备配置", Status: "pending"},
		{Key: "policy", Title: "安全策略与许可确认", Status: "pending"},
		{Key: "review", Title: "管理员复核并完成", Status: "pending"},
	}
}

func decodeSteps(raw string) []BusinessInitStep {
	steps := businessInitTemplates()
	if strings.TrimSpace(raw) == "" {
		return steps
	}
	var stored []BusinessInitStep
	if err := json.Unmarshal([]byte(raw), &stored); err != nil {
		return steps
	}
	byKey := map[string]BusinessInitStep{}
	for _, s := range stored {
		byKey[s.Key] = s
	}
	for i := range steps {
		if s, ok := byKey[steps[i].Key]; ok {
			steps[i].Status = s.Status
			steps[i].Note = s.Note
			steps[i].UpdatedBy = s.UpdatedBy
			steps[i].UpdatedAt = s.UpdatedAt
		}
	}
	return steps
}

func firstPendingStep(steps []BusinessInitStep) string {
	for _, s := range steps {
		if s.Status != "done" && s.Status != "skipped" {
			return s.Key
		}
	}
	return ""
}

func (l *Logic) businessInitView(ctx context.Context) (*entity.BusinessInit, []BusinessInitStep, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, nil, errcode.InstallRequired
	}
	row, err := store.BusinessInit(ctx)
	if err != nil {
		return nil, nil, errcode.Internal.Wrap(err)
	}
	steps := businessInitTemplates()
	if row != nil {
		steps = decodeSteps(row.Steps)
	}
	return row, steps, nil
}

// GetBusinessInit returns the wizard state.
func (l *Logic) GetBusinessInit(ctx context.Context) (*BusinessInitView, error) {
	row, steps, err := l.businessInitView(ctx)
	if err != nil {
		return nil, err
	}
	view := &BusinessInitView{Status: consts.BusinessInitPending, Steps: steps,
		CurrentStep: firstPendingStep(steps), Enforce: l.Cfg.Security.BusinessInitEnforce}
	if row != nil {
		view.Status = row.Status
		view.CompletedAt = row.CompletedAt
		if row.CurrentStep != "" {
			view.CurrentStep = row.CurrentStep
		}
	}
	return view, nil
}

// BusinessInitPending reports whether business APIs must stay blocked.
func (l *Logic) BusinessInitPending(ctx context.Context) bool {
	row, _, err := l.businessInitView(ctx)
	if err != nil {
		return false
	}
	return row == nil || row.Status != consts.BusinessInitCompleted
}

// UpdateBusinessInitStep marks one step done or skipped.
func (l *Logic) UpdateBusinessInitStep(ctx context.Context, p *authctx.Principal, key, status, note string) (*BusinessInitView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	row, steps, err := l.businessInitView(ctx)
	if err != nil {
		return nil, err
	}
	if row != nil && row.Status == consts.BusinessInitCompleted {
		return nil, errcode.Conflict.WithDetails(map[string]string{"status": "初始化已完成，步骤不可再修改"})
	}
	status = strings.TrimSpace(status)
	if status != "done" && status != "skipped" && status != "pending" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"status": "仅支持 done/skipped/pending"})
	}
	if len(note) > 256 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"note": "不超过 256 字符"})
	}
	now := Now()
	found := false
	for i := range steps {
		if steps[i].Key != key {
			continue
		}
		found = true
		steps[i].Status = status
		steps[i].Note = strings.TrimSpace(note)
		steps[i].UpdatedBy = p.Username
		steps[i].UpdatedAt = &now
	}
	if !found {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"step": "未知步骤 " + key})
	}
	raw, err := json.Marshal(steps)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	next := firstPendingStep(steps)
	record := entity.BusinessInit{
		ID: 1, Status: consts.BusinessInitProgress, CurrentStep: next, Steps: string(raw),
		UpdatedBy: p.Username, UpdatedAt: now,
	}
	if next == "" {
		record.CurrentStep = "review"
	}
	if err := store.PutBusinessInit(ctx, store.DB, record); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionBusinessInitStep, "business_init", key)
	ev.Detail = map[string]any{"step": key, "status": status, "note": note}
	l.record(ctx, ev)
	return l.GetBusinessInit(ctx)
}

// CompleteBusinessInit finalises the wizard once every step is settled.
func (l *Logic) CompleteBusinessInit(ctx context.Context, p *authctx.Principal) (*BusinessInitView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	row, steps, err := l.businessInitView(ctx)
	if err != nil {
		return nil, err
	}
	if row != nil && row.Status == consts.BusinessInitCompleted {
		return l.GetBusinessInit(ctx)
	}
	pending := []string{}
	for _, s := range steps {
		if s.Status != "done" && s.Status != "skipped" {
			pending = append(pending, s.Title)
		}
	}
	if len(pending) > 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]any{"pendingSteps": pending})
	}
	raw, err := json.Marshal(steps)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	now := Now()
	record := entity.BusinessInit{
		ID: 1, Status: consts.BusinessInitCompleted, CurrentStep: "",
		Steps: string(raw), CompletedAt: &now, UpdatedBy: p.Username, UpdatedAt: now,
	}
	if err := store.PutBusinessInit(ctx, store.DB, record); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionBusinessInitDone, "business_init", "1")
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"steps": len(steps)}
	l.record(ctx, ev)
	return l.GetBusinessInit(ctx)
}
