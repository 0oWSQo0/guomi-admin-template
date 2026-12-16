// Package entity contains database row models. These structures are used by
// the dao layer and never returned directly to clients.
package entity

import "time"

type Department struct {
	ID        int64     `json:"id" orm:"id"`
	ParentID  int64     `json:"parentId" orm:"parent_id"`
	Name      string    `json:"name" orm:"name"`
	Code      string    `json:"code" orm:"code"`
	Path      string    `json:"path" orm:"path"`
	Leader    string    `json:"leader" orm:"leader"`
	Sort      int       `json:"sort" orm:"sort"`
	Status    string    `json:"status" orm:"status"`
	CreatedAt time.Time `json:"createdAt" orm:"created_at"`
	UpdatedAt time.Time `json:"updatedAt" orm:"updated_at"`
}

type Position struct {
	ID        int64     `json:"id" orm:"id"`
	DeptID    int64     `json:"deptId" orm:"dept_id"`
	Name      string    `json:"name" orm:"name"`
	Code      string    `json:"code" orm:"code"`
	Sort      int       `json:"sort" orm:"sort"`
	Status    string    `json:"status" orm:"status"`
	CreatedAt time.Time `json:"createdAt" orm:"created_at"`
	UpdatedAt time.Time `json:"updatedAt" orm:"updated_at"`
}

type User struct {
	ID                 int64      `json:"id" orm:"id"`
	Username           string     `json:"username" orm:"username"`
	DisplayName        string     `json:"displayName" orm:"display_name"`
	Email              string     `json:"email" orm:"email"`
	EmailIndex         string     `json:"-" orm:"email_index"`
	Phone              string     `json:"phone" orm:"phone"`
	PhoneIndex         string     `json:"-" orm:"phone_index"`
	DeptID             int64      `json:"deptId" orm:"dept_id"`
	PositionID         int64      `json:"positionId" orm:"position_id"`
	Status             string     `json:"status" orm:"status"`
	PasswordHash       string     `json:"-" orm:"password_hash"`
	PasswordUpdatedAt  time.Time  `json:"passwordUpdatedAt" orm:"password_updated_at"`
	MustChangePassword bool       `json:"mustChangePassword" orm:"must_change_password"`
	FailedCount        int        `json:"failedCount" orm:"failed_count"`
	LockedUntil        *time.Time `json:"lockedUntil" orm:"locked_until"`
	LastLoginAt        *time.Time `json:"lastLoginAt" orm:"last_login_at"`
	LastLoginIP        string     `json:"lastLoginIp" orm:"last_login_ip"`
	CreatedAt          time.Time  `json:"createdAt" orm:"created_at"`
	UpdatedAt          time.Time  `json:"updatedAt" orm:"updated_at"`
}

type Role struct {
	ID           int64     `json:"id" orm:"id"`
	ParentID     int64     `json:"parentId" orm:"parent_id"`
	Code         string    `json:"code" orm:"code"`
	Name         string    `json:"name" orm:"name"`
	Description  string    `json:"description" orm:"description"`
	Builtin      bool      `json:"builtin" orm:"builtin"`
	Status       string    `json:"status" orm:"status"`
	TOTPRequired bool      `json:"totpRequired" orm:"totp_required"`
	CreatedAt    time.Time `json:"createdAt" orm:"created_at"`
	UpdatedAt    time.Time `json:"updatedAt" orm:"updated_at"`
}

type Permission struct {
	ID          int64  `json:"id" orm:"id"`
	Code        string `json:"code" orm:"code"`
	Name        string `json:"name" orm:"name"`
	Module      string `json:"module" orm:"module"`
	Type        string `json:"type" orm:"type"`
	Description string `json:"description" orm:"description"`
}

type Menu struct {
	ID        int64     `json:"id" orm:"id"`
	ParentID  int64     `json:"parentId" orm:"parent_id"`
	Code      string    `json:"code" orm:"code"`
	Name      string    `json:"name" orm:"name"`
	Path      string    `json:"path" orm:"path"`
	Component string    `json:"component" orm:"component"`
	Icon      string    `json:"icon" orm:"icon"`
	Type      string    `json:"type" orm:"type"`
	Sort      int       `json:"sort" orm:"sort"`
	Visible   bool      `json:"visible" orm:"visible"`
	Status    string    `json:"status" orm:"status"`
	Module    string    `json:"module" orm:"module"`
	CreatedAt time.Time `json:"createdAt" orm:"created_at"`
}

