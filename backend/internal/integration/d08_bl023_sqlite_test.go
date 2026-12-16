package integration_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"gmcms.local/server/internal/logic"
	_ "gmcms.local/server/internal/modules/example"
)

type cryptoAlertItem struct {
	ID             int64  `json:"id"`
	Type           string `json:"type"`
	Severity       string `json:"severity"`
	Title          string `json:"title"`
	Message        string `json:"message"`
	SourceType     string `json:"sourceType"`
	SourceID       int64  `json:"sourceId"`
	SourceName     string `json:"sourceName"`
	OccurredAt     string `json:"occurredAt"`
	Status         string `json:"status"`
	AcknowledgedBy string `json:"acknowledgedBy"`
	ClosedBy       string `json:"closedBy"`
}

// D-08: password-service alerts can be listed, acknowledged and closed, and the
// lifecycle transitions are enforced.
func TestD08CryptoAlertLifecycle(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	ctx := context.Background()

	certAlert, err := h.logic.RaiseCryptoAlert(ctx, logic.RaiseCryptoAlertInput{
		Type: logic.AlertTypeCertExpiring, Severity: logic.AlertSeverityHigh,
		Title: "证书即将到期：SM2 签名证书", Message: "证书将在 7 天内到期",
		SourceType: logic.AlertSourceCertificate, SourceID: 7, SourceName: "SM2 签名证书",
	})
	if err != nil || certAlert == nil {
		t.Fatalf("创建证书告警失败: %v", err)
	}
	// The same source/type deduplicates while the alert stays open.
	if dup, err := h.logic.RaiseCryptoAlert(ctx, logic.RaiseCryptoAlertInput{
		Type: logic.AlertTypeCertExpiring, Severity: logic.AlertSeverityHigh,
		Title: "重复告警", SourceType: logic.AlertSourceCertificate, SourceID: 7,
	}); err != nil || dup != nil {
		t.Fatalf("重复告警应被去重: %v %+v", err, dup)
	}
	if _, err := h.logic.RaiseCryptoAlert(ctx, logic.RaiseCryptoAlertInput{
		Type: logic.AlertTypeDeviceDegraded, Severity: logic.AlertSeverityCritical,
		Title: "密码服务降级：soft", Message: "HSM 不可用",
		SourceType: logic.AlertSourceDevice, SourceName: "soft",
	}); err != nil {
		t.Fatalf("创建设备告警失败: %v", err)
	}

	list := decode[[]cryptoAlertItem](t, h.must("GET", "/api/v1/crypto/alerts", admin, nil, http.StatusOK).Data)
	if len(list) != 2 {
		t.Fatalf("告警列表应为 2 条，实际 %d", len(list))
	}
	if list[0].Status != logic.AlertStatusOpen || list[0].Severity == "" {
		t.Fatalf("告警字段不完整: %+v", list[0])
	}
	if got := decode[[]cryptoAlertItem](t, h.must("GET", "/api/v1/crypto/alerts?status=open&severity=critical", admin, nil, http.StatusOK).Data); len(got) != 1 {
		t.Fatalf("过滤应命中 1 条，实际 %d", len(got))
	}
	if status, _ := h.call("GET", "/api/v1/crypto/alerts?status=bad", admin, nil); status != http.StatusBadRequest {
		t.Fatalf("非法状态过滤应返回 400，实际 %d", status)
	}

	path := fmt.Sprintf("/api/v1/crypto/alerts/%d", certAlert.ID)
	ack := decode[cryptoAlertItem](t, h.must("POST", path+"/ack", admin, nil, http.StatusOK).Data)
	if ack.Status != logic.AlertStatusAcknowledged || ack.AcknowledgedBy == "" {
		t.Fatalf("确认后状态不正确: %+v", ack)
	}
	if status, env := h.call("POST", path+"/ack", admin, nil); status != http.StatusConflict || env.Code != "CONFLICT" {
		t.Fatalf("重复确认应返回 409，实际 %d %s", status, env.Code)
	}
	closed := decode[cryptoAlertItem](t, h.must("POST", path+"/close", admin, nil, http.StatusOK).Data)
	if closed.Status != logic.AlertStatusClosed || closed.ClosedBy == "" {
		t.Fatalf("关闭后状态不正确: %+v", closed)
	}
	if status, _ := h.call("POST", path+"/close", admin, nil); status != http.StatusConflict {
		t.Fatalf("重复关闭应返回 409，实际 %d", status)
	}
	if status, _ := h.call("POST", "/api/v1/crypto/alerts/999999/ack", admin, nil); status != http.StatusNotFound {
		t.Fatalf("不存在的告警应返回 404，实际 %d", status)
	}

	// A business user has no alert permission.
	roles := roleIDsByCode(t, h, admin)
	createTestUser(t, h, admin, "alertbiz", "告警业务用户", "Biz#Alert2026", []int64{roles["biz_user"]})
	biz := h.login("alertbiz", "Biz#Alert2026")
	changePassword(t, h, biz, "Biz#Alert2026", "Biz#Alert2027")
	if status, _ := h.call("GET", "/api/v1/crypto/alerts", biz, nil); status != http.StatusForbidden {
		t.Fatalf("业务用户不应看到密码告警，实际 %d", status)
	}
}

