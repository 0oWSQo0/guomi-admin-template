package audit

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/errcode"
)

// Archive moves events that occurred before `before` to dir. At most maxBatch
// events are processed per call, so the daily job bounds its transaction size.
func (s *Store) Archive(ctx context.Context, before time.Time, dir string, actor string, maxBatch int) (*entity.AuditArchive, error) {
	if maxBatch <= 0 {
		maxBatch = 50000
	}
	var first, last entity.AuditEvent
	rows, err := s.db.GetAll(ctx, auditColumns+` FROM sys_audit_event WHERE occurred_at < ? ORDER BY seq ASC LIMIT ?`, before.UTC(), maxBatch)
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, nil
	}
	events := make([]entity.AuditEvent, 0, len(rows))
	for _, row := range rows {
		ev := entity.AuditEvent{
			Seq: row["seq"].Int64(), EventID: row["event_id"].String(), OccurredAt: row["occurred_at"].Time(),
			ActorID: row["actor_id"].Int64(), ActorName: row["actor_name"].String(), ActorRoles: row["actor_roles"].String(),
			Action: row["action"].String(), TargetType: row["target_type"].String(), TargetID: row["target_id"].String(),
			Result: row["result"].String(), IP: row["ip"].String(), UserAgent: row["user_agent"].String(),
			TraceID: row["trace_id"].String(), RiskLevel: row["risk_level"].String(), Detail: row["detail"].String(),
			PrevHash: row["prev_hash"].String(), Hash: row["hash"].String(),
		}
		events = append(events, ev)
	}
	first, last = events[0], events[len(events)-1]
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	name := fmt.Sprintf("audit-%012d-%012d-%s.jsonl", first.Seq, last.Seq, time.Now().UTC().Format("20060102T150405Z"))
	path := filepath.Join(dir, name)
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	writer := bufio.NewWriter(file)
	payload := make([]byte, 0, len(events)*512)
	for _, ev := range events {
		raw, err := json.Marshal(ev)
		if err != nil {
			file.Close()
			return nil, errcode.Internal.Wrap(err)
		}
		payload = append(payload, raw...)
		payload = append(payload, '\n')
		if _, err := writer.Write(append(raw, '\n')); err != nil {
			file.Close()
			return nil, errcode.Internal.Wrap(err)
		}
	}
	if err := writer.Flush(); err != nil {
		file.Close()
		return nil, errcode.Internal.Wrap(err)
	}
	// Seal the file: read-only, immutable storage semantics.
	if err := os.Chmod(path, 0o444); err != nil {
		file.Close()
		return nil, errcode.Internal.Wrap(err)
	}
	if err := file.Close(); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	fileHash := fmt.Sprintf("%x", s.crypto.Hash(payload))
	rec := entity.AuditArchive{
		StartSeq: first.Seq, EndSeq: last.Seq, EventCount: int64(len(events)),
		PeriodStart: first.OccurredAt, PeriodEnd: last.OccurredAt, FilePath: path,
		FileHash: fileHash, ChainHash: last.Hash, CreatedBy: actor, CreatedAt: time.Now().UTC(),
	}
	err = s.db.Transaction(ctx, func(ctx context.Context, tx gdb.TX) error {
		if _, err := tx.Ctx(ctx).Exec(`INSERT INTO sys_audit_archive
			(start_seq, end_seq, event_count, period_start, period_end, file_path, file_hash, chain_hash, created_by, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			rec.StartSeq, rec.EndSeq, rec.EventCount, rec.PeriodStart, rec.PeriodEnd, rec.FilePath,
			rec.FileHash, rec.ChainHash, rec.CreatedBy, rec.CreatedAt); err != nil {
			return err
		}
		_, err := tx.Ctx(ctx).Exec("DELETE FROM sys_audit_event WHERE seq >= ? AND seq <= ?", first.Seq, last.Seq)
		return err
	})
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	id, _ := s.db.GetValue(ctx, "SELECT id FROM sys_audit_archive WHERE start_seq = ? AND end_seq = ?", first.Seq, last.Seq)
	rec.ID = id.Int64()
	return &rec, nil
}

// ListArchives returns archive metadata, newest first.
func (s *Store) ListArchives(ctx context.Context, limit int) ([]entity.AuditArchive, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	var out []entity.AuditArchive
	err := s.db.GetScan(ctx, &out, `SELECT id, start_seq, end_seq, event_count, period_start, period_end, file_path,
		file_hash, chain_hash, created_by, created_at FROM sys_audit_archive ORDER BY end_seq DESC LIMIT ?`, limit)
	return out, err
}

// ArchiveByID loads one archive record.
func (s *Store) ArchiveByID(ctx context.Context, id int64) (*entity.AuditArchive, error) {
	var rec entity.AuditArchive
	err := s.db.GetScan(ctx, &rec, `SELECT id, start_seq, end_seq, event_count, period_start, period_end, file_path,
		file_hash, chain_hash, created_by, created_at FROM sys_audit_archive WHERE id = ?`, id)
	if err != nil || rec.ID == 0 {
		return nil, nil
	}
	return &rec, nil
}

// QueryArchive filters a sealed archive file. Archived events are returned in
// descending sequence order to match the online query behaviour.
func (s *Store) QueryArchive(rec entity.AuditArchive, f QueryFilter) ([]entity.AuditEvent, int, error) {
	raw, err := os.ReadFile(rec.FilePath)
	if err != nil {
		return nil, 0, errcode.Internal.WithDetails(map[string]string{"reason": "归档文件不可读"})
	}
	// Verify the sealed segment before returning any row: a modified archive is
	// reported instead of being served as evidence.
	if got := fmt.Sprintf("%x", s.crypto.Hash(raw)); got != rec.FileHash {
		return nil, 0, errcode.Internal.WithDetails(map[string]string{"reason": "归档文件完整性校验失败"})
	}
	var matched []entity.AuditEvent
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var ev entity.AuditEvent
		if err := json.Unmarshal([]byte(line), &ev); err != nil {
			return nil, 0, errcode.Internal.WithDetails(map[string]string{"reason": "归档文件内容损坏"})
		}
		if matchEvent(ev, f) {
			matched = append(matched, ev)
		}
	}
	sort.Slice(matched, func(i, j int) bool { return matched[i].Seq > matched[j].Seq })
	total := len(matched)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if f.Offset >= len(matched) {
		return []entity.AuditEvent{}, total, nil
	}
	end := f.Offset + limit
	if end > len(matched) {
		end = len(matched)
	}
	return matched[f.Offset:end], total, nil
}

func matchEvent(ev entity.AuditEvent, f QueryFilter) bool {
	if f.Actor != "" && ev.ActorName != f.Actor {
		return false
	}
	if f.Action != "" && ev.Action != f.Action {
		return false
	}
	if f.Result != "" && ev.Result != f.Result {
		return false
	}
	if f.RiskLevel != "" && ev.RiskLevel != f.RiskLevel {
		return false
	}
	if f.TraceID != "" && ev.TraceID != f.TraceID {
		return false
	}
	if f.From != nil && ev.OccurredAt.Before(*f.From) {
		return false
	}
	if f.To != nil && ev.OccurredAt.After(*f.To) {
		return false
	}
	return true
}

// DeleteArchive removes metadata and the sealed file. It is reserved for a
// two-person authorised retention cleanup and is not exposed in M2 APIs.
func (s *Store) DeleteArchive(ctx context.Context, id int64) error {
	rec, err := s.ArchiveByID(ctx, id)
	if err != nil || rec == nil {
		return errcode.NotFound
	}
	if _, err := s.db.Exec(ctx, "DELETE FROM sys_audit_archive WHERE id = ?", id); err != nil {
		return err
	}
	_ = os.Remove(rec.FilePath)
	return nil
}

// ArchiveVerification is the result of re-validating a sealed segment.
type ArchiveVerification struct {
	Valid      bool   `json:"valid"`
	EventCount int    `json:"eventCount"`
	FileHash   string `json:"fileHash"`
	ChainHash  string `json:"chainHash"`
	FirstSeq   int64  `json:"firstSeq"`
	LastSeq    int64  `json:"lastSeq"`
	BrokenSeq  int64  `json:"brokenSeq,omitempty"`
	Message    string `json:"message,omitempty"`
}

// VerifyArchive recomputes the file digest and re-walks the intra-segment hash
// chain, so a restored archive can be trusted before being used as evidence.
func (s *Store) VerifyArchive(rec entity.AuditArchive) ArchiveVerification {
	out := ArchiveVerification{FileHash: rec.FileHash, ChainHash: rec.ChainHash}
	raw, err := os.ReadFile(rec.FilePath)
	if err != nil {
		out.Message = "归档文件不可读"
		return out
	}
	digest := fmt.Sprintf("%x", s.crypto.Hash(raw))
	if digest != rec.FileHash {
		out.Message = "归档文件摘要不匹配"
		return out
	}
	prev := ""
	first := true
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var ev entity.AuditEvent
		if err := json.Unmarshal([]byte(line), &ev); err != nil {
			out.Message = "归档文件内容损坏"
			return out
		}
		if first {
			out.FirstSeq = ev.Seq
			first = false
		} else if ev.PrevHash != prev {
			out.BrokenSeq = ev.Seq
			out.Message = "归档段内哈希链断裂"
			return out
		}
		prev = ev.Hash
		out.LastSeq = ev.Seq
		out.EventCount++
	}
	if out.EventCount != int(rec.EventCount) {
		out.Message = "归档事件数与元数据不一致"
		return out
	}
	if prev != rec.ChainHash {
		out.Message = "归档段头哈希与元数据不一致"
		return out
	}
	out.Valid = true
	out.Message = "归档段完整"
	return out
}
