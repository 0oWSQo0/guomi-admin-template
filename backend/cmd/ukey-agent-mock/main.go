// Command ukey-agent-mock is a local-agent stand-in for the V1.1 UKey
// challenge-response contract. It generates a mock SM2 CA/leaf, stores the
// private key locally (0600) and drives the backend endpoints. It never talks
// to a real token.
//
//	gm_ukey_agent_mock gen -dir ./ukey-demo -name alice
//	gm_ukey_agent_mock login -server http://127.0.0.1:8080 -dir ./ukey-demo
//	gm_ukey_agent_mock bind -server http://127.0.0.1:8080 -dir ./ukey-demo -cookie "$GM_SESSION"
package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/emmansun/gmsm/sm2"
	"github.com/emmansun/gmsm/smx509"

	"gmcms.local/server/internal/pkg/ukey"
	"gmcms.local/server/internal/pkg/ukey/mockagent"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "错误:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	command := ""
	if len(args) > 0 {
		command = args[0]
		args = args[1:]
	}
	switch command {
	case "gen":
		return gen(args)
	case "login":
		return login(args)
	case "bind":
		return bind(args)
	default:
		return errors.New("用法: gm_ukey_agent_mock gen|login|bind [flags]")
	}
}

func gen(args []string) error {
	fs := flag.NewFlagSet("gen", flag.ExitOnError)
	dir := fs.String("dir", "ukey-demo", "输出目录")
	name := fs.String("name", "mock-ukey-user", "证书 CommonName")
	_ = fs.Parse(args)
	id, err := mockagent.New(*name)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(*dir, 0o700); err != nil {
		return err
	}
	keyDER, err := smx509.MarshalPKCS8PrivateKey(id.LeafPrivate)
	if err != nil {
		return err
	}
	files := map[string]struct {
		data []byte
		mode os.FileMode
	}{
		"ca.pem":   {id.CAPEM(), 0o644},
		"leaf.pem": {pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: id.Leaf.Raw}), 0o644},
		"leaf.key": {pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: keyDER}), 0o600},
	}
	for name, f := range files {
		if err := os.WriteFile(filepath.Join(*dir, name), f.data, f.mode); err != nil {
			return err
		}
	}
	now := time.Now().UTC()
	crl, err := id.CRLPEM(false, now.Add(-time.Hour), now.Add(24*time.Hour))
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(*dir, "crl.pem"), crl, 0o644); err != nil {
		return err
	}
	fmt.Printf("已生成 mock UKey: %s\n", *dir)
	fmt.Printf("  信任根: %s\n  CRL: %s\n  证书: %s\n", filepath.Join(*dir, "ca.pem"),
		filepath.Join(*dir, "crl.pem"), filepath.Join(*dir, "leaf.pem"))
	fmt.Println("服务端启用示例:")
	fmt.Println("  GM_UKEY_ENABLED=true GM_UKEY_TRUST_ROOTS=" + filepath.Join(*dir, "ca.pem") +
		" GM_UKEY_CRL_FILE=" + filepath.Join(*dir, "crl.pem"))
	return nil
}

func login(args []string) error {
	fs := flag.NewFlagSet("login", flag.ExitOnError)
	server := fs.String("server", "http://127.0.0.1:8080", "后端地址")
	dir := fs.String("dir", "ukey-demo", "身份目录")
	username := fs.String("username", "", "可选用户名提示")
	_ = fs.Parse(args)
	id, err := load(*dir)
	if err != nil {
		return err
	}
	challenge, err := requestChallenge(*server, "/api/v1/auth/ukey/challenge", map[string]any{
		"certChain": id.ChainPEM(), "username": *username,
	}, "")
	if err != nil {
		return err
	}
	signature, err := sign(id, challenge.Message)
	if err != nil {
		return err
	}
	data, cookie, err := post(*server, "/api/v1/auth/ukey/login", map[string]any{
		"challengeId": challenge.ChallengeID, "certChain": id.ChainPEM(), "signature": signature,
	}, "")
	if err != nil {
		return err
	}
	fmt.Printf("登录成功: %s\n", strings.TrimSpace(string(data)))
	if cookie != "" {
		fmt.Printf("会话 Cookie: %s\n", cookie)
	}
	return nil
}

