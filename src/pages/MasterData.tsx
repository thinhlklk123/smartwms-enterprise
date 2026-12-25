import { useMemo, useRef, useState } from 'react'
import { Ban, Boxes, CirclePlay, DatabaseBackup, DoorOpen, Download, Handshake, MapPin, Pencil, Plus, RotateCcw, Save, SlidersHorizontal, Trash2, Upload, Wrench } from 'lucide-react'
import type { Abc, Dock, Loc, Partner, Settings, Sku } from '../types'
import { DISCLAIMER, RULE } from '../lib/labels'
import { explainSingle } from '../lib/crane'
import { onRack } from '../lib/rules'
import { fKg, fNum } from '../lib/format'
import { exportJson } from '../lib/exports'
import { can } from '../store/perm'
import * as ops from '../store/ops'
import { act, replaceState, resetSeed, useWms, validateState } from '../store/wms'
import { askConfirm, askReason, useUi } from '../store/ui'
import { PageHead } from '../components/Shell'
import { Badge, Button, Card, Code, Field, Input, match, Modal, Note, NumInput, Segmented, Select, Table, Tabs } from '../components/ui'

type Tab = 'sku' | 'loc' | 'partner' | 'dock' | 'param' | 'data'
export function MasterData() {
  const s = useWms((x) => x.s)
  const [tab, setTab] = useState<Tab>('sku')
  const ok = can(s.role, 'master.edit')
  return (
    <>
      <PageHead manage title="Danh mục và cài đặt" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'sku', label: 'Mặt hàng (SKU)', icon: Boxes, count: s.skus.length }, { value: 'loc', label: 'Vị trí ô kệ', icon: MapPin, count: s.locs.length }, { value: 'partner', label: 'Nhà cung cấp & khách hàng', icon: Handshake, count: s.partners.length },
        { value: 'dock', label: 'Cửa kho', icon: DoorOpen, count: s.docks.length }, { value: 'param', label: 'Tham số hệ thống', icon: SlidersHorizontal }, { value: 'data', label: 'Sao lưu & khôi phục', icon: DatabaseBackup },
      ]} />
      {!ok && <div className="mt-4"><Note tone="amber">Vai trò hiện tại chỉ được xem. Chuyển sang Quản lý kho để thêm, sửa hoặc ngừng hoạt động.</Note></div>}
      <div className="mt-4">{tab === 'sku' ? <Skus /> : tab === 'loc' ? <Locs /> : tab === 'partner' ? <Partners /> : tab === 'dock' ? <Docks /> : tab === 'param' ? <Params /> : <Backup />}</div>
    </>
  )
}
const Active = ({ on }: { on: boolean }) => <Badge tone={on ? 'green' : 'slate'}>{on ? 'Hoạt động' : 'Ngừng'}</Badge>

