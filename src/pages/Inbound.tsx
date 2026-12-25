import { useMemo, useState } from 'react'
import { Ban, ClipboardCheck, DoorOpen, LockOpen, PackageCheck, PackagePlus, Plus, Printer, QrCode, Trash2, TriangleAlert } from 'lucide-react'
import type { Asn, Defect, Pallet, PalletSize } from '../types'
import { ASN_STATUS, DEFECT, PALLET_SIZES, ZONE } from '../lib/labels'
import { addDays, daysLeft, fDate, fDateTime, fKg, fNum, today } from '../lib/format'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { askConfirm, askReason, useUi } from '../store/ui'
import { releaseAsk, scrapAsk } from '../components/Inspector'
import { PutawayPanel } from '../components/flows'
import { printGrn, printLabels, printPalletLabel } from '../components/Print'
import { PageHead } from '../components/Shell'
import { BackLink, Badge, Button, Card, Check2, Code, DocRow, Empty, Facts, Field, DateInput, Input, Menu, Modal, More, Note, NumInput, Segmented, Select, Stepper, Table, Tabs } from '../components/ui'

const STEPS = ['Lập phiếu', 'Nhận và kiểm hàng', 'Cất lên kệ', 'Hoàn tất']
const stepOf = (a: Asn) => ({ PLANNED: 0, RECEIVING: 1, PUTAWAY: 2, DONE: 4, CANCELLED: 0 })[a.status]
const NEXT: Record<Asn['status'], string> = { PLANNED: 'Nhận hàng', RECEIVING: 'Nhận tiếp', PUTAWAY: 'Cất lên kệ', DONE: 'Xem', CANCELLED: 'Xem' }
const sum = (a: Asn) => ({ got: a.lines.reduce((n, l) => n + l.received, 0), want: a.lines.reduce((n, l) => n + l.expected, 0) })

export function Inbound() {
  const s = useWms((x) => x.s)
  const { focus, go } = useUi()
  const [tab, setTab] = useState<'asn' | 'staging'>('asn')
  const [all, setAll] = useState(false)
  const [create, setCreate] = useState(false)
  const view = focus.tab === 'staging' ? 'staging' : tab
  const cur = s.asns.find((a) => a.id === focus.asn)
  if (cur) return <AsnDetail key={cur.id} a={cur} />
  const open = (a: Asn) => !['DONE', 'CANCELLED'].includes(a.status)
  const list = s.asns.filter((a) => all || open(a)).slice().reverse()
  const waiting = s.pallets.filter((p) => p.zone === 'STAGING' || p.zone === 'QA_AREA')
  return (
    <>
      <PageHead title="Nhập kho" sub="Bấm một phiếu để làm tiếp bước đang dở"><Button variant="action" size="lg" perm="inbound.plan" icon={Plus} onClick={() => setCreate(true)}>Tạo phiếu nhập</Button></PageHead>
      <Tabs value={view} onChange={(v) => { setTab(v); go('inbound') }} tabs={[{ value: 'asn', label: 'Phiếu nhập', count: s.asns.filter(open).length }, { value: 'staging', label: 'Pallet chờ cất và pallet lỗi', count: waiting.length }]} />
      {view === 'asn' ? (
        <Card className="mt-5" pad={false}>
          <ul>
            {list.map((a) => <DocRow key={a.id} id={a.id} sub={s.partners.find((p) => p.id === a.supplierId)?.name} meta={`Đã nhận ${sum(a).got}/${sum(a).want} pallet`} badge={<Badge tone={ASN_STATUS[a.status].tone}>{ASN_STATUS[a.status].name}</Badge>} next={NEXT[a.status]} onClick={() => go('inbound', { asn: a.id })} />)}
            {!list.length && <Empty title="Không có phiếu đang chờ">Bấm "Tạo phiếu nhập" để bắt đầu.</Empty>}
          </ul>
          <div className="px-5 py-3"><Check2 checked={all} onChange={setAll}>Hiện cả phiếu đã xong</Check2></div>
        </Card>
      ) : <Staging list={waiting} />}
      {create && <CreateAsn onClose={() => setCreate(false)} onCreated={(id) => go('inbound', { asn: id })} />}
    </>
  )
}

