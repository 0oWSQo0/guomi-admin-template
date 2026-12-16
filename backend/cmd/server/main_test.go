package main

import (
	"testing"

	"gmcms.local/server/internal/pkg/config"
)

func TestDemoSeedAllowedUsesCanonicalProdEnv(t *testing.T) {
	prod := &config.Config{Server: config.ServerConfig{Env: "prod"}}
	if err := demoSeedAllowed(prod, false); err == nil {
		t.Fatal("生产环境（env=prod）必须默认禁止写入演示账号")
	}
	if err := demoSeedAllowed(prod, true); err != nil {
		t.Fatalf("显式 -force 应放行: %v", err)
	}
	for _, env := range []string{"dev", "test"} {
		cfg := &config.Config{Server: config.ServerConfig{Env: env}}
		if err := demoSeedAllowed(cfg, false); err != nil {
			t.Fatalf("%s 环境应允许演示账号: %v", env, err)
		}
	}
}

func TestCLIRotationDisabledInProduction(t *testing.T) {
	prod := &config.Config{Server: config.ServerConfig{Env: "prod"}}
	if err := cliRotationAllowed(prod); err == nil {
		t.Fatal("生产环境必须禁止 CLI 直接轮换密钥")
	}
	test := &config.Config{Server: config.ServerConfig{Env: "test"}}
	if err := cliRotationAllowed(test); err != nil {
		t.Fatalf("非生产环境应允许 CLI 轮换: %v", err)
	}
}
