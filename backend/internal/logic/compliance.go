package logic

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/baseline"
	"gmcms.local/server/internal/pkg/compliancepkg"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
)

// BaselineView is the published 64-item baseline.
type BaselineView struct {
	Version   string                  `json:"version"`
	Total     int                     `json:"total"`
	Mandatory int                     `json:"mandatory"`
	Threshold float64                 `json:"threshold"`
	Items     []entity.ComplianceItem `json:"items"`
}

// AssessmentItemView merges a baseline item with its result.
type AssessmentItemView struct {
	entity.ComplianceItem
	Result       string     `json:"result"`
	Note         string     `json:"note"`
	EvidenceRef  string     `json:"evidenceRef"`
	NAReason     string     `json:"naReason"`
	NAApprovedBy string     `json:"naApprovedBy"`
	NAApprovedAt *time.Time `json:"naApprovedAt,omitempty"`
}

// AssessmentView is a full self-check with items.
type AssessmentView struct {
	entity.ComplianceAssessment
	Items         []AssessmentItemView `json:"items"`
	EvidenceCount int                  `json:"evidenceCount"`
}

// ComplianceBaseline returns the locked baseline.
func (l *Logic) ComplianceBaseline(ctx context.Context) (*BaselineView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	items, err := store.ListComplianceItems(ctx, baseline.Version)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if len(items) == 0 {
		for _, it := range baseline.Items() {
			items = append(items, entity.ComplianceItem{
				ID: it.ID, Category: it.Category, Title: it.Title, Requirement: it.Requirement,
				EvidenceMethod: it.EvidenceMethod, Mandatory: it.Mandatory, Weight: it.Weight,
				BaselineVersion: baseline.Version, Sort: it.ID,
			})
		}
	}
	mandatory := 0
	for _, it := range items {
		if it.Mandatory {
			mandatory++
		}
	}
	return &BaselineView{
		Version: baseline.Version, Total: len(items), Mandatory: mandatory, Threshold: 90,
		Items: withComplianceMapping(items),
	}, nil
}

// withComplianceMapping attaches the indicator-control-config-implementation-
// evidence mapping to each baseline item (COMP-02).
func withComplianceMapping(items []entity.ComplianceItem) []entity.ComplianceItem {
	for i := range items {
		m := baseline.MappingFor(items[i].ID)
		items[i].DengbaoControls = m.DengbaoControls
		items[i].MipingControls = m.MipingControls
		items[i].ConfigItems = m.ConfigItems
		items[i].Implementations = m.Implementations
		items[i].EvidenceRefs = m.EvidenceRefs
		items[i].MappingComplete = baseline.MappingComplete(m)
	}
	return items
}

func (l *Logic) assessmentItems(ctx context.Context) ([]entity.ComplianceItem, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	items, err := store.ListComplianceItems(ctx, baseline.Version)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if len(items) > 0 {
		return withComplianceMapping(items), nil
	}
	for _, it := range baseline.Items() {
		items = append(items, entity.ComplianceItem{
			ID: it.ID, Category: it.Category, Title: it.Title, Requirement: it.Requirement,
			EvidenceMethod: it.EvidenceMethod, Mandatory: it.Mandatory, Weight: it.Weight,
			BaselineVersion: baseline.Version, Sort: it.ID,
		})
	}
	return withComplianceMapping(items), nil
}

// CreateAssessment starts a new in-progress self-check.
func (l *Logic) CreateAssessment(ctx context.Context, p *authctx.Principal) (*AssessmentView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	items, err := l.assessmentItems(ctx)
	if err != nil {
		return nil, err
	}
	now := Now()
	a := &entity.ComplianceAssessment{
		BaselineVersion: baseline.Version, Status: "in_progress", StartedBy: p.Username,
		StartedAt: now, TotalItems: len(items), CreatedAt: now, UpdatedAt: now,
	}
	var id int64
	ids := make([]int, 0, len(items))
	for _, it := range items {
		ids = append(ids, it.ID)
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		var err error
		id, err = store.CreateComplianceAssessment(ctx, q, a)
		if err != nil {
			return err
		}
		return store.InsertComplianceResults(ctx, q, id, ids, now)
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionComplianceCreated, "compliance_assessment", idStr(id))
	ev.Detail = map[string]any{"baselineVersion": baseline.Version, "items": len(items)}
	l.record(ctx, ev)
	return l.GetAssessment(ctx, id)
}

