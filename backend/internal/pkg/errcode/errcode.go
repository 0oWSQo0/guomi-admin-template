// Package errcode defines stable API error codes and HTTP mappings.
package errcode

import (
	"errors"
	"fmt"
	"net/http"
)

// Error is a stable, translatable API error. Internal causes are never exposed.
type Error struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Status  int    `json:"-"`
	Details any    `json:"details,omitempty"`
	cause   error
}

func (e *Error) Error() string {
	if e.cause != nil {
		return fmt.Sprintf("%s: %v", e.Code, e.cause)
	}
	return e.Code + ": " + e.Message
}

func (e *Error) Unwrap() error { return e.cause }

// WithDetails returns a copy carrying safe, client-facing details.
func (e *Error) WithDetails(details any) *Error {
	cp := *e
	cp.Details = details
	return &cp
}

// Wrap attaches an internal cause that is logged but not returned to clients.
func (e *Error) Wrap(cause error) *Error {
	cp := *e
	cp.cause = cause
	return &cp
}

var (
	OK = &Error{Code: "OK", Message: "成功", Status: http.StatusOK}

	InvalidArgument    = &Error{Code: "INVALID_ARGUMENT", Message: "请求参数不合法", Status: http.StatusBadRequest}
	Unauthenticated    = &Error{Code: "UNAUTHENTICATED", Message: "未登录或登录已失效", Status: http.StatusUnauthorized}
	PermissionDenied   = &Error{Code: "PERMISSION_DENIED", Message: "无权限执行该操作", Status: http.StatusForbidden}
	NotFound           = &Error{Code: "NOT_FOUND", Message: "资源不存在", Status: http.StatusNotFound}
	Conflict           = &Error{Code: "CONFLICT", Message: "资源冲突", Status: http.StatusConflict}
	TooManyRequests    = &Error{Code: "TOO_MANY_REQUESTS", Message: "请求过于频繁，请稍后重试", Status: http.StatusTooManyRequests}
	Internal           = &Error{Code: "INTERNAL_ERROR", Message: "系统内部错误", Status: http.StatusInternalServerError}
	ServiceUnavailable = &Error{Code: "SERVICE_UNAVAILABLE", Message: "服务暂不可用", Status: http.StatusServiceUnavailable}

	AccountLocked          = &Error{Code: "ACCOUNT_LOCKED", Message: "账号已锁定，请稍后重试", Status: http.StatusLocked}
	AccountDisabled        = &Error{Code: "ACCOUNT_DISABLED", Message: "账号已停用", Status: http.StatusForbidden}
	AccountOrgInactive     = &Error{Code: "ACCOUNT_ORG_INACTIVE", Message: "所属组织已停用，账号权限已收敛", Status: http.StatusForbidden}
	PasswordWeak           = &Error{Code: "PASSWORD_WEAK", Message: "口令不满足安全策略", Status: http.StatusBadRequest}
	PasswordExpired        = &Error{Code: "PASSWORD_EXPIRED", Message: "口令已过期，请修改口令", Status: http.StatusForbidden}
	PasswordChangeRequired = &Error{Code: "PASSWORD_CHANGE_REQUIRED", Message: "首次登录或口令重置后必须修改口令", Status: http.StatusForbidden}
	PasswordReused         = &Error{Code: "PASSWORD_REUSED", Message: "不得重复使用最近使用过的口令", Status: http.StatusBadRequest}
	SessionExpired         = &Error{Code: "SESSION_EXPIRED", Message: "会话已超时或已被强制下线", Status: http.StatusUnauthorized}

	InstallRequired        = &Error{Code: "INSTALL_REQUIRED", Message: "系统尚未安装，请完成安装向导", Status: http.StatusServiceUnavailable}
	InstallClosed          = &Error{Code: "INSTALL_CLOSED", Message: "系统已完成安装，安装入口已关闭", Status: http.StatusGone}
	InstallTokenInvalid    = &Error{Code: "INSTALL_TOKEN_INVALID", Message: "安装令牌缺失、错误或已过期", Status: http.StatusForbidden}
	InstallForbiddenNet    = &Error{Code: "INSTALL_NETWORK_FORBIDDEN", Message: "当前来源地址不允许执行安装", Status: http.StatusForbidden}
	InstallAlreadyRunning  = &Error{Code: "INSTALL_IN_PROGRESS", Message: "已有安装任务正在执行", Status: http.StatusConflict}
	InstallDBAuthFailed    = &Error{Code: "INSTALL_DB_FAILED", Message: "数据库连接或权限校验失败", Status: http.StatusBadRequest}
	InstallMigrationFailed = &Error{Code: "INSTALL_MIGRATION_FAILED", Message: "数据库迁移失败，已回滚到未安装状态", Status: http.StatusInternalServerError}

	CryptoUnavailable     = &Error{Code: "CRYPTO_UNAVAILABLE", Message: "密码服务不可用", Status: http.StatusServiceUnavailable}
	CryptoPurposeMismatch = &Error{Code: "CRYPTO_PURPOSE_MISMATCH", Message: "密钥用途与调用不匹配，已拒绝", Status: http.StatusBadRequest}
	CryptoSoftForbidden   = &Error{Code: "CRYPTO_SOFT_FORBIDDEN", Message: "生产模式禁止使用软件密码模块", Status: http.StatusInternalServerError}
	SM2DecryptFailed      = &Error{Code: "SM2_DECRYPT_FAILED", Message: "口令密文解析失败", Status: http.StatusBadRequest}

	TOTPInvalid            = &Error{Code: "TOTP_INVALID", Message: "动态口令错误或已被使用", Status: http.StatusUnauthorized}
	TOTPChallengeExpired   = &Error{Code: "TOTP_CHALLENGE_EXPIRED", Message: "二次校验挑战已失效，请重新登录", Status: http.StatusUnauthorized}
	TOTPEnrollmentRequired = &Error{Code: "TOTP_ENROLLMENT_REQUIRED", Message: "当前角色要求绑定 TOTP，请先完成绑定", Status: http.StatusForbidden}

	FeatureDisabled      = &Error{Code: "FEATURE_DISABLED", Message: "该能力未启用", Status: http.StatusNotFound}
	UKeyInvalid          = &Error{Code: "UKEY_INVALID", Message: "UKey 证书或签名校验失败", Status: http.StatusUnauthorized}
	UKeyCertExpired      = &Error{Code: "UKEY_CERT_EXPIRED", Message: "UKey 证书已过期或尚未生效", Status: http.StatusUnauthorized}
	UKeyCertRevoked      = &Error{Code: "UKEY_CERT_REVOKED", Message: "UKey 证书已吊销", Status: http.StatusUnauthorized}
	UKeyChallengeExpired = &Error{Code: "UKEY_CHALLENGE_EXPIRED", Message: "UKey 挑战已失效，请重新发起", Status: http.StatusUnauthorized}
	UKeyNotBound         = &Error{Code: "UKEY_NOT_BOUND", Message: "UKey 证书未绑定账号", Status: http.StatusUnauthorized}
	UKeyRevocationStale  = &Error{Code: "UKEY_REVOCATION_STALE", Message: "UKey 吊销状态不可用，已按 fail-closed 拒绝", Status: http.StatusServiceUnavailable}
	UKeyBindingConflict  = &Error{Code: "UKEY_BINDING_CONFLICT", Message: "UKey 证书已绑定其他账号", Status: http.StatusConflict}

	AuditChainBroken = &Error{Code: "AUDIT_CHAIN_BROKEN", Message: "审计链校验失败", Status: http.StatusConflict}
	AuditImmutable   = &Error{Code: "AUDIT_IMMUTABLE", Message: "审计记录只追加，不允许删除或修改", Status: http.StatusMethodNotAllowed}
	AuditUnavailable = &Error{Code: "AUDIT_UNAVAILABLE", Message: "审计写入不可用，已按 fail-closed 拒绝变更操作", Status: http.StatusServiceUnavailable}
	SodViolation     = &Error{Code: "SOD_VIOLATION", Message: "违反三员分立职责互斥规则", Status: http.StatusForbidden}
	DefaultAccount   = &Error{Code: "BOOTSTRAP_ONLY", Message: "该操作仅允许初始化超级管理员完成", Status: http.StatusForbidden}

	BusinessInitRequired = &Error{Code: "BUSINESS_INIT_REQUIRED", Message: "业务初始化向导未完成，业务功能受限", Status: http.StatusForbidden}
	ExportNotApproved    = &Error{Code: "EXPORT_NOT_APPROVED", Message: "导出申请尚未审批通过，禁止下载", Status: http.StatusForbidden}
	ExportExpired        = &Error{Code: "EXPORT_EXPIRED", Message: "导出文件已过期，请重新申请", Status: http.StatusGone}
	ExportSelfApprove    = &Error{Code: "EXPORT_SELF_APPROVE", Message: "导出申请必须由他人审批，禁止自审", Status: http.StatusForbidden}
	FileTypeRejected     = &Error{Code: "FILE_TYPE_REJECTED", Message: "文件类型不在白名单内或属于可执行文件", Status: http.StatusBadRequest}
	FileTooLarge         = &Error{Code: "FILE_TOO_LARGE", Message: "文件超过大小限制", Status: http.StatusRequestEntityTooLarge}
	DictionaryInUse      = &Error{Code: "DICTIONARY_IN_USE", Message: "内置字典不可删除", Status: http.StatusConflict}
	ApprovalRequired     = &Error{Code: "APPROVAL_REQUIRED", Message: "该操作必须走双人申请/审批流，禁止单人直连执行", Status: http.StatusForbidden}
)

// From converts any error into an API error, defaulting to internal.
func From(err error) *Error {
	if err == nil {
		return nil
	}
	var apiErr *Error
	if errors.As(err, &apiErr) {
		return apiErr
	}
	return Internal.Wrap(err)
}
