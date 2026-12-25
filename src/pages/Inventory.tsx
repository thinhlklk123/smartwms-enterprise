import { useMemo, useState } from 'react'
import { ClipboardCheck, ClipboardList, Columns3, Download, EyeOff, Lock, LockOpen, Play, Plus, ScanLine, Send, Trash2, Undo2 } from 'lucide-react'
import type { Abc, CountLine, CycleCount, Pallet } from '../types'
import { COUNT_STATUS, ROLE, ZONE } from '../lib/labels'
import { palletState, skuStock, STATE_INFO, type CellState } from '../lib/selectors'
import { inStock, isExpired, onRack } from '../lib/rules'
import { daysBetween, daysLeft, fDate, fDateTime, fKg, fNum, today } from '../lib/format'
import { can } from '../store/perm'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { askConfirm, askReason, useUi } from '../store/ui'
import { holdAsk, releaseAsk, scrapAsk } from '../components/Inspector'
import { TransferForm } from '../components/flows'
import { exportStock } from '../lib/exports'
import { WareTabs } from '../components/Shell'
import { BackLink, Badge, Button, Card, Code, DocRow, Empty, Facts, Field, Input, match, Menu, Modal, More, Note, NumInput, Segmented, Select, Table, Toggle } from '../components/ui'

const TITLE = { stock: 'Tồn kho', move: 'Chuyển ô và khóa hàng', count: 'Kiểm kê' }
export function Inventory() {
  const focus = useUi((u) => u.focus)
  const tab = focus.tab === 'count' || focus.tab === 'move' ? focus.tab : 'stock'
  return (
    <>
      <WareTabs tab={tab === 'stock' ? '' : tab} />
      <h1 className="sr-only">{TITLE[tab]}</h1>
      {tab === 'stock' ? <Stock key={focus.sku ?? ''} initSku={focus.sku} /> : tab === 'move' ? <Move /> : <Counts initial={focus.count} />}
    </>
  )
}

