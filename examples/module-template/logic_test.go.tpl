package logic

import "testing"

// TestValidate__Module__RecordInput is a pure unit test that runs right after
// copying the template, before any database or router wiring.
func TestValidate__Module__RecordInput(t *testing.T) {
	cases := []struct {
		name    string
		in      __Module__RecordInput
		wantErr bool
	}{
		{"ok", __Module__RecordInput{Title: "示例记录", Note: "说明"}, false},
		{"empty title", __Module__RecordInput{Title: "  "}, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := validate__Module__RecordInput(tc.in)
			if tc.wantErr && err == nil {
				t.Fatal("expected validation error")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}
