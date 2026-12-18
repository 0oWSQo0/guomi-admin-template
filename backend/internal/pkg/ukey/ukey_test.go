package ukey

import (
	"context"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"gmcms.local/server/internal/pkg/ukey/mockagent"
)

type testEnv struct {
	svc     *Service
	agent   *mockagent.Identity
	clock   time.Time
	crlPath string
}

func newTestEnv(t *testing.T) *testEnv {
	t.Helper()
	agent, err := mockagent.New("alice")
	if err != nil {
		t.Fatalf("mock agent: %v", err)
	}
	dir := t.TempDir()
	roots := filepath.Join(dir, "roots.pem")
	if err := os.WriteFile(roots, agent.CAPEM(), 0o644); err != nil {
		t.Fatalf("write roots: %v", err)
	}
	now := time.Now().UTC().Truncate(time.Second)
	crlPath := filepath.Join(dir, "crl.pem")
	writeCRL(t, crlPath, agent, false, now.Add(-time.Hour), now.Add(24*time.Hour))
	env := &testEnv{agent: agent, clock: now, crlPath: crlPath}
	cfg := Config{
		Enabled: true, TrustRootsFile: roots, CRLFile: crlPath,
		BindingsFile: filepath.Join(dir, "bindings.json"),
		ChallengeTTL: 2 * time.Minute, ClockSkew: time.Minute, MaxChainDepth: 4,
		now: func() time.Time { return env.clock },
	}
	svc, err := New(cfg)
	if err != nil {
		t.Fatalf("new service: %v", err)
	}
	env.svc = svc
	return env
}

func writeCRL(t *testing.T, path string, agent *mockagent.Identity, revoked bool, this, next time.Time) {
	t.Helper()
	raw, err := agent.CRLPEM(revoked, this, next)
	if err != nil {
		t.Fatalf("crl: %v", err)
	}
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatalf("write crl: %v", err)
	}
}

func signChallenge(t *testing.T, agent *mockagent.Identity, c *Challenge) string {
	t.Helper()
	msg, err := base64.StdEncoding.DecodeString(c.Message)
	if err != nil {
		t.Fatalf("message: %v", err)
	}
	sig, err := agent.Sign(msg)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	return base64.StdEncoding.EncodeToString(sig)
}

func TestBindThenLogin(t *testing.T) {
	env := newTestEnv(t)
	ctx := context.Background()

	bind, err := env.svc.IssueChallenge(ctx, "bind", 7, "alice", ChallengeRequest{CertChain: env.agent.ChainPEM()})
	if err != nil {
		t.Fatalf("bind challenge: %v", err)
	}
	if bind.Purpose != "bind" || bind.Fingerprint != Fingerprint(env.agent.Leaf) {
		t.Fatalf("unexpected challenge: %+v", bind)
	}
	binding, err := env.svc.Bind(ctx, 7, "alice", BindRequest{
		ChallengeID: bind.ChallengeID, CertChain: env.agent.ChainPEM(), Signature: signChallenge(t, env.agent, bind),
		Label: "办公 UKey",
	})
	if err != nil {
		t.Fatalf("bind: %v", err)
	}
	if binding.UserID != 7 || binding.Label != "办公 UKey" {
		t.Fatalf("unexpected binding: %+v", binding)
	}
	list, err := env.svc.List(7)
	if err != nil || len(list) != 1 {
		t.Fatalf("list: %v %d", err, len(list))
	}

	login, err := env.svc.IssueChallenge(ctx, "login", 0, "", ChallengeRequest{CertChain: env.agent.ChainPEM()})
	if err != nil {
		t.Fatalf("login challenge: %v", err)
	}
	pres, err := env.svc.Login(ctx, LoginRequest{
		ChallengeID: login.ChallengeID, CertChain: env.agent.ChainPEM(), Signature: signChallenge(t, env.agent, login),
	})
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	if pres.UserID != 7 || pres.Username != "alice" {
		t.Fatalf("unexpected presentation: %+v", pres)
	}
	if _, err := env.svc.Login(ctx, LoginRequest{
		ChallengeID: login.ChallengeID, CertChain: env.agent.ChainPEM(), Signature: signChallenge(t, env.agent, login),
	}); !errors.Is(err, ErrChallengeInvalid) {
		t.Fatalf("replay must be rejected, got %v", err)
	}
}

