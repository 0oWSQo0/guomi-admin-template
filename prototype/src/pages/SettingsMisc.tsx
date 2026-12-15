import { useState } from 'react'
import { Bell, Clock, FileText, HardDrive, Info, Pause, Play, Plus, RefreshCw, Server, Upload } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { KV, Metric, Section, ToggleRow } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '../components/ui'

const NOTICES = [
  { title: '关于开展 2026 年度等保测评的通知', scope: '全站', by: '张明远', at: '12-15 09:00', read: '86%', pinned: true, state: '已发布' },
  { title: '系统维护窗口：12 月 18 日 22:00–23:00', scope: '全站', by: '王斯羽', at: '12-14 17:20', read: '72%', pinned: false, state: '已发布' },
  { title: '密码机固件升级说明（V3.2.1）', scope: '密码与数据安全', by: '李汶静', at: '12-13 11:05', read: '41%', pinned: false, state: '已发布' },
  { title: '关于调整审计归档策略的征求意见', scope: '审计与合规', by: '赵一鸣', at: '12-12 15:40', read: '—', pinned: false, state: '草稿' },
]

const FILES = [
  { name: '等保测评证据包_2026Q4.zip', size: '42.8 MB', by: '赵一鸣', at: '12-15 14:40', type: '证据包' },
  { name: 'users_batch_12_failed.csv', size: '1.2 MB', by: '孙可欣', at: '12-15 14:05', type: '导入失败明细' },
  { name: 'license_2027_v1.lic', size: '4 KB', by: '张明远', at: '12-15 09:12', type: '许可文件' },
  { name: '审计链校验报告_1215.pdf', size: '860 KB', by: '赵一鸣', at: '12-15 14:36', type: '校验报告' },
]

const JOBS = [
  { name: '数据密钥轮换检查', cron: '每日 02:00', last: '12-15 02:00 成功', next: '12-16 02:00', state: '启用' },
  { name: '审计日志归档', cron: '每半年 02:00', last: '07-01 02:00 成功', next: '2027-01-01 02:00', state: '启用' },
  { name: '证书到期检查', cron: '每日 06:00', last: '12-15 06:00 成功', next: '12-16 06:00', state: '启用' },
  { name: '会话过期清理', cron: '每 10 分钟', last: '12-15 14:50 成功', next: '12-15 15:00', state: '启用' },
  { name: '合规配置漂移检测', cron: '每小时', last: '12-15 14:00 成功', next: '12-15 15:00', state: '暂停' },
]

