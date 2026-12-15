package logic

import (
	"context"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
)

// ApprovalView is a dual-control request.
type ApprovalView struct {
	ID            int64      `json:"id"`
	Operation     string     `json:"operation"`
	Purpose       string     `json:"purpose"`
	TargetVersion *int       `json:"targetVersion,omitempty"`
	Reason        string     `json:"reason"`
	Status        string     `json:"status"`
	RequestedBy   string     `json:"requestedBy"`
	RequestedAt   time.Time  `json:"requestedAt"`
	ReviewedBy    string     `json:"reviewedBy,omitempty"`
	ReviewedAt    *time.Time `json:"reviewedAt,omitempty"`
	ReviewComment string     `json:"reviewComment,omitempty"`
	ResultVersion *int       `json:"resultVersion,omitempty"`
	CreatedAt     time.Time  `json:"createdAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
}

func approvalView(a entity.CryptoApproval) ApprovalView {
	return ApprovalView{
		ID: a.ID, Operation: a.Operation, Purpose: a.Purpose, TargetVersion: a.TargetVersion, Reason: a.Reason,
		Status: a.Status, RequestedBy: a.RequestedBy, RequestedAt: a.RequestedAt, ReviewedBy: a.ReviewedBy,
		ReviewedAt: a.ReviewedAt, ReviewComment: a.ReviewComment, ResultVersion: a.ResultVersion,
		CreatedAt: a.CreatedAt, UpdatedAt: a.UpdatedAt,
	}
}

// RequestKeyRotation opens a pending dual-control rotation. The requester cannot
// approve their own request.
func (l *Logic) RequestKeyRotation(ctx context.Context, p *authctx.Principal, purpose, reason string) (*ApprovalView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	parsed, err := validPurpose(purpose)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(reason) == "" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"reason": "必须填写轮换原因"})
	}
	if strings.TrimSpace(p.Username) == "" {
		return nil, errcode.Unauthenticated
	}
	if pending, err := store.PendingApproval(ctx, string(parsed)); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if pending != nil {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "该用途已有待复核的轮换申请"})
	}
	now := time.Now().UTC()
	rec := entity.CryptoApproval{
		Operation: "key_rotate", Purpose: string(parsed), Reason: strings.TrimSpace(reason), Status: "pending",
		RequestedBy: p.Username, RequestedAt: now, CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertApproval(ctx, store.DB, &rec)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	rec.ID = id
	ev := event(consts.ActionApprovalRequested, "crypto_approval", idStr(id))
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"purpose": rec.Purpose, "reason": rec.Reason, "requestedBy": rec.RequestedBy}
	l.record(ctx, ev)
	view := approvalView(rec)
	return &view, nil
}

// ListKeyRotations returns approval requests, newest first.
func (l *Logic) ListKeyRotations(ctx context.Context, status string) ([]ApprovalView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rows, err := store.ListApprovals(ctx, strings.TrimSpace(status), 200)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]ApprovalView, 0, len(rows))
	for _, a := range rows {
		out = append(out, approvalView(a))
	}
	return out, nil
}

// ApproveKeyRotation executes a pending rotation after a second operator signs
// off. Self-approval is rejected.
func (l *Logic) ApproveKeyRotation(ctx context.Context, p *authctx.Principal, id int64, comment string) (*ApprovalView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.ApprovalByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	if rec.Status != "pending" {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "该申请已处理"})
	}
	if strings.EqualFold(strings.TrimSpace(rec.RequestedBy), strings.TrimSpace(p.Username)) {
		return nil, errcode.PermissionDenied.WithDetails(map[string]string{"reason": "轮换必须由另一名复核人批准"})
	}
	info, err := l.RotateKey(ctx, rec.Purpose, p.Username)
	if err != nil {
		return nil, err
	}
	resultVersion := info.Version
	now := time.Now().UTC()
	if err := store.DecideApproval(ctx, store.DB, id, "approved", p.Username, strings.TrimSpace(comment), &resultVersion, now); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	_ = store.SetKeyReview(ctx, rec.Purpose, info.Version, p.Username, now)
	rec.Status, rec.ReviewedBy, rec.ReviewedAt = "approved", p.Username, &now
	rec.ReviewComment, rec.ResultVersion, rec.UpdatedAt = strings.TrimSpace(comment), &resultVersion, now
	ev := event(consts.ActionApprovalApproved, "crypto_approval", idStr(id))
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"purpose": rec.Purpose, "version": resultVersion, "requestedBy": rec.RequestedBy, "reviewedBy": p.Username}
	l.record(ctx, ev)
	view := approvalView(*rec)
	return &view, nil
}

// RejectKeyRotation closes a pending request without touching keys.
func (l *Logic) RejectKeyRotation(ctx context.Context, p *authctx.Principal, id int64, comment string) (*ApprovalView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.ApprovalByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	if rec.Status != "pending" {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "该申请已处理"})
	}
	if strings.EqualFold(strings.TrimSpace(rec.RequestedBy), strings.TrimSpace(p.Username)) {
		return nil, errcode.PermissionDenied.WithDetails(map[string]string{"reason": "申请人不能复核自己的申请"})
	}
	now := time.Now().UTC()
	if err := store.DecideApproval(ctx, store.DB, id, "rejected", p.Username, strings.TrimSpace(comment), nil, now); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	rec.Status, rec.ReviewedBy, rec.ReviewedAt = "rejected", p.Username, &now
	rec.ReviewComment, rec.UpdatedAt = strings.TrimSpace(comment), now
	ev := event(consts.ActionApprovalRejected, "crypto_approval", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"purpose": rec.Purpose, "reason": rec.Reason, "reviewedBy": p.Username}
	l.record(ctx, ev)
	view := approvalView(*rec)
	return &view, nil
}

// GenerateKey creates and activates a new key version, recording a distinct
// generation audit event. Existing versions remain decryptable.
func (l *Logic) GenerateKey(ctx context.Context, p *authctx.Principal, purpose string) (cryptosvc.KeyInfo, error) {
	parsed, err := validPurpose(purpose)
	if err != nil {
		return cryptosvc.KeyInfo{}, err
	}
	info, err := l.Crypto.RotateKey(ctx, parsed, p.Username)
	if err != nil {
		return cryptosvc.KeyInfo{}, asAPIError(err, errcode.CryptoUnavailable)
	}
	_ = l.SyncCryptoKeys(ctx)
	ev := event(consts.ActionKeyGenerated, "crypto_key", purpose)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"purpose": purpose, "version": info.Version, "generatedBy": p.Username}
	l.record(ctx, ev)
	return info, nil
}