function CreateAsn({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const s = useWms((x) => x.s)
  const sup = s.partners.filter((p) => p.kind === 'SUPPLIER' && p.active)
  const docks = s.docks.filter((d) => d.kind === 'IN' && d.active)
  const skus = s.skus.filter((k) => k.active)
  const [f, setF] = useState({ supplierId: sup[0]?.id ?? '', truck: '', driver: '', dockId: docks[docks.length - 1]?.id ?? '', eta: `${today()}T14:00` })
  const [lines, setLines] = useState([{ sku: skus[0]?.code ?? '', expected: 2 }])
  const save = () => {
    const r = act((d) => ops.createAsn(d, { ...f, eta: `${f.eta}:00`, lines }))
    if (r.ok) { onCreated(r.out.id!); onClose() }
  }
  return (
    <Modal title="Tạo phiếu nhập (ASN)" onClose={onClose} footer={<><Button onClick={onClose}>Đóng</Button><Button variant="action" icon={PackagePlus} disabled={!f.truck.trim() || !f.driver.trim()} onClick={save}>Lập phiếu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nhà cung cấp" className="sm:col-span-2"><Select data-autofocus value={f.supplierId} onChange={(e) => setF({ ...f, supplierId: e.target.value })} options={sup.map((p) => ({ value: p.id, label: p.name }))} /></Field>
        <Field label="Biển số xe (bắt buộc)"><Input name="truck" value={f.truck} placeholder="61C-123.45" onChange={(e) => setF({ ...f, truck: e.target.value.toUpperCase() })} /></Field>
        <Field label="Tài xế (bắt buộc)"><Input name="driver" value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })} /></Field>
        <Field label="Cửa nhập (Dock)"><Select value={f.dockId} onChange={(e) => setF({ ...f, dockId: e.target.value })} options={docks.map((d) => ({ value: d.id, label: d.name }))} /></Field>
        <Field label="Dự kiến đến"><DateInput time value={f.eta} onChange={(v) => setF({ ...f, eta: v })} /></Field>
      </div>
      <LineEditor title="Hàng dự kiến" lines={lines.map((l) => ({ sku: l.sku, qty: l.expected }))} onChange={(x) => setLines(x.map((l) => ({ sku: l.sku, expected: l.qty })))} />
    </Modal>
  )
}

export function LineEditor({ title, lines, onChange, hint }: { title: string; lines: { sku: string; qty: number }[]; onChange: (l: { sku: string; qty: number }[]) => void; hint?: (sku: string, qty: number) => React.ReactNode }) {
  const skus = useWms((x) => x.s.skus).filter((k) => k.active)
  const next = skus.find((k) => !lines.some((l) => l.sku === k.code))
  return (
    <fieldset className="mt-4">
      <legend className="mb-1.5 text-xs font-medium text-sub">{title}</legend>
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i}>
            <div className="flex items-center gap-2">
              <Select aria-label={`Mặt hàng dòng ${i + 1}`} className="min-w-0 flex-1" value={l.sku} onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, sku: e.target.value } : x)))} options={skus.map((k) => ({ value: k.code, label: `${k.code} – ${k.name}`, disabled: k.code !== l.sku && lines.some((x) => x.sku === k.code) }))} />
              <NumInput aria-label={`Số pallet dòng ${i + 1}`} className="!w-20 text-right" value={l.qty} onChange={(n) => onChange(lines.map((x, j) => (j === i ? { ...x, qty: n } : x)))} /><span className="text-mute">pallet</span>
              <Button variant="ghost" icon={Trash2} aria-label={`Xóa dòng ${i + 1}`} disabled={lines.length === 1} onClick={() => onChange(lines.filter((_, j) => j !== i))} />
            </div>
            {hint?.(l.sku, l.qty)}
          </div>
        ))}
      </div>
      <Button size="sm" className="mt-2" icon={Plus} disabled={!next} onClick={() => next && onChange([...lines, { sku: next.code, qty: 1 }])}>Thêm mặt hàng</Button>
    </fieldset>
  )
}

