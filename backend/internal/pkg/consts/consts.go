// Package consts holds cross-cutting enumerations.
package consts

const (
	RoleSuperAdmin = "super_admin"
	RoleSysAdmin   = "sys_admin"
	RoleSecAdmin   = "sec_admin"
	RoleAudAdmin   = "aud_admin"
	RoleBizUser    = "biz_user"
)

// ThreeAdminRoles are mutually exclusive roles required by three-member separation.
var ThreeAdminRoles = []string{RoleSysAdmin, RoleSecAdmin, RoleAudAdmin}

const (
	UserActive   = "active"
	UserLocked   = "locked"
	UserDisabled = "disabled"
	UserPending  = "pending"

	StatusActive   = "active"
	StatusDisabled = "disabled"

	ResultSuccess = "success"
	ResultFailure = "failure"

	RiskLow      = "low"
	RiskMedium   = "medium"
	RiskHigh     = "high"
	RiskCritical = "critical"
)

// Audit action names form a stable contract for audit search and evidence.
const (
	ActionInstallStarted   = "INSTALL_STARTED"
	ActionInstallDBTested  = "INSTALL_DB_TESTED"
	ActionInstallCompleted = "INSTALL_COMPLETED"
	ActionInstallFailed    = "INSTALL_FAILED"
	ActionInstallTokenBad  = "INSTALL_TOKEN_REJECTED"

	ActionLoginSuccess   = "AUTH_LOGIN_SUCCESS"
	ActionLoginFailed    = "AUTH_LOGIN_FAILED"
	ActionAccountLocked  = "AUTH_ACCOUNT_LOCKED"
	ActionAccountUnlock  = "AUTH_ACCOUNT_UNLOCKED"
	ActionLogout         = "AUTH_LOGOUT"
	ActionPasswordChange = "AUTH_PASSWORD_CHANGED"
	ActionPasswordReset  = "AUTH_PASSWORD_RESET"
	ActionSessionRevoked = "AUTH_SESSION_REVOKED"
	ActionSessionExpired = "AUTH_SESSION_EXPIRED"
	ActionBootstrapDone  = "SYSTEM_BOOTSTRAP_COMPLETED"

	ActionUserCreated     = "SYS_USER_CREATED"
	ActionUserUpdated     = "SYS_USER_UPDATED"
	ActionUserStatus      = "SYS_USER_STATUS_CHANGED"
	ActionUserRoles       = "SYS_USER_ROLES_ASSIGNED"
	ActionRoleCreated     = "SYS_ROLE_CREATED"
	ActionRoleUpdated     = "SYS_ROLE_UPDATED"
	ActionRoleDeleted     = "SYS_ROLE_DELETED"
	ActionRoleGranted     = "SYS_ROLE_GRANTED"
	ActionDeptCreated     = "SYS_DEPT_CREATED"
	ActionDeptUpdated     = "SYS_DEPT_UPDATED"
	ActionDeptDeleted     = "SYS_DEPT_DELETED"
	ActionPositionCreated = "SYS_POSITION_CREATED"
	ActionPositionUpdated = "SYS_POSITION_UPDATED"
	ActionPositionDeleted = "SYS_POSITION_DELETED"
	ActionConfigUpdated   = "SYS_CONFIG_UPDATED"
	ActionLicenseImported = "SYS_LICENSE_IMPORTED"

	ActionAuditVerified       = "AUDIT_CHAIN_VERIFIED"
	ActionAuditExported       = "AUDIT_EXPORTED"
	ActionAuditAnchorVerified = "AUDIT_ANCHOR_VERIFIED"
)

// Permission codes used by routes and role seeding.
const (
	PermUserList       = "system:user:list"
	PermUserCreate     = "system:user:create"
	PermUserUpdate     = "system:user:update"
	PermUserStatus     = "system:user:status"
	PermUserResetPwd   = "system:user:reset-password"
	PermUserAssignRole = "system:user:assign-role"
	PermRoleList       = "system:role:list"
	PermRoleCreate     = "system:role:create"
	PermRoleUpdate     = "system:role:update"
	PermRoleDelete     = "system:role:delete"
	PermRoleGrant      = "system:role:grant"
	PermMenuList       = "system:menu:list"
	PermDeptList       = "system:dept:list"
	PermDeptCreate     = "system:dept:create"
	PermDeptUpdate     = "system:dept:update"
	PermDeptDelete     = "system:dept:delete"
	PermPositionList   = "system:position:list"
	PermPositionCreate = "system:position:create"
	PermPositionUpdate = "system:position:update"
	PermPositionDelete = "system:position:delete"
	PermSessionList    = "system:session:list"
	PermSessionRevoke  = "system:session:revoke"
	PermConfigRead     = "system:config:read"
	PermConfigUpdate   = "system:config:update"
	PermLicenseRead    = "system:license:read"
	PermLicenseUpdate  = "system:license:update"
	PermBootstrap      = "system:bootstrap:complete"
	PermAuditList      = "audit:event:list"
	PermAuditRead      = "audit:event:read"
	PermAuditExport    = "audit:event:export"
	PermAuditVerify    = "audit:verify"
	PermAuditAnchor    = "audit:anchor:list"
)
