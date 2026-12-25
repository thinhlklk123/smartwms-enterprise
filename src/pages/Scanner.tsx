import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { ArrowLeft, ArrowLeftRight, Check, CircleCheck, ClipboardCheck, Delete, Forklift, Keyboard, Printer, QrCode, ScanLine, ShoppingCart, Smartphone, TriangleAlert, Unlink, X, XCircle, type LucideIcon } from 'lucide-react'
import type { WmsState } from '../types'
import { ASN_STATUS, DO_STATUS, ZONE } from '../lib/labels'
import { palletState, STATE_INFO } from '../lib/selectors'
import { blockReason, checkTarget, inStock, isAvailable, isExpired, onRack, suggestPutaway } from '../lib/rules'
import { daysLeft, fDate, fDateTime, fKg, fNum } from '../lib/format'
import { beep } from '../lib/scan'
import { can, type Perm } from '../store/perm'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { leaveRoom, openRoom, useSync } from '../store/sync'
import { roomLink } from '../store/room'
import { CLAUDE_LINK, inClaude, LIVE_CAMERA, onWeb, WEB_LINK } from '../lib/env'
import { useUi, type ScanTask } from '../store/ui'
import { CameraScan } from '../components/CameraScan'
import { Qr } from '../components/Codes'
import { printDemo, printLabels, printLocs } from '../components/Print'
import { PageHead } from '../components/Shell'
import { Button, Card, cx, Empty, Menu, More } from '../components/ui'

const TASK: Record<Exclude<ScanTask, 'HOME'>, { name: string; icon: LucideIcon; perm: Perm }> = {
  PUTAWAY: { name: 'Cất hàng', icon: Forklift, perm: 'inbound.putaway' }, PICK: { name: 'Lấy hàng', icon: ShoppingCart, perm: 'order.pick' },
  COUNT: { name: 'Kiểm kê', icon: ClipboardCheck, perm: 'count.do' }, MOVE: { name: 'Chuyển ô', icon: ArrowLeftRight, perm: 'stock.transfer' },
}
type Tone = 'ok' | 'err' | 'warn' | 'idle'
interface Go { label: string; run: () => void }
interface Res { tone: Tone; title: string; lines: string[]; go?: Go[] }
interface Scan { task: ScanTask; lpn: string | null; loc: string | null; doc: string; res: Res; qty: string }
const IDLE: Res = { tone: 'idle', title: '', lines: [] }
const useScan = create<Scan>(() => ({ task: 'HOME', lpn: null, loc: null, doc: '', res: IDLE, qty: '' }))
const set = useScan.setState
const start = (task: ScanTask, patch: Partial<Scan> = {}) => set({ task, lpn: null, loc: null, doc: '', res: IDLE, qty: '', ...patch })

const say = (tone: Tone, title: string, lines: string[] = [], patch: Partial<Scan> = {}, go?: Go[]) => { beep(tone !== 'err'); set({ ...patch, res: { tone, title, lines, go } }) }
/** Gọi giao dịch thật; kết quả hiện ngay trên máy quét thay cho thông báo nổi. */
const doOp = (fn: (d: WmsState) => ops.OpOut, patch: Partial<Scan> = { lpn: null, loc: null }) => {
  const r = act(fn, { quiet: true })
  if (r.ok) say('ok', r.out.msg, [], patch); else say('err', r.msg)
  return r.ok
}
const bestFor = (s: WmsState, lpn: string) => { const p = s.pallets.find((x) => x.lpn === lpn)!; return suggestPutaway(s, p, s.skus.find((k) => k.code === p.sku)!).best?.loc.id ?? null }
/** Nhãn vận đơn chứa "số vận đơn|LPN"; các nhãn khác chỉ có một mã. */
const clean = (raw: string) => { const x = raw.trim().toUpperCase(); return x.includes('|') ? x.split('|').pop()! : x }