function AsnDetail({ a }: { a: Asn }) {
  const s = useWms((x) => x.s)
  const ps = a.lpns.map((l) => s.pallets.find((p) => p.lpn === l)!)
  const staging = ps.filter((p) => p.zone === 'STAGING')
  const bad = ps.filter((p) => p.zone === 'QA_AREA')
  const st = ASN_STATUS[a.status]
  const n = sum(a)
  // Đang nhận dở mà đã có pallet chờ: người dùng tự chọn nhận tiếp hay đi cất
  const [put, setPut] = useState(false)
  const showPut = staging.length > 0 && (a.status === 'PUTAWAY' || put)
  const left = n.want - n.got
  const finish = async () => { if (await askConfirm({ title: 'Chốt nhận thiếu', body: `Còn ${left} pallet chưa nhận sẽ ghi là thiếu so với phiếu.`, confirm: 'Chốt nhận' })) act((d) => ops.finishReceive(d, a.id)) }
  const cancel = () => askReason({ title: `Hủy ${a.id}`, label: 'Lý do hủy', confirm: 'Hủy phiếu', danger: true, suggestions: ['Nhà cung cấp hoãn giao', 'Lập trùng phiếu'] }).then((r) => r && act((d) => ops.cancelAsn(d, a.id, r)))
  return (
    <div className="mx-auto max-w-[920px]">
      <BackLink onClick={() => useUi.getState().go('inbound')}>Phiếu nhập</BackLink>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="flex flex-wrap items-center gap-3 text-xl font-semibold">{a.id}<Badge tone={st.tone}>{st.name}</Badge></h1><p className="text-mute">{s.partners.find((p) => p.id === a.supplierId)?.name}, xe {a.truck}, cửa {a.dockId}</p></div>
        <Menu items={[
          a.lpns.length > 0 && { icon: Printer, label: 'In phiếu nhập kho (GRN)', onClick: () => printGrn(s, a) },
          a.lpns.length > 0 && { icon: QrCode, label: 'In nhãn các pallet đã nhận', onClick: () => printLabels(s, `Nhãn ${a.id}`, ps.map((p) => p.lpn)) },
          a.status === 'RECEIVING' && a.lpns.length > 0 && { icon: ClipboardCheck, label: 'Chốt nhận thiếu', perm: 'inbound.receive', onClick: finish },
          (a.status === 'PLANNED' || a.status === 'RECEIVING') && !a.lpns.length && { icon: Ban, label: 'Hủy phiếu', perm: 'inbound.plan', danger: true, onClick: cancel },
        ]} />
      </div>
      {a.status !== 'CANCELLED' && <div className="mb-5"><Stepper steps={STEPS} current={showPut ? 2 : stepOf(a)} /></div>}
      <div className="space-y-4">
        {a.status === 'PLANNED' && <Card>
          <p className="text-lg font-semibold">Xe {a.truck} đã vào cửa {a.dockId} chưa?</p>
          <p className="mt-1 text-sub">Hàng dự kiến: {a.lines.map((l) => `${l.expected} pallet ${s.skus.find((k) => k.code === l.sku)?.name}`).join(', ')}.</p>
          <Button className="mt-5" size="lg" variant="action" perm="inbound.receive" icon={DoorOpen} onClick={() => act((d) => ops.startReceive(d, a.id))}>Xe đã vào cửa, bắt đầu nhận</Button>
        </Card>}
        {a.status === 'RECEIVING' && staging.length > 0 && <Segmented label="Việc đang làm" value={put ? 'put' : 'get'} onChange={(v) => setPut(v === 'put')} options={[{ value: 'get', label: `Nhận tiếp (còn ${left})` }, { value: 'put', label: `Cất lên kệ (${staging.length})` }]} />}
        {a.status === 'RECEIVING' && !showPut && <ReceiveForm a={a} />}
        {showPut && <Card title={staging.length > 1 ? `Cất lên kệ, còn ${staging.length} pallet` : 'Cất lên kệ'}><PutawayPanel key={staging[0].lpn} pallet={staging[0]} /></Card>}
        {a.status === 'DONE' && <Card><p className="text-lg font-semibold">Phiếu đã xong, nhận {n.got}/{n.want} pallet</p><p className="mt-1 text-sub">Hoàn tất lúc {fDateTime(a.closedAt)}.</p><Button className="mt-4" icon={Printer} onClick={() => printGrn(s, a)}>In phiếu nhập kho (GRN)</Button></Card>}
        {bad.length > 0 && <Note tone="red">{bad.map((p) => p.lpn).join(', ')} bị lỗi pallet, không được cất lên kệ. <button type="button" className="font-semibold underline" onClick={() => useUi.getState().go('inbound', { tab: 'staging' })}>Xử lý pallet lỗi</button></Note>}
        <More label={`Chi tiết phiếu, ${n.got}/${n.want} pallet đã nhận`} pad={false}>
          <div className="p-4"><Facts cols={4} items={[['Tài xế', a.driver], ['Dự kiến đến', fDateTime(a.eta)], ['Số phiếu nhập kho', a.grnId ?? 'Chưa có'], ['Lập lúc', fDateTime(a.createdAt)]]} /></div>
          <Table label="Hàng dự kiến" rows={a.lines} rowKey={(l) => l.sku} cols={[
            { key: 'sku', head: 'Mặt hàng', cell: (l) => <><Code>{l.sku}</Code> {s.skus.find((k) => k.code === l.sku)?.name}</> },
            { key: 'exp', head: 'Dự kiến', num: true, cell: (l) => l.expected }, { key: 'rec', head: 'Đã nhận', num: true, cell: (l) => l.received }, { key: 'left', head: 'Còn lại', num: true, cell: (l) => l.expected - l.received },
          ]} />
          {ps.length > 0 && <div className="border-t border-line"><PalletTable list={ps} /></div>}
        </More>
      </div>
    </div>
  )
}