type Session struct {
	ID           int64      `json:"id" orm:"id"`
	UserID       int64      `json:"userId" orm:"user_id"`
	TokenHash    string     `json:"-" orm:"token_hash"`
	IP           string     `json:"ip" orm:"ip"`
	UserAgent    string     `json:"userAgent" orm:"user_agent"`
	CreatedAt    time.Time  `json:"createdAt" orm:"created_at"`
	LastSeenAt   time.Time  `json:"lastSeenAt" orm:"last_seen_at"`
	ExpiresAt    time.Time  `json:"expiresAt" orm:"expires_at"`
	RevokedAt    *time.Time `json:"revokedAt" orm:"revoked_at"`
	RevokeReason string     `json:"revokeReason" orm:"revoke_reason"`
}

type AuditEvent struct {
	Seq        int64     `json:"seq" orm:"seq"`
	EventID    string    `json:"eventId" orm:"event_id"`
	OccurredAt time.Time `json:"occurredAt" orm:"occurred_at"`
	ActorID    int64     `json:"actorId" orm:"actor_id"`
	ActorName  string    `json:"actorName" orm:"actor_name"`
	ActorRoles string    `json:"actorRoles" orm:"actor_roles"`
	Action     string    `json:"action" orm:"action"`
	TargetType string    `json:"targetType" orm:"target_type"`
	TargetID   string    `json:"targetId" orm:"target_id"`
	Result     string    `json:"result" orm:"result"`
	IP         string    `json:"ip" orm:"ip"`
	UserAgent  string    `json:"userAgent" orm:"user_agent"`
	TraceID    string    `json:"traceId" orm:"trace_id"`
	RiskLevel  string    `json:"riskLevel" orm:"risk_level"`
	Detail     string    `json:"detail" orm:"detail"`
	PrevHash   string    `json:"prevHash" orm:"prev_hash"`
	Hash       string    `json:"hash" orm:"hash"`
}

type AuditAnchor struct {
	ID        int64     `json:"id" orm:"id"`
	BatchNo   int64     `json:"batchNo" orm:"batch_no"`
	StartSeq  int64     `json:"startSeq" orm:"start_seq"`
	EndSeq    int64     `json:"endSeq" orm:"end_seq"`
	ChainHash string    `json:"chainHash" orm:"chain_hash"`
	Signature string    `json:"signature" orm:"signature"`
	PublicKey string    `json:"publicKey" orm:"public_key"`
	Algorithm string    `json:"algorithm" orm:"algorithm"`
	CreatedAt time.Time `json:"createdAt" orm:"created_at"`
}

type Config struct {
	Key         string    `json:"key" orm:"config_key"`
	Value       string    `json:"value" orm:"config_value"`
	Description string    `json:"description" orm:"description"`
	UpdatedBy   string    `json:"updatedBy" orm:"updated_by"`
	UpdatedAt   time.Time `json:"updatedAt" orm:"updated_at"`
}

type InstallRecord struct {
	InstallID     string    `json:"installId" orm:"install_id"`
	Version       string    `json:"version" orm:"version"`
	InstalledAt   time.Time `json:"installedAt" orm:"installed_at"`
	InstalledBy   string    `json:"installedBy" orm:"installed_by"`
	BootstrapDone bool      `json:"bootstrapDone" orm:"bootstrap_done"`
}

type License struct {
	ID          int64      `json:"id" orm:"id"`
	LicenseType string     `json:"licenseType" orm:"license_type"`
	LicensedTo  string     `json:"licensedTo" orm:"licensed_to"`
	MaxUsers    int        `json:"maxUsers" orm:"max_users"`
	ExpiresAt   *time.Time `json:"expiresAt" orm:"expires_at"`
	LicenseKey  string     `json:"-" orm:"license_key"`
	ImportedBy  string     `json:"importedBy" orm:"imported_by"`
	ImportedAt  time.Time  `json:"importedAt" orm:"imported_at"`
}

type Migration struct {
	Version   string    `json:"version" orm:"version"`
	Name      string    `json:"name" orm:"name"`
	Checksum  string    `json:"checksum" orm:"checksum"`
	AppliedAt time.Time `json:"appliedAt" orm:"applied_at"`
}

