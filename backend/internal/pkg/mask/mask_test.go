package mask

import "testing"

func TestRules(t *testing.T) {
	cases := []struct {
		name string
		got  string
		want string
	}{
		{"name-cn", Name("张三"), "张*"},
		{"name-long", Name("欧阳修远"), "欧**远"},
		{"name-empty", Name(""), ""},
		{"phone", Phone("13800138000"), "138****8000"},
		{"phone-short", Phone("123"), "***"},
		{"email", Email("alice@example.com"), "a***@example.com"},
		{"email-invalid", Email("nobody"), "*"},
		{"idcard", IDCard("110101199001011234"), "110101********1234"},
		{"bank", BankCard("6222021234567890"), "************7890"},
		{"address", Address("北京市海淀区中关村大街1号"), "北京市海淀区***"},
	}
	for _, c := range cases {
		if c.got != c.want {
			t.Errorf("%s: got %q want %q", c.name, c.got, c.want)
		}
	}
}
