// Command gm_cms is the single binary for the national-cryptography compliant
// management base: HTTP service, installer support, migrations and audit tools.
package main

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/modules"
	_ "gmcms.local/server/internal/modules/example"
	"gmcms.local/server/internal/pkg/compliancepkg"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/dialect"
	"gmcms.local/server/internal/pkg/hsmload"
	"gmcms.local/server/internal/pkg/installstate"
	"gmcms.local/server/internal/router"
	"gmcms.local/server/migrations"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "错误:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	command := "serve"
	if len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		command = args[0]
		args = args[1:]
	}
	switch command {
	case "serve":
		return serve(args)
	case "migrate":
		return migrate(args)
	case "install-token":
		return installToken(args)
	case "config-migrate":
		return configMigrate(args)
	case "audit-verify":
		return auditVerify(args)
	case "audit-archive":
		return auditArchive(args)
	case "crypto-status":
		return cryptoStatus(args)
	case "crypto-rotate":
		return cryptoRotate(args)
	case "data-encrypt":
		return dataEncrypt(args)
	case "compliance-verify":
		return complianceVerify(args)
	case "seed-demo":
		return seedDemo(args)
	case "hsm-verify":
		return hsmVerify(args)
	case "version":
		fmt.Printf("gm_cms %s (schema %s)\n", app.Version, migrations.CurrentVersion())
		return nil
	default:
		return fmt.Errorf("未知命令 %q，可用命令: serve|migrate|install-token|config-migrate|audit-verify|audit-archive|crypto-status|crypto-rotate|data-encrypt|compliance-verify|seed-demo|hsm-verify|version", command)
	}
}

func loadConfig(fs *flag.FlagSet, args []string) (*config.Config, error) {
	path := fs.String("c", "", "配置文件路径，默认 manifest/config/config.yaml 或 $GM_CONFIG")
	if err := fs.Parse(args); err != nil {
		return nil, err
	}
	return config.Load(*path)
}

func initLogger(level string) {
	var lv slog.Level
	switch strings.ToLower(level) {
	case "debug":
		lv = slog.LevelDebug
	case "warn":
		lv = slog.LevelWarn
	case "error":
		lv = slog.LevelError
	default:
		lv = slog.LevelInfo
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: lv})))
}

