package example

import (
	"errors"
	"regexp"
	"strings"

	"gmcms.local/server/internal/pkg/cryptosvc"
)

// Contract is the business entity used by the example. Only the encrypted and
// masked contact fields are shown; production modules never log plaintext.
type Contract struct {
	Title        string `json:"title"`
	ContactName  string `json:"contactName"`
	ContactPhone string `json:"contactPhone"`
}

// SealedContract is what a module persists: the phone number is replaced by the
// password-service ciphertext and the list view uses the masked value.
type SealedContract struct {
	Title          string `json:"title"`
	ContactName    string `json:"contactName"`
	PhoneCipher    string `json:"-"`
	PhoneMasked    string `json:"phoneMasked"`
	PhoneIndexHash string `json:"-"`
}

var phonePattern = regexp.MustCompile(`^1[3-9][0-9]{9}$`)

// SealContract demonstrates DATA-01/DATA-02: validate, encrypt for storage,
// build a blind index and mask for output. Mobile numbers are a good example
// because the data policy requires both exact lookup and desensitisation.
func SealContract(svc cryptosvc.Service, c Contract) (SealedContract, error) {
	c.Title = strings.TrimSpace(c.Title)
	c.ContactName = strings.TrimSpace(c.ContactName)
	c.ContactPhone = strings.TrimSpace(c.ContactPhone)
	if c.Title == "" {
		return SealedContract{}, errors.New("合同名称不能为空")
	}
	if !phonePattern.MatchString(c.ContactPhone) {
		return SealedContract{}, errors.New("联系电话格式不合法")
	}
	cipher, err := svc.Encrypt(cryptosvc.PurposeFieldEncrypt, []byte(c.ContactPhone))
	if err != nil {
		return SealedContract{}, err
	}
	index, err := svc.HMAC(cryptosvc.PurposeIndexHMAC, []byte(c.ContactPhone))
	if err != nil {
		return SealedContract{}, err
	}
	return SealedContract{
		Title:          c.Title,
		ContactName:    c.ContactName,
		PhoneCipher:    cipher,
		PhoneMasked:    maskPhone(c.ContactPhone),
		PhoneIndexHash: string(index),
	}, nil
}

// OpenContract demonstrates DATA-03: decrypt only in memory for an authorised
// caller; never return the ciphertext to the client.
func OpenContract(svc cryptosvc.Service, s SealedContract) (Contract, error) {
	plain, err := svc.Decrypt(cryptosvc.PurposeFieldEncrypt, s.PhoneCipher)
	if err != nil {
		return Contract{}, err
	}
	return Contract{Title: s.Title, ContactName: s.ContactName, ContactPhone: string(plain)}, nil
}

func maskPhone(phone string) string {
	if len(phone) != 11 {
		return "***"
	}
	return phone[:3] + "****" + phone[7:]
}
