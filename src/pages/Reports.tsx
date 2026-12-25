import { useMemo, useState } from 'react'
import { ChartColumn, ChartPie, Download, FileClock, Gauge, ScrollText, ShieldCheck } from 'lucide-react'
import type { LogAction, Role, WmsState } from '../types'
import { ACTION, ROLE } from '../lib/labels'
import { dailyFlow, kpis, palletState, rowStats, STATE_INFO } from '../lib/selectors'
import { inStock, onRack } from '../lib/rules'
import { addDays, daysBetween, daysLeft, fDate, fDateTime, fKg, fNum, fPct, fSec, fShortDay, today } from '../lib/format'
import { exportExpiry, exportJson, exportLog, exportStock } from '../lib/exports'
import { mix } from '../lib/colors'
import { useWms } from '../store/wms'
import { useUi } from '../store/ui'
import { AgeChart, FlowChart, ParetoChart, RateChart } from '../components/charts'
import { PageHead } from '../components/Shell'
import { Badge, Bar, Button, Card, Code, Field, DateInput, Input, match, Menu, Note, Segmented, Select, Table, Tabs } from '../components/ui'

type Tab = 'age' | 'abc' | 'fill' | 'perf' | 'log'
const TABS: Tab[] = ['age', 'abc', 'fill', 'perf', 'log']
export function Reports() {
  const s = useWms((x) => x.s)
  const focus = useUi((u) => u.focus)
  const want = TABS.includes(focus.tab as Tab) ? (focus.tab as Tab) : 'age'
  const [tab, setTab] = useState<Tab>(want)
  const [seen, setSeen] = useState(focus)
  if (seen !== focus) { setSeen(focus); setTab(want) }
  return (
    <>
      <PageHead manage title="Báo cáo và nhật ký">
        <Menu label="Tải dữ liệu" icon={Download} items={[{ icon: Download, label: 'Tồn kho (.csv)', onClick: () => exportStock(s) }, { icon: Download, label: 'Hạn dùng (.csv)', onClick: () => exportExpiry(s) }, { icon: Download, label: 'Sao lưu (.json)', onClick: () => exportJson(s) }]} />
      </PageHead>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'age', label: 'Tuổi tồn & hạn dùng', icon: FileClock }, { value: 'abc', label: 'Phân tích ABC', icon: ChartColumn }, { value: 'fill', label: 'Lấp đầy & tải trọng', icon: ChartPie }, { value: 'perf', label: 'Hiệu suất vận hành', icon: Gauge }, { value: 'log', label: 'Nhật ký giao dịch', icon: ScrollText, count: s.log.length }]} />
      <div className="mt-4">{tab === 'age' ? <Age /> : tab === 'abc' ? <Abc /> : tab === 'fill' ? <Fill /> : tab === 'perf' ? <Perf /> : <Log key={focus.lpn ?? ''} q={focus.lpn} />}</div>
    </>
  )
}

