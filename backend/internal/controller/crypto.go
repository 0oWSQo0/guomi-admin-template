package controller

import (
	"net/http"
	"strconv"
	"strings"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/httpx"
)

// ListCryptoAlerts serves GET /api/v1/crypto/alerts (D-08).
func (h *Handler) ListCryptoAlerts(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	items, err := h.L.ListCryptoAlerts(h.ctx(r), query.Get("status"), query.Get("severity"), query.Get("type"))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// DetectCryptoAlerts serves POST /api/v1/crypto/alerts/detect (D-16).
func (h *Handler) DetectCryptoAlerts(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.DetectCryptoAlerts(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// AcknowledgeCryptoAlert serves POST /api/v1/crypto/alerts/{id}/ack.
func (h *Handler) AcknowledgeCryptoAlert(w http.ResponseWriter, r *http.Request) {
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
	view, err := h.L.AcknowledgeCryptoAlert(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// CloseCryptoAlert serves POST /api/v1/crypto/alerts/{id}/close.
func (h *Handler) CloseCryptoAlert(w http.ResponseWriter, r *http.Request) {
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
	view, err := h.L.CloseCryptoAlert(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// CryptoStatus serves GET /api/v1/crypto/status.
func (h *Handler) CryptoStatus(w http.ResponseWriter, r *http.Request) {
	status, err := h.L.CryptoStatus(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, status)
}

// ListCryptoKeys serves GET /api/v1/crypto/keys (metadata only).
func (h *Handler) ListCryptoKeys(w http.ResponseWriter, r *http.Request) {
	keys, err := h.L.ListCryptoKeys(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"items": keys})
}

// RotateCryptoKey serves POST /api/v1/crypto/keys/{purpose}/rotate.
// R-05: direct rotation is disabled; callers must create and have another
// operator approve /api/v1/crypto/key-rotations.
func (h *Handler) RotateCryptoKey(w http.ResponseWriter, r *http.Request) {
	httpx.Error(w, r, errcode.ApprovalRequired.WithDetails(map[string]string{
		"reason": "请调用 POST /api/v1/crypto/key-rotations 发起申请，由另一名复核人批准",
	}))
}

// ArchiveCryptoKey serves POST /api/v1/crypto/keys/{purpose}/{version}/archive.
func (h *Handler) ArchiveCryptoKey(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	version, err := strconv.Atoi(r.PathValue("version"))
	if err != nil || version <= 0 {
		httpx.Error(w, r, errcode.InvalidArgument.WithDetails(map[string]string{"version": "必须为正整数"}))
		return
	}
	info, err := h.L.ArchiveKey(h.ctx(r), r.PathValue("purpose"), version, p.Username)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, info)
}

// DestroyCryptoKey serves POST /api/v1/crypto/keys/{purpose}/{version}/destroy.
func (h *Handler) DestroyCryptoKey(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	version, err := strconv.Atoi(r.PathValue("version"))
	if err != nil || version <= 0 {
		httpx.Error(w, r, errcode.InvalidArgument.WithDetails(map[string]string{"version": "必须为正整数"}))
		return
	}
	if err := h.L.DestroyKey(h.ctx(r), r.PathValue("purpose"), version, p.Username); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"destroyed": true})
}

// ListCertificates serves GET /api/v1/crypto/certificates.
func (h *Handler) ListCertificates(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListCertificates(h.ctx(r), r.URL.Query().Get("usage"), r.URL.Query().Get("status"))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"items": items})
}

// ListExpiringCertificates serves GET /api/v1/crypto/certificates/expiring.
func (h *Handler) ListExpiringCertificates(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListCertificates(h.ctx(r), "", "active")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	out := make([]logic.CertificateView, 0, len(items))
	for _, c := range items {
		if c.DaysLeft <= 30 {
			out = append(out, c)
		}
	}
	writeOK(w, r, map[string]any{"items": out, "warningDays": 30})
}

// ImportCertificate serves POST /api/v1/crypto/certificates.
func (h *Handler) ImportCertificate(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.ImportCertificateInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.ImportCertificate(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// RevokeCertificate serves POST /api/v1/crypto/certificates/{id}/revoke.
func (h *Handler) RevokeCertificate(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if r.ContentLength > 0 {
		if err := httpx.DecodeJSON(r, &body); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	if err := h.L.RevokeCertificate(h.ctx(r), id, strings.TrimSpace(body.Reason)); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"revoked": true})
}