// CryptoKey mirrors key metadata only; key material never enters the database.
type CryptoKey struct {
	Purpose     string     `json:"purpose" orm:"purpose"`
	Version     int        `json:"version" orm:"version"`
	Algorithm   string     `json:"algorithm" orm:"algorithm"`
	Provider    string     `json:"provider" orm:"provider"`
	Status      string     `json:"status" orm:"status"`
	PublicKey   string     `json:"publicKey" orm:"public_key"`
	CreatedAt   time.Time  `json:"createdAt" orm:"created_at"`
	RotatedAt   *time.Time `json:"rotatedAt" orm:"rotated_at"`
	ArchivedAt  *time.Time `json:"archivedAt" orm:"archived_at"`
	DestroyedAt *time.Time `json:"destroyedAt" orm:"destroyed_at"`
}

// Certificate is the persisted metadata of a signing or encryption certificate.
// The private key is wrapped by the password service when supplied and is never
// returned by any API.
type Certificate struct {
	ID                int64      `json:"id" orm:"id"`
	Name              string     `json:"name" orm:"name"`
	Usage             string     `json:"usage" orm:"usage_type"`
	Subject           string     `json:"subject" orm:"subject_dn"`
	Issuer            string     `json:"issuer" orm:"issuer_dn"`
	SerialNumber      string     `json:"serialNumber" orm:"serial_number"`
	Fingerprint       string     `json:"fingerprint" orm:"fingerprint"`
	Algorithm         string     `json:"algorithm" orm:"algorithm"`
	NotBefore         time.Time  `json:"notBefore" orm:"not_before"`
	NotAfter          time.Time  `json:"notAfter" orm:"not_after"`
	CertPEM           string     `json:"-" orm:"cert_pem"`
	ChainPEM          string     `json:"-" orm:"chain_pem"`
	PrivateKeyWrapped string     `json:"-" orm:"private_key_wrapped"`
	Source            string     `json:"source" orm:"source"`
	Status            string     `json:"status" orm:"status"`
	WarnedAt          *time.Time `json:"warnedAt" orm:"warned_at"`
	ImportedBy        string     `json:"importedBy" orm:"imported_by"`
	ImportedAt        time.Time  `json:"importedAt" orm:"imported_at"`
	RevokedAt         *time.Time `json:"revokedAt" orm:"revoked_at"`
	RevokeReason      string     `json:"revokeReason" orm:"revoke_reason"`
}

// CryptoAlert is one password-service alert (device, certificate or key).
type CryptoAlert struct {
	ID             int64      `json:"id" orm:"id"`
	Type           string     `json:"type" orm:"alert_type"`
	Severity       string     `json:"severity" orm:"severity"`
	Title          string     `json:"title" orm:"title"`
	Message        string     `json:"message" orm:"message"`
	SourceType     string     `json:"sourceType" orm:"source_type"`
	SourceID       int64      `json:"sourceId" orm:"source_id"`
	SourceName     string     `json:"sourceName" orm:"source_name"`
	Status         string     `json:"status" orm:"status"`
	OccurredAt     time.Time  `json:"occurredAt" orm:"occurred_at"`
	AcknowledgedBy string     `json:"acknowledgedBy,omitempty" orm:"acknowledged_by"`
	AcknowledgedAt *time.Time `json:"acknowledgedAt,omitempty" orm:"acknowledged_at"`
	ClosedBy       string     `json:"closedBy,omitempty" orm:"closed_by"`
	ClosedAt       *time.Time `json:"closedAt,omitempty" orm:"closed_at"`
	CreatedAt      time.Time  `json:"createdAt" orm:"created_at"`
	UpdatedAt      time.Time  `json:"updatedAt" orm:"updated_at"`
}

// AuditArchive is a sealed, immutable segment of the audit chain.
type AuditArchive struct {
	ID          int64     `json:"id" orm:"id"`
	StartSeq    int64     `json:"startSeq" orm:"start_seq"`
	EndSeq      int64     `json:"endSeq" orm:"end_seq"`
	EventCount  int64     `json:"eventCount" orm:"event_count"`
	PeriodStart time.Time `json:"periodStart" orm:"period_start"`
	PeriodEnd   time.Time `json:"periodEnd" orm:"period_end"`
	FilePath    string    `json:"filePath" orm:"file_path"`
	FileHash    string    `json:"fileHash" orm:"file_hash"`
	ChainHash   string    `json:"chainHash" orm:"chain_hash"`
	CreatedBy   string    `json:"createdBy" orm:"created_by"`
	CreatedAt   time.Time `json:"createdAt" orm:"created_at"`
}

