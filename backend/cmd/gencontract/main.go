// Command gencontract regenerates the frontend contract module from the
// embedded OpenAPI document (BL-005 / BL-068). Run it from backend/:
//
//	go run ./cmd/gencontract
package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"gmcms.local/server/contracts"
)

func main() {
	out := flag.String("out", "../frontend/src/lib/api/contract.generated.ts", "output file")
	flag.Parse()
	data, err := contracts.GeneratedTS()
	if err != nil {
		fmt.Fprintln(os.Stderr, "生成契约类型失败:", err)
		os.Exit(1)
	}
	if err := os.MkdirAll(filepath.Dir(*out), 0o755); err != nil {
		fmt.Fprintln(os.Stderr, "创建目录失败:", err)
		os.Exit(1)
	}
	if err := os.WriteFile(*out, data, 0o644); err != nil {
		fmt.Fprintln(os.Stderr, "写入失败:", err)
		os.Exit(1)
	}
	fmt.Printf("已生成 %s（契约 %s）\n", *out, contracts.Version())
}