function Age() {
  const s = useWms((x) => x.s)
  const ps = s.pallets.filter(inStock)
  const value = (list: typeof ps) => list.reduce((n, p) => n + p.cases * (s.skus.find((k) => k.code === p.sku)?.caseValue ?? 0), 0)
  const B = [['Đã hết hạn', -Infinity, -1, '#DC2626'], ['Đến 30 ngày', 0, 30, '#F59E0B'], ['31–90 ngày', 31, 90, '#84A83B'], ['Trên 90 ngày', 91, Infinity, '#16A34A']] as const
  const rows = B.map(([name, lo, hi, color]) => { const l = ps.filter((p) => { const d = daysLeft(p.exp); return d >= lo && d <= hi }); return { name, color, list: l, pallets: l.length, cases: l.reduce((n, p) => n + p.cases, 0), value: value(l), age: l.length ? l.reduce((n, p) => n + daysBetween(p.received, today()), 0) / l.length : 0 } })
  const risk = ps.filter((p) => daysLeft(p.exp) <= Math.max(30, s.settings.nearDays)).sort((a, b) => a.exp.localeCompare(b.exp))
  return (
    <div className="grid items-start gap-4 @[1000px]:grid-cols-2">
      <Card title="Số pallet theo thời gian còn lại đến hạn"><AgeChart data={rows} /></Card>
      <Card title="Bảng tổng hợp" sub="Giá trị tính theo đơn giá giả định trong danh mục" pad={false}><Table label="Tuổi tồn" rows={rows} rowKey={(r) => r.name} cols={[{ key: 'n', head: 'Nhóm', cell: (r) => <span className="flex items-center gap-2 whitespace-nowrap"><i className="size-2.5 shrink-0 rounded-[2px]" style={{ background: r.color }} />{r.name}</span> }, { key: 'p', head: 'Pallet', num: true, cell: (r) => r.pallets }, { key: 's', head: 'Tỷ trọng', num: true, cell: (r) => fPct(ps.length ? (r.pallets / ps.length) * 100 : 0) }, { key: 'c', head: 'Thùng', num: true, cell: (r) => fNum(r.cases) }, { key: 'v', head: 'Giá trị (triệu đồng)', num: true, cell: (r) => fNum(r.value / 1e6, 1) }, { key: 'a', head: 'Tuổi tồn TB', num: true, cell: (r) => `${fNum(r.age, 1)} ngày` }]} /></Card>
      <Card className="@[1000px]:col-span-2" title="Pallet hết hạn và cận hạn" sub={`${risk.length} pallet, sắp theo hạn dùng`} pad={false} actions={<Button size="sm" icon={Download} onClick={() => exportExpiry(s)}>Xuất CSV</Button>}><Table label="Pallet rủi ro" rows={risk} rowKey={(p) => p.lpn} page={12} onRow={(p) => useUi.setState({ drawer: { lpn: p.lpn } })} cols={[{ key: 'l', head: 'LPN', cell: (p) => <Code>{p.lpn}</Code> }, { key: 's', head: 'SKU', cell: (p) => p.sku, sort: (p) => p.sku }, { key: 'o', head: 'Vị trí', cell: (p) => p.loc ?? 'Ngoài kệ' }, { key: 'c', head: 'Thùng', num: true, cell: (p) => fNum(p.cases) }, { key: 'e', head: 'HSD', cell: (p) => fDate(p.exp), sort: (p) => p.exp }, { key: 'd', head: 'Còn lại', num: true, cell: (p) => `${daysLeft(p.exp)} ngày`, sort: (p) => daysLeft(p.exp) }, { key: 't', head: 'Tình trạng', cell: (p) => { const k = palletState(p, s); return <Badge tone={STATE_INFO[k].tone}>{STATE_INFO[k].name}</Badge> } }, { key: 'a', head: 'Đề xuất', cell: (p) => p.allocatedTo ? `Đang giữ cho ${p.allocatedTo}` : daysLeft(p.exp) < 0 ? 'Xuất hủy' : 'Ưu tiên xuất theo FEFO' }]} /></Card>
    </div>
  )
}