// CryptoDevice is a registered hardware security device. Credentials are never
// stored; only connection metadata and quotas are persisted.
type CryptoDevice struct {
	ID                 int64      `json:"id" orm:"id"`
	Name               string     `json:"name" orm:"name"`
	Vendor             string     `json:"vendor" orm:"vendor"`
	Model              string     `json:"model" orm:"model"`
	Protocol           string     `json:"protocol" orm:"protocol"`
	Endpoint           string     `json:"endpoint" orm:"endpoint"`
	SlotID             string     `json:"slotId" orm:"slot_id"`
	Enabled            bool       `json:"enabled" orm:"enabled"`
	PoolSize           int        `json:"poolSize" orm:"pool_size"`
	TimeoutMs          int        `json:"timeoutMs" orm:"timeout_ms"`
	Retry              int        `json:"retry" orm:"retry"`
	SessionsMax        int        `json:"sessionsMax" orm:"sessions_max"`
	KeysMax            int        `json:"keysMax" orm:"keys_max"`
	Firmware           string     `json:"firmware" orm:"firmware"`
	Driver             string     `json:"driver" orm:"driver"`
	SDK                string     `json:"sdk" orm:"sdk"`
	ClusterMode        string     `json:"clusterMode" orm:"cluster_mode"`
	Status             string     `json:"status" orm:"status"`
	LastHeartbeatAt    *time.Time `json:"lastHeartbeatAt" orm:"last_heartbeat_at"`
	LatencyMs          int        `json:"latencyMs" orm:"latency_ms"`
	ConsecutiveFailure int        `json:"consecutiveFailures" orm:"consecutive_failures"`
	HealthMessage      string     `json:"healthMessage" orm:"health_message"`
	CreatedAt          time.Time  `json:"createdAt" orm:"created_at"`
	UpdatedAt          time.Time  `json:"updatedAt" orm:"updated_at"`
}

// CryptoDeviceNode is one node of a device cluster.
type CryptoDeviceNode struct {
	ID              int64      `json:"id" orm:"id"`
	DeviceID        int64      `json:"deviceId" orm:"device_id"`
	NodeID          string     `json:"nodeId" orm:"node_id"`
	Name            string     `json:"name" orm:"name"`
	Role            string     `json:"role" orm:"role"`
	Status          string     `json:"status" orm:"status"`
	Endpoint        string     `json:"endpoint" orm:"endpoint"`
	LastHeartbeatAt *time.Time `json:"lastHeartbeatAt" orm:"last_heartbeat_at"`
}

// CryptoApproval is a dual-control request for a high-risk key operation.
type CryptoApproval struct {
	ID            int64      `json:"id" orm:"id"`
	Operation     string     `json:"operation" orm:"operation"`
	Purpose       string     `json:"purpose" orm:"purpose"`
	TargetVersion *int       `json:"targetVersion" orm:"target_version"`
	Reason        string     `json:"reason" orm:"reason"`
	Status        string     `json:"status" orm:"status"`
	RequestedBy   string     `json:"requestedBy" orm:"requested_by"`
	RequestedAt   time.Time  `json:"requestedAt" orm:"requested_at"`
	ReviewedBy    string     `json:"reviewedBy" orm:"reviewed_by"`
	ReviewedAt    *time.Time `json:"reviewedAt" orm:"reviewed_at"`
	ReviewComment string     `json:"reviewComment" orm:"review_comment"`
	ResultVersion *int       `json:"resultVersion" orm:"result_version"`
	CreatedAt     time.Time  `json:"createdAt" orm:"created_at"`
	UpdatedAt     time.Time  `json:"updatedAt" orm:"updated_at"`
}

// DataFieldPolicy declares how a sensitive column is encrypted and masked.
type DataFieldPolicy struct {
	ID            int64     `json:"id" orm:"id"`
	TableName     string    `json:"tableName" orm:"table_name"`
	ColumnName    string    `json:"columnName" orm:"column_name"`
	Label         string    `json:"label" orm:"label"`
	Level         string    `json:"level" orm:"level"`
	Encrypted     bool      `json:"encrypted" orm:"encrypted"`
	Algorithm     string    `json:"algorithm" orm:"algorithm"`
	KeyAlias      string    `json:"keyAlias" orm:"key_alias"`
	KeyVersion    int       `json:"keyVersion" orm:"key_version"`
	BlindIndex    bool      `json:"blindIndex" orm:"blind_index"`
	IndexKeyAlias string    `json:"indexKeyAlias" orm:"index_key_alias"`
	MaskRuleID    *int64    `json:"maskRuleId" orm:"mask_rule_id"`
	MaskingMode   string    `json:"maskingMode" orm:"masking_mode"`
	Status        string    `json:"status" orm:"status"`
	UpdatedBy     string    `json:"updatedBy" orm:"updated_by"`
	CreatedAt     time.Time `json:"createdAt" orm:"created_at"`
	UpdatedAt     time.Time `json:"updatedAt" orm:"updated_at"`
}

