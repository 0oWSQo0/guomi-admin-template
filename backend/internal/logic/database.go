package logic

import (
	"context"
	"strconv"
	"strings"
	"time"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
)

// DatabaseView is the console representation of a managed database.
type DatabaseView struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	Engine        string `json:"engine"`
	Version       string `json:"version"`
	Role          string `json:"role"`
	Dialect       string `json:"dialect"`
	Host          string `json:"host"`
	Port          int    `json:"port"`
	Database      string `json:"database"`
	User          string `json:"user"`
	Status        string `json:"status"`
	SchemaVersion string `json:"schemaVersion"`
	Pool          struct {
		MaxOpen int `json:"maxOpen"`
		MaxIdle int `json:"maxIdle"`
	} `json:"pool"`
	Readonly      bool       `json:"readonly"`
	Encrypted     bool       `json:"encrypted"`
	IsDefault     bool       `json:"isDefault"`
	LastCheckedAt *time.Time `json:"lastCheckedAt"`
	LastError     string     `json:"lastError,omitempty"`
	UpdatedAt     time.Time  `json:"updatedAt"`
}

// DatabaseInput is the create/update payload. Passwords are write-only.
type DatabaseInput struct {
	Name      string `json:"name"`
	Engine    string `json:"engine"`
	Role      string `json:"role"`
	Host      string `json:"host"`
	Port      int    `json:"port"`
	Database  string `json:"database"`
	User      string `json:"user"`
	Password  string `json:"password"`
	MaxOpen   int    `json:"maxOpen"`
	MaxIdle   int    `json:"maxIdle"`
	Readonly  *bool  `json:"readonly"`
	Encrypted *bool  `json:"encrypted"`
	IsDefault *bool  `json:"isDefault"`
}

var databaseEngines = map[string]string{
	"mariadb": "mysql", "mysql": "mysql", "sqlite": "sqlite",
	"dameng": "dm", "kingbase": "kingbase", "opengauss": "opengauss",
}
var databaseRoles = map[string]bool{"primary": true, "audit": true, "standalone": true}

func (l *Logic) databaseView(d entity.DatabaseInstance) DatabaseView {
	view := DatabaseView{
		ID: d.ID, Name: d.Name, Engine: d.Engine, Version: d.ServerVersion, Role: d.Role, Dialect: d.Dialect,
		Host: d.Host, Port: d.Port, Database: d.DatabaseName, User: d.Username, Status: d.Status,
		SchemaVersion: d.SchemaVersion, Readonly: d.Readonly, Encrypted: d.Encrypted, IsDefault: d.IsDefault,
		LastCheckedAt: d.LastCheckedAt, LastError: d.LastError, UpdatedAt: d.UpdatedAt,
	}
	view.Pool.MaxOpen = d.MaxOpen
	view.Pool.MaxIdle = d.MaxIdle
	return view
}

// ListDatabases returns configured instances.
func (l *Logic) ListDatabases(ctx context.Context) ([]DatabaseView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rows, err := store.ListDatabases(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]DatabaseView, 0, len(rows))
	for _, d := range rows {
		out = append(out, l.databaseView(d))
	}
	return out, nil
}

// GetDatabase returns one instance.
func (l *Logic) GetDatabase(ctx context.Context, id int64) (*DatabaseView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	d, err := store.DatabaseByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if d == nil {
		return nil, errcode.NotFound
	}
	view := l.databaseView(*d)
	return &view, nil
}

func (l *Logic) encryptDBPassword(pw string) (string, error) {
	if strings.TrimSpace(pw) == "" {
		return "", nil
	}
	wrapped, err := l.Crypto.Encrypt(cryptosvc.PurposeConfigSecret, []byte(pw))
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	return wrapped, nil
}

func (l *Logic) decryptDBPassword(wrapped string) (string, error) {
	if strings.TrimSpace(wrapped) == "" {
		return "", nil
	}
	plain, err := l.Crypto.Decrypt(cryptosvc.PurposeConfigSecret, wrapped)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	return string(plain), nil
}