export function abcAnalysis(s: WmsState, by: 'cases' | 'value') {
  const m = new Map(s.skus.map((k) => [k.code, { cases: 0, pallets: 0 }]))
  for (const e of s.log) if (e.action === 'SHIP' && e.sku) { const x = m.get(e.sku); if (x) { x.cases += e.cases ?? 0; x.pallets += e.pallets ?? 0 } }
  const rows = s.skus.map((k) => ({ sku: k, ...m.get(k.code)!, value: m.get(k.code)!.cases * k.caseValue })).sort((a, b) => b[by] - a[by])
  const total = rows.reduce((n, r) => n + r[by], 0)
  let cum = 0
  return rows.map((r) => { const share = total ? (r[by] / total) * 100 : 0; const cls = cum < 80 && share > 0 ? 'A' : cum < 95 && share > 0 ? 'B' : 'C'; cum += share; return { ...r, share, cum, cls } })
}
function Abc() {
  const s = useWms((x) => x.s)
  const [by, setBy] = useState<'cases' | 'value'>('value')
  const rows = useMemo(() => abcAnalysis(s, by), [s, by])
  return (
    <div className="grid items-start gap-4 @[1000px]:grid-cols-2">
      <Card title="Biểu đồ Pareto" sub={by === 'value' ? 'Theo giá trị hàng đã xuất' : 'Theo số thùng đã xuất'} actions={<Segmented label="Cách tính" value={by} onChange={setBy} options={[{ value: 'value', label: 'Giá trị quay vòng' }, { value: 'cases', label: 'Sản lượng' }]} />}><ParetoChart data={rows.map((r) => ({ code: r.sku.code, share: r.share, cum: r.cum }))} /></Card>
      <Card title="Phân nhóm tính lại" sub="Nhóm A: 80% đầu, B: tới 95%, C: phần còn lại. Mũi tên là nhóm khác với danh mục." pad={false}><Table label="Phân tích ABC" rows={rows} rowKey={(r) => r.sku.code} cols={[{ key: 'c', head: 'SKU', className: 'min-w-36', cell: (r) => <><Code>{r.sku.code}</Code> {r.sku.name}</> }, { key: 'q', head: 'Thùng xuất', num: true, cell: (r) => fNum(r.cases) }, { key: 'v', head: 'Giá trị (tr.đ)', num: true, cell: (r) => fNum(r.value / 1e6, 1) }, { key: 's', head: 'Tỷ trọng', num: true, cell: (r) => fPct(r.share) }, { key: 'u', head: 'Lũy kế', num: true, cell: (r) => fPct(r.cum) }, { key: 'k', head: 'Nhóm', cell: (r) => <Badge tone={r.cls === r.sku.abc ? 'green' : 'amber'}>{r.cls === r.sku.abc ? r.cls : `${r.sku.abc} → ${r.cls}`}</Badge> }]} />
        <div className="p-4"><Note>Kết quả chỉ dựa trên các đơn đã xuất có trong nhật ký. Nên theo dõi thêm vài chu kỳ trước khi đổi nhóm trong Danh mục.</Note></div></Card>
    </div>
  )
}

function Fill() {
  const s = useWms((x) => x.s)
  const rows = rowStats(s)
  const at = useMemo(() => new Map(s.pallets.filter(onRack).map((p) => [p.loc!, p])), [s.pallets])
  const cell = (row: string, lv: number) => { const ls = s.locs.filter((l) => l.row === row && l.level === lv); const ps = ls.filter((l) => at.has(l.id)); return { cap: ls.length, used: ps.length, pct: ls.length ? (ps.length / ls.length) * 100 : 0, load: ps.length ? (ps.reduce((n, l) => n + at.get(l.id)!.weight / l.maxWeight, 0) / ps.length) * 100 : 0 } }
  const levels = [6, 5, 4, 3, 2, 1]
  const lv = levels.flatMap((l) => rows.map((r) => ({ key: `${r.row}${l}`, row: r.row, level: l, ...cell(r.row, l) })))
  return (
    <div className="grid items-start gap-4 @[1000px]:grid-cols-2">
      <Card title="Tỷ lệ lấp đầy theo dãy và tầng" sub="Màu càng đậm càng đầy">
        <table className="w-full border-separate border-spacing-1 text-center" aria-label="Lấp đầy theo dãy và tầng"><thead><tr className="text-xs text-sub"><th scope="col" />{rows.map((r) => <th key={r.row} scope="col">Dãy {r.row}</th>)}</tr></thead>
          <tbody>{levels.map((l) => <tr key={l}><th scope="row" className="w-16 text-xs font-medium text-sub">Tầng {l}</th>{rows.map((r) => { const c = cell(r.row, l); return <td key={r.row} title={`${c.used}/${c.cap} ô, tải ${fPct(c.load)}`} className="rounded py-2 font-semibold" style={{ background: mix('#EAF0FB', '#1E3A8A', c.pct / 100), color: c.pct > 50 ? '#fff' : '#0F172A' }}>{fPct(c.pct, 0)}</td> })}</tr>)}</tbody></table>
        <div className="mt-4 space-y-3">{rows.map((r) => <div key={r.row}><p className="mb-1 flex justify-between"><span>Dãy {r.row}: {r.used}/{r.cap} ô, {r.maint} ô bảo trì</span><b className="font-semibold">{fPct(r.pct)}</b></p><Bar value={r.pct} /></div>)}</div>
      </Card>
      <Card title="Tải trọng theo tầng" sub="Khối lượng pallet so với sức chịu tải của ô có hàng" pad={false}><Table label="Tải trọng" rows={lv} rowKey={(r) => r.key} cols={[{ key: 'r', head: 'Dãy', cell: (r) => r.row, sort: (r) => r.row }, { key: 'l', head: 'Tầng', cell: (r) => r.level, sort: (r) => r.level }, { key: 'u', head: 'Ô có hàng', num: true, cell: (r) => `${r.used}/${r.cap}`, sort: (r) => r.used }, { key: 'p', head: 'Lấp đầy', num: true, cell: (r) => fPct(r.pct), sort: (r) => r.pct }, { key: 't', head: 'Tải trung bình', num: true, cell: (r) => (r.used ? fPct(r.load) : '–'), sort: (r) => r.load }, { key: 'w', head: 'Sức chịu tải ô', num: true, cell: (r) => fKg(s.locs.find((l) => l.row === r.row && l.level === r.level)!.maxWeight) }]} /></Card>
    </div>
  )
}