// DataMaskingRule is a configurable desensitisation rule.
type DataMaskingRule struct {
	ID             int64     `json:"id" orm:"id"`
	Name           string    `json:"name" orm:"name"`
	Target         string    `json:"target" orm:"target"`
	Pattern        string    `json:"pattern" orm:"pattern"`
	MaskExpr       string    `json:"maskExpr" orm:"mask_expr"`
	ExampleBefore  string    `json:"exampleBefore" orm:"example_before"`
	ExampleAfter   string    `json:"exampleAfter" orm:"example_after"`
	AppliesToRoles string    `json:"-" orm:"applies_to_roles"`
	Mode           string    `json:"mode" orm:"mode"`
	Builtin        bool      `json:"builtin" orm:"builtin"`
	Enabled        bool      `json:"enabled" orm:"enabled"`
	UpdatedBy      string    `json:"updatedBy" orm:"updated_by"`
	CreatedAt      time.Time `json:"createdAt" orm:"created_at"`
	UpdatedAt      time.Time `json:"updatedAt" orm:"updated_at"`
}

// UserTOTP is the per-user TOTP secret. The secret is stored wrapped by the
// password service (config_secret purpose) and never leaves the server.
type UserTOTP struct {
	UserID        int64      `json:"userId" orm:"user_id"`
	SecretWrapped string     `json:"-" orm:"secret_wrapped"`
	Confirmed     bool       `json:"confirmed" orm:"confirmed"`
	LastUsedStep  int64      `json:"lastUsedStep" orm:"last_used_step"`
	CreatedAt     time.Time  `json:"createdAt" orm:"created_at"`
	ConfirmedAt   *time.Time `json:"confirmedAt" orm:"confirmed_at"`
}

// TOTPRecoveryCode is a single-use recovery code hash (SM3).
type TOTPRecoveryCode struct {
	ID        int64      `json:"id" orm:"id"`
	UserID    int64      `json:"userId" orm:"user_id"`
	CodeHash  string     `json:"-" orm:"code_hash"`
	UsedAt    *time.Time `json:"usedAt" orm:"used_at"`
	CreatedAt time.Time  `json:"createdAt" orm:"created_at"`
}

// LoginChallenge is the short-lived second-factor challenge issued after a
// correct password. Only the token hash is persisted.
type LoginChallenge struct {
	ID         int64      `json:"id" orm:"id"`
	UserID     int64      `json:"userId" orm:"user_id"`
	TokenHash  string     `json:"-" orm:"token_hash"`
	ExpiresAt  time.Time  `json:"expiresAt" orm:"expires_at"`
	Attempts   int        `json:"attempts" orm:"attempts"`
	ConsumedAt *time.Time `json:"consumedAt" orm:"consumed_at"`
	IP         string     `json:"ip" orm:"ip"`
	UserAgent  string     `json:"userAgent" orm:"user_agent"`
	CreatedAt  time.Time  `json:"createdAt" orm:"created_at"`
}

// RoleDataScope is the row-level data range granted to a role.
type RoleDataScope struct {
	RoleID        int64     `json:"roleId" orm:"role_id"`
	Scope         string    `json:"scope" orm:"scope"`
	CustomDeptIDs string    `json:"-" orm:"custom_dept_ids"`
	UpdatedBy     string    `json:"updatedBy" orm:"updated_by"`
	UpdatedAt     time.Time `json:"updatedAt" orm:"updated_at"`
}

// AccountGovernanceFinding is one default/shared account issue.
type AccountGovernanceFinding struct {
	ID         int64      `json:"id" orm:"id"`
	UserID     int64      `json:"userId" orm:"user_id"`
	IssueType  string     `json:"issueType" orm:"issue_type"`
	Severity   string     `json:"severity" orm:"severity"`
	Status     string     `json:"status" orm:"status"`
	Note       string     `json:"note" orm:"note"`
	Evidence   string     `json:"evidence" orm:"evidence"`
	DetectedAt time.Time  `json:"detectedAt" orm:"detected_at"`
	HandledBy  string     `json:"handledBy" orm:"handled_by"`
	HandledAt  *time.Time `json:"handledAt" orm:"handled_at"`
}

