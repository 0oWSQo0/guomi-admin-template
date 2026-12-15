// Command gm_cms is the single binary for the national-cryptography compliant
// management base: HTTP service, installer support, migrations and audit tools.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/dialect"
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
	case "audit-verify":
		return auditVerify(args)
	case "version":
		fmt.Printf("gm_cms %s (schema %s)\n", app.Version, migrations.CurrentVersion())
		return nil
	default:
		return fmt.Errorf("未知命令 %q，可用命令: serve|migrate|install-token|audit-verify|version", command)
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
	crypto, err := cryptosvc.New(cfg.Crypto, cfg.Server.Env)
	if err != nil {
		return fmt.Errorf("初始化密码服务失败: %w", err)
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		return err
	}
	ctx := context.Background()
	if err := env.TryRestore(ctx); err != nil {
		slog.Error("恢复已安装数据库失败，接口将返回不可用，安装入口保持关闭", "err", err)
	}
	l := logic.New(env)
	if env.Installed() {
		if err := l.LoadBaseline(ctx); err != nil {
			slog.Warn("加载安全基线配置失败，使用文件默认值", "err", err)
		}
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
	srv := &http.Server{
		Addr:              cfg.Server.Address,
		Handler:           rt.Handler(),
		ReadHeaderTimeout: cfg.Server.ReadTimeout,
		ReadTimeout:       cfg.Server.ReadTimeout,
		WriteTimeout:      cfg.Server.WriteTimeout,
		IdleTimeout:       cfg.Server.IdleTimeout,
	}
	errCh := make(chan error, 1)
	go func() {
		slog.Info("服务启动", "addr", cfg.Server.Address, "env", cfg.Server.Env, "installed", env.Installed(), "version", app.Version)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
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
	if cfg.Database.Pass == "" {
		return errors.New("未配置数据库口令（GM_DB_PASS），无法执行迁移")
	}
	db, err := app.OpenDatabase(cfg.DSN(), cfg.Database.Debug)
	if err != nil {
		return err
	}
	defer db.Close(context.Background())
	runner := migrations.New(db, cfg.DSN(), dialect.MariaDB{})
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
		files, err := migrations.Load()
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

func auditVerify(args []string) error {
	fs := flag.NewFlagSet("audit-verify", flag.ExitOnError)
	from := fs.Int64("from", 1, "起始序号")
	to := fs.Int64("to", 0, "结束序号，0 表示最新")
	cfg, err := loadConfig(fs, args)
	if err != nil {
		return err
	}
	initLogger(cfg.Log.Level)
	crypto, err := cryptosvc.New(cfg.Crypto, cfg.Server.Env)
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
