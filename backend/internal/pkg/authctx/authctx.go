// Package authctx carries request-scoped identity and tracing values.
package authctx

import "context"

type ctxKey int

const (
	keyTraceID ctxKey = iota
	keyPrincipal
	keyClient
)

// ClientMeta carries the request source information required by auditing.
type ClientMeta struct {
	IP        string
	UserAgent string
}

// WithClient stores the request client metadata.
func WithClient(ctx context.Context, m ClientMeta) context.Context {
	return context.WithValue(ctx, keyClient, m)
}

// ClientFrom returns the request client metadata.
func ClientFrom(ctx context.Context) (ClientMeta, bool) {
	if ctx == nil {
		return ClientMeta{}, false
	}
	m, ok := ctx.Value(keyClient).(ClientMeta)
	return m, ok
}

// Principal is the authenticated caller.
type Principal struct {
	UserID         int64
	Username       string
	DisplayName    string
	DeptID         int64
	DeptActive     bool
	Roles          []string
	RoleIDs        []int64
	Permissions    map[string]bool
	SessionID      int64
	MustChange     bool
	PwdExpired     bool
	Bootstrap      bool // initial super administrator not yet demoted
	MustEnrollTOTP bool // role requires TOTP but no confirmed binding exists
}

// Has reports whether the principal holds a permission code.
func (p *Principal) Has(code string) bool {
	if p == nil {
		return false
	}
	return p.Permissions[code]
}

// WithTraceID stores the request trace id.
func WithTraceID(ctx context.Context, traceID string) context.Context {
	return context.WithValue(ctx, keyTraceID, traceID)
}

// TraceIDFrom returns the request trace id.
func TraceIDFrom(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	v, _ := ctx.Value(keyTraceID).(string)
	return v
}

// WithPrincipal stores the authenticated principal.
func WithPrincipal(ctx context.Context, p *Principal) context.Context {
	return context.WithValue(ctx, keyPrincipal, p)
}

// PrincipalFrom returns the authenticated principal, or nil.
func PrincipalFrom(ctx context.Context) *Principal {
	if ctx == nil {
		return nil
	}
	p, _ := ctx.Value(keyPrincipal).(*Principal)
	return p
}
