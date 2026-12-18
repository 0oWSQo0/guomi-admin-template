package ukey

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Binding maps one UKey certificate fingerprint to one account. V1.1
// Iteration 0 keeps the skeleton file-backed so that no migration or
// published schema changes are needed; production V1.1 stores the same fields
// in sys_ukey_binding.
type Binding struct {
	Fingerprint string     `json:"fingerprint"`
	Subject     string     `json:"subject"`
	Issuer      string     `json:"issuer"`
	Serial      string     `json:"serial"`
	UserID      int64      `json:"userId"`
	Username    string     `json:"username"`
	Label       string     `json:"label"`
	BoundAt     time.Time  `json:"boundAt"`
	LastUsedAt  *time.Time `json:"lastUsedAt,omitempty"`
}

type bindingFile struct {
	Version  int       `json:"version"`
	Bindings []Binding `json:"bindings"`
}

type fileBindingStore struct {
	path string
	mu   sync.Mutex
	data bindingFile
}

func newFileBindingStore(path string) (*fileBindingStore, error) {
	if path == "" {
		return nil, fmt.Errorf("%w: bindingsFile 不能为空", ErrInvalidInput)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, fmt.Errorf("创建 UKey 绑定目录: %w", err)
	}
	s := &fileBindingStore{path: path, data: bindingFile{Version: 1}}
	raw, err := os.ReadFile(path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return s, nil
	case err != nil:
		return nil, fmt.Errorf("读取 UKey 绑定文件: %w", err)
	}
	if err := json.Unmarshal(raw, &s.data); err != nil {
		return nil, fmt.Errorf("解析 UKey 绑定文件: %w", err)
	}
	if s.data.Version != 1 {
		return nil, fmt.Errorf("不支持的 UKey 绑定文件版本 %d", s.data.Version)
	}
	seen := map[string]bool{}
	for _, b := range s.data.Bindings {
		if b.Fingerprint == "" || b.UserID <= 0 || seen[b.Fingerprint] {
			return nil, fmt.Errorf("UKey 绑定文件包含非法或重复记录")
		}
		seen[b.Fingerprint] = true
	}
	return s, nil
}

func (s *fileBindingStore) byFingerprint(fingerprint string) (*Binding, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Bindings {
		if s.data.Bindings[i].Fingerprint == fingerprint {
			b := s.data.Bindings[i]
			return &b, nil
		}
	}
	return nil, ErrNotBound
}

func (s *fileBindingStore) byUser(userID int64) []Binding {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Binding{}
	for _, b := range s.data.Bindings {
		if b.UserID == userID {
			out = append(out, b)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].BoundAt.Before(out[j].BoundAt) })
	return out
}

func (s *fileBindingStore) put(b Binding) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Bindings {
		existing := &s.data.Bindings[i]
		if existing.Fingerprint != b.Fingerprint {
			continue
		}
		if existing.UserID != b.UserID {
			return ErrBindingConflict
		}
		existing.Subject = b.Subject
		existing.Issuer = b.Issuer
		existing.Serial = b.Serial
		existing.Username = b.Username
		existing.Label = b.Label
		return s.saveLocked()
	}
	s.data.Bindings = append(s.data.Bindings, b)
	return s.saveLocked()
}

func (s *fileBindingStore) touch(fingerprint string, at time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Bindings {
		if s.data.Bindings[i].Fingerprint == fingerprint {
			s.data.Bindings[i].LastUsedAt = &at
			return s.saveLocked()
		}
	}
	return ErrNotBound
}

func (s *fileBindingStore) delete(userID int64, fingerprint string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Bindings {
		if s.data.Bindings[i].Fingerprint != fingerprint {
			continue
		}
		if s.data.Bindings[i].UserID != userID {
			return ErrNotBound
		}
		s.data.Bindings = append(s.data.Bindings[:i], s.data.Bindings[i+1:]...)
		return s.saveLocked()
	}
	return ErrNotBound
}

func (s *fileBindingStore) saveLocked() error {
	raw, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp, s.path); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}
