package baseline

import "testing"

func TestBaselineIsLocked(t *testing.T) {
	items := Items()
	if len(items) != 64 {
		t.Fatalf("expected 64 items, got %d", len(items))
	}
	if MandatoryCount() != 39 {
		t.Fatalf("expected 39 mandatory items, got %d", MandatoryCount())
	}
	seen := map[int]bool{}
	for _, it := range items {
		if it.ID < 1 || it.ID > 64 {
			t.Fatalf("item id out of range: %d", it.ID)
		}
		if seen[it.ID] {
			t.Fatalf("duplicate item id: %d", it.ID)
		}
		seen[it.ID] = true
		if it.Category == "" || it.Title == "" || it.Requirement == "" {
			t.Fatalf("item %d is incomplete", it.ID)
		}
		if it.Weight <= 0 {
			t.Fatalf("item %d has invalid weight", it.ID)
		}
	}
	if Version != "baseline-v1.0" {
		t.Fatalf("unexpected baseline version %q", Version)
	}
}