function Skus() {
  const s = useWms((x) => x.s)
  const [edit, setEdit] = useState<{ x: Sku; isNew: boolean } | null>(null)
  const blank: Sku = { code: '', name: '', abc: 'C', unit: 'Thùng', casesPerPallet: 60, palletWeight: 700, minPallets: 4, caseValue: 100000, active: true }
  return (
    <Card pad={false} title="Mặt hàng (SKU)" sub="Giá trị thùng là số giả định, dùng cho phân tích ABC" actions={<Button size="sm" variant="action" icon={Plus} perm="master.edit" onClick={() => setEdit({ x: blank, isNew: true })}>Thêm mặt hàng</Button>}>
      <Table label="Danh mục mặt hàng" rows={s.skus} rowKey={(k) => k.code} cols={[
        { key: 'c', head: 'Mã', cell: (k) => <Code>{k.code}</Code>, sort: (k) => k.code }, { key: 'n', head: 'Tên hàng', className: 'min-w-40', cell: (k) => k.name, sort: (k) => k.name }, { key: 'a', head: 'ABC', cell: (k) => k.abc, sort: (k) => k.abc }, { key: 'u', head: 'Đơn vị', className: 'whitespace-nowrap', cell: (k) => k.unit },
        { key: 'p', head: 'Thùng/pallet', num: true, cell: (k) => fNum(k.casesPerPallet) }, { key: 'w', head: 'Kg/pallet', num: true, cell: (k) => fNum(k.palletWeight) }, { key: 'm', head: 'Tồn tối thiểu', num: true, cell: (k) => `${fNum(k.minPallets)} pallet` }, { key: 'v', head: 'Giá trị/thùng', num: true, cell: (k) => `${fNum(k.caseValue)} đ` },
        { key: 's', head: 'Trạng thái', cell: (k) => <Active on={k.active} /> },
        { key: 'x', head: '', cell: (k) => <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" icon={Pencil} perm="master.edit" title="Sửa" aria-label={`Sửa ${k.code}`} onClick={() => setEdit({ x: k, isNew: false })} /><Button size="sm" variant="ghost" icon={k.active ? Ban : CirclePlay} perm="master.edit" title={k.active ? 'Ngừng hoạt động' : 'Mở lại'} aria-label={`${k.active ? 'Ngừng' : 'Mở lại'} ${k.code}`} onClick={() => act((d) => ops.toggleSku(d, k.code))} /><Button size="sm" variant="ghost" icon={Trash2} perm="master.edit" title="Xóa" aria-label={`Xóa ${k.code}`} onClick={async () => { if (await askConfirm({ title: `Xóa ${k.code}`, body: 'Chỉ xóa được mặt hàng chưa có pallet và chứng từ.', confirm: 'Xóa', danger: true })) act((d) => ops.deleteSku(d, k.code)) }} /></span> },
      ]} />
      {edit && <SkuForm {...edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}
function SkuForm({ x, isNew, onClose }: { x: Sku; isNew: boolean; onClose: () => void }) {
  const [f, setF] = useState(x)
  return (
    <Modal title={isNew ? 'Thêm mặt hàng' : `Sửa ${x.code}`} onClose={onClose} footer={<><Button onClick={onClose}>Đóng</Button><Button variant="primary" icon={Save} onClick={() => { if (act((d) => ops.saveSku(d, f, isNew)).ok) onClose() }}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mã SKU" hint={isNew ? '2–8 chữ cái không dấu hoặc số' : 'Không đổi được mã đã dùng'}><Input data-autofocus={isNew || undefined} name="sku-code" value={f.code} disabled={!isNew} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label="Nhóm ABC"><Select value={f.abc} onChange={(e) => setF({ ...f, abc: e.target.value as Abc })} options={[{ value: 'A', label: 'A – quay vòng nhanh' }, { value: 'B', label: 'B – trung bình' }, { value: 'C', label: 'C – ổn định, chậm' }]} /></Field>
        <Field label="Tên hàng" className="sm:col-span-2"><Input name="sku-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Đơn vị"><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
        <Field label="Số thùng/pallet"><NumInput value={f.casesPerPallet} onChange={(n) => setF({ ...f, casesPerPallet: n })} /></Field>
        <Field label="Khối lượng/pallet (kg)"><NumInput value={f.palletWeight} onChange={(n) => setF({ ...f, palletWeight: n })} /></Field>
        <Field label="Tồn tối thiểu (pallet)"><NumInput value={f.minPallets} onChange={(n) => setF({ ...f, minPallets: n })} /></Field>
        <Field label="Giá trị/thùng (đồng, giả định)"><NumInput value={f.caseValue} onChange={(n) => setF({ ...f, caseValue: n })} /></Field>
      </div>
    </Modal>
  )
}

function Locs() {
  const s = useWms((x) => x.s)
  const rows = [...new Set(s.locs.map((l) => l.row))].sort()
  const next = String.fromCharCode(rows[rows.length - 1].charCodeAt(0) + 1)
  const [row, setRow] = useState('')
  const [q, setQ] = useState('')
  const [w, setW] = useState<Record<string, number>>({})
  const busy = useMemo(() => new Map(s.pallets.filter(onRack).map((p) => [p.loc!, p])), [s.pallets])
  const list = s.locs.filter((l) => (!row || l.row === row) && match(q, l.id, l.note, busy.get(l.id)?.lpn))
  const extra = rows.filter((r) => r !== 'A' && r !== 'B')
  return (
    <Card pad={false} title="Vị trí ô kệ" sub={`${rows.length} dãy, mỗi dãy 10 khoang × 6 tầng`} actions={<>
      {extra.length > 0 && <Button size="sm" variant="danger" icon={Trash2} perm="master.edit" onClick={async () => { const r = extra[extra.length - 1]; if (await askConfirm({ title: `Gỡ dãy ${r}`, body: 'Chỉ gỡ được dãy không còn hàng.', confirm: `Gỡ dãy ${r}`, danger: true })) { if (act((d) => ops.removeRow(d, r)).ok) setRow('') } }}>Gỡ dãy {extra[extra.length - 1]}</Button>}
      <Button size="sm" variant="action" icon={Plus} perm="master.edit" onClick={async () => { if (await askConfirm({ title: `Thêm dãy ${next}`, body: `Thêm 60 ô ${next}-01-1 đến ${next}-10-6 với tải trọng chuẩn theo tầng.`, confirm: `Thêm dãy ${next}` })) { const r = act((d) => ops.addRow(d)); if (r.ok) setRow(r.out.id!) } }}>Thêm nhanh dãy {next} (60 ô)</Button></>}>
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3"><Field group label="Dãy"><Segmented label="Dãy" value={row} onChange={setRow} options={[{ value: '', label: 'Tất cả' }, ...rows.map((r) => ({ value: r, label: `Dãy ${r}` }))]} /></Field><Field label="Tìm ô hoặc LPN" className="w-52"><Input value={q} placeholder="A-04-2" onChange={(e) => setQ(e.target.value)} /></Field></div>
      <Table<Loc> label="Danh mục vị trí" rows={list} rowKey={(l) => l.id} page={18} cols={[
        { key: 'id', head: 'Ô', cell: (l) => <Code onClick={() => useUi.getState().go('map', { loc: l.id })}>{l.id}</Code>, sort: (l) => l.id }, { key: 'dim', head: 'Dài × sâu × cao (mm)', cell: (l) => `${fNum(l.width)} × ${fNum(l.depth)} × ${fNum(l.height)}` },
        { key: 'mw', head: 'Tải trọng tối đa (kg)', cell: (l) => <span className="flex items-center gap-1.5"><NumInput aria-label={`Tải trọng ô ${l.id}`} className="!h-8 !w-24 text-right" disabled={!can(s.role, 'master.edit')} value={w[l.id] ?? l.maxWeight} onChange={(n) => setW({ ...w, [l.id]: n })} />{w[l.id] !== undefined && w[l.id] !== l.maxWeight && <Button size="sm" variant="primary" icon={Save} onClick={() => { if (act((d) => ops.saveLoc(d, l.id, w[l.id])).ok) setW(({ [l.id]: _, ...rest }) => rest) }}>Lưu</Button>}</span>, sort: (l) => l.maxWeight },
        { key: 'p', head: 'Đang chứa', cell: (l) => { const p = busy.get(l.id); return p ? `${p.lpn} (${p.sku}, ${fKg(p.weight)})` : <span className="text-mute">Trống</span> } },
        { key: 'm', head: 'Trạng thái', cell: (l) => l.maintenance ? <Badge tone="violet" icon={Wrench}>Bảo trì: {l.note}</Badge> : <Badge tone="green">Hoạt động</Badge>, sort: (l) => Number(l.maintenance) },
        { key: 'x', head: '', cell: (l) => <Button size="sm" icon={Wrench} perm="loc.maintenance" disabled={busy.has(l.id)} title={busy.has(l.id) ? 'Điều chuyển pallet trước khi khóa' : undefined} onClick={() => l.maintenance ? act((d) => ops.toggleMaintenance(d, l.id)) : askReason({ title: `Khóa bảo trì ô ${l.id}`, label: 'Nội dung bảo trì', confirm: 'Khóa bảo trì', suggestions: ['Kiểm tra định kỳ', 'Thay thanh ngang'] }).then((r) => r && act((d) => ops.toggleMaintenance(d, l.id, r)))}>{l.maintenance ? 'Mở lại' : 'Khóa'}</Button> },
      ]} />
    </Card>
  )
}

function Partners() {
  const s = useWms((x) => x.s)
  const [edit, setEdit] = useState<{ x: Partner; isNew: boolean } | null>(null)
  return (
    <div className="grid items-start gap-4 @[1420px]:grid-cols-2">{(['SUPPLIER', 'CUSTOMER'] as const).map((kind) => (
      <Card key={kind} pad={false} title={kind === 'SUPPLIER' ? 'Nhà cung cấp' : 'Khách hàng'} actions={<Button size="sm" variant="action" icon={Plus} perm="master.edit" onClick={() => setEdit({ x: { id: '', kind, name: '', address: '', phone: '', active: true }, isNew: true })}>Thêm {kind === 'SUPPLIER' ? 'nhà cung cấp' : 'khách hàng'}</Button>}>
        <Table<Partner> label={kind} rows={s.partners.filter((p) => p.kind === kind)} rowKey={(p) => p.id} cols={[
          { key: 'i', head: 'Mã', cell: (p) => <Code>{p.id}</Code> }, { key: 'n', head: 'Tên', cell: (p) => <>{p.name}<span className="block text-xs text-mute">{p.address}</span></> }, { key: 'p', head: 'Điện thoại', cell: (p) => <span className="whitespace-nowrap">{p.phone}</span> }, { key: 's', head: 'Trạng thái', cell: (p) => <Active on={p.active} /> },
          { key: 'x', head: '', cell: (p) => <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" icon={Pencil} perm="master.edit" aria-label={`Sửa ${p.id}`} title="Sửa" onClick={() => setEdit({ x: p, isNew: false })} /><Button size="sm" variant="ghost" icon={p.active ? Ban : CirclePlay} perm="master.edit" aria-label={`Đổi trạng thái ${p.id}`} title={p.active ? 'Ngừng hoạt động' : 'Mở lại'} onClick={() => act((d) => ops.togglePartner(d, p.id))} /></span> },
        ]} />
      </Card>))}
      {edit && <PartnerForm {...edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
function PartnerForm({ x, isNew, onClose }: { x: Partner; isNew: boolean; onClose: () => void }) {
  const [f, setF] = useState(x)
  return (
    <Modal title={isNew ? (x.kind === 'SUPPLIER' ? 'Thêm nhà cung cấp' : 'Thêm khách hàng') : `Sửa ${x.id}`} width={520} onClose={onClose} footer={<><Button onClick={onClose}>Đóng</Button><Button variant="primary" icon={Save} onClick={() => { if (act((d) => ops.savePartner(d, f, isNew)).ok) onClose() }}>Lưu</Button></>}>
      <div className="space-y-3"><Field label="Tên"><Input data-autofocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Địa chỉ"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field><Field label="Điện thoại"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field></div>
    </Modal>
  )
}

function Docks() {
  const s = useWms((x) => x.s)
  const [edit, setEdit] = useState<{ x: Dock; isNew: boolean } | null>(null)
  return (
    <Card pad={false} title="Cửa kho (Docks)" actions={<><Button size="sm" icon={Plus} perm="master.edit" onClick={() => setEdit({ x: { id: '', kind: 'IN', name: '', active: true }, isNew: true })}>Thêm cửa nhập</Button><Button size="sm" icon={Plus} perm="master.edit" onClick={() => setEdit({ x: { id: '', kind: 'OUT', name: '', active: true }, isNew: true })}>Thêm cửa xuất</Button></>}>
      <Table<Dock> label="Danh mục cửa kho" rows={s.docks} rowKey={(d) => d.id} cols={[
        { key: 'i', head: 'Mã', cell: (d) => <Code>{d.id}</Code> }, { key: 'k', head: 'Loại', cell: (d) => (d.kind === 'IN' ? 'Nhập' : 'Xuất') }, { key: 'n', head: 'Tên', cell: (d) => d.name },
        { key: 'u', head: 'Phiếu đang mở', cell: (d) => [...s.asns.filter((a) => a.dockId === d.id && ['PLANNED', 'RECEIVING'].includes(a.status)).map((a) => a.id), ...s.orders.filter((o) => o.dockId === d.id && !['SHIPPED', 'CANCELLED'].includes(o.status)).map((o) => o.id)].join(', ') || <span className="text-mute">Không</span> },
        { key: 's', head: 'Trạng thái', cell: (d) => <Active on={d.active} /> },
        { key: 'x', head: '', cell: (d) => <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" icon={Pencil} perm="master.edit" aria-label={`Sửa ${d.id}`} title="Sửa" onClick={() => setEdit({ x: d, isNew: false })} /><Button size="sm" variant="ghost" icon={d.active ? Ban : CirclePlay} perm="master.edit" aria-label={`Đổi trạng thái ${d.id}`} title={d.active ? 'Ngừng hoạt động' : 'Mở lại'} onClick={() => act((x) => ops.toggleDock(x, d.id))} /></span> },
      ]} />
      {edit && <DockForm {...edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}
function DockForm({ x, isNew, onClose }: { x: Dock; isNew: boolean; onClose: () => void }) {
  const [name, setName] = useState(x.name)
  return <Modal title={isNew ? `Thêm cửa ${x.kind === 'IN' ? 'nhập' : 'xuất'}` : `Sửa ${x.id}`} width={440} onClose={onClose} footer={<><Button onClick={onClose}>Đóng</Button><Button variant="primary" icon={Save} onClick={() => { if (act((d) => ops.saveDock(d, { ...x, name }, isNew)).ok) onClose() }}>Lưu</Button></>}><Field label="Tên cửa"><Input data-autofocus value={name} onChange={(e) => setName(e.target.value)} /></Field></Modal>
}

type NumKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings]
function Params() {
  const s = useWms((x) => x.s)
  const [f, setF] = useState<Settings>(s.settings)
  const [base, setBase] = useState(s.settings)
  if (base !== s.settings) { setBase(s.settings); setF(s.settings) }
  const ok = can(s.role, 'master.edit')
  const N = ({ k, label, digits = 0, hint }: { k: NumKey; label: string; digits?: number; hint?: string }) => <Field label={label} hint={hint}><NumInput digits={digits} disabled={!ok} value={f[k]} onChange={(n) => setF({ ...f, [k]: n })} /></Field>
  const changed = (Object.keys(f) as (keyof Settings)[]).filter((k) => f[k] !== s.settings[k])
  const valid = [f.bayWidth, f.levelHeight, f.vx, f.vy].every((n) => n > 0) && f.handling >= 0
  const demo = s.locs.find((l) => l.id === 'A-05-2')
  return (
    <div className="grid items-start gap-4 @[1000px]:grid-cols-2">
      <Card title="Quy tắc xuất và hạn dùng"><div className="grid gap-3 sm:grid-cols-2">
        <Field label="Quy tắc xuất mặc định"><Select disabled={!ok} value={f.defaultRule} onChange={(e) => setF({ ...f, defaultRule: e.target.value as Settings['defaultRule'] })} options={(['FEFO', 'FIFO', 'LIFO'] as const).map((r) => ({ value: r, label: RULE[r] }))} /></Field>
        {N({ k: 'nearDays', label: 'Ngưỡng cận hạn (ngày)' })}{N({ k: 'dwsTolerance', label: 'Dung sai cân DWS (%)', digits: 1 })}
        <Field label="Phân cách tệp CSV" hint="Nếu Excel dồn dữ liệu vào một cột, đổi sang dấu còn lại"><Select disabled={!ok} value={f.csvSep} onChange={(e) => setF({ ...f, csvSep: e.target.value as Settings['csvSep'] })} options={[{ value: ',', label: 'Dấu phẩy (,)' }, { value: ';', label: 'Dấu chấm phẩy (;)' }]} /></Field>
      </div></Card>
      <Card title="Cần cẩu AS/RS"><div className="grid gap-3 sm:grid-cols-3">
        {N({ k: 'bayWidth', label: 'Chiều rộng khoang (m)', digits: 2 })}{N({ k: 'levelHeight', label: 'Chiều cao tầng (m)', digits: 2 })}{N({ k: 'handling', label: 'Gắp/đặt mỗi lần (giây)', digits: 1 })}{N({ k: 'vx', label: 'Tốc độ ngang (m/s)', digits: 2 })}{N({ k: 'vy', label: 'Tốc độ nâng (m/s)', digits: 2 })}
      </div>{demo && valid && <div className="mt-3 rounded-md bg-slate-50 px-3 py-2"><p className="font-semibold">{explainSingle(demo, f).summary}</p><ul className="text-xs text-sub">{explainSingle(demo, f).lines.map((l) => <li key={l}>{l}</li>)}</ul></div>}</Card>
      <Card title="Ngưỡng cảnh báo cảm biến IoT" className="@[1000px]:col-span-2"><div className="grid gap-3 sm:grid-cols-3 @[1000px]:grid-cols-6">
        {N({ k: 'tempMin', label: 'Nhiệt độ kho thấp nhất (°C)' })}{N({ k: 'tempMax', label: 'Nhiệt độ kho cao nhất (°C)' })}{N({ k: 'humMax', label: 'Độ ẩm tối đa (%)' })}{N({ k: 'motorTempMax', label: 'Nhiệt độ động cơ (°C)' })}{N({ k: 'motorAmpMax', label: 'Dòng điện động cơ (A)' })}{N({ k: 'batteryMin', label: 'Pin tối thiểu (%)' })}
      </div></Card>
      <div className="flex flex-wrap items-center gap-2 @[1000px]:col-span-2"><Button variant="action" icon={Save} perm="master.edit" disabled={!changed.length} onClick={() => act((d) => ops.saveSettings(d, Object.fromEntries(changed.map((k) => [k, f[k]]))))}>Lưu tham số</Button><Button disabled={!changed.length} onClick={() => setF(s.settings)}>Bỏ thay đổi</Button>{changed.length > 0 && <span className="text-mute">{changed.length} tham số chưa lưu</span>}</div>
    </div>
  )
}

export function Backup() {
  const s = useWms((x) => x.s)
  const file = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState('')
  const load = async (f?: File) => {
    if (!f) return
    setErr('')
    try {
      const next = validateState(JSON.parse(await f.text()))
      if (await askConfirm({ title: 'Nhập dữ liệu kho', body: `Tệp có ${next.pallets.length} pallet và ${next.log.length} bút toán. Toàn bộ dữ liệu hiện tại sẽ được thay thế.`, confirm: 'Thay thế dữ liệu', danger: true })) { replaceState(next); useUi.getState().toast('ok', `Đã nhập dữ liệu từ ${f.name}.`) }
    } catch (e) { setErr(e instanceof SyntaxError ? 'Tệp không phải JSON hợp lệ.' : (e as Error).message) }
  }
  return (
    <div className="grid items-start gap-4 @[1000px]:grid-cols-2">
      <Card title="Sao lưu và chia sẻ giữa các máy" sub={`${s.pallets.length} pallet, ${fNum(s.log.length)} bút toán đang lưu trong trình duyệt này`}>
        <p className="mb-3 text-sub">Tệp JSON chứa toàn bộ trạng thái kho. Mở SmartWMS ở máy khác rồi nhập tệp để có cùng dữ liệu.</p>
        <div className="flex flex-wrap gap-2"><Button icon={Download} variant="primary" onClick={() => exportJson(s)}>Xuất tệp JSON</Button><Button icon={Upload} perm="system.admin" onClick={() => file.current?.click()}>Nhập tệp JSON</Button><input ref={file} type="file" accept=".json,application/json" className="hidden" aria-label="Tệp sao lưu" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = '' }} /></div>
        {err && <div className="mt-3"><Note tone="red">{err}</Note></div>}
      </Card>
      <Card title="Khôi phục dữ liệu mẫu"><p className="mb-3 text-sub">Trả kho về 66/120 ô có hàng cùng chứng từ mẫu, ngày tháng tính lại theo hôm nay. Mọi giao dịch đã làm sẽ mất.</p>
        <Button icon={RotateCcw} variant="danger" perm="system.admin" onClick={async () => { if (await askConfirm({ title: 'Khôi phục dữ liệu mẫu', body: 'Toàn bộ thay đổi trên trình duyệt này sẽ bị xóa. Hãy xuất tệp JSON trước nếu cần giữ lại.', confirm: 'Khôi phục', danger: true })) { resetSeed(); useUi.getState().toast('ok', 'Đã khôi phục dữ liệu mẫu.') } }}>Khôi phục dữ liệu mẫu</Button></Card>
      <p className="text-xs text-mute @[1000px]:col-span-2">{DISCLAIMER}</p>
    </div>
  )
}
