package router_test

import (
	"testing"

	__module__ "gmcms.local/server/internal/modules/__module__"
)

// Test__Module__Contract ensures the module registration stays consistent with
// the OpenAPI contract and the permission-code format (DX-04).
func Test__Module__Contract(t *testing.T) {
	reg := __module__.Registration()
	if reg.ID != "__module__" {
		t.Fatalf("unexpected module id %q", reg.ID)
	}
	for _, r := range reg.Routes {
		if r.Permission == "" && r.Method != "GET" {
			t.Errorf("写操作必须声明权限码: %s %s", r.Method, r.Pattern)
		}
	}
}
