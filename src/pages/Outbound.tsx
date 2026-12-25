import { useMemo, useState } from 'react'
import { ArrowLeftRight, Ban, Check, Circle, CircleCheck, Layers, PackageCheck, Play, Plus, Printer, QrCode, RotateCcw, Scale, ScanLine, Truck } from 'lucide-react'
import type { DeliveryOrder, Pallet, Rule, WmsState } from '../types'
import { DO_STATUS, RULE } from '../lib/labels'
import { optimizeRoute, singleCycle } from '../lib/crane'
import { isAvailable, planAllocation, sortByRule, type Ordering } from '../lib/rules'
import { addDays, daysLeft, fDate, fDateTime, fKg, fNum, fPct, fSec } from '../lib/format'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { craneIdle } from '../store/crane'
import { askConfirm, askReason, useUi } from '../store/ui'
import { printIssue, printLabels, printPickList, printWaybill } from '../components/Print'
import { PageHead } from '../components/Shell'
import { BackLink, Badge, Button, Card, Check2, Code, cx, DocRow, Empty, Facts, Field, DateInput, Input, Menu, Modal, More, Note, NumInput, Segmented, Select, Stepper, Table } from '../components/ui'
import { LineEditor } from './Inbound'

const STEPS = ['Lập đơn', 'Giữ hàng', 'Lấy hàng', 'Cân và đóng gói', 'Giao xe']
const STEP = { NEW: 1, ALLOCATED: 2, PICKING: 2, PACKING: 3, SHIPPED: 5, CANCELLED: 0 }
const NEXT: Record<DeliveryOrder['status'], string> = { NEW: 'Giữ hàng', ALLOCATED: 'Lấy hàng', PICKING: 'Lấy tiếp', PACKING: 'Cân hàng', SHIPPED: 'Xem', CANCELLED: 'Xem' }
const openDo = (o: DeliveryOrder) => !['SHIPPED', 'CANCELLED'].includes(o.status)

export function Outbound() {
  const s = useWms((x) => x.s)
  const { focus, go } = useUi()
  const [all, setAll] = useState(false)
  const [create, setCreate] = useState(false)
  const cur = s.orders.find((o) => o.id === focus.order)
  if (cur) return <OrderDetail key={cur.id} o={cur} />
  const list = s.orders.filter((o) => all || openDo(o)).slice().sort((a, b) => Number(openDo(b)) - Number(openDo(a)) || (openDo(a) ? a.due.localeCompare(b.due) : b.due.localeCompare(a.due)))
  return (
    <>
      <PageHead title="Xuất kho" sub="Đơn cần giao sớm nhất nằm trên cùng"><Button variant="action" size="lg" perm="order.plan" icon={Plus} onClick={() => setCreate(true)}>Tạo đơn xuất</Button></PageHead>
      <Card pad={false}>
        <ul>
          {list.map((o) => <DocRow key={o.id} id={<>{o.id}{o.priority === 'URGENT' && <span className="ml-2 text-sm text-red-700">Khẩn</span>}</>} sub={s.partners.find((p) => p.id === o.customerId)?.name} meta={<>{o.lines.reduce((n, l) => n + l.qty, 0)} pallet<span className="block text-xs text-mute">giao {fDateTime(o.due)}</span></>} badge={<Badge tone={DO_STATUS[o.status].tone}>{DO_STATUS[o.status].name}</Badge>} next={NEXT[o.status]} onClick={() => go('outbound', { order: o.id })} />)}
          {!list.length && <Empty title="Không có đơn đang chờ">Bấm "Tạo đơn xuất" để bắt đầu.</Empty>}
        </ul>
        <div className="px-5 py-3"><Check2 checked={all} onChange={setAll}>Hiện cả đơn đã xong</Check2></div>
      </Card>
      {create && <CreateOrder onClose={() => setCreate(false)} onCreated={(id) => go('outbound', { order: id })} />}
    </>
  )
}