function lookup(s: WmsState, code: string) {
  const p = s.pallets.find((x) => x.lpn === code)
  if (p) {
    const st = palletState(p, s)
    const gone = !inStock(p)
    const go: Go[] = []
    const o = s.orders.find((x) => x.id === p.allocatedTo)
    if (p.zone === 'STAGING') go.push({ label: 'Cất lên kệ', run: () => beginPutaway(code) })
    if (o?.status === 'PICKING') go.push({ label: `Lấy cho ${o.id}`, run: () => start('PICK', { doc: o.id }) })
    if (onRack(p) && !p.allocatedTo) go.push({ label: 'Chuyển sang ô khác', run: () => start('MOVE', { lpn: code }) })
    return say(gone ? 'warn' : st === 'OK' ? 'ok' : st === 'NEAR' ? 'warn' : 'err', `${p.lpn}: ${gone ? ZONE[p.zone] : STATE_INFO[st].name}`, [`${s.skus.find((k) => k.code === p.sku)?.name}, ${fNum(p.cases)} thùng, ${fKg(p.weight)}`, `Ở ${p.loc ? `ô ${p.loc}` : ZONE[p.zone]}, HSD ${fDate(p.exp)}${daysLeft(p.exp) < 0 ? ` (quá ${-daysLeft(p.exp)} ngày)` : ''}`, ...(p.hold ? [`Lý do khóa: ${p.hold.reason}`] : []), ...(p.allocatedTo ? [`Đang giữ cho ${p.allocatedTo}`] : [])], {}, go)
  }
  const l = s.locs.find((x) => x.id === code)
  if (l) { const x = s.pallets.find((y) => onRack(y) && y.loc === l.id); return say(l.maintenance ? 'warn' : 'ok', `Ô ${l.id}: ${l.maintenance ? 'khóa bảo trì' : x ? 'có hàng' : 'trống'}`, [x ? `${x.lpn}, ${x.sku}, ${fKg(x.weight)}` : l.note ?? 'Sẵn sàng nhận pallet', `Chịu tải tối đa ${fKg(l.maxWeight)}`]) }
  const k = s.skus.find((x) => x.code === code)
  if (k) { const n = s.pallets.filter((x) => x.sku === k.code && isAvailable(x)).length; return say(n < k.minPallets ? 'warn' : 'ok', `${k.name}: còn ${n} pallet`, [`Mức tối thiểu ${k.minPallets} pallet`]) }
  const o = s.orders.find((x) => x.id === code)
  if (o) return say('ok', `${o.id}: ${DO_STATUS[o.status].name}`, [`${o.lines.map((x) => `${x.qty} pallet ${x.sku}`).join(', ')}`, `Hạn giao ${fDateTime(o.due)}`], {}, [
    ...(o.status === 'ALLOCATED' || o.status === 'PICKING' ? [{ label: 'Lấy hàng đơn này', run: () => beginPick(o.id) }] : []), { label: 'Mở đơn', run: () => useUi.getState().go('outbound', { order: o.id }) }])
  const a = s.asns.find((x) => x.id === code || x.grnId === code)
  if (a) return say('ok', `${a.id}: ${ASN_STATUS[a.status].name}`, [`Xe ${a.truck}, cửa ${a.dockId}`], {}, [{ label: 'Mở phiếu nhập', run: () => useUi.getState().go('inbound', { asn: a.id }) }])
  const c = s.counts.find((x) => x.id === code)
  if (c) return say('ok', `${c.id}: ${c.scope}`, [], {}, ['DRAFT', 'COUNTING', 'REJECTED'].includes(c.status) ? [{ label: 'Đếm phiếu này', run: () => beginCount(c.id) }] : [])
  return say('err', `Không có mã ${code.slice(0, 40)}`, ['Mã này không thuộc kho. Hãy quét nhãn do phần mềm in ra.'])
}
const beginPick = (id: string) => {
  start('PICK', { doc: id })
  if (useWms.getState().s.orders.find((o) => o.id === id)?.status === 'ALLOCATED') doOp((d) => ops.startPicking(d, id), {})
}
const beginCount = (id: string) => {
  start('COUNT', { doc: id })
  if (useWms.getState().s.counts.find((c) => c.id === id)?.status === 'DRAFT') doOp((d) => ops.startCount(d, id), {})
}
function beginPutaway(lpn: string) {
  const s = useWms.getState().s
  const p = s.pallets.find((x) => x.lpn === lpn)!
  const b = bestFor(s, lpn)
  start('PUTAWAY')
  if (b) say('ok', `Đưa ${lpn} tới ô ${b}`, [`${p.sku}, ${fKg(p.weight)}`], { lpn }); else say('err', 'Không còn ô phù hợp')
}