type moduleRouteItem struct {
	Module     string `json:"module"`
	Method     string `json:"method"`
	Pattern    string `json:"pattern"`
	Permission string `json:"permission"`
}

type moduleMenuItem struct {
	Code string `json:"code"`
	Path string `json:"path"`
}

type moduleItem struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Permissions []string          `json:"permissions"`
	Routes      []moduleRouteItem `json:"routes"`
	Menus       []moduleMenuItem  `json:"menus"`
}

// D-16: the manual detection entry runs the alert probes and is idempotent.
func TestD16CryptoAlertDetect(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")

	first := decode[struct {
		CheckedAt           string            `json:"checkedAt"`
		ProviderHealthy     bool              `json:"providerHealthy"`
		CertificatesChecked int               `json:"certificatesChecked"`
		Created             int               `json:"created"`
		Alerts              []cryptoAlertItem `json:"alerts"`
	}](t, h.must("POST", "/api/v1/crypto/alerts/detect", admin, nil, http.StatusOK).Data)
	if first.CheckedAt == "" {
		t.Fatal("检测结果必须包含 checkedAt")
	}
	if first.Alerts == nil {
		t.Fatal("检测结果必须以数组返回 alerts")
	}
	// Soft provider is healthy and no certificate is near expiry, so a second
	// run must not create duplicated alerts.
	second := decode[struct {
		Created int `json:"created"`
	}](t, h.must("POST", "/api/v1/crypto/alerts/detect", admin, nil, http.StatusOK).Data)
	if second.Created != 0 {
		t.Fatalf("重复检测不应重复生成告警，实际 %d", second.Created)
	}

	roles := roleIDsByCode(t, h, admin)
	createTestUser(t, h, admin, "detectbiz", "检测业务用户", "Biz#Detect2026", []int64{roles["biz_user"]})
	biz := h.login("detectbiz", "Biz#Detect2026")
	changePassword(t, h, biz, "Biz#Detect2026", "Biz#Detect2027")
	if status, _ := h.call("POST", "/api/v1/crypto/alerts/detect", biz, nil); status != http.StatusForbidden {
		t.Fatalf("业务用户不应触发告警检测，实际 %d", status)
	}
}

// BL-023: the example module is registered, exposes its descriptor through the
// module endpoints and contributes permission codes without a router edit.

func TestBL023ModuleRegistryEndpoints(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")

	modulesPayload := decode[struct {
		Modules []moduleItem `json:"modules"`
	}](t, h.must("GET", "/api/v1/modules", admin, nil, http.StatusOK).Data)

	var example *moduleItem
	for i := range modulesPayload.Modules {
		if modulesPayload.Modules[i].ID == "example" {
			example = &modulesPayload.Modules[i]
		}
	}
	if example == nil {
		t.Fatal("示例模块未注册到 modules.Registry")
	}
	if len(example.Routes) == 0 || example.Routes[0].Pattern == "" || example.Routes[0].Permission == "" {
		t.Fatalf("示例模块必须声明路由与权限码: %+v", example.Routes)
	}
	if len(example.Menus) == 0 {
		t.Fatal("示例模块必须声明菜单")
	}

	routesPayload := decode[struct {
		Routes []moduleRouteItem `json:"routes"`
	}](t, h.must("GET", "/api/v1/modules/routes", admin, nil, http.StatusOK).Data)
	found := false
	for _, route := range routesPayload.Routes {
		if route.Module == "example" && route.Pattern == "/api/v1/examples/contracts" && route.Method == "GET" {
			found = true
		}
	}
	if !found {
		t.Fatalf("模块路由清单缺少示例路由: %+v", routesPayload.Routes)
	}

	// Module permissions are seeded automatically from the registry.
	catalog := decode[struct {
		Permissions []struct {
			Code string `json:"code"`
		} `json:"permissions"`
	}](t, h.must("GET", "/api/v1/roles/catalog", admin, nil, http.StatusOK).Data)
	hasPerm := false
	for _, p := range catalog.Permissions {
		if p.Code == "example:contract:view" {
			hasPerm = true
		}
	}
	if !hasPerm {
		t.Fatal("模块权限码必须自动进入权限目录")
	}
}