function CreateOrder({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const s = useWms((x) => x.s)
  const cus = s.partners.filter((p) => p.kind === 'CUSTOMER' && p.active)
  const docks = s.docks.filter((d) => d.kind === 'OUT' && d.active)
  const [f, setF] = useState({ customerId: cus[0]?.id ?? '', route: cus[0]?.address ?? '', dockId: docks[0]?.id ?? '', priority: 'NORMAL' as DeliveryOrder['priority'], due: `${addDays(1)}T10:00` })
  const [lines, setLines] = useState([{ sku: s.skus.find((k) => k.active)?.code ?? '', qty: 1 }])
  const save = () => { const r = act((d) => ops.createOrder(d, { ...f, due: `${f.due}:00`, lines })); if (r.ok) { onCreated(r.out.id!); onClose() } }
  return (
    <Modal title="Tạo đơn xuất kho (DO)" onClose={onClose} footer={<><Button onClick={onClose}>Đóng</Button><Button variant="action" icon={PackageCheck} disabled={!f.route.trim() || !f.due} onClick={save}>Lập đơn</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Khách hàng" className="sm:col-span-2"><Select data-autofocus value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value, route: cus.find((c) => c.id === e.target.value)?.address ?? '' })} options={cus.map((p) => ({ value: p.id, label: p.name }))} /></Field>
        <Field label="Tuyến / địa chỉ giao" className="sm:col-span-2"><Input value={f.route} onChange={(e) => setF({ ...f, route: e.target.value })} /></Field>
        <Field label="Cửa xuất (Dock)"><Select value={f.dockId} onChange={(e) => setF({ ...f, dockId: e.target.value })} options={docks.map((d) => ({ value: d.id, label: d.name }))} /></Field>
        <Field label="Hạn giao"><DateInput time value={f.due} onChange={(v) => setF({ ...f, due: v })} /></Field>
        <Field label="Độ ưu tiên"><Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as DeliveryOrder['priority'] })} options={[{ value: 'NORMAL', label: 'Thường' }, { value: 'URGENT', label: 'Khẩn' }]} /></Field>
      </div>
      <LineEditor title="Hàng cần xuất" lines={lines} onChange={setLines} hint={(sku, qty) => { const n = s.pallets.filter((p) => p.sku === sku && isAvailable(p)).length; return <p className={cx('mt-0.5 text-xs', qty > n ? 'font-medium text-red-700' : 'text-mute')}>Khả dụng {n} pallet{qty > n && `, thiếu ${qty - n} pallet`}</p> }} />
    </Modal>
  )
}

