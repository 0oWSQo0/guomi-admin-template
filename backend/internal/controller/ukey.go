package controller

import (
	"net/http"

	"gmcms.local/server/internal/pkg/httpx"
	"gmcms.local/server/internal/pkg/ukey"
)

// UKeyChallenge serves POST /api/v1/auth/ukey/challenge.
func (h *Handler) UKeyChallenge(w http.ResponseWriter, r *http.Request) {
	var body ukey.ChallengeRequest
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.UKeyLoginChallenge(h.ctx(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// UKeyLogin serves POST /api/v1/auth/ukey/login.
func (h *Handler) UKeyLogin(w http.ResponseWriter, r *http.Request) {
	var body ukey.LoginRequest
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.UKeyLogin(h.ctx(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if result.Token != "" {
		h.setSessionCookie(w, result.Token, result.ExpiresAt)
	}
	writeOK(w, r, result)
}

// UKeyBindChallenge serves POST /api/v1/auth/ukey/bind/challenge.
func (h *Handler) UKeyBindChallenge(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body ukey.ChallengeRequest
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.UKeyBindChallenge(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// UKeyBind serves POST /api/v1/auth/ukey/bind.
func (h *Handler) UKeyBind(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body ukey.BindRequest
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.UKeyBind(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// UKeyBindings serves GET /api/v1/auth/ukey.
func (h *Handler) UKeyBindings(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	list, err := h.L.UKeyBindings(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"items": list})
}

// UKeyUnbind serves DELETE /api/v1/auth/ukey/{fingerprint}.
func (h *Handler) UKeyUnbind(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.UKeyUnbind(h.ctx(r), p, r.PathValue("fingerprint")); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"unbound": true})
}
