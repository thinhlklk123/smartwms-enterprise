import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Forklift, MoveRight, ScanLine, Truck } from 'lucide-react'
import type { Loc, Pallet, WmsState } from '../types'
import { ACTION } from '../lib/labels'
import { explainSingle, singleCycle, transferCycle, travel, HOME } from '../lib/crane'
import { checkTarget, isAvailable, onRack, suggestPutaway } from '../lib/rules'
import { addDays, fDate, fDateTime, fKg, fNum, fSec } from '../lib/format'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { useUi } from '../store/ui'
import { Badge, Button, cx, Empty, Field, DateInput, Input, Modal, More, Note, Select } from './ui'

const OVERRIDE = ['Gom hàng sắp xuất về một chỗ', 'Ô gợi ý đang vướng xe nâng', 'Theo yêu cầu của khách hàng']

export function CraneFormula({ loc }: { loc: Loc }) {
  const st = useWms((x) => x.s.settings)
  const e = explainSingle(loc, st)
  return (
    <div className="rounded-md bg-slate-50 px-3 py-2">
      <p className="font-semibold">{e.summary}</p>
      <ul className="mt-1 space-y-0.5 text-xs text-sub">{e.lines.map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
  )
}

/** Cất hàng: gợi ý tự động, cho chọn đè nhưng bắt buộc lý do. */
export function PutawayPanel({ pallet, onDone }: { pallet: Pallet; onDone?: () => void }) {
  const s = useWms((x) => x.s)
  const sku = s.skus.find((k) => k.code === pallet.sku)!
  const sug = useMemo(() => suggestPutaway(s, pallet, sku), [s.pallets, s.locs, s.settings, pallet, sku])
  const [over, setOver] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [all, setAll] = useState(false)
  const target = over ?? sug.best?.loc.id ?? ''
  const isOver = !!sug.best && target !== sug.best.loc.id
  const loc = s.locs.find((l) => l.id === target)
  const err = target ? checkTarget(s, target, pallet.weight) : 'Không còn ô phù hợp.'
  const go = () => { if (act((d) => ops.putaway(d, pallet.lpn, target, reason)).ok) { setOver(null); setReason(''); onDone?.() } }
  if (!sug.best) return <Note tone="red">Không còn ô trống đủ tải trọng cho {pallet.lpn} ({fKg(pallet.weight)}). Hãy giải phóng ô hoặc thêm dãy kệ ở Danh mục.</Note>
  return (
    <div data-putaway={pallet.lpn}>
      <p className="text-sub">Đưa pallet <b className="font-semibold text-ink">{pallet.lpn}</b> ({pallet.sku}, {fKg(pallet.weight)}) tới ô</p>
      <p className="text-3xl font-bold" data-testid="best-loc">{target}</p>
      {loc && <p className="text-mute">Dãy {loc.row}, khoang {loc.bay}, tầng {loc.level}</p>}
      {isOver && (
        <Field className="mt-3" label={`Vì sao không dùng ô gợi ý ${sug.best.loc.id}? (bắt buộc)`}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} list="override-reasons" placeholder="Nhập hoặc chọn lý do" />
          <datalist id="override-reasons">{OVERRIDE.map((o) => <option key={o} value={o} />)}</datalist>
        </Field>
      )}
      <div className="mt-4 flex flex-wrap gap-2.5">
        <Button size="lg" variant="action" perm="inbound.putaway" icon={Forklift} disabled={!!err || (isOver && !reason.trim())} onClick={go}>Đã cất vào {target}</Button>
        <Button size="lg" icon={ScanLine} onClick={() => useUi.getState().startScan({ task: 'PUTAWAY', lpn: pallet.lpn })}>Quét mã ô</Button>
        <Button size="lg" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>Chọn ô khác</Button>
      </div>
      {all && (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {sug.options.map((o) => <button key={o.loc.id} type="button" aria-pressed={target === o.loc.id} onClick={() => setOver(o.loc.id)} className={cx('rounded-lg border px-3 py-2 text-left', target === o.loc.id ? 'border-navy bg-navy-soft' : 'border-line-2 hover:border-navy')}><b>{o.loc.id}</b><span className="block text-xs text-mute">{fNum(o.score, 0)} điểm</span></button>)}
          </div>
          <Field label="Hoặc chọn ô bất kỳ" error={err}><LocSelect value={target} onChange={setOver} weight={pallet.weight} /></Field>
        </div>
      )}
      <More className="mt-4" label="Vì sao chọn ô này?">
        <ul className="list-disc space-y-1 pl-5">{sug.best.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="mt-2 text-xs text-mute">Đã xét {s.locs.length} ô: loại {sug.skipped.occupied} ô có hàng, {sug.skipped.maintenance} ô bảo trì, {sug.skipped.overweight} ô thiếu tải trọng, còn {sug.total} ô hợp lệ. Ô {sug.best.loc.id} được {fNum(sug.best.score, 1)}/100 điểm.</p>
        {loc && <div className="mt-3"><CraneFormula loc={loc} /></div>}
      </More>
    </div>
  )
}

/** Danh sách ô trống, ô không hợp lệ bị khóa kèm lý do. */
export function LocSelect({ value, onChange, weight, exclude }: { value: string; onChange: (v: string) => void; weight: number; exclude?: string | null }) {
  const s = useWms((x) => x.s)
  const busy = useMemo(() => new Set(s.pallets.filter(onRack).map((p) => p.loc)), [s.pallets])
  const rows = [...new Set(s.locs.map((l) => l.row))].sort()
  return (
    <select className="fld" value={value} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="">Chọn ô</option>}
      {rows.map((r) => <optgroup key={r} label={`Dãy ${r}`}>{s.locs.filter((l) => l.row === r && l.id !== exclude).map((l) => {
        const why = l.maintenance ? 'bảo trì' : busy.has(l.id) ? 'có hàng' : weight > l.maxWeight ? 'thiếu tải trọng' : ''
        return <option key={l.id} value={l.id} disabled={!!why}>{l.id} ({why || `tối đa ${fKg(l.maxWeight)}`})</option>
      })}</optgroup>)}
    </select>
  )
}

