package example

import (
	"regexp"
	"testing"

	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
)

func TestDescriptorPermissionFormat(t *testing.T) {
	pattern := regexp.MustCompile(`^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*:[a-z]+$`)
	reg := Registration()
	if reg.ID == "" || len(reg.Routes) == 0 || len(reg.Menus) == 0 {
		t.Fatalf("module descriptor is incomplete: %+v", reg)
	}
	seen := map[string]bool{}
	for _, p := range reg.Permissions {
		if !pattern.MatchString(p) {
			t.Errorf("权限码不符合 domain:resource:action: %s", p)
		}
		seen[p] = true
	}
	for _, r := range reg.Routes {
		if !seen[r.Permission] {
			t.Errorf("路由 %s %s 引用了未声明的权限码 %s", r.Method, r.Pattern, r.Permission)
		}
	}
}

func TestSealAndOpenContract(t *testing.T) {
	svc, err := cryptosvc.New(config.CryptoConfig{Provider: "soft", KeyDir: t.TempDir(), PasswordIter: 10000}, "test")
	if err != nil {
		t.Fatalf("crypto: %v", err)
	}
	sealed, err := SealContract(svc, Contract{Title: "采购合同", ContactName: "张三", ContactPhone: "13800138000"})
	if err != nil {
		t.Fatalf("seal: %v", err)
	}
	if sealed.PhoneCipher == "" || sealed.PhoneMasked != "138****8000" || sealed.PhoneIndexHash == "" {
		t.Fatalf("加密与脱敏结果异常: %+v", sealed)
	}
	opened, err := OpenContract(svc, sealed)
	if err != nil || opened.ContactPhone != "13800138000" {
		t.Fatalf("解密失败: %+v %v", opened, err)
	}
	if _, err := SealContract(svc, Contract{Title: "采购合同", ContactPhone: "123"}); err == nil {
		t.Fatal("非法手机号必须被拒绝")
	}
}