// ComplianceItem is one entry of the 64-item application-side baseline.
type ComplianceItem struct {
	ID              int    `json:"id" orm:"id"`
	Category        string `json:"category" orm:"category"`
	Title           string `json:"title" orm:"title"`
	Requirement     string `json:"requirement" orm:"requirement"`
	EvidenceMethod  string `json:"evidenceMethod" orm:"evidence_method"`
	Mandatory       bool   `json:"mandatory" orm:"mandatory"`
	Weight          int    `json:"weight" orm:"weight"`
	BaselineVersion string `json:"baselineVersion" orm:"baseline_version"`
	Sort            int    `json:"sort" orm:"sort"`
	// Four-way traceability (COMP-02). Filled from the locked baseline mapping,
	// not stored in sys_compliance_item.
	DengbaoControls []string `json:"dengbaoControls,omitempty" orm:"-"`
	MipingControls  []string `json:"mipingControls,omitempty" orm:"-"`
	ConfigItems     []string `json:"configItems,omitempty" orm:"-"`
	Implementations []string `json:"implementations,omitempty" orm:"-"`
	EvidenceRefs    []string `json:"evidenceRefs,omitempty" orm:"-"`
	MappingComplete bool     `json:"mappingComplete" orm:"-"`
}

// ComplianceAssessment is a self-check run over the baseline.
type ComplianceAssessment struct {
	ID              int64      `json:"id" orm:"id"`
	BaselineVersion string     `json:"baselineVersion" orm:"baseline_version"`
	Status          string     `json:"status" orm:"status"`
	StartedBy       string     `json:"startedBy" orm:"started_by"`
	StartedAt       time.Time  `json:"startedAt" orm:"started_at"`
	CompletedAt     *time.Time `json:"completedAt" orm:"completed_at"`
	TotalItems      int        `json:"totalItems" orm:"total_items"`
	PassedItems     int        `json:"passedItems" orm:"passed_items"`
	PartialItems    int        `json:"partialItems" orm:"partial_items"`
	FailedItems     int        `json:"failedItems" orm:"failed_items"`
	NAItems         int        `json:"naItems" orm:"na_items"`
	Score           float64    `json:"score" orm:"score"`
	MandatoryFailed int        `json:"mandatoryFailed" orm:"mandatory_failed"`
	Conclusion      string     `json:"conclusion" orm:"conclusion"`
	CreatedAt       time.Time  `json:"createdAt" orm:"created_at"`
	UpdatedAt       time.Time  `json:"updatedAt" orm:"updated_at"`
}

// ComplianceResult is the assessed outcome of one item.
type ComplianceResult struct {
	AssessmentID int64      `json:"assessmentId" orm:"assessment_id"`
	ItemID       int        `json:"itemId" orm:"item_id"`
	Result       string     `json:"result" orm:"result"`
	Note         string     `json:"note" orm:"note"`
	EvidenceRef  string     `json:"evidenceRef" orm:"evidence_ref"`
	NAReason     string     `json:"naReason" orm:"na_reason"`
	NAApprovedBy string     `json:"naApprovedBy" orm:"na_approved_by"`
	NAApprovedAt *time.Time `json:"naApprovedAt" orm:"na_approved_at"`
	UpdatedBy    string     `json:"updatedBy" orm:"updated_by"`
	UpdatedAt    time.Time  `json:"updatedAt" orm:"updated_at"`
}

// ComplianceEvidence is a stored evidence snapshot.
type ComplianceEvidence struct {
	ID           int64     `json:"id" orm:"id"`
	AssessmentID int64     `json:"assessmentId" orm:"assessment_id"`
	ItemID       int       `json:"itemId" orm:"item_id"`
	EvidenceType string    `json:"evidenceType" orm:"evidence_type"`
	Name         string    `json:"name" orm:"name"`
	Content      string    `json:"content" orm:"content"`
	ContentHash  string    `json:"contentHash" orm:"content_hash"`
	CollectedBy  string    `json:"collectedBy" orm:"collected_by"`
	CollectedAt  time.Time `json:"collectedAt" orm:"collected_at"`
}

