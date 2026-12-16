// Package baseline holds the locked V1.0 application-side compliance baseline
// defined by PRD V4.5 appendix C. The list has exactly 64 items and 39
// mandatory (M) items. Changing any M flag or item requires a review and a new
// baseline version; existing IDs are never rewritten.
package baseline

// Version is the baseline identifier persisted with every assessment.
const Version = "baseline-v1.0"

// Item is one check of the baseline.
type Item struct {
	ID             int
	Category       string
	Title          string
	Requirement    string
	EvidenceMethod string
	Mandatory      bool
	Weight         int
}

// Items returns the 64 baseline checks in appendix order. The returned slice is
// a copy and safe for callers to mutate.
func Items() []Item {
	out := make([]Item, len(items))
	copy(out, items)
	return out
}

// MandatoryCount reports the number of M items.
func MandatoryCount() int {
	n := 0
	for _, it := range items {
		if it.Mandatory {
			n++
		}
	}
	return n
}

var items = []Item{
	{1, "身份", "账号唯一，无共享账号、无长期未用账号", "AUTH-01 / AUTHZ-06", "账号清单导出核对", true, 1},
	{2, "身份", "默认账户已改名或禁用，默认口令已修改", "AUTHZ-06", "现场登录验证 + 配置截图", true, 1},
	{3, "身份", "口令长度、复杂度、有效期、历史策略已启用", "AUTH-02", "策略页 + 弱口令测试", true, 1},
	{4, "身份", "登录失败锁定、会话超时、并发会话限制已启用", "AUTH-04", "现场触发锁定与超时", true, 1},
	{5, "身份", "双因子覆盖管理用户，且至少一种为密码技术", "AUTH-03 / AUTH-05 / N01", "登录演示 + 认证日志", true, 1},
	{6, "身份", "认证方式、TOTP、UKey 策略可按角色配置", "AUTH-03 / N03", "策略配置页 + 登录验证", true, 1},
	{7, "身份", "首次登录、管理员重置、口令过期强制改密", "AUTH-06", "改密流程演示", true, 1},
	{8, "身份", "登录成功/失败、锁定、登出、认证方式完整审计", "AUTH-08 / AUDIT-01", "日志样本导出", true, 1},
	{9, "身份", "UKey/证书登录、挑战签名与吊销校验（V1.1）", "AUTH-05", "签名验签记录 + 吊销测试", false, 1},
	{10, "身份", "统一认证中心会话可全局吊销", "N01", "吊销演示", false, 1},
	{11, "访问", "三员职责分离，关键操作双人复核", "AUTHZ-04", "角色矩阵 + 操作演示", true, 1},
	{12, "访问", "权限授予最小化，无越权访问", "AUTHZ-01 / AUTHZ-02", "越权测试用例", true, 1},
	{13, "访问", "数据范围按部门/本人/自定义过滤", "AUTHZ-02", "多角色对比 + 分页总数", true, 1},
	{14, "访问", "权限码唯一，菜单/按钮/接口服务端强制校验", "AUTHZ-01 / PLUG-01", "权限码清单 + 403 验证", true, 1},
	{15, "访问", "临时授权到期自动回收并留痕", "AUTHZ-05", "到期测试", false, 1},
	{16, "访问", "默认账号、演示账号、共享账号治理", "AUTHZ-06", "账号清单 + 登录测试", false, 1},
	{17, "访问", "权限复核与职责分离（SoD）", "M08 / M09", "复核任务记录", false, 1},
	{18, "访问", "授权变更全程审计", "O05", "审计检索", false, 1},
	{19, "审计", "审计覆盖每个用户及重要行为", "AUDIT-02", "抽查 10 条业务操作", true, 1},
	{20, "审计", "审计字段完整（时间、主体、客体、类型、结果等）", "AUDIT-01", "日志样本导出", true, 1},
	{21, "审计", "审计记录不可删除、不可修改", "AUDIT-03 / AUDIT-04", "篡改验证 + 权限验证", true, 1},
	{22, "审计", "审计链完整性可校验", "AUDIT-03", "链校验报告", true, 1},
	{23, "审计", "审计在线留存不少于 6 个月", "AUDIT-05", "留存策略 + 归档记录", true, 1},
	{24, "审计", "审计员与系统管理员权限分离", "AUTHZ-04 / AUDIT-04", "角色矩阵", false, 1},
	{25, "审计", "审计查询、导出自身被审计", "AUDIT-02", "操作日志", false, 1},
	{26, "审计", "登录分析与异常告警可用", "N08 / AUDIT-06", "告警记录", false, 1},
	{27, "密码", "SM2 加解密、签名验签正确性", "CRYPTO-01 / CRYPTO-02", "算法测试向量", true, 1},
	{28, "密码", "SM3 摘要与完整性正确性", "CRYPTO-01 / CRYPTO-02", "算法测试向量", true, 1},
	{29, "密码", "SM4 加解密正确性", "CRYPTO-01 / CRYPTO-02", "算法测试向量", true, 1},
	{30, "密码", "随机数来源与质量符合要求", "CRYPTO-02", "随机数检测报告", true, 1},
	{31, "密码", "算法标识、协议与配置一致", "CRYPTO-01", "抓包 + 配置核对", true, 1},
	{32, "密码", "密钥生成、存储、分发、轮换、销毁有记录", "CRYPTO-06 / CRYPTO-07", "生命周期台账", true, 1},
	{33, "密码", "密钥不出现在代码、配置与日志", "CRYPTO-07 / DATA-01", "代码扫描 + 配置检查", true, 1},
	{34, "密码", "密码机接入、连接池与健康检查有效", "CRYPTO-03", "设备日志 + 健康检查", true, 1},
	{35, "密码", "密码设备故障时读降级、写快速失败", "CRYPTO-08", "故障注入演练", false, 1},
	{36, "密码", "双证书生命周期与吊销状态校验", "CRYPTO-05", "证书链 + OCSP/CRL", false, 1},
	{37, "密码", "登录传输加密且防重放", "NET-05 / AUTH-01", "抓包 + 重放测试", true, 1},
	{38, "密码", "重要数据完整性有密码保护", "DATA-01 / NET-05", "校验点清单 + 抽样", true, 1},
	{39, "密码", "签名、验签、时间戳可离线验真（V1.1）", "CRYPTO-04", "验签报告", false, 1},
	{40, "密码", "密码服务权限与职责分离", "CRYPTO-07 / AUTHZ-04", "权限矩阵", false, 1},
	{41, "数据", "敏感字段存储加密，密钥不在代码/配置", "DATA-01", "数据库直查 + 配置检查", true, 1},
	{42, "数据", "加密字段支持盲索引查询", "DATA-02", "查询测试", false, 1},
	{43, "数据", "展示与导出脱敏覆盖", "DATA-04 / DATA-05", "不同角色对比截图", true, 1},
	{44, "数据", "敏感数据导出有审批与水印", "DATA-05", "导出演示 + 审批记录", true, 1},
	{45, "数据", "个人信息最小必要，字段台账可追溯", "DATA-06", "字段台账", false, 1},
	{46, "数据", "备份加密且恢复需授权", "DATA-08", "恢复演练记录", false, 1},
	{47, "数据", "删除/注销后剩余信息被清除", "DATA-09", "残留检查", false, 1},
	{48, "数据", "数据分类分级与访问控制一致", "DATA-03", "分类清单 + 权限矩阵", false, 1},
	{49, "运维", "输入校验、输出编码、注入防护有效", "SYS-12", "漏扫 + 手工验证", true, 1},
	{50, "运维", "上传文件类型、大小、病毒检测有效", "SYS-05", "上传测试", false, 1},
	{51, "运维", "接口限流与防暴力破解有效", "NET-06", "压测 + 锁定测试", true, 1},
	{52, "运维", "管理终端/网段访问范围受限", "NET-04", "白名单 + 非授权终端测试", true, 1},
	{53, "运维", "依赖漏洞与 SBOM 可追踪", "DX-05 / OPS-06", "SCA 报告 + SBOM", true, 1},
	{54, "运维", "发布包签名与完整性可校验", "OPS-02", "校验报告", true, 1},
	{55, "运维", "配置基线与漂移检测有效", "COMP-05", "配置比对记录", false, 1},
	{56, "运维", "安全事件可告警、可追溯、可处置", "AUDIT-06 / OPS-04", "告警 + 工单", false, 1},
	{57, "管理", "64 项合规基线自检可执行", "COMP-01", "自检报告", true, 1},
	{58, "管理", "指标—功能—配置—证据四方映射", "COMP-02", "映射视图", true, 1},
	{59, "管理", "证据自动采集且采集过程被审计", "COMP-03", "采集日志", true, 1},
	{60, "管理", "证据包签名、完整性与离线验真", "COMP-04", "验签报告", true, 1},
	{61, "管理", "配置、密钥、证书变更留痕", "AUDIT-02 / CRYPTO-06", "变更记录", false, 1},
	{62, "管理", "安全管理制度与责任矩阵明确", "AUTHZ-04", "制度文件", false, 1},
	{63, "管理", "应急响应与演练记录完整", "OPS-04", "演练记录", false, 1},
	{64, "管理", "供应链与开源许可证合规", "DX-05", "许可证清单 + SBOM", false, 1},
}