function OrderDetail({ o }: { o: DeliveryOrder }) {
  const s = useWms((x) => x.s)
  const st = DO_STATUS[o.status]
  const has = o.picks.length > 0
  const cancel = () => askReason({ title: `Hủy đơn ${o.id}`, body: 'Pallet đang giữ được trả về khả dụng. Pallet đã lấy khỏi kệ chuyển về Staging để cất lại.', label: 'Lý do hủy', confirm: 'Hủy đơn', danger: true, suggestions: ['Khách hàng hủy', 'Lập trùng đơn'] }).then((r) => r && act((d) => ops.cancelOrder(d, o.id, r)))
  return (
    <div className="mx-auto max-w-[920px]">
      <BackLink onClick={() => useUi.getState().go('outbound')}>Đơn xuất</BackLink>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="flex flex-wrap items-center gap-3 text-xl font-semibold">{o.id}<Badge tone={st.tone}>{st.name}</Badge>{o.priority === 'URGENT' && <Badge tone="red">Khẩn</Badge>}</h1><p className="text-mute">{s.partners.find((p) => p.id === o.customerId)?.name}, giao {fDateTime(o.due)}</p></div>
        <Menu items={[
          has && { icon: Printer, label: 'In phiếu lấy hàng', onClick: () => printPickList(s, o) },
          has && { icon: Printer, label: 'In phiếu xuất kho', onClick: () => printIssue(s, o) },
          has && !!o.waybill && { icon: Printer, label: 'In nhãn vận đơn', onClick: () => printWaybill(s, o) },
          has && openDo(o) && { icon: QrCode, label: 'In nhãn pallet cần lấy', onClick: () => printLabels(s, `Nhãn ${o.id}`, o.picks.map((k) => k.lpn)) },
          (o.status === 'ALLOCATED' || (o.status === 'PICKING' && !o.picks.some((k) => k.picked))) && { icon: RotateCcw, label: 'Bỏ giữ hàng, chọn lại', perm: 'order.allocate', onClick: () => act((d) => ops.deallocateOrder(d, o.id)) },
          openDo(o) && { icon: Ban, label: 'Hủy đơn', perm: 'order.plan', danger: true, onClick: cancel },
        ]} />
      </div>
      {o.status !== 'CANCELLED' && <div className="mb-5"><Stepper steps={STEPS} current={STEP[o.status]} /></div>}
      <div className="space-y-4">
        {o.status !== 'NEW' && <ShortNote o={o} />}
        {o.status === 'NEW' && <Allocate o={o} />}
        {o.status === 'ALLOCATED' && <Card>
          <p className="text-lg font-semibold">Đã giữ {o.picks.length} pallet, sẵn sàng lấy</p>
          <p className="mt-1 text-sub">Thứ tự lấy được xếp theo đường chạy ngắn của cần cẩu.</p>
          <Button className="mt-5" size="lg" variant="action" perm="order.pick" icon={Play} onClick={() => act((d) => ops.startPicking(d, o.id))}>Bắt đầu lấy hàng</Button>
        </Card>}
        {o.status === 'PICKING' && <Picking o={o} />}
        {o.status === 'PACKING' && <Packing o={o} />}
        {o.status === 'SHIPPED' && <Card><p className="text-lg font-semibold">Đã giao {o.picks.length} pallet cho xe {o.truck}</p><p className="mt-1 text-sub">Xuất bến {fDateTime(o.shippedAt)}, vận đơn {o.waybill}.</p></Card>}
        {o.status === 'CANCELLED' && <Note>Đơn đã hủy. Xem lý do trong nhật ký giao dịch.</Note>}
        <More label={has ? `Chi tiết đơn, ${o.picks.length} pallet` : 'Chi tiết đơn'} pad={false}>
          <div className="space-y-3 p-4">
            <Facts cols={3} items={[['Tuyến / địa chỉ', o.route], ['Cửa xuất', o.dockId], ['Quy tắc chọn pallet', o.rule === 'MANUAL' ? 'Tự chọn' : o.rule], ['Vận đơn', o.waybill ?? 'Chưa có'], ['Biển số xe', o.truck ?? 'Chưa gán'], ['Hàng đặt', o.lines.map((l) => `${l.qty} pallet ${l.sku}`).join(', ')]]} />
            {o.backorderOf && <Note tone="amber">Đơn bổ sung cho phần thiếu của <Code onClick={() => useUi.getState().go('outbound', { order: o.backorderOf! })}>{o.backorderOf}</Code>.</Note>}
            {o.backorderId && <Note tone="amber">Phần thiếu đã chuyển sang <Code onClick={() => useUi.getState().go('outbound', { order: o.backorderId! })}>{o.backorderId}</Code>.</Note>}
          </div>
          {has && <div className="border-t border-line"><PickTable o={o} /></div>}
        </More>
      </div>
    </div>
  )
}

function ShortNote({ o }: { o: DeliveryOrder }) {
  const miss = o.lines.map((l) => ({ sku: l.sku, n: l.qty - o.picks.filter((k) => k.sku === l.sku).length })).filter((x) => x.n > 0)
  if (!miss.length) return null
  return <Note tone="amber">Thiếu hàng: {miss.map((m) => `${m.n} pallet ${m.sku}`).join(', ')}. {o.status === 'SHIPPED' ? '' : 'Hệ thống tự tạo đơn bổ sung khi xuất bến.'}</Note>
}

function PickTable({ o }: { o: DeliveryOrder }) {
  const s = useWms((x) => x.s)
  const L = new Map(s.locs.map((l) => [l.id, l]))
  const P = new Map(s.pallets.map((p) => [p.lpn, p]))
  return <Table label="Danh sách pallet" rows={o.picks} rowKey={(k) => k.lpn} cols={[
    { key: 'loc', head: 'Ô kệ', cell: (k) => <Code>{k.loc}</Code> }, { key: 'lpn', head: 'Pallet', cell: (k) => <Code onClick={() => useUi.setState({ drawer: { lpn: k.lpn } })}>{k.lpn}</Code> }, { key: 'sku', head: 'Mặt hàng', cell: (k) => k.sku },
    { key: 'exp', head: 'HSD', cell: (k) => fDate(P.get(k.lpn)?.exp) }, { key: 't', head: 'Cần cẩu', num: true, cell: (k) => (L.has(k.loc) ? fSec(singleCycle(L.get(k.loc)!, s.settings)) : '–') },
    { key: 'st', head: 'Trạng thái', cell: (k) => (o.status === 'SHIPPED' ? <Badge tone="green">Đã xuất</Badge> : k.picked ? <Badge tone="green">Đã lấy</Badge> : <Badge tone="sky">Đã giữ</Badge>) },
  ]} />
}

