import { useMemo, useState } from 'react'
import { ArrowRight, Boxes, CalendarClock, CircleCheckBig, Gauge, PackageOpen, Truck, type LucideIcon } from 'lucide-react'
import { ACTION, ASN_STATUS, DO_STATUS } from '../lib/labels'
import { dailyFlow, kpis, rowStats, skuStock } from '../lib/selectors'
import { fDateTime, fKg, fNum, fPct } from '../lib/format'
import { useWms } from '../store/wms'
import { useUi, type Focus, type Page } from '../store/ui'
import { FlowChart, StockChart } from '../components/charts'
import { PageHead } from '../components/Shell'
import { Badge, Bar, Button, Card, cx, Segmented } from '../components/ui'

function Kpi({ icon: Icon, label, value, note, tone, to, focus }: { icon: LucideIcon; label: string; value: string; note: string; tone?: 'red' | 'amber'; to: Page; focus?: Focus }) {
  return (
    <button type="button" onClick={() => useUi.getState().go(to, focus)} className="group rounded-lg border border-line bg-white p-3.5 text-left shadow-card transition-colors hover:border-navy">
      <span className="flex items-center justify-between gap-2 text-xs font-medium text-sub">{label}<Icon size={17} className="shrink-0 text-slate-400 group-hover:text-navy" aria-hidden /></span>
      <span className={cx('mt-1.5 block text-2xl font-semibold', tone === 'red' && 'text-red-700', tone === 'amber' && 'text-amber-700')}>{value}</span>
      <span className="mt-0.5 block text-xs text-mute">{note}</span>
    </button>
  )
}