func serve(args []string) error {
	fs := flag.NewFlagSet("serve", flag.ExitOnError)
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	crypto, err := newCrypto(cfg)
	if err != nil {
		return fmt.Errorf("初始化密码服务失败: %w", err)
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		return err
	}
	ctx := context.Background()
	l := logic.New(env)
	if cfg.IsSQLite() {
		created, err := l.BootstrapSQLite(ctx, os.Getenv("GM_ADMIN_USER"), os.Getenv("GM_ADMIN_PASSWORD"))
		if err != nil {
			return fmt.Errorf("初始化单机数据库失败: %w", err)
		}
		if created {
			slog.Info("单机模式初始化完成，初始管理员必须首次登录后修改口令")
		}
	} else if err := env.TryRestore(ctx); err != nil {
		slog.Error("恢复已安装数据库失败，接口将返回不可用，安装入口保持关闭", "err", err)
	}
	if env.Installed() {
		if err := l.LoadBaseline(ctx); err != nil {
			slog.Warn("加载安全基线配置失败，使用文件默认值", "err", err)
		}
		if err := l.SyncCryptoKeys(ctx); err != nil {
			slog.Warn("同步密钥台账失败", "err", err)
		}
		if n, err := l.WarnExpiringCertificates(ctx); err != nil {
			slog.Warn("证书到期预警检查失败", "err", err)
		} else if n > 0 {
			slog.Warn("存在即将到期的证书", "count", n)
		}
		go startBackgroundJobs(ctx, l, env)
	}
	if !env.Installed() && !env.State.Installed() {
		token, expires, err := env.State.LoadOrCreateToken()
		if err != nil {
			return fmt.Errorf("生成安装令牌失败: %w", err)
		}
		env.State.Journal("INSTALL_TOKEN_ISSUED", map[string]any{"expiresAt": expires})
		fmt.Printf("============================================================\n")
		fmt.Printf(" 安装令牌: %s\n", token)
		fmt.Printf(" 有效期至: %s\n", expires.Local().Format(time.RFC3339))
		fmt.Printf(" 令牌文件: %s\n", cfg.Install.DataDir+"/install.token")
		fmt.Printf(" 安装入口: http://<主机>:%s/install\n", portOf(cfg.Server.Address))
		fmt.Printf("============================================================\n")
	}

	rt := router.New(env, l)
	// Business modules self-register via internal/modules; the core router is
	// never edited when a module is added (BL-023).
	rt.Mount(modules.All()...)
	srv := &http.Server{
		Addr:              cfg.Server.Address,
		Handler:           rt.Handler(),
		ReadHeaderTimeout: cfg.Server.ReadTimeout,
		ReadTimeout:       cfg.Server.ReadTimeout,
		WriteTimeout:      cfg.Server.WriteTimeout,
		IdleTimeout:       cfg.Server.IdleTimeout,
	}
	if cfg.Server.TLS.Enabled {
		tlsCfg, err := buildTLSConfig(cfg, l)
		if err != nil {
			return err
		}
		srv.TLSConfig = tlsCfg
	}
	errCh := make(chan error, 1)
	go func() {
		slog.Info("服务启动", "addr", cfg.Server.Address, "env", cfg.Server.Env, "installed", env.Installed(),
			"version", app.Version, "tls", cfg.Server.TLS.Enabled, "db", cfg.Database.Driver)
		var err error
		if cfg.Server.TLS.Enabled {
			err = srv.ListenAndServeTLS(cfg.Server.TLS.CertFile, cfg.Server.TLS.KeyFile)
		} else {
			err = srv.ListenAndServe()
		}
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()
	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	select {
	case err := <-errCh:
		return err
	case <-stop.Done():
	}
	slog.Info("收到退出信号，开始优雅停机")
	sctx, scancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer scancel()
	if err := srv.Shutdown(sctx); err != nil {
		return err
	}
	if env.DB() != nil {
		_ = env.DB().Close(context.Background())
	}
	return nil
}

func portOf(addr string) string {
	if i := strings.LastIndex(addr, ":"); i >= 0 {
		return addr[i+1:]
	}
	return "8080"
}

func migrate(args []string) error {
	fs := flag.NewFlagSet("migrate", flag.ExitOnError)
	action := "up"
	if len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		action = args[0]
		args = args[1:]
	}
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	if !cfg.IsSQLite() && cfg.Database.Pass == "" {
		return errors.New("未配置数据库口令（GM_DB_PASS），无法执行迁移")
	}
	db, err := app.OpenDatabaseFor(cfg.Database.Driver, cfg.DSN(), cfg.Database.Debug)
	if err != nil {
		return err
	}
	defer db.Close(context.Background())
	d, err := dialect.ByName(cfg.Database.Driver)
	if err != nil {
		return err
	}
	runner := migrations.New(db, cfg.DSN(), d)
	ctx := context.Background()
	switch action {
	case "up":
		if err := runner.Up(ctx, nil); err != nil {
			return err
		}
		fmt.Println("迁移完成，当前版本", migrations.CurrentVersion())
	case "down":
		if err := runner.Down(ctx); err != nil {
			return err
		}
		fmt.Println("已回滚所有迁移")
	case "status":
		applied, err := runner.Applied(ctx)
		if err != nil {
			return err
		}
		files, err := migrations.LoadFor(d.Name())
		if err != nil {
			return err
		}
		for _, f := range files {
			state := "pending"
			if _, ok := applied[f.Version]; ok {
				state = "applied"
			}
			fmt.Printf("%s %-24s %s\n", f.Version, f.Name, state)
		}
	default:
		return fmt.Errorf("未知迁移动作 %q，可用动作: up|down|status", action)
	}
	return nil
}

// configMigrate merges newly added keys from the shipped template into the
// configuration installed on this host. RC1/RC2 config.yaml files predate
// server.trustedProxies and must keep booting after an upgrade (N-01).
func configMigrate(args []string) error {
	fs := flag.NewFlagSet("config-migrate", flag.ExitOnError)
	path := fs.String("path", "manifest/config/config.yaml", "待合并的现有配置")
	template := fs.String("template", "manifest/config/config.example.yaml", "新版配置模板")
	dryRun := fs.Bool("dry-run", false, "仅列出将被新增的配置项，不写文件")
	if err := fs.Parse(args); err != nil {
		return err
	}
	merged, added, err := config.RenderMergedConfig(*template, *path)
	if err != nil {
		return err
	}
	if *dryRun {
		for _, key := range added {
			fmt.Println(key)
		}
		return nil
	}
	if len(added) == 0 {
		fmt.Println("配置已包含模板全部配置项，未修改")
		return nil
	}
	if err := os.WriteFile(*path, merged, 0o600); err != nil {
		return fmt.Errorf("写入合并后的配置失败: %w", err)
	}
	if err := os.Chmod(*path, 0o600); err != nil {
		return fmt.Errorf("收敛配置权限失败: %w", err)
	}
	if _, err := config.Load(*path); err != nil {
		return fmt.Errorf("合并后配置校验失败: %w", err)
	}
	fmt.Printf("已合并 %d 个新增配置项: %s\n", len(added), strings.Join(added, ", "))
	return nil
}

