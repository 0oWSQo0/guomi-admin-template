package password

import (
	"strings"
	"testing"
	"time"

	"gmcms.local/server/internal/pkg/errcode"
)

func TestValidateAcceptsStrongPassword(t *testing.T) {
	p := Policy{MinLength: 8, ExpireDays: 90, History: 5}
	if err := p.Validate("Gm#Cms2026Xy", "alice", "张三", "13800000000"); err != nil {
		t.Fatalf("强口令应通过: %v", err)
	}
}

func TestValidateRejectsWeakPasswords(t *testing.T) {
	p := Policy{MinLength: 8}
	cases := map[string]string{
		"short":     "Ab#1",
		"weak_list": "abcd1234",
		"two_class": "abcdefghij",
		"identity":  "Alice#2026",
		"sequence":  "Ab#123456",
	}
	for name, plain := range cases {
		err := p.Validate(plain, "alice", "Alice", "")
		if err == nil {
			t.Fatalf("用例 %s 应被拒绝", name)
		}
		if !strings.Contains(err.Error(), errcode.PasswordWeak.Code) {
			t.Fatalf("用例 %s 错误码异常: %v", name, err)
		}
	}
}

func TestExpired(t *testing.T) {
	p := Policy{ExpireDays: 90}
	now := time.Now()
	if p.Expired(now.AddDate(0, 0, -91), now) != true {
		t.Fatal("超过 90 天应判定过期")
	}
	if p.Expired(now.AddDate(0, 0, -89), now) != false {
		t.Fatal("未超过 90 天不应过期")
	}
	if !p.Expired(time.Time{}, now) {
		t.Fatal("从未设置口令应视为过期")
	}
}
