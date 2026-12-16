// Package audit implements the append-only, tamper-evident audit store.
package audit

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/dialect"
)

// Event is an audit event submitted by business code.
type Event struct {
	ActorID    int64
	ActorName  string
	ActorRoles []string
	Action     string
	TargetType string
	TargetID   string
	Result     string
	IP         string
	UserAgent  string
	TraceID    string
	RiskLevel  string
	Detail     map[string]any
	OccurredAt time.Time
}

// Store is an append-only audit repository.
type Store struct {
	db         gdb.DB
	crypto     cryptosvc.Service
	dialect    dialect.Dialect
	batchSize  int
	anchorPath string
}

func New(db gdb.DB, crypto cryptosvc.Service, d dialect.Dialect, batchSize int) *Store {
	if batchSize <= 0 {
		batchSize = 100
	}
	if d == nil {
		d = dialect.MariaDB{}
	}
	return &Store{db: db, crypto: crypto, dialect: d, batchSize: batchSize}
}

// SetHeadAnchor configures the append-only file that keeps the signed chain
// head outside the database. Restoring an old sys_audit_head row (for example
// from a backup or a snapshot) then no longer verifies, because the external
// anchor still records the newer head.
func (s *Store) SetHeadAnchor(path string) { s.anchorPath = strings.TrimSpace(path) }

// HeadAnchorEntry is one externally persisted chain head.
type HeadAnchorEntry struct {
	Seq       int64  `json:"seq"`
	Hash      string `json:"hash"`
	Signature string `json:"signature"`
	PublicKey string `json:"publicKey"`
	At        string `json:"at"`
}

// appendHeadAnchor appends a signed head record to the external anchor file and
// flushes it to stable storage. The file is append-only and 0600.
func (s *Store) appendHeadAnchor(seq int64, hash string, sig, pub []byte) error {
	if s.anchorPath == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(s.anchorPath), 0o700); err != nil {
		return fmt.Errorf("create audit anchor dir: %w", err)
	}
	entry, err := json.Marshal(HeadAnchorEntry{
		Seq: seq, Hash: hash,
		Signature: base64.StdEncoding.EncodeToString(sig),
		PublicKey: base64.StdEncoding.EncodeToString(pub),
		At:        time.Now().UTC().Format(time.RFC3339Nano),
	})
	if err != nil {
		return err
	}
	f, err := os.OpenFile(s.anchorPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("open audit head anchor: %w", err)
	}
	defer f.Close()
	if err := f.Chmod(0o600); err != nil {
		return err
	}
	if _, err := f.Write(append(entry, '\n')); err != nil {
		return fmt.Errorf("write audit head anchor: %w", err)
	}
	if err := f.Sync(); err != nil {
		return fmt.Errorf("sync audit head anchor: %w", err)
	}
	return nil
}

// lastHeadAnchor returns the newest valid anchor entry, or nil when the file is
// absent or empty.
func (s *Store) lastHeadAnchor() (*HeadAnchorEntry, error) {
	if s.anchorPath == "" {
		return nil, nil
	}
	raw, err := os.ReadFile(s.anchorPath)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read audit head anchor: %w", err)
	}
	lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		line := strings.TrimSpace(lines[i])
		if line == "" {
			continue
		}
		var entry HeadAnchorEntry
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			continue
		}
		if entry.Seq > 0 && entry.Hash != "" {
			return &entry, nil
		}
	}
	return nil, nil
}

func (s *Store) DB() gdb.DB { return s.db }

type canonicalEvent struct {
	EventID    string `json:"eventId"`
	OccurredAt string `json:"occurredAt"`
	ActorID    int64  `json:"actorId"`
	ActorName  string `json:"actorName"`
	ActorRoles string `json:"actorRoles"`
	Action     string `json:"action"`
	TargetType string `json:"targetType"`
	TargetID   string `json:"targetId"`
	Result     string `json:"result"`
	IP         string `json:"ip"`
	UserAgent  string `json:"userAgent"`
	TraceID    string `json:"traceId"`
	RiskLevel  string `json:"riskLevel"`
	Detail     string `json:"detail"`
}