func installToken(args []string) error {
	fs := flag.NewFlagSet("install-token", flag.ExitOnError)
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	state := installstate.New(cfg.Install.DataDir, time.Duration(cfg.Install.TokenTTLMinutes)*time.Minute, cfg.Security.InstallAllowPublic)
	if state.Installed() {
		return errors.New("系统已完成安装，安装入口已关闭")
	}
	token, expires, err := state.LoadOrCreateToken()
	if err != nil {
		return err
	}
	fmt.Println(token)
	fmt.Fprintf(os.Stderr, "有效期至 %s\n", expires.Local().Format(time.RFC3339))
	return nil
}

// complianceVerify checks a COMP-04 evidence package offline (SM3 digest and
// SM2 signature). It needs the same audit signing key, not a database.
func complianceVerify(args []string) error {
	fs := flag.NewFlagSet("compliance-verify", flag.ExitOnError)
	path := fs.String("file", "", "证据包 JSON 文件路径")
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	if strings.TrimSpace(*path) == "" {
		return errors.New("必须指定 -file")
	}
	raw, err := os.ReadFile(*path)
	if err != nil {
		return fmt.Errorf("读取证据包失败: %w", err)
	}
	env, err := compliancepkg.ParseEnvelope(raw)
	if err != nil {
		return fmt.Errorf("解析证据包失败: %w", err)
	}
	crypto, err := newCrypto(cfg)
	if err != nil {
		return err
	}
	result := compliancepkg.Verify(crypto, env)
	out, _ := json.MarshalIndent(result, "", "  ")
	fmt.Println(string(out))
	if !result.Valid {
		return fmt.Errorf("证据包校验失败: %s", result.Reason)
	}
	return nil
}

func auditVerify(args []string) error {
	fs := flag.NewFlagSet("audit-verify", flag.ExitOnError)
	from := fs.Int64("from", 1, "起始序号")
	to := fs.Int64("to", 0, "结束序号，0 表示最新")
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	crypto, err := newCrypto(cfg)
	if err != nil {
		return err
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		return err
	}
	if err := env.TryRestore(context.Background()); err != nil {
		return err
	}
	if !env.Installed() {
		return errors.New("系统尚未安装，无法校验审计链")
	}
	store := env.Audit()
	result, err := store.Verify(context.Background(), *from, *to)
	if err != nil {
		return err
	}
	raw, _ := json.MarshalIndent(result, "", "  ")
	fmt.Println(string(raw))
	if !result.Valid {
		return fmt.Errorf("审计链校验失败: %s (seq=%d)", result.Reason, result.BrokenSeq)
	}
	return nil
}

// buildTLSConfig configures optional direct TLS termination. When a client CA
// is provided every client certificate is verified and revoked certificates are
// refused during the handshake (CRYPTO-05).
func buildTLSConfig(cfg *config.Config, l *logic.Logic) (*tls.Config, error) {
	minVersion := uint16(tls.VersionTLS12)
	if cfg.Server.TLS.MinVersion == "1.3" {
		minVersion = tls.VersionTLS13
	}
	tlsCfg := &tls.Config{MinVersion: minVersion, VerifyPeerCertificate: l.TLSVerifier()}
	if cfg.Server.TLS.ClientCAFile != "" {
		raw, err := os.ReadFile(cfg.Server.TLS.ClientCAFile)
		if err != nil {
			return nil, fmt.Errorf("读取客户端 CA 失败: %w", err)
		}
		pool := x509.NewCertPool()
		if !pool.AppendCertsFromPEM(raw) {
			return nil, errors.New("客户端 CA 证书无法解析")
		}
		tlsCfg.ClientCAs = pool
		tlsCfg.ClientAuth = tls.RequireAndVerifyClientCert
	}
	return tlsCfg, nil
}

