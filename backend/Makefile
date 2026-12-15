# M1 后端常用任务。
.PHONY: build test vet run migrate offline contract clean

BIN := bin/gm_cms

build:
	CGO_ENABLED=0 go build -trimpath -o $(BIN) ./cmd/server

test:
	go test ./...

# 需要 GM_TEST_DSN 指向可清空的测试库（库名含 test）。
integration:
	GM_TEST_DSN="$$GM_TEST_DSN" go test ./internal/integration/ -v

vet:
	gofmt -l . && go vet ./...

run:
	go run ./cmd/server serve

migrate:
	go run ./cmd/server migrate up

offline:
	./deploy/build-offline.sh

contract:
	go test ./internal/router/ -run TestOpenAPI -v

clean:
	rm -rf bin dist
