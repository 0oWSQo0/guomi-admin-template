package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// TOTPStatus serves GET /api/v1/auth/totp.
func (h *Handler) TOTPStatus(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.TOTPStatus(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// TOTPSetup serves POST /api/v1/auth/totp/setup.
func (h *Handler) TOTPSetup(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.SetupTOTP(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// TOTPBind serves POST /api/v1/auth/totp/bind.
func (h *Handler) TOTPBind(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.TOTPBindInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.BindTOTP(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// TOTPUnbind serves DELETE /api/v1/auth/totp.
func (h *Handler) TOTPUnbind(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.TOTPUnbindInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.UnbindTOTP(h.ctx(r), p, body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"enabled": false})
}

// TOTPLogin serves POST /api/v1/auth/login/totp.
func (h *Handler) TOTPLogin(w http.ResponseWriter, r *http.Request) {
	var body logic.TOTPLoginInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.CompleteTOTPLogin(h.ctx(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	h.setSessionCookie(w, result.Token, result.ExpiresAt)
	writeOK(w, r, result)
}

// SetRoleTOTP serves PUT /api/v1/roles/{id}/totp.
func (h *Handler) SetRoleTOTP(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Required bool `json:"required"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	role, err := h.L.SetRoleTOTPRequired(h.ctx(r), p, id, body.Required)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, role)
}

// RevokeAllSessions serves POST /api/v1/auth/sessions/revoke-all.
func (h *Handler) RevokeAllSessions(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		UserID int64 `json:"userId"`
	}
	if r.ContentLength != 0 {
		if err := httpx.DecodeJSON(r, &body); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	userID, err := h.L.RevokeAllSessions(h.ctx(r), p, body.UserID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"revoked": true, "userId": userID})
}