// startBackgroundJobs runs the device health probe, the certificate expiry
// warning and the daily audit archive.
func startBackgroundJobs(ctx context.Context, l *logic.Logic, env *app.Env) {
	healthEvery := time.Duration(env.Cfg.Crypto.Device.HealthEvery) * time.Second
	healthTicker := time.NewTicker(healthEvery)
	tickTicker := time.NewTicker(time.Hour)
	defer healthTicker.Stop()
	defer tickTicker.Stop()
	healthy := env.Crypto.Health().Healthy
	lastArchiveDay := ""
	for {
		select {
		case <-ctx.Done():
			return
		case <-healthTicker.C:
			_ = env.Crypto.CheckHealth(context.Background())
			nowHealthy := env.Crypto.Health().Healthy
			if nowHealthy != healthy {
				l.RecordHealthChange(nowHealthy, env.Crypto.Health().Reason)
				healthy = nowHealthy
			}
		case <-tickTicker.C:
			now := time.Now()
			if now.Hour() < env.Cfg.Audit.ArchiveHour {
				continue
			}
			day := now.Format("2006-01-02")
			if day == lastArchiveDay {
				continue
			}
			lastArchiveDay = day
			if env.Cfg.Audit.AutoArchive {
				if n, err := l.RunAuditRetention(context.Background(), "system"); err != nil {
					slog.Error("审计自动归档失败", "err", err)
				} else if n > 0 {
					slog.Info("审计自动归档完成", "events", n)
				}
			}
			if n, err := l.WarnExpiringCertificates(context.Background()); err != nil {
				slog.Warn("证书到期预警检查失败", "err", err)
			} else if n > 0 {
				slog.Warn("存在即将到期的证书", "count", n)
			}
		}
	}
}

// newCrypto refuses to build the password service when an installation already
// exists but the software keystore is gone. Regenerating keys in that state
// would silently turn previously encrypted data into undecryptable garbage.
func newCrypto(cfg *config.Config) (cryptosvc.Service, error) {
	if err := ensureKeyStorePresent(context.Background(), cfg); err != nil {
		return nil, err
	}
	return cryptosvc.New(cfg.Crypto, cfg.Server.Env)
}

func ensureKeyStorePresent(ctx context.Context, cfg *config.Config) error {
	if cfg.Crypto.Provider != "soft" {
		return nil
	}
	keystore := filepath.Join(cfg.Crypto.KeyDir, "keystore.json")
	if _, err := os.Stat(keystore); err == nil {
		return nil
	}
	if !hasExistingInstallation(ctx, cfg) {
		return nil
	}
	return fmt.Errorf("检测到已有安装或加密数据，但密钥库 %s 缺失；已拒绝启动以避免静默重建密钥。"+
		"请从备份恢复 data/keys（root.key 与 keystore.json）后重试", keystore)
}

// hasExistingInstallation reports whether this data directory or database
// already holds an installation, i.e. encrypted data may exist.
func hasExistingInstallation(ctx context.Context, cfg *config.Config) bool {
	state := installstate.New(cfg.Install.DataDir, time.Duration(cfg.Install.TokenTTLMinutes)*time.Minute, cfg.Security.InstallAllowPublic)
	if state.Installed() {
		return true
	}
	if rt, err := state.LoadRuntime(); err == nil && rt != nil {
		return true
	}
	if cfg.IsSQLite() || cfg.Database.Pass == "" {
		return false
	}
	db, err := app.OpenDatabase(cfg.DSN(), false)
	if err != nil {
		return false
	}
	defer db.Close(ctx)
	v, err := db.GetValue(ctx, "SELECT COUNT(*) FROM sys_install")
	return err == nil && v.Int() > 0
}

func openInstalledLogic(cfg *config.Config) (*app.Env, *logic.Logic, error) {
	crypto, err := newCrypto(cfg)
	if err != nil {
		return nil, nil, err
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		return nil, nil, err
	}
	l := logic.New(env)
	if cfg.IsSQLite() {
		if _, err := l.BootstrapSQLite(context.Background(), os.Getenv("GM_ADMIN_USER"), os.Getenv("GM_ADMIN_PASSWORD")); err != nil {
			return nil, nil, err
		}
	} else if err := env.TryRestore(context.Background()); err != nil {
		return nil, nil, err
	}
	if !env.Installed() {
		return nil, nil, errors.New("系统尚未安装")
	}
	return env, l, nil
}

