import { useState } from 'react'
import { Activity, BatteryMedium, CirclePause, CirclePlay, Cpu, Eye, Flame, Hand, Network, PackageX, ServerCog, Thermometer, TriangleAlert, Unplug, Warehouse, type LucideIcon } from 'lucide-react'
import type { Fault, FaultType } from '../types'
import { FAULT } from '../lib/labels'
import { fDateTime, fNum } from '../lib/format'
import { can } from '../store/perm'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { useIot, type Reading } from '../store/iot'
import { useCrane } from '../store/crane'
import { askReason } from '../store/ui'
import { Spark } from '../components/charts'
import { PageHead } from '../components/Shell'
import { Badge, Button, Card, Check2, cx, Empty, Note, Segmented, Table, Tabs, Toggle } from '../components/ui'

const F_ICON: Record<FaultType, LucideIcon> = { CHUTE_FULL: PackageX, MOTOR_HOT: Flame, PALLET_SIZE: TriangleAlert, WCS_LOST: Unplug }

export function ControlTower() {
  const s = useWms((x) => x.s)
  const { items, paused, tick } = useIot()
  const [tab, setTab] = useState<'fault' | 'sensor' | 'arch'>('fault')
  const open = s.faults.filter((f) => !f.closedAt)
  const bad = items.filter((r) => r.bad).length
  const st = s.settings
  const grp = (g: Reading['group']) => items.filter((r) => r.group === g)
  const State = ({ r }: { r: Reading }) => <Badge tone={r.bad ? 'red' : r.state === 'Dừng băng tải' || r.state === 'Mất tín hiệu WCS' ? 'amber' : r.state === 'Đang chạy' || r.state === 'Có kiện qua' ? 'sky' : 'green'}>{r.state}</Badge>
  const name = { key: 'n', head: 'Thiết bị', cell: (r: Reading) => <><b className="font-semibold">{r.id}</b> {r.name}<span className="block text-xs text-mute">{r.bad && r.bad !== r.state ? <span className="text-red-700">{r.bad}</span> : r.place}</span></> }
  const state = { key: 's', head: 'Trạng thái', cell: (r: Reading) => <State r={r} /> }
  const spark = { key: 'g', head: 'Diễn biến', cell: (r: Reading) => <Spark data={r.hist} color={r.bad ? '#DC2626' : '#1E3A8A'} /> }
  return (
    <>
      <PageHead manage title="Thiết bị và sự cố" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'fault', label: 'Sự cố', count: open.length }, { value: 'sensor', label: 'Cảm biến và thiết bị', count: bad }, { value: 'arch', label: 'Mô hình 4 tầng' }]} />
      {tab === 'arch' && <div className="mt-5"><Architecture /></div>}
      {tab === 'fault' && <div className="mt-5 grid items-start gap-5 @[1000px]:grid-cols-2">
        <Card title="Giả lập sự cố" sub="Kích hoạt để xem hệ thống cảnh báo và chặn công đoạn liên quan" pad={false}>
          <ul>{(Object.keys(FAULT) as FaultType[]).map((t) => { const f = open.find((x) => x.type === t); const I = F_ICON[t]; return (
            <li key={t} className={cx('flex items-start gap-3 border-b border-line px-4 py-3 last:border-0', f && 'bg-red-50')}>
              <I size={19} className={cx('mt-0.5 shrink-0', f ? 'text-red-600' : 'text-slate-400')} aria-hidden />
              <div className="min-w-0 flex-1"><p className="font-semibold">{FAULT[t].name}</p><p className="text-xs text-mute">{FAULT[t].device}</p><p className="text-xs text-sub">{FAULT[t].effect}</p></div>
              {f ? <Badge tone="red">{f.id}</Badge> : <Button size="sm" perm="fault.manage" data-fault={t} onClick={() => act((d) => ops.injectFault(d, t))}>Kích hoạt</Button>}
            </li>) })}</ul>
        </Card>
        <Tickets open={open} />
      </div>}
      {tab === 'sensor' && <><div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3"><p className="text-mute">Số đo do mô phỏng sinh ra, cập nhật mỗi 2,5 giây.</p><Button icon={paused ? CirclePlay : CirclePause} onClick={() => useIot.setState({ paused: !paused })}>{paused ? 'Tiếp tục cập nhật' : 'Tạm dừng cập nhật'}</Button></div>
      <div className="grid items-start gap-5 @[1000px]:grid-cols-2">
        <Card title={<Title icon={Eye}>Cảm biến quang và tiệm cận</Title>} pad={false}><Table label="Cảm biến quang" rows={grp('EYE')} rowKey={(r) => r.id} cols={[name, { key: 'a', head: 'Số kiện đã qua', num: true, cell: (r) => fNum(r.a) }, { key: 'b', head: 'Kiện/phút', num: true, cell: (r) => fNum(r.b, 1) }, state]} /></Card>
        <Card title={<Title icon={Activity}>Động cơ băng tải và cần cẩu</Title>} sub={`Ngưỡng ${fNum(st.motorTempMax)} °C, ${fNum(st.motorAmpMax)} A`} pad={false}><Table label="Động cơ" rows={grp('MOTOR')} rowKey={(r) => r.id} cols={[name, { key: 'a', head: 'Nhiệt độ', num: true, cell: (r) => `${fNum(r.a, 1)} °C` }, { key: 'b', head: 'Dòng điện', num: true, cell: (r) => `${fNum(r.b, 1)} A` }, spark, state]} /></Card>
        <Card title={<Title icon={Thermometer}>Nhiệt độ và độ ẩm kho</Title>} sub={`Ngưỡng ${fNum(st.tempMin)}–${fNum(st.tempMax)} °C, ẩm tối đa ${fNum(st.humMax)}%. Đổi ở Danh mục & cài đặt.`} pad={false}><Table label="Môi trường" rows={grp('ENV')} rowKey={(r) => r.id} cols={[name, { key: 'a', head: 'Nhiệt độ', num: true, cell: (r) => `${fNum(r.a, 1)} °C` }, { key: 'b', head: 'Độ ẩm', num: true, cell: (r) => `${fNum(r.b)}%` }, spark, state]} /></Card>
        <Card title={<Title icon={BatteryMedium}>Xe nâng điện và AGV</Title>} sub={`Cảnh báo khi pin dưới ${fNum(st.batteryMin)}%`} pad={false}><Table label="Thiết bị chạy điện" rows={grp('VEHICLE')} rowKey={(r) => r.id} cols={[name, { key: 'a', head: 'Pin', num: true, cell: (r) => <span className="inline-flex items-center gap-2"><span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200"><i className="block h-full" style={{ width: `${r.a}%`, background: r.bad ? '#DC2626' : r.a < 35 ? '#D97706' : '#16A34A' }} /></span>{fNum(r.a)}%</span> }, { key: 'b', head: 'Hành trình', num: true, cell: (r) => `${fNum(r.b, 1)} km` }, state]} /></Card>
      </div>
      <p className="mt-3 text-xs text-mute">Lần cập nhật thứ {fNum(tick)}{paused && ', đang tạm dừng'}. Người trực: {can(s.role, 'fault.manage') ? 'được phép xử lý sự cố' : 'chỉ xem'}.</p></>}
    </>
  )
}
const Title = ({ icon: I, children }: { icon: LucideIcon; children: React.ReactNode }) => <span className="flex items-center gap-2"><I size={17} className="text-navy" aria-hidden />{children}</span>

function Architecture() {
  const s = useWms((x) => x.s)
  const { items, paused } = useIot()
  const crane = useCrane()
  const lost = s.faults.some((f) => f.type === 'WCS_LOST' && !f.closedAt)
  const manual = s.settings.manualMode
  const last = s.log[0]
  const Node = ({ icon: I, tier, name, lines, dark }: { icon: LucideIcon; tier: string; name: string; lines: string[]; dark?: boolean }) => (
    <div className={cx('min-w-0 flex-1 rounded-lg border p-3', dark ? 'border-side bg-side text-white' : 'border-line-2 bg-white')}>
      <p className={cx('text-2xs', dark ? 'text-slate-300' : 'text-mute')}>{tier}</p><p className="flex items-center gap-2 font-semibold"><I size={17} aria-hidden />{name}</p>
      {lines.map((l) => <p key={l} className={cx('mt-0.5 text-xs', dark ? 'text-slate-300' : 'text-sub')}>{l}</p>)}
    </div>
  )
  const Link = ({ down, up, broken }: { down: string; up: string; broken?: boolean }) => (
    <div className="flex shrink-0 flex-col items-center justify-center gap-1 py-1 text-center text-2xs text-mute xl:w-[132px]">
      <span>{broken ? 'Đứt kết nối' : down}</span>
      <svg viewBox="0 0 120 22" className="h-[22px] w-[120px]" aria-hidden>{[[6, 0], [16, 1]].map(([y, rev]) => <g key={y} stroke={broken ? '#DC2626' : rev ? '#EA580C' : '#1E3A8A'} fill="none" strokeWidth={2.5} transform={rev ? `rotate(180 60 ${y})` : undefined}><path d={`M4 ${y}H112`} className={broken || paused ? '' : 'anim-flow'} strokeDasharray={broken ? '3 9' : '6 8'} /><path d={`M108 ${y - 4}l6 4l-6 4`} /></g>)}</svg>
      <span>{broken ? (manual ? 'Đang chạy thủ công' : 'Lệnh cẩu bị chặn') : up}</span>
    </div>
  )
  const openDocs = s.orders.filter((o) => !['SHIPPED', 'CANCELLED'].includes(o.status)).length + s.asns.filter((a) => !['DONE', 'CANCELLED'].includes(a.status)).length
  return (
    <Card title="Kiến trúc điều khiển 4 tầng" sub="Nhịp dữ liệu giữa phần mềm quản lý và thiết bị">
      <div className="flex flex-col items-stretch xl:flex-row">
        <Node tier="Tầng 4" icon={Network} name="ERP" lines={['Đơn hàng, ASN, kế toán', `${openDocs} chứng từ đang mở`]} />
        <Link down="ASN, DO" up="GRN, xác nhận xuất" />
        <Node dark tier="Tầng 3" icon={Warehouse} name="WMS (SmartWMS)" lines={[`${s.pallets.filter((p) => p.zone === 'RACK').length} pallet trên kệ`, `Bút toán gần nhất: ${last?.action} ${last?.at.slice(11, 16)}`]} />
        <Link broken={lost} down="Lệnh cất, lấy" up="Xác nhận lệnh" />
        <Node tier="Tầng 2" icon={ServerCog} name="WES / WCS" lines={[`Cần cẩu (ACS): ${lost ? 'mất tín hiệu' : crane.phase}`, `${crane.queue.length} lệnh trong hàng đợi`]} />
        <Link down="Tín hiệu điều khiển" up="Trạng thái, số đo" />
        <Node tier="Tầng 1" icon={Cpu} name="Thiết bị & IoT" lines={[`${items.length} điểm đo trong 4 nhóm`, `${items.filter((r) => r.bad).length} điểm vượt ngưỡng`]} />
      </div>
    </Card>
  )
}

function Tickets({ open }: { open: Fault[] }) {
  const s = useWms((x) => x.s)
  const [view, setView] = useState<'open' | 'done'>('open')
  const closed = s.faults.filter((f) => f.closedAt)
  const ok = can(s.role, 'fault.manage')
  return (
    <Card title="Phiếu kiểm tra bảo trì" sub="Làm xong các bước rồi mới đóng được sự cố" pad={false} actions={<Segmented label="Lọc phiếu" value={view} onChange={setView} options={[{ value: 'open', label: `Đang mở (${open.length})` }, { value: 'done', label: `Đã đóng (${closed.length})` }]} />}>
      {view === 'open' && open.length > 0 && (
        <div className="space-y-2 border-b border-line bg-amber-50 px-4 py-3">
          <Toggle on={s.settings.manualMode} disabled={!ok} onChange={(v) => act((d) => ops.setManualMode(d, v))} label="Chế độ dự phòng thủ công" />
          <p className="flex gap-1.5 text-xs text-sub"><Hand size={14} className="mt-px shrink-0" aria-hidden />{s.settings.manualMode ? 'Đang chạy dự phòng: các công đoạn bị chặn được mở, nhật ký ghi rõ thao tác làm bằng tay.' : 'Bật khi cần tiếp tục làm việc trong lúc chờ sửa thiết bị.'}</p>
        </div>
      )}
      {view === 'open' ? open.length ? <ul>{open.map((f) => (
        <li key={f.id} className="space-y-2.5 border-b border-line px-4 py-3 last:border-0" data-ticket={f.type}>
          <p className="flex flex-wrap items-center gap-2"><b className="font-semibold">{f.id}</b>{FAULT[f.type].name}<span className="text-xs text-mute">mở lúc {fDateTime(f.openedAt)}</span></p>
          <Note tone="amber" icon={Hand}>Dự phòng: {FAULT[f.type].fallback}</Note>
          <div className="flex flex-col gap-1.5">{FAULT[f.type].steps.map((x, i) => <Check2 key={x} checked={f.steps[i]} disabled={!ok} onChange={() => act((d) => ops.toggleFaultStep(d, f.id, i), { silent: true })}>{x}</Check2>)}</div>
          <Button size="sm" variant="primary" perm="fault.manage" disabled={!f.steps.every(Boolean)} title={f.steps.every(Boolean) ? undefined : 'Cần đánh dấu xong mọi bước'} onClick={() => askReason({ title: `Đóng ${f.id}`, label: 'Kết quả xử lý', confirm: 'Đóng sự cố', suggestions: ['Đã xử lý, thiết bị chạy bình thường', 'Đã thay linh kiện và chạy thử đạt'] }).then((r) => r && act((d) => ops.closeFault(d, f.id, r)))}>Đóng sự cố</Button>
        </li>))}</ul> : <Empty title="Không có sự cố đang mở" icon={Cpu}>Kích hoạt một sự cố ở khung bên cạnh để xem quy trình xử lý.</Empty>
        : closed.length ? <ul>{closed.map((f) => <li key={f.id} className="border-b border-line px-4 py-2.5 last:border-0"><b className="font-semibold">{f.id}</b> {FAULT[f.type].name}<span className="block text-xs text-mute">{fDateTime(f.openedAt)} đến {fDateTime(f.closedAt)}: {f.resolution}</span></li>)}</ul> : <Empty title="Chưa có phiếu đã đóng" />}
    </Card>
  )
}
