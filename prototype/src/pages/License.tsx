import { useState } from 'react'
import { BadgeCheck, Copy, Download, RefreshCw, Upload } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { KV, Metric, Section } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'

export function LicensePage() {
  const toast = useToast()
  const [file, setFile] = useState('license_2027_v1.lic')
  const [checking, setChecking] = useState(false)

  return (
    <>
      <PageHeader
        title="许可与版本"
        desc="OPS-08 · 版本、许可类型、授权数、到期时间与模块清单；离线许可文件导入，不依赖外网。"
        badge={<Badge variant="outline">PN-OPS-08</Badge>}
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setChecking(true)}>
              <RefreshCw size={13} className={checking ? 'animate-spin' : undefined} /> 检查更新
            </Button>
            <Button size="sm" onClick={() => toast('许可文件已导入（原型仅本地模拟）')}>
              <Upload size={13} /> 导入许可
            </Button>
          </div>
        }
      />

      <Note label="口径待定" tone="warn">
        许可类型枚举与授权数计量单位（用户 / 设备 / CPU）PRD 未给（计划 6.4 P-05）；本页用「正式 · 500 用户」示例值展示字段与状态，
        不作为最终合同口径。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="当前版本" value="1.0.0" sub="build 2026.12.15" tone="brand" />
        <Metric label="许可类型" value="正式" sub="永久授权 + 年度维保" tone="ok" />
        <Metric label="授权用户数" value="500" sub="已用 128 / 500" />
        <Metric label="到期时间" value="2027-12-31" sub="剩余 381 天" tone="warn" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Section title="许可信息" desc="与安装向导第 5 步同源；导入后立即生效">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[12px] text-ink2">许可文件</span>
              <div className="flex gap-2">
                <Input value={file} onChange={(e) => setFile(e.target.value)} />
                <Button size="sm" variant="outline" onClick={() => toast('已选择许可文件')}>
                  选择
                </Button>
              </div>
            </label>
            <div className="rounded-[8px] border border-line bg-surface2/60 px-3 py-2">
              <div className="text-[11px] text-muted2">许可标识</div>
              <div className="flex items-center gap-1 font-mono text-[11.5px] text-ink2">
                LIC-2027-GM-000128 <Copy size={11} className="text-muted2" />
              </div>
            </div>
          </div>
          <div className="rounded-[8px] border border-line p-3">
            <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
              <BadgeCheck size={13} className="text-[color:var(--ok)]" /> 已授权模块
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['管理基座', '商用密码', '身份安全基线', '审计链', '合规自检', 'Web 安装'].map((m) => (
                <Badge key={m} variant="ok">{m}</Badge>
              ))}
              <Badge variant="outline">电子签名（V1.1）</Badge>
              <Badge variant="outline">UKey 实机（V1.1）</Badge>
            </div>
            <div className="mt-2 text-[11px] text-muted2">未授权模块入口置灰并提示升级，不隐藏菜单（便于合同核对）。</div>
          </div>
        </Section>

        <Section title="授权使用" desc="按用户数计量（示例）">
          <div className="space-y-2">
            <KV k="已用" v="128 / 500" />
            <KV k="剩余" v="372" />
            <KV k="本月新增" v="12" />
            <KV k="超限策略" v="禁止新建用户，已有用户不受影响" />
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface2">
            <div className="h-full w-[26%] rounded-full bg-brand" />
          </div>
          <div className="text-[11px] text-muted2">授权数口径待 P-05；超限只拦截新增，不锁定系统。</div>
        </Section>
      </div>

      <Section title="版本与升级记录" desc="离线升级需上传升级包；升级前自动备份并可回滚" className="mt-3">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[130px]">版本</TableHead>
                <TableHead className="w-[130px]">日期</TableHead>
                <TableHead>变更</TableHead>
                <TableHead className="w-[110px]">结果</TableHead>
                <TableHead className="w-[110px]">操作人</TableHead>
                <TableHead className="w-[90px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                ['1.0.0', '2026-12-15', 'V1.0 正式版：安装向导、权限审计、密码与数据安全', '当前版本', '—'],
                ['0.9.3', '2026-12-08', '修复审计链批次签名校验；补充 UKey 策略占位', '成功', '张明远'],
                ['0.9.2', '2026-11-30', '四种布局配置合并；会话并发限制', '成功', '张明远'],
              ].map((r) => (
                <TableRow key={r[0]}>
                  <TableCell className="font-mono text-[11.5px] text-ink2">{r[0]}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r[1]}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r[2]}</TableCell>
                  <TableCell><Badge variant={r[3] === '当前版本' ? 'brand' : 'ok'}>{r[3]}</Badge></TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r[4]}</TableCell>
                  <TableCell>
                    <Button size="xs" variant="ghost" onClick={() => toast('版本说明已打开（原型）')}>
                      <Download size={11} /> 说明
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>
    </>
  )
}