// ListAssessments returns a page of assessment headers.
func (l *Logic) ListAssessments(ctx context.Context, page, size int) (map[string]any, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	offset, limit := normalizePage(page, size)
	list, total, err := store.ListComplianceAssessments(ctx, offset, limit)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if page <= 0 {
		page = 1
	}
	return map[string]any{"total": total, "page": page, "size": limit, "items": list}, nil
}

// GetAssessment returns one assessment with all item results.
func (l *Logic) GetAssessment(ctx context.Context, id int64) (*AssessmentView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	a, err := store.GetComplianceAssessment(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if a == nil {
		return nil, errcode.NotFound
	}
	items, err := l.assessmentItems(ctx)
	if err != nil {
		return nil, err
	}
	results, err := store.ListComplianceResults(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	byID := map[int]entity.ComplianceResult{}
	for _, r := range results {
		byID[r.ItemID] = r
	}
	views := make([]AssessmentItemView, 0, len(items))
	for _, it := range items {
		r := byID[it.ID]
		views = append(views, AssessmentItemView{
			ComplianceItem: it, Result: r.Result, Note: r.Note, EvidenceRef: r.EvidenceRef,
			NAReason: r.NAReason, NAApprovedBy: r.NAApprovedBy, NAApprovedAt: r.NAApprovedAt,
		})
	}
	evidence, err := store.ListComplianceEvidence(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	return &AssessmentView{ComplianceAssessment: *a, Items: views, EvidenceCount: len(evidence)}, nil
}

// UpdateItemInput is the per-item assessment form.
type UpdateItemInput struct {
	Result      string `json:"result"`
	Note        string `json:"note"`
	EvidenceRef string `json:"evidenceRef"`
	NAReason    string `json:"naReason"`
}

// UpdateAssessmentItem records P/A/F/NA for one baseline item.
func (l *Logic) UpdateAssessmentItem(ctx context.Context, p *authctx.Principal, assessmentID int64, itemID int, in UpdateItemInput) (*AssessmentItemView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	a, err := store.GetComplianceAssessment(ctx, assessmentID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if a == nil {
		return nil, errcode.NotFound
	}
	if a.Status != "in_progress" {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "自检已完成，不能修改结果"})
	}
	result := strings.ToUpper(strings.TrimSpace(in.Result))
	switch result {
	case "P", "A", "F", "NA":
	default:
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"result": "仅支持 P/A/F/NA"})
	}
	note := strings.TrimSpace(in.Note)
	if len([]rune(note)) > 500 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"note": "不超过 500 字"})
	}
	current, err := store.GetComplianceResult(ctx, assessmentID, itemID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if current == nil {
		return nil, errcode.NotFound
	}
	naReason := strings.TrimSpace(in.NAReason)
	approvedBy, approvedAt := current.NAApprovedBy, current.NAApprovedAt
	if result != "NA" {
		naReason, approvedBy, approvedAt = "", "", nil
	} else {
		if naReason == "" {
			naReason = current.NAReason
		}
		if naReason == "" {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"naReason": "N/A 必须填写书面理由"})
		}
		if current.Result == "NA" && current.NAReason == naReason {
			// keep approval only when the reason is unchanged
		} else {
			approvedBy, approvedAt = "", nil
		}
	}
	now := Now()
	current.Result = result
	current.Note = note
	current.EvidenceRef = strings.TrimSpace(in.EvidenceRef)
	current.NAReason = naReason
	current.NAApprovedBy = approvedBy
	current.NAApprovedAt = approvedAt
	current.UpdatedBy = p.Username
	current.UpdatedAt = now
	if err := store.UpdateComplianceResult(ctx, store.DB, current); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if _, err := store.DB.Exec(ctx, "UPDATE sys_compliance_assessment SET updated_at = ? WHERE id = ?", now, assessmentID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionComplianceUpdated, "compliance_assessment", idStr(assessmentID))
	ev.Detail = map[string]any{"itemId": itemID, "result": result, "naReason": naReason}
	l.record(ctx, ev)
	view, err := l.GetAssessment(ctx, assessmentID)
	if err != nil {
		return nil, err
	}
	for _, it := range view.Items {
		if it.ID == itemID {
			return &it, nil
		}
	}
	return nil, errcode.NotFound
}