func (c canonicalEvent) JSON() ([]byte, error) { return json.Marshal(c) }

// Append writes an event, links it to the previous hash and anchors every batch.
func (s *Store) Append(ctx context.Context, e Event) (*entity.AuditEvent, error) {
	if e.Action == "" {
		return nil, errors.New("audit action is required")
	}
	if e.Result == "" {
		e.Result = consts.ResultSuccess
	}
	if e.RiskLevel == "" {
		e.RiskLevel = consts.RiskLow
	}
	if e.OccurredAt.IsZero() {
		e.OccurredAt = time.Now()
	}
	occurred := e.OccurredAt.UTC().Truncate(time.Millisecond)
	eventID, err := randomID()
	if err != nil {
		return nil, err
	}
	detail := "{}"
	if e.Detail != nil {
		raw, err := json.Marshal(e.Detail)
		if err != nil {
			return nil, fmt.Errorf("marshal audit detail: %w", err)
		}
		detail = string(raw)
	}
	roles := strings.Join(e.ActorRoles, ",")
	var saved entity.AuditEvent
	var anchorSig, anchorPub []byte
	err = s.db.Transaction(ctx, func(ctx context.Context, tx gdb.TX) error {
		rec, err := tx.Ctx(ctx).GetOne("SELECT last_seq, last_hash FROM sys_audit_chain_state WHERE id = 1" + s.dialect.RowLock())
		if err != nil {
			return err
		}
		lastSeq := rec["last_seq"].Int64()
		prevHash := rec["last_hash"].String()
		seq := lastSeq + 1
		canon := canonicalEvent{
			EventID: eventID, OccurredAt: occurred.Format("2006-01-02T15:04:05.000Z"),
			ActorID: e.ActorID, ActorName: e.ActorName, ActorRoles: roles,
			Action: e.Action, TargetType: e.TargetType, TargetID: e.TargetID,
			Result: e.Result, IP: e.IP, UserAgent: e.UserAgent, TraceID: e.TraceID,
			RiskLevel: e.RiskLevel, Detail: detail,
		}
		raw, err := canon.JSON()
		if err != nil {
			return err
		}
		sum := s.crypto.Hash(append([]byte(prevHash), raw...))
		hash := hex.EncodeToString(sum)
		if _, err := tx.Ctx(ctx).Exec(`INSERT INTO sys_audit_event
			(seq, event_id, occurred_at, actor_id, actor_name, actor_roles, action, target_type, target_id, result,
			 ip, user_agent, trace_id, risk_level, detail, prev_hash, hash)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			seq, eventID, occurred, e.ActorID, e.ActorName, roles, e.Action, e.TargetType, e.TargetID, e.Result,
			e.IP, e.UserAgent, e.TraceID, e.RiskLevel, detail, prevHash, hash); err != nil {
			return err
		}
		if _, err := tx.Ctx(ctx).Exec("UPDATE sys_audit_chain_state SET last_seq = ?, last_hash = ?, updated_at = ? WHERE id = 1",
			seq, hash, time.Now().UTC()); err != nil {
			return err
		}
		// R-03: an independently signed head is written with every event. Even
		// if the newest event is deleted and chain_state is rewritten, verify
		// still sees a signed seq/hash that no longer matches.
		headSig, err := s.crypto.Sign(cryptosvc.PurposeAuditSign, []byte(fmt.Sprintf("%d:%s", seq, hash)))
		if err != nil {
			return err
		}
		headPub, err := s.crypto.SignPublicKey(cryptosvc.PurposeAuditSign)
		if err != nil {
			return err
		}
		headClause := s.dialect.UpsertClause([]string{"id"},
			[]string{"last_seq", "last_hash", "signature", "public_key", "algorithm", "updated_at"})
		if _, err := tx.Ctx(ctx).Exec(`INSERT INTO sys_audit_head
			(id, last_seq, last_hash, signature, public_key, algorithm, updated_at)
			VALUES (1, ?, ?, ?, ?, 'SM2-SM3', ?)`+headClause,
			seq, hash, base64.StdEncoding.EncodeToString(headSig),
			base64.StdEncoding.EncodeToString(headPub), time.Now().UTC()); err != nil {
			return err
		}
		anchorSig, anchorPub = headSig, headPub
		saved = entity.AuditEvent{
			Seq: seq, EventID: eventID, OccurredAt: occurred, ActorID: e.ActorID, ActorName: e.ActorName,
			ActorRoles: roles, Action: e.Action, TargetType: e.TargetType, TargetID: e.TargetID, Result: e.Result,
			IP: e.IP, UserAgent: e.UserAgent, TraceID: e.TraceID, RiskLevel: e.RiskLevel, Detail: detail,
			PrevHash: prevHash, Hash: hash,
		}
		if seq%int64(s.batchSize) == 0 {
			batchNo := seq / int64(s.batchSize)
			startSeq := seq - int64(s.batchSize) + 1
			sig, err := s.crypto.Sign(cryptosvc.PurposeAuditSign, []byte(hash))
			if err != nil {
				return err
			}
			pub, err := s.crypto.SignPublicKey(cryptosvc.PurposeAuditSign)
			if err != nil {
				return err
			}
			if _, err := tx.Ctx(ctx).Exec(`INSERT INTO sys_audit_anchor
				(batch_no, start_seq, end_seq, chain_hash, signature, public_key, algorithm, created_at)
				VALUES (?, ?, ?, ?, ?, ?, 'SM2-SM3', ?)`,
				batchNo, startSeq, seq, hash, base64.StdEncoding.EncodeToString(sig),
				base64.StdEncoding.EncodeToString(pub), time.Now().UTC()); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	// The external head anchor is written after a successful commit. A failure
	// here is returned so that auditing stays fail-closed and the caller blocks
	// further mutations.
	if err := s.appendHeadAnchor(saved.Seq, saved.Hash, anchorSig, anchorPub); err != nil {
		return nil, err
	}
	return &saved, nil
}

func randomID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// QueryFilter selects audit events.
type QueryFilter struct {
	Actor     string
	Action    string
	Result    string
	RiskLevel string
	TraceID   string
	From      *time.Time
	To        *time.Time
	Offset    int
	Limit     int
}

func (s *Store) buildWhere(f QueryFilter) (string, []any) {
	where := []string{"1=1"}
	args := []any{}
	if f.Actor != "" {
		where = append(where, "actor_name = ?")
		args = append(args, f.Actor)
	}
	if f.Action != "" {
		where = append(where, "action = ?")
		args = append(args, f.Action)
	}
	if f.Result != "" {
		where = append(where, "result = ?")
		args = append(args, f.Result)
	}
	if f.RiskLevel != "" {
		where = append(where, "risk_level = ?")
		args = append(args, f.RiskLevel)
	}
	if f.TraceID != "" {
		where = append(where, "trace_id = ?")
		args = append(args, f.TraceID)
	}
	if f.From != nil {
		where = append(where, "occurred_at >= ?")
		args = append(args, f.From.UTC())
	}
	if f.To != nil {
		where = append(where, "occurred_at <= ?")
		args = append(args, f.To.UTC())
	}
	return strings.Join(where, " AND "), args
}

const auditColumns = `SELECT seq, event_id, occurred_at, actor_id, actor_name, actor_roles, action, target_type, target_id,
	result, ip, user_agent, trace_id, risk_level, detail, prev_hash, hash`

func (s *Store) Query(ctx context.Context, f QueryFilter) ([]entity.AuditEvent, int, error) {
	where, args := s.buildWhere(f)
	v, err := s.db.GetValue(ctx, "SELECT COUNT(*) FROM sys_audit_event WHERE "+where, args...)
	if err != nil {
		return nil, 0, err
	}
	if f.Limit <= 0 || f.Limit > 200 {
		f.Limit = 50
	}
	var out []entity.AuditEvent
	q := auditColumns + " FROM sys_audit_event WHERE " + where + " ORDER BY seq DESC LIMIT ? OFFSET ?"
	if err := s.db.GetScan(ctx, &out, q, append(args, f.Limit, f.Offset)...); err != nil {
		return nil, 0, err
	}
	return out, v.Int(), nil
}

func (s *Store) ByEventID(ctx context.Context, eventID string) (*entity.AuditEvent, error) {
	var ev entity.AuditEvent
	err := s.db.GetScan(ctx, &ev, auditColumns+" FROM sys_audit_event WHERE event_id = ?", eventID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if ev.EventID == "" {
		return nil, nil
	}
	return &ev, nil
}

// AnchorList returns batch anchors.
func (s *Store) AnchorList(ctx context.Context) ([]entity.AuditAnchor, error) {
	var out []entity.AuditAnchor
	err := s.db.GetScan(ctx, &out, `SELECT id, batch_no, start_seq, end_seq, chain_hash, signature, public_key, algorithm, created_at
		FROM sys_audit_anchor ORDER BY batch_no DESC`)
	return out, err
}

// VerifyResult is the outcome of a chain verification.
type VerifyResult struct {
	Valid          bool     `json:"valid"`
	Checked        int      `json:"checked"`
	FromSeq        int64    `json:"fromSeq"`
	ToSeq          int64    `json:"toSeq"`
	BrokenSeq      int64    `json:"brokenSeq,omitempty"`
	Reason         string   `json:"reason,omitempty"`
	HeadChecked    bool     `json:"headChecked"`
	HeadSeq        int64    `json:"headSeq,omitempty"`
	AnchorChecked  bool     `json:"externalAnchorChecked"`
	AnchorSeq      int64    `json:"externalAnchorSeq,omitempty"`
	AnchorsChecked int      `json:"anchorsChecked"`
	AnchorsValid   int      `json:"anchorsValid"`
	AnchorErrors   []string `json:"anchorErrors,omitempty"`
}

// Verify recomputes the SM3 chain and verifies SM2 batch anchors.
func (s *Store) Verify(ctx context.Context, fromSeq, toSeq int64) (*VerifyResult, error) {
	if fromSeq <= 0 {
		fromSeq = 1
	}
	if toSeq <= 0 {
		var err error
		toSeq, err = s.lastSeq(ctx)
		if err != nil {
			return nil, err
		}
	}
	// When the oldest events have been archived, verification starts at the
	// first online event and anchors on the sealed segment head.
	if fromSeq == 1 {
		var rec entity.AuditArchive
		if err := s.db.GetScan(ctx, &rec, `SELECT id, start_seq, end_seq, chain_hash FROM sys_audit_archive
			WHERE start_seq = 1 ORDER BY end_seq DESC LIMIT 1`); err == nil && rec.ID != 0 {
			fromSeq = rec.EndSeq + 1
		}
	}
	res := &VerifyResult{Valid: true, FromSeq: fromSeq, ToSeq: toSeq}
	if toSeq < fromSeq {
		return res, nil
	}
	// R-03: validate the signed chain head before trusting the visible tail.
	var head struct {
		LastSeq   int64  `orm:"last_seq"`
		LastHash  string `orm:"last_hash"`
		Signature string `orm:"signature"`
		PublicKey string `orm:"public_key"`
	}
	headErr := s.db.GetScan(ctx, &head, `SELECT last_seq, last_hash, signature, public_key FROM sys_audit_head WHERE id = 1`)
	globalLast, err := s.lastSeq(ctx)
	if err != nil {
		return nil, err
	}
	headExists := headErr == nil && head.LastSeq > 0
	if headExists {
		res.HeadChecked = true
		res.HeadSeq = head.LastSeq
		sig, sigErr := base64.StdEncoding.DecodeString(head.Signature)
		pub, pubErr := base64.StdEncoding.DecodeString(head.PublicKey)
		if sigErr != nil || pubErr != nil ||
			!cryptosvc.VerifyWithPublicKey(pub, []byte(fmt.Sprintf("%d:%s", head.LastSeq, head.LastHash)), sig) {
			res.Valid = false
			res.Reason = "签名链头校验失败（疑似被替换）"
			return res, nil
		}
		if head.LastSeq != globalLast {
			res.Valid = false
			res.Reason = fmt.Sprintf("签名链头计数 %d 与链状态 %d 不一致（疑似尾部截断）", head.LastSeq, globalLast)
			return res, nil
		}
		actual := s.prevHashBefore(ctx, head.LastSeq)
		if actual == "" || actual != head.LastHash {
			res.Valid = false
			res.Reason = "签名链头哈希与链尾记录不一致（疑似尾部截断）"
			return res, nil
		}
	} else if globalLast > 0 {
		res.Valid = false
		res.Reason = "缺少签名链头，无法证明链尾完整性"
		return res, nil
	}
	// R-04: compare the database head with the external, append-only anchor.
	// Restoring an older sys_audit_head row therefore keeps failing verification
	// because the anchor file still records the newer head.
	if headExists {
		anchor, err := s.lastHeadAnchor()
		if err != nil {
			return nil, err
		}
		if anchor == nil {
			// First run after upgrading an existing installation: seed the
			// external anchor with the current signed head.
			sig, _ := base64.StdEncoding.DecodeString(head.Signature)
			pub, _ := base64.StdEncoding.DecodeString(head.PublicKey)
			if err := s.appendHeadAnchor(head.LastSeq, head.LastHash, sig, pub); err != nil {
				return nil, err
			}
		} else {
			res.AnchorChecked = true
			res.AnchorSeq = anchor.Seq
			switch {
			case anchor.Seq > head.LastSeq:
				res.Valid = false
				res.Reason = fmt.Sprintf("外部锚定计数 %d 高于库内链头 %d（疑似恢复历史链头）", anchor.Seq, head.LastSeq)
				return res, nil
			case anchor.Seq < head.LastSeq:
				res.Valid = false
				res.Reason = fmt.Sprintf("库内链头计数 %d 高于外部锚定 %d（疑似未锚定写入）", head.LastSeq, anchor.Seq)
				return res, nil
			case anchor.Hash != head.LastHash:
				res.Valid = false
				res.Reason = "外部锚定哈希与库内链头不一致（疑似链头被替换）"
				return res, nil
			}
			asig, sigErr := base64.StdEncoding.DecodeString(anchor.Signature)
			apub, pubErr := base64.StdEncoding.DecodeString(anchor.PublicKey)
			if sigErr != nil || pubErr != nil ||
				!cryptosvc.VerifyWithPublicKey(apub, []byte(fmt.Sprintf("%d:%s", anchor.Seq, anchor.Hash)), asig) {
				res.Valid = false
				res.Reason = "外部锚定签名校验失败（疑似被替换）"
				return res, nil
			}
		}
	}
	var events []entity.AuditEvent
	err = s.db.GetScan(ctx, &events, auditColumns+` FROM sys_audit_event WHERE seq >= ? AND seq <= ? ORDER BY seq ASC`, fromSeq, toSeq)
	if err != nil {
		return nil, err
	}
	prev := s.prevHashBefore(ctx, fromSeq-1)
	if prev == "" {
		prev = strings.Repeat("0", 64)
	}
	for _, ev := range events {
		res.Checked++
		if ev.PrevHash != prev {
			res.Valid = false
			res.BrokenSeq = ev.Seq
			res.Reason = "prev_hash 与前一记录不一致"
			return res, nil
		}
		canon := canonicalEvent{
			EventID: ev.EventID, OccurredAt: ev.OccurredAt.UTC().Format("2006-01-02T15:04:05.000Z"),
			ActorID: ev.ActorID, ActorName: ev.ActorName, ActorRoles: ev.ActorRoles,
			Action: ev.Action, TargetType: ev.TargetType, TargetID: ev.TargetID, Result: ev.Result,
			IP: ev.IP, UserAgent: ev.UserAgent, TraceID: ev.TraceID, RiskLevel: ev.RiskLevel, Detail: ev.Detail,
		}
		raw, err := canon.JSON()
		if err != nil {
			return nil, err
		}
		sum := s.crypto.Hash(append([]byte(ev.PrevHash), raw...))
		if hex.EncodeToString(sum) != ev.Hash {
			res.Valid = false
			res.BrokenSeq = ev.Seq
			res.Reason = "记录内容哈希不匹配（疑似被篡改）"
			return res, nil
		}
		prev = ev.Hash
	}

	anchors, err := s.AnchorList(ctx)
	if err != nil {
		return nil, err
	}
	for _, a := range anchors {
		if a.EndSeq < fromSeq || a.EndSeq > toSeq {
			continue
		}
		res.AnchorsChecked++
		pub, err := base64.StdEncoding.DecodeString(a.PublicKey)
		if err != nil {
			res.AnchorErrors = append(res.AnchorErrors, fmt.Sprintf("批次 %d 公钥解析失败", a.BatchNo))
			continue
		}
		sig, err := base64.StdEncoding.DecodeString(a.Signature)
		if err != nil {
			res.AnchorErrors = append(res.AnchorErrors, fmt.Sprintf("批次 %d 签名解析失败", a.BatchNo))
			continue
		}
		var ev entity.AuditEvent
		if err := s.db.GetScan(ctx, &ev, auditColumns+" FROM sys_audit_event WHERE seq = ?", a.EndSeq); err != nil || ev.EventID == "" {
			// The anchored event may already be archived. The archive head is
			// the same chain hash, so verification still succeeds.
			var rec entity.AuditArchive
			if err := s.db.GetScan(ctx, &rec, `SELECT id, start_seq, end_seq, chain_hash FROM sys_audit_archive
				WHERE start_seq <= ? AND end_seq >= ? ORDER BY end_seq DESC LIMIT 1`, a.EndSeq, a.EndSeq); err == nil && rec.ID != 0 && rec.EndSeq == a.EndSeq {
				if rec.ChainHash == a.ChainHash {
					res.AnchorsValid++
					continue
				}
			}
			res.AnchorErrors = append(res.AnchorErrors, fmt.Sprintf("批次 %d 锚定事件缺失", a.BatchNo))
			continue
		}
		if ev.Hash != a.ChainHash {
			res.AnchorErrors = append(res.AnchorErrors, fmt.Sprintf("批次 %d 链头哈希不一致", a.BatchNo))
			continue
		}
		if !cryptosvc.VerifyWithPublicKey(pub, []byte(a.ChainHash), sig) {
			res.AnchorErrors = append(res.AnchorErrors, fmt.Sprintf("批次 %d SM2 签名验证失败", a.BatchNo))
			continue
		}
		res.AnchorsValid++
	}
	if len(res.AnchorErrors) > 0 {
		res.Valid = false
		if res.Reason == "" {
			res.Reason = "批次锚定校验失败"
		}
	}
	return res, nil
}

func (s *Store) lastSeq(ctx context.Context) (int64, error) {
	v, err := s.db.GetValue(ctx, "SELECT last_seq FROM sys_audit_chain_state WHERE id = 1")
	if err != nil {
		return 0, err
	}
	return v.Int64(), nil
}

// prevHashBefore returns the chain hash that precedes seq, consulting the
// archive metadata when the event itself has been archived.
func (s *Store) prevHashBefore(ctx context.Context, seq int64) string {
	if seq <= 0 {
		return strings.Repeat("0", 64)
	}
	var ev entity.AuditEvent
	if err := s.db.GetScan(ctx, &ev, auditColumns+" FROM sys_audit_event WHERE seq = ?", seq); err == nil && ev.EventID != "" {
		return ev.Hash
	}
	var rec entity.AuditArchive
	if err := s.db.GetScan(ctx, &rec, `SELECT id, start_seq, end_seq, chain_hash FROM sys_audit_archive
		WHERE start_seq <= ? AND end_seq >= ? ORDER BY end_seq DESC LIMIT 1`, seq, seq); err == nil && rec.ID != 0 && rec.EndSeq == seq {
		return rec.ChainHash
	}
	return ""
}

// Count returns the total number of audit events.
func (s *Store) Count(ctx context.Context) (int64, error) { return s.lastSeq(ctx) }
