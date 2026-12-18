// Package router registers the HTTP surface and the middleware chain.
package router

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/controller"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/modules"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/httpx"
)

// Route is an auditable description of one endpoint.
type Route struct {
	Method     string
	Pattern    string
	Permission string
	Public     bool
}

// Router owns the mux and the route table.
type Router struct {
	env    *app.Env
	logic  *logic.Logic
	h      *controller.Handler
	mux    *http.ServeMux
	routes []Route
}

func New(env *app.Env, l *logic.Logic) *Router {
	rt := &Router{env: env, logic: l, h: controller.New(l), mux: http.NewServeMux()}
	rt.register()
	rt.mux.Handle("/", http.HandlerFunc(rt.h.NotFound))
	return rt
}

// Routes returns the registered route table (used by contract tests and docs).
func (rt *Router) Routes() []Route { return rt.routes }

// Handler returns the fully wrapped HTTP handler.
func (rt *Router) Handler() http.Handler {
	return rt.recoverer(rt.security(rt.tracer(rt.clientMeta(rt.globalLimit(rt.mux)))))
}

func (rt *Router) public(method, pattern string, h http.HandlerFunc) {
	rt.routes = append(rt.routes, Route{Method: method, Pattern: pattern, Public: true})
	rt.mux.Handle(method+" "+pattern, h)
}

func (rt *Router) secured(method, pattern, perm string, h http.HandlerFunc) {
	rt.securedOpt(method, pattern, perm, false, h)
}

// securedPwd allows access while a password change is pending (self service).
func (rt *Router) securedPwd(method, pattern, perm string, h http.HandlerFunc) {
	rt.securedOpt(method, pattern, perm, true, h)
}

func (rt *Router) securedOpt(method, pattern, perm string, allowPwdChange bool, h http.HandlerFunc) {
	rt.routes = append(rt.routes, Route{Method: method, Pattern: pattern, Permission: perm})
	rt.mux.Handle(method+" "+pattern, rt.authenticated(perm, allowPwdChange, h))
}

// securedBusiness additionally blocks business APIs until the OPS-03 wizard is
// complete. Authentication, layout, brand and the wizard itself stay usable.
func (rt *Router) securedBusiness(method, pattern, perm string, h http.HandlerFunc) {
	rt.routes = append(rt.routes, Route{Method: method, Pattern: pattern, Permission: perm})
	rt.mux.Handle(method+" "+pattern, rt.authenticated(perm, false, rt.businessInitGate(h)))
}

// Mount registers business-module routes. Adding a module therefore requires a
// package with modules.Register in init() and no change to the core router
// (BL-023).
func (rt *Router) Mount(mods ...modules.Module) {
	for _, m := range mods {
		for _, route := range m.Routes {
			if route.Method == "" || route.Pattern == "" || route.Handler == nil {
				continue
			}
			rt.routes = append(rt.routes, Route{Method: route.Method, Pattern: route.Pattern, Permission: route.Permission})
			rt.mux.Handle(route.Method+" "+route.Pattern,
				rt.authenticated(route.Permission, false, rt.businessInitGate(route.Handler)))
		}
	}
}

