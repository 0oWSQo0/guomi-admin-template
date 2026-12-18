// Package config loads the service configuration through GoFrame gcfg.
package config

import (
	"context"
	"fmt"
	"net"
	"os"
	"strings"
	"time"

	"github.com/gogf/gf/v2/os/gcfg"
)

// Config is the runtime configuration of the management base.
type Config struct {
	Server   ServerConfig
	Database DatabaseConfig
	Security SecurityConfig
	Auth     AuthConfig
	Crypto   CryptoConfig
	Install  InstallConfig
	Audit    AuditConfig
	Log      LogConfig
	Storage  StorageConfig
	Brand    BrandConfig

	proxyNets []*net.IPNet
}

type ServerConfig struct {
	Address      string
	ReadTimeout  time.Duration
	WriteTimeout time.Duration
	IdleTimeout  time.Duration
	Env          string // dev | test | prod
	TrustProxy   bool
	// TrustedProxies lists the CIDRs allowed to set X-Forwarded-For / X-Real-IP.
	// Forwarding headers from any other peer are ignored.
	TrustedProxies []string
	TLS            TLSConfig
}

// TLSConfig enables optional direct TLS termination with client certificate
// verification. Production deployments usually terminate TLS at the national
// cryptography gateway; when enabled here, revoked certificates are rejected
// during the handshake.
type TLSConfig struct {
	Enabled      bool
	CertFile     string
	KeyFile      string
	ClientCAFile string
	MinVersion   string
}

type DatabaseConfig struct {
	Driver  string // mysql (MariaDB) | sqlite
	Host    string
	Port    string
	Name    string // database name, or the database file path for sqlite
	User    string
	Pass    string
	Charset string
	Debug   bool
	MaxOpen int
	MaxIdle int
}

type SecurityConfig struct {
	SessionIdleMinutes     int
	SessionAbsoluteHours   int
	MaxConcurrentSessions  int
	LoginFailureLimit      int
	LoginLockMinutes       int
	PasswordMinLength      int
	PasswordExpireDays     int
	PasswordHistory        int
	AllowPlaintextPassword bool
	InstallAllowPublic     bool
	AuditExportMaxRows     int
	// CookieSecure controls the session cookie Secure attribute: auto | true | false.
	// auto enables it when direct TLS is on or a trusted reverse proxy is used.
	CookieSecure string
	// BusinessInitEnforce blocks business APIs until the OPS-03 wizard is done.
	BusinessInitEnforce bool
}

// AuthConfig groups optional authentication factors. UKey is the V1.1
// certificate-login skeleton and is disabled by default.
type AuthConfig struct {
	UKey UKeyConfig
}

type UKeyConfig struct {
	Enabled        bool
	Mode           string // optional | required
	ChallengeTTL   int    // seconds
	ClockSkew      int    // seconds
	MaxChainDepth  int
	TrustRootsFile string
	CRLFile        string
	CRLMaxAgeHours int
	OCSPMode       string // off | optional | required
	BindingsFile   string
}

// CryptoConfig selects the password service provider. The hardware branch is
// intentionally vendor-neutral: only the SDF (GM/T 0018) and PKCS#11
// abstractions are frozen, a vendor driver is registered when a device is
// procured.
type CryptoConfig struct {
	Provider        string // soft | sdf | pkcs11
	AllowSoftInProd bool
	KeyDir          string
	PasswordIter    int
	Device          DeviceConfig
}

type DeviceConfig struct {
	Kind        string // sdf | pkcs11
	Library     string // vendor shared library path (empty until procurement)
	Slot        int
	PIN         string
	PoolSize    int
	TimeoutMs   int
	Retries     int
	Simulator   bool // in-memory driver for development and fault injection
	HealthEvery int  // seconds between health checks
}

type InstallConfig struct {
	DataDir         string
	TokenTTLMinutes int
}

type AuditConfig struct {
	DSN             string // optional separate audit database
	BatchSize       int
	RetentionDays   int
	ArchiveDir      string
	AutoArchive     bool
	ArchiveHour     int // local hour of the daily archive job
	ArchiveMaxBatch int
}

type LogConfig struct {
	Level string
}

// StorageConfig holds attachment storage and the export workspace.
type StorageConfig struct {
	UploadDir   string
	ExportDir   string
	MaxFileMB   int
	ScanCommand string // external virus scanner hook; empty means scan skipped
}

// BrandConfig points at the replaceable brand manifest.
type BrandConfig struct {
	File string
}

