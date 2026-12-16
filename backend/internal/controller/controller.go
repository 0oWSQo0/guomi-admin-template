// Package controller adapts HTTP requests to the logic layer.
package controller

import (
	"context"
	"net"
	"net/http"
	"strconv"
	"strings"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/httpx"
)

// Handler holds the shared logic dependency.
type Handler struct {
	L *logic.Logic
}

func New(l *logic.Logic) *Handler { return &Handler{L: l} }

func (h *Handler) ctx(r *http.Request) context.Context { return r.Context() }

func (h *Handler) principal(r *http.Request) (*authctx.Principal, error) {
	p := authctx.PrincipalFrom(r.Context())
	if p == nil {
		return nil, errcode.Unauthenticated
	}
	return p, nil
}

func pathInt64(r *http.Request, name string) (int64, error) {
	raw := r.PathValue(name)
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return 0, errcode.InvalidArgument.WithDetails(map[string]string{name: "必须为正整数"})
	}
	return id, nil
}

func queryInt(r *http.Request, name string, def int) int {
	raw := strings.TrimSpace(r.URL.Query().Get(name))
	if raw == "" {
		return def
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		return def
	}
	return n
}

func queryInt64(r *http.Request, name string) int64 {
	raw := strings.TrimSpace(r.URL.Query().Get(name))
	if raw == "" {
		return 0
	}
	n, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0
	}
	return n
}

func queryBool(r *http.Request, name string) bool {
	switch strings.ToLower(strings.TrimSpace(r.URL.Query().Get(name))) {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}

// ClientIP extracts the source address. X-Forwarded-For / X-Real-IP are only
// honoured when the direct peer is a configured trusted proxy, so a client
// cannot spoof its address by sending the headers itself.
func ClientIP(r *http.Request, cfg *config.Config) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if cfg != nil && cfg.Server.TrustProxy && cfg.ProxyTrusted(host) {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			first := strings.TrimSpace(strings.Split(xff, ",")[0])
			if ip := net.ParseIP(first); ip != nil {
				return ip.String()
			}
		}
		if real := strings.TrimSpace(r.Header.Get("X-Real-IP")); real != "" {
			if ip := net.ParseIP(real); ip != nil {
				return ip.String()
			}
		}
	}
	return host
}

func (h *Handler) sourceIP(r *http.Request) string {
	if meta, ok := authctx.ClientFrom(r.Context()); ok {
		return meta.IP
	}
	return ClientIP(r, h.L.Cfg)
}

func writeOK(w http.ResponseWriter, r *http.Request, data any) {
	httpx.OK(w, r, data)
}