func bind(args []string) error {
	fs := flag.NewFlagSet("bind", flag.ExitOnError)
	server := fs.String("server", "http://127.0.0.1:8080", "后端地址")
	dir := fs.String("dir", "ukey-demo", "身份目录")
	cookie := fs.String("cookie", "", "已登录会话 Cookie（gm_session=...）")
	label := fs.String("label", "mock UKey", "绑定标签")
	_ = fs.Parse(args)
	id, err := load(*dir)
	if err != nil {
		return err
	}
	challenge, err := requestChallenge(*server, "/api/v1/auth/ukey/bind/challenge", map[string]any{
		"certChain": id.ChainPEM(),
	}, *cookie)
	if err != nil {
		return err
	}
	signature, err := sign(id, challenge.Message)
	if err != nil {
		return err
	}
	data, _, err := post(*server, "/api/v1/auth/ukey/bind", map[string]any{
		"challengeId": challenge.ChallengeID, "certChain": id.ChainPEM(),
		"signature": signature, "label": *label,
	}, *cookie)
	if err != nil {
		return err
	}
	fmt.Printf("绑定成功: %s\n", strings.TrimSpace(string(data)))
	return nil
}

func load(dir string) (*mockagent.Identity, error) {
	caPEM, err := os.ReadFile(filepath.Join(dir, "ca.pem"))
	if err != nil {
		return nil, err
	}
	ca, err := smx509.ParseCertificatePEM(caPEM)
	if err != nil {
		return nil, err
	}
	leafPEM, err := os.ReadFile(filepath.Join(dir, "leaf.pem"))
	if err != nil {
		return nil, err
	}
	leaf, err := smx509.ParseCertificatePEM(leafPEM)
	if err != nil {
		return nil, err
	}
	keyPEM, err := os.ReadFile(filepath.Join(dir, "leaf.key"))
	if err != nil {
		return nil, err
	}
	block, _ := pem.Decode(keyPEM)
	if block == nil {
		return nil, errors.New("leaf.key 不是 PEM")
	}
	key, err := smx509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, err
	}
	priv, ok := key.(*sm2.PrivateKey)
	if !ok {
		return nil, errors.New("leaf.key 不是 SM2 私钥")
	}
	return &mockagent.Identity{CA: ca, Leaf: leaf, LeafPrivate: priv}, nil
}

func sign(id *mockagent.Identity, message string) (string, error) {
	raw, err := base64.StdEncoding.DecodeString(message)
	if err != nil {
		return "", fmt.Errorf("挑战消息不是 base64: %w", err)
	}
	sig, err := id.Sign(raw)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(sig), nil
}

func requestChallenge(server, path string, payload map[string]any, cookie string) (*ukey.Challenge, error) {
	data, _, err := post(server, path, payload, cookie)
	if err != nil {
		return nil, err
	}
	var out ukey.Challenge
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func post(server, path string, payload map[string]any, cookie string) ([]byte, string, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, "", err
	}
	req, err := http.NewRequest(http.MethodPost, strings.TrimRight(server, "/")+path, bytes.NewReader(body))
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("Content-Type", "application/json")
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, "", err
	}
	var env struct {
		Code    string          `json:"code"`
		Message string          `json:"message"`
		Data    json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(raw, &env); err != nil {
		return nil, "", fmt.Errorf("响应不是 JSON: %s", raw)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || env.Code != "OK" {
		return nil, "", fmt.Errorf("%d %s %s", resp.StatusCode, env.Code, env.Message)
	}
	setCookie := ""
	if c := resp.Header.Get("Set-Cookie"); c != "" {
		setCookie = strings.Split(c, ";")[0]
	}
	return env.Data, setCookie, nil
}
