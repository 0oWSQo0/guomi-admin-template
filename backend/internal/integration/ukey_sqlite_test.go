package integration_test

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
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

// TestUKeyBindAndLoginSQLite exercises the whole default-off feature when it is
// explicitly enabled: password session -> bind certificate -> UKey login ->
// session usable -> unbind -> login rejected.
func TestUKeyBindAndLoginSQLite(t *testing.T) {
	agent, err := mockagent.New("ukey-admin")
	if err != nil {
		t.Fatalf("mock agent: %v", err)
	}
	dir := t.TempDir()
	roots := filepath.Join(dir, "roots.pem")
	crlPath := filepath.Join(dir, "crl.pem")
	if err := os.WriteFile(roots, agent.CAPEM(), 0o644); err != nil {
		t.Fatalf("roots: %v", err)
	}
	now := time.Now().UTC()
	crlPEM, err := agent.CRLPEM(false, now.Add(-time.Hour), now.Add(24*time.Hour))
	if err != nil {
		t.Fatalf("crl: %v", err)
	}
	if err := os.WriteFile(crlPath, crlPEM, 0o644); err != nil {
		t.Fatalf("write crl: %v", err)
	}

	cfg := &config.Config{
		Server:   config.ServerConfig{Env: "test", Address: ":0"},
		Database: config.DatabaseConfig{Driver: "sqlite", Name: dir + "/gm_cms.db"},
		Crypto:   config.CryptoConfig{Provider: "soft", KeyDir: dir + "/keys", PasswordIter: 10000},
		Install:  config.InstallConfig{DataDir: dir, TokenTTLMinutes: 30},
		Security: config.SecurityConfig{
			SessionIdleMinutes: 30, SessionAbsoluteHours: 8, MaxConcurrentSessions: 3,
			LoginFailureLimit: 5, LoginLockMinutes: 30, PasswordMinLength: 8, PasswordExpireDays: 90,
			PasswordHistory: 5, AllowPlaintextPassword: true, AuditExportMaxRows: 1000,
			BusinessInitEnforce: true,
		},
		Storage: config.StorageConfig{UploadDir: dir + "/uploads", ExportDir: dir + "/exports", MaxFileMB: 2},
		Audit:   config.AuditConfig{BatchSize: 5, RetentionDays: 180, ArchiveDir: dir + "/archive", AutoArchive: false, ArchiveMaxBatch: 100},
		Log:     config.LogConfig{Level: "error"},
		Auth: config.AuthConfig{UKey: config.UKeyConfig{
			Enabled: true, Mode: "optional", ChallengeTTL: 120, ClockSkew: 60, MaxChainDepth: 4,
			TrustRootsFile: roots, CRLFile: crlPath, CRLMaxAgeHours: 24, OCSPMode: "off",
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
	l := logic.New(env)
	if created, err := l.BootstrapSQLite(context.Background(), "admin", "Gm#Init2026Adm"); err != nil || !created {
		t.Fatalf("bootstrap: %v created=%v", err, created)
	}
	srv := httptest.NewServer(router.New(env, l).Handler())
	t.Cleanup(srv.Close)
	h := &sqliteHarness{t: t, base: srv.URL, env: env, logic: l, client: srv.Client()}

	token := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", token, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#2026Operator!",
	}, http.StatusOK)
	token = h.login("admin", "Gm#2026Operator!")

	bindChallenge := decode[ukey.Challenge](t, h.must("POST", "/api/v1/auth/ukey/bind/challenge", token,
		map[string]any{"certChain": agent.ChainPEM()}, http.StatusOK).Data)
	binding := decode[ukey.Binding](t, h.must("POST", "/api/v1/auth/ukey/bind", token, map[string]any{
		"challengeId": bindChallenge.ChallengeID, "certChain": agent.ChainPEM(),
		"signature": signUKey(t, agent, bindChallenge.Message), "label": "集成测试 UKey",
	}, http.StatusOK).Data)
	if binding.UserID == 0 || binding.Fingerprint != ukey.Fingerprint(agent.Leaf) {
		t.Fatalf("unexpected binding: %+v", binding)
	}

	loginChallenge := decode[ukey.Challenge](t, h.must("POST", "/api/v1/auth/ukey/challenge", "",
		map[string]any{"certChain": agent.ChainPEM()}, http.StatusOK).Data)
	loginResult := decode[loginData](t, h.must("POST", "/api/v1/auth/ukey/login", "", map[string]any{
		"challengeId": loginChallenge.ChallengeID, "certChain": agent.ChainPEM(),
		"signature": signUKey(t, agent, loginChallenge.Message),
	}, http.StatusOK).Data)
	if loginResult.Token == "" || loginResult.User.ID != binding.UserID {
		t.Fatalf("unexpected UKey login result: %+v", loginResult)
	}
	list := decode[struct {
		Items []ukey.Binding `json:"items"`
	}](t, h.must("GET", "/api/v1/auth/ukey", loginResult.Token, nil, http.StatusOK).Data)
	if len(list.Items) != 1 {
		t.Fatalf("binding list = %d", len(list.Items))
	}

	h.must("DELETE", "/api/v1/auth/ukey/"+binding.Fingerprint, loginResult.Token, nil, http.StatusOK)
	again := decode[ukey.Challenge](t, h.must("POST", "/api/v1/auth/ukey/challenge", "",
		map[string]any{"certChain": agent.ChainPEM()}, http.StatusOK).Data)
	status, body := h.call("POST", "/api/v1/auth/ukey/login", "", map[string]any{
		"challengeId": again.ChallengeID, "certChain": agent.ChainPEM(),
		"signature": signUKey(t, agent, again.Message),
	})
	if status != http.StatusUnauthorized || body.Code != "UKEY_NOT_BOUND" {
		t.Fatalf("after unbind want 401 UKEY_NOT_BOUND, got %d %s", status, body.Code)
	}
}

func signUKey(t *testing.T, agent *mockagent.Identity, message string) string {
	t.Helper()
	raw, err := base64.StdEncoding.DecodeString(message)
	if err != nil {
		t.Fatalf("challenge message: %v", err)
	}
	sig, err := agent.Sign(raw)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	return base64.StdEncoding.EncodeToString(sig)
}