func auditArchive(args []string) error {
	fs := flag.NewFlagSet("audit-archive", flag.ExitOnError)
	before := fs.String("before", "", "截止时间（RFC3339 或 YYYY-MM-DD），留空按留存策略")
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	_, l, err := openInstalledLogic(cfg)
	if err != nil {
		return err
	}
	ctx := context.Background()
	if *before == "" {
		n, err := l.RunAuditRetention(ctx, "cli")
		if err != nil {
			return err
		}
		fmt.Printf("归档事件数: %d\n", n)
		return nil
	}
	rec, err := l.ArchiveAudit(ctx, *before, "cli")
	if err != nil {
		return err
	}
	if rec == nil {
		fmt.Println("没有符合条件的审计事件")
		return nil
	}
	raw, _ := json.MarshalIndent(rec, "", "  ")
	fmt.Println(string(raw))
	return nil
}

func cryptoStatus(args []string) error {
	fs := flag.NewFlagSet("crypto-status", flag.ExitOnError)
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	crypto, err := newCrypto(cfg)
	if err != nil {
		return err
	}
	raw, _ := json.MarshalIndent(crypto.Health(), "", "  ")
	fmt.Println(string(raw))
	return nil
}

// hsmVerify checks an offline vendor manifest and library digest without
// loading the shared object. Operators run it after copying the offline
// package to /opt/gm_cms; a non-zero exit means startup will fail closed.
func hsmVerify(args []string) error {
	fs := flag.NewFlagSet("hsm-verify", flag.ExitOnError)
	manifest := fs.String("manifest", "", "厂商清单路径，例如 vendor/hsm/acme/hsm.json")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if strings.TrimSpace(*manifest) == "" {
		return errors.New("必须指定 -manifest")
	}
	m, err := hsmload.LoadManifest(*manifest)
	if err != nil {
		return err
	}
	path, err := hsmload.VerifyLibrary(*manifest, m)
	if err != nil {
		return err
	}
	fmt.Printf("厂商库校验通过: vendor=%s kind=%s abi=%s path=%s sha256=%s\n",
		m.Vendor, m.Kind, m.ABI, path, m.SHA256)
	return nil
}

// demoSeedAllowed decides whether demo accounts may be written. Production is
// refused unless -force is given explicitly. The environment check uses the
// canonical "prod" value understood by config.Validate.
func demoSeedAllowed(cfg *config.Config, force bool) error {
	if cfg.IsProd() && !force {
		return errors.New("生产环境禁止写入演示账号；如确需演示请显式加 -force")
	}
	return nil
}

func seedDemo(args []string) error {
	fs := flag.NewFlagSet("seed-demo", flag.ExitOnError)
	force := fs.Bool("force", false, "允许在生产环境执行（不推荐）")
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	if err := demoSeedAllowed(cfg, *force); err != nil {
		return err
	}
	_, l, err := openInstalledLogic(cfg)
	if err != nil {
		return err
	}
	accounts, err := l.SeedDemoAccounts(context.Background())
	if err != nil {
		return err
	}
	raw, _ := json.MarshalIndent(accounts, "", "  ")
	fmt.Println(string(raw))
	fmt.Printf("演示口令: %s（仅用于演示环境，请勿用于生产）\n", logic.DemoPassword)
	return nil
}

// cliRotationAllowed refuses direct key rotation in production: rotation must
// pass through the dual-control request/approval API so that a single operator
// can never rotate a key alone.
func cliRotationAllowed(cfg *config.Config) error {
	if cfg.IsProd() {
		return errors.New("生产环境禁止通过 CLI 直接轮换密钥，请使用双人申请/审批流程（POST /api/v1/crypto/key-rotations）")
	}
	return nil
}

func cryptoRotate(args []string) error {
	fs := flag.NewFlagSet("crypto-rotate", flag.ExitOnError)
	purpose := fs.String("purpose", "", "field_encrypt|config_secret|audit_hmac|index_hmac|audit_sign|login_transport")
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	if strings.TrimSpace(*purpose) == "" {
		return errors.New("必须指定 -purpose")
	}
	if err := cliRotationAllowed(cfg); err != nil {
		return err
	}
	_, l, err := openInstalledLogic(cfg)
	if err != nil {
		return err
	}
	info, err := l.RotateKey(context.Background(), *purpose, "cli")
	if err != nil {
		return err
	}
	raw, _ := json.MarshalIndent(info, "", "  ")
	fmt.Println(string(raw))
	return nil
}

func dataEncrypt(args []string) error {
	fs := flag.NewFlagSet("data-encrypt", flag.ExitOnError)
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	_, l, err := openInstalledLogic(cfg)
	if err != nil {
		return err
	}
	stats, err := l.BackfillUserEncryption(context.Background())
	if err != nil {
		return err
	}
	raw, _ := json.MarshalIndent(stats, "", "  ")
	fmt.Println(string(raw))
	return nil
}
