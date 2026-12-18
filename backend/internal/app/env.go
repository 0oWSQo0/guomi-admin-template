// Package app assembles the runtime container: configuration, password
// service, install state, database handles and the audit store. Business
// layers obtain their dependencies from this container only.
package app

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	_ "github.com/gogf/gf/contrib/drivers/mysql/v2"
	_ "github.com/gogf/gf/contrib/drivers/sqlite/v2"
	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/pkg/audit"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/dialect"
	"gmcms.local/server/internal/pkg/installstate"
	"gmcms.local/server/internal/pkg/password"
	"gmcms.local/server/internal/pkg/ratelimit"
	"gmcms.local/server/internal/pkg/ukey"
	"gmcms.local/server/migrations"
)

// Version is the released template version.
const Version = "1.0.4"

// Env is the process-wide dependency container. The database handles are nil
// until the system has been installed (or an installed runtime was restored).
type Env struct {
	Cfg       *config.Config
	Crypto    cryptosvc.Service
	UKey      *ukey.Service
	State     *installstate.State
	Limiter   *ratelimit.Limiter
	Dialect   dialect.Dialect
	StartedAt time.Time

	policyMu sync.RWMutex
	policy   password.Policy

	dbMu      sync.RWMutex
	db        gdb.DB
	store     *dao.Store
	audit     *audit.Store
	installed bool
	installID string

	// auditBroken trips when an audit append fails. Mutating business requests
	// are then refused until auditing recovers (fail-closed).
	auditBroken atomic.Bool

	installMu sync.Mutex
}

// New builds the container. Crypto is created by the caller so that the
// production soft-provider refusal happens before any listener is opened.
func New(cfg *config.Config, crypto cryptosvc.Service) (*Env, error) {
	d, err := dialect.ByName(cfg.Database.Driver)
	if err != nil {
		return nil, err
	}
	state := installstate.New(cfg.Install.DataDir, time.Duration(cfg.Install.TokenTTLMinutes)*time.Minute, cfg.Security.InstallAllowPublic)
	if err := state.EnsureDir(); err != nil {
		return nil, err
	}
	ukeySvc, err := ukey.New(ukey.Config{
		Enabled:        cfg.Auth.UKey.Enabled,
		Mode:           cfg.Auth.UKey.Mode,
		ChallengeTTL:   time.Duration(cfg.Auth.UKey.ChallengeTTL) * time.Second,
		ClockSkew:      time.Duration(cfg.Auth.UKey.ClockSkew) * time.Second,
		MaxChainDepth:  cfg.Auth.UKey.MaxChainDepth,
		TrustRootsFile: cfg.Auth.UKey.TrustRootsFile,
		CRLFile:        cfg.Auth.UKey.CRLFile,
		CRLMaxAge:      time.Duration(cfg.Auth.UKey.CRLMaxAgeHours) * time.Hour,
		OCSPMode:       cfg.Auth.UKey.OCSPMode,
		BindingsFile:   cfg.Auth.UKey.BindingsFile,
	})
	if err != nil {
		return nil, fmt.Errorf("初始化 UKey 服务失败: %w", err)
	}
	return &Env{
		Cfg:       cfg,
		Crypto:    crypto,
		UKey:      ukeySvc,
		State:     state,
		Limiter:   ratelimit.New(),
		Dialect:   d,
		StartedAt: time.Now(),
		policy: password.Policy{
			MinLength:  cfg.Security.PasswordMinLength,
			ExpireDays: cfg.Security.PasswordExpireDays,
			History:    cfg.Security.PasswordHistory,
		},
	}, nil
}

// Policy returns a snapshot of the active password policy.
func (e *Env) Policy() password.Policy {
	e.policyMu.RLock()
	defer e.policyMu.RUnlock()
	return e.policy
}

// SetPolicy replaces the active password policy (hot reload from sys_config).
func (e *Env) SetPolicy(p password.Policy) {
	e.policyMu.Lock()
	e.policy = p
	e.policyMu.Unlock()
}

