package logic

import (
	"context"
	"fmt"
	"net"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// DeviceNodeView mirrors a cluster node.
type DeviceNodeView struct {
	ID              string     `json:"id"`
	Name            string     `json:"name"`
	Role            string     `json:"role"`
	Status          string     `json:"status"`
	Endpoint        string     `json:"endpoint"`
	LastHeartbeatAt *time.Time `json:"lastHeartbeatAt"`
}

// DeviceView is the full device detail expected by the console, including
// health, cluster, quota, pool and version metadata. No credentials or key
// material are ever exposed.
type DeviceView struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Vendor   string `json:"vendor"`
	Model    string `json:"model"`
	Protocol string `json:"protocol"`
	Endpoint string `json:"endpoint"`
	SlotID   string `json:"slotId"`
	Enabled  bool   `json:"enabled"`
	Status   string `json:"status"`
	Health   struct {
		LastHeartbeatAt     *time.Time `json:"lastHeartbeatAt"`
		LatencyMs           int        `json:"latencyMs"`
		ConsecutiveFailures int        `json:"consecutiveFailures"`
		Message             string     `json:"message,omitempty"`
	} `json:"health"`
	Cluster struct {
		Mode  string           `json:"mode"`
		Nodes []DeviceNodeView `json:"nodes"`
	} `json:"cluster"`
	Quota struct {
		SessionsUsed int `json:"sessionsUsed"`
		SessionsMax  int `json:"sessionsMax"`
		KeysUsed     int `json:"keysUsed"`
		KeysMax      int `json:"keysMax"`
	} `json:"quota"`
	Pool struct {
		Size      int `json:"size"`
		TimeoutMs int `json:"timeoutMs"`
		Retry     int `json:"retry"`
	} `json:"pool"`
	Versions struct {
		Firmware string `json:"firmware"`
		Driver   string `json:"driver"`
		SDK      string `json:"sdk"`
	} `json:"versions"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// DeviceNodeInput is one cluster node in create/update requests.
type DeviceNodeInput struct {
	NodeID   string `json:"id"`
	Name     string `json:"name"`
	Role     string `json:"role"`
	Status   string `json:"status"`
	Endpoint string `json:"endpoint"`
}

// DeviceInput is the create/update payload.
type DeviceInput struct {
	Name        string            `json:"name"`
	Vendor      string            `json:"vendor"`
	Model       string            `json:"model"`
	Protocol    string            `json:"protocol"`
	Endpoint    string            `json:"endpoint"`
	SlotID      string            `json:"slotId"`
	Enabled     *bool             `json:"enabled"`
	PoolSize    int               `json:"poolSize"`
	TimeoutMs   int               `json:"timeoutMs"`
	Retry       int               `json:"retry"`
	SessionsMax int               `json:"sessionsMax"`
	KeysMax     int               `json:"keysMax"`
	Firmware    string            `json:"firmware"`
	Driver      string            `json:"driver"`
	SDK         string            `json:"sdk"`
	ClusterMode string            `json:"clusterMode"`
	Nodes       []DeviceNodeInput `json:"nodes"`
}

var deviceProtocols = map[string]bool{"SDF": true, "PKCS11": true}
var clusterModes = map[string]bool{"standalone": true, "active_standby": true, "cluster": true}

func (l *Logic) deviceView(ctx context.Context, d entity.CryptoDevice) (DeviceView, error) {
	store := l.Store()
	view := DeviceView{
		ID: d.ID, Name: d.Name, Vendor: d.Vendor, Model: d.Model, Protocol: d.Protocol,
		Endpoint: d.Endpoint, SlotID: d.SlotID, Enabled: d.Enabled, Status: d.Status,
		CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt,
	}
	view.Health.LastHeartbeatAt = d.LastHeartbeatAt
	view.Health.LatencyMs = d.LatencyMs
	view.Health.ConsecutiveFailures = d.ConsecutiveFailure
	view.Health.Message = d.HealthMessage
	view.Cluster.Mode = d.ClusterMode
	view.Cluster.Nodes = []DeviceNodeView{}
	view.Quota.SessionsUsed = 0
	view.Quota.SessionsMax = d.SessionsMax
	view.Quota.KeysMax = d.KeysMax
	view.Pool.Size = d.PoolSize
	view.Pool.TimeoutMs = d.TimeoutMs
	view.Pool.Retry = d.Retry
	view.Versions.Firmware = d.Firmware
	view.Versions.Driver = d.Driver
	view.Versions.SDK = d.SDK
	if store == nil {
		return view, nil
	}
	nodes, err := store.DeviceNodes(ctx, d.ID)
	if err != nil {
		return view, errcode.Internal.Wrap(err)
	}
	for _, n := range nodes {
		view.Cluster.Nodes = append(view.Cluster.Nodes, DeviceNodeView{
			ID: n.NodeID, Name: n.Name, Role: n.Role, Status: n.Status, Endpoint: n.Endpoint,
			LastHeartbeatAt: n.LastHeartbeatAt,
		})
	}
	keys, err := l.Crypto.Keys(ctx)
	if err == nil {
		for _, k := range keys {
			if k.Status != "destroyed" {
				view.Quota.KeysUsed++
			}
		}
	}
	return view, nil
}

// ListDevices returns all registered devices.
func (l *Logic) ListDevices(ctx context.Context) ([]DeviceView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	devices, err := store.ListDevices(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]DeviceView, 0, len(devices))
	for _, d := range devices {
		view, err := l.deviceView(ctx, d)
		if err != nil {
			return nil, err
		}
		out = append(out, view)
	}
	return out, nil
}

// GetDevice returns one device with cluster nodes and quota.
func (l *Logic) GetDevice(ctx context.Context, id int64) (*DeviceView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	d, err := store.DeviceByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if d == nil {
		return nil, errcode.NotFound
	}
	view, err := l.deviceView(ctx, *d)
	if err != nil {
		return nil, err
	}
	return &view, nil
}

func normalizeDevice(in DeviceInput) (entity.CryptoDevice, []entity.CryptoDeviceNode, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 128 {
		return entity.CryptoDevice{}, nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 128 字"})
	}
	protocol := strings.ToUpper(strings.TrimSpace(in.Protocol))
	if !deviceProtocols[protocol] {
		return entity.CryptoDevice{}, nil, errcode.InvalidArgument.WithDetails(map[string]string{"protocol": "必须为 SDF 或 PKCS11"})
	}
	endpoint := strings.TrimSpace(in.Endpoint)
	if endpoint == "" {
		return entity.CryptoDevice{}, nil, errcode.InvalidArgument.WithDetails(map[string]string{"endpoint": "不能为空"})
	}
	mode := strings.TrimSpace(in.ClusterMode)
	if mode == "" {
		mode = "standalone"
	}
	if !clusterModes[mode] {
		return entity.CryptoDevice{}, nil, errcode.InvalidArgument.WithDetails(map[string]string{"clusterMode": "必须为 standalone/active_standby/cluster"})
	}
	pool := in.PoolSize
	if pool <= 0 {
		pool = 2
	}
	timeout := in.TimeoutMs
	if timeout <= 0 {
		timeout = 3000
	}
	sessions := in.SessionsMax
	if sessions <= 0 {
		sessions = 32
	}
	keys := in.KeysMax
	if keys <= 0 {
		keys = 1024
	}
	dev := entity.CryptoDevice{
		Name: name, Vendor: strings.TrimSpace(in.Vendor), Model: strings.TrimSpace(in.Model),
		Protocol: protocol, Endpoint: endpoint, SlotID: strings.TrimSpace(in.SlotID),
		PoolSize: pool, TimeoutMs: timeout, Retry: in.Retry, SessionsMax: sessions, KeysMax: keys,
		Firmware: strings.TrimSpace(in.Firmware), Driver: strings.TrimSpace(in.Driver), SDK: strings.TrimSpace(in.SDK),
		ClusterMode: mode, Status: "disconnected",
	}
	nodes := make([]entity.CryptoDeviceNode, 0, len(in.Nodes))
	for _, n := range in.Nodes {
		nodeID := strings.TrimSpace(n.NodeID)
		if nodeID == "" {
			continue
		}
		role := strings.TrimSpace(n.Role)
		if role != "standby" {
			role = "active"
		}
		status := strings.TrimSpace(n.Status)
		if status == "" {
			status = "disconnected"
		}
		nodes = append(nodes, entity.CryptoDeviceNode{
			NodeID: nodeID, Name: strings.TrimSpace(n.Name), Role: role, Status: status, Endpoint: strings.TrimSpace(n.Endpoint),
		})
	}
	if mode == "standalone" && len(nodes) > 0 {
		nodes = nil
	}
	return dev, nodes, nil
}

// CreateDevice registers a device.
func (l *Logic) CreateDevice(ctx context.Context, p *authctx.Principal, in DeviceInput) (*DeviceView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	dev, nodes, err := normalizeDevice(in)
	if err != nil {
		return nil, err
	}
	if old, err := store.DeviceByName(ctx, dev.Name); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if old != nil {
		return nil, errcode.Conflict.WithDetails(map[string]string{"name": "设备名称已存在"})
	}
	if in.Enabled != nil {
		dev.Enabled = *in.Enabled
	} else {
		dev.Enabled = true
	}
	now := time.Now().UTC()
	dev.CreatedAt, dev.UpdatedAt = now, now
	var id int64
	if err := store.Tx(ctx, func(q dao.Querier) error {
		newID, err := store.InsertDevice(ctx, q, &dev)
		if err != nil {
			return err
		}
		id = newID
		if len(nodes) > 0 {
			return store.ReplaceDeviceNodes(ctx, q, newID, nodes)
		}
		return nil
	}); err != nil {
		if isDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"name": "设备名称已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDeviceCreated, "crypto_device", idStr(id))
	ev.Detail = map[string]any{"name": dev.Name, "protocol": dev.Protocol, "endpoint": dev.Endpoint, "operator": p.Username}
	l.record(ctx, ev)
	return l.GetDevice(ctx, id)
}

// UpdateDevice edits device metadata. Omitted fields keep their current value.
func (l *Logic) UpdateDevice(ctx context.Context, p *authctx.Principal, id int64, in DeviceInput) (*DeviceView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	current, err := store.DeviceByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if current == nil {
		return nil, errcode.NotFound
	}
	merged := DeviceInput{
		Name: current.Name, Vendor: current.Vendor, Model: current.Model, Protocol: current.Protocol,
		Endpoint: current.Endpoint, SlotID: current.SlotID, PoolSize: current.PoolSize, TimeoutMs: current.TimeoutMs,
		Retry: current.Retry, SessionsMax: current.SessionsMax, KeysMax: current.KeysMax, Firmware: current.Firmware,
		Driver: current.Driver, SDK: current.SDK, ClusterMode: current.ClusterMode,
	}
	if s := strings.TrimSpace(in.Name); s != "" {
		merged.Name = s
	}
	if s := strings.TrimSpace(in.Vendor); s != "" {
		merged.Vendor = s
	}
	if s := strings.TrimSpace(in.Model); s != "" {
		merged.Model = s
	}
	if s := strings.TrimSpace(in.Protocol); s != "" {
		merged.Protocol = s
	}
	if s := strings.TrimSpace(in.Endpoint); s != "" {
		merged.Endpoint = s
	}
	if s := strings.TrimSpace(in.SlotID); s != "" {
		merged.SlotID = s
	}
	if in.PoolSize > 0 {
		merged.PoolSize = in.PoolSize
	}
	if in.TimeoutMs > 0 {
		merged.TimeoutMs = in.TimeoutMs
	}
	if in.Retry >= 0 {
		merged.Retry = in.Retry
	}
	if in.SessionsMax > 0 {
		merged.SessionsMax = in.SessionsMax
	}
	if in.KeysMax > 0 {
		merged.KeysMax = in.KeysMax
	}
	if s := strings.TrimSpace(in.Firmware); s != "" {
		merged.Firmware = s
	}
	if s := strings.TrimSpace(in.Driver); s != "" {
		merged.Driver = s
	}
	if s := strings.TrimSpace(in.SDK); s != "" {
		merged.SDK = s
	}
	if s := strings.TrimSpace(in.ClusterMode); s != "" {
		merged.ClusterMode = s
	}
	if in.Nodes != nil {
		merged.Nodes = in.Nodes
	}
	dev, nodes, err := normalizeDevice(merged)
	if err != nil {
		return nil, err
	}
	dev.ID = id
	dev.Enabled = current.Enabled
	if in.Enabled != nil {
		dev.Enabled = *in.Enabled
	}
	dev.Status = current.Status
	dev.UpdatedAt = time.Now().UTC()
	if other, err := store.DeviceByName(ctx, dev.Name); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if other != nil && other.ID != id {
		return nil, errcode.Conflict.WithDetails(map[string]string{"name": "设备名称已存在"})
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		if err := store.UpdateDevice(ctx, q, &dev); err != nil {
			return err
		}
		if in.Nodes != nil {
			return store.ReplaceDeviceNodes(ctx, q, id, nodes)
		}
		return nil
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDeviceUpdated, "crypto_device", idStr(id))
	ev.Detail = map[string]any{"name": dev.Name, "operator": p.Username}
	l.record(ctx, ev)
	return l.GetDevice(ctx, id)
}

// DeleteDevice removes a device registration (not the physical device).
func (l *Logic) DeleteDevice(ctx context.Context, p *authctx.Principal, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	dev, err := store.DeviceByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if dev == nil {
		return errcode.NotFound
	}
	if err := store.Tx(ctx, func(q dao.Querier) error { return store.DeleteDevice(ctx, q, id) }); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDeviceDeleted, "crypto_device", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"name": dev.Name, "operator": p.Username}
	l.record(ctx, ev)
	return nil
}

// DeviceTestResult is the outcome of an on-demand connectivity probe.
type DeviceTestResult struct {
	Reachable bool      `json:"reachable"`
	LatencyMs int       `json:"latencyMs"`
	TestedAt  time.Time `json:"testedAt"`
	Message   string    `json:"message"`
}

// TestDevice probes the configured endpoint and updates health metadata. A
// vendor adapter may override this with a real session handshake; without one,
// the probe only verifies network reachability and never fakes device identity.
func (l *Logic) TestDevice(ctx context.Context, id int64) (*DeviceTestResult, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	dev, err := store.DeviceByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if dev == nil {
		return nil, errcode.NotFound
	}
	now := time.Now().UTC()
	result := DeviceTestResult{TestedAt: now}
	status := "disconnected"
	message := ""
	latency := 0
	if strings.HasPrefix(strings.ToLower(dev.Endpoint), "simulator://") {
		if l.Cfg.IsProd() {
			message = "生产模式不允许模拟设备端点"
		} else {
			result.Reachable = true
			status = "connected"
			message = "模拟设备端点可用（真机适配器未注册）"
		}
	} else {
		host := strings.TrimSpace(dev.Endpoint)
		if !strings.Contains(host, ":") {
			host += ":443"
		}
		timeout := time.Duration(dev.TimeoutMs) * time.Millisecond
		start := time.Now()
		conn, dialErr := net.DialTimeout("tcp", host, timeout)
		latency = int(time.Since(start).Milliseconds())
		if dialErr != nil {
			message = "连接失败: " + dialErr.Error()
		} else {
			_ = conn.Close()
			result.Reachable = true
			status = "connected"
			message = "TCP 可达；设备协议握手需厂商适配器联调"
		}
	}
	result.LatencyMs = latency
	result.Message = message
	failures := 0
	if !result.Reachable {
		failures = dev.ConsecutiveFailure + 1
	}
	if err := store.UpdateDeviceHealth(ctx, id, status, latency, failures, message, now); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDeviceTested, "crypto_device", idStr(id))
	ev.Result = consts.ResultSuccess
	if !result.Reachable {
		ev.Result = consts.ResultFailure
	}
	ev.Detail = map[string]any{"reachable": result.Reachable, "latencyMs": latency, "message": message}
	l.record(ctx, ev)
	if !result.Reachable {
		return &result, nil
	}
	return &result, nil
}

// DescribeDevice returns a human readable summary used by audit details.
func (l *Logic) DescribeDevice(dev entity.CryptoDevice) string {
	return fmt.Sprintf("%s/%s/%s", dev.Name, dev.Vendor, dev.Protocol)
}