function Perf() {
  const s = useWms((x) => x.s)
  const k = kpis(s)
  const flow = dailyFlow(s)
  const crane = s.log.filter((e) => e.crane)
  const avg = (list: typeof crane) => (list.length ? list.reduce((n, e) => n + e.crane!, 0) / list.length : 0)
  const acts = (['PUTAWAY', 'PICK', 'TRANSFER', 'SCRAP'] as LogAction[]).map((a) => { const l = crane.filter((e) => e.action === a); return { a, n: l.length, avg: avg(l), total: l.reduce((n, e) => n + e.crane!, 0) } })
  const byDay = flow.map((d) => ({ name: fShortDay(d.day), value: Math.round(avg(crane.filter((e) => e.at.startsWith(d.day))) * 10) / 10 }))
  const shipped = s.orders.filter((o) => o.status === 'SHIPPED')
  const onTime = shipped.filter((o) => o.shippedAt! <= o.due).length
  const Stat = ({ label, value, note }: { label: string; value: string; note: string }) => <div className="rounded-lg border border-line bg-white p-3.5 shadow-card"><p className="text-xs font-medium text-sub">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p><p className="text-xs text-mute">{note}</p></div>
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 @[1000px]:grid-cols-4">
        <Stat label="Thời gian cần cẩu trung bình" value={fSec(avg(crane))} note={`${fNum(crane.length)} chuyến có trong nhật ký`} /><Stat label="Order Fill Rate" value={k.fillRate === null ? '–' : fPct(k.fillRate)} note={`${k.given}/${k.asked} pallet đã giao`} />
        <Stat label="Giao đúng hạn" value={shipped.length ? fPct((onTime / shipped.length) * 100) : '–'} note={`${onTime}/${shipped.length} đơn xuất bến trước hạn`} /><Stat label="Độ chính xác tồn kho" value={k.accuracy === null ? '–' : fPct(k.accuracy)} note={`${k.countedLines} dòng kiểm kê đã duyệt`} />
      </div>
      <div className="grid items-start gap-4 @[1000px]:grid-cols-2">
        <Card title="Thời gian cần cẩu trung bình mỗi ngày" sub="Giây/chuyến, 14 ngày gần nhất"><RateChart data={byDay} name="Trung bình" unit=" giây" /></Card>
        <Card title="Sản lượng nhập – xuất" sub="Pallet/ngày, 14 ngày gần nhất"><FlowChart data={flow} height={240} /></Card>
        <Card title="Theo loại lệnh cần cẩu" pad={false}><Table label="Hiệu suất cần cẩu" rows={acts} rowKey={(r) => r.a} cols={[{ key: 'a', head: 'Loại lệnh', cell: (r) => <><Badge tone={ACTION[r.a].tone}>{r.a}</Badge> {ACTION[r.a].name}</> }, { key: 'n', head: 'Số chuyến', num: true, cell: (r) => fNum(r.n) }, { key: 't', head: 'Trung bình', num: true, cell: (r) => (r.n ? fSec(r.avg) : '–') }, { key: 's', head: 'Tổng (phút)', num: true, cell: (r) => fNum(r.total / 60, 1) }]} /></Card>
        <Card title="Bảng theo ngày" pad={false}><Table label="Sản lượng theo ngày" rows={flow.slice().reverse().map((d, i) => ({ ...d, crane: byDay[flow.length - 1 - i].value }))} rowKey={(d) => d.day} page={7} cols={[{ key: 'd', head: 'Ngày', cell: (d) => fDate(d.day) }, { key: 'i', head: 'Nhập (pallet)', num: true, cell: (d) => d.inbound }, { key: 'o', head: 'Xuất (pallet)', num: true, cell: (d) => d.outbound }, { key: 'c', head: 'Cần cẩu TB', num: true, cell: (d) => (d.crane ? fSec(d.crane) : '–') }]} /></Card>
      </div>
    </div>
  )
}