function ReceiveForm({ a }: { a: Asn }) {
  const s = useWms((x) => x.s)
  const left = a.lines.filter((l) => l.received < l.expected)
  const [sku, setSku] = useState(left[0]?.sku ?? '')
  const cur = left.some((l) => l.sku === sku) ? sku : left[0]?.sku ?? ''
  const k = s.skus.find((x) => x.code === cur)
  const init = () => ({ lot: `${cur}-${addDays(-3).slice(2).replace(/-/g, '')}`, mfg: addDays(-3), exp: addDays(180), cases: k?.casesPerPallet ?? 0, weight: k?.palletWeight ?? 0, size: '1200×1000' as PalletSize, defects: [] as Defect[] })
  const [f, setF] = useState(init)
  const [faulty, setFaulty] = useState(false)
  const [forSku, setForSku] = useState(cur)
  if (forSku !== cur) { setForSku(cur); setF(init()); setFaulty(false) }
  const next = `PL-${String(s.seq.lpn).padStart(5, '0')}`
  const dl = f.exp ? daysLeft(f.exp) : null
  const wrongWeight = k && Math.abs(f.weight - k.palletWeight) / k.palletWeight > 0.1
  const lost = s.faults.some((x) => x.type === 'PALLET_SIZE' && !x.closedAt) && !s.settings.manualMode
  const save = () => { const r = act((d) => ops.receivePallet(d, a.id, { ...f, defects: faulty ? f.defects : [], sku: cur })); if (r.ok) { setF({ ...f, defects: [] }); setFaulty(false) } }
  if (!k) return null
  return (
    <Card title={<>Nhận pallet <span data-testid="next-lpn">{next}</span></>} sub="Kiểm hàng thực tế, sửa số nếu khác phiếu">
      {lost && <div className="mb-4"><Note tone="red">Khung đo cửa nhập đang báo pallet lệch cỡ. <button type="button" className="font-semibold underline" onClick={() => useUi.getState().go('tower')}>Xử lý sự cố</button> hoặc bật chế độ dự phòng thủ công.</Note></div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Mặt hàng"><Select value={cur} onChange={(e) => setSku(e.target.value)} options={left.map((l) => ({ value: l.sku, label: `${l.sku} (còn ${l.expected - l.received} pallet)` }))} /></Field>
        <Field label="Số thùng" hint={`Đủ là ${k.casesPerPallet} thùng`}><NumInput value={f.cases} onChange={(n) => setF({ ...f, cases: n })} /></Field>
        <Field label="Hạn sử dụng (HSD)" hint={dl !== null && dl >= 0 ? `Còn ${fNum(dl)} ngày` : undefined} error={dl !== null && dl < 0 ? 'Lô đã quá hạn' : null}><DateInput value={f.exp} onChange={(v) => setF({ ...f, exp: v })} /></Field>
      </div>
      <More className="mt-4" open={wrongWeight || undefined} label={<>Lô {f.lot}, {fKg(f.weight)}, pallet {f.size} mm</>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Số lô"><Input value={f.lot} onChange={(e) => setF({ ...f, lot: e.target.value.toUpperCase() })} /></Field>
          <Field label="Ngày sản xuất (NSX)"><DateInput value={f.mfg} max={today()} onChange={(v) => setF({ ...f, mfg: v })} /></Field>
          <Field label="Khối lượng thực tế (kg)" hint={wrongWeight ? `Lệch hơn 10% so với chuẩn ${fKg(k.palletWeight)}` : `Chuẩn ${fKg(k.palletWeight)}`}><NumInput value={f.weight} onChange={(n) => setF({ ...f, weight: n })} /></Field>
          <Field label="Kích thước pallet (mm)" hint="Theo TCVN 9022:2011"><Select value={f.size} onChange={(e) => setF({ ...f, size: e.target.value as PalletSize })} options={PALLET_SIZES.map((x) => ({ value: x, label: x }))} /></Field>
        </div>
      </More>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3"><span className="font-medium">Pallet gỗ có bị hỏng không?</span><Segmented label="Tình trạng pallet" value={faulty ? 'bad' : 'ok'} onChange={(v) => setFaulty(v === 'bad')} options={[{ value: 'ok', label: 'Không, pallet tốt' }, { value: 'bad', label: 'Có lỗi' }]} /></div>
      {faulty && <fieldset className="mt-3 rounded-lg border border-red-300 bg-red-50 p-4">
        <legend className="sr-only">Chọn lỗi pallet</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">{(Object.keys(DEFECT) as Defect[]).map((d) => <Check2 key={d} checked={f.defects.includes(d)} onChange={(v) => setF({ ...f, defects: v ? [...f.defects, d] : f.defects.filter((x) => x !== d) })}>{DEFECT[d]}</Check2>)}</div>
        <p className="mt-2 flex items-start gap-1.5 font-medium text-red-700" role="alert"><TriangleAlert size={16} className="mt-0.5 shrink-0" />Pallet lỗi không được đưa lên kệ cao. {next} sẽ chuyển sang khu xử lý và tạm khóa QA.</p>
      </fieldset>}
      <Button className="mt-5" size="lg" variant={faulty ? 'danger' : 'action'} perm="inbound.receive" icon={PackageCheck} disabled={lost || (faulty && !f.defects.length)} onClick={save}>{faulty ? `Nhận ${next}, chuyển khu xử lý lỗi` : `Nhận ${next}`}</Button>
    </Card>
  )
}

function PalletTable({ list }: { list: Pallet[] }) {
  const s = useWms((x) => x.s)
  return <Table label="Pallet" rows={list} rowKey={(p) => p.lpn} cols={[
    { key: 'lpn', head: 'Pallet', cell: (p) => <Code onClick={() => useUi.setState({ drawer: { lpn: p.lpn } })}>{p.lpn}</Code> },
    { key: 'sku', head: 'Mặt hàng', cell: (p) => p.sku }, { key: 'exp', head: 'HSD', cell: (p) => fDate(p.exp) }, { key: 'cases', head: 'Thùng', num: true, cell: (p) => fNum(p.cases) },
    { key: 'zone', head: 'Vị trí', cell: (p) => p.zone === 'QA_AREA' ? <Badge tone="red">Khu QA</Badge> : p.zone === 'STAGING' ? <Badge tone="amber">Chờ cất</Badge> : p.loc ? <Badge tone="green">{p.loc}</Badge> : <Badge>{ZONE[p.zone]}</Badge> },
    { key: 'print', head: '', cell: (p) => <Button size="sm" variant="ghost" icon={Printer} aria-label={`In nhãn ${p.lpn}`} title="In nhãn pallet" onClick={() => printPalletLabel(s, p)} /> },
  ]} />
}

function Staging({ list }: { list: Pallet[] }) {
  const staging = useMemo(() => list.filter((p) => p.zone === 'STAGING'), [list])
  const qa = list.filter((p) => p.zone === 'QA_AREA')
  const [sel, setSel] = useState<string | null>(null)
  const cur = staging.find((p) => p.lpn === sel) ?? staging[0]
  return (
    <div className="mt-5 grid items-start gap-5 @[1000px]:grid-cols-2">
      <Card title="Chờ cất lên kệ" sub={`${staging.length} pallet ở khu Staging`}>
        {!cur ? <Empty title="Staging đang trống">Pallet xuất hiện ở đây sau khi nhận hàng, mở khóa QA hoặc hủy đơn xuất.</Empty> : <>
          <Field label="Chọn pallet"><Select value={cur.lpn} onChange={(e) => setSel(e.target.value)} options={staging.map((p) => ({ value: p.lpn, label: `${p.lpn} – ${p.sku}, ${fKg(p.weight)}, HSD ${fDate(p.exp)}` }))} /></Field>
          <div className="mt-3"><PutawayPanel key={cur.lpn} pallet={cur} /></div>
        </>}
      </Card>
      <Card title="Pallet lỗi" sub={`${qa.length} pallet`} pad={false}>
        {!qa.length ? <Empty title="Không có pallet lỗi" /> : <ul>{qa.map((p) => (
          <li key={p.lpn} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 last:border-0">
            <div className="min-w-0"><Code onClick={() => useUi.setState({ drawer: { lpn: p.lpn } })}>{p.lpn}</Code> <span className="text-mute">{p.sku}, {fKg(p.weight)}</span><p className="text-red-700">{p.hold?.reason}</p></div>
            <div className="flex gap-2"><Button size="sm" icon={LockOpen} perm="qa.release" onClick={() => releaseAsk(p.lpn, p.defects.length > 0)}>Đã xử lý, mở khóa</Button><Button size="sm" icon={Trash2} variant="danger" perm="stock.scrap" onClick={() => scrapAsk(p.lpn)}>Xuất hủy</Button></div>
          </li>))}</ul>}
      </Card>
    </div>
  )
}