func (rt *Router) businessInitGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if rt.env.Cfg.Security.BusinessInitEnforce && rt.logic.BusinessInitPending(r.Context()) {
			httpx.Error(w, r, errcode.BusinessInitRequired)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (rt *Router) register() {
	h := rt.h
	rt.public("GET", "/healthz", h.Health)
	rt.public("GET", "/api/v1/version", h.Version)
	rt.public("GET", "/api/v1/contract", h.ContractInfo)
	rt.public("GET", "/openapi.yaml", h.OpenAPISpec)
	rt.public("GET", "/install/status", h.InstallStatus)
	rt.public("POST", "/install/token/verify", h.InstallTokenVerify)
	rt.public("POST", "/install/test-db", h.InstallTestDB)
	rt.public("POST", "/install/run", h.InstallRun)
	rt.public("POST", "/api/v1/auth/login", h.Login)
	rt.public("POST", "/api/v1/auth/login/totp", h.TOTPLogin)
	rt.public("GET", "/api/v1/auth/sm2-public-key", h.SM2PublicKey)

	rt.securedPwd("POST", "/api/v1/auth/logout", "", h.Logout)
	rt.securedPwd("GET", "/api/v1/auth/me", "", h.Me)
	rt.securedPwd("POST", "/api/v1/auth/password/change", "", h.ChangePassword)
	rt.secured("GET", "/api/v1/auth/totp", consts.PermTOTPManage, h.TOTPStatus)
	rt.secured("POST", "/api/v1/auth/totp/setup", consts.PermTOTPManage, h.TOTPSetup)
	rt.secured("POST", "/api/v1/auth/totp/bind", consts.PermTOTPManage, h.TOTPBind)
	rt.secured("DELETE", "/api/v1/auth/totp", consts.PermTOTPManage, h.TOTPUnbind)
	// V1.1 UKey skeleton: routes are always published for contract stability,
	// while the logic layer returns FEATURE_DISABLED until auth.ukey.enabled
	// is explicitly turned on.
	rt.public("POST", "/api/v1/auth/ukey/challenge", h.UKeyChallenge)
	rt.public("POST", "/api/v1/auth/ukey/login", h.UKeyLogin)
	rt.secured("POST", "/api/v1/auth/ukey/bind/challenge", "", h.UKeyBindChallenge)
	rt.secured("POST", "/api/v1/auth/ukey/bind", "", h.UKeyBind)
	rt.secured("GET", "/api/v1/auth/ukey", "", h.UKeyBindings)
	rt.secured("DELETE", "/api/v1/auth/ukey/{fingerprint}", "", h.UKeyUnbind)
	rt.secured("POST", "/api/v1/auth/sessions/revoke-all", consts.PermRevokeAll, h.RevokeAllSessions)
	rt.secured("GET", "/api/v1/menus/mine", "", h.MyMenus)
	rt.secured("POST", "/api/v1/system/bootstrap/complete", consts.PermBootstrap, h.BootstrapComplete)

	rt.secured("GET", "/api/v1/menus", consts.PermMenuList, h.ListMenus)
	rt.secured("GET", "/api/v1/roles/catalog", consts.PermRoleList, h.Catalog)

	rt.secured("GET", "/api/v1/users", consts.PermUserList, h.ListUsers)
	rt.secured("POST", "/api/v1/users", consts.PermUserCreate, h.CreateUser)
	rt.secured("GET", "/api/v1/users/{id}", consts.PermUserList, h.GetUser)
	rt.secured("PUT", "/api/v1/users/{id}", consts.PermUserUpdate, h.UpdateUser)
	rt.secured("PUT", "/api/v1/users/{id}/status", consts.PermUserStatus, h.SetUserStatus)
	rt.secured("POST", "/api/v1/users/{id}/reset-password", consts.PermUserResetPwd, h.ResetPassword)
	rt.secured("PUT", "/api/v1/users/{id}/roles", consts.PermUserAssignRole, h.AssignRoles)

	rt.secured("GET", "/api/v1/roles", consts.PermRoleList, h.ListRoles)
	rt.secured("POST", "/api/v1/roles", consts.PermRoleCreate, h.CreateRole)
	rt.secured("GET", "/api/v1/roles/{id}", consts.PermRoleList, h.GetRole)
	rt.secured("PUT", "/api/v1/roles/{id}", consts.PermRoleUpdate, h.UpdateRole)
	rt.secured("DELETE", "/api/v1/roles/{id}", consts.PermRoleDelete, h.DeleteRole)
	rt.secured("PUT", "/api/v1/roles/{id}/permissions", consts.PermRoleGrant, h.SetRolePermissions)
	rt.secured("PUT", "/api/v1/roles/{id}/menus", consts.PermRoleGrant, h.SetRoleMenus)
	rt.secured("GET", "/api/v1/roles/{id}/data-scope", consts.PermScopeView, h.GetRoleDataScope)
	rt.secured("PUT", "/api/v1/roles/{id}/data-scope", consts.PermScopeManage, h.SetRoleDataScope)
	rt.secured("PUT", "/api/v1/roles/{id}/totp", consts.PermTOTPPolicy, h.SetRoleTOTP)

	rt.secured("GET", "/api/v1/authz/scopes", consts.PermScopeView, h.EffectiveDataScope)
	rt.secured("GET", "/api/v1/authz/relations", consts.PermRelationView, h.AuthorizationRelations)
	rt.secured("GET", "/api/v1/authz/resources", consts.PermResourceView, h.AuthorizationResources)
	rt.secured("GET", "/api/v1/authz/check", consts.PermDecisionCheck, h.CheckPermission)

	rt.secured("POST", "/api/v1/accounts/governance/scan", consts.PermGovernanceScan, h.ScanGovernanceAccounts)
	rt.secured("GET", "/api/v1/accounts/governance/findings", consts.PermGovernanceView, h.ListGovernanceFindings)
	rt.secured("POST", "/api/v1/accounts/governance/{id}/handle", consts.PermGovernanceHandle, h.HandleGovernanceFinding)

	rt.secured("GET", "/api/v1/compliance/baseline", consts.PermBaselineView, h.ComplianceBaseline)
	rt.secured("GET", "/api/v1/compliance/assessments", consts.PermAssessmentView, h.ListAssessments)
	rt.secured("POST", "/api/v1/compliance/assessments", consts.PermAssessmentCreate, h.CreateAssessment)
	rt.secured("GET", "/api/v1/compliance/assessments/{id}", consts.PermAssessmentView, h.GetAssessment)
	rt.secured("PUT", "/api/v1/compliance/assessments/{id}/items/{itemId}", consts.PermAssessmentUpdate, h.UpdateAssessmentItem)
	rt.secured("POST", "/api/v1/compliance/assessments/{id}/items/{itemId}/na-approve", consts.PermNAApprove, h.ApproveNA)
	rt.secured("POST", "/api/v1/compliance/assessments/{id}/collect", consts.PermEvidenceCollect, h.CollectEvidence)
	rt.secured("POST", "/api/v1/compliance/assessments/{id}/complete", consts.PermAssessmentFinish, h.CompleteAssessment)
	rt.secured("GET", "/api/v1/compliance/assessments/{id}/package", consts.PermEvidenceExport, h.ExportPackage)
	rt.secured("POST", "/api/v1/compliance/packages/verify", consts.PermPackageVerify, h.VerifyPackage)

	rt.secured("GET", "/api/v1/departments", consts.PermDeptList, h.ListDepartments)
	rt.secured("POST", "/api/v1/departments", consts.PermDeptCreate, h.CreateDepartment)
	rt.secured("PUT", "/api/v1/departments/{id}", consts.PermDeptUpdate, h.UpdateDepartment)
	rt.secured("DELETE", "/api/v1/departments/{id}", consts.PermDeptDelete, h.DeleteDepartment)

	rt.secured("GET", "/api/v1/positions", consts.PermPositionList, h.ListPositions)
	rt.secured("POST", "/api/v1/positions", consts.PermPositionCreate, h.CreatePosition)
	rt.secured("PUT", "/api/v1/positions/{id}", consts.PermPositionUpdate, h.UpdatePosition)
	rt.secured("DELETE", "/api/v1/positions/{id}", consts.PermPositionDelete, h.DeletePosition)

	rt.secured("GET", "/api/v1/sessions", consts.PermSessionList, h.ListSessions)
	rt.secured("DELETE", "/api/v1/sessions/{id}", consts.PermSessionRevoke, h.RevokeSession)

	rt.secured("GET", "/api/v1/config", consts.PermConfigRead, h.ListConfigs)
	rt.secured("PUT", "/api/v1/config/{key}", consts.PermConfigUpdate, h.UpdateConfig)

	rt.secured("GET", "/api/v1/license", consts.PermLicenseRead, h.GetLicense)
	rt.secured("POST", "/api/v1/license", consts.PermLicenseUpdate, h.ImportLicense)

	rt.secured("GET", "/api/v1/audit/events", consts.PermAuditList, h.ListAuditEvents)
	rt.secured("GET", "/api/v1/audit/events/{eventId}", consts.PermAuditRead, h.GetAuditEvent)
	rt.secured("DELETE", "/api/v1/audit/events/{eventId}", consts.PermAuditList, h.MethodNotAllowed)
	rt.secured("GET", "/api/v1/audit/export", consts.PermAuditExport, h.ExportAudit)
	rt.secured("POST", "/api/v1/audit/verify", consts.PermAuditVerify, h.VerifyAudit)
	rt.secured("GET", "/api/v1/audit/anchors", consts.PermAuditAnchor, h.AuditAnchors)
	rt.secured("GET", "/api/v1/audit/summary", consts.PermAuditAnchor, h.AuditSummary)
	rt.secured("GET", "/api/v1/audit/archives", consts.PermAuditArchive, h.ListAuditArchives)
	rt.secured("GET", "/api/v1/audit/archives/{id}/events", consts.PermAuditArchiveRead, h.QueryAuditArchive)

	rt.secured("GET", "/api/v1/crypto/status", consts.PermCryptoStatus, h.CryptoStatus)
	rt.secured("GET", "/api/v1/crypto/alerts", consts.PermCryptoAlertList, h.ListCryptoAlerts)
	rt.secured("POST", "/api/v1/crypto/alerts/detect", consts.PermCryptoAlertDetect, h.DetectCryptoAlerts)
	rt.secured("POST", "/api/v1/crypto/alerts/{id}/ack", consts.PermCryptoAlertAck, h.AcknowledgeCryptoAlert)
	rt.secured("POST", "/api/v1/crypto/alerts/{id}/close", consts.PermCryptoAlertClose, h.CloseCryptoAlert)
	rt.secured("GET", "/api/v1/crypto/keys", consts.PermCryptoKeyList, h.ListCryptoKeys)
	rt.secured("POST", "/api/v1/crypto/keys/{purpose}/rotate", consts.PermCryptoKeyRotate, h.RotateCryptoKey)
	rt.secured("POST", "/api/v1/crypto/keys/{purpose}/{version}/archive", consts.PermCryptoKeyArch, h.ArchiveCryptoKey)
	rt.secured("POST", "/api/v1/crypto/keys/{purpose}/{version}/destroy", consts.PermCryptoKeyDestroy, h.DestroyCryptoKey)
	rt.secured("GET", "/api/v1/crypto/certificates", consts.PermCertList, h.ListCertificates)
	rt.secured("GET", "/api/v1/crypto/certificates/expiring", consts.PermCertList, h.ListExpiringCertificates)
	rt.secured("POST", "/api/v1/crypto/certificates", consts.PermCertCreate, h.ImportCertificate)
	rt.secured("POST", "/api/v1/crypto/certificates/{id}/revoke", consts.PermCertRevoke, h.RevokeCertificate)
	rt.secured("POST", "/api/v1/crypto/certificates/{id}/renew", consts.PermCertRenew, h.RenewCertificate)

	rt.secured("GET", "/api/v1/crypto/devices", consts.PermDeviceView, h.ListCryptoDevices)
	rt.secured("GET", "/api/v1/crypto/devices/{id}", consts.PermDeviceView, h.GetCryptoDevice)
	rt.secured("POST", "/api/v1/crypto/devices", consts.PermDeviceCreate, h.CreateCryptoDevice)
	rt.secured("PUT", "/api/v1/crypto/devices/{id}", consts.PermDeviceUpdate, h.UpdateCryptoDevice)
	rt.secured("DELETE", "/api/v1/crypto/devices/{id}", consts.PermDeviceDelete, h.DeleteCryptoDevice)
	rt.secured("POST", "/api/v1/crypto/devices/{id}/test", consts.PermDeviceTest, h.TestCryptoDevice)

	rt.secured("POST", "/api/v1/crypto/keys", consts.PermKeyGenerate, h.GenerateCryptoKey)
	rt.secured("GET", "/api/v1/crypto/key-rotations", consts.PermApprovalList, h.ListKeyRotations)
	rt.secured("POST", "/api/v1/crypto/key-rotations", consts.PermCryptoKeyRotate, h.RequestKeyRotation)
	rt.secured("POST", "/api/v1/crypto/key-rotations/{id}/approve", consts.PermKeyApprove, h.ApproveKeyRotation)
	rt.secured("POST", "/api/v1/crypto/key-rotations/{id}/reject", consts.PermKeyApprove, h.RejectKeyRotation)

	rt.secured("GET", "/api/v1/data/fields", consts.PermDataFieldView, h.ListDataFields)
	rt.secured("POST", "/api/v1/data/fields", consts.PermDataFieldCreate, h.CreateDataField)
	rt.secured("PUT", "/api/v1/data/fields/{id}", consts.PermDataFieldUpdate, h.UpdateDataField)
	rt.secured("DELETE", "/api/v1/data/fields/{id}", consts.PermDataFieldDelete, h.DeleteDataField)
	rt.secured("POST", "/api/v1/data/fields/validate", consts.PermDataFieldValidate, h.ValidateDataField)
	rt.secured("GET", "/api/v1/data/masking-rules", consts.PermDataMaskView, h.ListMaskingRules)
	rt.secured("POST", "/api/v1/data/masking-rules", consts.PermDataMaskCreate, h.CreateMaskingRule)
	rt.secured("PUT", "/api/v1/data/masking-rules/{id}", consts.PermDataMaskUpdate, h.UpdateMaskingRule)
	rt.secured("DELETE", "/api/v1/data/masking-rules/{id}", consts.PermDataMaskDelete, h.DeleteMaskingRule)
	rt.secured("POST", "/api/v1/data/masking-rules/preview", consts.PermDataMaskPreview, h.PreviewMaskingRule)

	rt.secured("GET", "/api/v1/databases", consts.PermDatabaseView, h.ListDatabases)
	rt.secured("GET", "/api/v1/databases/{id}", consts.PermDatabaseView, h.GetDatabase)
	rt.secured("POST", "/api/v1/databases", consts.PermDatabaseCreate, h.CreateDatabase)
	rt.secured("PUT", "/api/v1/databases/{id}", consts.PermDatabaseUpdate, h.UpdateDatabase)
	rt.secured("DELETE", "/api/v1/databases/{id}", consts.PermDatabaseDelete, h.DeleteDatabase)
	rt.secured("POST", "/api/v1/databases/{id}/test", consts.PermDatabaseTest, h.TestDatabase)
	rt.secured("GET", "/api/v1/databases/{id}/migrations", consts.PermDatabaseMigration, h.DatabaseMigrations)

	rt.secured("GET", "/api/v1/audit/archive-policy", consts.PermArchivePolicyRead, h.GetArchivePolicy)
	rt.secured("PUT", "/api/v1/audit/archive-policy", consts.PermArchivePolicyUpdate, h.UpdateArchivePolicy)
	rt.secured("POST", "/api/v1/audit/archives", consts.PermArchiveCreate, h.CreateAuditArchive)
	rt.secured("POST", "/api/v1/audit/archives/{id}/verify", consts.PermArchiveVerify, h.VerifyAuditArchive)

	// M2-S3 export approval, watermark, dictionary, file, import/export (gated by OPS-03).
	rt.secured("GET", "/api/v1/exports/templates", consts.PermExportRequestCreate, h.ExportTemplates)
	rt.securedBusiness("POST", "/api/v1/exports", consts.PermExportRequestCreate, h.CreateExport)
	rt.securedBusiness("GET", "/api/v1/exports", consts.PermExportRequestView, h.ListExports)
	rt.securedBusiness("POST", "/api/v1/export-requests", consts.PermExportRequestCreate, h.CreateExportRequest)
	rt.securedBusiness("GET", "/api/v1/export-requests", consts.PermExportRequestView, h.ListExportRequests)
	rt.securedBusiness("GET", "/api/v1/export-requests/{id}", consts.PermExportRequestView, h.GetExportRequest)
	rt.securedBusiness("POST", "/api/v1/export-requests/{id}/approve", consts.PermExportRequestApprove, h.ApproveExportRequest)
	rt.securedBusiness("POST", "/api/v1/export-requests/{id}/reject", consts.PermExportRequestReject, h.RejectExportRequest)
	rt.securedBusiness("GET", "/api/v1/export-requests/{id}/download", consts.PermExportRequestDownload, h.DownloadExportRequest)

	rt.secured("GET", "/api/v1/watermark-policy", consts.PermWatermarkView, h.ListWatermarkPolicies)
	rt.secured("PUT", "/api/v1/watermark-policy/{code}", consts.PermWatermarkUpdate, h.UpdateWatermarkPolicy)
	rt.securedPwd("GET", "/api/v1/watermark/effective", "", h.EffectiveWatermark)

	rt.securedBusiness("GET", "/api/v1/dictionaries", consts.PermDictView, h.ListDictionaries)
	rt.securedBusiness("POST", "/api/v1/dictionaries", consts.PermDictCreate, h.CreateDictionary)
	rt.securedBusiness("GET", "/api/v1/dictionaries/{id}", consts.PermDictView, h.GetDictionary)
	rt.securedBusiness("PUT", "/api/v1/dictionaries/{id}", consts.PermDictUpdate, h.UpdateDictionary)
	rt.securedBusiness("DELETE", "/api/v1/dictionaries/{id}", consts.PermDictDelete, h.DeleteDictionary)
	rt.securedBusiness("GET", "/api/v1/dictionaries/{id}/items", consts.PermDictView, h.ListDictionaryItems)
	rt.securedBusiness("POST", "/api/v1/dictionaries/{id}/items", consts.PermDictCreate, h.CreateDictionaryItem)
	rt.securedBusiness("PUT", "/api/v1/dictionaries/{id}/items/{itemId}", consts.PermDictUpdate, h.UpdateDictionaryItem)
	rt.securedBusiness("DELETE", "/api/v1/dictionaries/{id}/items/{itemId}", consts.PermDictDelete, h.DeleteDictionaryItem)

	rt.securedBusiness("POST", "/api/v1/files", consts.PermFileUpload, h.UploadFile)
	rt.securedBusiness("GET", "/api/v1/files", consts.PermFileView, h.ListFiles)
	rt.securedBusiness("GET", "/api/v1/files/{id}", consts.PermFileView, h.GetFile)
	rt.securedBusiness("GET", "/api/v1/files/{id}/download", consts.PermFileDownload, h.DownloadFile)
	rt.securedBusiness("DELETE", "/api/v1/files/{id}", consts.PermFileDelete, h.DeleteFile)

	rt.securedBusiness("POST", "/api/v1/imports", consts.PermImportCreate, h.CreateImport)
	rt.securedBusiness("GET", "/api/v1/imports", consts.PermImportView, h.ListImports)
	rt.securedBusiness("GET", "/api/v1/imports/{id}", consts.PermImportView, h.GetImport)
	rt.securedBusiness("GET", "/api/v1/imports/{id}/errors", consts.PermImportView, h.ListImportErrors)

	// M2-S3 layout delivery, brand and business initialisation (P-09/P-08/OPS-03).
	rt.securedPwd("GET", "/api/v1/layout/bootstrap", "", h.LayoutBootstrap)
	rt.securedPwd("PUT", "/api/v1/layout/me", "", h.UpdateMyLayout)
	rt.securedPwd("DELETE", "/api/v1/layout/me", "", h.ResetMyLayout)
	rt.secured("GET", "/api/v1/roles/{id}/layout", consts.PermLayoutView, h.GetRoleLayout)
	rt.secured("PUT", "/api/v1/roles/{id}/layout", consts.PermLayoutUpdate, h.SetRoleLayout)
	rt.secured("POST", "/api/v1/roles/{id}/layout/reset", consts.PermLayoutReset, h.ResetRoleLayout)
	rt.secured("DELETE", "/api/v1/users/{id}/layout", consts.PermLayoutReset, h.ForceResetUserLayout)
	rt.public("GET", "/api/v1/brand", h.Brand)
	rt.secured("GET", "/api/v1/business-init", consts.PermBusinessInitView, h.GetBusinessInit)
	rt.secured("PUT", "/api/v1/business-init/steps/{key}", consts.PermBusinessInitUpdate, h.UpdateBusinessInitStep)
	rt.secured("POST", "/api/v1/business-init/complete", consts.PermBusinessInitUpdate, h.CompleteBusinessInit)

	// BL-023: the module registry is introspectable so a new module is added by
	// registering it, never by editing the core router.
	rt.secured("GET", "/api/v1/modules", consts.PermModuleView, h.ListModules)
	rt.secured("GET", "/api/v1/modules/routes", consts.PermModuleView, h.ListModuleRoutes)
}

// authenticated enforces installation, session validity, password-change
// gating and the permission code.
func (rt *Router) authenticated(perm string, allowPwdChange bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !rt.env.Installed() {
			httpx.Error(w, r, errcode.InstallRequired)
			return
		}
		token := extractToken(r)
		p, err := rt.logic.Authenticate(r.Context(), token)
		if err != nil {
			httpx.Error(w, r, err)
			return
		}
		ctx := authctx.WithPrincipal(r.Context(), p)
		r = r.WithContext(ctx)
		if !p.DeptActive && !isSelfService(r) {
			httpx.Error(w, r, errcode.AccountOrgInactive)
			return
		}
		if p.MustChange || p.PwdExpired {
			if !allowPwdChange {
				if p.MustChange {
					httpx.Error(w, r, errcode.PasswordChangeRequired)
				} else {
					httpx.Error(w, r, errcode.PasswordExpired)
				}
				return
			}
		}
		if p.MustEnrollTOTP && !isTOTPEnrollmentAllowed(r) {
			httpx.Error(w, r, errcode.TOTPEnrollmentRequired)
			return
		}
		// Audit fail-closed: when the append-only trail cannot be written, no
		// further mutation is accepted until auditing recovers. Logout and the
		// read-only self-service endpoints stay reachable.
		if rt.env.AuditDegraded() && isMutating(r) && r.URL.Path != "/api/v1/auth/logout" {
			httpx.Error(w, r, errcode.AuditUnavailable)
			return
		}
		if perm != "" && !p.Has(perm) {
			httpx.Error(w, r, errcode.PermissionDenied.WithDetails(map[string]string{"required": perm}))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func isSelfService(r *http.Request) bool {
	switch r.URL.Path {
	case "/api/v1/auth/me", "/api/v1/auth/logout", "/api/v1/auth/password/change":
		return true
	}
	return false
}

// isMutating reports whether the request changes state and therefore needs a
// working audit trail.
func isMutating(r *http.Request) bool {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return false
	}
	return true
}

// isTOTPEnrollmentAllowed keeps a session usable only for binding the factor,
// changing the password and logging out until enrollment completes.
func isTOTPEnrollmentAllowed(r *http.Request) bool {
	switch r.URL.Path {
	case "/api/v1/auth/me", "/api/v1/auth/logout", "/api/v1/auth/password/change",
		"/api/v1/auth/totp", "/api/v1/auth/totp/setup", "/api/v1/auth/totp/bind",
		"/api/v1/menus/mine", "/api/v1/layout/bootstrap", "/api/v1/layout/me",
		"/api/v1/watermark/effective", "/api/v1/brand":
		return true
	}
	return false
}

func extractToken(r *http.Request) string {
	if header := r.Header.Get("Authorization"); header != "" {
		parts := strings.SplitN(header, " ", 2)
		if len(parts) == 2 && strings.EqualFold(parts[0], "Bearer") {
			return strings.TrimSpace(parts[1])
		}
	}
	if cookie, err := r.Cookie(logic.SessionCookie); err == nil {
		return cookie.Value
	}
	return ""
}

var tracePattern = regexp.MustCompile(`^[A-Za-z0-9._-]{8,64}$`)

// tracer assigns or propagates a request trace id.
func (rt *Router) tracer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		traceID := r.Header.Get("X-Request-Id")
		if !tracePattern.MatchString(traceID) {
			buf := make([]byte, 8)
			_, _ = rand.Read(buf)
			traceID = hex.EncodeToString(buf)
		}
		w.Header().Set("X-Request-Id", traceID)
		next.ServeHTTP(w, r.WithContext(authctx.WithTraceID(r.Context(), traceID)))
	})
}

