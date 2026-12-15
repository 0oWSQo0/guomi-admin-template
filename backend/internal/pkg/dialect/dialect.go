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

// ByName returns a dialect by configuration name.
func ByName(name string) (Dialect, error) {
	switch strings.ToLower(name) {
	case "", "mariadb", "mysql":
		return MariaDB{}, nil
	default:
		return nil, fmt.Errorf("unsupported sql dialect %q", name)
	}
}