// CreateDatabase registers a database instance.
func (l *Logic) CreateDatabase(ctx context.Context, p *authctx.Principal, in DatabaseInput) (*DatabaseView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 128 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 128 字"})
	}
	engine := strings.ToLower(strings.TrimSpace(in.Engine))
	dialect, ok := databaseEngines[engine]
	if !ok {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"engine": "必须为 mariadb/sqlite/dameng/kingbase/opengauss"})
	}
	role := defaultString(strings.TrimSpace(in.Role), "primary")
	if !databaseRoles[role] {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"role": "必须为 primary/audit/standalone"})
	}
	if err := validateDatabaseConn(engine, in); err != nil {
		return nil, err
	}
	if existing, err := store.DatabaseByName(ctx, name); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if existing != nil {
		return nil, errcode.Conflict.WithDetails(map[string]string{"name": "实例名称已存在"})
	}
	wrapped, err := l.encryptDBPassword(in.Password)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	readonly, encrypted := false, false
	if in.Readonly != nil {
		readonly = *in.Readonly
	}
	if in.Encrypted != nil {
		encrypted = *in.Encrypted
	}
	rec := entity.DatabaseInstance{
		Name: name, Engine: engine, Role: role, Dialect: dialect, Host: strings.TrimSpace(in.Host),
		Port: defaultPort(engine, in.Port), DatabaseName: strings.TrimSpace(in.Database),
		Username: strings.TrimSpace(in.User), PasswordWrapped: wrapped,
		MaxOpen: defaultInt(in.MaxOpen, 50), MaxIdle: defaultInt(in.MaxIdle, 10),
		Readonly: readonly, Encrypted: encrypted, Status: "unavailable",
		CreatedBy: p.Username, CreatedAt: now, UpdatedAt: now,
	}
	existingCount, err := store.ListDatabases(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if in.IsDefault != nil {
		rec.IsDefault = *in.IsDefault
	} else {
		rec.IsDefault = len(existingCount) == 0
	}
	var id int64
	if err := store.Tx(ctx, func(q dao.Querier) error {
		if rec.IsDefault {
			if err := store.ClearDefaultDatabase(ctx, q); err != nil {
				return err
			}
		}
		newID, err := store.InsertDatabase(ctx, q, &rec)
		if err != nil {
			return err
		}
		id = newID
		return nil
	}); err != nil {
		if isDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"name": "实例名称已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	rec.ID = id
	ev := event(consts.ActionDatabaseCreated, "database_instance", idStr(id))
	ev.Detail = map[string]any{"name": rec.Name, "engine": rec.Engine, "role": rec.Role}
	l.record(ctx, ev)
	view := l.databaseView(rec)
	return &view, nil
}

// UpdateDatabase edits connection metadata and rotates the stored password only
// when a new one is supplied.
func (l *Logic) UpdateDatabase(ctx context.Context, p *authctx.Principal, id int64, in DatabaseInput) (*DatabaseView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.DatabaseByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	if s := strings.TrimSpace(in.Name); s != "" && s != rec.Name {
		if other, err := store.DatabaseByName(ctx, s); err != nil {
			return nil, errcode.Internal.Wrap(err)
		} else if other != nil {
			return nil, errcode.Conflict.WithDetails(map[string]string{"name": "实例名称已存在"})
		}
		rec.Name = s
	}
	if strings.TrimSpace(in.Host) != "" {
		rec.Host = strings.TrimSpace(in.Host)
	}
	if in.Port > 0 {
		rec.Port = in.Port
	}
	if strings.TrimSpace(in.Database) != "" {
		rec.DatabaseName = strings.TrimSpace(in.Database)
	}
	if strings.TrimSpace(in.User) != "" {
		rec.Username = strings.TrimSpace(in.User)
	}
	if in.MaxOpen > 0 {
		rec.MaxOpen = in.MaxOpen
	}
	if in.MaxIdle > 0 {
		rec.MaxIdle = in.MaxIdle
	}
	if in.Readonly != nil {
		rec.Readonly = *in.Readonly
	}
	if in.Encrypted != nil {
		rec.Encrypted = *in.Encrypted
	}
	if in.Password != "" {
		wrapped, err := l.encryptDBPassword(in.Password)
		if err != nil {
			return nil, err
		}
		rec.PasswordWrapped = wrapped
	}
	if err := validateDatabaseConn(rec.Engine, DatabaseInput{
		Host: rec.Host, Port: rec.Port, Database: rec.DatabaseName, User: rec.Username,
	}); err != nil {
		return nil, err
	}
	rec.UpdatedAt = time.Now().UTC()
	wasDefault := rec.IsDefault
	makeDefault := in.IsDefault != nil && *in.IsDefault
	if err := store.Tx(ctx, func(q dao.Querier) error {
		if makeDefault {
			if err := store.ClearDefaultDatabase(ctx, q); err != nil {
				return err
			}
		}
		if err := store.UpdateDatabase(ctx, q, rec); err != nil {
			return err
		}
		if makeDefault {
			return store.SetDefaultDatabase(ctx, q, id)
		}
		return nil
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	rec.IsDefault = wasDefault || makeDefault
	ev := event(consts.ActionDatabaseUpdated, "database_instance", idStr(id))
	ev.Detail = map[string]any{"name": rec.Name, "default": rec.IsDefault}
	l.record(ctx, ev)
	view := l.databaseView(*rec)
	return &view, nil
}

// DeleteDatabase removes a non-default instance.
func (l *Logic) DeleteDatabase(ctx context.Context, p *authctx.Principal, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	rec, err := store.DatabaseByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return errcode.NotFound
	}
	if rec.IsDefault {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "默认实例不可删除，请先切换默认实例"})
	}
	if err := store.DeleteDatabase(ctx, store.DB, id); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDatabaseDeleted, "database_instance", idStr(id))
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"name": rec.Name, "engine": rec.Engine}
	l.record(ctx, ev)
	return nil
}

