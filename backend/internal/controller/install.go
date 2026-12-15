package controller

import (
	"net/http"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/httpx"
	"gmcms.local/server/migrations"
)

// InstallStatus serves GET /install/status.
func (h *Handler) InstallStatus(w http.ResponseWriter, r *http.Request) {
	writeOK(w, r, h.L.Status(h.sourceIP(r)))
}

// InstallTokenVerify serves POST /install/token/verify.
func (h *Handler) InstallTokenVerify(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token string `json:"token"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.VerifyInstallToken(h.ctx(r), h.sourceIP(r), body.Token)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// InstallTestDB serves POST /install/test-db.
func (h *Handler) InstallTestDB(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token string        `json:"token"`
		DB    logic.DBInput `json:"db"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if _, err := h.L.VerifyInstallToken(h.ctx(r), h.sourceIP(r), body.Token); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.TestDB(h.ctx(r), h.sourceIP(r), body.DB)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// InstallRun serves POST /install/run.
func (h *Handler) InstallRun(w http.ResponseWriter, r *http.Request) {
	var body logic.InstallRunInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.Run(h.ctx(r), h.sourceIP(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, result)
}

// NotFound is the JSON 404 handler.
func (h *Handler) NotFound(w http.ResponseWriter, r *http.Request) {
	httpx.Error(w, r, errcode.NotFound)
}

// MethodNotAllowed is the JSON 405 handler for audit tampering attempts.
func (h *Handler) MethodNotAllowed(w http.ResponseWriter, r *http.Request) {
	httpx.Error(w, r, errcode.AuditImmutable)
}

// Health serves GET /healthz.
func (h *Handler) Health(w http.ResponseWriter, r *http.Request) {
	status := h.L.Health(h.ctx(r))
	code := http.StatusOK
	if status.Status != "ok" {
		code = http.StatusServiceUnavailable
	}
	httpx.WriteJSON(w, r, code, map[string]any{"code": "OK", "message": "成功", "data": status})
}

// Version serves GET /api/v1/version.
func (h *Handler) Version(w http.ResponseWriter, r *http.Request) {
	writeOK(w, r, map[string]string{"version": app.Version, "schema": migrations.CurrentVersion()})
}