// DB returns the business database handle, or nil when not installed.
func (e *Env) DB() gdb.DB {
	e.dbMu.RLock()
	defer e.dbMu.RUnlock()
	return e.db
}

// Store returns the SQL access layer, or nil when not installed.
func (e *Env) Store() *dao.Store {
	e.dbMu.RLock()
	defer e.dbMu.RUnlock()
	return e.store
}

// Audit returns the append-only audit store, or nil when not installed.
func (e *Env) Audit() *audit.Store {
	e.dbMu.RLock()
	defer e.dbMu.RUnlock()
	return e.audit
}

// Installed reports whether the runtime has an active database.
func (e *Env) Installed() bool {
	e.dbMu.RLock()
	defer e.dbMu.RUnlock()
	return e.installed
}

// InstallID returns the recorded install identifier.
func (e *Env) InstallID() string {
	e.dbMu.RLock()
	defer e.dbMu.RUnlock()
	return e.installID
}

// InstallMutex serializes install attempts in this process.
func (e *Env) InstallMutex() *sync.Mutex { return &e.installMu }

// Activate switches the container to an installed database.
func (e *Env) Activate(db gdb.DB, installID string) {
	e.dbMu.Lock()
	defer e.dbMu.Unlock()
	e.db = db
	e.store = dao.New(db, e.Dialect)
	e.audit = audit.New(db, e.Crypto, e.Dialect, e.Cfg.Audit.BatchSize)
	// Keep the signed audit head anchored outside the database so that a
	// restored/rolled-back sys_audit_head row is detected on verification.
	e.audit.SetHeadAnchor(filepath.Join(e.Cfg.Install.DataDir, "audit-head.anchor"))
	e.installed = true
	e.installID = installID
}

// Deactivate drops database handles.
func (e *Env) Deactivate() {
	e.dbMu.Lock()
	defer e.dbMu.Unlock()
	if e.db != nil {
		_ = e.db.Close(context.Background())
	}
	e.db = nil
	e.store = nil
	e.audit = nil
	e.installed = false
	e.installID = ""
	e.auditBroken.Store(false)
}

// OpenDatabase opens a MariaDB connection for the given DSN.
func OpenDatabase(dsn string, debug bool) (gdb.DB, error) {
	return OpenDatabaseFor("mysql", dsn, debug)
}

// OpenDatabaseFor opens a database using the configured driver. The SQLite
// profile is pure Go (no cgo) and enables WAL plus a busy timeout so that a
// single-node installation remains usable.
func OpenDatabaseFor(driver, dsn string, debug bool) (gdb.DB, error) {
	if driver == "sqlite" || driver == "sqlite3" {
		db, err := gdb.New(gdb.ConfigNode{
			Type:  "sqlite",
			Name:  dsn,
			Extra: "journal_mode:WAL,busy_timeout:5000,synchronous:NORMAL,foreign_keys:on",
			Debug: debug,
		})
		if err != nil {
			return nil, err
		}
		return db, nil
	}
	db, err := gdb.New(gdb.ConfigNode{Type: "mysql", Link: dsn, Debug: debug})
	if err != nil {
		return nil, err
	}
	return db, nil
}

// selectRuntimeDSN chooses the DSN the service runs with. A configured runtime
// account (environment/config) always wins so that DDL credentials captured
// during installation can never take effect (D-12).
func selectRuntimeDSN(cfg *config.Config, rt *installstate.Runtime) string {
	if cfg == nil {
		return ""
	}
	if cfg.IsSQLite() {
		return cfg.DSN()
	}
	if cfg.Database.Pass != "" {
		return cfg.RuntimeDSN()
	}
	if rt != nil {
		return rt.DSN
	}
	return ""
}