export function handleScan(raw: string) {
  const code = clean(raw)
  if (!code) return
  const s = useWms.getState().s
  const c = useScan.getState()
  if (c.task === 'HOME') return lookup(s, code)
  const need = TASK[c.task].perm
  if (!can(s.role, need)) return say('err', `Vai trò hiện tại không được ${TASK[c.task].name.toLowerCase()}`, ['Đổi vai trò ở góc phải phía trên.'])
  const p = s.pallets.find((x) => x.lpn === code)
  const l = s.locs.find((x) => x.id === code)
  const no = () => say('err', `Không có mã ${code.slice(0, 40)}`, ['Mã này không thuộc kho.'])
  if (c.task === 'PUTAWAY') {
    if (!c.lpn) {
      if (!p) return l ? say('err', 'Quét pallet trước, rồi mới quét ô') : no()
      if (p.zone === 'QA_AREA') return say('err', `${code} bị lỗi, không được lên kệ`, [p.hold?.reason ?? 'Đang ở khu xử lý pallet lỗi'])
      if (p.zone !== 'STAGING') return say('err', `${code} không chờ cất`, [p.loc ? `Đang nằm tại ô ${p.loc}` : ZONE[p.zone]])
      return beginPutaway(code)
    }
    if (!l) return p ? say('err', 'Cần quét mã ô kệ, đây là mã pallet') : no()
    const w = s.pallets.find((x) => x.lpn === c.lpn)!
    const err = checkTarget(s, code, w.weight)
    if (err) return say('err', err, [], { loc: null })
    const b = bestFor(s, c.lpn)
    if (b !== code) return say('warn', `Ô ${code} khác ô gợi ý ${b}`, ['Chọn lý do để cất vào đây, hoặc quét lại đúng ô.'], { loc: code })
    return void doOp((d) => ops.putaway(d, c.lpn!, code))
  }
  if (c.task === 'PICK') {
    const o = s.orders.find((x) => x.id === c.doc)
    if (!o || o.status !== 'PICKING') return say('err', 'Chọn đơn cần lấy trước')
    const next = o.picks.find((x) => !x.picked)
    if (!p) return l ? say('err', 'Cần quét mã pallet, đây là mã ô kệ') : no()
    if (!o.picks.some((x) => x.lpn === code)) return say('err', `Sai pallet: ${code}`, [blockReason(p) ? `Pallet này ${blockReason(p)}.` : `Pallet này không thuộc ${o.id}.`, ...(next ? [`Cần ${next.lpn} ở ô ${next.loc}.`] : [])])
    return void doOp((d) => ops.confirmPick(d, o.id, code))
  }
  if (c.task === 'MOVE') {
    if (!c.lpn) {
      if (!p) return no()
      if (!onRack(p)) return say('err', `${code} không nằm trên kệ`)
      if (p.allocatedTo) return say('err', `${code} đang giữ cho ${p.allocatedTo}`)
      return say(isExpired(p) || p.hold ? 'warn' : 'ok', `${code} đang ở ô ${p.loc}`, isExpired(p) ? ['Pallet đã hết hạn, chỉ chuyển để chờ hủy.'] : p.hold ? ['Pallet đang tạm khóa QA.'] : [], { lpn: code })
    }
    if (!l) return p ? say('err', 'Cần quét mã ô kệ, đây là mã pallet') : no()
    const w = s.pallets.find((x) => x.lpn === c.lpn)!
    const err = w.loc === code ? 'Pallet đang ở chính ô này' : checkTarget(s, code, w.weight)
    if (err) return say('err', err)
    return void doOp((d) => ops.transferPallet(d, c.lpn!, code, 'Quét bằng máy cầm tay'))
  }
  const cc = s.counts.find((x) => x.id === c.doc && ['COUNTING', 'REJECTED'].includes(x.status))
  if (!cc) return say('err', 'Chọn phiếu kiểm kê trước')
  if (!p) return no()
  const line = cc.lines.find((x) => x.lpn === code)
  if (!line) return say('err', `${code} không thuộc phiếu ${cc.id}`, ['Để riêng và báo thủ kho.'])
  return say(line.counted === null ? 'ok' : 'warn', `${code} tại ô ${line.loc}`, line.counted === null ? [] : [`Đã đếm ${line.counted}, nhập lại nếu cần sửa`], { lpn: code, qty: '' })
}