// DatabaseInstance is a managed database connection (business or audit).
type DatabaseInstance struct {
	ID              int64      `json:"id" orm:"id"`
	Name            string     `json:"name" orm:"name"`
	Engine          string     `json:"engine" orm:"engine"`
	Role            string     `json:"role" orm:"role"`
	Dialect         string     `json:"dialect" orm:"dialect"`
	Host            string     `json:"host" orm:"host"`
	Port            int        `json:"port" orm:"port"`
	DatabaseName    string     `json:"database" orm:"database_name"`
	Username        string     `json:"user" orm:"username"`
	PasswordWrapped string     `json:"-" orm:"password_wrapped"`
	MaxOpen         int        `json:"maxOpen" orm:"max_open"`
	MaxIdle         int        `json:"maxIdle" orm:"max_idle"`
	Readonly        bool       `json:"readonly" orm:"readonly"`
	Encrypted       bool       `json:"encrypted" orm:"encrypted"`
	IsDefault       bool       `json:"isDefault" orm:"is_default"`
	Status          string     `json:"status" orm:"status"`
	ServerVersion   string     `json:"version" orm:"server_version"`
	SchemaVersion   string     `json:"schemaVersion" orm:"schema_version"`
	LastCheckedAt   *time.Time `json:"lastCheckedAt" orm:"last_checked_at"`
	LastError       string     `json:"lastError" orm:"last_error"`
	CreatedBy       string     `json:"createdBy" orm:"created_by"`
	CreatedAt       time.Time  `json:"createdAt" orm:"created_at"`
	UpdatedAt       time.Time  `json:"updatedAt" orm:"updated_at"`
}

// ExportRequest is one approval-gated data export (DATA-05).
type ExportRequest struct {
	ID              int64      `json:"id" orm:"id"`
	Resource        string     `json:"resource" orm:"resource"`
	Format          string     `json:"format" orm:"format"`
	QuerySummary    string     `json:"querySummary" orm:"query_summary"`
	Reason          string     `json:"reason" orm:"reason"`
	RowCount        int        `json:"rowCount" orm:"row_count"`
	Status          string     `json:"status" orm:"status"`
	RequestedBy     string     `json:"requestedBy" orm:"requested_by"`
	RequestedAt     time.Time  `json:"requestedAt" orm:"requested_at"`
	ReviewedBy      string     `json:"reviewedBy" orm:"reviewed_by"`
	ReviewedAt      *time.Time `json:"reviewedAt" orm:"reviewed_at"`
	ReviewComment   string     `json:"reviewComment" orm:"review_comment"`
	WatermarkParams string     `json:"watermarkParams" orm:"watermark_params"`
	FilePath        string     `json:"-" orm:"file_path"`
	FileHash        string     `json:"fileHash" orm:"file_hash"`
	FileBytes       int64      `json:"fileBytes" orm:"file_bytes"`
	DownloadedAt    *time.Time `json:"downloadedAt" orm:"downloaded_at"`
	DownloadCount   int        `json:"downloadCount" orm:"download_count"`
	ExpiresAt       *time.Time `json:"expiresAt" orm:"expires_at"`
	CreatedAt       time.Time  `json:"createdAt" orm:"created_at"`
	UpdatedAt       time.Time  `json:"updatedAt" orm:"updated_at"`
}

// WatermarkPolicy declares the mandatory watermark for one permission scope.
type WatermarkPolicy struct {
	PermissionCode string    `json:"permissionCode" orm:"permission_code"`
	Enabled        bool      `json:"enabled" orm:"enabled"`
	Opacity        int       `json:"opacity" orm:"opacity"`
	Rotate         int       `json:"rotate" orm:"rotate"`
	Fields         string    `json:"fields" orm:"fields"`
	IncludeExport  bool      `json:"includeExport" orm:"include_export"`
	UpdatedBy      string    `json:"updatedBy" orm:"updated_by"`
	UpdatedAt      time.Time `json:"updatedAt" orm:"updated_at"`
}

// Dictionary is a business or system enumeration.
type Dictionary struct {
	ID          int64     `json:"id" orm:"id"`
	Code        string    `json:"code" orm:"code"`
	Name        string    `json:"name" orm:"name"`
	Category    string    `json:"category" orm:"category"`
	Description string    `json:"description" orm:"description"`
	Status      string    `json:"status" orm:"status"`
	Builtin     bool      `json:"builtin" orm:"builtin"`
	CreatedBy   string    `json:"createdBy" orm:"created_by"`
	CreatedAt   time.Time `json:"createdAt" orm:"created_at"`
	UpdatedAt   time.Time `json:"updatedAt" orm:"updated_at"`
}

