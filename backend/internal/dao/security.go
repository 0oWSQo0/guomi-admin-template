package dao

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"gmcms.local/server/internal/model/entity"
)

// ---- crypto devices ----

const deviceColumns = `SELECT id, name, vendor, model, protocol, endpoint, slot_id, enabled, pool_size, timeout_ms,
	retry, sessions_max, keys_max, firmware, driver, sdk, cluster_mode, status, last_heartbeat_at, latency_ms,
	consecutive_failures, health_message, created_at, updated_at FROM sys_crypto_device`

func (s *Store) ListDevices(ctx context.Context) ([]entity.CryptoDevice, error) {
	var out []entity.CryptoDevice
	err := s.DB.GetScan(ctx, &out, deviceColumns+" ORDER BY id")
	return out, err
}

func (s *Store) DeviceByID(ctx context.Context, id int64) (*entity.CryptoDevice, error) {
	var d entity.CryptoDevice
	err := s.DB.GetScan(ctx, &d, deviceColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && d.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *Store) DeviceByName(ctx context.Context, name string) (*entity.CryptoDevice, error) {
	var d entity.CryptoDevice
	err := s.DB.GetScan(ctx, &d, deviceColumns+" WHERE name = ?", name)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && d.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *Store) InsertDevice(ctx context.Context, q Querier, d *entity.CryptoDevice) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_crypto_device
		(name, vendor, model, protocol, endpoint, slot_id, enabled, pool_size, timeout_ms, retry, sessions_max, keys_max,
		 firmware, driver, sdk, cluster_mode, status, latency_ms, consecutive_failures, health_message, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, '', ?, ?)`,
		d.Name, d.Vendor, d.Model, d.Protocol, d.Endpoint, d.SlotID, d.Enabled, d.PoolSize, d.TimeoutMs, d.Retry,
		d.SessionsMax, d.KeysMax, d.Firmware, d.Driver, d.SDK, d.ClusterMode, d.Status, d.CreatedAt, d.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateDevice(ctx context.Context, q Querier, d *entity.CryptoDevice) error {
	_, err := q.Exec(ctx, `UPDATE sys_crypto_device SET name = ?, vendor = ?, model = ?, protocol = ?, endpoint = ?,
		slot_id = ?, enabled = ?, pool_size = ?, timeout_ms = ?, retry = ?, sessions_max = ?, keys_max = ?,
		firmware = ?, driver = ?, sdk = ?, cluster_mode = ?, updated_at = ? WHERE id = ?`,
		d.Name, d.Vendor, d.Model, d.Protocol, d.Endpoint, d.SlotID, d.Enabled, d.PoolSize, d.TimeoutMs, d.Retry,
		d.SessionsMax, d.KeysMax, d.Firmware, d.Driver, d.SDK, d.ClusterMode, d.UpdatedAt, d.ID)
	return err
}

func (s *Store) UpdateDeviceHealth(ctx context.Context, id int64, status string, latency, failures int, message string, at time.Time) error {
	_, err := s.DB.Exec(ctx, `UPDATE sys_crypto_device SET status = ?, latency_ms = ?, consecutive_failures = ?,
		health_message = ?, last_heartbeat_at = ?, updated_at = ? WHERE id = ?`,
		status, latency, failures, message, at.UTC(), at.UTC(), id)
	return err
}

func (s *Store) DeleteDevice(ctx context.Context, q Querier, id int64) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_crypto_device_node WHERE device_id = ?", id); err != nil {
		return err
	}
	_, err := q.Exec(ctx, "DELETE FROM sys_crypto_device WHERE id = ?", id)
	return err
}

func (s *Store) DeviceNodes(ctx context.Context, deviceID int64) ([]entity.CryptoDeviceNode, error) {
	var out []entity.CryptoDeviceNode
	err := s.DB.GetScan(ctx, &out, `SELECT id, device_id, node_id, name, role, status, endpoint, last_heartbeat_at
		FROM sys_crypto_device_node WHERE device_id = ? ORDER BY id`, deviceID)
	return out, err
}

func (s *Store) ReplaceDeviceNodes(ctx context.Context, q Querier, deviceID int64, nodes []entity.CryptoDeviceNode) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_crypto_device_node WHERE device_id = ?", deviceID); err != nil {
		return err
	}
	for _, n := range nodes {
		if _, err := q.Exec(ctx, `INSERT INTO sys_crypto_device_node
			(device_id, node_id, name, role, status, endpoint, last_heartbeat_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			deviceID, n.NodeID, n.Name, n.Role, n.Status, n.Endpoint, n.LastHeartbeatAt); err != nil {
			return err
		}
	}
	return nil
}