/** Nhãn thật để quét thử: đúng mã đang cần, và vài mã sai để thấy hệ thống chặn. */
function samples(s: WmsState, c: Scan): { code: string; label: string }[] {
  const out: { code: string; label: string }[] = []
  const add = (code: string | undefined | null, label: string) => { if (code && !out.some((x) => x.code === code)) out.push({ code, label }) }
  const busy = new Set(s.pallets.filter(onRack).map((p) => p.loc))
  const maint = s.locs.find((l) => l.maintenance)?.id
  const good = s.pallets.find((p) => isAvailable(p) && palletState(p, s) === 'OK')
  const exp = s.pallets.find((p) => onRack(p) && isExpired(p))?.lpn
  if (c.task === 'HOME') {
    add(s.pallets.find((p) => p.zone === 'STAGING')?.lpn, 'Pallet chờ cất'); add(s.orders.find((o) => o.status === 'PICKING' || o.status === 'ALLOCATED')?.id, 'Đơn xuất'); add(good?.lpn, 'Pallet còn hạn'); add(exp, 'Pallet hết hạn'); add(maint, 'Ô bảo trì'); add('CAM', 'Mã mặt hàng')
  } else if ((c.task === 'PUTAWAY' || c.task === 'MOVE') && c.lpn) {
    const p = s.pallets.find((x) => x.lpn === c.lpn)!
    const free = s.locs.filter((l) => !busy.has(l.id) && !l.maintenance)
    const best = bestFor(s, c.lpn)
    add(best, c.task === 'PUTAWAY' ? 'Ô gợi ý' : 'Ô phù hợp'); add(free.find((l) => l.id !== best && l.maxWeight >= p.weight)?.id, 'Ô trống khác'); add([...busy].find((x) => x !== p.loc), 'Ô có hàng'); add(maint, 'Ô bảo trì')
  } else if (c.task === 'PUTAWAY') {
    s.pallets.filter((p) => p.zone === 'STAGING').slice(0, 3).forEach((p) => add(p.lpn, 'Chờ cất')); if (out.length) add(s.pallets.find((p) => p.zone === 'QA_AREA')?.lpn ?? good?.lpn, s.pallets.some((p) => p.zone === 'QA_AREA') ? 'Pallet lỗi' : 'Đã trên kệ')
  } else if (c.task === 'MOVE') {
    add(good?.lpn, 'Còn hạn'); add(s.pallets.find((p) => onRack(p) && p.allocatedTo)?.lpn, 'Đã giữ cho đơn'); add(exp, 'Hết hạn')
  } else if (c.task === 'PICK') {
    const o = s.orders.find((x) => x.id === c.doc)
    if (o?.status === 'PICKING') { add(o.picks.find((k) => !k.picked)?.lpn, 'Đúng pallet'); add(good?.lpn, 'Sai pallet'); add(exp, 'Hết hạn') }
  } else {
    const cc = s.counts.find((x) => x.id === c.doc)
    cc?.lines.filter((l) => l.counted === null).slice(0, 3).forEach((l) => add(l.lpn, `Ô ${l.loc}`)); if (cc) add(s.pallets.find((p) => onRack(p) && !cc.lines.some((l) => l.lpn === p.lpn))?.lpn, 'Ngoài phiếu')
  }
  return out.slice(0, 6)
}

const RES: Record<Tone, { box: string; icon: LucideIcon }> = {
  ok: { box: 'bg-green-600 text-white', icon: CircleCheck }, err: { box: 'bg-red-600 text-white', icon: XCircle }, warn: { box: 'bg-amber-400 text-slate-900', icon: TriangleAlert }, idle: { box: '', icon: ScanLine },
}
/** Lời nhắc duy nhất trên màn hình: phải làm gì tiếp. */
function prompt(s: WmsState, c: Scan): { main: string; sub: string } {
  if (c.task === 'HOME') return { main: 'Quét một mã bất kỳ', sub: 'Pallet, ô kệ, đơn xuất hoặc phiếu nhập' }
  if (c.task === 'PUTAWAY') { if (!c.lpn) return { main: 'Quét pallet cần cất', sub: `${s.pallets.filter((p) => p.zone === 'STAGING').length} pallet đang chờ` }; return { main: `Quét ô ${bestFor(s, c.lpn) ?? ''}`, sub: `Cất ${c.lpn} vào đây` } }
  if (c.task === 'MOVE') return c.lpn ? { main: 'Quét ô muốn chuyển tới', sub: `${c.lpn} đang ở ô ${s.pallets.find((p) => p.lpn === c.lpn)?.loc}` } : { main: 'Quét pallet cần chuyển', sub: '' }
  if (c.task === 'PICK') { const n = s.orders.find((o) => o.id === c.doc)?.picks.find((k) => !k.picked); return n ? { main: `Quét pallet ${n.lpn}`, sub: `Tại ô ${n.loc}` } : { main: 'Đã lấy đủ hàng', sub: 'Chuyển sang cân và đóng gói' } }
  const cc = s.counts.find((x) => x.id === c.doc)
  const n = cc?.lines.find((l) => l.counted === null)
  return c.lpn ? { main: 'Nhập số thùng đếm được', sub: `${c.lpn} tại ô ${cc?.lines.find((l) => l.lpn === c.lpn)?.loc}` } : n ? { main: 'Quét pallet cần đếm', sub: `Kế tiếp: ô ${n.loc}` } : { main: 'Đã đếm đủ', sub: 'Gửi phiếu cho quản lý duyệt' }
}

