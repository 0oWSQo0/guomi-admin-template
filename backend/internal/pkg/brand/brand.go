// Package brand loads the replaceable brand manifest (PRD V4.5 P-08).
// The built-in values are placeholders that a deployment MUST override in
// production; the SPA reads them from GET /api/v1/brand and injects UI tokens.
package brand

import (
	"encoding/json"
	"os"
	"strings"
	"sync"
	"time"
)

// Tokens are injected into the SPA as CSS custom properties. Business code
// must never hard-code colours, radii or the product name.
type Tokens struct {
	ColorPrimary    string `json:"colorPrimary"`
	ColorAccent     string `json:"colorAccent"`
	ColorBackground string `json:"colorBackground"`
	Radius          string `json:"radius"`
	FontFamily      string `json:"fontFamily"`
	Motion          string `json:"motion"`
}

// Manifest is the brand.json payload.
type Manifest struct {
	ProductName   string `json:"productName"`
	ProductNameEn string `json:"productNameEn"`
	ShortName     string `json:"shortName"`
	LogoText      string `json:"logoText"`
	LogoURL       string `json:"logoUrl"`
	FaviconURL    string `json:"faviconUrl"`
	ICP           string `json:"icp"`
	PoliceRecord  string `json:"policeRecord"`
	Copyright     string `json:"copyright"`
	SupportEmail  string `json:"supportEmail"`
	Placeholders  bool   `json:"placeholders"`
	Notice        string `json:"notice"`
	Tokens        Tokens `json:"tokens"`
	Source        string `json:"source"`
}

// Default returns the placeholder manifest required by PRD V4.5 §3.7 P-08.
func Default() Manifest {
	return Manifest{
		ProductName:   "国密合规管理平台",
		ProductNameEn: "Guomi Compliance Admin",
		ShortName:     "GuomiAdmin",
		LogoText:      "GM",
		LogoURL:       "",
		FaviconURL:    "",
		ICP:           "京ICP备00000000号-1（占位，生产必须替换）",
		PoliceRecord:  "京公网安备 00000000000000 号（占位，生产必须替换）",
		Copyright:     "© 2026 国密合规管理平台（占位，生产必须替换）",
		SupportEmail:  "support@example.com",
		Placeholders:  true,
		Notice:        "Logo、ICP 备案号与版权主体为占位值，生产环境必须替换",
		Tokens: Tokens{
			ColorPrimary:    "#166534",
			ColorAccent:     "#0f766e",
			ColorBackground: "#f8fafc",
			Radius:          "8px",
			FontFamily:      "-apple-system, 'Noto Sans SC', 'Microsoft YaHei', sans-serif",
			Motion:          "standard",
		},
		Source: "builtin",
	}
}

type cacheEntry struct {
	manifest Manifest
	mtime    time.Time
	size     int64
}

var (
	mu    sync.Mutex
	cache = map[string]cacheEntry{}
)

// Load reads the manifest at path, falling back to the built-in defaults when
// the file is absent. A malformed file is reported so a deployment notices the
// broken override instead of silently shipping placeholder brand data.
func Load(path string) (Manifest, error) {
	path = strings.TrimSpace(path)
	if path == "" {
		return Default(), nil
	}
	info, err := os.Stat(path)
	if err != nil {
		if os.IsNotExist(err) {
			return Default(), nil
		}
		return Manifest{}, err
	}
	mu.Lock()
	if entry, ok := cache[path]; ok && entry.mtime.Equal(info.ModTime()) && entry.size == info.Size() {
		mu.Unlock()
		return entry.manifest, nil
	}
	mu.Unlock()

	raw, err := os.ReadFile(path)
	if err != nil {
		return Manifest{}, err
	}
	m := Default()
	if err := json.Unmarshal(raw, &m); err != nil {
		return Manifest{}, err
	}
	m.Source = path
	// Empty strings fall back to the placeholder so a partial override cannot
	// blank out the product name in the login page.
	def := Default()
	fill(&m.ProductName, def.ProductName)
	fill(&m.ProductNameEn, def.ProductNameEn)
	fill(&m.ShortName, def.ShortName)
	fill(&m.LogoText, def.LogoText)
	fill(&m.ICP, def.ICP)
	fill(&m.Copyright, def.Copyright)
	if m.Tokens.ColorPrimary == "" {
		m.Tokens.ColorPrimary = def.Tokens.ColorPrimary
	}
	if m.Tokens.Radius == "" {
		m.Tokens.Radius = def.Tokens.Radius
	}
	if m.Tokens.FontFamily == "" {
		m.Tokens.FontFamily = def.Tokens.FontFamily
	}
	if m.Tokens.Motion == "" {
		m.Tokens.Motion = def.Tokens.Motion
	}
	mu.Lock()
	cache[path] = cacheEntry{manifest: m, mtime: info.ModTime(), size: info.Size()}
	mu.Unlock()
	return m, nil
}

func fill(dst *string, def string) {
	if strings.TrimSpace(*dst) == "" {
		*dst = def
	}
}