export function NoticePage() {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  return (
    <>
      <PageHeader
        title="通知与公告"
        desc="SYS-04 · 公告发布与置顶、站内消息、已读回执、消息模板与渠道扩展。"
        badge={<Badge variant="outline">PN-SYS-06 · P2</Badge>}
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus size={13} /> 新建公告</Button>}
      />
      <Note label="P2 占位">
        通知与待办在 PRD 中为 P2；V1.0 只保留入口与基本状态，不做消息中心完整形态（计划 6.2 I-13）。
      </Note>
      <Section title="公告列表" desc="置顶公告在登录后工作台展示">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>标题</TableHead>
                <TableHead className="w-[150px]">范围</TableHead>
                <TableHead className="w-[110px]">发布人</TableHead>
                <TableHead className="w-[110px]">时间</TableHead>
                <TableHead className="w-[80px]">已读</TableHead>
                <TableHead className="w-[80px]">状态</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {NOTICES.map((n) => (
                <TableRow key={n.title}>
                  <TableCell>
                    <div className="flex items-center gap-1.5 text-[12px] text-ink">
                      {n.pinned && <Badge variant="warn">置顶</Badge>}
                      {n.title}
                    </div>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{n.scope}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{n.by}</TableCell>
                  <TableCell className="text-[11px] text-muted">{n.at}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{n.read}</TableCell>
                  <TableCell><Badge variant={n.state === '已发布' ? 'ok' : 'outline'}>{n.state}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <Section title="消息模板" desc="渠道可扩展">
          <KV k="登录异常" v="站内信 + 邮件" />
          <KV k="导出审批" v="站内信" />
          <KV k="口令到期" v="站内信 + 邮件" />
        </Section>
        <Section title="已读回执" desc="按公告统计">
          <KV k="今日发布" v="2 条" />
          <KV k="平均已读" v="79%" />
          <KV k="未读提醒" v="手动触发" />
        </Section>
        <Section title="渠道" desc="V1.0 只启用站内信">
          <ToggleRow label="站内信" checked locked onChange={() => {}} />
          <ToggleRow label="邮件" checked={false} onChange={() => {}} />
          <ToggleRow label="短信" checked={false} onChange={() => {}} />
        </Section>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>新建公告</DialogTitle>
            <DialogDescription>发布后全站可见；置顶公告在工作台展示。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input placeholder="公告标题" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Textarea placeholder="公告内容" rows={5} />
            <label className="flex items-center gap-1.5 text-[11.5px]"><input type="checkbox" /> 置顶</label>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button size="sm" disabled={!title} onClick={() => { setOpen(false); setTitle(''); toast('公告已发布（已记审计）') }}>发布</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function FilesPage() {
  const toast = useToast()
  return (
    <>
      <PageHeader
        title="文件与附件"
        desc="SYS-05 · 白名单、大小限制、鉴权下载；导入失败明细与证据包统一存放。"
        badge={<Badge variant="outline">PN-SYS-06 · P2</Badge>}
        actions={<Button size="sm" variant="outline" onClick={() => toast('已打开上传（原型占位）')}><Upload size={13} /> 上传文件</Button>}
      />
      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="存储占用" value="6.4 GB" sub="配额 50 GB" tone="brand" />
        <Metric label="文件数" value="1,284" sub="近 30 天 +42" />
        <Metric label="单文件上限" value="50 MB" sub="可配置" />
        <Metric label="过期清理" value="180 天" sub="证据包除外" />
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Section title="最近文件" desc="下载需鉴权；敏感文件走导出审批">
          <div className="overflow-hidden rounded-[8px] border border-line">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>文件名</TableHead>
                  <TableHead className="w-[110px]">类型</TableHead>
                  <TableHead className="w-[90px]">大小</TableHead>
                  <TableHead className="w-[110px]">上传人</TableHead>
                  <TableHead className="w-[100px]">时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {FILES.map((f) => (
                  <TableRow key={f.name}>
                    <TableCell>
                      <div className="flex items-center gap-1.5 text-[12px] text-ink"><FileText size={12} className="text-muted2" /> {f.name}</div>
                    </TableCell>
                    <TableCell className="text-[11px] text-muted">{f.type}</TableCell>
                    <TableCell className="text-[11.5px] text-muted">{f.size}</TableCell>
                    <TableCell className="text-[11.5px] text-muted">{f.by}</TableCell>
                    <TableCell className="text-[11px] text-muted">{f.at}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>
        <Section title="上传策略" desc="白名单 + 大小限制">
          <KV k="允许类型" v="png / jpg / pdf / xlsx / csv / zip / lic" />
          <KV k="禁止类型" v="exe / dll / js / sh / bat" />
          <KV k="单文件" v="≤ 50 MB" />
          <KV k="病毒扫描" v="接入客户杀毒引擎（可选）" />
          <KV k="鉴权下载" v="短时签名 URL，5 分钟有效" />
          <div className="flex items-start gap-1.5 text-[11px] text-muted"><HardDrive size={12} className="mt-0.5" /> 附件不落 Web 根目录，禁止直接 URL 访问。</div>
        </Section>
      </div>
    </>
  )
}

export function JobsPage() {
  const toast = useToast()
  const [rows, setRows] = useState(JOBS)
  return (
    <>
      <PageHeader
        title="定时任务"
        desc="SYS-06 · Cron 与固定频率、失败重试、并发控制、执行审计；内置密钥轮换、日志归档、证书检查。"
        badge={<Badge variant="outline">PN-SYS-06 · P2</Badge>}
        actions={<Button size="sm" variant="outline" onClick={() => toast('任务状态已刷新')}><RefreshCw size={13} /> 刷新</Button>}
      />
      <Section title="任务列表" desc="暂停只影响调度，不影响已开始的执行">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>任务</TableHead>
                <TableHead className="w-[140px]">调度</TableHead>
                <TableHead className="w-[160px]">上次执行</TableHead>
                <TableHead className="w-[150px]">下次执行</TableHead>
                <TableHead className="w-[80px]">状态</TableHead>
                <TableHead className="w-[90px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((j) => (
                <TableRow key={j.name}>
                  <TableCell>
                    <div className="flex items-center gap-1.5 text-[12px] text-ink"><Clock size={12} className="text-muted2" /> {j.name}</div>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{j.cron}</TableCell>
                  <TableCell className="text-[11px] text-muted">{j.last}</TableCell>
                  <TableCell className="text-[11px] text-muted">{j.next}</TableCell>
                  <TableCell><Badge variant={j.state === '启用' ? 'ok' : 'outline'}>{j.state}</Badge></TableCell>
                  <TableCell>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        setRows((prev) => prev.map((x) => (x.name === j.name ? { ...x, state: x.state === '启用' ? '暂停' : '启用' } : x)))
                        toast(`${j.name} 已${j.state === '启用' ? '暂停' : '启用'}`)
                      }}
                    >
                      {j.state === '启用' ? <><Pause size={11} /> 暂停</> : <><Play size={11} /> 启用</>}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="text-[11px] text-muted2">执行结果写入审计；失败按策略重试 3 次并告警。</div>
      </Section>
    </>
  )
}

export function AboutPage() {
  return (
    <>
      <PageHeader
        title="关于系统"
        desc="DB / PLUG · 版本、数据库方言、模块清单与构建信息（只读，工程信息）。"
        badge={<Badge variant="outline">PN-SYS-07 · P2</Badge>}
      />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="版本信息" desc="构建信息只读">
          <KV k="产品" v="管理基座 Template V1.0" />
          <KV k="版本" v="1.0.0 · build 2026.12.15" />
          <KV k="前端" v="React 19 · Vite 8 · Tailwind v4 · shadcn/ui" />
          <KV k="后端" v="GoFrame v2（Go 单栈）" />
          <KV k="数据库" v="MariaDB 11.4（默认）· SQLite / 达梦 / 金仓 / openGauss" />
          <KV k="运行环境" v="麒麟 V10 SP3 · x86_64 / aarch64" />
        </Section>
        <Section title="模块清单" desc="构建期注册，无运行时插件">
          <div className="flex flex-wrap gap-1.5">
            {['AUTH', 'AUTHZ', 'CRYPTO', 'NET', 'DATA', 'AUDIT', 'COMP', 'SYS', 'UI', 'PLUG', 'DB', 'OPS', 'DX', 'IS'].map((m) => (
              <Badge key={m} variant="outline">{m}</Badge>
            ))}
          </div>
          <div className="rounded-[7px] border border-line bg-surface2/60 px-2.5 py-2 text-[11px] leading-4 text-muted">
            14 个功能域；UI / PLUG / DB / DX 不占导航位，以框架或工程契约承载（PRD §3.2）。
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted"><Server size={12} /> 服务端渲染未启用；SPA + 静态资源内嵌二进制。</div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted"><Info size={12} /> 本页不展示许可详情，见「许可与版本」。</div>
        </Section>
      </div>
    </>
  )
}
