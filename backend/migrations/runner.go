// Package migrations embeds and applies versioned SQL migrations per dialect.
package migrations

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"embed"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/pkg/dialect"
)

//go:embed mysql/*.sql
//go:embed sqlite/*.sql
var files embed.FS

const currentVersion = "0005"

// CurrentVersion is the schema version this binary expects.
func CurrentVersion() string { return currentVersion }

type File struct {
	Version  string
	Name     string
	UpSQL    string
	DownSQL  string
	Checksum string
}

type Runner struct {
	db      gdb.DB
	dsn     string
	dialect dialect.Dialect
}

func New(db gdb.DB, dsn string, d dialect.Dialect) *Runner {
	return &Runner{db: db, dsn: dsn, dialect: d}
}

func dirFor(dialectName string) (string, error) {
	switch strings.ToLower(dialectName) {
	case "sqlite", "sqlite3":
		return "sqlite", nil
	default:
		return "mysql", nil
	}
}

// Load reads embedded migration files in version order for MariaDB.
func Load() ([]File, error) { return LoadFor("mariadb") }

// LoadFor reads embedded migration files for a dialect.
func LoadFor(dialectName string) ([]File, error) {
	dir, err := dirFor(dialectName)
	if err != nil {
		return nil, err
	}
	entries, err := files.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	byVersion := map[string]*File{}
	for _, e := range entries {
		name := e.Name()
		if !strings.HasSuffix(name, ".up.sql") && !strings.HasSuffix(name, ".down.sql") {
			continue
		}
		base := strings.TrimSuffix(strings.TrimSuffix(name, ".up.sql"), ".down.sql")
		parts := strings.SplitN(base, "_", 2)
		if len(parts) != 2 {
			return nil, fmt.Errorf("invalid migration filename %q", name)
		}
		version, title := parts[0], parts[1]
		raw, err := files.ReadFile(dir + "/" + name)
		if err != nil {
			return nil, err
		}
		f := byVersion[version]
		if f == nil {
			f = &File{Version: version, Name: title}
			byVersion[version] = f
		}
		if strings.HasSuffix(name, ".up.sql") {
			f.UpSQL = string(raw)
			sum := sha256.Sum256(raw)
			f.Checksum = hex.EncodeToString(sum[:])
		} else {
			f.DownSQL = string(raw)
		}
	}
	out := make([]File, 0, len(byVersion))
	for _, f := range byVersion {
		if f.UpSQL == "" {
			return nil, fmt.Errorf("migration %s lacks up script", f.Version)
		}
		out = append(out, *f)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Version < out[j].Version })
	return out, nil
}

func (r *Runner) ensureTable(ctx context.Context) error {
	if r.dialect.Name() == "sqlite" {
		_, err := r.db.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migration (
			version TEXT NOT NULL PRIMARY KEY,
			name TEXT NOT NULL,
			checksum TEXT NOT NULL,
			applied_at DATETIME NOT NULL
		)`)
		return err
	}
	_, err := r.db.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migration (
		version VARCHAR(32) NOT NULL,
		name VARCHAR(128) NOT NULL,
		checksum CHAR(64) NOT NULL,
		applied_at DATETIME(3) NOT NULL,
		PRIMARY KEY (version)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`)
	return err
}

func (r *Runner) applied(ctx context.Context) (map[string]string, error) {
	rows, err := r.db.GetAll(ctx, "SELECT version, checksum FROM schema_migration")
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	for _, row := range rows {
		out[row["version"].String()] = row["checksum"].String()
	}
	return out, nil
}

type lockConn struct {
	conn *sql.Conn
}

func (r *Runner) acquireLock(ctx context.Context) (*lockConn, error) {
	if !r.dialect.SupportsAdvisoryLock() {
		return &lockConn{}, nil
	}
	sqlDB, err := r.db.Master()
	if err != nil {
		return nil, err
	}
	conn, err := sqlDB.Conn(ctx)
	if err != nil {
		return nil, err
	}
	var got sql.NullInt64
	if err := conn.QueryRowContext(ctx, "SELECT GET_LOCK('gm_cms_migrate', 30)").Scan(&got); err != nil {
		_ = conn.Close()
		return nil, err
	}
	if !got.Valid || got.Int64 != 1 {
		_ = conn.Close()
		return nil, fmt.Errorf("could not acquire migration advisory lock")
	}
	return &lockConn{conn: conn}, nil
}

func (l *lockConn) release() {
	if l == nil || l.conn == nil {
		return
	}
	_, _ = l.conn.ExecContext(context.Background(), "SELECT RELEASE_LOCK('gm_cms_migrate')")
	_ = l.conn.Close()
}

