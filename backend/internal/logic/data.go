package logic

import (
	"context"
	"strings"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/fieldcrypt"
	"gmcms.local/server/internal/pkg/mask"
)

// fields is the field-encryption facade used by business code.
func (l *Logic) fields() *fieldcrypt.Manager { return fieldcrypt.New(l.Crypto) }

// sealContact encrypts the personal information columns and derives their blind
// indexes. The returned values are what the dao layer persists.
func (l *Logic) sealContact(email, phone string) (emailCipher, emailIndex, phoneCipher, phoneIndex string, err error) {
	m := l.fields()
	emailCipher, err = m.Encrypt(fieldcrypt.FieldUserEmail, strings.TrimSpace(email))
	if err != nil {
		return
	}
	emailIndex, err = m.BlindIndex(fieldcrypt.FieldUserEmail, email)
	if err != nil {
		return
	}
	phoneCipher, err = m.Encrypt(fieldcrypt.FieldUserPhone, strings.TrimSpace(phone))
	if err != nil {
		return
	}
	phoneIndex, err = m.BlindIndex(fieldcrypt.FieldUserPhone, phone)
	return
}

// openContact decrypts a stored user row. When the password service is
// degraded the values are blanked and degraded is true; no plaintext is ever
// substituted.
func (l *Logic) openContact(u entity.User) (email, phone string, degraded bool) {
	m := l.fields()
	var err error
	email, err = m.Decrypt(fieldcrypt.FieldUserEmail, u.Email)
	if err != nil {
		degraded = true
	}
	phone, err = m.Decrypt(fieldcrypt.FieldUserPhone, u.Phone)
	if err != nil {
		degraded = true
	}
	return
}

// maskUser applies DATA-04 rules. The owner and holders of
// system:user:sensitive always see the clear value.
func (l *Logic) maskUser(v *UserView, p *authctx.Principal) {
	if p == nil || p.Has(consts.PermUserSensitive) || p.UserID == v.ID {
		return
	}
	v.DisplayName = mask.Name(v.DisplayName)
	v.Email = mask.Email(v.Email)
	v.Phone = mask.Phone(v.Phone)
	v.Masked = true
}

// searchIndexes derives blind indexes from a keyword when it is a complete
// phone number or email address. Fuzzy search on encrypted columns is not
// supported by design.
func (l *Logic) searchIndexes(keyword string) (phoneIndex, emailIndex string) {
	keyword = strings.TrimSpace(keyword)
	if keyword == "" {
		return "", ""
	}
	m := l.fields()
	if strings.Contains(keyword, "@") {
		emailIndex, _ = m.BlindIndex(fieldcrypt.FieldUserEmail, keyword)
		return "", emailIndex
	}
	digits := fieldcrypt.Normalize(fieldcrypt.FieldUserPhone, keyword)
	if len(digits) >= 7 && len(digits) <= 20 {
		phoneIndex, _ = m.BlindIndex(fieldcrypt.FieldUserPhone, keyword)
	}
	return phoneIndex, ""
}

// BackfillUserEncryption encrypts legacy plaintext personal information and
// derives blind indexes. It is idempotent and safe to re-run after a rollback.
func (l *Logic) BackfillUserEncryption(ctx context.Context) (map[string]int, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	users, err := store.AllUsers(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	stats := map[string]int{"scanned": 0, "encrypted": 0, "skipped": 0}
	m := l.fields()
	for _, u := range users {
		stats["scanned"]++
		emailPlain, err := m.Decrypt(fieldcrypt.FieldUserEmail, u.Email)
		if err != nil {
			return nil, errcode.CryptoUnavailable.Wrap(err)
		}
		phonePlain, err := m.Decrypt(fieldcrypt.FieldUserPhone, u.Phone)
		if err != nil {
			return nil, errcode.CryptoUnavailable.Wrap(err)
		}
		emailCipher, emailIndex, phoneCipher, phoneIndex, err := l.sealContact(emailPlain, phonePlain)
		if err != nil {
			return nil, errcode.CryptoUnavailable.Wrap(err)
		}
		if emailCipher == u.Email && emailIndex == u.EmailIndex && phoneCipher == u.Phone && phoneIndex == u.PhoneIndex {
			stats["skipped"]++
			continue
		}
		if err := store.UpdateUserEncryptedFields(ctx, u.ID, emailCipher, emailIndex, phoneCipher, phoneIndex); err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		stats["encrypted"]++
	}
	return stats, nil
}