type Row = ReturnType<typeof skuStock>[number]
function Stock({ initSku }: { initSku?: string }) {
  const s = useWms((x) => x.s)
  const [view, setView] = useState<'sku' | 'lpn'>(initSku ? 'lpn' : 'sku')
  const [f, setF] = useState({ q: '', sku: initSku ?? '', row: '', state: '' as '' | CellState, use: '' })
  const [full, setFull] = useState(false)
  const sum = useMemo(() => skuStock(s), [s])
  const list = useMemo(() => s.pallets.filter((p) => inStock(p) && (!f.sku || p.sku === f.sku) && (!f.row || (f.row === '-' ? !p.loc : p.loc?.startsWith(`${f.row}-`))) && (!f.state || palletState(p, s) === f.state)
    && (!f.use || (f.use === 'held' ? !!p.allocatedTo : f.use === 'free' ? onRack(p) && !p.allocatedTo && !p.hold && !isExpired(p) : p.zone !== 'RACK')) && match(f.q, p.lpn, p.lot, p.loc, p.allocatedTo)), [s, f])
  const rows = [...new Set(s.locs.map((l) => l.row))].sort()
  return (
    <Card pad={false} title={view === 'sku' ? 'Tồn theo mặt hàng' : 'Tồn từng pallet'} sub={view === 'sku' ? 'Bấm một mặt hàng để xem từng pallet' : `${fNum(list.length)} pallet, ${fNum(list.reduce((n, p) => n + p.cases, 0))} thùng, ${fKg(list.reduce((n, p) => n + p.weight, 0))}`}
      actions={<><Segmented label="Cách xem" value={view} onChange={setView} options={[{ value: 'sku', label: 'Theo mặt hàng' }, { value: 'lpn', label: 'Từng pallet' }]} /><Menu items={[{ icon: Columns3, label: full ? 'Hiện ít cột' : 'Hiện đủ cột', onClick: () => setFull(!full) }, { icon: Download, label: 'Xuất CSV', onClick: () => exportStock(s, view === 'lpn' ? list : undefined) }]} /></>}>
      {view === 'sku' ? <Table label="Tổng hợp tồn theo SKU" rows={sum} rowKey={(r) => r.sku.code} onRow={(r) => { setF({ q: '', sku: r.sku.code, row: '', state: '', use: '' }); setView('lpn') }} cols={[
        { key: 'sku', head: 'Mặt hàng', className: 'min-w-36', cell: (r) => <><Code>{r.sku.code}</Code><span className="block text-xs text-mute">{r.sku.name}</span>{!r.sku.active && <Badge>Ngừng</Badge>}</>, sort: (r) => r.sku.code },
        { key: 'p', head: 'Tổng pallet', num: true, cell: (r) => r.pallets, sort: (r) => r.pallets }, { key: 'a', head: 'Sẵn sàng xuất', num: true, cell: (r) => <b>{r.avail}</b>, sort: (r) => r.avail },
        ...(full ? [{ key: 'abc', head: 'ABC', cell: (r: Row) => r.sku.abc, sort: (r: Row) => r.sku.abc }, { key: 'c', head: 'Thùng', num: true, cell: (r: Row) => fNum(r.cases), sort: (r: Row) => r.cases }, { key: 'h', head: 'Đã giữ', num: true, cell: (r: Row) => r.allocated, sort: (r: Row) => r.allocated }, { key: 'q', head: 'Khóa QA', num: true, cell: (r: Row) => r.hold, sort: (r: Row) => r.hold }, { key: 'm', head: 'Tối thiểu', num: true, cell: (r: Row) => r.sku.minPallets, sort: (r: Row) => r.sku.minPallets }] : []),
        { key: 'n', head: 'Cận hạn', num: true, cell: (r) => r.near, sort: (r) => r.near }, { key: 'e', head: 'Quá hạn', num: true, cell: (r) => <span className={r.expired ? 'font-semibold text-red-700' : ''}>{r.expired}</span>, sort: (r) => r.expired },
        { key: 'x', head: 'HSD gần nhất', cell: (r) => fDate(r.nextExp), sort: (r) => r.nextExp ?? '9' }, { key: 's', head: 'Tình trạng', cell: (r) => (r.low ? <Badge tone="amber">Cần nhập thêm</Badge> : <Badge tone="green">Đủ hàng</Badge>) },
      ]} /> : <>
        <div className="grid gap-3 border-b border-line px-4 py-3 sm:grid-cols-3">
          <Field label="Tìm mã pallet, lô, ô kệ"><Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
          <Field label="Mặt hàng"><Select value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} options={[{ value: '', label: 'Tất cả' }, ...s.skus.map((k) => ({ value: k.code, label: `${k.code} – ${k.name}` }))]} /></Field>
          <Field label="Tình trạng"><Select value={f.state} onChange={(e) => setF({ ...f, state: e.target.value as CellState })} options={[{ value: '', label: 'Tất cả' }, ...(Object.keys(STATE_INFO) as CellState[]).map((k) => ({ value: k, label: STATE_INFO[k].name }))]} /></Field>
          {full && <Field label="Dãy"><Select value={f.row} onChange={(e) => setF({ ...f, row: e.target.value })} options={[{ value: '', label: 'Tất cả' }, ...rows.map((r) => ({ value: r, label: `Dãy ${r}` })), { value: '-', label: 'Ngoài kệ' }]} /></Field>}
          {full && <Field label="Khả dụng"><Select value={f.use} onChange={(e) => setF({ ...f, use: e.target.value })} options={[{ value: '', label: 'Tất cả' }, { value: 'free', label: 'Khả dụng để xuất' }, { value: 'held', label: 'Đã giữ cho đơn' }, { value: 'off', label: 'Đang ở ngoài kệ' }]} /></Field>}
        </div>
        <PalletLedger list={list} full={full} />
      </>}
    </Card>
  )
}
function PalletLedger({ list, full }: { list: Pallet[]; full: boolean }) {
  const s = useWms((x) => x.s)
  return <Table label="Sổ tồn từng pallet" rows={list} rowKey={(p) => p.lpn} page={15} initial={{ key: 'exp' }} onRow={(p) => useUi.setState({ drawer: { lpn: p.lpn } })} cols={[
    { key: 'lpn', head: 'Pallet', cell: (p) => <Code>{p.lpn}</Code>, sort: (p) => p.lpn }, { key: 'sku', head: 'Mặt hàng', cell: (p) => p.sku, sort: (p) => p.sku }, { key: 'loc', head: 'Vị trí', cell: (p) => p.loc ?? <span className="text-mute">{ZONE[p.zone]}</span>, sort: (p) => p.loc ?? 'Z' },
    { key: 'c', head: 'Thùng', num: true, cell: (p) => fNum(p.cases), sort: (p) => p.cases },
    ...(full ? [{ key: 'lot', head: 'Số lô', cell: (p: Pallet) => <span className="whitespace-nowrap">{p.lot}</span>, sort: (p: Pallet) => p.lot }, { key: 'w', head: 'Khối lượng', num: true, cell: (p: Pallet) => fKg(p.weight), sort: (p: Pallet) => p.weight }, { key: 'rec', head: 'Ngày nhập', cell: (p: Pallet) => fDate(p.received), sort: (p: Pallet) => p.received }] : []),
    { key: 'exp', head: 'HSD', cell: (p) => fDate(p.exp), sort: (p) => p.exp }, { key: 'd', head: 'Còn hạn', num: true, cell: (p) => `${fNum(daysLeft(p.exp))} ngày`, sort: (p) => daysLeft(p.exp) },
    { key: 'st', head: 'Tình trạng', cell: (p) => { const k = palletState(p, s); return p.allocatedTo ? <Badge tone="sky">Giữ cho {p.allocatedTo}</Badge> : <Badge tone={STATE_INFO[k].tone}>{STATE_INFO[k].name}</Badge> }, sort: (p) => palletState(p, s) },
  ]} />
}

