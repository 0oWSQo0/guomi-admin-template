package baseline

// Mapping is the four-way traceability required by COMP-02 and baseline item
// 58: every metric points at the external control clause, the concrete
// configuration item, the implementation location and an evidence API.
type Mapping struct {
	DengbaoControls []string `json:"dengbaoControls"`
	MipingControls  []string `json:"mipingControls"`
	ConfigItems     []string `json:"configItems"`
	Implementations []string `json:"implementations"`
	EvidenceRefs    []string `json:"evidenceRefs"`
}

// MappingFor returns the four-way mapping of one baseline item. Items inherit
// category defaults; item-specific overrides add the precise evidence route.
func MappingFor(id int) Mapping {
	it, ok := itemByID[id]
	if !ok {
		return Mapping{}
	}
	out := cloneMapping(categoryMappings[it.Category])
	if ov, ok := itemMappings[id]; ok {
		out = mergeMapping(out, ov)
	}
	return out
}

// MappingComplete reports whether all five mapping dimensions are populated.
// Baseline item 58 itself is required to be complete.
func MappingComplete(m Mapping) bool {
	return len(m.DengbaoControls) > 0 && len(m.MipingControls) > 0 &&
		len(m.ConfigItems) > 0 && len(m.Implementations) > 0 && len(m.EvidenceRefs) > 0
}

var itemByID = func() map[int]Item {
	out := make(map[int]Item, len(items))
	for _, it := range items {
		out[it.ID] = it
	}
	return out
}()

var categoryMappings = map[string]Mapping{
	"身份": {
		DengbaoControls: []string{"等保2.0 8.1.4.1 身份鉴别", "等保2.0 8.1.4.2 访问控制"},
		MipingControls:  []string{"GB/T 39786-2021 9.1 身份鉴别", "GB/T 39786-2021 9.2 访问控制"},
		ConfigItems:     []string{"security.password.min_length", "security.password.expire_days", "security.password.history", "security.login.failure_limit", "security.session.idle_minutes"},
		Implementations: []string{"backend/internal/logic/auth.go", "backend/internal/logic/user.go", "backend/internal/router/router.go"},
		EvidenceRefs:    []string{"GET /api/v1/auth/me", "GET /api/v1/users"},
	},
	"访问": {
		DengbaoControls: []string{"等保2.0 8.1.4.2 访问控制", "等保2.0 8.1.4.4 入侵防范"},
		MipingControls:  []string{"GB/T 39786-2021 9.2 访问控制"},
		ConfigItems:     []string{"security.session.max_concurrent", "security.session.absolute_hours"},
		Implementations: []string{"backend/internal/logic/authz.go", "backend/internal/logic/role.go", "backend/internal/pkg/seed/seed.go"},
		EvidenceRefs:    []string{"GET /api/v1/roles", "GET /api/v1/authz/scopes", "GET /api/v1/authz/relations"},
	},
	"审计": {
		DengbaoControls: []string{"等保2.0 8.1.4.3 安全审计"},
		MipingControls:  []string{"GB/T 39786-2021 9.3 日志记录", "GB/T 39786-2021 9.4 数据完整性"},
		ConfigItems:     []string{"audit.retention_days", "audit.anchor_batch"},
		Implementations: []string{"backend/internal/logic/audit.go", "backend/internal/pkg/audit/store.go", "backend/internal/pkg/audit/archive.go"},
		EvidenceRefs:    []string{"GET /api/v1/audit/events", "POST /api/v1/audit/verify"},
	},
	"密码": {
		DengbaoControls: []string{"等保2.0 8.1.4.7 数据完整性", "等保2.0 8.1.4.8 数据保密性"},
		MipingControls:  []string{"GB/T 39786-2021 8.1 设备和计算安全", "GB/T 39786-2021 9.3 数据完整性"},
		ConfigItems:     []string{"crypto.provider"},
		Implementations: []string{"backend/internal/pkg/cryptosvc/service.go", "backend/internal/logic/crypto.go", "backend/internal/pkg/certmgr"},
		EvidenceRefs:    []string{"GET /api/v1/crypto/status", "GET /api/v1/crypto/keys", "GET /api/v1/crypto/certificates"},
	},
	"数据": {
		DengbaoControls: []string{"等保2.0 8.1.4.8 数据保密性", "等保2.0 8.1.4.9 数据完整性"},
		MipingControls:  []string{"GB/T 39786-2021 9.1 数据保密性", "GB/T 39786-2021 9.3 数据完整性"},
		ConfigItems:     []string{"security.password.allow_plaintext"},
		Implementations: []string{"backend/internal/logic/data_policy.go", "backend/internal/logic/m2s3_export.go", "backend/internal/pkg/fieldcrypt"},
		EvidenceRefs:    []string{"GET /api/v1/data/fields", "GET /api/v1/export-requests"},
	},
	"运维": {
		DengbaoControls: []string{"等保2.0 8.1.4.4 入侵防范", "等保2.0 8.1.4.6 恶意代码防范"},
		MipingControls:  []string{"GB/T 39786-2021 10 安全管理"},
		ConfigItems:     []string{"security.login.failure_limit", "security.login.lock_minutes"},
		Implementations: []string{"backend/internal/router/router.go", "backend/internal/pkg/ratelimit", "backend/internal/logic/m2s3_file.go"},
		EvidenceRefs:    []string{"GET /api/v1/version", "GET /api/v1/sessions", "GET /api/v1/audit/archives"},
	},
	"管理": {
		DengbaoControls: []string{"等保2.0 8.1.5 管理制度", "等保2.0 8.1.6 管理机构"},
		MipingControls:  []string{"GB/T 39786-2021 10.2 管理制度", "GB/T 39786-2021 10.3 人员管理"},
		ConfigItems:     []string{"system.version"},
		Implementations: []string{"backend/internal/pkg/baseline/baseline.go", "backend/internal/pkg/baseline/mapping.go", "backend/internal/logic/compliance.go"},
		EvidenceRefs:    []string{"GET /api/v1/compliance/baseline", "GET /api/v1/compliance/assessments"},
	},
}