// Load reads manifest/config/config.yaml (or GM_CONFIG) and overlays env vars.
func Load(path string) (*Config, error) {
	if path == "" {
		path = os.Getenv("GM_CONFIG")
	}
	if path == "" {
		path = "manifest/config/config.yaml"
	}
	ctx := context.Background()
	adapter, err := gcfg.NewAdapterFile(path)
	if err != nil {
		return nil, fmt.Errorf("load config %s: %w", path, err)
	}
	c := gcfg.NewWithAdapter(adapter)
	get := func(key string, def any) *gcfgVar {
		return &gcfgVar{v: c.MustGet(ctx, key, def)}
	}
	// getList accepts both a YAML sequence and a comma separated scalar, so a
	// config that predates server.trustedProxies (or one written as a single
	// "127.0.0.1/32,::1/128" line) still yields individual CIDRs.
	getList := func(key, def string) []string {
		value := c.MustGet(ctx, key, def)
		if value.IsSlice() {
			return splitCIDRList(value.Strings())
		}
		return splitCIDRList(strings.Split(value.String(), ","))
	}
	cfg := &Config{
		Server: ServerConfig{
			Address:        get("server.address", ":8080").String(),
			ReadTimeout:    time.Duration(get("server.readTimeoutSeconds", 15).Int()) * time.Second,
			WriteTimeout:   time.Duration(get("server.writeTimeoutSeconds", 30).Int()) * time.Second,
			IdleTimeout:    time.Duration(get("server.idleTimeoutSeconds", 60).Int()) * time.Second,
			Env:            strings.ToLower(get("server.env", "dev").String()),
			TrustProxy:     get("server.trustProxy", false).Bool(),
			TrustedProxies: getList("server.trustedProxies", "127.0.0.1/32,::1/128"),
			TLS: TLSConfig{
				Enabled:      get("server.tls.enabled", false).Bool(),
				CertFile:     get("server.tls.certFile", "").String(),
				KeyFile:      get("server.tls.keyFile", "").String(),
				ClientCAFile: get("server.tls.clientCAFile", "").String(),
				MinVersion:   get("server.tls.minVersion", "1.2").String(),
			},
		},
		Database: DatabaseConfig{
			Driver:  strings.ToLower(get("database.driver", "mysql").String()),
			Host:    get("database.host", "127.0.0.1").String(),
			Port:    get("database.port", "3306").String(),
			Name:    get("database.name", "gm_cms").String(),
			User:    get("database.user", "gm_app").String(),
			Pass:    get("database.pass", "").String(),
			Charset: get("database.charset", "utf8mb4").String(),
			Debug:   get("database.debug", false).Bool(),
			MaxOpen: get("database.maxOpen", 50).Int(),
			MaxIdle: get("database.maxIdle", 10).Int(),
		},
		Security: SecurityConfig{
			SessionIdleMinutes:     get("security.sessionIdleMinutes", 30).Int(),
			SessionAbsoluteHours:   get("security.sessionAbsoluteHours", 8).Int(),
			MaxConcurrentSessions:  get("security.maxConcurrentSessions", 3).Int(),
			LoginFailureLimit:      get("security.loginFailureLimit", 5).Int(),
			LoginLockMinutes:       get("security.loginLockMinutes", 30).Int(),
			PasswordMinLength:      get("security.passwordMinLength", 8).Int(),
			PasswordExpireDays:     get("security.passwordExpireDays", 90).Int(),
			PasswordHistory:        get("security.passwordHistory", 5).Int(),
			AllowPlaintextPassword: get("security.allowPlaintextPassword", false).Bool(),
			InstallAllowPublic:     get("security.installAllowPublic", false).Bool(),
			AuditExportMaxRows:     get("security.auditExportMaxRows", 10000).Int(),
			CookieSecure:           strings.ToLower(get("security.cookieSecure", "auto").String()),
			BusinessInitEnforce:    get("security.businessInitEnforce", true).Bool(),
		},
		Auth: AuthConfig{
			UKey: UKeyConfig{
				Enabled:        get("auth.ukey.enabled", false).Bool(),
				Mode:           strings.ToLower(get("auth.ukey.mode", "optional").String()),
				ChallengeTTL:   get("auth.ukey.challengeTTLSeconds", 120).Int(),
				ClockSkew:      get("auth.ukey.clockSkewSeconds", 60).Int(),
				MaxChainDepth:  get("auth.ukey.maxChainDepth", 4).Int(),
				TrustRootsFile: get("auth.ukey.trustRootsFile", "data/ukey/trust-roots.pem").String(),
				CRLFile:        get("auth.ukey.crlFile", "data/ukey/crl.pem").String(),
				CRLMaxAgeHours: get("auth.ukey.crlMaxAgeHours", 24).Int(),
				OCSPMode:       strings.ToLower(get("auth.ukey.ocspMode", "off").String()),
				BindingsFile:   get("auth.ukey.bindingsFile", "data/ukey/bindings.json").String(),
			},
		},
		Crypto: CryptoConfig{
			Provider:        strings.ToLower(get("crypto.provider", "soft").String()),
			AllowSoftInProd: get("crypto.allowSoftInProd", false).Bool(),
			KeyDir:          get("crypto.keyDir", "data/keys").String(),
			PasswordIter:    get("crypto.passwordIterations", 120000).Int(),
			Device: DeviceConfig{
				Kind:        strings.ToLower(get("crypto.device.kind", "sdf").String()),
				Library:     get("crypto.device.library", "").String(),
				Slot:        get("crypto.device.slot", 0).Int(),
				PIN:         get("crypto.device.pin", "").String(),
				PoolSize:    get("crypto.device.poolSize", 2).Int(),
				TimeoutMs:   get("crypto.device.timeoutMs", 3000).Int(),
				Retries:     get("crypto.device.retries", 1).Int(),
				Simulator:   get("crypto.device.simulator", false).Bool(),
				HealthEvery: get("crypto.device.healthCheckSeconds", 30).Int(),
			},
		},
		Install: InstallConfig{
			DataDir:         get("install.dataDir", "data").String(),
			TokenTTLMinutes: get("install.tokenTTLMinutes", 30).Int(),
		},
		Audit: AuditConfig{
			DSN:             get("audit.dsn", "").String(),
			BatchSize:       get("audit.batchSize", 100).Int(),
			RetentionDays:   get("audit.retentionDays", 180).Int(),
			ArchiveDir:      get("audit.archiveDir", "data/audit-archive").String(),
			AutoArchive:     get("audit.autoArchive", true).Bool(),
			ArchiveHour:     get("audit.archiveHour", 2).Int(),
			ArchiveMaxBatch: get("audit.archiveMaxBatch", 50000).Int(),
		},
		Log: LogConfig{Level: get("log.level", "info").String()},
		Storage: StorageConfig{
			UploadDir:   get("storage.uploadDir", "data/uploads").String(),
			ExportDir:   get("storage.exportDir", "data/exports").String(),
			MaxFileMB:   get("storage.maxFileMB", 20).Int(),
			ScanCommand: get("storage.scanCommand", "").String(),
		},
		Brand: BrandConfig{File: get("brand.file", "manifest/brand.json").String()},
	}
	applyEnv(cfg)
	if err := cfg.validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

type gcfgVar struct {
	v interface {
		String() string
		Int() int
		Bool() bool
	}
}

func (g *gcfgVar) String() string { return g.v.String() }
func (g *gcfgVar) Int() int       { return g.v.Int() }
func (g *gcfgVar) Bool() bool     { return g.v.Bool() }

func applyEnv(c *Config) {
	setStr := func(env string, dst *string) {
		if v := os.Getenv(env); v != "" {
			*dst = v
		}
	}
	setInt := func(env string, dst *int) {
		if v := os.Getenv(env); v != "" {
			var n int
			if _, err := fmt.Sscanf(v, "%d", &n); err == nil {
				*dst = n
			}
		}
	}
	setBool := func(env string, dst *bool) {
		if v := os.Getenv(env); v != "" {
			*dst = v == "1" || strings.EqualFold(v, "true") || strings.EqualFold(v, "yes")
		}
	}
	setStr("GM_SERVER_ADDR", &c.Server.Address)
	setStr("GM_ENV", &c.Server.Env)
	setStr("GM_DB_DRIVER", &c.Database.Driver)
	setStr("GM_DB_HOST", &c.Database.Host)
	setStr("GM_DB_PORT", &c.Database.Port)
	setStr("GM_DB_NAME", &c.Database.Name)
	setStr("GM_DB_USER", &c.Database.User)
	setStr("GM_DB_PASS", &c.Database.Pass)
	setBool("GM_UKEY_ENABLED", &c.Auth.UKey.Enabled)
	setStr("GM_UKEY_MODE", &c.Auth.UKey.Mode)
	setStr("GM_UKEY_TRUST_ROOTS", &c.Auth.UKey.TrustRootsFile)
	setStr("GM_UKEY_CRL_FILE", &c.Auth.UKey.CRLFile)
	setStr("GM_UKEY_BINDINGS_FILE", &c.Auth.UKey.BindingsFile)
	setStr("GM_UKEY_OCSP_MODE", &c.Auth.UKey.OCSPMode)
	setStr("GM_CRYPTO_PROVIDER", &c.Crypto.Provider)
	setStr("GM_CRYPTO_KEY_DIR", &c.Crypto.KeyDir)
	setStr("GM_CRYPTO_DEVICE_LIBRARY", &c.Crypto.Device.Library)
	setStr("GM_CRYPTO_DEVICE_PIN", &c.Crypto.Device.PIN)
	setStr("GM_DATA_DIR", &c.Install.DataDir)
	setStr("GM_AUDIT_DSN", &c.Audit.DSN)
	setStr("GM_AUDIT_ARCHIVE_DIR", &c.Audit.ArchiveDir)
	setStr("GM_LOG_LEVEL", &c.Log.Level)
	setStr("GM_UPLOAD_DIR", &c.Storage.UploadDir)
	setStr("GM_EXPORT_DIR", &c.Storage.ExportDir)
	setStr("GM_SCAN_COMMAND", &c.Storage.ScanCommand)
	setStr("GM_BRAND_FILE", &c.Brand.File)
	setInt("GM_MAX_FILE_MB", &c.Storage.MaxFileMB)
	setBool("GM_BUSINESS_INIT_ENFORCE", &c.Security.BusinessInitEnforce)
	setStr("GM_TLS_CERT", &c.Server.TLS.CertFile)
	setStr("GM_TLS_KEY", &c.Server.TLS.KeyFile)
	setStr("GM_TLS_CLIENT_CA", &c.Server.TLS.ClientCAFile)
	setInt("GM_SESSION_IDLE_MINUTES", &c.Security.SessionIdleMinutes)
	setInt("GM_LOGIN_FAILURE_LIMIT", &c.Security.LoginFailureLimit)
	setInt("GM_LOGIN_LOCK_MINUTES", &c.Security.LoginLockMinutes)
	setInt("GM_PASSWORD_MIN_LENGTH", &c.Security.PasswordMinLength)
	setInt("GM_AUDIT_RETENTION_DAYS", &c.Audit.RetentionDays)
	setBool("GM_ALLOW_SOFT_IN_PROD", &c.Crypto.AllowSoftInProd)
	setBool("GM_ALLOW_PLAINTEXT_PASSWORD", &c.Security.AllowPlaintextPassword)
	setBool("GM_INSTALL_ALLOW_PUBLIC", &c.Security.InstallAllowPublic)
	setBool("GM_CRYPTO_DEVICE_SIMULATOR", &c.Crypto.Device.Simulator)
	setBool("GM_TLS_ENABLED", &c.Server.TLS.Enabled)
	setBool("GM_TRUST_PROXY", &c.Server.TrustProxy)
	setStr("GM_COOKIE_SECURE", &c.Security.CookieSecure)
	if v := os.Getenv("GM_TRUSTED_PROXIES"); v != "" {
		c.Server.TrustedProxies = strings.Split(v, ",")
	}
	c.Security.CookieSecure = strings.ToLower(c.Security.CookieSecure)
}

func (c *Config) validate() error {
	if c.Server.Env != "dev" && c.Server.Env != "test" && c.Server.Env != "prod" {
		return fmt.Errorf("server.env must be dev/test/prod, got %q", c.Server.Env)
	}
	switch c.Database.Driver {
	case "", "mysql", "mariadb":
		c.Database.Driver = "mysql"
	case "sqlite", "sqlite3":
		c.Database.Driver = "sqlite"
	default:
		return fmt.Errorf("database.driver must be mysql or sqlite, got %q", c.Database.Driver)
	}
	if c.Server.Env == "prod" && c.Database.Driver == "sqlite" {
		return fmt.Errorf("生产模式禁止使用 SQLite 单机库，请使用 MariaDB")
	}
	if c.Server.Env == "prod" && c.Crypto.Device.Simulator {
		return fmt.Errorf("生产模式禁止使用模拟密码设备")
	}
	if c.Security.PasswordMinLength < 8 {
		c.Security.PasswordMinLength = 8
	}
	if c.Security.PasswordExpireDays <= 0 || c.Security.PasswordExpireDays > 180 {
		c.Security.PasswordExpireDays = 90
	}
	if c.Security.SessionIdleMinutes <= 0 || c.Security.SessionIdleMinutes > 60 {
		c.Security.SessionIdleMinutes = 30
	}
	if c.Security.LoginFailureLimit <= 0 {
		c.Security.LoginFailureLimit = 5
	}
	if c.Security.LoginLockMinutes <= 0 {
		c.Security.LoginLockMinutes = 30
	}
	if c.Security.MaxConcurrentSessions <= 0 {
		c.Security.MaxConcurrentSessions = 3
	}
	if c.Security.AuditExportMaxRows <= 0 || c.Security.AuditExportMaxRows > 50000 {
		c.Security.AuditExportMaxRows = 10000
	}
	switch c.Auth.UKey.Mode {
	case "", "optional":
		c.Auth.UKey.Mode = "optional"
	case "required":
	default:
		return fmt.Errorf("auth.ukey.mode must be optional or required, got %q", c.Auth.UKey.Mode)
	}
	switch c.Auth.UKey.OCSPMode {
	case "", "off":
		c.Auth.UKey.OCSPMode = "off"
	case "optional", "required":
	default:
		return fmt.Errorf("auth.ukey.ocspMode must be off/optional/required, got %q", c.Auth.UKey.OCSPMode)
	}
	if c.Auth.UKey.ChallengeTTL <= 0 || c.Auth.UKey.ChallengeTTL > 600 {
		c.Auth.UKey.ChallengeTTL = 120
	}
	if c.Auth.UKey.ClockSkew < 0 || c.Auth.UKey.ClockSkew > 300 {
		c.Auth.UKey.ClockSkew = 60
	}
	if c.Auth.UKey.MaxChainDepth <= 0 || c.Auth.UKey.MaxChainDepth > 10 {
		c.Auth.UKey.MaxChainDepth = 4
	}
	if c.Auth.UKey.CRLMaxAgeHours < 0 || c.Auth.UKey.CRLMaxAgeHours > 720 {
		c.Auth.UKey.CRLMaxAgeHours = 24
	}
	if strings.TrimSpace(c.Auth.UKey.BindingsFile) == "" {
		c.Auth.UKey.BindingsFile = "data/ukey/bindings.json"
	}
	if c.Auth.UKey.Enabled {
		if strings.TrimSpace(c.Auth.UKey.TrustRootsFile) == "" {
			return fmt.Errorf("auth.ukey.trustRootsFile 不能为空")
		}
		if strings.TrimSpace(c.Auth.UKey.CRLFile) == "" && c.Auth.UKey.OCSPMode == "off" {
			return fmt.Errorf("启用 UKey 时必须配置 auth.ukey.crlFile 或 ocspMode")
		}
	}
	if c.Crypto.PasswordIter < 10000 {
		c.Crypto.PasswordIter = 10000
	}
	if c.Crypto.Device.PoolSize <= 0 || c.Crypto.Device.PoolSize > 32 {
		c.Crypto.Device.PoolSize = 2
	}
	if c.Crypto.Device.TimeoutMs <= 0 {
		c.Crypto.Device.TimeoutMs = 3000
	}
	if c.Crypto.Device.Retries < 0 {
		c.Crypto.Device.Retries = 1
	}
	if c.Crypto.Device.HealthEvery <= 0 {
		c.Crypto.Device.HealthEvery = 30
	}
	if c.Install.TokenTTLMinutes <= 0 || c.Install.TokenTTLMinutes > 120 {
		c.Install.TokenTTLMinutes = 30
	}
	if c.Audit.BatchSize <= 0 {
		c.Audit.BatchSize = 100
	}
	if c.Audit.RetentionDays < 180 {
		c.Audit.RetentionDays = 180
	}
	if c.Audit.ArchiveMaxBatch <= 0 || c.Audit.ArchiveMaxBatch > 500000 {
		c.Audit.ArchiveMaxBatch = 50000
	}
	if c.Audit.ArchiveHour < 0 || c.Audit.ArchiveHour > 23 {
		c.Audit.ArchiveHour = 2
	}
	if c.Storage.MaxFileMB <= 0 || c.Storage.MaxFileMB > 200 {
		c.Storage.MaxFileMB = 20
	}
	if strings.TrimSpace(c.Storage.UploadDir) == "" {
		c.Storage.UploadDir = "data/uploads"
	}
	if strings.TrimSpace(c.Storage.ExportDir) == "" {
		c.Storage.ExportDir = "data/exports"
	}
	if strings.TrimSpace(c.Brand.File) == "" {
		c.Brand.File = "manifest/brand.json"
	}
	switch c.Security.CookieSecure {
	case "auto", "true", "false":
	default:
		return fmt.Errorf("security.cookieSecure must be auto/true/false, got %q", c.Security.CookieSecure)
	}
	if err := c.parseTrustedProxies(); err != nil {
		return err
	}
	return nil
}

// splitCIDRList trims entries and drops blanks, so a list may arrive either as
// YAML items or as one comma separated string (N-01).
func splitCIDRList(raw []string) []string {
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		for _, part := range strings.Split(item, ",") {
			part = strings.TrimSpace(part)
			if part != "" {
				out = append(out, part)
			}
		}
	}
	return out
}