function Move() {
  const s = useWms((x) => x.s)
  const movable = s.pallets.filter((p) => onRack(p) && !p.allocatedTo).sort((a, b) => a.loc!.localeCompare(b.loc!))
  const [lpn, setLpn] = useState('')
  const cur = movable.find((p) => p.lpn === lpn)
  const held = s.pallets.filter((p) => ['RACK', 'STAGING', 'QA_AREA'].includes(p.zone) && p.hold && !isExpired(p))
  const expired = s.pallets.filter((p) => ['RACK', 'STAGING', 'QA_AREA'].includes(p.zone) && isExpired(p)).sort((a, b) => a.exp.localeCompare(b.exp))
  const free = s.pallets.filter((p) => (p.zone === 'RACK' || p.zone === 'STAGING') && !p.hold && !p.allocatedTo && !isExpired(p))
  const [toHold, setToHold] = useState('')
  const lpnCol = { key: 'lpn', head: 'LPN', cell: (p: Pallet) => <Code onClick={() => useUi.setState({ drawer: { lpn: p.lpn } })}>{p.lpn}</Code> }
  return (
    <div className="grid items-start gap-4 @[1000px]:grid-cols-2">
      <Card title="Chuyển pallet sang ô khác">
        <Field label="Pallet cần chuyển"><Select value={cur?.lpn ?? ''} onChange={(e) => setLpn(e.target.value)} options={[{ value: '', label: 'Chọn pallet' }, ...movable.map((p) => ({ value: p.lpn, label: `${p.loc} – ${p.lpn} (${p.sku}, ${fKg(p.weight)})` }))]} /></Field>
        {cur ? <div className="mt-3"><TransferForm key={cur.lpn} lpn={cur.lpn} /></div> : <p className="mt-3 text-mute">Pallet đang giữ cho đơn xuất không có trong danh sách này.</p>}
      </Card>
      <div className="min-w-0 space-y-4">
        <Card title="Tạm khóa hàng chờ kiểm (QA)" pad={false}>
          <div className="flex flex-wrap items-end gap-2 border-b border-line px-4 py-3">
            <Field label="Khóa thêm một pallet" className="min-w-0 flex-1"><Select value={toHold} onChange={(e) => setToHold(e.target.value)} options={[{ value: '', label: 'Chọn pallet' }, ...free.map((p) => ({ value: p.lpn, label: `${p.lpn} – ${p.sku}, ${p.loc ?? 'Staging'}` }))]} /></Field>
            <Button icon={Lock} perm="qa.hold" disabled={!toHold} onClick={() => holdAsk(toHold).then(() => setToHold(''))}>Tạm khóa</Button>
          </div>
          <Table label="Pallet tạm khóa" empty="Không có pallet tạm khóa" rows={held} rowKey={(p) => p.lpn} cols={[lpnCol, { key: 'sku', head: 'SKU', cell: (p) => p.sku }, { key: 'loc', head: 'Vị trí', cell: (p) => p.loc ?? 'Khu QA' }, { key: 'r', head: 'Lý do', cell: (p) => <>{p.hold!.reason}<span className="block text-xs text-mute">{p.hold!.by}, {fDateTime(p.hold!.at)}</span></> }, { key: 'a', head: '', cell: (p) => <Button size="sm" icon={LockOpen} perm="qa.release" onClick={() => releaseAsk(p.lpn, p.defects.length > 0)}>Mở khóa</Button> }]} />
        </Card>
        <Card title="Xuất hủy hàng hết hạn" sub="Chỉ Quản lý kho được xuất hủy" pad={false}>
          <Table label="Pallet hết hạn" empty="Không có pallet hết hạn" rows={expired} rowKey={(p) => p.lpn} cols={[lpnCol, { key: 'sku', head: 'SKU', cell: (p) => p.sku }, { key: 'loc', head: 'Vị trí', cell: (p) => p.loc ?? 'Ngoài kệ' }, { key: 'exp', head: 'HSD', cell: (p) => fDate(p.exp) }, { key: 'd', head: 'Quá hạn', num: true, cell: (p) => `${-daysLeft(p.exp)} ngày` }, { key: 'a', head: '', cell: (p) => <Button size="sm" variant="danger" icon={Trash2} perm="stock.scrap" onClick={() => scrapAsk(p.lpn)}>Xuất hủy</Button> }]} />
        </Card>
      </div>
    </div>
  )
}

