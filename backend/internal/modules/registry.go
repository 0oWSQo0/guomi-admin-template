// Package modules lets a business module register its routes, permissions and
// menus without editing the core router (BL-023).
package modules

import (
	"net/http"
	"sync"
)

// Route is one HTTP endpoint contributed by a module.
type Route struct {
	Method     string
	Pattern    string
	Permission string
	Handler    http.Handler
}

// Menu is one navigation entry contributed by a module.
type Menu struct {
	Code   string `json:"code"`
	Parent string `json:"parent,omitempty"`
	Name   string `json:"name"`
	Path   string `json:"path"`
}

// Module describes a registered business module.
type Module struct {
	ID          string
	Name        string
	Permissions []string
	Routes      []Route
	Menus       []Menu
}

var (
	mu       sync.RWMutex
	registry []Module
)

// Register adds a module to the process-wide registry. Module packages call it
// from init(); the server mounts modules.All() once at startup.
func Register(m Module) {
	mu.Lock()
	defer mu.Unlock()
	registry = append(registry, m)
}

// All returns a snapshot of the registered modules.
func All() []Module {
	mu.RLock()
	defer mu.RUnlock()
	out := make([]Module, len(registry))
	copy(out, registry)
	return out
}