// parseTrustedProxies normalizes the configured proxy CIDRs. A bare IP is
// treated as a single-host network (/32 or /128).
func (c *Config) parseTrustedProxies() error {
	c.proxyNets = c.proxyNets[:0]
	for _, raw := range c.Server.TrustedProxies {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		if !strings.Contains(raw, "/") {
			if ip := net.ParseIP(raw); ip != nil && ip.To4() != nil {
				raw += "/32"
			} else {
				raw += "/128"
			}
		}
		_, network, err := net.ParseCIDR(raw)
		if err != nil {
			return fmt.Errorf("server.trustedProxies 包含非法 CIDR %q", raw)
		}
		c.proxyNets = append(c.proxyNets, network)
	}
	return nil
}

// ProxyTrusted reports whether the direct peer address belongs to a configured
// trusted proxy network. Forwarding headers are only honoured for such peers.
func (c *Config) ProxyTrusted(host string) bool {
	if len(c.proxyNets) == 0 {
		return false
	}
	ip := net.ParseIP(strings.Trim(host, "[]"))
	if ip == nil {
		return false
	}
	for _, n := range c.proxyNets {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// CookieSecureEnabled reports whether the session cookie must carry Secure.
// auto enables it when direct TLS is on or a trusted reverse proxy terminates
// TLS in front of the service.
func (c *Config) CookieSecureEnabled() bool {
	switch c.Security.CookieSecure {
	case "true":
		return true
	case "false":
		return false
	default:
		return c.Server.TLS.Enabled || c.Server.TrustProxy
	}
}

// IsProd reports whether the service runs in production mode.
func (c *Config) IsProd() bool { return c.Server.Env == "prod" }

// IsSQLite reports whether the single-node SQLite profile is active.
func (c *Config) IsSQLite() bool { return c.Database.Driver == "sqlite" }

// DSNFromParts builds a MariaDB DSN for GoFrame gdb.
func DSNFromParts(host, port, name, user, pass, charset string) string {
	return fmt.Sprintf("%s:%s@tcp(%s:%s)/%s?charset=%s&parseTime=true&loc=UTC&timeout=5s&readTimeout=30s&writeTimeout=30s",
		user, pass, host, port, name, charset)
}

// DSN is the configured business database DSN.
func (c *Config) DSN() string {
	if c.IsSQLite() {
		return c.Database.Name
	}
	return DSNFromParts(c.Database.Host, c.Database.Port, c.Database.Name, c.Database.User, c.Database.Pass, c.Database.Charset)
}

// RuntimeDSN is the DSN used by the service runtime account. It tolerates a
// host value that already carries the port (older configs and test harnesses),
// where the embedded port wins over the separate port field.
func (c *Config) RuntimeDSN() string {
	if c.IsSQLite() {
		return c.Database.Name
	}
	host, port := c.Database.Host, c.Database.Port
	if h, p, err := net.SplitHostPort(host); err == nil {
		host, port = h, p
	}
	return DSNFromParts(host, port, c.Database.Name, c.Database.User, c.Database.Pass, c.Database.Charset)
}

// SessionIdle is the idle timeout duration.
func (c *Config) SessionIdle() time.Duration {
	return time.Duration(c.Security.SessionIdleMinutes) * time.Minute
}

// SessionAbsolute is the maximum session lifetime.
func (c *Config) SessionAbsolute() time.Duration {
	return time.Duration(c.Security.SessionAbsoluteHours) * time.Hour
}

// LockDuration is the account lock duration.
func (c *Config) LockDuration() time.Duration {
	return time.Duration(c.Security.LoginLockMinutes) * time.Minute
}
