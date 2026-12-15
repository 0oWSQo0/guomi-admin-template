// Package mask implements the built-in desensitisation rules required by
// DATA-04. Values are masked server-side so that a low-privilege caller never
// receives the clear value in the response body.
package mask

import "strings"

// Name keeps the first rune and, for long names, the last rune.
func Name(value string) string {
	runes := []rune(strings.TrimSpace(value))
	switch {
	case len(runes) == 0:
		return ""
	case len(runes) == 1:
		return "*"
	case len(runes) == 2:
		return string(runes[0]) + "*"
	default:
		return string(runes[0]) + strings.Repeat("*", len(runes)-2) + string(runes[len(runes)-1])
	}
}

// Phone renders 138****1234.
func Phone(value string) string {
	v := strings.TrimSpace(value)
	if v == "" {
		return ""
	}
	runes := []rune(v)
	if len(runes) < 7 {
		return "***"
	}
	return string(runes[:3]) + "****" + string(runes[len(runes)-4:])
}

// Email renders a***@example.com.
func Email(value string) string {
	v := strings.TrimSpace(value)
	at := strings.LastIndex(v, "@")
	if at <= 0 {
		if v == "" {
			return ""
		}
		return "*"
	}
	local, domain := v[:at], v[at+1:]
	head := "*"
	if local != "" {
		head = string([]rune(local)[0]) + "***"
	}
	return head + "@" + domain
}

// IDCard keeps the first six and last four characters.
func IDCard(value string) string {
	v := strings.TrimSpace(value)
	runes := []rune(v)
	if len(runes) <= 10 {
		if len(runes) == 0 {
			return ""
		}
		return "***"
	}
	return string(runes[:6]) + strings.Repeat("*", len(runes)-10) + string(runes[len(runes)-4:])
}

// BankCard keeps the last four digits.
func BankCard(value string) string {
	v := strings.TrimSpace(value)
	runes := []rune(v)
	if len(runes) <= 4 {
		if len(runes) == 0 {
			return ""
		}
		return "***"
	}
	return strings.Repeat("*", len(runes)-4) + string(runes[len(runes)-4:])
}

// Address keeps a coarse prefix so that support staff can still recognise the
// region without seeing the exact residence.
func Address(value string) string {
	runes := []rune(strings.TrimSpace(value))
	if len(runes) == 0 {
		return ""
	}
	keep := 6
	if len(runes) < keep {
		keep = len(runes) / 2
	}
	return string(runes[:keep]) + "***"
}
