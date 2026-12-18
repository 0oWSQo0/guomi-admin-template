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
	ActionUKeyBound      = "AUTH_UKEY_BOUND"
	ActionUKeyUnbound    = "AUTH_UKEY_UNBOUND"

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
	ActionAuditArchived       = "AUDIT_ARCHIVED"
	ActionAuditArchiveRead    = "AUDIT_ARCHIVE_QUERIED"

	ActionKeyCreated  = "CRYPTO_KEY_CREATED"
	ActionKeyRotated  = "CRYPTO_KEY_ROTATED"
	ActionKeyArchived = "CRYPTO_KEY_ARCHIVED"
	ActionKeyDestroy  = "CRYPTO_KEY_DESTROYED"
	ActionKeyListed   = "CRYPTO_KEY_LISTED"

	ActionCertImported = "CRYPTO_CERT_IMPORTED"
	ActionCertRevoked  = "CRYPTO_CERT_REVOKED"
	ActionCertExpiring = "CRYPTO_CERT_EXPIRING"
	ActionCryptoHealth = "CRYPTO_HEALTH_CHANGED"
	ActionCryptoDown   = "CRYPTO_DEGRADED"
	ActionCryptoBack   = "CRYPTO_RECOVERED"
)

// Permission codes for M2 security modules.
const (
	PermCryptoStatus     = "crypto:status:read"
	PermCryptoKeyList    = "crypto:key:list"
	PermCryptoKeyRotate  = "crypto:key:rotate"
	PermCryptoKeyArch    = "crypto:key:archive"
	PermCryptoKeyDestroy = "crypto:key:destroy"
	PermCertList         = "crypto:cert:list"
	PermCertCreate       = "crypto:cert:create"
	PermCertRevoke       = "crypto:cert:revoke"
	PermAuditArchive     = "audit:archive:list"
	PermAuditArchiveRead = "audit:archive:read"

	// D-08 password-service alert inbox.
	PermCryptoAlertList   = "crypto:alert:list"
	PermCryptoAlertAck    = "crypto:alert:ack"
	PermCryptoAlertClose  = "crypto:alert:close"
	PermCryptoAlertDetect = "crypto:alert:detect"
)