// itemMappings adds item-specific evidence routes on top of the category
// defaults, so the four-way view stays precise without duplicating text.
var itemMappings = map[int]Mapping{
	2:  {EvidenceRefs: []string{"POST /api/v1/auth/login", "GET /api/v1/auth/me"}},
	4:  {EvidenceRefs: []string{"GET /api/v1/sessions", "POST /api/v1/auth/sessions/revoke-all"}},
	5:  {EvidenceRefs: []string{"GET /api/v1/auth/totp", "POST /api/v1/auth/login/totp"}},
	7:  {EvidenceRefs: []string{"POST /api/v1/auth/password/change", "POST /api/v1/users/{id}/reset-password"}},
	11: {EvidenceRefs: []string{"GET /api/v1/roles", "GET /api/v1/crypto/key-rotations"}},
	12: {EvidenceRefs: []string{"GET /api/v1/authz/check", "GET /api/v1/authz/scopes"}},
	17: {EvidenceRefs: []string{"GET /api/v1/accounts/governance/findings", "POST /api/v1/accounts/governance/scan"}},
	21: {EvidenceRefs: []string{"POST /api/v1/audit/verify", "GET /api/v1/audit/events"}},
	22: {EvidenceRefs: []string{"POST /api/v1/audit/verify", "GET /api/v1/audit/anchors"}},
	23: {EvidenceRefs: []string{"GET /api/v1/audit/archive-policy", "GET /api/v1/audit/archives"}},
	32: {EvidenceRefs: []string{"GET /api/v1/crypto/keys", "GET /api/v1/crypto/key-rotations"}},
	34: {EvidenceRefs: []string{"GET /api/v1/crypto/devices", "POST /api/v1/crypto/devices/{id}/test"}},
	36: {EvidenceRefs: []string{"GET /api/v1/crypto/certificates", "GET /api/v1/crypto/certificates/expiring"}},
	41: {EvidenceRefs: []string{"GET /api/v1/data/fields"}},
	43: {EvidenceRefs: []string{"POST /api/v1/data/masking-rules/preview", "GET /api/v1/export-requests"}},
	44: {EvidenceRefs: []string{"POST /api/v1/export-requests", "POST /api/v1/export-requests/{id}/approve", "GET /api/v1/export-requests/{id}/download"}},
	49: {EvidenceRefs: []string{"GET /api/v1/healthz", "GET /api/v1/version"}},
	53: {EvidenceRefs: []string{"GET /api/v1/version"}},
	57: {EvidenceRefs: []string{"GET /api/v1/compliance/baseline", "POST /api/v1/compliance/assessments"}},
	58: {
		DengbaoControls: []string{"等保2.0 8.1.5 管理制度"},
		MipingControls:  []string{"GB/T 39786-2021 10.2 管理制度"},
		ConfigItems:     []string{"system.version"},
		Implementations: []string{"backend/internal/pkg/baseline/mapping.go", "backend/internal/logic/compliance.go"},
		EvidenceRefs:    []string{"GET /api/v1/compliance/baseline"},
	},
	59: {EvidenceRefs: []string{"POST /api/v1/compliance/assessments/{id}/collect", "GET /api/v1/audit/events"}},
	60: {EvidenceRefs: []string{"GET /api/v1/compliance/assessments/{id}/package", "POST /api/v1/compliance/packages/verify"}},
	61: {EvidenceRefs: []string{"GET /api/v1/audit/events", "GET /api/v1/config"}},
}

func cloneMapping(m Mapping) Mapping {
	return Mapping{
		DengbaoControls: append([]string{}, m.DengbaoControls...),
		MipingControls:  append([]string{}, m.MipingControls...),
		ConfigItems:     append([]string{}, m.ConfigItems...),
		Implementations: append([]string{}, m.Implementations...),
		EvidenceRefs:    append([]string{}, m.EvidenceRefs...),
	}
}

func mergeMapping(base, override Mapping) Mapping {
	if len(override.DengbaoControls) > 0 {
		base.DengbaoControls = override.DengbaoControls
	}
	if len(override.MipingControls) > 0 {
		base.MipingControls = override.MipingControls
	}
	if len(override.ConfigItems) > 0 {
		base.ConfigItems = override.ConfigItems
	}
	if len(override.Implementations) > 0 {
		base.Implementations = override.Implementations
	}
	if len(override.EvidenceRefs) > 0 {
		base.EvidenceRefs = override.EvidenceRefs
	}
	return base
}