// TryRestore connects to a previously installed database when the install
// runtime file or configured DSN points at a valid installation.
func (e *Env) TryRestore(ctx context.Context) error {
	rt, err := e.State.LoadRuntime()
	if err != nil {
		return err
	}
	dsn := selectRuntimeDSN(e.Cfg, rt)
	if dsn == "" {
		return nil
	}
	// D-12: runtime credentials from env/config always win over install.json.
	if rt != nil && rt.DSN != "" && e.Cfg != nil && !e.Cfg.IsSQLite() && e.Cfg.Database.Pass != "" && rt.DSN != dsn {
		e.State.Journal("RUNTIME_DSN_OVERRIDDEN", map[string]any{"reason": "install.json 中的 DSN 被运行账号环境变量覆盖"})
	}
	db, err := OpenDatabaseFor(e.Cfg.Database.Driver, dsn, e.Cfg.Database.Debug)
	if err != nil {
		return err
	}
	if err := db.PingMaster(); err != nil {
		_ = db.Close(ctx)
		if e.State.Installed() {
			return err
		}
		return nil
	}
	if err := migrations.New(db, dsn, e.Dialect).Check(ctx, migrations.CurrentVersion()); err != nil {
		_ = db.Close(ctx)
		return fmt.Errorf("数据库结构版本校验失败，请先执行 gm_cms migrate up: %w", err)
	}
	var rec struct {
		InstallID string `orm:"install_id"`
	}
	one, err := db.GetOne(ctx, "SELECT install_id FROM sys_install WHERE id = 1")
	if err != nil || one.IsEmpty() {
		_ = db.Close(ctx)
		return nil
	}
	if err := one.Struct(&rec); err != nil || rec.InstallID == "" {
		_ = db.Close(ctx)
		return nil
	}
	e.Activate(db, rec.InstallID)
	if !e.State.Installed() {
		_ = e.State.WriteLock(rec.InstallID, Version)
	}
	return nil
}

// Record appends an audit event. Before installation (or if the audit store is
// unavailable) the event is written to the local install journal so that
// security-relevant actions are never lost silently.
func (e *Env) Record(ctx context.Context, ev audit.Event) {
	if p := authctx.PrincipalFrom(ctx); p != nil {
		if ev.ActorID == 0 {
			ev.ActorID = p.UserID
		}
		if ev.ActorName == "" {
			ev.ActorName = p.Username
		}
		if len(ev.ActorRoles) == 0 {
			ev.ActorRoles = p.Roles
		}
	}
	if meta, ok := authctx.ClientFrom(ctx); ok {
		if ev.IP == "" {
			ev.IP = meta.IP
		}
		if ev.UserAgent == "" {
			ev.UserAgent = meta.UserAgent
		}
	}
	if ev.TraceID == "" {
		ev.TraceID = authctx.TraceIDFrom(ctx)
	}
	if ev.OccurredAt.IsZero() {
		ev.OccurredAt = time.Now().UTC()
	}
	store := e.Audit()
	if store == nil {
		e.State.Journal(ev.Action, map[string]any{
			"actor": ev.ActorName, "targetType": ev.TargetType, "targetId": ev.TargetID,
			"result": ev.Result, "ip": ev.IP, "traceId": ev.TraceID, "detail": ev.Detail,
		})
		return
	}
	if _, err := store.Append(ctx, ev); err != nil {
		e.auditBroken.Store(true)
		slog.Error("audit append failed", "action", ev.Action, "err", err, "traceId", ev.TraceID)
		e.State.Journal("AUDIT_WRITE_FAILED", map[string]any{"action": ev.Action, "error": err.Error()})
		return
	}
	e.auditBroken.Store(false)
}

// AuditDegraded reports whether the audit trail is currently unwritable.
func (e *Env) AuditDegraded() bool { return e.auditBroken.Load() }

// MustStore returns the store or an error when the system is not installed.
func (e *Env) MustStore() (*dao.Store, error) {
	s := e.Store()
	if s == nil {
		return nil, errors.New("system is not installed")
	}
	return s, nil
}
