package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// ListCryptoDevices serves GET /api/v1/crypto/devices.
func (h *Handler) ListCryptoDevices(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListDevices(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// GetCryptoDevice serves GET /api/v1/crypto/devices/{id}.
func (h *Handler) GetCryptoDevice(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetDevice(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// CreateCryptoDevice serves POST /api/v1/crypto/devices.
func (h *Handler) CreateCryptoDevice(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.DeviceInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateDevice(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// UpdateCryptoDevice serves PUT /api/v1/crypto/devices/{id}.
func (h *Handler) UpdateCryptoDevice(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.DeviceInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateDevice(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// DeleteCryptoDevice serves DELETE /api/v1/crypto/devices/{id}.
func (h *Handler) DeleteCryptoDevice(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteDevice(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// TestCryptoDevice serves POST /api/v1/crypto/devices/{id}/test.
func (h *Handler) TestCryptoDevice(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.TestDevice(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// ListDataFields serves GET /api/v1/data/fields.
func (h *Handler) ListDataFields(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListFieldPolicies(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// CreateDataField serves POST /api/v1/data/fields.
func (h *Handler) CreateDataField(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.FieldPolicyInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateFieldPolicy(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// UpdateDataField serves PUT /api/v1/data/fields/{id}.
func (h *Handler) UpdateDataField(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.FieldPolicyInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateFieldPolicy(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// DeleteDataField serves DELETE /api/v1/data/fields/{id}.
func (h *Handler) DeleteDataField(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteFieldPolicy(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// ValidateDataField serves POST /api/v1/data/fields/validate.
func (h *Handler) ValidateDataField(w http.ResponseWriter, r *http.Request) {
	var body logic.FieldPolicyInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, h.L.ValidateFieldPolicy(body))
}

// ListMaskingRules serves GET /api/v1/data/masking-rules.
func (h *Handler) ListMaskingRules(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListMaskingRules(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// CreateMaskingRule serves POST /api/v1/data/masking-rules.
func (h *Handler) CreateMaskingRule(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.MaskingRuleInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateMaskingRule(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// UpdateMaskingRule serves PUT /api/v1/data/masking-rules/{id}.
func (h *Handler) UpdateMaskingRule(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.MaskingRuleInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateMaskingRule(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// DeleteMaskingRule serves DELETE /api/v1/data/masking-rules/{id}.
func (h *Handler) DeleteMaskingRule(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteMaskingRule(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// PreviewMaskingRule serves POST /api/v1/data/masking-rules/preview.
func (h *Handler) PreviewMaskingRule(w http.ResponseWriter, r *http.Request) {
	var body logic.MaskingPreviewInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, h.L.PreviewMasking(body))
}

// ListDatabases serves GET /api/v1/databases.
func (h *Handler) ListDatabases(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListDatabases(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// GetDatabase serves GET /api/v1/databases/{id}.
func (h *Handler) GetDatabase(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetDatabase(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// CreateDatabase serves POST /api/v1/databases.
func (h *Handler) CreateDatabase(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.DatabaseInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateDatabase(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// UpdateDatabase serves PUT /api/v1/databases/{id}.
func (h *Handler) UpdateDatabase(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.DatabaseInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateDatabase(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// DeleteDatabase serves DELETE /api/v1/databases/{id}.
func (h *Handler) DeleteDatabase(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteDatabase(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// TestDatabase serves POST /api/v1/databases/{id}/test.
func (h *Handler) TestDatabase(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.TestDatabase(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// DatabaseMigrations serves GET /api/v1/databases/{id}/migrations.
func (h *Handler) DatabaseMigrations(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.DatabaseMigrations(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// GenerateCryptoKey serves POST /api/v1/crypto/keys.
func (h *Handler) GenerateCryptoKey(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Purpose string `json:"purpose"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	info, err := h.L.GenerateKey(h.ctx(r), p, body.Purpose)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, info)
}

// RenewCertificate serves POST /api/v1/crypto/certificates/{id}/renew.
func (h *Handler) RenewCertificate(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.RenewCertificateInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.RenewCertificate(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ListKeyRotations serves GET /api/v1/crypto/key-rotations.
func (h *Handler) ListKeyRotations(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListKeyRotations(h.ctx(r), r.URL.Query().Get("status"))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// RequestKeyRotation serves POST /api/v1/crypto/key-rotations.
func (h *Handler) RequestKeyRotation(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Purpose string `json:"purpose"`
		Reason  string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.RequestKeyRotation(h.ctx(r), p, body.Purpose, body.Reason)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// ApproveKeyRotation serves POST /api/v1/crypto/key-rotations/{id}/approve.
func (h *Handler) ApproveKeyRotation(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Comment string `json:"comment"`
	}
	if r.ContentLength > 0 {
		if err := httpx.DecodeJSON(r, &body); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	view, err := h.L.ApproveKeyRotation(h.ctx(r), p, id, body.Comment)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// RejectKeyRotation serves POST /api/v1/crypto/key-rotations/{id}/reject.
func (h *Handler) RejectKeyRotation(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Comment string `json:"comment"`
	}
	if r.ContentLength > 0 {
		if err := httpx.DecodeJSON(r, &body); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	view, err := h.L.RejectKeyRotation(h.ctx(r), p, id, body.Comment)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}
