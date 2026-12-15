// Package dialect isolates SQL dialect differences from business code.
package dialect

import (
	"fmt"
	"strings"
)

// Dialect describes the SQL capabilities the application relies on.
// Business SQL must never hard-code a vendor function or paging syntax.
type Dialect interface {
	Name() string
	Placeholder(index int) string
	Paginate(query string, offset, limit int) (string, []any)
	NowExpr() string
	Boolean(v bool) any
	SupportsRecursiveCTE() bool
	// UpsertClause appends the vendor specific clause to
	// `INSERT INTO t (...) VALUES (...)`. updated lists the columns that must
	// be overwritten when the key already exists.
	UpsertClause(conflict []string, updated []string) string
	// RowLock returns the suffix used to lock a row inside a transaction.
	// SQLite serialises writers itself and therefore returns an empty string.
	RowLock() string
	// DriverName is the GoFrame driver type ("mysql" or "sqlite").
	DriverName() string
	// SupportsAdvisoryLock reports whether GET_LOCK is available.
	SupportsAdvisoryLock() bool
}

// MariaDB implements Dialect for MariaDB 10.11 / 11.4.
type MariaDB struct{}

func (MariaDB) Name() string { return "mariadb" }

func (MariaDB) Placeholder(int) string { return "?" }

func (MariaDB) Paginate(query string, offset, limit int) (string, []any) {
	q := strings.TrimRight(strings.TrimSpace(query), ";")
	return q + " LIMIT ? OFFSET ?", []any{limit, offset}
}

func (MariaDB) NowExpr() string { return "UTC_TIMESTAMP(3)" }

func (MariaDB) Boolean(v bool) any {
	if v {
		return 1
	}
	return 0
}

func (MariaDB) SupportsRecursiveCTE() bool { return true }

func (MariaDB) UpsertClause(conflict, updated []string) string {
	if len(updated) == 0 {
		return ""
	}
	parts := make([]string, 0, len(updated))
	for _, col := range updated {
		parts = append(parts, col+" = VALUES("+col+")")
	}
	return " ON DUPLICATE KEY UPDATE " + strings.Join(parts, ", ")
}

func (MariaDB) RowLock() string { return " FOR UPDATE" }

func (MariaDB) DriverName() string { return "mysql" }

func (MariaDB) SupportsAdvisoryLock() bool { return true }

// SQLite implements Dialect for the pure-Go SQLite driver. It is restricted to
// single-node, edge and demonstration deployments.
type SQLite struct{}

func (SQLite) Name() string { return "sqlite" }

func (SQLite) Placeholder(int) string { return "?" }

func (SQLite) Paginate(query string, offset, limit int) (string, []any) {
	q := strings.TrimRight(strings.TrimSpace(query), ";")
	return q + " LIMIT ? OFFSET ?", []any{limit, offset}
}

func (SQLite) NowExpr() string { return "CURRENT_TIMESTAMP" }

func (SQLite) Boolean(v bool) any {
	if v {
		return 1
	}
	return 0
}

func (SQLite) SupportsRecursiveCTE() bool { return true }

func (SQLite) UpsertClause(conflict, updated []string) string {
	if len(updated) == 0 {
		return ""
	}
	parts := make([]string, 0, len(updated))
	for _, col := range updated {
		parts = append(parts, col+" = excluded."+col)
	}
	clause := " ON CONFLICT"
	if len(conflict) > 0 {
		clause += " (" + strings.Join(conflict, ", ") + ")"
	}
	return clause + " DO UPDATE SET " + strings.Join(parts, ", ")
}

func (SQLite) RowLock() string { return "" }

func (SQLite) DriverName() string { return "sqlite" }

func (SQLite) SupportsAdvisoryLock() bool { return false }

// ByName returns a dialect by configuration name.
func ByName(name string) (Dialect, error) {
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "", "mariadb", "mysql":
		return MariaDB{}, nil
	case "sqlite", "sqlite3":
		return SQLite{}, nil
	default:
		return nil, fmt.Errorf("unsupported sql dialect %q", name)
	}
}
