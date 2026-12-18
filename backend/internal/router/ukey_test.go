package router_test

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/ukey"
	"gmcms.local/server/internal/pkg/ukey/mockagent"
	"gmcms.local/server/internal/router"
)

func TestUKeyDisabledByDefault(t *testing.T) {
	rt := testRouter(t)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/ukey/challenge", strings.NewReader(`{"certChain":[]}`))
	req.Header.Set("Content-Type", "application/json")
	rt.Handler().ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("disabled UKey must return 404, got %d: %s", rec.Code, rec.Body.String())
	}
	var env struct {
		Code string `json:"code"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil || env.Code != "FEATURE_DISABLED" {
		t.Fatalf("unexpected error body: %s (%v)", rec.Body.String(), err)
	}
}

func TestUKeyChallengeAndLoginWiring(t *testing.T) {
	agent, err := mockagent.New("alice")
	if err != nil {
		t.Fatalf("mock agent: %v", err)
	}
	dir := t.TempDir()
	roots := filepath.Join(dir, "roots.pem")
	crl := filepath.Join(dir, "crl.pem")
	if err := os.WriteFile(roots, agent.CAPEM(), 0o644); err != nil {
		t.Fatalf("roots: %v", err)
	}
	now := time.Now().UTC()
	crlPEM, err := agent.CRLPEM(false, now.Add(-time.Hour), now.Add(24*time.Hour))
	if err != nil {
		t.Fatalf("crl: %v", err)
	}
	if err := os.WriteFile(crl, crlPEM, 0o644); err != nil {
		t.Fatalf("write crl: %v", err)
	}

	cfg := &config.Config{
		Server:   config.ServerConfig{Env: "test", Address: ":0"},
		Crypto:   config.CryptoConfig{Provider: "soft", KeyDir: filepath.Join(dir, "keys"), PasswordIter: 10000},
		Install:  config.InstallConfig{DataDir: dir, TokenTTLMinutes: 30},
		Security: config.SecurityConfig{PasswordMinLength: 8, PasswordExpireDays: 90, PasswordHistory: 5, SessionIdleMinutes: 30, SessionAbsoluteHours: 8, MaxConcurrentSessions: 3, LoginFailureLimit: 5, LoginLockMinutes: 30, AuditExportMaxRows: 1000},
		Audit:    config.AuditConfig{BatchSize: 100},
		Auth: config.AuthConfig{UKey: config.UKeyConfig{
			Enabled: true, Mode: "optional", ChallengeTTL: 120, ClockSkew: 60, MaxChainDepth: 4,
			TrustRootsFile: roots, CRLFile: crl, CRLMaxAgeHours: 24, OCSPMode: "off",
			BindingsFile: filepath.Join(dir, "bindings.json"),
		}},
	}
	crypto, err := cryptosvc.New(cfg.Crypto, cfg.Server.Env)
	if err != nil {
		t.Fatalf("crypto: %v", err)
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		t.Fatalf("env: %v", err)
	}
	rt := router.New(env, logic.New(env))
	srv := rt.Handler()

	challenge := postJSON(t, srv, "/api/v1/auth/ukey/challenge", map[string]any{"certChain": agent.ChainPEM()})
	var c ukey.Challenge
	if err := json.Unmarshal(challenge, &c); err != nil || c.ChallengeID == "" {
		t.Fatalf("challenge data: %s (%v)", challenge, err)
	}
	if c.Algorithm != ukey.Algorithm || c.Fingerprint != ukey.Fingerprint(agent.Leaf) {
		t.Fatalf("unexpected challenge: %+v", c)
	}
	message, err := base64.StdEncoding.DecodeString(c.Message)
	if err != nil {
		t.Fatalf("message: %v", err)
	}
	sig, err := agent.Sign(message)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	// No binding exists yet: the signature is valid but the certificate must
	// not be able to log in or auto-provision an account.
	rec := httptest.NewRecorder()
	body, _ := json.Marshal(map[string]any{
		"challengeId": c.ChallengeID, "certChain": agent.ChainPEM(),
		"signature": base64.StdEncoding.EncodeToString(sig),
	})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/ukey/login", strings.NewReader(string(body)))
	req.Header.Set("Content-Type", "application/json")
	srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("unbound certificate must be 401, got %d: %s", rec.Code, rec.Body.String())
	}
	var envBody struct {
		Code string `json:"code"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &envBody); err != nil || envBody.Code != "UKEY_NOT_BOUND" {
		t.Fatalf("unexpected error: %s (%v)", rec.Body.String(), err)
	}
}

func postJSON(t *testing.T, h http.Handler, path string, payload any) json.RawMessage {
	t.Helper()
	body, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(string(body)))
	req.Header.Set("Content-Type", "application/json")
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("%s = %d: %s", path, rec.Code, rec.Body.String())
	}
	var env struct {
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("response: %v: %s", err, rec.Body.String())
	}
	return env.Data
}