func validateDatabaseConn(engine string, in DatabaseInput) error {
	if engine == "sqlite" {
		if strings.TrimSpace(in.Database) == "" {
			return errcode.InvalidArgument.WithDetails(map[string]string{"database": "SQLite 需提供文件路径"})
		}
		return nil
	}
	if strings.TrimSpace(in.Host) == "" {
		return errcode.InvalidArgument.WithDetails(map[string]string{"host": "不能为空"})
	}
	if strings.TrimSpace(in.Database) == "" {
		return errcode.InvalidArgument.WithDetails(map[string]string{"database": "不能为空"})
	}
	if strings.TrimSpace(in.User) == "" {
		return errcode.InvalidArgument.WithDetails(map[string]string{"user": "不能为空"})
	}
	return nil
}

func defaultPort(engine string, port int) int {
	if port > 0 {
		return port
	}
	switch engine {
	case "mariadb", "mysql":
		return 3306
	case "dameng":
		return 5236
	case "kingbase":
		return 54321
	case "opengauss":
		return 5432
	default:
		return 0
	}
}

func defaultInt(v, def int) int {
	if v <= 0 {
		return def
	}
	return v
}

// DatabaseTestResult is the connection probe outcome expected by the console.
type DatabaseTestResult struct {
	Reachable     bool      `json:"reachable"`
	LatencyMs     int       `json:"latencyMs"`
	ServerVersion string    `json:"serverVersion"`
	Charset       string    `json:"charset"`
	TestedAt      time.Time `json:"testedAt"`
	Message       string    `json:"message,omitempty"`
}

// TestDatabase probes the instance and persists health metadata.
func (l *Logic) TestDatabase(ctx context.Context, id int64) (*DatabaseTestResult, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.DatabaseByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	result := DatabaseTestResult{TestedAt: time.Now().UTC()}
	status := "unavailable"
	serverVersion, schemaVersion, charset, message := "", "", "", ""
	start := time.Now()
	switch rec.Engine {
	case "mariadb", "mysql", "sqlite":
		password, err := l.decryptDBPassword(rec.PasswordWrapped)
		if err != nil {
			return nil, err
		}
		dsn := l.databaseDSN(*rec, password)
		db, err := app.OpenDatabaseFor(rec.Dialect, dsn, false)
		if err != nil {
			message = err.Error()
			break
		}
		defer db.Close(context.Background())
		if err := db.PingMaster(); err != nil {
			message = err.Error()
			break
		}
		result.Reachable = true
		status = "connected"
		charset = "utf8mb4"
		if rec.Engine == "sqlite" {
			if v, err := db.GetValue(ctx, "SELECT sqlite_version()"); err == nil {
				serverVersion = v.String()
			}
			charset = "UTF-8"
		} else {
			if v, err := db.GetValue(ctx, "SELECT VERSION()"); err == nil {
				serverVersion = v.String()
			}
		}
		if v, err := db.GetValue(ctx, "SELECT version FROM schema_migration ORDER BY version DESC LIMIT 1"); err == nil {
			schemaVersion = v.String()
		}
	default:
		message = "M2-S1 未接入 " + rec.Engine + " 驱动（DB-03 为 P1），仅保存连接配置"
	}
	result.LatencyMs = int(time.Since(start).Milliseconds())
	result.ServerVersion = serverVersion
	result.Charset = charset
	result.Message = message
	if err := store.UpdateDatabaseStatus(ctx, id, status, serverVersion, schemaVersion, message, time.Now().UTC()); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDatabaseTested, "database_instance", idStr(id))
	if result.Reachable {
		ev.Result = consts.ResultSuccess
	} else {
		ev.Result = consts.ResultFailure
	}
	ev.Detail = map[string]any{"engine": rec.Engine, "reachable": result.Reachable, "version": serverVersion, "message": message}
	l.record(ctx, ev)
	return &result, nil
}

func (l *Logic) databaseDSN(rec entity.DatabaseInstance, password string) string {
	if rec.Dialect == "sqlite" {
		return rec.DatabaseName
	}
	return config.DSNFromParts(rec.Host, strconv.Itoa(rec.Port), rec.DatabaseName, rec.Username, password, "utf8mb4")
}

// DatabaseMigrations returns applied schema versions for the instance.
func (l *Logic) DatabaseMigrations(ctx context.Context, id int64) (map[string]any, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.DatabaseByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	if rec.Engine != "mariadb" && rec.Engine != "mysql" && rec.Engine != "sqlite" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"engine": "该引擎迁移版本查询未接入（DB-03 P1）"})
	}
	password, err := l.decryptDBPassword(rec.PasswordWrapped)
	if err != nil {
		return nil, err
	}
	db, err := app.OpenDatabaseFor(rec.Dialect, l.databaseDSN(*rec, password), false)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	defer db.Close(context.Background())
	rows, err := db.GetAll(ctx, "SELECT version, name, applied_at FROM schema_migration ORDER BY version")
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	applied := make([]map[string]any, 0, len(rows))
	latest := ""
	for _, row := range rows {
		v := row["version"].String()
		latest = v
		applied = append(applied, map[string]any{"version": v, "name": row["name"].String(), "appliedAt": row["applied_at"].String()})
	}
	return map[string]any{"schemaVersion": latest, "current": latest, "applied": applied}, nil
}