// clientMeta records the caller address and user agent for auditing.
func (rt *Router) clientMeta(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := controller.ClientIP(r, rt.env.Cfg)
		ua := r.UserAgent()
		if len(ua) > 256 {
			ua = ua[:256]
		}
		ctx := authctx.WithClient(r.Context(), authctx.ClientMeta{IP: ip, UserAgent: ua})
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// security sets conservative headers on every response.
func (rt *Router) security(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		next.ServeHTTP(w, r)
	})
}

// globalLimit shields the process from request floods per source address.
func (rt *Router) globalLimit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		meta, _ := authctx.ClientFrom(r.Context())
		if ok, wait := rt.env.Limiter.Allow("http:"+meta.IP, 600, 120); !ok {
			w.Header().Set("Retry-After", "1")
			httpx.Error(w, r, errcode.TooManyRequests.WithDetails(map[string]any{"retryAfterSeconds": int(wait.Seconds()) + 1}))
			return
		}
		next.ServeHTTP(w, r)
	})
}

// recoverer converts panics into a JSON 500 without leaking internals.
func (rt *Router) recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				slog.Error("panic recovered", "err", rec, "path", r.URL.Path, "traceId", authctx.TraceIDFrom(r.Context()))
				httpx.Error(w, r, errcode.Internal)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// ShutdownContext returns a context bounded by the write timeout.
func ShutdownContext(parent context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(parent, 15*time.Second)
}