export function TransferForm({ lpn, onDone }: { lpn: string; onDone?: () => void }) {
  const s = useWms((x) => x.s)
  const p = s.pallets.find((x) => x.lpn === lpn)
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  useEffect(() => { setTo(''); setReason('') }, [lpn])
  if (!p || !p.loc) return <Empty title="Pallet không nằm trên kệ" />
  const a = s.locs.find((l) => l.id === p.loc)!
  const b = s.locs.find((l) => l.id === to)
  const sug = suggestPutaway(s, p, s.skus.find((k) => k.code === p.sku)!, 4)
  const err = to ? checkTarget(s, to, p.weight) : null
  const st = s.settings
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-md bg-slate-50 px-3 py-2"><b className="text-lg">{a.id}</b><ArrowRight size={18} className="text-mute" /><b className="text-lg">{to || '...'}</b><span className="text-mute">{p.lpn}, {p.sku}, {fKg(p.weight)}</span></div>
      <Field label="Ô đích" error={err}><LocSelect value={to} onChange={setTo} weight={p.weight} exclude={p.loc} /></Field>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-mute">Gợi ý theo nhóm hàng và tải trọng: {sug.options.map((o) => <button key={o.loc.id} type="button" onClick={() => setTo(o.loc.id)} className="rounded-full border border-line-2 px-2.5 py-0.5 text-sub hover:border-navy hover:text-navy">{o.loc.id}</button>)}</div>
      <Field label="Ghi chú"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: gom hàng cùng lô" /></Field>
      {b && !err && (
        <div className="rounded-md bg-slate-50 px-3 py-2">
          <p className="font-semibold">Thời gian cần cẩu: {fSec(transferCycle(a, b, st))}</p>
          <p className="text-xs text-sub">Gốc → {a.id} {fNum(travel(HOME, a, st).t, 1)} + {a.id} → {b.id} {fNum(travel(a, b, st).t, 1)} + {b.id} → gốc {fNum(travel(b, HOME, st).t, 1)} + 2 lần gắp/đặt × {fNum(st.handling, 1)} giây</p>
        </div>
      )}
      <Button variant="action" perm="stock.transfer" icon={MoveRight} disabled={!to || !!err} onClick={() => { if (act((d) => ops.transferPallet(d, lpn, to, reason)).ok) { setTo(''); setReason(''); onDone?.() } }}>Xác nhận điều chuyển</Button>
    </div>
  )
}

