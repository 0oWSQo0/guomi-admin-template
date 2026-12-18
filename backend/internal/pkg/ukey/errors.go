package ukey

import "errors"

// Stable internal causes. The logic layer maps them onto API error codes so
// that the package stays independent from HTTP concerns.
var (
	ErrDisabled          = errors.New("UKey 登录未启用")
	ErrInvalidInput      = errors.New("UKey 请求参数不合法")
	ErrInvalidChain      = errors.New("UKey 证书链校验失败")
	ErrCertExpired       = errors.New("UKey 证书已过期或尚未生效")
	ErrCertRevoked       = errors.New("UKey 证书已吊销")
	ErrRevocationStale   = errors.New("UKey 吊销状态不可用或已过期")
	ErrOCSPUnavailable   = errors.New("UKey OCSP 校验不可用")
	ErrChallengeInvalid  = errors.New("UKey 挑战不存在")
	ErrChallengeExpired  = errors.New("UKey 挑战已失效")
	ErrSignatureInvalid  = errors.New("UKey 签名校验失败")
	ErrNotBound          = errors.New("UKey 证书未绑定账号")
	ErrBindingConflict   = errors.New("UKey 证书已绑定其他账号")
	ErrUsernameMismatch  = errors.New("UKey 证书绑定账号与请求账号不一致")
	ErrChallengeExceeded = errors.New("UKey 待处理挑战过多，请稍后重试")
)