function Log({ q }: { q?: string }) {
  const s = useWms((x) => x.s)
  const [f, setF] = useState({ q: q ?? '', action: '' as '' | LogAction, from: '', to: '', role: '' as '' | Role })
  const list = useMemo(() => s.log.filter((e) => (!f.action || e.action === f.action) && (!f.role || e.role === f.role) && (!f.from || e.at.slice(0, 10) >= f.from) && (!f.to || e.at.slice(0, 10) <= f.to) && match(f.q, e.lpn, e.sku, e.ref, e.user, e.detail)), [s.log, f])
  return (
    <Card pad={false} title="Nhật ký giao dịch (Audit Log)" sub={`${fNum(list.length)}/${fNum(s.log.length)} bút toán`} actions={<><Badge tone="slate" icon={ShieldCheck}>Chỉ ghi thêm, không sửa, không xóa</Badge><Button size="sm" icon={Download} onClick={() => exportLog(list)}>Xuất CSV</Button></>}>
      <div className="grid gap-3 border-b border-line px-4 py-3 sm:grid-cols-3 @[1000px]:grid-cols-6">
        <Field label="Tìm LPN, SKU, phiếu, người" className="@[1000px]:col-span-2"><Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
        <Field label="Loại hành động"><Select value={f.action} onChange={(e) => setF({ ...f, action: e.target.value as LogAction })} options={[{ value: '', label: 'Tất cả' }, ...(Object.keys(ACTION) as LogAction[]).map((a) => ({ value: a, label: `${a} – ${ACTION[a].name}` }))]} /></Field>
        <Field label="Vai trò"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} options={[{ value: '', label: 'Tất cả' }, ...(Object.keys(ROLE) as Role[]).map((r) => ({ value: r, label: ROLE[r].name }))]} /></Field>
        <Field label="Từ ngày"><DateInput value={f.from} onChange={(v) => setF({ ...f, from: v })} /></Field><Field label="Đến ngày"><DateInput value={f.to} onChange={(v) => setF({ ...f, to: v })} /></Field>
        <div className="flex flex-wrap gap-1.5 sm:col-span-3 @[1000px]:col-span-6">{([['Hôm nay', 0], ['7 ngày', 6], ['14 ngày', 13]] as const).map(([n, d]) => <Button key={n} size="sm" onClick={() => setF({ ...f, from: addDays(-d), to: today() })}>{n}</Button>)}<Button size="sm" variant="ghost" onClick={() => setF({ q: '', action: '', from: '', to: '', role: '' })}>Bỏ lọc</Button></div>
      </div>
      <Table label="Nhật ký" rows={list} rowKey={(e) => String(e.id)} page={25} cols={[{ key: 'i', head: 'Số', num: true, cell: (e) => e.id }, { key: 't', head: 'Thời điểm', cell: (e) => <span className="whitespace-nowrap">{fDateTime(e.at)}</span> }, { key: 'a', head: 'Loại', cell: (e) => <Badge tone={ACTION[e.action].tone} dot={false}>{e.action}</Badge> }, { key: 'd', head: 'Nội dung', cell: (e) => e.detail, className: 'min-w-64' }, { key: 'l', head: 'LPN', cell: (e) => e.lpn && <Code onClick={() => useUi.setState({ life: e.lpn! })}>{e.lpn}</Code> }, { key: 's', head: 'SKU', cell: (e) => e.sku ?? '' }, { key: 'r', head: 'Chứng từ', cell: (e) => <span className="whitespace-nowrap">{e.ref ?? ''}</span> }, { key: 'm', head: 'Từ → đến', cell: (e) => (e.from || e.to ? <span className="whitespace-nowrap">{e.from ?? '–'} → {e.to ?? '–'}</span> : '') }, { key: 'u', head: 'Người thực hiện', cell: (e) => <span className="whitespace-nowrap">{e.user}<span className="block text-xs text-mute">{ROLE[e.role].name}</span></span> }]} />
    </Card>
  )
}