export function QuickOrder({ lpn, onClose }: { lpn: string; onClose: () => void }) {
  const s = useWms((x) => x.s)
  const p = s.pallets.find((x) => x.lpn === lpn)!
  const customers = s.partners.filter((x) => x.kind === 'CUSTOMER' && x.active)
  const docks = s.docks.filter((d) => d.kind === 'OUT' && d.active)
  const [f, setF] = useState({ customerId: customers[0]?.id ?? '', dockId: docks[0]?.id ?? '', due: `${addDays(1)}T10:00`, urgent: false })
  const go = () => {
    let id = ''
    const r = act((d) => {
      const c = ops.createOrder(d, { customerId: f.customerId, dockId: f.dockId, route: customers.find((x) => x.id === f.customerId)?.address ?? '', due: `${f.due}:00`, priority: f.urgent ? 'URGENT' : 'NORMAL', lines: [{ sku: p.sku, qty: 1 }] })
      id = c.id!
      ops.allocateOrder(d, id, 'MANUAL', [lpn])
      return { msg: `Đã lập ${id} và giữ ${lpn}. Phát lệnh lấy hàng để cần cẩu xuất.`, id }
    })
    if (r.ok) { onClose(); useUi.getState().go('outbound', { order: id }) }
  }
  return (
    <Modal title={`Tạo lệnh xuất nhanh ${lpn}`} sub={`${p.sku}, ${fNum(p.cases)} thùng, HSD ${fDate(p.exp)}`} width={520} onClose={onClose} footer={<><Button onClick={onClose}>Đóng</Button><Button variant="action" perm="order.allocate" icon={Truck} disabled={!isAvailable(p)} onClick={go}>Lập đơn và giữ pallet</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Khách hàng" className="sm:col-span-2"><Select value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })} options={customers.map((c) => ({ value: c.id, label: c.name }))} /></Field>
        <Field label="Cửa xuất"><Select value={f.dockId} onChange={(e) => setF({ ...f, dockId: e.target.value })} options={docks.map((c) => ({ value: c.id, label: c.name }))} /></Field>
        <Field label="Hạn giao"><DateInput time value={f.due} onChange={(v) => setF({ ...f, due: v })} /></Field>
        <Field label="Độ ưu tiên"><Select value={f.urgent ? '1' : '0'} onChange={(e) => setF({ ...f, urgent: e.target.value === '1' })} options={[{ value: '0', label: 'Thường' }, { value: '1', label: 'Khẩn' }]} /></Field>
      </div>
    </Modal>
  )
}

export function LifeModal() {
  const lpn = useUi((u) => u.life)
  const s = useWms((x) => x.s)
  if (!lpn) return null
  const p = s.pallets.find((x) => x.lpn === lpn)
  const list = s.log.filter((e) => e.lpn === lpn).slice().reverse()
  const close = () => useUi.setState({ life: null })
  return (
    <Modal title={`Vòng đời pallet ${lpn}`} sub={p ? `${p.sku}, lô ${p.lot}, nhập ${fDate(p.received)}, HSD ${fDate(p.exp)}` : ''} width={620} onClose={close}>
      <ol className="relative ml-2 border-l-2 border-line">
        {list.map((e) => (
          <li key={e.id} className="relative pb-4 pl-5 last:pb-0">
            <span className="absolute top-1 -left-[7px] size-3 rounded-full border-2 border-white bg-navy" />
            <div className="flex flex-wrap items-center gap-2"><Badge tone={ACTION[e.action].tone}>{e.action}</Badge><span className="text-xs text-mute">{fDateTime(e.at)}, {e.user}</span></div>
            <p className="mt-0.5">{e.detail}</p>
            {(e.from || e.to) && <p className="text-xs text-mute">{e.from ?? '–'} → {e.to ?? '–'}{e.crane ? `, cần cẩu ${fSec(e.crane)}` : ''}</p>}
          </li>
        ))}
      </ol>
      {!list.length && <Empty title="Chưa có giao dịch nào" />}
    </Modal>
  )
}
export const locSpecs = (l: Loc, s: WmsState): [string, string][] => [
  ['Chiều dài × sâu × cao', `${fNum(l.width)} × ${fNum(l.depth)} × ${fNum(l.height)} mm`], ['Tải trọng tối đa', fKg(l.maxWeight)],
  ['Dãy / khoang / tầng', `${l.row} / ${String(l.bay).padStart(2, '0')} / ${l.level}`], ['Chu kỳ cần cẩu', fSec(singleCycle(l, s.settings))],
]
