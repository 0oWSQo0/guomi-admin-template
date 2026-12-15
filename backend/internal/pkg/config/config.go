// Package config loads the service configuration through GoFrame gcfg.
package config

import (
	"context"
	"fmt"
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
	Crypto   CryptoConfig
	Install  InstallConfig
	Audit    AuditConfig
	Log      LogConfig
}

type ServerConfig struct {
	Address      string
	ReadTimeout  time.Duration
	WriteTimeout time.Duration
	IdleTimeout  time.Duration
	Env          string // dev | test | prod
	TrustProxy   bool
}

type DatabaseConfig struct {
	Host    string
	Port    string
	Name    string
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
}

type CryptoConfig struct {
	Provider        string // soft | hsm (hsm reserved for M2)
	AllowSoftInProd bool
	KeyDir          string
	PasswordIter    int
}

type InstallConfig struct {
	DataDir         string
	TokenTTLMinutes int
}

type AuditConfig struct {
	DSN       string // optional separate audit database
	BatchSize int
}

type LogConfig struct {
	Level string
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
	cfg := &Config{
		Server: ServerConfig{
			Address:      get("server.address", ":8080").String(),
			ReadTimeout:  time.Duration(get("server.readTimeoutSeconds", 15).Int()) * time.Second,
			WriteTimeout: time.Duration(get("server.writeTimeoutSeconds", 30).Int()) * time.Second,
			IdleTimeout:  time.Duration(get("server.idleTimeoutSeconds", 60).Int()) * time.Second,
			Env:          strings.ToLower(get("server.env", "dev").String()),
			TrustProxy:   get("server.trustProxy", false).Bool(),
		},
		Database: DatabaseConfig{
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
		},
		Crypto: CryptoConfig{
			Provider:        strings.ToLower(get("crypto.provider", "soft").String()),
			AllowSoftInProd: get("crypto.allowSoftInProd", false).Bool(),
			KeyDir:          get("crypto.keyDir", "data/keys").String(),
			PasswordIter:    get("crypto.passwordIterations", 120000).Int(),
		},
		Install: InstallConfig{
			DataDir:         get("install.dataDir", "data").String(),
			TokenTTLMinutes: get("install.tokenTTLMinutes", 30).Int(),
		},
		Audit: AuditConfig{
			DSN:       get("audit.dsn", "").String(),
			BatchSize: get("audit.batchSize", 100).Int(),
		},
		Log: LogConfig{Level: get("log.level", "info").String()},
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
	setStr("GM_DB_HOST", &c.Database.Host)
	setStr("GM_DB_PORT", &c.Database.Port)
	setStr("GM_DB_NAME", &c.Database.Name)
	setStr("GM_DB_USER", &c.Database.User)
	setStr("GM_DB_PASS", &c.Database.Pass)
	setStr("GM_CRYPTO_PROVIDER", &c.Crypto.Provider)
	setStr("GM_CRYPTO_KEY_DIR", &c.Crypto.KeyDir)
	setStr("GM_DATA_DIR", &c.Install.DataDir)
	setStr("GM_AUDIT_DSN", &c.Audit.DSN)
	setStr("GM_LOG_LEVEL", &c.Log.Level)
	setInt("GM_SESSION_IDLE_MINUTES", &c.Security.SessionIdleMinutes)
	setInt("GM_LOGIN_FAILURE_LIMIT", &c.Security.LoginFailureLimit)
	setInt("GM_LOGIN_LOCK_MINUTES", &c.Security.LoginLockMinutes)
	setInt("GM_PASSWORD_MIN_LENGTH", &c.Security.PasswordMinLength)
	setBool("GM_ALLOW_SOFT_IN_PROD", &c.Crypto.AllowSoftInProd)
	setBool("GM_ALLOW_PLAINTEXT_PASSWORD", &c.Security.AllowPlaintextPassword)
	setBool("GM_INSTALL_ALLOW_PUBLIC", &c.Security.InstallAllowPublic)
}

func (c *Config) validate() error {
	if c.Server.Env != "dev" && c.Server.Env != "test" && c.Server.Env != "prod" {
		return fmt.Errorf("server.env must be dev/test/prod, got %q", c.Server.Env)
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
	if c.Crypto.PasswordIter < 10000 {
		c.Crypto.PasswordIter = 10000
	}
	if c.Install.TokenTTLMinutes <= 0 || c.Install.TokenTTLMinutes > 120 {
		c.Install.TokenTTLMinutes = 30
	}
	if c.Audit.BatchSize <= 0 {
		c.Audit.BatchSize = 100
	}
	return nil
}

// IsProd reports whether the service runs in production mode.
func (c *Config) IsProd() bool { return c.Server.Env == "prod" }

// DSNFromParts builds a MariaDB DSN for GoFrame gdb.
func DSNFromParts(host, port, name, user, pass, charset string) string {
	return fmt.Sprintf("%s:%s@tcp(%s:%s)/%s?charset=%s&parseTime=true&loc=UTC&timeout=5s&readTimeout=30s&writeTimeout=30s",
		user, pass, host, port, name, charset)
}

// DSN is the configured business database DSN.
func (c *Config) DSN() string {
	return DSNFromParts(c.Database.Host, c.Database.Port, c.Database.Name, c.Database.User, c.Database.Pass, c.Database.Charset)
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