const RULES: { value: Rule; label: string }[] = [{ value: 'FEFO', label: 'Hết hạn trước (FEFO)' }, { value: 'FIFO', label: 'Nhập trước (FIFO)' }, { value: 'LIFO', label: 'Nhập sau (LIFO)' }, { value: 'MANUAL', label: 'Tự chọn' }]
function Allocate({ o }: { o: DeliveryOrder }) {
  const s = useWms((x) => x.s)
  const [rule, setRule] = useState<Rule>(o.rule)
  const [manual, setManual] = useState<string[]>([])
  const [cmp, setCmp] = useState(false)
  const plan = useMemo(() => planAllocation(s, o.lines, rule === 'MANUAL' ? 'FEFO' : rule), [s, o.lines, rule])
  const chosen = rule === 'MANUAL' ? manual.map((x) => s.pallets.find((p) => p.lpn === x)!).filter((p) => p && isAvailable(p)) : plan.flatMap((r) => r.picks)
  const short = o.lines.map((l) => ({ sku: l.sku, n: l.qty - chosen.filter((p) => p.sku === l.sku).length })).filter((x) => x.n > 0)
  const go = async () => {
    const allow = short.length > 0
    if (allow && !(await askConfirm({ title: 'Giữ thiếu hàng', body: `Thiếu ${short.map((m) => `${m.n} pallet ${m.sku}`).join(', ')}. Giữ ${chosen.length} pallet hiện có và chuyển phần thiếu sang đơn bổ sung khi xuất bến?`, confirm: 'Giữ phần có sẵn' }))) return
    act((d) => ops.allocateOrder(d, o.id, rule, manual, allow))
  }
  return (
    <Card>
      <p className="text-lg font-semibold">Chọn pallet để giữ cho đơn: {o.lines.map((l) => `${l.qty} pallet ${l.sku}`).join(', ')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3"><Segmented label="Quy tắc cấp phát" value={rule} onChange={setRule} options={RULES} /><Button variant="ghost" size="sm" icon={ArrowLeftRight} onClick={() => setCmp(true)}>So sánh FEFO với FIFO</Button></div>
      {rule === 'MANUAL' ? <ManualPick o={o} value={manual} onChange={setManual} /> : (
        <div className="mt-4 overflow-hidden rounded-lg border border-line" data-testid="plan"><Table label="Pallet sẽ giữ" empty="Không có pallet khả dụng" rows={chosen} rowKey={(p) => p.lpn} cols={[
          { key: 'lpn', head: 'Pallet', cell: (p) => <Code>{p.lpn}</Code> }, { key: 'sku', head: 'Mặt hàng', cell: (p) => p.sku }, { key: 'loc', head: 'Ô kệ', cell: (p) => p.loc }, { key: 'exp', head: 'HSD', cell: (p) => fDate(p.exp) }, { key: 'd', head: 'Còn hạn', num: true, cell: (p) => `${fNum(daysLeft(p.exp))} ngày` },
        ]} /></div>
      )}
      {short.length > 0 && rule !== 'MANUAL' && <div className="mt-3"><Note tone="red">Không đủ hàng: thiếu {short.map((m) => `${m.n} pallet ${m.sku}`).join(', ')}.</Note></div>}
      <Button className="mt-5" size="lg" variant="action" perm="order.allocate" icon={Check} disabled={!chosen.length} onClick={go}>{short.length ? `Giữ phần có sẵn (${chosen.length} pallet)` : `Giữ ${chosen.length} pallet`}</Button>
      <More className="mt-4" label="Pallet nào bị loại và vì sao?" pad={false}><Table label="Khả dụng theo mặt hàng" rows={plan} rowKey={(r) => r.sku} cols={[
        { key: 'sku', head: 'Mặt hàng', cell: (r) => <><Code>{r.sku}</Code> {s.skus.find((k) => k.code === r.sku)?.name}</> }, { key: 'need', head: 'Cần', num: true, cell: (r) => r.need },
        { key: 'av', head: 'Khả dụng', num: true, cell: (r) => s.pallets.filter((p) => p.sku === r.sku && isAvailable(p)).length },
        { key: 'bl', head: 'Bị loại', cell: (r) => [[r.blocked.expired, 'hết hạn'], [r.blocked.hold, 'khóa QA'], [r.blocked.allocated, 'đã giữ cho đơn khác']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ') || 'Không' },
      ]} /></More>
      {cmp && <Compare o={o} onClose={() => setCmp(false)} onUse={(r) => { setRule(r); setCmp(false) }} />}
    </Card>
  )
}

function ManualPick({ o, value, onChange }: { o: DeliveryOrder; value: string[]; onChange: (v: string[]) => void }) {
  const s = useWms((x) => x.s)
  const L = new Map(s.locs.map((l) => [l.id, l]))
  return (
    <div className="mt-4 space-y-4">{o.lines.map((l) => {
      const list = sortByRule(s.pallets.filter((p) => p.sku === l.sku && isAvailable(p)), 'FEFO', L, s.settings)
      const n = value.filter((x) => list.some((p) => p.lpn === x)).length
      return <div key={l.sku}><p className="mb-1 font-medium">{l.sku}: đã chọn {n}/{l.qty}</p><div className="thin-scroll max-h-56 overflow-y-auto rounded-md border border-line"><Table label={`Pallet ${l.sku} khả dụng`} rows={list} rowKey={(p) => p.lpn} cols={[
        { key: 'x', head: '', cell: (p) => <Check2 checked={value.includes(p.lpn)} disabled={!value.includes(p.lpn) && n >= l.qty} onChange={(v) => onChange(v ? [...value, p.lpn] : value.filter((x) => x !== p.lpn))}><span className="font-semibold">{p.lpn}</span></Check2> },
        { key: 'loc', head: 'Vị trí', cell: (p) => p.loc }, { key: 'exp', head: 'HSD', cell: (p) => fDate(p.exp) }, { key: 'd', head: 'Còn lại', num: true, cell: (p) => `${fNum(daysLeft(p.exp))} ngày` }, { key: 'r', head: 'Ngày nhập', cell: (p) => fDate(p.received) },
      ]} /></div></div>
    })}</div>
  )
}

export function compareRules(s: WmsState, o: DeliveryOrder) {
  const L = new Map(s.locs.map((l) => [l.id, l]))
  return (['FEFO', 'FIFO'] as Ordering[]).map((rule) => {
    const plan = planAllocation(s, o.lines, rule)
    const picks = plan.flatMap((r) => r.picks)
    const left = s.pallets.filter((p) => o.lines.some((l) => l.sku === p.sku) && isAvailable(p) && !picks.includes(p))
    return {
      rule, plan, picks, nearest: picks.map((p) => p.exp).sort()[0] ?? null, avg: picks.length ? picks.reduce((n, p) => n + daysLeft(p.exp), 0) / picks.length : 0,
      seconds: picks.reduce((n, p) => n + singleCycle(L.get(p.loc!)!, s.settings), 0), route: optimizeRoute(picks.map((p) => ({ lpn: p.lpn, loc: p.loc! })), L, s.settings),
      atRisk: left.filter((p) => daysLeft(p.exp) <= s.settings.nearDays).length, nearOut: picks.filter((p) => daysLeft(p.exp) <= s.settings.nearDays).length,
    }
  })
}
function Compare({ o, onClose, onUse }: { o: DeliveryOrder; onClose: () => void; onUse: (r: Rule) => void }) {
  const s = useWms((x) => x.s)
  const [a, b] = compareRules(s, o)
  const same = a.picks.map((p) => p.lpn).sort().join() === b.picks.map((p) => p.lpn).sort().join()
  const dt = a.seconds - b.seconds
  const L = new Map(s.locs.map((l) => [l.id, l]))
  return (
    <Modal title={`So sánh FEFO và FIFO cho ${o.id}`} sub={o.lines.map((l) => `${l.qty} pallet ${l.sku}`).join(', ')} width={900} onClose={onClose}>
      <div className="grid gap-4 md:grid-cols-2">
        {[a, b].map((c) => (
          <section key={c.rule} className="rounded-lg border border-line p-3" data-testid={`cmp-${c.rule}`}>
            <h3 className="font-semibold">{RULE[c.rule]}</h3>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              <div><dt className="text-xs text-mute">HSD gần nhất được giải phóng</dt><dd className="text-lg font-semibold">{fDate(c.nearest)}</dd></div>
              <div><dt className="text-xs text-mute">Tổng thời gian cần cẩu</dt><dd className="text-lg font-semibold">{fSec(c.seconds)}</dd></div>
              <div><dt className="text-xs text-mute">Hạn còn lại trung bình</dt><dd className="font-semibold">{fNum(c.avg, 1)} ngày</dd></div>
              <div><dt className="text-xs text-mute">Pallet cận hạn: xuất / còn lại</dt><dd className="font-semibold">{c.nearOut} / {c.atRisk}</dd></div>
            </dl>
            <ul className="mt-3 space-y-1.5">{c.picks.map((p) => { const other = (c === a ? b : a).picks.includes(p); return <li key={p.lpn} className={cx('flex justify-between gap-2 rounded border px-2.5 py-1.5', other ? 'border-line' : 'border-orange-300 bg-act-soft')}><span><b className="font-semibold">{p.lpn}</b> <span className="text-mute">{p.sku}, {p.loc}</span></span><span className="text-right text-xs text-sub">HSD {fDate(p.exp)}<br />nhập {fDate(p.received)}, {fSec(singleCycle(L.get(p.loc!)!, s.settings))}</span></li> })}</ul>
            <Button size="sm" className="mt-3 w-full" onClick={() => onUse(c.rule)}>Dùng {c.rule}</Button>
          </section>
        ))}
      </div>
      <div className="mt-4"><Note tone={same ? 'slate' : 'green'} icon={Layers}>{same ? 'Hai quy tắc chọn cùng danh sách pallet cho đơn này.' : <>FEFO giải phóng {a.nearOut} pallet cận hạn, FIFO giải phóng {b.nearOut}. Sau khi xuất, kho còn {a.atRisk} pallet cận hạn nếu dùng FEFO và {b.atRisk} nếu dùng FIFO. {Math.abs(dt) < 0.05 ? 'Thời gian cần cẩu bằng nhau.' : `FEFO ${dt > 0 ? 'lâu hơn' : 'nhanh hơn'} ${fSec(Math.abs(dt))} (${fPct((Math.abs(dt) / b.seconds) * 100)}).`}</>}</Note></div>
      <p className="mt-2 text-xs text-mute">Ô tô cam là pallet chỉ có trong một phương án. Thời gian tính theo chu trình đơn cho từng pallet.</p>
    </Modal>
  )
}

/** Lấy lần lượt từng pallet và chờ cần cẩu chạy xong mới lấy pallet kế tiếp. */
let auto: string | null = null
async function runAll(id: string) {
  if (auto) return
  auto = id
  useUi.getState().go('map', { tab: 'crane' })
  try {
    for (;;) {
      await craneIdle()
      const o = useWms.getState().s.orders.find((x) => x.id === id)
      const k = o?.status === 'PICKING' ? o.picks.find((x) => !x.picked) : undefined
      if (!k || !act((d) => ops.confirmPick(d, id, k.lpn)).ok) break
    }
    await craneIdle()
  } finally { auto = null }
}

function Picking({ o }: { o: DeliveryOrder }) {
  const s = useWms((x) => x.s)
  const next = o.picks.find((k) => !k.picked)
  const l = next && s.locs.find((x) => x.id === next.loc)
  const done = o.picks.filter((k) => k.picked).length
  return (
    <Card>
      {next && l && <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-sub">Lấy pallet <b className="font-semibold text-ink">{next.lpn}</b> ({next.sku}) tại ô</p><p className="text-3xl font-bold">{next.loc}</p><p className="text-mute">Dãy {l.row}, khoang {l.bay}, tầng {l.level}. Cần cẩu đi và về mất {fSec(singleCycle(l, s.settings))}.</p></div>
          <span className="rounded-lg bg-slate-100 px-3 py-1.5 font-medium text-sub">Đã lấy {done}/{o.picks.length}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Button size="lg" variant="action" icon={ScanLine} perm="order.pick" onClick={() => useUi.getState().startScan({ task: 'PICK', doc: o.id })}>Quét mã pallet</Button>
          <Button size="lg" icon={Check} perm="order.pick" onClick={() => act((d) => ops.confirmPick(d, o.id, next.lpn))}>Xác nhận đã lấy</Button>
          <Button size="lg" variant="ghost" icon={Play} perm="order.pick" onClick={() => runAll(o.id)}>Xem cần cẩu lấy hết</Button>
        </div>
      </>}
      <ul className="mt-5 grid gap-2 sm:grid-cols-2" aria-label="Danh sách lấy">{o.picks.map((k) => <li key={k.lpn} className={cx('flex items-center gap-2.5 rounded-lg border px-3 py-2', k.picked ? 'border-green-300 bg-green-50 text-green-900' : k === next ? 'border-act bg-act-soft' : 'border-line')}>{k.picked ? <CircleCheck size={18} aria-hidden /> : <Circle size={18} className="text-slate-400" aria-hidden />}<b className="font-semibold">{k.lpn}</b><span className="ml-auto">{k.loc}</span></li>)}</ul>
    </Card>
  )
}

function Packing({ o }: { o: DeliveryOrder }) {
  const s = useWms((x) => x.s)
  const [truck, setTruck] = useState('')
  const [w, setW] = useState<Record<string, number>>({})
  const [skew, setSkew] = useState(false)
  const all = o.picks.every((k) => k.measureOk)
  const tol = s.settings.dwsTolerance
  const auto = (p: Pallet) => Math.round(p.weight * (skew ? 0.93 : 1 + (Math.random() - 0.5) * 0.016))
  return (
    <>
      <Card title={all ? 'Đã cân đạt tất cả pallet' : `Đặt từng pallet lên cân, đã đạt ${o.picks.filter((k) => k.measureOk).length}/${o.picks.length}`} sub={`Đạt khi lệch không quá ±${fNum(tol, 1)}% so với hệ thống`} pad={false}>
        <Table label="Cân đo DWS" rows={o.picks} rowKey={(k) => k.lpn} cols={[
          { key: 'lpn', head: 'Pallet', className: 'whitespace-nowrap', cell: (k) => <><Code>{k.lpn}</Code><span className="block text-xs text-mute">{k.sku}, {fKg(s.pallets.find((p) => p.lpn === k.lpn)!.weight)}</span></> },
          { key: 'm', head: 'Số cân (kg)', cell: (k) => <NumInput aria-label={`Khối lượng cân ${k.lpn}`} className="!w-24 text-right" value={w[k.lpn] ?? k.measured ?? NaN} onChange={(n) => setW({ ...w, [k.lpn]: n })} /> },
          { key: 'r', head: 'Kết quả', cell: (k) => k.measured === undefined ? <Badge>Chưa cân</Badge> : k.measureOk ? <Badge tone="green">Đạt</Badge> : <Badge tone="red">Lệch, {fKg(k.measured)}</Badge> },
          { key: 'a', head: '', cell: (k) => { const p = s.pallets.find((x) => x.lpn === k.lpn)!; return <span className="flex gap-1.5"><Button variant={k.measureOk ? 'outline' : 'action'} icon={Scale} perm="order.pack" onClick={() => { const m = auto(p); setW({ ...w, [k.lpn]: m }); act((d) => ops.weighPallet(d, o.id, k.lpn, m)) }}>Đặt lên cân</Button>{Number.isFinite(w[k.lpn]) && w[k.lpn] !== k.measured && <Button perm="order.pack" onClick={() => act((d) => ops.weighPallet(d, o.id, k.lpn, w[k.lpn]))}>Ghi</Button>}</span> } },
        ]} />
        <div className="border-t border-line px-4 py-3 text-sub"><Check2 checked={skew} onChange={setSkew}>Giả lập lần cân thiếu hàng</Check2></div>
      </Card>
      {all && <Card>
        <p className="text-lg font-semibold">Giao cho xe nào?</p>
        <div className="mt-3 flex flex-wrap items-end gap-3"><Field label="Biển số xe giao hàng (bắt buộc)" className="w-56"><Input name="ship-truck" value={truck} placeholder="51C-678.90" onChange={(e) => setTruck(e.target.value.toUpperCase())} /></Field><Button variant="action" perm="order.ship" icon={Truck} disabled={!truck.trim()} onClick={() => act((d) => ops.shipOrder(d, o.id, truck))}>Xe rời bến</Button><Button icon={Printer} onClick={() => printWaybill(s, o)}>In nhãn vận đơn {o.waybill}</Button></div>
      </Card>}
    </>
  )
}
