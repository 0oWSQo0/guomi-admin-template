# 示例业务模块（DX-02）

可直接编译、可测试的示例位于
[`backend/internal/modules/example`](../../backend/internal/modules/example)，
不重复复制代码，避免示例与真实实现漂移。

| 文件 | 演示能力 |
| --- | --- |
| `module.go` | 模块描述符：权限码、路由、菜单，构建期注册 |
| `service.go` | 手机号加密存储、盲索引、脱敏输出、授权后解密（DATA-01/02/03） |
| `module_test.go` | 权限码格式、加解密往返、非法输入拒绝 |

运行示例测试：

```bash
cd backend
go test ./internal/modules/example/ -v
```

关键约定（复制改造时保持）：

```go
// 1) 加密存储，列表只返回脱敏值
cipher, _ := svc.Encrypt(cryptosvc.PurposeFieldEncrypt, []byte(phone))
index, _ := svc.HMAC(cryptosvc.PurposeIndexHMAC, []byte(phone))
masked := phone[:3] + "****" + phone[7:]

// 2) 写操作必须审计
ev := event(consts.ActionUserCreated, "contract", id)
l.record(ctx, ev)

// 3) 导出走 DATA-05 审批与水印，导入走 SYS-07 失败清单
```

更完整的带库示例可参考
[`backend/internal/integration/m2s3_sqlite_test.go`](../../backend/internal/integration/m2s3_sqlite_test.go)：
初始化门禁、字典 CRUD、导出申请/他人审批/水印下载、文件类型与大小限制、
导入失败清单、布局合并与强制重置。