// ApproveNAInput is the security administrator written approval.
type ApproveNAInput struct {
	Reason string `json:"reason"`
}

// ApproveNA records the written approval required by COMP-01.
func (l *Logic) ApproveNA(ctx context.Context, p *authctx.Principal, assessmentID int64, itemID int, in ApproveNAInput) (*AssessmentItemView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"reason": "必须填写审批理由"})
	}
	current, err := store.GetComplianceResult(ctx, assessmentID, itemID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if current == nil {
		return nil, errcode.NotFound
	}
	if current.Result != "NA" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"result": "仅 N/A 项需要审批"})
	}
	now := Now()
	if err := store.ApproveNAResult(ctx, store.DB, assessmentID, itemID, p.Username, reason, now); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionComplianceNAApprove, "compliance_assessment", idStr(assessmentID))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"itemId": itemID, "reason": reason}
	l.record(ctx, ev)
	view, err := l.GetAssessment(ctx, assessmentID)
	if err != nil {
		return nil, err
	}
	for _, it := range view.Items {
		if it.ID == itemID {
			return &it, nil
		}
	}
	return nil, errcode.NotFound
}

type evidenceBlock struct {
	Type    string `json:"type"`
	Name    string `json:"name"`
	Content any    `json:"content"`
}

// CollectEvidence snapshots configuration, keys, certificates, field policies,
// devices and audit statistics. The collection itself is audited.
func (l *Logic) CollectEvidence(ctx context.Context, p *authctx.Principal, assessmentID int64) (map[string]any, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	a, err := store.GetComplianceAssessment(ctx, assessmentID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if a == nil {
		return nil, errcode.NotFound
	}
	configs, err := store.ListConfigs(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	keys, err := l.Crypto.Keys(ctx)
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	certs, err := store.ListCertificates(ctx, "", "")
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	certMeta := make([]map[string]any, 0, len(certs))
	for _, c := range certs {
		certMeta = append(certMeta, map[string]any{
			"id": c.ID, "name": c.Name, "usage": c.Usage, "subject": c.Subject,
			"issuer": c.Issuer, "serialNumber": c.SerialNumber, "fingerprint": c.Fingerprint,
			"algorithm": c.Algorithm, "notBefore": c.NotBefore, "notAfter": c.NotAfter, "status": c.Status,
		})
	}
	fields, err := store.ListFieldPolicies(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	devices, err := store.ListDevices(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	users, err := store.ListGovernanceUsers(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	roles, err := store.ListRoles(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	perms, err := store.ListPermissions(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	audit30, err := store.CountAuditEvents(ctx, time.Now().UTC().AddDate(0, 0, -30))
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	openFindings, err := store.CountOpenGovernanceFindings(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	blocks := []evidenceBlock{
		{"config_snapshot", "安全配置快照", configs},
		{"key_inventory", "密钥清单（仅元数据）", keys},
		{"certificate_chain", "证书链台账（无私钥）", certMeta},
		{"field_inventory", "加密与脱敏字段清单", fields},
		{"device_inventory", "密码设备清单", devices},
		{"audit_summary", "审计样本统计（近 30 天）", map[string]any{"events30d": audit30, "generatedAt": Now()}},
		{"account_summary", "账号与授权摘要", map[string]any{
			"users": len(users), "roles": len(roles), "permissions": len(perms), "openGovernanceFindings": openFindings,
		}},
	}
	now := Now()
	created := make([]map[string]any, 0, len(blocks))
	if err := store.Tx(ctx, func(q dao.Querier) error {
		for _, b := range blocks {
			raw, err := json.Marshal(b.Content)
			if err != nil {
				return err
			}
			digest := hex.EncodeToString(l.Crypto.Hash(raw))
			e := &entity.ComplianceEvidence{
				AssessmentID: assessmentID, ItemID: 0, EvidenceType: b.Type, Name: b.Name,
				Content: string(raw), ContentHash: digest, CollectedBy: p.Username, CollectedAt: now,
			}
			id, err := store.InsertComplianceEvidence(ctx, q, e)
			if err != nil {
				return err
			}
			created = append(created, map[string]any{"id": id, "type": b.Type, "name": b.Name, "contentHash": digest})
		}
		return nil
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionEvidenceCollected, "compliance_assessment", idStr(assessmentID))
	ev.Detail = map[string]any{"blocks": created, "count": len(created)}
	l.record(ctx, ev)
	return map[string]any{"assessmentId": assessmentID, "collected": len(created), "blocks": created}, nil
}

// CompleteAssessment computes the weighted score, mandatory failures and the
// conclusion. Unapproved N/A items are counted as failures.
func (l *Logic) CompleteAssessment(ctx context.Context, p *authctx.Principal, assessmentID int64) (*AssessmentView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	a, err := store.GetComplianceAssessment(ctx, assessmentID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if a == nil {
		return nil, errcode.NotFound
	}
	if a.Status != "in_progress" {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "自检已完成"})
	}
	items, err := l.assessmentItems(ctx)
	if err != nil {
		return nil, err
	}
	results, err := store.ListComplianceResults(ctx, assessmentID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	byID := map[int]entity.ComplianceResult{}
	for _, r := range results {
		byID[r.ItemID] = r
	}
	var passed, partial, failed, na, mandatoryFailed int
	var passWeight, partialWeight, failWeight int
	for _, it := range items {
		r, ok := byID[it.ID]
		if !ok || r.Result == "" {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"itemId": fmt.Sprintf("%d 未填报结果", it.ID)})
		}
		w := it.Weight
		if w <= 0 {
			w = 1
		}
		resolved := r.Result
		if resolved == "NA" && r.NAApprovedBy == "" {
			resolved = "F"
		}
		switch resolved {
		case "P":
			passed++
			passWeight += w
		case "A":
			partial++
			partialWeight += w
		case "NA":
			na++
			continue
		default:
			failed++
			failWeight += w
		}
		if it.Mandatory && resolved != "P" {
			mandatoryFailed++
		}
	}
	denominator := passWeight + partialWeight + failWeight
	score := 0.0
	if denominator > 0 {
		score = float64(passWeight) / float64(denominator) * 100
	}
	score = float64(int(score*100+0.5)) / 100
	conclusion := "failed"
	switch {
	case mandatoryFailed > 0:
		conclusion = "failed"
	case score >= 90:
		conclusion = "passed"
	case score >= 80:
		conclusion = "conditional"
	}
	now := Now()
	a.Status = "completed"
	a.CompletedAt = &now
	a.TotalItems = len(items)
	a.PassedItems = passed
	a.PartialItems = partial
	a.FailedItems = failed
	a.NAItems = na
	a.Score = score
	a.MandatoryFailed = mandatoryFailed
	a.Conclusion = conclusion
	a.UpdatedAt = now
	if err := store.UpdateComplianceAssessment(ctx, store.DB, a); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionComplianceCompleted, "compliance_assessment", idStr(assessmentID))
	ev.Detail = map[string]any{
		"score": score, "mandatoryFailed": mandatoryFailed, "conclusion": conclusion,
		"passed": passed, "partial": partial, "failed": failed, "na": na,
	}
	l.record(ctx, ev)
	return l.GetAssessment(ctx, assessmentID)
}

// ExportPackage builds, signs and stores the offline evidence package.
func (l *Logic) ExportPackage(ctx context.Context, p *authctx.Principal, assessmentID int64) (map[string]any, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	a, err := store.GetComplianceAssessment(ctx, assessmentID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if a == nil {
		return nil, errcode.NotFound
	}
	view, err := l.GetAssessment(ctx, assessmentID)
	if err != nil {
		return nil, err
	}
	evRows, err := store.ListComplianceEvidence(ctx, assessmentID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	payload := compliancepkg.Payload{
		PackageID:       "cmp-" + idStr(assessmentID) + "-" + fmt.Sprintf("%d", time.Now().Unix()),
		AssessmentID:    assessmentID,
		BaselineVersion: a.BaselineVersion,
		GeneratedAt:     Now(),
		GeneratedBy:     p.Username,
		Scope:           "application-side baseline " + a.BaselineVersion,
		Assessment:      *a,
		Items:           make([]compliancepkg.Item, 0, len(view.Items)),
		Evidence:        make([]compliancepkg.Evidence, 0, len(evRows)),
	}
	for _, it := range view.Items {
		payload.Items = append(payload.Items, compliancepkg.Item{
			ID: it.ID, Category: it.Category, Title: it.Title, Requirement: it.Requirement,
			EvidenceMethod: it.EvidenceMethod, Mandatory: it.Mandatory, Weight: it.Weight,
			Result: it.Result, Note: it.Note, EvidenceRef: it.EvidenceRef,
			NAReason: it.NAReason, NAApprovedBy: it.NAApprovedBy, NAApprovedAt: it.NAApprovedAt,
			DengbaoControls: it.DengbaoControls, MipingControls: it.MipingControls,
			ConfigItems: it.ConfigItems, Implementations: it.Implementations,
			EvidenceRefs: it.EvidenceRefs, MappingComplete: it.MappingComplete,
		})
	}
	for _, e := range evRows {
		content := json.RawMessage(e.Content)
		if !json.Valid(content) {
			quoted, _ := json.Marshal(e.Content)
			content = quoted
		}
		payload.Evidence = append(payload.Evidence, compliancepkg.Evidence{
			ID: e.ID, ItemID: e.ItemID, Type: e.EvidenceType, Name: e.Name,
			ContentHash: e.ContentHash, Content: content, CollectedBy: e.CollectedBy, CollectedAt: e.CollectedAt,
		})
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	// Sign the canonical payload bytes so an offline verifier that reads the
	// pretty-printed file recomputes the same SM3 digest (D-03).
	canonical := compliancepkg.Canonical(raw)
	digest := hex.EncodeToString(l.Crypto.Hash(canonical))
	sig, err := l.Crypto.Sign(cryptosvc.PurposeAuditSign, []byte(digest))
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	pub, _ := l.Crypto.SignPublicKey(cryptosvc.PurposeAuditSign)
	env := &compliancepkg.Envelope{
		Payload: canonical, Digest: digest, Signature: base64.StdEncoding.EncodeToString(sig),
		PublicKey: base64.StdEncoding.EncodeToString(pub), Algorithm: compliancepkg.Algorithm,
	}
	dir := filepath.Join(l.Cfg.Install.DataDir, "compliance")
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	filePath := filepath.Join(dir, "assessment-"+idStr(assessmentID)+".json")
	pretty, _ := json.MarshalIndent(env, "", "  ")
	if err := os.WriteFile(filePath, pretty, 0o640); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionCompliancePackage, "compliance_assessment", idStr(assessmentID))
	ev.Detail = map[string]any{"digest": digest, "filePath": filePath, "items": len(payload.Items), "evidence": len(payload.Evidence)}
	l.record(ctx, ev)
	return map[string]any{"package": env, "filePath": filePath}, nil
}

// VerifyPackage checks the digest and signature of an uploaded package.
func (l *Logic) VerifyPackage(ctx context.Context, env *compliancepkg.Envelope) (*compliancepkg.Verification, error) {
	if env == nil || len(env.Payload) == 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"package": "不能为空"})
	}
	result := compliancepkg.Verify(l.Crypto, env)
	ev := event(consts.ActionComplianceVerified, "compliance_package", result.PackageID)
	if !result.Valid {
		ev = failed(consts.ActionComplianceVerified, "compliance_package", result.PackageID)
		ev.Detail = map[string]any{"reason": result.Reason}
	} else {
		ev.Detail = map[string]any{"assessmentId": result.AssessmentID, "digest": result.ActualDigest}
	}
	l.record(ctx, ev)
	return &result, nil
}
