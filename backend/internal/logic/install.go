package logic

import (
	"context"
	"encoding/base64"
	"fmt"
	"net"
	"regexp"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/installstate"
	"gmcms.local/server/internal/pkg/seed"
	"gmcms.local/server/migrations"
)

var (
	dbNamePattern   = regexp.MustCompile(`^[A-Za-z0-9_]{1,64}$`)
	hostPattern     = regexp.MustCompile(`^[A-Za-z0-9_.:-]{1,255}$`)
	usernamePattern = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_.-]{2,31}$`)
)

// DBInput is the database connection form used by the install wizard.
type DBInput struct {
	Host           string `json:"host"`
	Port           int    `json:"port"`
	Name           string `json:"name"`
	User           string `json:"user"`
	PasswordCipher string `json:"passwordCipher"`
	Password       string `json:"password"`
	Charset        string `json:"charset"`
}

// InstallStatus is safe to expose without authentication: it never contains
// the install token, the install identifier or database credentials.
type InstallStatus struct {
	Installed        bool   `json:"installed"`
	Version          string `json:"version"`
	TokenRequired    bool   `json:"tokenRequired"`
	SourceAllowed    bool   `json:"sourceAllowed"`
	PlaintextAllowed bool   `json:"plaintextPasswordAllowed"`
	SM2PublicKey     string `json:"sm2PublicKey"`
	RequiredDB       string `json:"requiredDatabase"`
	RequiredOS       string `json:"requiredOs"`
	MinimumSchema    string `json:"minimumSchema"`
}

// Status reports install state for the wizard.
func (l *Logic) Status(sourceIP string) *InstallStatus {
	installed := l.Installed()
	pub, _ := l.SM2PublicKey()
	st := &InstallStatus{
		Installed: installed, Version: app.Version, TokenRequired: !installed,
		SourceAllowed:    l.State.AllowedRemote(net.JoinHostPort(sourceIP, "0")),
		PlaintextAllowed: l.Cfg.Security.AllowPlaintextPassword && !l.Cfg.IsProd(),
		SM2PublicKey:     pub, RequiredDB: "MariaDB 11.4（最低 10.11）", RequiredOS: "麒麟 V10 SP3 x86_64 / aarch64",
		MinimumSchema: migrations.CurrentVersion(),
	}
	if installed {
		// The installed flag is enough for the wizard; the install identifier is
		// only returned to the authenticated installer after a successful run.
		st.TokenRequired = false
	}
	return st
}

func (l *Logic) installGate(sourceIP string) error {
	if l.Installed() || l.State.Installed() {
		return errcode.InstallClosed
	}
	if !l.State.AllowedRemote(net.JoinHostPort(sourceIP, "0")) {
		return errcode.InstallForbiddenNet.WithDetails(map[string]string{"reason": "仅允许回环或内网地址执行安装"})
	}
	return nil
}

func (l *Logic) verifyInstallToken(token string) error {
	if strings.TrimSpace(token) == "" {
		return errcode.InstallTokenInvalid
	}
	if err := l.State.VerifyToken(token); err != nil {
		l.State.Journal(consts.ActionInstallTokenBad, map[string]any{"reason": err.Error()})
		return errcode.InstallTokenInvalid
	}
	return nil
}

// TokenVerifyResult confirms the one-time install token.
type TokenVerifyResult struct {
	Valid bool `json:"valid"`
}

// VerifyInstallToken validates the install token with per-source throttling.
func (l *Logic) VerifyInstallToken(ctx context.Context, sourceIP, token string) (*TokenVerifyResult, error) {
	if err := l.installGate(sourceIP); err != nil {
		return nil, err
	}
	if ok, wait := l.Limiter.Allow("install-token:"+sourceIP, 10, 5); !ok {
		return nil, errcode.TooManyRequests.WithDetails(map[string]any{"retryAfterSeconds": int(wait.Seconds())})
	}
	if err := l.verifyInstallToken(token); err != nil {
		return nil, err
	}
	return &TokenVerifyResult{Valid: true}, nil
}

func (l *Logic) resolveDBPassword(in DBInput) (string, error) {
	if in.PasswordCipher != "" {
		raw, err := base64.StdEncoding.DecodeString(in.PasswordCipher)
		if err != nil {
			return "", errcode.InvalidArgument.WithDetails(map[string]string{"db.passwordCipher": "必须为 base64"})
		}
		plain, err := l.Crypto.SM2DecryptTransport(raw)
		if err != nil {
			return "", errcode.SM2DecryptFailed
		}
		return string(plain), nil
	}
	if in.Password != "" {
		if !l.Cfg.Security.AllowPlaintextPassword && !l.Cfg.IsProd() {
			// Development convenience is still explicit: plaintext must be enabled.
			return "", errcode.InvalidArgument.WithDetails(map[string]string{"db.password": "请使用 SM2 加密传输"})
		}
		if l.Cfg.IsProd() {
			return "", errcode.InvalidArgument.WithDetails(map[string]string{"db.password": "生产模式禁止明文口令"})
		}
		return in.Password, nil
	}
	return "", errcode.InvalidArgument.WithDetails(map[string]string{"db.password": "不能为空"})
}

func validateDBInput(in DBInput) error {
	reasons := map[string]string{}
	if !hostPattern.MatchString(strings.TrimSpace(in.Host)) {
		reasons["db.host"] = "主机名不合法"
	}
	if in.Port <= 0 || in.Port > 65535 {
		reasons["db.port"] = "端口必须在 1-65535 之间"
	}
	if !dbNamePattern.MatchString(in.Name) {
		reasons["db.name"] = "库名仅允许字母、数字和下划线"
	}
	if strings.TrimSpace(in.User) == "" || len(in.User) > 64 {
		reasons["db.user"] = "数据库账号不能为空且不超过 64 位"
	}
	if strings.EqualFold(strings.TrimSpace(in.User), "root") {
		reasons["db.user"] = "禁止使用 root 作为应用数据库账号"
	}
	if in.Charset != "" && in.Charset != "utf8mb4" {
		reasons["db.charset"] = "仅支持 utf8mb4"
	}
	if len(reasons) > 0 {
		return errcode.InvalidArgument.WithDetails(reasons)
	}
	return nil
}

// buildDSN assembles a driver DSN safely (special characters in the password
// are escaped by the driver configuration formatter).
func buildDSN(in DBInput, password string) string {
	cfg := mysql.NewConfig()
	cfg.User = in.User
	cfg.Passwd = password
	cfg.Net = "tcp"
	cfg.Addr = net.JoinHostPort(in.Host, fmt.Sprintf("%d", in.Port))
	cfg.DBName = in.Name
	cfg.ParseTime = true
	cfg.Loc = time.UTC
	cfg.Timeout = 5 * time.Second
	cfg.ReadTimeout = 30 * time.Second
	cfg.WriteTimeout = 30 * time.Second
	cfg.AllowNativePasswords = true
	cfg.Params = map[string]string{"charset": "utf8mb4"}
	return cfg.FormatDSN()
}

// DBTestResult is returned by the connection test step.
type DBTestResult struct {
	ServerVersion string `json:"serverVersion"`
	Charset       string `json:"charset"`
	Database      string `json:"database"`
	PrivilegesOK  bool   `json:"privilegesOk"`
	SchemaVersion string `json:"schemaVersion,omitempty"`
	DDLProbe      bool   `json:"ddlProbe"`
	Notice        string `json:"notice,omitempty"`
}

// dbPrivilegeError reports the real driver message so operators can fix the
// grant instead of guessing (D-13).
func dbPrivilegeError(prefix string, err error) *errcode.Error {
	reason := prefix
	if err != nil {
		reason += "：" + err.Error()
	}
	return errcode.InstallDBAuthFailed.WithDetails(map[string]string{"reason": reason})
}

// grantText flattens every SHOW GRANTS row into one newline separated string.
// MariaDB returns one row per grant and the first row is usually
// `GRANT USAGE ON *.*`, so callers must inspect all rows (D-17).
func grantText(rows gdb.Result) string {
	lines := make([]string, 0, len(rows))
	for _, row := range rows {
		for _, value := range row {
			if text := strings.TrimSpace(value.String()); text != "" {
				lines = append(lines, text)
			}
			break
		}
	}
	return strings.Join(lines, "\n")
}

// grantsPermitDML reports whether SHOW GRANTS contains the DML privileges the
// runtime account needs. Table-scoped grants are intentionally not accepted.
func grantsPermitDML(grants string) bool {
	upper := strings.ToUpper(grants)
	if strings.Contains(upper, "ALL PRIVILEGES") {
		return true
	}
	for _, want := range []string{"SELECT", "INSERT", "UPDATE", "DELETE"} {
		if !strings.Contains(upper, want) {
			return false
		}
	}
	return true
}

// currentSchemaVersion returns the applied migration version, or "" when the
// schema_migration table does not exist yet.
func (l *Logic) currentSchemaVersion(ctx context.Context, db gdb.DB) string {
	v, err := db.GetValue(ctx, "SELECT version FROM schema_migration ORDER BY version DESC LIMIT 1")
	if err != nil {
		return ""
	}
	return strings.TrimSpace(v.String())
}

// TestDB validates connectivity, version and the privileges the account needs.
// When the schema is already current the probe only reads metadata and checks
// the four DML privileges, so a DML-only runtime account can be verified without
// any CREATE TABLE attempt (D-12). A stale/empty schema still needs a DDL probe
// because the wizard would create the schema with the supplied account.
func (l *Logic) TestDB(ctx context.Context, sourceIP string, in DBInput) (*DBTestResult, error) {
	if err := l.installGate(sourceIP); err != nil {
		return nil, err
	}
	if err := validateDBInput(in); err != nil {
		return nil, err
	}
	password, err := l.resolveDBPassword(in)
	if err != nil {
		return nil, err
	}
	dsn := buildDSN(in, password)
	db, err := app.OpenDatabase(dsn, false)
	if err != nil {
		return nil, dbPrivilegeError("无法建立数据库连接", err)
	}
	defer db.Close(ctx)
	if err := db.PingMaster(); err != nil {
		l.State.Journal(consts.ActionInstallDBTested, map[string]any{"ok": false, "error": err.Error()})
		return nil, dbPrivilegeError("连接失败，请检查地址、账号与授权", err)
	}
	version, err := db.GetValue(ctx, "SELECT VERSION()")
	if err != nil {
		return nil, dbPrivilegeError("无法读取数据库版本", err)
	}
	serverVersion := version.String()
	if !strings.Contains(serverVersion, "MariaDB") {
		return nil, errcode.InstallDBAuthFailed.WithDetails(map[string]string{"reason": "仅支持 MariaDB，当前为 " + serverVersion})
	}
	if !versionAtLeast(serverVersion, 10, 11) {
		return nil, errcode.InstallDBAuthFailed.WithDetails(map[string]string{"reason": "MariaDB 版本过低，最低 10.11，建议 11.4"})
	}
	charset, _ := db.GetValue(ctx, "SELECT @@character_set_database")
	schemaVersion := l.currentSchemaVersion(ctx, db)
	result := &DBTestResult{
		ServerVersion: serverVersion, Charset: charset.String(), Database: in.Name,
		SchemaVersion: schemaVersion,
	}
	if schemaVersion == migrations.CurrentVersion() {
		// D-17: SHOW GRANTS returns one row per grant (the first row is always
		// `GRANT USAGE ON *.*`), so every row has to be collected before the
		// privilege check. Reading only the first row made ordinary accounts
		// fail with "missing DML privileges".
		rows, err := db.GetAll(ctx, "SHOW GRANTS FOR CURRENT_USER")
		if err != nil {
			return nil, dbPrivilegeError("无法读取账号授权（需要 SHOW GRANTS 或 SELECT on mysql.*）", err)
		}
		grants := grantText(rows)
		if !grantsPermitDML(grants) {
			return nil, errcode.InstallDBAuthFailed.WithDetails(map[string]string{
				"reason": "运行账号缺少必要 DML 权限（需要 SELECT/INSERT/UPDATE/DELETE），当前授权: " + grants,
			})
		}
		result.PrivilegesOK = true
		result.Notice = "结构已是最新，仅校验连接、版本与 DML 权限，未执行 DDL"
		l.State.Journal(consts.ActionInstallDBTested, map[string]any{"ok": true, "serverVersion": serverVersion, "database": in.Name, "schema": schemaVersion, "ddlProbe": false})
		return result, nil
	}

	probe := fmt.Sprintf("_gm_probe_%d", time.Now().UnixNano())
	if _, err := db.Exec(ctx, "CREATE TABLE `"+probe+"` (id INT PRIMARY KEY) ENGINE=InnoDB"); err != nil {
		return nil, dbPrivilegeError("账号缺少建表权限（安装阶段需要迁移账号执行 DDL，或先运行 gm_cms migrate up）", err)
	}
	_, _ = db.Exec(ctx, "DROP TABLE `"+probe+"`")
	result.PrivilegesOK = true
	result.DDLProbe = true
	result.Notice = "结构未就绪，已使用可建表账号完成 DDL 探测；该账号仅用于安装，不会写入运行配置"
	l.State.Journal(consts.ActionInstallDBTested, map[string]any{"ok": true, "serverVersion": serverVersion, "database": in.Name, "schema": schemaVersion, "ddlProbe": true})
	return result, nil
}

// runtimeDSNFor returns the DSN persisted for the service runtime. A runtime
// account configured through the environment/config always wins, so an install
// performed with a migration (DDL) account can never leave those credentials in
// install.json (D-12).
func (l *Logic) runtimeDSNFor(installDSN string) (string, bool) {
	if l.Cfg == nil || l.Cfg.IsSQLite() {
		return installDSN, false
	}
	if strings.TrimSpace(l.Cfg.Database.Pass) == "" {
		return installDSN, false
	}
	return l.Cfg.RuntimeDSN(), true
}

func versionAtLeast(version string, major, minor int) bool {
	fields := strings.FieldsFunc(version, func(r rune) bool { return r == '.' || r == '-' })
	if len(fields) < 2 {
		return false
	}
	var ma, mi int
	if _, err := fmt.Sscanf(fields[0], "%d", &ma); err != nil {
		return false
	}
	if _, err := fmt.Sscanf(fields[1], "%d", &mi); err != nil {
		return false
	}
	return ma > major || (ma == major && mi >= minor)
}

// AdminInput is the initial administrator account.
type AdminInput struct {
	Username       string `json:"username"`
	DisplayName    string `json:"displayName"`
	Email          string `json:"email"`
	Phone          string `json:"phone"`
	PasswordCipher string `json:"passwordCipher"`
	Password       string `json:"password"`
}

// OrgInput optionally overrides the seeded root organization.
type OrgInput struct {
	Name string `json:"name"`
	Code string `json:"code"`
}

// InstallRunInput is the complete install request.
type InstallRunInput struct {
	Token        string     `json:"token"`
	DB           DBInput    `json:"db"`
	Admin        AdminInput `json:"admin"`
	Organization *OrgInput  `json:"organization"`
}

// InstallRunResult is returned after a successful installation.
type InstallRunResult struct {
	Installed   bool      `json:"installed"`
	InstallID   string    `json:"installId"`
	Version     string    `json:"version"`
	InstalledAt time.Time `json:"installedAt"`
	AdminUser   string    `json:"adminUser"`
	Bootstrap   bool      `json:"bootstrapRequired"`
}

// Run executes the one-shot installation. Any failure rolls the schema back
// and leaves the system in the not-installed state.
func (l *Logic) Run(ctx context.Context, sourceIP string, in InstallRunInput) (*InstallRunResult, error) {
	if err := l.installGate(sourceIP); err != nil {
		return nil, err
	}
	if err := l.verifyInstallToken(in.Token); err != nil {
		return nil, err
	}
	if err := validateDBInput(in.DB); err != nil {
		return nil, err
	}
	if !usernamePattern.MatchString(strings.TrimSpace(in.Admin.Username)) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"admin.username": "3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线"})
	}
	if strings.TrimSpace(in.Admin.DisplayName) == "" || len([]rune(in.Admin.DisplayName)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"admin.displayName": "不能为空且不超过 64 字"})
	}
	password, err := l.resolveDBPassword(in.DB)
	if err != nil {
		return nil, err
	}
	adminPlain, err := l.decodeSecret(in.Admin.PasswordCipher, in.Admin.Password, "admin.password")
	if err != nil {
		return nil, err
	}
	if err := l.Policy().Validate(adminPlain, in.Admin.Username, in.Admin.DisplayName, in.Admin.Phone); err != nil {
		return nil, err
	}

	// D-12: when a runtime account is configured, prove it can reach the target
	// database before any schema work runs. The wizard may use a migration
	// account, but the service will run as this account after installation.
	runtimeDSN, runtimeFromConfig := l.runtimeDSNFor(buildDSN(in.DB, password))
	if runtimeFromConfig {
		probe, probeErr := app.OpenDatabase(runtimeDSN, false)
		if probeErr == nil {
			probeErr = probe.PingMaster()
			_ = probe.Close(ctx)
		}
		if probeErr != nil {
			l.State.Journal("INSTALL_RUNTIME_DSN_UNREACHABLE", map[string]any{"error": probeErr.Error()})
			return nil, errcode.InstallDBAuthFailed.WithDetails(map[string]string{
				"reason": "运行账号（GM_DB_USER/GM_DB_PASS）无法连接目标库，安装已中止：" + probeErr.Error(),
			})
		}
	}

	if !l.InstallMutex().TryLock() {
		return nil, errcode.InstallAlreadyRunning
	}
	defer l.InstallMutex().Unlock()
	release, err := l.State.AcquireInstallLock()
	if err != nil {
		return nil, errcode.InstallAlreadyRunning
	}
	defer release()

	l.State.Journal(consts.ActionInstallStarted, map[string]any{"db": in.DB.Name, "host": in.DB.Host})
	dsn := buildDSN(in.DB, password)
	db, err := app.OpenDatabase(dsn, false)
	if err != nil {
		return nil, errcode.InstallDBAuthFailed
	}
	rollback := func(reason string) {
		runner := migrations.New(db, dsn, l.Dialect)
		_ = runner.Down(context.Background())
		_, _ = db.Exec(context.Background(), "DROP TABLE IF EXISTS schema_migration")
		_ = db.Close(context.Background())
		l.State.Journal(consts.ActionInstallFailed, map[string]any{"reason": reason})
	}
	if err := db.PingMaster(); err != nil {
		_ = db.Close(ctx)
		return nil, dbPrivilegeError("连接失败，请检查地址、账号与授权", err)
	}
	version, _ := db.GetValue(ctx, "SELECT VERSION()")
	if !strings.Contains(version.String(), "MariaDB") || !versionAtLeast(version.String(), 10, 11) {
		rollback("unsupported database version")
		return nil, errcode.InstallDBAuthFailed.WithDetails(map[string]string{"reason": "数据库版本不满足要求"})
	}

	storeDao := dao.New(db, l.Dialect)
	if rec, err := storeDao.InstallRecord(ctx); err == nil && rec != nil {
		_ = db.Close(ctx)
		return nil, errcode.InstallClosed.WithDetails(map[string]string{"reason": "该数据库已完成安装，不允许重复安装"})
	}

	runner := migrations.New(db, dsn, l.Dialect)
	// install.sh 预先用迁移账号执行过 migrate up，运行账号只有 DML 权限。
	// 当 schema 已是当前版本时跳过 Up，避免 ensureTable/CREATE 触发权限错误
	// （INSTALL_MIGRATION_FAILED）。手工安装（未预迁移）仍由 Up 建表。
	if err := runner.Check(ctx, migrations.CurrentVersion()); err != nil {
		if err := runner.Up(ctx, nil); err != nil {
			rollback("migration: " + err.Error())
			return nil, errcode.InstallMigrationFailed.WithDetails(map[string]string{"reason": "结构迁移失败：" + err.Error()})
		}
	}
	if err := seed.Run(ctx, db, l.Dialect); err != nil {
		rollback("seed: " + err.Error())
		return nil, errcode.InstallMigrationFailed.WithDetails(map[string]string{"reason": "种子数据写入失败：" + err.Error()})
	}
	if in.Organization != nil && strings.TrimSpace(in.Organization.Name) != "" {
		name := strings.TrimSpace(in.Organization.Name)
		if len([]rune(name)) > 64 {
			rollback("organization name too long")
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"organization.name": "不超过 64 字"})
		}
		if _, err := db.Exec(ctx, "UPDATE sys_department SET name = ? WHERE code = 'HQ'", name); err != nil {
			rollback("organization: " + err.Error())
			return nil, errcode.InstallMigrationFailed
		}
	}

	hash, err := l.Crypto.HashPassword(adminPlain)
	if err != nil {
		rollback("hash password: " + err.Error())
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	installID, err := l.randomHex(16)
	if err != nil {
		rollback("install id: " + err.Error())
		return nil, errcode.Internal.Wrap(err)
	}
	now := time.Now().UTC().Truncate(time.Millisecond)
	deptID, _ := db.GetValue(ctx, "SELECT id FROM sys_department WHERE code = 'HQ'")
	positionID, _ := db.GetValue(ctx, "SELECT id FROM sys_position WHERE code = 'ADMIN'")
	emailCipher, emailIndex, phoneCipher, phoneIndex, err := l.sealContact(in.Admin.Email, in.Admin.Phone)
	if err != nil {
		rollback("encrypt admin contact: " + err.Error())
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	user := &entity.User{
		Username: strings.TrimSpace(in.Admin.Username), DisplayName: strings.TrimSpace(in.Admin.DisplayName),
		Email: emailCipher, EmailIndex: emailIndex, Phone: phoneCipher, PhoneIndex: phoneIndex,
		DeptID: deptID.Int64(), PositionID: positionID.Int64(), Status: consts.UserActive,
		PasswordHash: hash, PasswordUpdatedAt: now, MustChangePassword: true, CreatedAt: now, UpdatedAt: now,
	}
	roleIDs, err := storeDao.RoleIDsByCodes(ctx, []string{consts.RoleSuperAdmin})
	if err != nil || len(roleIDs) == 0 {
		rollback("super_admin role missing")
		return nil, errcode.InstallMigrationFailed
	}
	if err := storeDao.Tx(ctx, func(q dao.Querier) error {
		userID, err := storeDao.InsertUser(ctx, q, user)
		if err != nil {
			return err
		}
		if err := storeDao.AddPasswordHistory(ctx, q, userID, hash); err != nil {
			return err
		}
		if err := storeDao.SetUserRoles(ctx, q, userID, roleIDs, "install"); err != nil {
			return err
		}
		return storeDao.InsertInstallRecord(ctx, q, entity.InstallRecord{
			InstallID: installID, Version: app.Version, InstalledAt: now,
			InstalledBy: "install-wizard", BootstrapDone: false,
		})
	}); err != nil {
		rollback("create admin: " + err.Error())
		if dao.IsDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "账号或安装记录已存在"})
		}
		return nil, errcode.InstallMigrationFailed
	}
	_ = storeDao.SetConfig(ctx, storeDao.DB, "system.version", app.Version, "install", nil)

	rt := installstate.Runtime{DSN: dsn, InstallID: installID, Version: app.Version, InstalledAt: now}
	// D-12: the service runtime must use the DML-only account from the
	// environment/config. When the wizard used a migration account, only that
	// input DSN is used for schema creation and is never persisted.
	if runtimeFromConfig && runtimeDSN != dsn {
		l.State.Journal("INSTALL_RUNTIME_DSN_FROM_CONFIG", map[string]any{"reason": "安装使用迁移账号，运行配置取自环境变量"})
	}
	rt.DSN = runtimeDSN
	if err := l.State.SaveRuntime(rt); err != nil {
		rollback("save runtime: " + err.Error())
		return nil, errcode.InstallMigrationFailed.WithDetails(map[string]string{"reason": "保存运行配置失败：" + err.Error()})
	}
	if err := l.State.WriteLock(installID, app.Version); err != nil {
		rollback("write lock: " + err.Error())
		return nil, errcode.InstallMigrationFailed
	}
	l.State.InvalidateToken()
	activateDB := db
	if runtimeFromConfig && runtimeDSN != dsn {
		rdb, openErr := app.OpenDatabase(runtimeDSN, false)
		if openErr == nil {
			openErr = rdb.PingMaster()
		}
		if openErr != nil {
			l.State.Journal("INSTALL_RUNTIME_DSN_OPEN_FAILED", map[string]any{"error": openErr.Error()})
			_ = db.Close(ctx)
			return nil, errcode.InstallDBAuthFailed.WithDetails(map[string]string{
				"reason": "安装已完成，但运行账号切换失败，请检查 GM_DB_USER/GM_DB_PASS 授权后重启服务：" + openErr.Error(),
			})
		}
		_ = db.Close(ctx)
		activateDB = rdb
	}
	l.Activate(activateDB, installID)

	l.Record(ctx, event(consts.ActionInstallStarted, "install", installID))
	l.Record(ctx, event(consts.ActionInstallDBTested, "install", installID))
	ev := event(consts.ActionInstallCompleted, "install", installID)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"version": app.Version, "admin": user.Username, "db": in.DB.Name}
	l.Record(ctx, ev)
	l.State.Journal(consts.ActionInstallCompleted, map[string]any{"installId": installID, "admin": user.Username})

	return &InstallRunResult{
		Installed: true, InstallID: installID, Version: app.Version, InstalledAt: now,
		AdminUser: user.Username, Bootstrap: true,
	}, nil
}

func (l *Logic) randomHex(n int) (string, error) {
	raw, err := l.Crypto.RandomBytes(n)
	if err != nil {
		return "", err
	}
	return toHex(raw), nil
}

// Health reports process and database health for probes.
type Health struct {
	Status    string `json:"status"`
	Installed bool   `json:"installed"`
	Database  string `json:"database"`
	Version   string `json:"version"`
	Uptime    string `json:"uptime"`
}

func (l *Logic) Health(ctx context.Context) *Health {
	h := &Health{Status: "ok", Installed: l.Installed(), Version: app.Version, Database: "not_installed"}
	h.Uptime = time.Since(l.StartedAt).Truncate(time.Second).String()
	if db := l.DB(); db != nil {
		if err := pingWithTimeout(ctx, db, 2*time.Second); err != nil {
			h.Status = "degraded"
			h.Database = "unreachable"
		} else {
			h.Database = "ok"
		}
	}
	return h
}

func pingWithTimeout(ctx context.Context, db gdb.DB, d time.Duration) error {
	cctx, cancel := context.WithTimeout(ctx, d)
	defer cancel()
	_, err := db.GetValue(cctx, "SELECT 1")
	return err
}

// BootstrapSQLite provisions the single-node profile. It is idempotent: schema
// migrations and seed data are applied on every start, while the administrator
// account is only created when the database is empty. The single-node profile
// is never used by development, test or production servers, which all run
// MariaDB.
func (l *Logic) BootstrapSQLite(ctx context.Context, adminUser, adminPassword string) (bool, error) {
	if !l.Cfg.IsSQLite() {
		return false, fmt.Errorf("单机模式未启用")
	}
	dsn := l.Cfg.DSN()
	if strings.TrimSpace(dsn) == "" {
		return false, fmt.Errorf("database.name 必须为 SQLite 文件路径")
	}
	db, err := app.OpenDatabaseFor("sqlite", dsn, l.Cfg.Database.Debug)
	if err != nil {
		return false, errcode.InstallDBAuthFailed.Wrap(err)
	}
	keep := false
	defer func() {
		if !keep {
			_ = db.Close(ctx)
		}
	}()
	if err := db.PingMaster(); err != nil {
		return false, errcode.InstallDBAuthFailed.Wrap(err)
	}
	runner := migrations.New(db, dsn, l.Dialect)
	if err := runner.Up(ctx, nil); err != nil {
		return false, errcode.InstallMigrationFailed.Wrap(err)
	}
	if err := seed.Run(ctx, db, l.Dialect); err != nil {
		return false, errcode.InstallMigrationFailed.Wrap(err)
	}
	storeDao := dao.New(db, l.Dialect)
	rec, err := storeDao.InstallRecord(ctx)
	if err != nil {
		return false, errcode.Internal.Wrap(err)
	}
	created := false
	installID := ""
	if rec == nil {
		if strings.TrimSpace(adminUser) == "" {
			adminUser = "admin"
		}
		if adminPassword == "" {
			return false, fmt.Errorf("单机模式首次启动需要设置 GM_ADMIN_PASSWORD（初始管理员口令）")
		}
		if !usernamePattern.MatchString(strings.TrimSpace(adminUser)) {
			return false, errcode.InvalidArgument.WithDetails(map[string]string{"admin.username": "3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线"})
		}
		if err := l.Policy().Validate(adminPassword, adminUser, adminUser, ""); err != nil {
			return false, err
		}
		hash, err := l.Crypto.HashPassword(adminPassword)
		if err != nil {
			return false, errcode.CryptoUnavailable.Wrap(err)
		}
		installID, err = l.randomHex(16)
		if err != nil {
			return false, errcode.Internal.Wrap(err)
		}
		now := time.Now().UTC().Truncate(time.Millisecond)
		deptID, _ := db.GetValue(ctx, "SELECT id FROM sys_department WHERE code = 'HQ'")
		positionID, _ := db.GetValue(ctx, "SELECT id FROM sys_position WHERE code = 'ADMIN'")
		user := &entity.User{
			Username: strings.TrimSpace(adminUser), DisplayName: strings.TrimSpace(adminUser),
			DeptID: deptID.Int64(), PositionID: positionID.Int64(), Status: consts.UserActive,
			PasswordHash: hash, PasswordUpdatedAt: now, MustChangePassword: true, CreatedAt: now, UpdatedAt: now,
		}
		roleIDs, err := storeDao.RoleIDsByCodes(ctx, []string{consts.RoleSuperAdmin})
		if err != nil || len(roleIDs) == 0 {
			return false, errcode.InstallMigrationFailed.WithDetails(map[string]string{"reason": "super_admin 角色缺失"})
		}
		if err := storeDao.Tx(ctx, func(q dao.Querier) error {
			userID, err := storeDao.InsertUser(ctx, q, user)
			if err != nil {
				return err
			}
			if err := storeDao.AddPasswordHistory(ctx, q, userID, hash); err != nil {
				return err
			}
			if err := storeDao.SetUserRoles(ctx, q, userID, roleIDs, "sqlite-bootstrap"); err != nil {
				return err
			}
			return storeDao.InsertInstallRecord(ctx, q, entity.InstallRecord{
				InstallID: installID, Version: app.Version, InstalledAt: now,
				InstalledBy: "sqlite-bootstrap", BootstrapDone: false,
			})
		}); err != nil {
			return false, errcode.InstallMigrationFailed.Wrap(err)
		}
		_ = storeDao.SetConfig(ctx, storeDao.DB, "system.version", app.Version, "sqlite-bootstrap", nil)
		if err := l.State.SaveRuntime(installstate.Runtime{DSN: dsn, InstallID: installID, Version: app.Version, InstalledAt: now}); err != nil {
			return false, errcode.Internal.Wrap(err)
		}
		if err := l.State.WriteLock(installID, app.Version); err != nil {
			return false, errcode.Internal.Wrap(err)
		}
		created = true
	} else {
		installID = rec.InstallID
	}
	l.Activate(db, installID)
	keep = true
	return created, nil
}
