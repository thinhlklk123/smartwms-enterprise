import { useMemo } from 'react'
import { ArrowRight, ClipboardCheck, PackageOpen, ScanLine, Truck, type LucideIcon } from 'lucide-react'
import { kpis, todos } from '../lib/selectors'
import { fNum, fPct } from '../lib/format'
import { LIVE_CAMERA } from '../lib/env'
import { useWms } from '../store/wms'
import { useIot } from '../store/iot'
import { useUi, type Focus, type Page } from '../store/ui'
import { TodoList } from '../components/Shell'
import { Bar, Button, Card, cx } from '../components/ui'

function Tile({ icon: Icon, name, count, note, to, focus, main }: { icon: LucideIcon; name: string; count: string; note: string; to: Page; focus?: Focus; main?: boolean }) {
  return (
    <button type="button" onClick={() => useUi.getState().go(to, focus)} className={cx('flex min-h-36 flex-col justify-between rounded-2xl border p-4 text-left sm:p-5 transition-colors', main ? 'border-act bg-act text-white hover:bg-act-2' : 'border-line bg-white shadow-card hover:border-navy')}>
      <span className="flex items-center justify-between"><Icon size={30} strokeWidth={1.8} className={main ? '' : 'text-navy'} aria-hidden /><ArrowRight size={20} className={main ? 'text-white/80' : 'text-slate-400'} aria-hidden /></span>
      <span><b className="block text-xl font-semibold">{name}</b><span className={cx('block', main ? 'text-white' : 'font-medium text-ink')}>{count}</span><span className={cx('block text-xs', main ? 'text-white/90' : 'text-mute')}>{note}</span></span>
    </button>
  )
}

/** Trang chủ chỉ trả lời hai câu: làm gì trước, và kho đang thế nào. Biểu đồ nằm ở Quản lý, Số liệu kho. */
export function Home() {
  const s = useWms((x) => x.s)
  const sensors = useIot((x) => x.items)
  const go = useUi((u) => u.go)
  const k = useMemo(() => kpis(s), [s])
  const list = useMemo(() => todos(s, sensors), [s, sensors])
  const counts = s.counts.filter((c) => c.status !== 'APPROVED')
  const Row = ({ label, value, tone }: { label: string; value: string; tone?: string }) => <div className="flex items-baseline justify-between gap-3 py-2.5"><span className="text-sub">{label}</span><b className={cx('text-base font-semibold', tone)}>{value}</b></div>
  return (
    <>
      <h1 className="mb-5 text-xl font-semibold">Hôm nay cần làm gì?</h1>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 @[1000px]:grid-cols-4">
        <Tile icon={PackageOpen} name="Nhập kho" count={`${k.openAsn.length} phiếu đang chờ`} note={k.staging.length ? `${k.staging.length} pallet chờ cất lên kệ` : 'Nhận hàng, cất lên kệ'} to="inbound" />
        <Tile icon={Truck} name="Xuất kho" count={`${k.openDo.length} đơn đang chờ`} note="Giữ hàng, lấy, cân, giao xe" to="outbound" />
        <Tile icon={ClipboardCheck} name="Kiểm kê" count={`${counts.length} phiếu đang mở`} note="Đếm và đối chiếu tồn" to="inventory" focus={{ tab: 'count' }} />
        <Tile icon={ScanLine} name="Quét mã" count={LIVE_CAMERA ? 'Bằng camera' : 'Như máy cầm tay'} note="Cất, lấy, đếm, tra cứu" to="scanner" main />
      </div>
      <div className="mt-6 grid items-start gap-5 @[820px]:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="Nên làm trước" pad={false}><TodoList list={list.slice(0, 5)} /></Card>
        <Card title="Tình hình kho" actions={<Button size="sm" onClick={() => go('overview')}>Xem số liệu</Button>}>
          <div className="mb-1 flex items-baseline justify-between"><span className="text-sub">Đang dùng</span><b className="text-base font-semibold">{k.used}/{k.locs} ô, {fPct(k.fill, 0)}</b></div>
          <Bar value={k.fill} label={`Lấp đầy ${fPct(k.fill, 0)}`} />
          <div className="mt-2 divide-y divide-line">
            <Row label="Sẵn sàng xuất" value={`${fNum(k.availPallets)} pallet`} />
            <Row label="Cận hạn" value={`${k.near.length} pallet`} tone={k.near.length ? 'text-amber-700' : ''} />
            <Row label="Quá hạn" value={`${k.expired.length} pallet`} tone={k.expired.length ? 'text-red-700' : ''} />
          </div>
        </Card>
      </div>
    </>
  )
}