const FREQ: Record<Abc, { name: string; days: number }> = { A: { name: 'hằng tuần', days: 7 }, B: { name: 'hằng tháng', days: 30 }, C: { name: 'hằng quý', days: 90 } }
function Counts({ initial }: { initial?: string }) {
  const s = useWms((x) => x.s)
  const go = useUi((u) => u.go)
  const [create, setCreate] = useState(false)
  const cur = s.counts.find((c) => c.id === initial)
  const last = (a: Abc) => s.counts.filter((c) => c.status === 'APPROVED' && (c.abc === a || c.abc === 'ALL')).map((c) => c.approvedAt!).sort().pop()
  const NEXT: Record<CycleCount['status'], string> = { DRAFT: 'Bắt đầu đếm', COUNTING: 'Đếm tiếp', REJECTED: 'Đếm lại', REVIEW: 'Duyệt', APPROVED: 'Xem' }
  if (cur) return <div className="mx-auto max-w-[920px]"><BackLink onClick={() => go('inventory', { tab: 'count' })}>Phiếu kiểm kê</BackLink><CountDetail key={cur.id} c={cur} /></div>
  return (
    <div className="space-y-5">
      <Card pad={false} title="Phiếu kiểm kê" actions={<Button variant="action" icon={Plus} perm="count.do" onClick={() => setCreate(true)}>Tạo phiếu kiểm kê</Button>}>
        <ul>{s.counts.map((c) => <DocRow key={c.id} id={c.id} sub={c.scope} meta={c.lines.length ? `Đã đếm ${c.lines.filter((l) => l.counted !== null).length}/${c.lines.length} pallet` : 'Chưa bắt đầu'} badge={<Badge tone={COUNT_STATUS[c.status].tone}>{COUNT_STATUS[c.status].name}</Badge>} next={NEXT[c.status]} onClick={() => go('inventory', { tab: 'count', count: c.id })} />)}</ul>
      </Card>
      <More label="Lịch kiểm kê gợi ý theo nhóm ABC">
        <ul className="grid gap-4 sm:grid-cols-3">{(['A', 'B', 'C'] as Abc[]).map((a) => { const l = last(a); const over = l ? daysBetween(l, today()) - FREQ[a].days : 0; return <li key={a} className="flex items-start justify-between gap-2"><span><b className="font-semibold">Nhóm {a}</b>: {FREQ[a].name}<span className="block text-xs text-mute">{l ? `Lần gần nhất ${fDate(l)}` : 'Chưa kiểm kê'}</span></span><Badge tone={!l || over > 0 ? 'amber' : 'green'}>{!l ? 'Cần kiểm' : over > 0 ? `Trễ ${over} ngày` : `Còn ${-over} ngày`}</Badge></li> })}</ul>
      </More>
      {create && <CreateCount onClose={() => setCreate(false)} onCreated={(id) => go('inventory', { tab: 'count', count: id })} />}
    </div>
  )
}
function CreateCount({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const s = useWms((x) => x.s)
  const [f, setF] = useState<{ row: string; abc: Abc | 'ALL'; blind: boolean }>({ row: 'A', abc: 'ALL', blind: true })
  const n = s.pallets.filter((p) => onRack(p) && !p.allocatedTo && (f.row === 'ALL' || p.loc!.startsWith(`${f.row}-`)) && (f.abc === 'ALL' || s.skus.find((k) => k.code === p.sku)?.abc === f.abc)).length
  return (
    <Modal title="Tạo phiếu kiểm kê chu kỳ" width={520} onClose={onClose} footer={<><Button onClick={onClose}>Đóng</Button><Button variant="action" icon={Plus} disabled={!n} onClick={() => { const r = act((d) => ops.createCount(d, f)); if (r.ok) { onCreated(r.out.id!); onClose() } }}>Lập phiếu {n} pallet</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Phạm vi dãy"><Select value={f.row} onChange={(e) => setF({ ...f, row: e.target.value })} options={[{ value: 'ALL', label: 'Toàn kho' }, ...[...new Set(s.locs.map((l) => l.row))].map((r) => ({ value: r, label: `Dãy ${r}` }))]} /></Field>
        <Field label="Nhóm hàng"><Select value={f.abc} onChange={(e) => setF({ ...f, abc: e.target.value as Abc })} options={[{ value: 'ALL', label: 'Mọi nhóm' }, ...(['A', 'B', 'C'] as Abc[]).map((a) => ({ value: a, label: `Nhóm ${a} (${FREQ[a].name})` }))]} /></Field>
      </div>
      <div className="mt-4"><Toggle on={f.blind} onChange={(v) => setF({ ...f, blind: v })} label="Kiểm đếm mù (Blind Count)" /><p className="mt-1 text-xs text-mute">Ẩn số sổ sách khi nhân viên nhập số thực đếm.</p></div>
    </Modal>
  )
}

function CountDetail({ c }: { c: CycleCount }) {
  const s = useWms((x) => x.s)
  const st = COUNT_STATUS[c.status]
  const counting = c.status === 'COUNTING' || c.status === 'REJECTED'
  const reviewer = can(s.role, 'count.approve')
  // Kiểm đếm mù: số hệ thống chỉ lộ sau khi gửi duyệt, và chỉ cho người có quyền duyệt
  const hide = c.blind && (counting || (c.status === 'REVIEW' && !reviewer))
  const left = c.lines.filter((l) => l.counted === null).length
  const diff = c.lines.filter((l) => l.counted !== null && l.counted !== l.system)
  const total = diff.reduce((n, l) => n + l.counted! - l.system, 0)
  return (
    <Card title={<span className="flex flex-wrap items-center gap-2">{c.id}<Badge tone={st.tone}>{st.name}</Badge>{c.blind && <Badge tone="navy" icon={EyeOff}>Kiểm đếm mù</Badge>}</span>} sub={c.scope} pad={false}>
      <div className="space-y-4 p-4">
        {c.status === 'APPROVED' && <Facts cols={3} items={[['Người lập', `${c.createdBy}, ${fDateTime(c.createdAt)}`], ['Số pallet', c.lines.length], ['Người duyệt', `${c.approvedBy}, ${fDateTime(c.approvedAt)}`]]} />}
        {c.status === 'DRAFT' && <div className="flex flex-wrap items-center gap-4"><Toggle on={c.blind} onChange={(v) => act((d) => ops.setBlind(d, c.id, v))} label="Kiểm đếm mù (Blind Count)" disabled={!can(s.role, 'count.do')} /><Button variant="action" icon={Play} perm="count.do" onClick={() => act((d) => ops.startCount(d, c.id))}>Bắt đầu đếm</Button></div>}
        {counting && hide && <Note tone="navy" icon={EyeOff}>Đếm mù: số trên hệ thống đang được ẩn. Nhập đúng số đếm được, kể cả khi bằng 0.</Note>}
        {counting && <div className="flex flex-wrap items-center gap-2"><Button size="lg" icon={ScanLine} perm="count.do" onClick={() => useUi.getState().startScan({ task: 'COUNT', doc: c.id })}>Quét để đếm</Button><Button size="lg" variant="action" icon={Send} perm="count.do" disabled={left > 0} onClick={() => act((d) => ops.submitCount(d, c.id))}>Gửi duyệt</Button><span className="text-mute">{left ? `Còn ${left}/${c.lines.length} pallet chưa đếm` : 'Đã đếm đủ'}</span></div>}
        {c.status === 'REVIEW' && <>
          {hide ? <Note tone="amber">Phiếu đang chờ Quản lý kho duyệt. Số hệ thống và chênh lệch chỉ hiện với người duyệt.</Note> : <Note tone={diff.length ? 'amber' : 'green'}>{diff.length ? `${diff.length} pallet chênh lệch, tổng ${total > 0 ? '+' : ''}${fNum(total)} thùng. Tồn kho chỉ đổi sau khi duyệt.` : 'Không có chênh lệch.'}</Note>}
          <div className="flex flex-wrap gap-2">
            <Button variant="action" icon={ClipboardCheck} perm="count.approve" onClick={async () => { if (await askConfirm({ title: `Duyệt điều chỉnh ${c.id}`, body: diff.length ? `Tồn kho của ${diff.length} pallet sẽ đổi theo số thực đếm và ghi bút toán ADJUST.` : 'Không có chênh lệch, phiếu sẽ được đóng.', confirm: 'Duyệt điều chỉnh' })) act((d) => ops.approveCount(d, c.id)) }}>Duyệt điều chỉnh tồn</Button>
            <Button icon={Undo2} perm="count.approve" disabled={!diff.length} onClick={() => askReason({ title: `Trả lại ${c.id}`, body: 'Các dòng chênh lệch sẽ được xóa số đếm để đếm lại.', label: 'Lý do trả lại', confirm: 'Trả lại', suggestions: ['Chênh lệch lớn, cần đếm lại', 'Nghi quét nhầm pallet'] }).then((r) => r && act((d) => ops.rejectCount(d, c.id, r)))}>Trả lại đếm lại</Button>
          </div>
        </>}
      </div>
      {c.lines.length > 0 && <Table key={c.status} label={`Dòng kiểm kê ${c.id}`} rows={c.lines} rowKey={(l) => l.lpn} cols={[
        { key: 'loc', head: 'Vị trí', cell: (l) => <Code>{l.loc}</Code> }, { key: 'lpn', head: 'Pallet', cell: (l) => l.lpn }, { key: 'sku', head: 'Mặt hàng', cell: (l) => l.sku },
        { key: 'cnt', head: 'Thực đếm', num: true, cell: (l) => counting ? <NumInput aria-label={`Số đếm ${l.lpn}`} className="!h-9 !w-24 text-right" disabled={!can(s.role, 'count.do')} value={l.counted ?? NaN} onChange={(n) => act((d) => ops.enterCount(d, c.id, l.lpn, Number.isNaN(n) ? null : n), { silent: true })} /> : l.counted === null ? '–' : fNum(l.counted) },
        // Đang đếm mù thì không có hai cột này, người đếm không biết sổ sách ghi bao nhiêu
        ...(hide ? [] : [
          { key: 'sys', head: 'Sổ sách', num: true, cell: (l: CountLine) => fNum(l.system) },
          { key: 'd', head: 'Chênh lệch', num: true, cell: (l: CountLine) => { if (l.counted === null) return '–'; const n = l.counted - l.system; return n ? <b className={n < 0 ? 'text-red-700' : 'text-amber-700'}>{n > 0 ? `+${n} thừa` : `${n} thiếu`}</b> : <span className="text-green-700">Khớp</span> } },
        ]),
        { key: 'note', head: 'Ghi chú', cell: (l) => counting ? <Input aria-label={`Ghi chú ${l.lpn}`} className="!h-9 min-w-36" defaultValue={l.note ?? ''} onBlur={(e) => { if (e.target.value !== (l.note ?? '')) act((d) => ops.enterCount(d, c.id, l.lpn, d.counts.find((x) => x.id === c.id)!.lines.find((x) => x.lpn === l.lpn)!.counted, e.target.value), { silent: true }) }} /> : l.note ?? '' },
      ]} />}
      {c.status === 'DRAFT' && <Empty title="Phiếu còn là nháp" icon={ClipboardList}>Danh sách pallet được chốt khi bấm Bắt đầu đếm. Người thao tác: {ROLE[s.role].name}.</Empty>}
    </Card>
  )
}
