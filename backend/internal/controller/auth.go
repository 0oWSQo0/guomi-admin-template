package controller

import (
	"net/http"
	"time"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// Login serves POST /api/v1/auth/login.
func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var body logic.LoginInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.Login(h.ctx(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if result.Token != "" {
		h.setSessionCookie(w, result.Token, result.ExpiresAt)
	}
	writeOK(w, r, result)
}

// sessionCookie builds the session cookie with a deployment-controlled Secure
// flag so that TLS-terminating proxies are supported without weakening a
// direct-TLS deployment.
func (h *Handler) sessionCookie(token string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name: logic.SessionCookie, Value: token, Path: "/", HttpOnly: true,
		Secure:   h.L.Cfg.CookieSecureEnabled(),
		SameSite: http.SameSiteStrictMode, MaxAge: maxAge,
	}
}

// setSessionCookie keeps login and second-factor completion consistent.
func (h *Handler) setSessionCookie(w http.ResponseWriter, token string, expiresAt time.Time) {
	maxAge := int(time.Until(expiresAt).Seconds())
	if maxAge < 0 {
		maxAge = 0
	}
	http.SetCookie(w, h.sessionCookie(token, maxAge))
}

// Logout serves POST /api/v1/auth/logout.
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.Logout(h.ctx(r), p); err != nil {
		httpx.Error(w, r, err)
		return
	}
	http.SetCookie(w, h.sessionCookie("", -1))
	writeOK(w, r, map[string]bool{"loggedOut": true})
}

// Me serves GET /api/v1/auth/me.
func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	profile, err := h.L.Me(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, profile)
}

// ChangePassword serves POST /api/v1/auth/password/change.
func (h *Handler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.ChangePasswordInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.ChangePassword(h.ctx(r), p, body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"changed": true})
}

// SM2PublicKey serves GET /api/v1/auth/sm2-public-key.
func (h *Handler) SM2PublicKey(w http.ResponseWriter, r *http.Request) {
	pub, err := h.L.SM2PublicKey()
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]string{"algorithm": "SM2", "publicKey": pub})
}

// BootstrapComplete serves POST /api/v1/system/bootstrap/complete.
func (h *Handler) BootstrapComplete(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.BootstrapComplete(h.ctx(r), p); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"bootstrapCompleted": true})
}
