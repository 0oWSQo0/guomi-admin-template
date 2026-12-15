// Package password implements the M1 password policy (AUTH-02/AUTH-06).
package password

import (
	"strings"
	"time"
	"unicode"

	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
)

type Policy struct {
	MinLength  int
	ExpireDays int
	History    int
}

var weakPasswords = map[string]bool{
	"12345678": true, "123456789": true, "1234567890": true, "11111111": true, "00000000": true,
	"password": true, "password1": true, "password123": true, "passw0rd": true, "p@ssw0rd": true,
	"admin123": true, "admin@123": true, "administrator": true, "root1234": true, "qwerty123": true,
	"qwertyui": true, "abc12345": true, "abcd1234": true, "a1234567": true, "1qaz2wsx": true,
	"iloveyou": true, "welcome1": true, "welcome123": true, "letmein1": true, "monkey123": true,
	"dragon123": true, "sunshine": true, "princess": true, "football": true, "baseball": true,
	"shadow123": true, "master123": true, "superman": true, "trustno1": true, "changeme": true,
	"changeme123": true, "test1234": true, "test@123": true, "guest123": true, "user1234": true,
	"gmcms123": true, "gm@123456": true, "china123": true, "beijing123": true, "shanghai123": true,
}

// Validate enforces length, character classes, identity relation and weak-list rules.
func (p Policy) Validate(plain, username, displayName, phone string) error {
	min := p.MinLength
	if min < 8 {
		min = 8
	}
	reasons := []string{}
	if len([]rune(plain)) < min {
		reasons = append(reasons, "长度不得少于 "+itoa(min)+" 位")
	}
	if len([]rune(plain)) > 128 {
		reasons = append(reasons, "长度不得超过 128 位")
	}
	if plain != strings.TrimSpace(plain) {
		reasons = append(reasons, "首尾不得包含空白字符")
	}
	var lower, upper, digit, special, other bool
	for _, r := range plain {
		switch {
		case unicode.IsLower(r):
			lower = true
		case unicode.IsUpper(r):
			upper = true
		case unicode.IsDigit(r):
			digit = true
		case unicode.IsSpace(r):
			other = true
		default:
			special = true
		}
	}
	classes := 0
	for _, ok := range []bool{lower, upper, digit, special} {
		if ok {
			classes++
		}
	}
	if classes < 3 {
		reasons = append(reasons, "至少包含大写字母、小写字母、数字、特殊字符中的 3 类")
	}
	if other {
		reasons = append(reasons, "不得包含空白字符")
	}
	if weakPasswords[strings.ToLower(plain)] {
		reasons = append(reasons, "命中弱口令库")
	}
	if isRepeatedOrSequential(plain) {
		reasons = append(reasons, "不得使用重复或连续字符组成弱口令")
	}
	lowerPlain := strings.ToLower(plain)
	for _, identity := range []string{username, displayName, phone} {
		identity = strings.ToLower(strings.TrimSpace(identity))
		if len([]rune(identity)) >= 4 && strings.Contains(lowerPlain, identity) {
			reasons = append(reasons, "不得包含账号、姓名或手机号")
			break
		}
	}
	if len(reasons) > 0 {
		return errcode.PasswordWeak.WithDetails(map[string]any{"reasons": reasons})
	}
	return nil
}

// CheckHistory rejects reuse of the most recent N passwords.
func (p Policy) CheckHistory(plain string, hashes []string, svc cryptosvc.Service) error {
	for _, h := range hashes {
		if svc.VerifyPassword(h, plain) {
			return errcode.PasswordReused.WithDetails(map[string]any{"history": len(hashes)})
		}
	}
	return nil
}

// Expired reports whether the password must be changed due to age.
func (p Policy) Expired(updatedAt time.Time, now time.Time) bool {
	days := p.ExpireDays
	if days <= 0 {
		days = 90
	}
	if updatedAt.IsZero() {
		return true
	}
	return now.After(updatedAt.AddDate(0, 0, days))
}

func isRepeatedOrSequential(s string) bool {
	r := []rune(strings.ToLower(s))
	if len(r) < 3 {
		return false
	}
	same := true
	for i := 1; i < len(r); i++ {
		if r[i] != r[0] {
			same = false
			break
		}
	}
	if same {
		return true
	}
	asc, desc := 1, 1
	for i := 1; i < len(r); i++ {
		if r[i] == r[i-1]+1 {
			asc++
		} else {
			asc = 1
		}
		if r[i] == r[i-1]-1 {
			desc++
		} else {
			desc = 1
		}
		if asc >= 4 || desc >= 4 {
			return true
		}
	}
	return false
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [8]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