type DictionaryItem struct {
	ID        int64     `json:"id" orm:"id"`
	DictID    int64     `json:"dictId" orm:"dict_id"`
	Label     string    `json:"label" orm:"label"`
	Value     string    `json:"value" orm:"value"`
	Sort      int       `json:"sort" orm:"sort"`
	Status    string    `json:"status" orm:"status"`
	Extra     string    `json:"extra" orm:"extra"`
	CreatedAt time.Time `json:"createdAt" orm:"created_at"`
	UpdatedAt time.Time `json:"updatedAt" orm:"updated_at"`
}

// FileObject is an uploaded attachment; the bytes live outside the database.
type FileObject struct {
	ID           int64      `json:"id" orm:"id"`
	OriginalName string     `json:"originalName" orm:"original_name"`
	StoredName   string     `json:"-" orm:"stored_name"`
	Path         string     `json:"-" orm:"path"`
	SizeBytes    int64      `json:"sizeBytes" orm:"size_bytes"`
	Mime         string     `json:"mime" orm:"mime"`
	Ext          string     `json:"ext" orm:"ext"`
	SHA256       string     `json:"sha256" orm:"sha256"`
	Category     string     `json:"category" orm:"category"`
	Visibility   string     `json:"visibility" orm:"visibility"`
	ScanStatus   string     `json:"scanStatus" orm:"scan_status"`
	ScanMessage  string     `json:"scanMessage" orm:"scan_message"`
	UploadedBy   string     `json:"uploadedBy" orm:"uploaded_by"`
	CreatedAt    time.Time  `json:"createdAt" orm:"created_at"`
	DeletedAt    *time.Time `json:"deletedAt" orm:"deleted_at"`
}

// ImportJob records one CSV validation/import run and its failure list.
type ImportJob struct {
	ID          int64      `json:"id" orm:"id"`
	Resource    string     `json:"resource" orm:"resource"`
	FileName    string     `json:"fileName" orm:"file_name"`
	Status      string     `json:"status" orm:"status"`
	TotalRows   int        `json:"totalRows" orm:"total_rows"`
	SuccessRows int        `json:"successRows" orm:"success_rows"`
	FailedRows  int        `json:"failedRows" orm:"failed_rows"`
	Applied     bool       `json:"applied" orm:"applied"`
	Summary     string     `json:"summary" orm:"summary"`
	CreatedBy   string     `json:"createdBy" orm:"created_by"`
	CreatedAt   time.Time  `json:"createdAt" orm:"created_at"`
	CompletedAt *time.Time `json:"completedAt" orm:"completed_at"`
}

type ImportError struct {
	ID         int64  `json:"id" orm:"id"`
	JobID      int64  `json:"jobId" orm:"job_id"`
	RowNo      int    `json:"rowNo" orm:"row_no"`
	ColumnName string `json:"column" orm:"column_name"`
	Message    string `json:"message" orm:"message"`
	Raw        string `json:"raw" orm:"raw"`
}

// RoleLayout stores the server-side default layout for a role (P-09).
type RoleLayout struct {
	RoleID    int64     `json:"roleId" orm:"role_id"`
	Layout    string    `json:"layout" orm:"layout"`
	Version   int64     `json:"version" orm:"version"`
	UpdatedBy string    `json:"updatedBy" orm:"updated_by"`
	UpdatedAt time.Time `json:"updatedAt" orm:"updated_at"`
}

// UserLayout stores a user's personal override. The merged payload is never
// persisted; only the user preference fragment is.
type UserLayout struct {
	UserID      int64     `json:"userId" orm:"user_id"`
	Preferences string    `json:"preferences" orm:"preferences"`
	Version     int64     `json:"version" orm:"version"`
	UpdatedBy   string    `json:"updatedBy" orm:"updated_by"`
	UpdatedAt   time.Time `json:"updatedAt" orm:"updated_at"`
}

// BusinessInit is the single-row OPS-03 post-login wizard state.
type BusinessInit struct {
	ID          int        `json:"id" orm:"id"`
	Status      string     `json:"status" orm:"status"`
	CurrentStep string     `json:"currentStep" orm:"current_step"`
	Steps       string     `json:"steps" orm:"steps"`
	CompletedAt *time.Time `json:"completedAt" orm:"completed_at"`
	UpdatedBy   string     `json:"updatedBy" orm:"updated_by"`
	UpdatedAt   time.Time  `json:"updatedAt" orm:"updated_at"`
}
