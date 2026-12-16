package controller

import (
	"net/http"
	"strconv"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/compliancepkg"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/httpx"
)

// ComplianceBaseline serves GET /api/v1/compliance/baseline.
func (h *Handler) ComplianceBaseline(w http.ResponseWriter, r *http.Request) {
	view, err := h.L.ComplianceBaseline(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ListAssessments serves GET /api/v1/compliance/assessments.
func (h *Handler) ListAssessments(w http.ResponseWriter, r *http.Request) {
	list, err := h.L.ListAssessments(h.ctx(r), queryInt(r, "page", 1), queryInt(r, "size", 20))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, list)
}

// CreateAssessment serves POST /api/v1/compliance/assessments.
func (h *Handler) CreateAssessment(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateAssessment(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// GetAssessment serves GET /api/v1/compliance/assessments/{id}.
func (h *Handler) GetAssessment(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetAssessment(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

func assessmentItemID(r *http.Request) (int, error) {
	raw := r.PathValue("itemId")
	id, err := strconv.Atoi(raw)
	if err != nil || id <= 0 || id > 64 {
		return 0, errcode.InvalidArgument.WithDetails(map[string]string{"itemId": "必须为 1-64"})
	}
	return id, nil
}

// UpdateAssessmentItem serves PUT /api/v1/compliance/assessments/{id}/items/{itemId}.
func (h *Handler) UpdateAssessmentItem(w http.ResponseWriter, r *http.Request) {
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
	itemID, err := assessmentItemID(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.UpdateItemInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateAssessmentItem(h.ctx(r), p, id, itemID, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ApproveNA serves POST /api/v1/compliance/assessments/{id}/items/{itemId}/na-approve.
func (h *Handler) ApproveNA(w http.ResponseWriter, r *http.Request) {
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
	itemID, err := assessmentItemID(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.ApproveNAInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.ApproveNA(h.ctx(r), p, id, itemID, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// CollectEvidence serves POST /api/v1/compliance/assessments/{id}/collect.
func (h *Handler) CollectEvidence(w http.ResponseWriter, r *http.Request) {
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
	result, err := h.L.CollectEvidence(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// CompleteAssessment serves POST /api/v1/compliance/assessments/{id}/complete.
func (h *Handler) CompleteAssessment(w http.ResponseWriter, r *http.Request) {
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
	view, err := h.L.CompleteAssessment(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ExportPackage serves GET /api/v1/compliance/assessments/{id}/package.
func (h *Handler) ExportPackage(w http.ResponseWriter, r *http.Request) {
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
	result, err := h.L.ExportPackage(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// VerifyPackage serves POST /api/v1/compliance/packages/verify.
func (h *Handler) VerifyPackage(w http.ResponseWriter, r *http.Request) {
	var body compliancepkg.Envelope
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.VerifyPackage(h.ctx(r), &body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}