function Device({ onClose }: { onClose: () => void }) {
  const s = useWms((x) => x.s)
  const c = useScan()
  const from = useUi((u) => u.scanStart)
  const [typing, setTyping] = useState(false)
  const [code, setCode] = useState('')
  useEffect(() => {
    if (!from) return
    useUi.setState({ scanStart: null })
    if (from.task === 'PUTAWAY' && from.lpn) beginPutaway(from.lpn)
    else if (from.task === 'PICK' && from.doc) beginPick(from.doc)
    else if (from.task === 'COUNT' && from.doc) beginCount(from.doc)
    else start(from.task)
  }, [from])
  // Máy quét cầm tay nối USB hoặc Bluetooth gõ mã như bàn phím rồi nhấn Enter
  useEffect(() => {
    let buf = ''
    let at = 0
    const f = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName) || e.ctrlKey || e.metaKey) return
      const now = Date.now()
      if (now - at > 100) buf = ''
      at = now
      if (e.key === 'Enter' && buf.length > 2) { e.preventDefault(); handleScan(buf); buf = '' } else if (e.key.length === 1) buf += e.key
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])
  const list = useMemo(() => samples(s, c), [s, c])
  const R = RES[c.res.tone]
  const p = prompt(s, c)
  const order = c.task === 'PICK' ? s.orders.find((o) => o.id === c.doc) : undefined
  const cc = c.task === 'COUNT' ? s.counts.find((x) => x.id === c.doc) : undefined
  const choosing = (c.task === 'PICK' && !order) || (c.task === 'COUNT' && !cc)
  const counting = c.task === 'COUNT' && !!c.lpn
  const finished = (order && order.picks.length > 0 && order.picks.every((k) => k.picked)) || (cc && cc.lines.length > 0 && cc.lines.every((l) => l.counted !== null))
  const send = () => { if (code.trim()) { handleScan(code); setCode(''); setTyping(false) } }
  const back = () => { if (c.lpn && c.task !== 'HOME') set({ lpn: null, loc: null, res: IDLE, qty: '' }); else if (c.task !== 'HOME') start('HOME'); else onClose() }
  const saveCount = () => {
    const qty = Number(c.qty)
    const lpn = c.lpn!
    if (doOp((d) => { ops.enterCount(d, c.doc, lpn, qty); const x = d.counts.find((y) => y.id === c.doc)!; const left = x.lines.filter((y) => y.counted === null).length; return { msg: `Đã ghi ${lpn}: ${qty} thùng${left ? `, còn ${left} pallet` : ', đã đếm đủ'}` } })) set({ qty: '' })
  }
  const jobs = c.task === 'PICK' ? s.orders.filter((o) => o.status === 'PICKING' || o.status === 'ALLOCATED').map((o) => ({ id: o.id, note: `${o.picks.filter((k) => k.picked).length}/${o.picks.length} pallet, giao ${fDateTime(o.due)}`, run: () => beginPick(o.id) }))
    : s.counts.filter((x) => ['DRAFT', 'COUNTING', 'REJECTED'].includes(x.status)).map((x) => ({ id: x.id, note: x.scope, run: () => beginCount(x.id) }))
  return (
    <div className="flex min-h-full flex-col bg-white">
      <div className="flex h-14 shrink-0 items-center gap-1 bg-side px-2 text-white">
        <button type="button" aria-label="Quay lại" onClick={back} className="grid size-11 place-items-center rounded-lg hover:bg-white/10"><ArrowLeft size={22} /></button>
        <b className="min-w-0 flex-1 truncate text-base font-semibold">{c.task === 'HOME' ? 'Quét mã' : TASK[c.task].name}{c.doc && `, ${c.doc}`}</b>
        {order && <span className="px-2 text-sm">{order.picks.filter((k) => k.picked).length}/{order.picks.length}</span>}
        {cc && <span className="px-2 text-sm">{cc.lines.filter((l) => l.counted !== null).length}/{cc.lines.length}</span>}
        <button type="button" aria-label="Đóng máy quét" onClick={onClose} className="grid size-11 place-items-center rounded-lg hover:bg-white/10"><X size={22} /></button>
      </div>
      {choosing ? (
        <div className="p-4">
          <p className="mb-3 text-lg font-semibold">{c.task === 'PICK' ? 'Lấy hàng cho đơn nào?' : 'Đếm phiếu nào?'}</p>
          <div className="space-y-2.5">{jobs.map((j) => <button key={j.id} type="button" onClick={j.run} className="block w-full rounded-xl border border-line-2 px-4 py-3 text-left hover:border-navy"><b className="block text-base font-semibold">{j.id}</b><span className="text-mute">{j.note}</span></button>)}</div>
          {!jobs.length && <Empty title={c.task === 'PICK' ? 'Chưa có đơn sẵn sàng lấy' : 'Chưa có phiếu cần đếm'}>{c.task === 'PICK' ? 'Mở Xuất kho và giữ hàng cho một đơn trước.' : 'Mở Kho hàng, Kiểm kê để tạo phiếu.'}</Empty>}
        </div>
      ) : (
        <>
          <div data-testid="scan-prompt" className="bg-slate-800 px-4 py-3.5 text-center text-white"><p className="text-xl font-semibold">{p.main}</p>{p.sub && <p className="text-slate-300">{p.sub}</p>}</div>
          <div className="space-y-3 p-4">
            {counting ? (
              <div>
                <output aria-label="Số thùng đếm được" className="block h-16 rounded-xl border-2 border-navy text-center text-3xl leading-[60px] font-bold">{c.qty || <span className="text-slate-300">0</span>}</output>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => <button key={n} type="button" onClick={() => set({ qty: (c.qty + n).replace(/^0+(?=\d)/, '').slice(0, 5) })} className="h-13 rounded-xl border border-line-2 text-xl font-semibold hover:bg-slate-100">{n}</button>)}
                  <button type="button" aria-label="Xóa một số" onClick={() => set({ qty: c.qty.slice(0, -1) })} className="grid h-13 place-items-center rounded-xl border border-line-2 hover:bg-slate-100"><Delete size={22} /></button>
                  <button type="button" onClick={() => set({ qty: (c.qty + '0').replace(/^0+(?=\d)/, '').slice(0, 5) })} className="h-13 rounded-xl border border-line-2 text-xl font-semibold hover:bg-slate-100">0</button>
                  <button type="button" disabled={!c.qty} onClick={saveCount} className="inline-flex h-13 items-center justify-center gap-1.5 rounded-xl bg-green-600 text-base font-semibold text-white disabled:opacity-50"><Check size={20} />Ghi</button>
                </div>
              </div>
            ) : !finished && <CameraScan tone={c.res.tone} onCode={handleScan} />}
            {c.res.tone !== 'idle' && (
              <div role="status" aria-live="assertive" data-testid="scan-result" data-tone={c.res.tone} className={cx('rounded-xl p-3.5', R.box)}>
                <p className="flex items-start gap-2.5 text-lg font-semibold"><R.icon size={24} className="shrink-0" aria-hidden />{c.res.title}</p>
                {c.res.lines.map((l) => <p key={l} className="mt-0.5 pl-[34px]">{l}</p>)}
              </div>
            )}
            {c.res.go && c.res.go.length > 0 && <div className="flex flex-wrap gap-2">{c.res.go.map((g, i) => <Button key={g.label} size="lg" className="flex-1" variant={i ? 'outline' : 'action'} onClick={g.run}>{g.label}</Button>)}</div>}
            {c.task === 'PUTAWAY' && c.lpn && c.loc && <div className="flex flex-wrap gap-2">{['Ô gợi ý bị vướng', 'Gom hàng sắp xuất', 'Theo chỉ đạo ca trưởng'].map((r) => <Button key={r} onClick={() => doOp((d) => ops.putaway(d, c.lpn!, c.loc!, r))}>{r}</Button>)}</div>}
            {finished && order && <Button size="lg" variant="action" className="w-full" onClick={() => { start('HOME'); useUi.getState().go('outbound', { order: order.id }) }}>Mở đơn để cân hàng</Button>}
            {finished && cc && !counting && <Button size="lg" variant="action" className="w-full" perm="count.do" onClick={() => { if (doOp((d) => ops.submitCount(d, cc.id), {})) set({ task: 'HOME', doc: '' }) }}>Gửi duyệt {cc.id}</Button>}
            {c.task === 'HOME' && <div className="grid grid-cols-2 gap-2.5">{(Object.keys(TASK) as (keyof typeof TASK)[]).map((t) => { const T = TASK[t]; return <button key={t} type="button" onClick={() => start(t)} className="flex h-16 items-center gap-3 rounded-xl border border-line-2 px-4 text-left text-base font-semibold hover:border-navy hover:bg-navy-soft"><T.icon size={24} className="shrink-0 text-navy" aria-hidden />{T.name}</button> })}</div>}
            {!counting && !finished && (typing
              ? <div className="flex gap-2"><input autoFocus aria-label="Mã quét" className="fld !h-12 text-base" value={code} placeholder="Ví dụ PL-00012" onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') send() }} /><Button size="lg" variant="primary" onClick={send}>Nhập</Button></div>
              : <Button variant="ghost" className="w-full" icon={Keyboard} onClick={() => setTyping(true)}>Mã bị mờ? Gõ tay</Button>)}
            {order && <Lines rows={order.picks.map((k) => ({ code: k.lpn, note: `Ô ${k.loc}`, done: k.picked }))} />}
            {cc && !counting && <Lines rows={cc.lines.map((l) => ({ code: l.lpn, note: `Ô ${l.loc}`, done: l.counted !== null }))} />}
            {!counting && !finished && list.length > 0 && <div className="lg:hidden"><More label="Chưa in nhãn? Chọn mã để thử">
              <div className="flex flex-wrap gap-2">{list.map((x) => <button key={x.code} type="button" onClick={() => handleScan(x.code)} className="rounded-lg border border-line-2 px-3 py-1.5 text-left hover:border-navy"><b className="block font-semibold">{x.code}</b><span className="text-xs text-mute">{x.label}</span></button>)}</div>
            </More></div>}
          </div>
        </>
      )}
    </div>
  )
}
const Lines = ({ rows }: { rows: { code: string; note: string; done: boolean }[] }) => <ul aria-label="Danh sách" className="overflow-hidden rounded-xl border border-line">{rows.map((r) => <li key={r.code} className={cx('flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0', r.done && 'bg-green-100 text-green-900')}><b className="font-semibold">{r.code}</b><span>{r.note}</span>{r.done && <Check size={18} className="ml-auto" aria-label="Đã xong" />}</li>)}</ul>

