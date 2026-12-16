// Package installstate manages the install lock, one-time token, runtime DSN file
// and the local install journal. All sensitive files are 0600.
package installstate

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

type Runtime struct {
	DSN         string    `json:"dsn"`
	AuditDSN    string    `json:"auditDsn,omitempty"`
	InstallID   string    `json:"installId"`
	Version     string    `json:"version"`
	InstalledAt time.Time `json:"installedAt"`
}

type tokenFile struct {
	Token     string    `json:"token"`
	ExpiresAt time.Time `json:"expiresAt"`
	CreatedAt time.Time `json:"createdAt"`
}

type State struct {
	DataDir     string
	TokenTTL    time.Duration
	AllowPublic bool
}

func New(dataDir string, ttl time.Duration, allowPublic bool) *State {
	if ttl <= 0 {
		ttl = 30 * time.Minute
	}
	return &State{DataDir: dataDir, TokenTTL: ttl, AllowPublic: allowPublic}
}

func (s *State) lockPath() string    { return filepath.Join(s.DataDir, "install.lock") }
func (s *State) runtimePath() string { return filepath.Join(s.DataDir, "install.json") }
func (s *State) tokenPath() string   { return filepath.Join(s.DataDir, "install.token") }
func (s *State) journalPath() string { return filepath.Join(s.DataDir, "install-audit.jsonl") }
func (s *State) flockPath() string   { return filepath.Join(s.DataDir, ".install.flock") }

// ensurePrivate re-tightens an existing sensitive file to 0600. It runs on
// every load so a file created with a looser umask is repaired instead of being
// trusted.
func ensurePrivate(path string) {
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() {
		return
	}
	if info.Mode().Perm()&0o077 != 0 {
		_ = os.Chmod(path, 0o600)
	}
}

func (s *State) EnsureDir() error {
	if err := os.MkdirAll(s.DataDir, 0o700); err != nil {
		return err
	}
	return nil
}

// Installed reports whether install.lock exists. The DB marker is checked separately.
func (s *State) Installed() bool {
	info, err := os.Stat(s.lockPath())
	return err == nil && info.Mode().IsRegular()
}

// WriteLock writes the install lock atomically with 0600 permissions.
func (s *State) WriteLock(installID, version string) error {
	if err := s.EnsureDir(); err != nil {
		return err
	}
	body := map[string]any{
		"installId":   installID,
		"version":     version,
		"installedAt": time.Now().UTC(),
	}
	raw, _ := json.MarshalIndent(body, "", "  ")
	tmp := s.lockPath() + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	if err := os.Chmod(tmp, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.lockPath())
}

func (s *State) SaveRuntime(rt Runtime) error {
	if err := s.EnsureDir(); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(rt, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.runtimePath() + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	if err := os.Chmod(tmp, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.runtimePath())
}

func (s *State) LoadRuntime() (*Runtime, error) {
	path := s.runtimePath()
	ensurePrivate(path)
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var rt Runtime
	if err := json.Unmarshal(raw, &rt); err != nil {
		return nil, fmt.Errorf("decode install config: %w", err)
	}
	return &rt, nil
}

// LoadOrCreateToken returns the active install token, generating one when absent
// or expired. The token is only written to a 0600 file and logged to console.
func (s *State) LoadOrCreateToken() (string, time.Time, error) {
	if err := s.EnsureDir(); err != nil {
		return "", time.Time{}, err
	}
	ensurePrivate(s.tokenPath())
	if raw, err := os.ReadFile(s.tokenPath()); err == nil {
		var tf tokenFile
		if json.Unmarshal(raw, &tf) == nil && tf.Token != "" && time.Now().Before(tf.ExpiresAt) {
			return tf.Token, tf.ExpiresAt, nil
		}
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", time.Time{}, err
	}
	token := base64.RawURLEncoding.EncodeToString(buf)
	now := time.Now().UTC()
	tf := tokenFile{Token: token, ExpiresAt: now.Add(s.TokenTTL), CreatedAt: now}
	raw, _ := json.Marshal(tf)
	if err := os.WriteFile(s.tokenPath(), raw, 0o600); err != nil {
		return "", time.Time{}, err
	}
	if err := os.Chmod(s.tokenPath(), 0o600); err != nil {
		return "", time.Time{}, err
	}
	return token, tf.ExpiresAt, nil
}

// VerifyToken performs constant-time comparison and expiry checking.
func (s *State) VerifyToken(token string) error {
	raw, err := os.ReadFile(s.tokenPath())
	if err != nil {
		return errors.New("install token file unavailable")
	}
	var tf tokenFile
	if err := json.Unmarshal(raw, &tf); err != nil {
		return errors.New("install token file invalid")
	}
	if tf.Token == "" || time.Now().After(tf.ExpiresAt) {
		return errors.New("install token expired")
	}
	if subtle.ConstantTimeCompare([]byte(tf.Token), []byte(token)) != 1 {
		return errors.New("install token mismatch")
	}
	return nil
}

// InvalidateToken removes the token after a successful install.
func (s *State) InvalidateToken() {
	_ = os.Remove(s.tokenPath())
}

// AcquireInstallLock prevents concurrent installers across processes.
func (s *State) AcquireInstallLock() (func(), error) {
	if err := s.EnsureDir(); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(s.flockPath(), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		_ = f.Close()
		return nil, errors.New("another install process is running")
	}
	return func() {
		_ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN)
		_ = f.Close()
	}, nil
}

// Journal appends a local, append-only install record for steps that happen
// before the audit database is reachable.
func (s *State) Journal(action string, detail map[string]any) {
	if err := s.EnsureDir(); err != nil {
		return
	}
	entry := map[string]any{
		"at":     time.Now().UTC().Format(time.RFC3339Nano),
		"action": action,
		"detail": detail,
	}
	raw, err := json.Marshal(entry)
	if err != nil {
		return
	}
	f, err := os.OpenFile(s.journalPath(), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	defer f.Close()
	_, _ = f.Write(append(raw, '\n'))
}

// AllowedRemote checks the install source address. Public addresses are rejected
// unless explicitly allowed.
func (s *State) AllowedRemote(remoteAddr string) bool {
	if s.AllowPublic {
		return true
	}
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(strings.Trim(host, "[]"))
	return IsPrivateOrLoopback(ip)
}

// IsPrivateOrLoopback reports whether an IP is loopback, RFC1918, ULA or link-local.
func IsPrivateOrLoopback(ip net.IP) bool {
	if ip == nil {
		return false
	}
	if ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsPrivate() {
		return true
	}
	if v4 := ip.To4(); v4 != nil {
		// 100.64.0.0/10 carrier-grade NAT is treated as private for internal installs.
		if v4[0] == 100 && v4[1] >= 64 && v4[1] <= 127 {
			return true
		}
	}
	return false
}