// Up applies all pending migrations, optionally restricted to versions.
func (r *Runner) Up(ctx context.Context, only map[string]bool) error {
	if err := r.ensureTable(ctx); err != nil {
		return err
	}
	lock, err := r.acquireLock(ctx)
	if err != nil {
		return err
	}
	defer lock.release()

	all, err := LoadFor(r.dialect.Name())
	if err != nil {
		return err
	}
	done, err := r.applied(ctx)
	if err != nil {
		return err
	}
	for _, f := range all {
		if only != nil && !only[f.Version] {
			continue
		}
		if checksum, ok := done[f.Version]; ok {
			if checksum != f.Checksum {
				return fmt.Errorf("migration %s checksum mismatch (db=%s binary=%s)", f.Version, checksum, f.Checksum)
			}
			continue
		}
		if err := r.execScript(ctx, f.UpSQL); err != nil {
			return fmt.Errorf("apply migration %s: %w", f.Version, err)
		}
		if _, err := r.db.Exec(ctx, "INSERT INTO schema_migration (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)",
			f.Version, f.Name, f.Checksum, time.Now().UTC()); err != nil {
			return fmt.Errorf("record migration %s: %w", f.Version, err)
		}
	}
	return nil
}

// Down rolls back all applied migrations in reverse order.
func (r *Runner) Down(ctx context.Context) error {
	if err := r.ensureTable(ctx); err != nil {
		return err
	}
	lock, err := r.acquireLock(ctx)
	if err != nil {
		return err
	}
	defer lock.release()

	all, err := LoadFor(r.dialect.Name())
	if err != nil {
		return err
	}
	done, err := r.applied(ctx)
	if err != nil {
		return err
	}
	for i := len(all) - 1; i >= 0; i-- {
		f := all[i]
		if _, ok := done[f.Version]; !ok {
			continue
		}
		if strings.TrimSpace(f.DownSQL) != "" {
			if err := r.execScript(ctx, f.DownSQL); err != nil {
				return fmt.Errorf("rollback migration %s: %w", f.Version, err)
			}
		}
		if _, err := r.db.Exec(ctx, "DELETE FROM schema_migration WHERE version = ?", f.Version); err != nil {
			return err
		}
	}
	return nil
}

// Check verifies that applied migrations match this binary and reach the expected version.
func (r *Runner) Check(ctx context.Context, expected string) error {
	done, err := r.applied(ctx)
	if err != nil {
		return err
	}
	all, err := LoadFor(r.dialect.Name())
	if err != nil {
		return err
	}
	for _, f := range all {
		if cs, ok := done[f.Version]; ok && cs != f.Checksum {
			return fmt.Errorf("migration %s checksum mismatch", f.Version)
		}
	}
	if expected != "" && done[expected] == "" {
		return fmt.Errorf("database schema is not at expected version %s (found latest applied)", expected)
	}
	return nil
}

// Applied returns applied versions and checksums.
func (r *Runner) Applied(ctx context.Context) (map[string]string, error) {
	return r.applied(ctx)
}

func (r *Runner) execScript(ctx context.Context, script string) error {
	for _, stmt := range SplitStatements(script) {
		if strings.TrimSpace(stmt) == "" {
			continue
		}
		if _, err := r.db.Exec(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

// SplitStatements splits a SQL script on semicolons outside strings and comments.
func SplitStatements(script string) []string {
	var out []string
	var buf strings.Builder
	var quote byte
	lineComment := false
	blockComment := false
	for i := 0; i < len(script); i++ {
		c := script[i]
		if lineComment {
			if c == '\n' {
				lineComment = false
				buf.WriteByte(c)
			}
			continue
		}
		if blockComment {
			if c == '*' && i+1 < len(script) && script[i+1] == '/' {
				blockComment = false
				i++
			}
			continue
		}
		if quote != 0 {
			buf.WriteByte(c)
			if c == '\\' && i+1 < len(script) {
				i++
				buf.WriteByte(script[i])
				continue
			}
			if c == quote {
				quote = 0
			}
			continue
		}
		switch c {
		case '\'', '"', '`':
			quote = c
			buf.WriteByte(c)
		case '-':
			if i+1 < len(script) && script[i+1] == '-' {
				lineComment = true
				i++
			} else {
				buf.WriteByte(c)
			}
		case '#':
			lineComment = true
		case '/':
			if i+1 < len(script) && script[i+1] == '*' {
				blockComment = true
				i++
			} else {
				buf.WriteByte(c)
			}
		case ';':
			out = append(out, buf.String())
			buf.Reset()
		default:
			buf.WriteByte(c)
		}
	}
	if strings.TrimSpace(buf.String()) != "" {
		out = append(out, buf.String())
	}
	return out
}