func TestBindingIsolationAndUsernameMismatch(t *testing.T) {
	env := newTestEnv(t)
	ctx := context.Background()
	bind, _ := env.svc.IssueChallenge(ctx, "bind", 7, "alice", ChallengeRequest{CertChain: env.agent.ChainPEM()})
	if _, err := env.svc.Bind(ctx, 7, "alice", BindRequest{
		ChallengeID: bind.ChallengeID, CertChain: env.agent.ChainPEM(), Signature: signChallenge(t, env.agent, bind),
	}); err != nil {
		t.Fatalf("bind: %v", err)
	}

	other, _ := env.svc.IssueChallenge(ctx, "bind", 8, "bob", ChallengeRequest{CertChain: env.agent.ChainPEM()})
	if _, err := env.svc.Bind(ctx, 8, "bob", BindRequest{
		ChallengeID: other.ChallengeID, CertChain: env.agent.ChainPEM(), Signature: signChallenge(t, env.agent, other),
	}); !errors.Is(err, ErrBindingConflict) {
		t.Fatalf("cross-account bind must conflict, got %v", err)
	}

	login, _ := env.svc.IssueChallenge(ctx, "login", 0, "bob", ChallengeRequest{CertChain: env.agent.ChainPEM()})
	if _, err := env.svc.Login(ctx, LoginRequest{
		ChallengeID: login.ChallengeID, CertChain: env.agent.ChainPEM(), Signature: signChallenge(t, env.agent, login),
	}); !errors.Is(err, ErrUsernameMismatch) {
		t.Fatalf("username mismatch must be rejected, got %v", err)
	}
}

func TestRevocationAndStaleCRLFailClosed(t *testing.T) {
	env := newTestEnv(t)
	ctx := context.Background()
	now := env.clock

	writeCRL(t, env.crlPath, env.agent, true, now.Add(-time.Hour), now.Add(24*time.Hour))
	if err := env.svc.ReloadCRL(); err != nil {
		t.Fatalf("reload revoked crl: %v", err)
	}
	if _, err := env.svc.IssueChallenge(ctx, "login", 0, "", ChallengeRequest{CertChain: env.agent.ChainPEM()}); !errors.Is(err, ErrCertRevoked) {
		t.Fatalf("revoked certificate must fail, got %v", err)
	}

	writeCRL(t, env.crlPath, env.agent, false, now.Add(-48*time.Hour), now.Add(-time.Hour))
	if err := env.svc.ReloadCRL(); err != nil {
		t.Fatalf("reload stale crl: %v", err)
	}
	if _, err := env.svc.IssueChallenge(ctx, "login", 0, "", ChallengeRequest{CertChain: env.agent.ChainPEM()}); !errors.Is(err, ErrRevocationStale) {
		t.Fatalf("stale CRL must fail closed, got %v", err)
	}
}

func TestWrongSignatureAndExpiredChallenge(t *testing.T) {
	env := newTestEnv(t)
	ctx := context.Background()

	c, _ := env.svc.IssueChallenge(ctx, "login", 0, "", ChallengeRequest{CertChain: env.agent.ChainPEM()})
	bad, _ := env.agent.Sign([]byte("another message"))
	if _, err := env.svc.Login(ctx, LoginRequest{
		ChallengeID: c.ChallengeID, CertChain: env.agent.ChainPEM(),
		Signature: base64.StdEncoding.EncodeToString(bad),
	}); !errors.Is(err, ErrSignatureInvalid) {
		t.Fatalf("wrong signature must fail, got %v", err)
	}

	expired, _ := env.svc.IssueChallenge(ctx, "login", 0, "", ChallengeRequest{CertChain: env.agent.ChainPEM()})
	env.clock = env.clock.Add(3 * time.Minute)
	if _, err := env.svc.Login(ctx, LoginRequest{
		ChallengeID: expired.ChallengeID, CertChain: env.agent.ChainPEM(), Signature: signChallenge(t, env.agent, expired),
	}); !errors.Is(err, ErrChallengeExpired) {
		t.Fatalf("expired challenge must fail, got %v", err)
	}
}

func TestDisabledService(t *testing.T) {
	svc, err := New(Config{})
	if err != nil {
		t.Fatalf("disabled service: %v", err)
	}
	if svc.Enabled() {
		t.Fatal("service must be disabled by default")
	}
	if _, err := svc.IssueChallenge(context.Background(), "login", 0, "", ChallengeRequest{}); !errors.Is(err, ErrDisabled) {
		t.Fatalf("want ErrDisabled, got %v", err)
	}
}

func TestNewRequiresRevocationSource(t *testing.T) {
	agent, err := mockagent.New("alice")
	if err != nil {
		t.Fatalf("agent: %v", err)
	}
	roots := filepath.Join(t.TempDir(), "roots.pem")
	if err := os.WriteFile(roots, agent.CAPEM(), 0o644); err != nil {
		t.Fatalf("roots: %v", err)
	}
	if _, err := New(Config{Enabled: true, TrustRootsFile: roots, BindingsFile: filepath.Join(t.TempDir(), "b.json")}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("missing CRL/OCSP must fail startup, got %v", err)
	}
}
