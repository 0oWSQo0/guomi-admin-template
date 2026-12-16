package dao

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"gmcms.local/server/internal/model/entity"
)

// ---- Baseline ----

func (s *Store) ListComplianceItems(ctx context.Context, version string) ([]entity.ComplianceItem, error) {
	var out []entity.ComplianceItem
	query := `SELECT id, category, title, requirement, evidence_method, mandatory, weight, baseline_version, sort
		FROM sys_compliance_item`
	args := []any{}
	if version != "" {
		query += " WHERE baseline_version = ?"
		args = append(args, version)
	}
	query += " ORDER BY sort, id"
	err := s.DB.GetScan(ctx, &out, query, args...)
	return out, err
}

func (s *Store) UpsertComplianceItem(ctx context.Context, q Querier, it entity.ComplianceItem) error {
	clause := s.D.UpsertClause([]string{"id"},
		[]string{"category", "title", "requirement", "evidence_method", "mandatory", "weight", "baseline_version", "sort"})
	_, err := q.Exec(ctx, `INSERT INTO sys_compliance_item
		(id, category, title, requirement, evidence_method, mandatory, weight, baseline_version, sort)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`+clause,
		it.ID, it.Category, it.Title, it.Requirement, it.EvidenceMethod,
		s.D.Boolean(it.Mandatory), it.Weight, it.BaselineVersion, it.Sort)
	return err
}

// ---- Assessments ----

func (s *Store) CreateComplianceAssessment(ctx context.Context, q Querier, a *entity.ComplianceAssessment) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_compliance_assessment
		(baseline_version, status, started_by, started_at, total_items, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`,
		a.BaselineVersion, a.Status, a.StartedBy, a.StartedAt, a.TotalItems, a.CreatedAt, a.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) InsertComplianceResults(ctx context.Context, q Querier, assessmentID int64, itemIDs []int, now time.Time) error {
	for _, itemID := range itemIDs {
		if _, err := q.Exec(ctx, `INSERT INTO sys_compliance_result (assessment_id, item_id, result, updated_at)
			VALUES (?, ?, '', ?)`, assessmentID, itemID, now); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) GetComplianceAssessment(ctx context.Context, id int64) (*entity.ComplianceAssessment, error) {
	var a entity.ComplianceAssessment
	err := s.DB.GetScan(ctx, &a, `SELECT id, baseline_version, status, started_by, started_at, completed_at,
		total_items, passed_items, partial_items, failed_items, na_items, score, mandatory_failed, conclusion, created_at, updated_at
		FROM sys_compliance_assessment WHERE id = ?`, id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && a.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (s *Store) ListComplianceAssessments(ctx context.Context, offset, limit int) ([]entity.ComplianceAssessment, int, error) {
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_compliance_assessment")
	if err != nil {
		return nil, 0, err
	}
	q, pageArgs := s.D.Paginate(`SELECT id, baseline_version, status, started_by, started_at, completed_at,
		total_items, passed_items, partial_items, failed_items, na_items, score, mandatory_failed, conclusion, created_at, updated_at
		FROM sys_compliance_assessment ORDER BY id DESC`, offset, limit)
	var out []entity.ComplianceAssessment
	if err := s.DB.GetScan(ctx, &out, q, pageArgs...); err != nil {
		return nil, 0, err
	}
	return out, count.Int(), nil
}

func (s *Store) UpdateComplianceAssessment(ctx context.Context, q Querier, a *entity.ComplianceAssessment) error {
	_, err := q.Exec(ctx, `UPDATE sys_compliance_assessment SET status = ?, completed_at = ?, total_items = ?,
		passed_items = ?, partial_items = ?, failed_items = ?, na_items = ?, score = ?, mandatory_failed = ?,
		conclusion = ?, updated_at = ? WHERE id = ?`,
		a.Status, a.CompletedAt, a.TotalItems, a.PassedItems, a.PartialItems, a.FailedItems, a.NAItems,
		a.Score, a.MandatoryFailed, a.Conclusion, a.UpdatedAt, a.ID)
	return err
}

// ---- Results ----

func (s *Store) ListComplianceResults(ctx context.Context, assessmentID int64) ([]entity.ComplianceResult, error) {
	var out []entity.ComplianceResult
	err := s.DB.GetScan(ctx, &out, `SELECT assessment_id, item_id, result, note, evidence_ref, na_reason,
		na_approved_by, na_approved_at, updated_by, updated_at
		FROM sys_compliance_result WHERE assessment_id = ? ORDER BY item_id`, assessmentID)
	return out, err
}

func (s *Store) GetComplianceResult(ctx context.Context, assessmentID int64, itemID int) (*entity.ComplianceResult, error) {
	var r entity.ComplianceResult
	err := s.DB.GetScan(ctx, &r, `SELECT assessment_id, item_id, result, note, evidence_ref, na_reason,
		na_approved_by, na_approved_at, updated_by, updated_at
		FROM sys_compliance_result WHERE assessment_id = ? AND item_id = ?`, assessmentID, itemID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.AssessmentID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func (s *Store) UpdateComplianceResult(ctx context.Context, q Querier, r *entity.ComplianceResult) error {
	_, err := q.Exec(ctx, `UPDATE sys_compliance_result SET result = ?, note = ?, evidence_ref = ?, na_reason = ?,
		na_approved_by = ?, na_approved_at = ?, updated_by = ?, updated_at = ?
		WHERE assessment_id = ? AND item_id = ?`,
		r.Result, r.Note, r.EvidenceRef, r.NAReason, r.NAApprovedBy, r.NAApprovedAt, r.UpdatedBy, r.UpdatedAt,
		r.AssessmentID, r.ItemID)
	return err
}

func (s *Store) ApproveNAResult(ctx context.Context, q Querier, assessmentID int64, itemID int, approver, reason string, now time.Time) error {
	_, err := q.Exec(ctx, `UPDATE sys_compliance_result SET na_approved_by = ?, na_approved_at = ?, na_reason = ?, updated_at = ?
		WHERE assessment_id = ? AND item_id = ?`, approver, now, reason, now, assessmentID, itemID)
	return err
}

// ---- Evidence ----

func (s *Store) InsertComplianceEvidence(ctx context.Context, q Querier, e *entity.ComplianceEvidence) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_compliance_evidence
		(assessment_id, item_id, evidence_type, name, content, content_hash, collected_by, collected_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		e.AssessmentID, e.ItemID, e.EvidenceType, e.Name, e.Content, e.ContentHash, e.CollectedBy, e.CollectedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) ListComplianceEvidence(ctx context.Context, assessmentID int64) ([]entity.ComplianceEvidence, error) {
	var out []entity.ComplianceEvidence
	err := s.DB.GetScan(ctx, &out, `SELECT id, assessment_id, item_id, evidence_type, name, content, content_hash, collected_by, collected_at
		FROM sys_compliance_evidence WHERE assessment_id = ? ORDER BY id`, assessmentID)
	return out, err
}
