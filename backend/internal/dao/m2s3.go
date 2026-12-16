package dao

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
)

// ---- Export requests (DATA-05) ----

type ExportFilter struct {
	Status      string
	RequestedBy string
	Resource    string
	Offset      int
	Limit       int
}

func (s *Store) InsertExportRequest(ctx context.Context, q Querier, r *entity.ExportRequest) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_export_request
		(resource, format, query_summary, reason, row_count, status, requested_by, requested_at,
		 watermark_params, expires_at, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		r.Resource, r.Format, r.QuerySummary, r.Reason, r.RowCount, r.Status, r.RequestedBy, r.RequestedAt,
		r.WatermarkParams, r.ExpiresAt, r.CreatedAt, r.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

const exportColumns = `SELECT id, resource, format, query_summary, reason, row_count, status,
	requested_by, requested_at, reviewed_by, reviewed_at, review_comment, watermark_params,
	file_path, file_hash, file_bytes, downloaded_at, download_count, expires_at, created_at, updated_at
	FROM sys_export_request`

func (s *Store) ExportRequestByID(ctx context.Context, id int64) (*entity.ExportRequest, error) {
	var r entity.ExportRequest
	err := s.DB.GetScan(ctx, &r, exportColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func (s *Store) ListExportRequests(ctx context.Context, f ExportFilter) ([]entity.ExportRequest, int, error) {
	where := []string{"1=1"}
	args := []any{}
	if f.Status != "" {
		where = append(where, "status = ?")
		args = append(args, f.Status)
	}
	if f.RequestedBy != "" {
		where = append(where, "requested_by = ?")
		args = append(args, f.RequestedBy)
	}
	if f.Resource != "" {
		where = append(where, "resource = ?")
		args = append(args, f.Resource)
	}
	cond := strings.Join(where, " AND ")
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_export_request WHERE "+cond, args...)
	if err != nil {
		return nil, 0, err
	}
	query, pageArgs := s.D.Paginate(exportColumns+" WHERE "+cond+" ORDER BY id DESC", f.Offset, f.Limit)
	var out []entity.ExportRequest
	if err := s.DB.GetScan(ctx, &out, query, append(args, pageArgs...)...); err != nil {
		return nil, 0, err
	}
	return out, count.Int(), nil
}

func (s *Store) SetExportReview(ctx context.Context, q Querier, id int64, status, reviewedBy, comment string, reviewedAt, expiresAt *time.Time) error {
	_, err := q.Exec(ctx, `UPDATE sys_export_request SET status = ?, reviewed_by = ?, reviewed_at = ?,
		review_comment = ?, expires_at = ?, updated_at = ? WHERE id = ?`,
		status, reviewedBy, reviewedAt, comment, expiresAt, time.Now().UTC(), id)
	return err
}

func (s *Store) SetExportDownload(ctx context.Context, q Querier, id int64, filePath, fileHash string, fileBytes int64, at time.Time) error {
	_, err := q.Exec(ctx, `UPDATE sys_export_request SET status = 'downloaded', file_path = ?, file_hash = ?,
		file_bytes = ?, downloaded_at = ?, download_count = download_count + 1, updated_at = ? WHERE id = ?`,
		filePath, fileHash, fileBytes, at, at, id)
	return err
}

// ---- Watermark policy (P-01 / UI-07) ----

func (s *Store) ListWatermarkPolicies(ctx context.Context) ([]entity.WatermarkPolicy, error) {
	var out []entity.WatermarkPolicy
	err := s.DB.GetScan(ctx, &out, `SELECT permission_code, enabled, opacity, rotate, fields, include_export,
		updated_by, updated_at FROM sys_watermark_policy ORDER BY permission_code`)
	return out, err
}

func (s *Store) WatermarkPolicy(ctx context.Context, code string) (*entity.WatermarkPolicy, error) {
	var p entity.WatermarkPolicy
	err := s.DB.GetScan(ctx, &p, `SELECT permission_code, enabled, opacity, rotate, fields, include_export,
		updated_by, updated_at FROM sys_watermark_policy WHERE permission_code = ?`, code)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && p.PermissionCode == "") {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *Store) UpsertWatermarkPolicy(ctx context.Context, q Querier, p entity.WatermarkPolicy) error {
	clause := s.D.UpsertClause([]string{"permission_code"},
		[]string{"enabled", "opacity", "rotate", "fields", "include_export", "updated_by", "updated_at"})
	_, err := q.Exec(ctx, `INSERT INTO sys_watermark_policy
		(permission_code, enabled, opacity, rotate, fields, include_export, updated_by, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`+clause,
		p.PermissionCode, s.D.Boolean(p.Enabled), p.Opacity, p.Rotate, p.Fields, s.D.Boolean(p.IncludeExport), p.UpdatedBy, p.UpdatedAt)
	return err
}

// ---- Dictionaries (SYS-03) ----

func (s *Store) ListDictionaries(ctx context.Context, keyword, status string) ([]entity.Dictionary, error) {
	where := []string{"1=1"}
	args := []any{}
	if keyword != "" {
		where = append(where, "(code LIKE ? OR name LIKE ?)")
		kw := "%" + keyword + "%"
		args = append(args, kw, kw)
	}
	if status != "" {
		where = append(where, "status = ?")
		args = append(args, status)
	}
	var out []entity.Dictionary
	err := s.DB.GetScan(ctx, &out, `SELECT id, code, name, category, description, status, builtin,
		created_by, created_at, updated_at FROM sys_dictionary WHERE `+strings.Join(where, " AND ")+` ORDER BY code`, args...)
	return out, err
}

func (s *Store) DictionaryByID(ctx context.Context, id int64) (*entity.Dictionary, error) {
	var d entity.Dictionary
	err := s.DB.GetScan(ctx, &d, `SELECT id, code, name, category, description, status, builtin,
		created_by, created_at, updated_at FROM sys_dictionary WHERE id = ?`, id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && d.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *Store) DictionaryByCode(ctx context.Context, code string) (*entity.Dictionary, error) {
	var d entity.Dictionary
	err := s.DB.GetScan(ctx, &d, `SELECT id, code, name, category, description, status, builtin,
		created_by, created_at, updated_at FROM sys_dictionary WHERE code = ?`, code)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && d.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *Store) InsertDictionary(ctx context.Context, q Querier, d *entity.Dictionary) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_dictionary (code, name, category, description, status, builtin, created_by, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		d.Code, d.Name, d.Category, d.Description, d.Status, s.D.Boolean(d.Builtin), d.CreatedBy, d.CreatedAt, d.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateDictionary(ctx context.Context, q Querier, d *entity.Dictionary) error {
	_, err := q.Exec(ctx, `UPDATE sys_dictionary SET name = ?, category = ?, description = ?, status = ?, updated_at = ? WHERE id = ?`,
		d.Name, d.Category, d.Description, d.Status, d.UpdatedAt, d.ID)
	return err
}

func (s *Store) DeleteDictionary(ctx context.Context, q Querier, id int64) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_dictionary_item WHERE dict_id = ?", id); err != nil {
		return err
	}
	_, err := q.Exec(ctx, "DELETE FROM sys_dictionary WHERE id = ?", id)
	return err
}

func (s *Store) ListDictionaryItems(ctx context.Context, dictID int64) ([]entity.DictionaryItem, error) {
	var out []entity.DictionaryItem
	err := s.DB.GetScan(ctx, &out, `SELECT id, dict_id, label, value, sort, status, extra, created_at, updated_at
		FROM sys_dictionary_item WHERE dict_id = ? ORDER BY sort, id`, dictID)
	return out, err
}

func (s *Store) DictionaryItemByID(ctx context.Context, dictID, id int64) (*entity.DictionaryItem, error) {
	var it entity.DictionaryItem
	err := s.DB.GetScan(ctx, &it, `SELECT id, dict_id, label, value, sort, status, extra, created_at, updated_at
		FROM sys_dictionary_item WHERE id = ? AND dict_id = ?`, id, dictID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && it.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &it, nil
}

func (s *Store) InsertDictionaryItem(ctx context.Context, q Querier, it *entity.DictionaryItem) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_dictionary_item (dict_id, label, value, sort, status, extra, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		it.DictID, it.Label, it.Value, it.Sort, it.Status, it.Extra, it.CreatedAt, it.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateDictionaryItem(ctx context.Context, q Querier, it *entity.DictionaryItem) error {
	_, err := q.Exec(ctx, `UPDATE sys_dictionary_item SET label = ?, value = ?, sort = ?, status = ?, extra = ?, updated_at = ?
		WHERE id = ? AND dict_id = ?`, it.Label, it.Value, it.Sort, it.Status, it.Extra, it.UpdatedAt, it.ID, it.DictID)
	return err
}

func (s *Store) DeleteDictionaryItem(ctx context.Context, q Querier, dictID, id int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_dictionary_item WHERE id = ? AND dict_id = ?", id, dictID)
	return err
}

// ---- Files (SYS-05) ----

func (s *Store) InsertFile(ctx context.Context, q Querier, f *entity.FileObject) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_file
		(original_name, stored_name, path, size_bytes, mime, ext, sha256, category, visibility, scan_status, scan_message, uploaded_by, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		f.OriginalName, f.StoredName, f.Path, f.SizeBytes, f.Mime, f.Ext, f.SHA256, f.Category, f.Visibility,
		f.ScanStatus, f.ScanMessage, f.UploadedBy, f.CreatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

const fileColumns = `SELECT id, original_name, stored_name, path, size_bytes, mime, ext, sha256, category,
	visibility, scan_status, scan_message, uploaded_by, created_at, deleted_at FROM sys_file`

func (s *Store) FileByID(ctx context.Context, id int64) (*entity.FileObject, error) {
	var f entity.FileObject
	err := s.DB.GetScan(ctx, &f, fileColumns+" WHERE id = ? AND deleted_at IS NULL", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && f.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &f, nil
}

type FileFilter struct {
	Keyword    string
	Category   string
	UploadedBy string
	Offset     int
	Limit      int
}

func (s *Store) ListFiles(ctx context.Context, f FileFilter) ([]entity.FileObject, int, error) {
	where := []string{"deleted_at IS NULL"}
	args := []any{}
	if f.Keyword != "" {
		where = append(where, "(original_name LIKE ? OR sha256 = ?)")
		args = append(args, "%"+f.Keyword+"%", f.Keyword)
	}
	if f.Category != "" {
		where = append(where, "category = ?")
		args = append(args, f.Category)
	}
	if f.UploadedBy != "" {
		where = append(where, "uploaded_by = ?")
		args = append(args, f.UploadedBy)
	}
	cond := strings.Join(where, " AND ")
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_file WHERE "+cond, args...)
	if err != nil {
		return nil, 0, err
	}
	query, pageArgs := s.D.Paginate(fileColumns+" WHERE "+cond+" ORDER BY id DESC", f.Offset, f.Limit)
	var out []entity.FileObject
	if err := s.DB.GetScan(ctx, &out, query, append(args, pageArgs...)...); err != nil {
		return nil, 0, err
	}
	return out, count.Int(), nil
}

func (s *Store) SoftDeleteFile(ctx context.Context, q Querier, id int64, at time.Time) error {
	_, err := q.Exec(ctx, "UPDATE sys_file SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL", at, id)
	return err
}

// ---- Import jobs (SYS-07) ----

func (s *Store) InsertImportJob(ctx context.Context, q Querier, j *entity.ImportJob) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_import_job
		(resource, file_name, status, total_rows, success_rows, failed_rows, applied, summary, created_by, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		j.Resource, j.FileName, j.Status, j.TotalRows, j.SuccessRows, j.FailedRows, s.D.Boolean(j.Applied),
		j.Summary, j.CreatedBy, j.CreatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) CompleteImportJob(ctx context.Context, q Querier, id int64, status string, total, success, failed int, applied bool, summary string, at time.Time) error {
	_, err := q.Exec(ctx, `UPDATE sys_import_job SET status = ?, total_rows = ?, success_rows = ?, failed_rows = ?,
		applied = ?, summary = ?, completed_at = ? WHERE id = ?`,
		status, total, success, failed, s.D.Boolean(applied), summary, at, id)
	return err
}

// UpdateImportJobStatus moves a queued job to running/failed.
func (s *Store) UpdateImportJobStatus(ctx context.Context, q Querier, id int64, status string) error {
	_, err := q.Exec(ctx, "UPDATE sys_import_job SET status = ? WHERE id = ?", status, id)
	return err
}

// UpdateImportJobProgress lets the polling client see partial progress without
// waiting for the whole batch to finish.
func (s *Store) UpdateImportJobProgress(ctx context.Context, q Querier, id int64, total, success, failed int) error {
	_, err := q.Exec(ctx, `UPDATE sys_import_job SET total_rows = ?, success_rows = ?, failed_rows = ?
		WHERE id = ?`, total, success, failed, id)
	return err
}

const importJobColumns = `SELECT id, resource, file_name, status, total_rows, success_rows, failed_rows, applied,
	summary, created_by, created_at, completed_at FROM sys_import_job`

func (s *Store) ImportJobByID(ctx context.Context, id int64) (*entity.ImportJob, error) {
	var j entity.ImportJob
	err := s.DB.GetScan(ctx, &j, importJobColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && j.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &j, nil
}

func (s *Store) ListImportJobs(ctx context.Context, createdBy string, offset, limit int) ([]entity.ImportJob, int, error) {
	where := "1=1"
	args := []any{}
	if createdBy != "" {
		where = "created_by = ?"
		args = append(args, createdBy)
	}
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_import_job WHERE "+where, args...)
	if err != nil {
		return nil, 0, err
	}
	query, pageArgs := s.D.Paginate(importJobColumns+" WHERE "+where+" ORDER BY id DESC", offset, limit)
	var out []entity.ImportJob
	if err := s.DB.GetScan(ctx, &out, query, append(args, pageArgs...)...); err != nil {
		return nil, 0, err
	}
	return out, count.Int(), nil
}

func (s *Store) InsertImportErrors(ctx context.Context, q Querier, jobID int64, rows []entity.ImportError) error {
	for _, e := range rows {
		if _, err := q.Exec(ctx, `INSERT INTO sys_import_error (job_id, row_no, column_name, message, raw)
			VALUES (?, ?, ?, ?, ?)`, jobID, e.RowNo, e.ColumnName, e.Message, e.Raw); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) ListImportErrors(ctx context.Context, jobID int64, offset, limit int) ([]entity.ImportError, int, error) {
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_import_error WHERE job_id = ?", jobID)
	if err != nil {
		return nil, 0, err
	}
	query, pageArgs := s.D.Paginate(`SELECT id, job_id, row_no, column_name, message, raw
		FROM sys_import_error WHERE job_id = ? ORDER BY row_no, id`, offset, limit)
	var out []entity.ImportError
	if err := s.DB.GetScan(ctx, &out, query, append([]any{jobID}, pageArgs...)...); err != nil {
		return nil, 0, err
	}
	return out, count.Int(), nil
}

// ---- Layouts (P-09) ----

func (s *Store) RoleLayout(ctx context.Context, roleID int64) (*entity.RoleLayout, error) {
	var r entity.RoleLayout
	err := s.DB.GetScan(ctx, &r, `SELECT role_id, layout, version, updated_by, updated_at
		FROM sys_role_layout WHERE role_id = ?`, roleID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.RoleID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func (s *Store) RoleLayoutsByIDs(ctx context.Context, roleIDs []int64) ([]entity.RoleLayout, error) {
	if len(roleIDs) == 0 {
		return nil, nil
	}
	placeholders := strings.TrimRight(strings.Repeat("?,", len(roleIDs)), ",")
	args := make([]any, 0, len(roleIDs))
	for _, id := range roleIDs {
		args = append(args, id)
	}
	var out []entity.RoleLayout
	err := s.DB.GetScan(ctx, &out, `SELECT role_id, layout, version, updated_by, updated_at
		FROM sys_role_layout WHERE role_id IN (`+placeholders+`) ORDER BY role_id`, args...)
	return out, err
}

// PutRoleLayout inserts or replaces a role default and bumps its version.
func (s *Store) PutRoleLayout(ctx context.Context, q Querier, roleID int64, layout, actor string, now time.Time) (int64, error) {
	rec, err := q.GetOne(ctx, "SELECT version FROM sys_role_layout WHERE role_id = ?"+s.D.RowLock(), roleID)
	if err != nil {
		return 0, err
	}
	if rec.IsEmpty() {
		if _, err := q.Exec(ctx, `INSERT INTO sys_role_layout (role_id, layout, version, updated_by, updated_at)
			VALUES (?, ?, 1, ?, ?)`, roleID, layout, actor, now); err != nil {
			return 0, err
		}
		return 1, nil
	}
	version := rec["version"].Int64() + 1
	_, err = q.Exec(ctx, `UPDATE sys_role_layout SET layout = ?, version = ?, updated_by = ?, updated_at = ? WHERE role_id = ?`,
		layout, version, actor, now, roleID)
	return version, err
}

func (s *Store) DeleteRoleLayout(ctx context.Context, q Querier, roleID int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_role_layout WHERE role_id = ?", roleID)
	return err
}

func (s *Store) UserLayout(ctx context.Context, userID int64) (*entity.UserLayout, error) {
	var u entity.UserLayout
	err := s.DB.GetScan(ctx, &u, `SELECT user_id, preferences, version, updated_by, updated_at
		FROM sys_user_layout WHERE user_id = ?`, userID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && u.UserID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) PutUserLayout(ctx context.Context, q Querier, userID int64, prefs, actor string, now time.Time) (int64, error) {
	rec, err := q.GetOne(ctx, "SELECT version FROM sys_user_layout WHERE user_id = ?"+s.D.RowLock(), userID)
	if err != nil {
		return 0, err
	}
	if rec.IsEmpty() {
		if _, err := q.Exec(ctx, `INSERT INTO sys_user_layout (user_id, preferences, version, updated_by, updated_at)
			VALUES (?, ?, 1, ?, ?)`, userID, prefs, actor, now); err != nil {
			return 0, err
		}
		return 1, nil
	}
	version := rec["version"].Int64() + 1
	_, err = q.Exec(ctx, `UPDATE sys_user_layout SET preferences = ?, version = ?, updated_by = ?, updated_at = ? WHERE user_id = ?`,
		prefs, version, actor, now, userID)
	return version, err
}

func (s *Store) DeleteUserLayout(ctx context.Context, q Querier, userID int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_user_layout WHERE user_id = ?", userID)
	return err
}

// ---- Business initialisation (OPS-03) ----

func (s *Store) BusinessInit(ctx context.Context) (*entity.BusinessInit, error) {
	var b entity.BusinessInit
	err := s.DB.GetScan(ctx, &b, `SELECT id, status, current_step, steps, completed_at, updated_by, updated_at
		FROM sys_business_init WHERE id = 1`)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && b.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &b, nil
}

func (s *Store) PutBusinessInit(ctx context.Context, q Querier, b entity.BusinessInit) error {
	clause := s.D.UpsertClause([]string{"id"},
		[]string{"status", "current_step", "steps", "completed_at", "updated_by", "updated_at"})
	_, err := q.Exec(ctx, `INSERT INTO sys_business_init (id, status, current_step, steps, completed_at, updated_by, updated_at)
		VALUES (1, ?, ?, ?, ?, ?, ?)`+clause,
		b.Status, b.CurrentStep, b.Steps, b.CompletedAt, b.UpdatedBy, b.UpdatedAt)
	return err
}