// ---- key rotation approvals ----

const approvalColumns = `SELECT id, operation, purpose, target_version, reason, status, requested_by, requested_at,
	reviewed_by, reviewed_at, review_comment, result_version, created_at, updated_at FROM sys_crypto_approval`

func (s *Store) InsertApproval(ctx context.Context, q Querier, a *entity.CryptoApproval) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_crypto_approval
		(operation, purpose, target_version, reason, status, requested_by, requested_at, reviewed_by, reviewed_at,
		 review_comment, result_version, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, '', NULL, '', NULL, ?, ?)`,
		a.Operation, a.Purpose, a.TargetVersion, a.Reason, a.Status, a.RequestedBy, a.RequestedAt, a.CreatedAt, a.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) ApprovalByID(ctx context.Context, id int64) (*entity.CryptoApproval, error) {
	var a entity.CryptoApproval
	err := s.DB.GetScan(ctx, &a, approvalColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && a.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (s *Store) ListApprovals(ctx context.Context, status string, limit int) ([]entity.CryptoApproval, error) {
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	var out []entity.CryptoApproval
	if status == "" {
		err := s.DB.GetScan(ctx, &out, approvalColumns+" ORDER BY id DESC LIMIT ?", limit)
		return out, err
	}
	err := s.DB.GetScan(ctx, &out, approvalColumns+" WHERE status = ? ORDER BY id DESC LIMIT ?", status, limit)
	return out, err
}

func (s *Store) PendingApproval(ctx context.Context, purpose string) (*entity.CryptoApproval, error) {
	var a entity.CryptoApproval
	err := s.DB.GetScan(ctx, &a, approvalColumns+" WHERE purpose = ? AND status = 'pending' ORDER BY id DESC LIMIT 1", purpose)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && a.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (s *Store) DecideApproval(ctx context.Context, q Querier, id int64, status, reviewer, comment string, resultVersion *int, at time.Time) error {
	_, err := q.Exec(ctx, `UPDATE sys_crypto_approval SET status = ?, reviewed_by = ?, reviewed_at = ?,
		review_comment = ?, result_version = ?, updated_at = ? WHERE id = ? AND status = 'pending'`,
		status, reviewer, at.UTC(), comment, resultVersion, at.UTC(), id)
	return err
}

// ---- data field policies ----

const fieldPolicyColumns = `SELECT id, table_name, column_name, label, level, encrypted, algorithm, key_alias, key_version,
	blind_index, index_key_alias, mask_rule_id, masking_mode, status, updated_by, created_at, updated_at FROM sys_data_field_policy`

func (s *Store) ListFieldPolicies(ctx context.Context) ([]entity.DataFieldPolicy, error) {
	var out []entity.DataFieldPolicy
	err := s.DB.GetScan(ctx, &out, fieldPolicyColumns+" ORDER BY id")
	return out, err
}

func (s *Store) FieldPolicyByID(ctx context.Context, id int64) (*entity.DataFieldPolicy, error) {
	var p entity.DataFieldPolicy
	err := s.DB.GetScan(ctx, &p, fieldPolicyColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && p.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *Store) FieldPolicyByColumn(ctx context.Context, table, column string) (*entity.DataFieldPolicy, error) {
	var p entity.DataFieldPolicy
	err := s.DB.GetScan(ctx, &p, fieldPolicyColumns+" WHERE table_name = ? AND column_name = ?", table, column)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && p.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *Store) InsertFieldPolicy(ctx context.Context, q Querier, p *entity.DataFieldPolicy) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_data_field_policy
		(table_name, column_name, label, level, encrypted, algorithm, key_alias, key_version, blind_index,
		 index_key_alias, mask_rule_id, masking_mode, status, updated_by, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		p.TableName, p.ColumnName, p.Label, p.Level, p.Encrypted, p.Algorithm, p.KeyAlias, p.KeyVersion,
		p.BlindIndex, p.IndexKeyAlias, p.MaskRuleID, p.MaskingMode, p.Status, p.UpdatedBy, p.CreatedAt, p.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateFieldPolicy(ctx context.Context, q Querier, p *entity.DataFieldPolicy) error {
	_, err := q.Exec(ctx, `UPDATE sys_data_field_policy SET encrypted = ?, algorithm = ?, key_alias = ?, key_version = ?,
		blind_index = ?, index_key_alias = ?, mask_rule_id = ?, masking_mode = ?, status = ?, updated_by = ?, updated_at = ?
		WHERE id = ?`,
		p.Encrypted, p.Algorithm, p.KeyAlias, p.KeyVersion, p.BlindIndex, p.IndexKeyAlias, p.MaskRuleID,
		p.MaskingMode, p.Status, p.UpdatedBy, p.UpdatedAt, p.ID)
	return err
}

func (s *Store) DeleteFieldPolicy(ctx context.Context, q Querier, id int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_data_field_policy WHERE id = ?", id)
	return err
}

// ---- masking rules ----

const maskingRuleColumns = `SELECT id, name, target, pattern, mask_expr, example_before, example_after, applies_to_roles,
	mode, builtin, enabled, updated_by, created_at, updated_at FROM sys_data_masking_rule`

func (s *Store) ListMaskingRules(ctx context.Context) ([]entity.DataMaskingRule, error) {
	var out []entity.DataMaskingRule
	err := s.DB.GetScan(ctx, &out, maskingRuleColumns+" ORDER BY id")
	return out, err
}

func (s *Store) MaskingRuleByID(ctx context.Context, id int64) (*entity.DataMaskingRule, error) {
	var r entity.DataMaskingRule
	err := s.DB.GetScan(ctx, &r, maskingRuleColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func (s *Store) MaskingRuleByName(ctx context.Context, name string) (*entity.DataMaskingRule, error) {
	var r entity.DataMaskingRule
	err := s.DB.GetScan(ctx, &r, maskingRuleColumns+" WHERE name = ?", name)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func (s *Store) InsertMaskingRule(ctx context.Context, q Querier, r *entity.DataMaskingRule) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_data_masking_rule
		(name, target, pattern, mask_expr, example_before, example_after, applies_to_roles, mode, builtin, enabled,
		 updated_by, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		r.Name, r.Target, r.Pattern, r.MaskExpr, r.ExampleBefore, r.ExampleAfter, r.AppliesToRoles, r.Mode,
		r.Builtin, r.Enabled, r.UpdatedBy, r.CreatedAt, r.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateMaskingRule(ctx context.Context, q Querier, r *entity.DataMaskingRule) error {
	_, err := q.Exec(ctx, `UPDATE sys_data_masking_rule SET name = ?, pattern = ?, mask_expr = ?, example_before = ?,
		example_after = ?, applies_to_roles = ?, mode = ?, enabled = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
		r.Name, r.Pattern, r.MaskExpr, r.ExampleBefore, r.ExampleAfter, r.AppliesToRoles, r.Mode, r.Enabled,
		r.UpdatedBy, r.UpdatedAt, r.ID)
	return err
}