function PrintMenu() {
  const s = useWms((x) => x.s)
  return <Menu label="In nhãn" icon={Printer} items={[
    { icon: Printer, label: 'Bộ nhãn cho buổi trình bày', onClick: () => printDemo(s) },
    { icon: Printer, label: 'Mọi pallet trên kệ', onClick: () => printLabels(s, 'Nhãn pallet trên kệ', s.pallets.filter(onRack).map((p) => p.lpn).sort()) },
    ...[...new Set(s.locs.map((l) => l.row))].map((r) => ({ icon: Printer, label: `Ô kệ dãy ${r}`, onClick: () => printLocs(s, r) })),
  ]} />
}

const Steps = ({ qr, children }: { qr: string; children: React.ReactNode }) => <div className="flex flex-wrap items-center gap-5"><Qr text={qr} size={156} /><ol className="min-w-0 flex-1 basis-64 list-decimal space-y-1.5 pl-5">{children}</ol></div>
/** Cách nối điện thoại tùy nơi phần mềm đang chạy, xem `lib/env.ts`. */
function PhoneCard() {
  const { state, room, peer } = useSync()
  const [show, setShow] = useState(false)
  const title = 'Dùng điện thoại làm máy quét'
  if (onWeb() && !room) return (
    <Card title={title}>
      <div className="flex flex-wrap items-center justify-between gap-4"><p className="min-w-0 flex-1 basis-72">Điện thoại quét nhãn, kho trên màn hình này đổi theo ngay. Không cần cài đặt hay đăng nhập.</p><Button size="lg" variant="primary" icon={Smartphone} onClick={openRoom}>Nối điện thoại</Button></div>
    </Card>
  )
  // Nối xong thì thu gọn, nhường chỗ cho nhãn để quét
  const small = peer && !show
  if (room) return (
    <Card title={title} pad={!small} sub={state === 'error' ? 'Chưa gọi được máy chủ, đang thử lại' : peer ? 'Đã nối. Quét nhãn trên điện thoại, kho trên màn hình này đổi theo.' : 'Chờ điện thoại quét mã'} actions={<>{peer && <Button icon={QrCode} aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Ẩn mã nối' : 'Hiện mã nối'}</Button>}<Button icon={Unlink} onClick={leaveRoom}>Ngắt nối</Button></>}>
      {!small && <Steps qr={roomLink(room)}><li>Mở camera điện thoại, quét mã bên cạnh rồi bấm vào đường link hiện ra.</li><li>Bấm <b>Bật camera để quét</b> và cho phép dùng camera.</li><li>Quét nhãn trên điện thoại, màn hình máy tính này đổi theo.</li></Steps>}
    </Card>
  )
  // Ngoài website thì hai máy không nối được với nhau: chỉ đường sang website
  if (WEB_LINK && state === 'off') return (
    <Card title={title}><p>Mở <a href={WEB_LINK} target="_blank" rel="noreferrer" className="font-medium text-navy underline">{WEB_LINK.replace('https://', '')}</a> trên máy tính, vào <b>Quét mã</b> rồi bấm <b>Nối điện thoại</b>. Điện thoại quét nhãn, kho trên trang đó đổi theo, không cần đăng nhập.</p></Card>
  )
  const scan = <li>Bấm <b>Quét mã</b>, {LIVE_CAMERA ? 'cho phép dùng camera.' : <>chọn việc rồi bấm <b>Chụp nhãn để quét</b>.</>}</li>
  if (CLAUDE_LINK && state === 'off') return (
    <Card title="Mở trên điện thoại"><Steps qr={CLAUDE_LINK}><li>Mở camera điện thoại, quét mã bên cạnh rồi bấm vào đường link hiện ra.</li>{scan}<li>Điện thoại có kho riêng, không đổi theo máy này.</li></Steps></Card>
  )
  return (
    <Card title={title}>
      {inClaude() && state !== 'off' ? <Steps qr={CLAUDE_LINK}><li>Quét mã bên cạnh, mở bằng Chrome hoặc Safari và đăng nhập cùng tài khoản Claude.</li>{scan}<li>Quét nhãn trên điện thoại, màn hình máy tính này đổi theo.</li></Steps>
        : <p>Bản này chỉ dùng được camera của chính máy đang mở.</p>}
    </Card>
  )
}

export function ScannerPage() {
  const s = useWms((x) => x.s)
  const c = useScan()
  const list = useMemo(() => samples(s, c), [s, c])
  return (
    <>
      <div className="max-md:hidden"><PageHead title="Quét mã" sub={`${LIVE_CAMERA ? 'Quét nhãn bằng camera. ' : ''}Mỗi lần quét đạt là kho đổi ngay.`}><PrintMenu /></PageHead></div>
      <div className="grid items-start gap-6 @[820px]:grid-cols-[400px_minmax(0,1fr)]">
        <div className="overflow-hidden max-md:min-h-dvh md:rounded-2xl md:border md:border-line-2 md:shadow-card"><Device onClose={() => useUi.getState().go('dashboard')} /></div>
        <div className="space-y-5 max-md:hidden">
          {onWeb() && <PhoneCard />}
          <Card title="Nhãn để quét thử" sub={LIVE_CAMERA ? 'Đưa camera vào mã trên màn hình này, hoặc in ra giấy. Không có camera thì bấm vào nhãn.' : 'Bấm vào nhãn để quét, hoặc dùng điện thoại chụp mã trên màn hình này.'}>
            {list.length ? <div className="grid grid-cols-2 gap-3 @[1100px]:grid-cols-3">{list.map((x) => <button key={x.code} type="button" data-sample={x.label} onClick={() => handleScan(x.code)} className="flex flex-col items-center rounded-xl border border-line p-3 hover:border-navy"><Qr text={x.code} size={128} /><b className="mt-1 text-base font-semibold">{x.code}</b><span className="text-mute">{x.label}</span></button>)}</div>
              : <Empty title={c.task === 'PUTAWAY' ? 'Không có pallet chờ cất' : 'Chọn đơn hoặc phiếu trước'} icon={ScanLine}>{c.task === 'PUTAWAY' ? 'Nhận hàng ở Nhập kho để có pallet cần cất.' : ''}</Empty>}
          </Card>
          {!onWeb() && <PhoneCard />}
        </div>
      </div>
    </>
  )
}
export function ScannerDock() {
  return <aside aria-label="Máy quét" className="fixed inset-y-0 right-0 z-[22] w-[392px] max-w-full overflow-y-auto border-l border-line bg-white shadow-pop lg:shadow-none"><Device onClose={() => useUi.setState({ scannerDock: false })} /></aside>
}
