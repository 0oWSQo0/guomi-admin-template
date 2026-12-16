package controller

import (
	"net/http"

	"gmcms.local/server/contracts"
	"gmcms.local/server/internal/pkg/httpx"
)

// ContractInfo serves GET /api/v1/contract. The frontend compares the returned
// digest with its generated CONTRACT_SHA256 to detect drift at debug time.
func (h *Handler) ContractInfo(w http.ResponseWriter, r *http.Request) {
	routes, err := contracts.Routes()
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{
		"version":  contracts.Version(),
		"sha256":   contracts.SHA256(),
		"specPath": "/openapi.yaml",
		"routes":   len(routes),
	})
}

// OpenAPISpec serves the embedded contract for local debugging and client
// generation (BL-068).
func (h *Handler) OpenAPISpec(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/yaml; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(contracts.Spec())
}