func (s *Store) DeleteMaskingRule(ctx context.Context, q Querier, id int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_data_masking_rule WHERE id = ? AND builtin = ?", id, false)
	return err
}

// ---- database instances ----

const databaseColumns = `SELECT id, name, engine, role, dialect, host, port, database_name, username, password_wrapped,
	max_open, max_idle, readonly, encrypted, is_default, status, server_version, schema_version, last_checked_at,
	last_error, created_by, created_at, updated_at FROM sys_database_instance`

func (s *Store) ListDatabases(ctx context.Context) ([]entity.DatabaseInstance, error) {
	var out []entity.DatabaseInstance
	err := s.DB.GetScan(ctx, &out, databaseColumns+" ORDER BY id")
	return out, err
}

func (s *Store) DatabaseByID(ctx context.Context, id int64) (*entity.DatabaseInstance, error) {
	var d entity.DatabaseInstance
	err := s.DB.GetScan(ctx, &d, databaseColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && d.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *Store) DatabaseByName(ctx context.Context, name string) (*entity.DatabaseInstance, error) {
	var d entity.DatabaseInstance
	err := s.DB.GetScan(ctx, &d, databaseColumns+" WHERE name = ?", name)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && d.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *Store) InsertDatabase(ctx context.Context, q Querier, d *entity.DatabaseInstance) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_database_instance
		(name, engine, role, dialect, host, port, database_name, username, password_wrapped, max_open, max_idle,
		 readonly, encrypted, is_default, status, server_version, schema_version, created_by, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?)`,
		d.Name, d.Engine, d.Role, d.Dialect, d.Host, d.Port, d.DatabaseName, d.Username, nullable(d.PasswordWrapped),
		d.MaxOpen, d.MaxIdle, d.Readonly, d.Encrypted, d.IsDefault, d.Status, d.CreatedBy, d.CreatedAt, d.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateDatabase(ctx context.Context, q Querier, d *entity.DatabaseInstance) error {
	_, err := q.Exec(ctx, `UPDATE sys_database_instance SET name = ?, host = ?, port = ?, database_name = ?, username = ?,
		password_wrapped = ?, max_open = ?, max_idle = ?, readonly = ?, encrypted = ?, updated_at = ? WHERE id = ?`,
		d.Name, d.Host, d.Port, d.DatabaseName, d.Username, nullable(d.PasswordWrapped), d.MaxOpen, d.MaxIdle,
		d.Readonly, d.Encrypted, d.UpdatedAt, d.ID)
	return err
}

func (s *Store) UpdateDatabaseStatus(ctx context.Context, id int64, status, version, schemaVersion, lastError string, at time.Time) error {
	_, err := s.DB.Exec(ctx, `UPDATE sys_database_instance SET status = ?, server_version = ?, schema_version = ?,
		last_error = ?, last_checked_at = ? WHERE id = ?`, status, version, schemaVersion, lastError, at.UTC(), id)
	return err
}

func (s *Store) DeleteDatabase(ctx context.Context, q Querier, id int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_database_instance WHERE id = ?", id)
	return err
}

func (s *Store) ClearDefaultDatabase(ctx context.Context, q Querier) error {
	_, err := q.Exec(ctx, "UPDATE sys_database_instance SET is_default = ? WHERE is_default = ?", false, true)
	return err
}

func (s *Store) SetDefaultDatabase(ctx context.Context, q Querier, id int64) error {
	_, err := q.Exec(ctx, "UPDATE sys_database_instance SET is_default = ? WHERE id = ?", true, id)
	return err
}

// SetKeyReview records the second approver on a key version.
func (s *Store) SetKeyReview(ctx context.Context, purpose string, version int, reviewer string, at time.Time) error {
	_, err := s.DB.Exec(ctx, `UPDATE sys_crypto_key SET reviewed_by = ?, reviewed_at = ? WHERE purpose = ? AND version = ?`,
		reviewer, at.UTC(), purpose, version)
	return err
}