export function Overview() {
  const s = useWms((x) => x.s)
  const go = useUi((u) => u.go)
  const [days, setDays] = useState<'7' | '14'>('14')
  const k = useMemo(() => kpis(s), [s])
  const flow = useMemo(() => dailyFlow(s, Number(days)), [s, days])
  const stock = useMemo(() => skuStock(s).filter((r) => r.pallets).map((r) => ({ code: r.sku.code, ok: r.ok, near: r.near, expired: r.expired, hold: r.rack - r.ok - r.near - r.expired, total: r.rack })), [s])
  const rows = useMemo(() => rowStats(s), [s])
  const sum = (key: 'inbound' | 'outbound') => flow.reduce((n, d) => n + d[key], 0)
  return (
    <>
      <PageHead manage title="Số liệu kho" sub={`Tính trực tiếp từ sổ kho, cập nhật ${fDateTime(s.log[0]?.at)}`} />
      <div className="grid gap-3 sm:grid-cols-2 @[820px]:grid-cols-3">
        <Kpi icon={Gauge} label="Tỷ lệ lấp đầy ô kệ" value={fPct(k.fill)} note={`${k.used}/${k.locs} ô, ${k.maint} ô bảo trì`} to="map" />
        <Kpi icon={Boxes} label="Tồn khả dụng" value={`${fNum(k.availPallets)} pallet`} note={`${fNum(k.availCases)} thùng, tổng tồn ${k.pallets} pallet`} to="inventory" />
        <Kpi icon={PackageOpen} label="Phiếu nhập chờ hoàn tất" value={fNum(k.openAsn.length)} note={`${k.staging.length} pallet chờ cất lên kệ`} to="inbound" />
        <Kpi icon={Truck} label="Đơn xuất chờ hoàn tất" value={fNum(k.openDo.length)} note={`${k.waitingDo} đơn chờ giữ hàng`} to="outbound" />
        <Kpi icon={CalendarClock} label="Pallet cận hạn / hết hạn" value={`${k.near.length} / ${k.expired.length}`} note={`${k.expired.length} pallet hết hạn bị khóa xuất`} tone={k.expired.length ? 'red' : k.near.length ? 'amber' : undefined} to="reports" focus={{ tab: 'age' }} />
        <Kpi icon={CircleCheckBig} label="Chính xác tồn / Fill Rate" value={`${k.accuracy === null ? '–' : fPct(k.accuracy)} / ${k.fillRate === null ? '–' : fPct(k.fillRate)}`} note={`${k.countedLines} dòng kiểm kê, ${k.given}/${k.asked} pallet đã giao`} to="reports" focus={{ tab: 'perf' }} />
      </div>

      <Card className="mt-4" title="Hàng đang ở đâu" sub="Từ cửa nhập đến cửa xuất"><Zones /></Card>
      <div className="mt-4 grid gap-4 @[1000px]:grid-cols-12">
        <Card className="@[1000px]:col-span-6" title="Sản lượng nhập – xuất" sub={`${days} ngày gần nhất: nhập ${fNum(sum('inbound'))}, xuất ${fNum(sum('outbound'))} pallet`} actions={<Segmented label="Khoảng thời gian" value={days} onChange={setDays} options={[{ value: '7', label: '7 ngày' }, { value: '14', label: '14 ngày' }]} />}><FlowChart data={flow} /></Card>
        <Card className="@[1000px]:col-span-3" title="Cơ cấu tồn trên kệ" sub="Pallet theo SKU và tình trạng hạn"><StockChart data={stock} /></Card>
        <Card className="@[1000px]:col-span-3" title="Mật độ từng dãy" sub="Ô có hàng và tải trọng trung bình">
          <div className="space-y-5">
            {rows.map((r) => (
              <div key={r.row}>
                <div className="mb-1 flex items-baseline justify-between"><b className="font-semibold">Dãy {r.row}</b><span className="text-sub">{r.used}/{r.cap} ô, <b className="font-semibold text-ink">{fPct(r.pct)}</b></span></div>
                <Bar value={r.pct} label={`Dãy ${r.row} lấp đầy ${fPct(r.pct)}`} />
                <p className="mt-1.5 text-xs text-mute">Tải trung bình {fKg(Math.round(r.avgWeight))}/pallet, bằng {fPct(r.load)} sức chịu tải ô</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="@[1000px]:col-span-12" pad={false} title="Giao dịch mới nhất" actions={<Button size="sm" onClick={() => go('reports', { tab: 'log' })}>Mở nhật ký</Button>}>
          <ul>
            {s.log.slice(0, 6).map((e) => (
              <li key={e.id} className="flex items-start gap-3 border-b border-line px-4 py-2.5 last:border-0">
                <span className="w-[86px] shrink-0"><Badge tone={ACTION[e.action].tone} dot={false}>{ACTION[e.action].name}</Badge></span>
                <span className="min-w-0 flex-1">{e.detail}</span><span className="shrink-0 text-right text-xs text-mute">{fDateTime(e.at)}<br />{e.user}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}

/** Các khu chức năng quanh khối kệ, đếm trực tiếp từ trạng thái. */
function Zones() {
  const s = useWms((x) => x.s)
  const go = useUi((u) => u.go)
  const zone = (z: string) => s.pallets.filter((p) => p.zone === z)
  const Dock = ({ id }: { id: string }) => {
    const a = s.asns.find((x) => x.dockId === id && ['PLANNED', 'RECEIVING', 'PUTAWAY'].includes(x.status))
    const o = s.orders.find((x) => x.dockId === id && !['SHIPPED', 'CANCELLED'].includes(x.status))
    const st = a ? ASN_STATUS[a.status] : o ? DO_STATUS[o.status] : null
    return (
      <button type="button" disabled={!st} title={a?.id ?? o?.id} onClick={() => (a ? go('inbound', { asn: a.id }) : go('outbound', { order: o!.id }))} className={cx('min-w-0 rounded-md border px-2.5 py-1.5 text-left', st ? 'border-line-2 bg-white hover:border-navy' : 'border-dashed border-line-2 text-mute')}>
        <span className="block text-xs font-semibold whitespace-nowrap">{id}</span><span className="block text-xs">{(a?.id ?? o?.id)?.replace(/-\d{4}-/, ' ') ?? 'Trống'}</span>{st && <span className="block text-2xs text-mute">{st.name}</span>}
      </button>
    )
  }
  const Area = ({ name, z, page }: { name: string; z: string; page: () => void }) => { const ps = zone(z); return <button type="button" onClick={page} className="min-w-0 rounded-md border border-line-2 bg-white px-2.5 py-1.5 text-left hover:border-navy"><span className="block truncate text-xs font-semibold">{name}</span><span className="block text-xs">{ps.length} pallet</span><span className="block text-2xs text-mute">{ps[0] ? `${ps[0].lpn}${ps.length > 1 ? ` và ${ps.length - 1} mã khác` : ''}` : 'Đang trống'}</span></button> }
  return (
    <div className="grid items-stretch gap-2 @[560px]:grid-cols-2 [&>svg]:self-center @[1080px]:grid-cols-[3fr_auto_2.4fr_auto_1.2fr_auto_1.2fr_auto_3fr]">
      <div className="grid grid-cols-3 gap-2">{s.docks.filter((d) => d.kind === 'IN' && d.active).map((d) => <Dock key={d.id} id={d.id} />)}</div>
      <ArrowRight size={16} className="hidden text-slate-400 @[1080px]:block" aria-hidden />
      <div className="grid grid-cols-2 gap-2"><Area name="Staging" z="STAGING" page={() => go('inbound', { tab: 'staging' })} /><Area name="Khu QA" z="QA_AREA" page={() => go('inbound', { tab: 'staging' })} /></div>
      <ArrowRight size={16} className="hidden text-slate-400 @[1080px]:block" aria-hidden />
      <div className="rounded-md bg-side px-2.5 py-1.5 text-white"><span className="block text-xs font-semibold">Kệ AS/RS</span><span className="block text-xs">{s.locs.length} ô</span><span className="block truncate text-2xs text-slate-300">{zone('RACK').length} pallet</span></div>
      <ArrowRight size={16} className="hidden text-slate-400 @[1080px]:block" aria-hidden />
      <Area name="Khu xuất" z="OUTBOUND" page={() => go('outbound')} />
      <ArrowRight size={16} className="hidden text-slate-400 @[1080px]:block" aria-hidden />
      <div className="grid grid-cols-3 gap-2">{s.docks.filter((d) => d.kind === 'OUT' && d.active).map((d) => <Dock key={d.id} id={d.id} />)}</div>
    </div>
  )
}