// Permission codes used by routes and role seeding.
const (
	PermUserList       = "system:user:list"
	PermUserCreate     = "system:user:create"
	PermUserUpdate     = "system:user:update"
	PermUserStatus     = "system:user:status"
	PermUserResetPwd   = "system:user:reset-password"
	PermUserAssignRole = "system:user:assign-role"
	PermUserSensitive  = "system:user:sensitive"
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

// Device, data policy, database and approval actions (M2-S1 contract completion).
const (
	ActionDeviceCreated = "CRYPTO_DEVICE_CREATED"
	ActionDeviceUpdated = "CRYPTO_DEVICE_UPDATED"
	ActionDeviceDeleted = "CRYPTO_DEVICE_DELETED"
	ActionDeviceTested  = "CRYPTO_DEVICE_TESTED"

	ActionDataFieldCreated = "DATA_FIELD_POLICY_CREATED"
	ActionDataFieldUpdated = "DATA_FIELD_POLICY_UPDATED"
	ActionDataFieldDeleted = "DATA_FIELD_POLICY_DELETED"
	ActionMaskRuleCreated  = "DATA_MASK_RULE_CREATED"
	ActionMaskRuleUpdated  = "DATA_MASK_RULE_UPDATED"
	ActionMaskRuleDeleted  = "DATA_MASK_RULE_DELETED"

	ActionDatabaseCreated = "DB_INSTANCE_CREATED"
	ActionDatabaseUpdated = "DB_INSTANCE_UPDATED"
	ActionDatabaseDeleted = "DB_INSTANCE_DELETED"
	ActionDatabaseTested  = "DB_INSTANCE_TESTED"

	ActionKeyGenerated  = "CRYPTO_KEY_GENERATED"
	ActionCertRenewed   = "CRYPTO_CERT_RENEWED"
	ActionArchivePolicy = "AUDIT_ARCHIVE_POLICY_UPDATED"
	ActionArchiveVerify = "AUDIT_ARCHIVE_VERIFIED"

	// D-08 crypto alert lifecycle.
	ActionCryptoAlertRaised   = "CRYPTO_ALERT_RAISED"
	ActionCryptoAlertAck      = "CRYPTO_ALERT_ACKNOWLEDGED"
	ActionCryptoAlertClosed   = "CRYPTO_ALERT_CLOSED"
	ActionCryptoAlertDetected = "CRYPTO_ALERT_DETECTED"

	// BL-023 module registry introspection.
	PermModuleView = "system:module:view"

	ActionApprovalRequested = "CRYPTO_ROTATION_REQUESTED"
	ActionApprovalApproved  = "CRYPTO_ROTATION_APPROVED"
	ActionApprovalRejected  = "CRYPTO_ROTATION_REJECTED"
)

// M2-S2 authentication, authorization, governance and compliance actions.
const (
	ActionTOTPSetup       = "AUTH_TOTP_SETUP"
	ActionTOTPBound       = "AUTH_TOTP_BOUND"
	ActionTOTPUnbound     = "AUTH_TOTP_UNBOUND"
	ActionTOTPChallenge   = "AUTH_TOTP_CHALLENGE_ISSUED"
	ActionTOTPSuccess     = "AUTH_TOTP_VERIFIED"
	ActionTOTPFailed      = "AUTH_TOTP_FAILED"
	ActionTOTPRecovery    = "AUTH_TOTP_RECOVERY_USED"
	ActionTOTPLocked      = "AUTH_TOTP_CHALLENGE_LOCKED"
	ActionTOTPPolicy      = "AUTH_TOTP_POLICY_CHANGED"
	ActionSessionsRevoked = "AUTH_SESSIONS_REVOKED_ALL"

	ActionDataScopeUpdated = "AUTHZ_DATA_SCOPE_UPDATED"
	ActionAccessDenied     = "AUTHZ_ACCESS_DENIED"

	ActionGovernanceScanned = "ACCOUNT_GOVERNANCE_SCANNED"
	ActionGovernanceHandled = "ACCOUNT_GOVERNANCE_HANDLED"

	ActionComplianceCreated   = "COMPLIANCE_ASSESSMENT_CREATED"
	ActionComplianceUpdated   = "COMPLIANCE_ITEM_UPDATED"
	ActionComplianceNAApprove = "COMPLIANCE_NA_APPROVED"
	ActionEvidenceCollected   = "COMPLIANCE_EVIDENCE_COLLECTED"
	ActionComplianceCompleted = "COMPLIANCE_ASSESSMENT_COMPLETED"
	ActionCompliancePackage   = "COMPLIANCE_PACKAGE_EXPORTED"
	ActionComplianceVerified  = "COMPLIANCE_PACKAGE_VERIFIED"
)

// Permission codes for M2-S2.
const (
	PermTOTPManage = "auth:totp:manage"
	PermTOTPPolicy = "auth:totp:policy"
	PermRevokeAll  = "auth:session:revoke-all"

	PermScopeManage   = "authz:scope:manage"
	PermScopeView     = "authz:scope:view"
	PermRelationView  = "authz:relation:view"
	PermResourceView  = "authz:resource:view"
	PermDecisionCheck = "authz:decision:check"

	PermGovernanceView   = "account:governance:view"
	PermGovernanceScan   = "account:governance:scan"
	PermGovernanceHandle = "account:governance:handle"

	PermBaselineView     = "compliance:baseline:view"
	PermAssessmentView   = "compliance:assessment:view"
	PermAssessmentCreate = "compliance:assessment:create"
	PermAssessmentUpdate = "compliance:assessment:update"
	PermAssessmentFinish = "compliance:assessment:complete"
	PermEvidenceCollect  = "compliance:evidence:collect"
	PermEvidenceExport   = "compliance:evidence:export"
	PermPackageVerify    = "compliance:package:verify"
	PermNAApprove        = "compliance:na:approve"
)

// Permission codes for M2-S1 contract completion.
const (
	PermDeviceView   = "crypto:device:view"
	PermDeviceList   = "crypto:device:list"
	PermDeviceCreate = "crypto:device:create"
	PermDeviceUpdate = "crypto:device:update"
	PermDeviceDelete = "crypto:device:delete"
	PermDeviceTest   = "crypto:device:test"

	PermDataFieldView     = "data:field:view"
	PermDataFieldList     = "data:field:list"
	PermDataFieldCreate   = "data:field:create"
	PermDataFieldUpdate   = "data:field:update"
	PermDataFieldDelete   = "data:field:delete"
	PermDataFieldValidate = "data:field:validate"
	PermDataMaskView      = "data:masking:view"
	PermDataMaskList      = "data:masking:list"
	PermDataMaskCreate    = "data:masking:create"
	PermDataMaskUpdate    = "data:masking:update"
	PermDataMaskDelete    = "data:masking:delete"
	PermDataMaskPreview   = "data:masking:preview"

	PermDatabaseView      = "system:database:view"
	PermDatabaseList      = "system:database:list"
	PermDatabaseCreate    = "system:database:create"
	PermDatabaseUpdate    = "system:database:update"
	PermDatabaseDelete    = "system:database:delete"
	PermDatabaseTest      = "system:database:test"
	PermDatabaseMigration = "system:database:migration:read"

	PermKeyGenerate         = "crypto:key:generate"
	PermKeyApprove          = "crypto:key:approve"
	PermApprovalList        = "crypto:approval:list"
	PermCertRenew           = "crypto:cert:renew"
	PermArchiveCreate       = "audit:archive:create"
	PermArchiveVerify       = "audit:archive:verify"
	PermArchivePolicyRead   = "audit:policy:read"
	PermArchivePolicyUpdate = "audit:policy:update"
)

// M2-S3 export approval, watermark, dictionary, file, layout and init wizard.
const (
	PermExportRequestView     = "export:request:view"
	PermExportRequestCreate   = "export:request:create"
	PermExportRequestApprove  = "export:request:approve"
	PermExportRequestReject   = "export:request:reject"
	PermExportRequestDownload = "export:request:download"

	PermWatermarkView   = "data:watermark:view"
	PermWatermarkUpdate = "data:watermark:update"

	PermDictView   = "system:dict:view"
	PermDictCreate = "system:dict:create"
	PermDictUpdate = "system:dict:update"
	PermDictDelete = "system:dict:delete"

	PermFileView     = "system:file:view"
	PermFileUpload   = "system:file:upload"
	PermFileDownload = "system:file:download"
	PermFileDelete   = "system:file:delete"

	PermImportCreate = "system:import:create"
	PermImportView   = "system:import:view"

	PermLayoutView   = "system:layout:view"
	PermLayoutUpdate = "system:layout:update"
	PermLayoutReset  = "system:layout:reset"

	PermBusinessInitView   = "system:business-init:view"
	PermBusinessInitUpdate = "system:business-init:update"
)

// M2-S3 audit actions.
const (
	ActionExportRequested = "DATA_EXPORT_REQUESTED"
	ActionExportApproved  = "DATA_EXPORT_APPROVED"
	ActionExportRejected  = "DATA_EXPORT_REJECTED"
	ActionExportDownload  = "DATA_EXPORT_DOWNLOADED"

	ActionWatermarkUpdated = "DATA_WATERMARK_POLICY_UPDATED"

	ActionDictCreated     = "SYS_DICTIONARY_CREATED"
	ActionDictUpdated     = "SYS_DICTIONARY_UPDATED"
	ActionDictDeleted     = "SYS_DICTIONARY_DELETED"
	ActionDictItemCreated = "SYS_DICTIONARY_ITEM_CREATED"
	ActionDictItemUpdated = "SYS_DICTIONARY_ITEM_UPDATED"
	ActionDictItemDeleted = "SYS_DICTIONARY_ITEM_DELETED"

	ActionFileUploaded   = "SYS_FILE_UPLOADED"
	ActionFileDownloaded = "SYS_FILE_DOWNLOADED"
	ActionFileDeleted    = "SYS_FILE_DELETED"

	ActionImportCompleted = "SYS_IMPORT_COMPLETED"

	ActionLayoutUpdated = "SYS_LAYOUT_UPDATED"
	ActionLayoutReset   = "SYS_LAYOUT_RESET"

	ActionBusinessInitStep = "SYS_BUSINESS_INIT_STEP"
	ActionBusinessInitDone = "SYS_BUSINESS_INIT_COMPLETED"
	ActionDemoSeeded       = "SYS_DEMO_ACCOUNTS_SEEDED"
)

// Export, watermark and business-init enumerations.
const (
	ExportStatusPending    = "pending"
	ExportStatusApproved   = "approved"
	ExportStatusRejected   = "rejected"
	ExportStatusDownloaded = "downloaded"
	ExportStatusExpired    = "expired"

	ScanStatusSkipped = "skipped"

	BusinessInitPending   = "pending"
	BusinessInitProgress  = "in_progress"
	BusinessInitCompleted = "completed"

	LayoutSourceUser   = "user"
	LayoutSourceRole   = "role"
	LayoutSourceSystem = "system"
)
