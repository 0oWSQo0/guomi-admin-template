package logic

import (
	"context"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// Account governance issue types (AUTHZ-06 / N01 / O01).
const (
	IssueDefaultName     = "default_name"
	IssueDefaultPassword = "default_password"
	IssueSharedAccount   = "shared_account"
	IssueLongUnused      = "long_unused"
)

var defaultUsernames = map[string]bool{
	"admin": true, "administrator": true, "root": true, "test": true,
	"demo": true, "guest": true, "user": true, "operator": true,
}

var sharedKeywords = []string{"共享", "共用", "公用", "share", "shared", "public", "common"}

// GovernanceFindingView is the API representation of one finding.
type GovernanceFindingView struct {
	ID          int64      `json:"id"`
	UserID      int64      `json:"userId"`
	Username    string     `json:"username"`
	DisplayName string     `json:"displayName"`
	DeptID      int64      `json:"deptId"`
	IssueType   string     `json:"issueType"`
	Severity    string     `json:"severity"`
	Status      string     `json:"status"`
	Note        string     `json:"note"`
	Evidence    string     `json:"evidence"`
	DetectedAt  time.Time  `json:"detectedAt"`
	HandledBy   string     `json:"handledBy,omitempty"`
	HandledAt   *time.Time `json:"handledAt,omitempty"`
}

// GovernanceList is a paginated finding list.
type GovernanceList struct {
	Total int                     `json:"total"`
	Page  int                     `json:"page"`
	Size  int                     `json:"size"`
	Items []GovernanceFindingView `json:"items"`
}

// GovernanceScanResult summarises one scan run.
type GovernanceScanResult struct {
	ScannedAt time.Time      `json:"scannedAt"`
	Findings  int            `json:"findings"`
	ByType    map[string]int `json:"byType"`
	OpenTotal int            `json:"openTotal"`
}

func isSharedName(username, displayName string) bool {
	lower := strings.ToLower(username + " " + displayName)
	for _, kw := range sharedKeywords {
		if strings.Contains(lower, kw) {
			return true
		}
	}
	return false
}

// ScanGovernanceAccounts identifies default, shared and long-unused accounts.
func (l *Logic) ScanGovernanceAccounts(ctx context.Context, p *authctx.Principal) (*GovernanceScanResult, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	users, err := store.ListGovernanceUsers(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	cutoff := time.Now().UTC().AddDate(0, 0, -180)
	if raw, err := store.ConfigValue(ctx, "security.governance.long_unused_days"); err == nil && raw != "" {
		if days, err := parsePositiveInt(raw); err == nil && days > 0 {
			cutoff = time.Now().UTC().AddDate(0, 0, -days)
		}
	}
	result := &GovernanceScanResult{ScannedAt: Now(), ByType: map[string]int{}}
	now := Now()
	err = store.Tx(ctx, func(q dao.Querier) error {
		for _, u := range users {
			findings := l.classifyAccount(u, cutoff)
			for issue, evidence := range findings {
				severity := severityFor(issue)
				if err := store.UpsertGovernanceFinding(ctx, q, u.ID, issue, severity, evidence, now); err != nil {
					return err
				}
				result.ByType[issue]++
				result.Findings++
			}
		}
		return nil
	})
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	open, err := store.CountOpenGovernanceFindings(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	result.OpenTotal = open
	ev := event(consts.ActionGovernanceScanned, "account_governance", "scan")
	ev.Detail = map[string]any{"findings": result.Findings, "byType": result.ByType, "openTotal": open}
	l.record(ctx, ev)
	return result, nil
}

func (l *Logic) classifyAccount(u dao.GovernanceUser, cutoff time.Time) map[string]string {
	out := map[string]string{}
	if defaultUsernames[strings.ToLower(u.Username)] {
		out[IssueDefaultName] = "账号名属于默认/演示账号命名（" + u.Username + "），应改名或禁用"
	}
	if u.MustChangePassword {
		out[IssueDefaultPassword] = "账号仍处于首次登录/重置后未改密状态，默认口令不得进入系统"
	}
	if isSharedName(u.Username, u.DisplayName) {
		out[IssueSharedAccount] = "账号名或显示名包含共享/公用标识，应改为实名账号"
	}
	if u.Status == consts.UserActive {
		last := u.CreatedAt
		if u.LastLoginAt != nil {
			last = *u.LastLoginAt
		}
		if last.Before(cutoff) {
			out[IssueLongUnused] = "超过 180 天未登录（最近活动 " + last.Format("2006-01-02") + "）"
		}
	}
	return out
}

func severityFor(issue string) string {
	switch issue {
	case IssueDefaultPassword:
		return consts.RiskCritical
	case IssueDefaultName, IssueSharedAccount:
		return consts.RiskHigh
	default:
		return consts.RiskMedium
	}
}

func parsePositiveInt(raw string) (int, error) {
	n := 0
	for _, c := range strings.TrimSpace(raw) {
		if c < '0' || c > '9' {
			return 0, errcode.InvalidArgument
		}
		n = n*10 + int(c-'0')
	}
	return n, nil
}

// ListGovernanceFindings returns a filtered page.
func (l *Logic) ListGovernanceFindings(ctx context.Context, status string, page, size int) (*GovernanceList, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	offset, limit := normalizePage(page, size)
	rows, total, err := store.ListGovernanceFindings(ctx, strings.TrimSpace(status), offset, limit)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if page <= 0 {
		page = 1
	}
	items := make([]GovernanceFindingView, 0, len(rows))
	for _, r := range rows {
		items = append(items, toGovernanceView(r))
	}
	return &GovernanceList{Total: total, Page: page, Size: limit, Items: items}, nil
}

func toGovernanceView(r dao.GovernanceRow) GovernanceFindingView {
	return GovernanceFindingView{
		ID: r.ID, UserID: r.UserID, Username: r.Username, DisplayName: r.DisplayName, DeptID: r.DeptID,
		IssueType: r.IssueType, Severity: r.Severity, Status: r.Status, Note: r.Note, Evidence: r.Evidence,
		DetectedAt: r.DetectedAt, HandledBy: r.HandledBy, HandledAt: r.HandledAt,
	}
}

// HandleGovernanceInput is the remediation action.
type HandleGovernanceInput struct {
	Action      string `json:"action"`
	Note        string `json:"note"`
	NewUsername string `json:"newUsername"`
}

// HandleGovernanceFinding applies disable/rename/reset_password/mark_shared/ignore.
func (l *Logic) HandleGovernanceFinding(ctx context.Context, p *authctx.Principal, id int64, in HandleGovernanceInput) (*GovernanceFindingView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	finding, err := store.GovernanceFindingByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if finding == nil {
		return nil, errcode.NotFound
	}
	if finding.Status != "open" {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "该发现项已处置"})
	}
	action := strings.TrimSpace(in.Action)
	note := strings.TrimSpace(in.Note)
	if len([]rune(note)) > 200 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"note": "不超过 200 字"})
	}
	status := "handled"
	switch action {
	case "disable":
		if finding.UserID == p.UserID {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"action": "不能停用当前登录账号"})
		}
		if err := l.SetUserStatus(ctx, p, finding.UserID, consts.UserDisabled); err != nil {
			return nil, err
		}
	case "rename":
		newName := strings.TrimSpace(in.NewUsername)
		if !usernamePattern.MatchString(newName) {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"newUsername": "3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线"})
		}
		if err := store.SetUsername(ctx, store.DB, finding.UserID, newName, Now()); err != nil {
			if dao.IsDuplicate(err) {
				return nil, errcode.Conflict.WithDetails(map[string]string{"newUsername": "账号名已存在"})
			}
			return nil, errcode.Internal.Wrap(err)
		}
		_ = store.RevokeSessionsForUser(ctx, store.DB, finding.UserID, "governance_rename")
	case "reset_password":
		if err := store.RequirePasswordChange(ctx, store.DB, finding.UserID, Now()); err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		_ = store.RevokeSessionsForUser(ctx, store.DB, finding.UserID, "governance_reset")
	case "mark_shared":
		if note == "" {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"note": "标记共享账号必须填写处置说明"})
		}
	case "ignore":
		status = "ignored"
	default:
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"action": "仅支持 disable/rename/reset_password/mark_shared/ignore"})
	}
	if err := store.MarkGovernanceHandled(ctx, store.DB, id, status, note, p.Username, Now()); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionGovernanceHandled, "account_governance", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{
		"userId": finding.UserID, "username": finding.Username, "issueType": finding.IssueType,
		"action": action, "status": status, "note": note,
	}
	l.record(ctx, ev)
	updated, err := store.GovernanceFindingByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	view := toGovernanceView(*updated)
	return &view, nil
}
