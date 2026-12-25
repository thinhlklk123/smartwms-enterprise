/**
 * Lõi nghiệp vụ. Mỗi thao tác nhận một bản nháp của toàn bộ trạng thái, kiểm tra quyền và ràng buộc,
 * rồi sửa bản nháp. Nếu ném WmsError thì bản nháp bị bỏ, trạng thái thật không đổi.
 */
import type {
  Abc, Asn, AsnLine, CountLine, Defect, DeliveryOrder, Dock, DoLine, Fault, FaultType, Loc, LogAction, LogEntry, Pallet, PalletSize, Partner, Role, Rule, Settings, Sku, WmsState,
} from '../types'
import { DEFECT, FAULT, ROLE } from '../lib/labels'
import { daysLeft, fKg, fNum, nowIso, today } from '../lib/format'
import { dualCycle, optimizeRoute, singleCycle, transferCycle, type Point } from '../lib/crane'
import { blockReason, checkTarget, isExpired, onRack, planAllocation, suggestPutaway } from '../lib/rules'
import { makeRow } from '../lib/seed'
import { allowedRoles, can, type Perm } from './perm'

export class WmsError extends Error {}
const fail = (msg: string): never => { throw new WmsError(msg) }

export interface CraneLeg extends Point { act: 'pick' | 'place'; sku?: string }
export interface CraneJob { label: string; legs: CraneLeg[]; seconds: number; /** chạy thử, không gắn với giao dịch tồn kho */ test?: boolean }
export interface OpOut { msg: string; id?: string; crane?: CraneJob; warn?: string }

const need = (d: WmsState, perm: Perm) => {
  if (!can(d.role, perm)) fail(`Vai trò ${ROLE[d.role].name} không có quyền này. Cần: ${allowedRoles(perm).map((r) => ROLE[r].name).join(' hoặc ')}.`)
}
const write = (d: WmsState, action: LogAction, detail: string, x: Partial<LogEntry> = {}) =>
  d.log.unshift({ id: d.seq.log++, at: nowIso(), action, role: d.role, user: ROLE[d.role].user, detail, ...x })

const pal = (d: WmsState, lpn: string): Pallet => d.pallets.find((p) => p.lpn === lpn) ?? fail(`Không tìm thấy pallet ${lpn}.`)
const locOf = (d: WmsState, id: string): Loc => d.locs.find((l) => l.id === id) ?? fail(`Không tìm thấy ô ${id}.`)
const skuOf = (d: WmsState, code: string): Sku => d.skus.find((s) => s.code === code) ?? fail(`Không tìm thấy mặt hàng ${code}.`)
const asnOf = (d: WmsState, id: string): Asn => d.asns.find((a) => a.id === id) ?? fail(`Không tìm thấy phiếu ${id}.`)
const orderOf = (d: WmsState, id: string): DeliveryOrder => d.orders.find((o) => o.id === id) ?? fail(`Không tìm thấy đơn ${id}.`)
const text = (v: string, label: string) => (v.trim() ? v.trim() : fail(`Cần nhập ${label}.`))
const year = () => today().slice(0, 4)
const code3 = (n: number) => String(n).padStart(3, '0')
const openFault = (d: WmsState, t: FaultType) => d.faults.find((f) => f.type === t && !f.closedAt)

/** Sự cố đang mở sẽ chặn công đoạn liên quan, trừ khi đã bật chế độ dự phòng thủ công. */
function guardFault(d: WmsState, types: FaultType[]) {
  if (d.settings.manualMode) return
  for (const t of types) {
    const f = openFault(d, t)
    if (f) fail(`${FAULT[t].name} (${f.id}): ${FAULT[t].effect.toLowerCase()}. Xử lý sự cố hoặc bật chế độ dự phòng thủ công ở màn hình Giám sát.`)
  }
}
const byCrane = (d: WmsState) => !(d.settings.manualMode && openFault(d, 'WCS_LOST'))
const pt = (l: Loc) => ({ row: l.row, bay: l.bay, level: l.level })
const home = (row: string) => ({ row, bay: 0, level: 1 })

function finishAsn(d: WmsState, a: Asn) {
  if (a.status !== 'PUTAWAY') return
  const waiting = a.lpns.some((x) => pal(d, x).zone === 'STAGING')
  if (!waiting) { a.status = 'DONE'; a.closedAt = nowIso() }
}

// ======================= NHẬP KHO =======================
export interface AsnInput { supplierId: string; truck: string; driver: string; dockId: string; eta: string; lines: { sku: string; expected: number }[] }
export function createAsn(d: WmsState, x: AsnInput): OpOut {
  need(d, 'inbound.plan')
  if (!d.partners.some((p) => p.id === x.supplierId && p.kind === 'SUPPLIER' && p.active)) fail('Cần chọn nhà cung cấp đang hoạt động.')
  if (!d.docks.some((k) => k.id === x.dockId && k.kind === 'IN' && k.active)) fail('Cần chọn cửa nhập đang hoạt động.')
  const lines = mergeLines(d, x.lines.map((l) => ({ sku: l.sku, qty: l.expected }))).map<AsnLine>((l) => ({ sku: l.sku, expected: l.qty, received: 0 }))
  const id = `ASN-${year()}-${code3(d.seq.asn++)}`
  d.asns.push({ id, grnId: null, supplierId: x.supplierId, truck: text(x.truck, 'biển số xe'), driver: text(x.driver, 'tên tài xế'), dockId: x.dockId, eta: x.eta || nowIso(), status: 'PLANNED', lines, lpns: [], createdAt: nowIso() })
  write(d, 'ASN', `Lập ${id} từ ${x.supplierId}: ${lines.map((l) => `${l.expected} pallet ${l.sku}`).join(', ')}`, { ref: id })
  return { msg: `Đã lập phiếu ${id}.`, id }
}
function mergeLines(d: WmsState, lines: DoLine[]): DoLine[] {
  const m = new Map<string, number>()
  for (const l of lines) {
    if (!l.sku) continue
    if (!skuOf(d, l.sku).active) fail(`Mặt hàng ${l.sku} đã ngừng hoạt động.`)
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 120) fail(`Số pallet của ${l.sku} phải là số nguyên từ 1 đến 120.`)
    m.set(l.sku, (m.get(l.sku) ?? 0) + l.qty)
  }
  if (!m.size) fail('Cần ít nhất một dòng hàng.')
  return [...m].map(([sku, qty]) => ({ sku, qty }))
}
export function startReceive(d: WmsState, id: string): OpOut {
  need(d, 'inbound.receive')
  const a = asnOf(d, id)
  if (a.status !== 'PLANNED') fail(`${id} không ở trạng thái chờ tại cửa.`)
  a.status = 'RECEIVING'
  write(d, 'ASN', `Xe ${a.truck} vào ${a.dockId}, bắt đầu kiểm hàng`, { ref: id, to: a.dockId })
  return { msg: `Xe ${a.truck} đã vào cửa. Bắt đầu kiểm từng pallet.` }
}
export function cancelAsn(d: WmsState, id: string, reason: string): OpOut {
  need(d, 'inbound.plan')
  const a = asnOf(d, id)
  if (a.lpns.length || !['PLANNED', 'RECEIVING'].includes(a.status)) fail(`${id} đã có pallet nhận vào nên không hủy được.`)
  a.status = 'CANCELLED'
  a.closedAt = nowIso()
  write(d, 'ASN', `Hủy ${id}: ${text(reason, 'lý do')}`, { ref: id })
  return { msg: `Đã hủy ${id}.` }
}
export interface ReceiveInput { sku: string; lot: string; mfg: string; exp: string; cases: number; weight: number; size: PalletSize; defects: Defect[] }
export function receivePallet(d: WmsState, asnId: string, x: ReceiveInput): OpOut {
  need(d, 'inbound.receive')
  guardFault(d, ['PALLET_SIZE'])
  const a = asnOf(d, asnId)
  if (a.status !== 'RECEIVING') fail(`${asnId} chưa ở bước kiểm hàng.`)
  const line = a.lines.find((l) => l.sku === x.sku) ?? fail(`${asnId} không có mặt hàng ${x.sku}.`)
  if (line.received >= line.expected) fail(`Đã nhận đủ ${line.expected} pallet ${x.sku} theo ${asnId}.`)
  const sku = skuOf(d, x.sku)
  const lot = text(x.lot, 'số lô')
  if (!x.mfg || x.mfg > today()) fail('Ngày sản xuất phải từ hôm nay trở về trước.')
  if (!x.exp || x.exp <= x.mfg) fail('Hạn sử dụng phải sau ngày sản xuất.')
  if (daysLeft(x.exp) < 0) fail(`Lô ${lot} đã quá hạn, không được nhập kho.`)
  if (!Number.isInteger(x.cases) || x.cases < 1 || x.cases > sku.casesPerPallet) fail(`Số thùng phải từ 1 đến ${sku.casesPerPallet} (quy cách một pallet ${sku.code}).`)
  if (!(x.weight > 0) || x.weight > 1500) fail('Khối lượng phải lớn hơn 0 và không quá 1.500 kg.')
  const lpn = `PL-${String(d.seq.lpn++).padStart(5, '0')}`
  a.grnId ??= a.id.replace('ASN', 'GRN')
  const bad = x.defects.length > 0
  const why = x.defects.map((k) => DEFECT[k]).join(', ')
  d.pallets.push({
    lpn, sku: x.sku, cases: x.cases, weight: x.weight, size: x.size, lot, mfg: x.mfg, received: today(), exp: x.exp,
    zone: bad ? 'QA_AREA' : 'STAGING', loc: null, hold: bad ? { reason: `Pallet lỗi: ${why}`, by: ROLE[d.role].user, at: nowIso() } : null, allocatedTo: null, defects: x.defects, asnId,
  })
  a.lpns.push(lpn)
  line.received++
  write(d, 'GRN', `Nhận ${lpn}: ${x.cases} thùng ${sku.name}, lô ${lot}, pallet ${x.size} mm`, { lpn, sku: x.sku, ref: a.grnId, from: a.dockId, to: bad ? 'QA' : 'STAGING', pallets: 1, cases: x.cases })
  if (bad) write(d, 'HOLD', `Chuyển ${lpn} vào khu xử lý pallet lỗi: ${why}`, { lpn, sku: x.sku, ref: a.grnId, to: 'QA', cases: x.cases })
  if (a.lines.every((l) => l.received >= l.expected)) { a.status = 'PUTAWAY'; finishAsn(d, a) }
  const left = daysLeft(x.exp)
  return {
    id: lpn,
    msg: bad ? `${lpn} có lỗi pallet (${why}). Hệ thống chặn cất lên kệ và chuyển sang khu xử lý.` : `Đã nhận ${lpn}, chờ cất hàng.`,
    warn: bad ? 'defect' : left <= d.settings.nearDays ? `${lpn} chỉ còn ${left} ngày là hết hạn.` : undefined,
  }
}
export function finishReceive(d: WmsState, id: string): OpOut {
  need(d, 'inbound.receive')
  const a = asnOf(d, id)
  if (a.status !== 'RECEIVING') fail(`${id} không ở bước kiểm hàng.`)
  if (!a.lpns.length) fail('Chưa nhận pallet nào. Hãy nhận hàng hoặc hủy phiếu.')
  const miss = a.lines.filter((l) => l.received < l.expected).map((l) => `${l.expected - l.received} pallet ${l.sku}`).join(', ')
  a.status = 'PUTAWAY'
  write(d, 'GRN', `Chốt nhận ${a.grnId}${miss ? `, thiếu ${miss} so với ASN` : ''}`, { ref: a.grnId! })
  finishAsn(d, a)
  return { msg: miss ? `Đã chốt nhận, thiếu ${miss}.` : 'Đã chốt nhận đủ hàng.' }
}
export function putaway(d: WmsState, lpn: string, locId: string, overrideReason = ''): OpOut {
  need(d, 'inbound.putaway')
  guardFault(d, ['WCS_LOST'])
  const p = pal(d, lpn)
  if (p.zone === 'QA_AREA' || p.hold || p.defects.length) fail(`${lpn} đang ở khu xử lý pallet lỗi / QA, không được đưa lên kệ AS/RS.`)
  if (p.zone !== 'STAGING') fail(`${lpn} không ở khu Staging.`)
  const err = checkTarget(d, locId, p.weight)
  if (err) fail(err)
  const best = suggestPutaway(d, p, skuOf(d, p.sku)).best
  const over = !!best && best.loc.id !== locId
  if (over && !overrideReason.trim()) fail(`Ô ${locId} khác gợi ý ${best!.loc.id}. Cần nhập lý do chọn đè.`)
  const l = locOf(d, locId)
  const crane = byCrane(d)
  const sec = singleCycle(l, d.settings)
  p.zone = 'RACK'
  p.loc = locId
  write(d, 'PUTAWAY', `Cất ${lpn} vào ${locId}${over ? `, khác gợi ý ${best!.loc.id}: ${overrideReason.trim()}` : ' theo gợi ý'}${crane ? '' : ' bằng xe nâng (dự phòng)'}`, { lpn, sku: p.sku, ref: p.asnId?.replace('ASN', 'GRN'), from: 'STAGING', to: locId, pallets: 1, cases: p.cases, crane: crane ? sec : undefined })
  const a = d.asns.find((k) => k.id === p.asnId)
  if (a) finishAsn(d, a)
  return {
    msg: `Đã cất ${lpn} vào ${locId}.${a?.status === 'DONE' ? ` ${a.grnId} hoàn tất.` : ''}`,
    crane: crane ? { label: `Cất ${lpn} vào ${locId}`, seconds: sec, legs: [{ ...home(l.row), act: 'pick', sku: p.sku }, { ...pt(l), act: 'place', sku: p.sku }] } : undefined,
  }
}

// ======================= QA, ĐIỀU CHUYỂN, HỦY =======================
export function holdPallet(d: WmsState, lpn: string, reason: string): OpOut {
  need(d, 'qa.hold')
  const p = pal(d, lpn)
  const r = text(reason, 'lý do tạm khóa')
  if (p.zone !== 'RACK' && p.zone !== 'STAGING') fail(`${lpn} không còn trong khu lưu trữ.`)
  if (p.hold) fail(`${lpn} đã tạm khóa trước đó.`)
  if (p.allocatedTo) fail(`${lpn} đang giữ cho ${p.allocatedTo}. Hủy cấp phát đơn này trước khi khóa.`)
  p.hold = { reason: r, by: ROLE[d.role].user, at: nowIso() }
  if (p.zone === 'STAGING') p.zone = 'QA_AREA'
  write(d, 'HOLD', `Tạm khóa ${lpn}: ${r}`, { lpn, sku: p.sku, from: p.loc ?? 'QA', cases: p.cases })
  const a = d.asns.find((k) => k.id === p.asnId)
  if (a) finishAsn(d, a)
  return { msg: `Đã tạm khóa QA ${lpn}.` }
}
export function releasePallet(d: WmsState, lpn: string, reason: string): OpOut {
  need(d, 'qa.release')
  const p = pal(d, lpn)
  const r = text(reason, 'kết luận kiểm tra')
  if (!p.hold) fail(`${lpn} không bị tạm khóa.`)
  const fixed = p.defects.length > 0
  p.hold = null
  p.defects = []
  if (p.zone === 'QA_AREA') {
    p.zone = 'STAGING'
    const a = d.asns.find((k) => k.id === p.asnId)
    if (a?.status === 'DONE') { a.status = 'PUTAWAY'; a.closedAt = undefined }
  }
  write(d, 'RELEASE', `Mở khóa ${lpn}${fixed ? ' sau khi sang pallet đạt chuẩn' : ''}: ${r}`, { lpn, sku: p.sku, to: p.loc ?? 'STAGING', cases: p.cases })
  return { msg: p.zone === 'STAGING' ? `Đã mở khóa ${lpn}, chuyển về Staging chờ cất hàng.` : `Đã mở khóa ${lpn}.${isExpired(p) ? ' Pallet đã hết hạn nên vẫn bị khóa xuất.' : ''}` }
}
export function transferPallet(d: WmsState, lpn: string, to: string, reason = ''): OpOut {
  need(d, 'stock.transfer')
  guardFault(d, ['WCS_LOST'])
  const p = pal(d, lpn)
  if (!onRack(p)) fail(`${lpn} không nằm trên kệ.`)
  if (p.allocatedTo) fail(`${lpn} đang giữ cho ${p.allocatedTo}, không điều chuyển được.`)
  if (p.loc === to) fail('Ô đích trùng với ô hiện tại.')
  const err = checkTarget(d, to, p.weight)
  if (err) fail(err)
  const a = locOf(d, p.loc!)
  const b = locOf(d, to)
  const crane = byCrane(d)
  const sec = transferCycle(a, b, d.settings)
  p.loc = to
  write(d, 'TRANSFER', `Chuyển ${lpn} từ ${a.id} sang ${to}${reason.trim() ? `: ${reason.trim()}` : ''}${crane ? '' : ' bằng xe nâng (dự phòng)'}`, { lpn, sku: p.sku, from: a.id, to, pallets: 1, cases: p.cases, crane: crane ? sec : undefined })
  return { msg: `Đã chuyển ${lpn} sang ${to}.`, crane: crane ? { label: `Chuyển ${lpn}: ${a.id} → ${to}`, seconds: sec, legs: [{ ...pt(a), act: 'pick', sku: p.sku }, { ...pt(b), act: 'place', sku: p.sku }] } : undefined }
}
export function scrapPallet(d: WmsState, lpn: string, reason: string): OpOut {
  need(d, 'stock.scrap')
  const p = pal(d, lpn)
  const r = text(reason, 'lý do xuất hủy')
  if (!['RACK', 'STAGING', 'QA_AREA'].includes(p.zone)) fail(`${lpn} không còn trong khu lưu trữ.`)
  if (!isExpired(p) && !p.hold) fail(`${lpn} còn hạn và không bị khóa QA nên không được xuất hủy.`)
  if (p.allocatedTo) fail(`${lpn} đang giữ cho ${p.allocatedTo}.`)
  if (onRack(p)) guardFault(d, ['WCS_LOST'])
  const l = p.loc ? locOf(d, p.loc) : null
  const crane = byCrane(d) && l
  const sec = l ? singleCycle(l, d.settings) : 0
  write(d, 'SCRAP', `Xuất hủy ${lpn}: ${r}`, { lpn, sku: p.sku, from: p.loc ?? 'QA', to: 'HỦY', pallets: 1, cases: p.cases, crane: crane ? sec : undefined })
  p.zone = 'SCRAPPED'
  p.loc = null
  const a = d.asns.find((k) => k.id === p.asnId)
  if (a) finishAsn(d, a)
  return { msg: `Đã xuất hủy ${lpn}.`, crane: crane ? { label: `Lấy ${lpn} đi hủy`, seconds: sec, legs: [{ ...pt(crane), act: 'pick', sku: p.sku }, { ...home(crane.row), act: 'place', sku: p.sku }] } : undefined }
}

// ======================= XUẤT KHO =======================
export interface OrderInput { customerId: string; route: string; dockId: string; priority: DeliveryOrder['priority']; due: string; lines: DoLine[] }
export function createOrder(d: WmsState, x: OrderInput): OpOut {
  need(d, 'order.plan')
  if (!d.partners.some((p) => p.id === x.customerId && p.kind === 'CUSTOMER' && p.active)) fail('Cần chọn khách hàng đang hoạt động.')
  if (!d.docks.some((k) => k.id === x.dockId && k.kind === 'OUT' && k.active)) fail('Cần chọn cửa xuất đang hoạt động.')
  if (!x.due) fail('Cần nhập hạn giao.')
  const lines = mergeLines(d, x.lines)
  const id = `DO-${year()}-${code3(d.seq.order++)}`
  d.orders.push({ id, customerId: x.customerId, route: text(x.route, 'tuyến giao'), dockId: x.dockId, priority: x.priority, due: x.due, status: 'NEW', rule: d.settings.defaultRule, lines, picks: [], createdAt: nowIso() })
  write(d, 'ORDER', `Lập ${id} cho ${x.customerId}: ${lines.map((l) => `${l.qty} pallet ${l.sku}`).join(', ')}`, { ref: id })
  return { msg: `Đã lập đơn ${id}.`, id }
}
export function allocateOrder(d: WmsState, id: string, rule: Rule, manual: string[] = [], allowShort = false): OpOut {
  need(d, 'order.allocate')
  const o = orderOf(d, id)
  if (o.status !== 'NEW') fail(`${id} không ở trạng thái chờ cấp phát.`)
  let chosen: Pallet[] = []
  const shorts: string[] = []
  if (rule === 'MANUAL') {
    const list = [...new Set(manual)].map((x) => pal(d, x))
    for (const p of list) { const why = blockReason(p); if (why) fail(`Không cấp phát được ${p.lpn}: ${why}.`) }
    for (const l of o.lines) {
      const got = list.filter((p) => p.sku === l.sku)
      if (got.length > l.qty) fail(`Đã chọn ${got.length} pallet ${l.sku}, đơn chỉ cần ${l.qty}.`)
      if (got.length < l.qty) shorts.push(`${l.qty - got.length} pallet ${l.sku}`)
    }
    if (list.some((p) => !o.lines.some((l) => l.sku === p.sku))) fail('Có pallet không thuộc mặt hàng của đơn.')
    chosen = list
  } else {
    for (const r of planAllocation(d, o.lines, rule)) { chosen.push(...r.picks); if (r.short) shorts.push(`${r.short} pallet ${r.sku}`) }
  }
  if (!chosen.length) fail('Không có pallet khả dụng nào cho đơn này.')
  if (shorts.length && !allowShort) fail(`Thiếu ${shorts.join(', ')}. Xác nhận cấp phát thiếu để tiếp tục.`)
  o.rule = rule
  o.status = 'ALLOCATED'
  o.picks = chosen.map((p) => ({ lpn: p.lpn, sku: p.sku, loc: p.loc!, picked: false }))
  for (const p of chosen) {
    p.allocatedTo = id
    write(d, 'ALLOCATE', `Giữ ${p.lpn} tại ${p.loc} cho ${id} theo ${rule === 'MANUAL' ? 'chọn thủ công' : rule}`, { lpn: p.lpn, sku: p.sku, ref: id, from: p.loc!, pallets: 1, cases: p.cases })
  }
  if (shorts.length) write(d, 'ALLOCATE', `${id} cấp phát thiếu ${shorts.join(', ')}, phần thiếu chuyển đơn bổ sung khi xuất bến`, { ref: id })
  return { msg: `Đã giữ ${chosen.length} pallet cho ${id}.${shorts.length ? ` Thiếu ${shorts.join(', ')}.` : ''}` }
}
export function deallocateOrder(d: WmsState, id: string): OpOut {
  need(d, 'order.allocate')
  const o = orderOf(d, id)
  if (!['ALLOCATED', 'PICKING'].includes(o.status)) fail(`${id} không có pallet đang giữ.`)
  if (o.picks.some((k) => k.picked)) fail('Đã lấy pallet khỏi kệ. Hãy hủy đơn nếu muốn trả hàng về Staging.')
  o.picks.forEach((k) => { pal(d, k.lpn).allocatedTo = null })
  o.picks = []
  o.status = 'NEW'
  write(d, 'ALLOCATE', `Hủy cấp phát ${id}, trả pallet về khả dụng`, { ref: id })
  return { msg: `Đã hủy cấp phát ${id}.` }
}
export function cancelOrder(d: WmsState, id: string, reason: string): OpOut {
  need(d, 'order.plan')
  const o = orderOf(d, id)
  if (o.status === 'SHIPPED' || o.status === 'CANCELLED') fail(`${id} đã đóng.`)
  const r = text(reason, 'lý do hủy đơn')
  let back = 0
  o.picks.forEach((k) => {
    const p = pal(d, k.lpn)
    p.allocatedTo = null
    if (p.zone === 'OUTBOUND') {
      p.zone = 'STAGING'
      back++
      write(d, 'TRANSFER', `Trả ${p.lpn} từ khu xuất về Staging do hủy ${id}`, { lpn: p.lpn, sku: p.sku, ref: id, from: o.dockId, to: 'STAGING', cases: p.cases })
    }
  })
  o.picks = []
  o.status = 'CANCELLED'
  write(d, 'ORDER', `Hủy ${id}: ${r}`, { ref: id })
  return { msg: `Đã hủy ${id}.${back ? ` ${back} pallet trả về Staging, cần cất lại.` : ''}` }
}
export function startPicking(d: WmsState, id: string): OpOut {
  need(d, 'order.pick')
  const o = orderOf(d, id)
  if (o.status !== 'ALLOCATED') fail(`${id} chưa được cấp phát.`)
  o.picks = optimizeRoute(o.picks, new Map(d.locs.map((l) => [l.id, l])), d.settings)
  o.status = 'PICKING'
  write(d, 'PICK', `Bắt đầu lấy hàng ${id}: ${o.picks.length} pallet, xếp theo đường chạy cần cẩu`, { ref: id })
  return { msg: `Đã phát lệnh lấy hàng ${id}.` }
}
export function confirmPick(d: WmsState, id: string, scanned: string): OpOut {
  need(d, 'order.pick')
  guardFault(d, ['WCS_LOST'])
  const o = orderOf(d, id)
  if (o.status !== 'PICKING') fail(`${id} không ở bước lấy hàng.`)
  const lpn = scanned.trim().toUpperCase()
  const k = o.picks.find((x) => x.lpn === lpn) ?? fail(`${lpn || 'Mã trống'} không thuộc danh sách lấy của ${id}.`)
  if (k.picked) fail(`${lpn} đã được lấy trước đó.`)
  const p = pal(d, lpn)
  if (isExpired(p)) fail(`${lpn} đã hết hạn sau khi cấp phát. Hủy cấp phát rồi cấp phát lại.`)
  const l = locOf(d, p.loc!)
  const crane = byCrane(d)
  const sec = singleCycle(l, d.settings)
  k.picked = true
  k.pickedAt = nowIso()
  p.zone = 'OUTBOUND'
  p.loc = null
  write(d, 'PICK', `Lấy ${lpn} từ ${l.id} cho ${id}${crane ? '' : ' bằng xe nâng (dự phòng)'}`, { lpn, sku: p.sku, ref: id, from: l.id, to: o.dockId, pallets: 1, cases: p.cases, crane: crane ? sec : undefined })
  const all = o.picks.every((x) => x.picked)
  if (all) o.status = 'PACKING'
  return {
    msg: all ? `Đã lấy đủ hàng ${id}. Chuyển sang đóng gói & cân DWS.` : `Đã lấy ${lpn}. Còn ${o.picks.filter((x) => !x.picked).length} pallet.`,
    crane: crane ? { label: `Lấy ${lpn} tại ${l.id}`, seconds: sec, legs: [{ ...pt(l), act: 'pick', sku: p.sku }, { ...home(l.row), act: 'place', sku: p.sku }] } : undefined,
  }
}
/** Chu trình ghép đôi: cất một pallet và lấy một pallet trong cùng chuyến cần cẩu. */
export function dualCommand(d: WmsState, putLpn: string, locId: string, reason: string, orderId: string, pickLpn: string): OpOut {
  const pickLoc = locOf(d, pal(d, pickLpn).loc ?? fail(`${pickLpn} không nằm trên kệ.`))
  const putLoc = locOf(d, locId)
  const a = putaway(d, putLpn, locId, reason)
  const b = confirmPick(d, orderId, pickLpn)
  if (!a.crane || !b.crane) return { msg: `${a.msg} ${b.msg}` }
  const c = dualCycle(putLoc, pickLoc, d.settings)
  for (const [act2, lpn] of [['PUTAWAY', putLpn], ['PICK', pickLpn]] as const) {
    const e = d.log.find((x) => x.action === act2 && x.lpn === lpn)!
    e.crane = c.dual / 2
    e.detail += ' (chu trình ghép đôi)'
  }
  return {
    msg: `Đã cất ${putLpn} và lấy ${pickLpn} trong một chuyến, tiết kiệm ${fNum(c.pct, 1)}% thời gian cần cẩu.`,
    crane: { label: `Ghép đôi: cất ${putLpn}, lấy ${pickLpn}`, seconds: c.dual, legs: [a.crane.legs[0], a.crane.legs[1], b.crane.legs[0], b.crane.legs[1]] },
  }
}
export function weighPallet(d: WmsState, id: string, lpn: string, measured: number): OpOut {
  need(d, 'order.pack')
  guardFault(d, ['CHUTE_FULL', 'MOTOR_HOT'])
  const o = orderOf(d, id)
  if (o.status !== 'PACKING') fail(`${id} không ở bước cân đo DWS.`)
  const k = o.picks.find((x) => x.lpn === lpn) ?? fail(`${lpn} không thuộc ${id}.`)
  if (!(measured > 0)) fail('Khối lượng cân phải lớn hơn 0.')
  const p = pal(d, lpn)
  const diff = ((measured - p.weight) / p.weight) * 100
  k.measured = measured
  k.measureOk = Math.abs(diff) <= d.settings.dwsTolerance
  const line = `${lpn}: ${fKg(measured)} so với ${fKg(p.weight)} (${diff >= 0 ? '+' : ''}${fNum(diff, 1)}%)`
  write(d, 'PACK', `DWS ${k.measureOk ? 'đạt' : 'lệch khối lượng'} ${line}`, { lpn, sku: p.sku, ref: id, cases: p.cases })
  if (!o.waybill && o.picks.every((x) => x.measureOk)) {
    o.waybill = `VD${today().replace(/-/g, '')}${String(d.seq.waybill++).padStart(3, '0')}`
    write(d, 'PACK', `In vận đơn ${o.waybill} cho ${id}`, { ref: id })
  }
  if (!k.measureOk) return { msg: `Lệch khối lượng ${line}, vượt dung sai ±${fNum(d.settings.dwsTolerance, 1)}%. Kiểm lại số thùng rồi cân lại.`, warn: 'dws' }
  return { msg: `Cân đạt ${line}.` }
}
export function shipOrder(d: WmsState, id: string, truck: string): OpOut {
  need(d, 'order.ship')
  const o = orderOf(d, id)
  if (o.status !== 'PACKING') fail(`${id} chưa đóng gói xong.`)
  if (!o.picks.every((k) => k.measureOk)) fail('Còn pallet chưa cân đạt DWS.')
  o.truck = text(truck, 'biển số xe')
  o.shippedAt = nowIso()
  o.status = 'SHIPPED'
  for (const k of o.picks) {
    const p = pal(d, k.lpn)
    if (p.zone !== 'OUTBOUND' || p.allocatedTo !== id) fail(`${k.lpn} không ở khu xuất của ${id}.`)
    p.zone = 'SHIPPED'
    p.allocatedTo = null
    write(d, 'SHIP', `Xuất bến ${k.lpn} theo ${id}, xe ${o.truck}`, { lpn: k.lpn, sku: k.sku, ref: id, from: o.dockId, to: o.customerId, pallets: 1, cases: p.cases })
  }
  const rest = o.lines.map((l) => ({ sku: l.sku, qty: l.qty - o.picks.filter((k) => k.sku === l.sku).length })).filter((l) => l.qty > 0)
  let extra = ''
  if (rest.length) {
    const bid = `DO-${year()}-${code3(d.seq.order++)}`
    d.orders.push({ id: bid, customerId: o.customerId, route: o.route, dockId: o.dockId, priority: o.priority, due: o.due, status: 'NEW', rule: d.settings.defaultRule, lines: rest, picks: [], createdAt: nowIso(), backorderOf: id })
    o.backorderId = bid
    write(d, 'ORDER', `Tạo đơn bổ sung ${bid} cho phần thiếu của ${id}`, { ref: bid })
    extra = ` Đã tạo đơn bổ sung ${bid}.`
  }
  return { msg: `${id} đã xuất bến trên xe ${o.truck}.${extra}` }
}

// ======================= KIỂM KÊ =======================
export function createCount(d: WmsState, x: { row: string | 'ALL'; abc: Abc | 'ALL'; blind: boolean }): OpOut {
  need(d, 'count.do')
  const id = `CC-${year()}-${String(d.seq.count++).padStart(2, '0')}`
  const scope = `${x.row === 'ALL' ? 'Toàn kho' : `Dãy ${x.row}`} – ${x.abc === 'ALL' ? 'mọi nhóm' : `nhóm ${x.abc}`}`
  d.counts.unshift({ id, scope, row: x.row, abc: x.abc, blind: x.blind, status: 'DRAFT', lines: [], createdAt: nowIso(), createdBy: ROLE[d.role].user })
  write(d, 'COUNT', `Lập ${id}: ${scope}${x.blind ? ', kiểm đếm mù' : ''}`, { ref: id })
  return { msg: `Đã lập phiếu ${id}.`, id }
}
const countOf = (d: WmsState, id: string) => d.counts.find((c) => c.id === id) ?? fail(`Không tìm thấy phiếu ${id}.`)
export function setBlind(d: WmsState, id: string, blind: boolean): OpOut {
  need(d, 'count.do')
  const c = countOf(d, id)
  if (c.status !== 'DRAFT') fail('Chỉ đổi chế độ đếm mù khi phiếu còn là nháp.')
  c.blind = blind
  return { msg: blind ? 'Đã bật kiểm đếm mù.' : 'Đã tắt kiểm đếm mù.' }
}
export function startCount(d: WmsState, id: string): OpOut {
  need(d, 'count.do')
  const c = countOf(d, id)
  if (c.status !== 'DRAFT') fail(`${id} đã bắt đầu.`)
  const abc = new Map(d.skus.map((s) => [s.code, s.abc]))
  c.lines = d.pallets
    .filter((p) => onRack(p) && !p.allocatedTo && (c.row === 'ALL' || p.loc!.startsWith(`${c.row}-`)) && (c.abc === 'ALL' || abc.get(p.sku) === c.abc))
    .sort((a, b) => a.loc!.localeCompare(b.loc!))
    .map<CountLine>((p) => ({ lpn: p.lpn, loc: p.loc!, sku: p.sku, system: p.cases, counted: null }))
  if (!c.lines.length) fail('Không có pallet nào trong phạm vi kiểm kê.')
  c.status = 'COUNTING'
  write(d, 'COUNT', `Bắt đầu ${id}: ${c.lines.length} pallet`, { ref: id })
  return { msg: `Bắt đầu đếm ${c.lines.length} pallet.` }
}
export function enterCount(d: WmsState, id: string, lpn: string, value: number | null, note?: string): OpOut {
  need(d, 'count.do')
  const c = countOf(d, id)
  if (c.status !== 'COUNTING' && c.status !== 'REJECTED') fail(`${id} không ở bước đếm.`)
  const l = c.lines.find((x) => x.lpn === lpn) ?? fail(`${lpn} không thuộc ${id}.`)
  if (value !== null && (!Number.isInteger(value) || value < 0 || value > 500)) fail('Số thực đếm phải là số nguyên từ 0 đến 500.')
  l.counted = value
  if (note !== undefined) l.note = note
  return { msg: `Đã ghi ${lpn}.` }
}
export function submitCount(d: WmsState, id: string): OpOut {
  need(d, 'count.do')
  const c = countOf(d, id)
  if (c.status !== 'COUNTING' && c.status !== 'REJECTED') fail(`${id} không ở bước đếm.`)
  const left = c.lines.filter((l) => l.counted === null).length
  if (left) fail(`Còn ${left} pallet chưa đếm.`)
  c.status = 'REVIEW'
  const diff = c.lines.filter((l) => l.counted !== l.system).length
  write(d, 'COUNT', `Gửi duyệt ${id}: ${diff} pallet chênh lệch`, { ref: id })
  return { msg: `Đã gửi ${id} chờ Quản lý kho duyệt.` }
}
export function rejectCount(d: WmsState, id: string, reason: string): OpOut {
  need(d, 'count.approve')
  const c = countOf(d, id)
  if (c.status !== 'REVIEW') fail(`${id} chưa gửi duyệt.`)
  const r = text(reason, 'lý do trả lại')
  c.status = 'REJECTED'
  c.lines.forEach((l) => { if (l.counted !== l.system) l.counted = null })
  write(d, 'COUNT', `Trả lại ${id} để đếm lại các dòng lệch: ${r}`, { ref: id })
  return { msg: `Đã trả ${id} để đếm lại các dòng lệch.` }
}
export function approveCount(d: WmsState, id: string): OpOut {
  need(d, 'count.approve')
  const c = countOf(d, id)
  if (c.status !== 'REVIEW') fail(`${id} chưa gửi duyệt.`)
  let n = 0
  for (const l of c.lines) {
    if (l.counted === null || l.counted === l.system) continue
    const p = pal(d, l.lpn)
    if (!onRack(p)) { l.note = `${l.note ? `${l.note}. ` : ''}Pallet đã rời kệ sau khi đếm, không điều chỉnh`; continue }
    if (l.counted === 0 && p.allocatedTo) fail(`${p.lpn} đang giữ cho ${p.allocatedTo}. Hủy cấp phát trước khi duyệt số đếm bằng 0.`)
    const delta = l.counted - p.cases
    if (!delta) continue
    const perCase = p.weight / Math.max(p.cases, 1)
    const from = p.loc!
    const before = p.cases
    p.cases = l.counted
    p.weight = Math.max(0, Math.round(p.weight + delta * perCase))
    if (p.cases === 0) { p.zone = 'LOST'; p.loc = null }
    n++
    write(d, 'ADJUST', `Duyệt ${id}: ${p.lpn} từ ${before} thành ${p.cases} thùng`, { lpn: p.lpn, sku: p.sku, ref: id, from, cases: delta })
  }
  c.status = 'APPROVED'
  c.approvedAt = nowIso()
  c.approvedBy = ROLE[d.role].user
  write(d, 'COUNT', `Duyệt ${id}: điều chỉnh ${n} pallet`, { ref: id })
  return { msg: `Đã duyệt ${id}, điều chỉnh ${n} pallet.` }
}

// ======================= DANH MỤC =======================
export function saveSku(d: WmsState, x: Sku, isNew: boolean): OpOut {
  need(d, 'master.edit')
  const code = x.code.trim().toUpperCase()
  if (!/^[A-Z0-9]{2,8}$/.test(code)) fail('Mã SKU gồm 2–8 chữ cái không dấu hoặc số.')
  text(x.name, 'tên mặt hàng')
  if (![x.casesPerPallet, x.palletWeight].every((n) => n > 0) || x.minPallets < 0 || x.caseValue < 0) fail('Quy cách, khối lượng phải lớn hơn 0; tồn tối thiểu và giá trị không được âm.')
  if (!Number.isInteger(x.casesPerPallet) || !Number.isInteger(x.minPallets)) fail('Số thùng/pallet và tồn tối thiểu phải là số nguyên.')
  const i = d.skus.findIndex((s) => s.code === code)
  if (isNew && i >= 0) fail(`Mã ${code} đã tồn tại.`)
  if (isNew) d.skus.push({ ...x, code })
  else if (i >= 0) d.skus[i] = { ...x, code }
  else fail(`Không tìm thấy ${code}.`)
  write(d, 'CONFIG', `${isNew ? 'Thêm' : 'Sửa'} mặt hàng ${code} – ${x.name}`, { sku: code })
  return { msg: `Đã lưu mặt hàng ${code}.` }
}
export function toggleSku(d: WmsState, code: string): OpOut {
  need(d, 'master.edit')
  const s = skuOf(d, code)
  s.active = !s.active
  write(d, 'CONFIG', `${s.active ? 'Mở lại' : 'Ngừng'} mặt hàng ${code}`, { sku: code })
  return { msg: s.active ? `Đã mở lại ${code}.` : `Đã ngừng ${code}. Mặt hàng không còn xuất hiện khi lập phiếu mới.` }
}
export function deleteSku(d: WmsState, code: string): OpOut {
  need(d, 'master.edit')
  const used = d.pallets.some((p) => p.sku === code) || d.asns.some((a) => a.lines.some((l) => l.sku === code)) || d.orders.some((o) => o.lines.some((l) => l.sku === code))
  if (used) fail(`${code} đã có pallet hoặc chứng từ nên không xóa được. Hãy chọn Ngừng hoạt động.`)
  d.skus = d.skus.filter((s) => s.code !== code)
  write(d, 'CONFIG', `Xóa mặt hàng ${code}`, { sku: code })
  return { msg: `Đã xóa ${code}.` }
}
export function saveLoc(d: WmsState, id: string, maxWeight: number): OpOut {
  need(d, 'master.edit')
  const l = locOf(d, id)
  const p = d.pallets.find((x) => onRack(x) && x.loc === id)
  if (!(maxWeight >= 100 && maxWeight <= 3000)) fail('Tải trọng ô phải từ 100 đến 3.000 kg.')
  if (p && p.weight > maxWeight) fail(`Ô đang chứa ${p.lpn} nặng ${fKg(p.weight)}, không hạ tải trọng xuống ${fKg(maxWeight)} được.`)
  const old = l.maxWeight
  l.maxWeight = maxWeight
  write(d, 'CONFIG', `Đổi tải trọng ô ${id} từ ${fKg(old)} thành ${fKg(maxWeight)}`, { to: id })
  return { msg: `Đã lưu ô ${id}.` }
}
export function toggleMaintenance(d: WmsState, id: string, note = ''): OpOut {
  need(d, 'loc.maintenance')
  const l = locOf(d, id)
  if (!l.maintenance && d.pallets.some((p) => onRack(p) && p.loc === id)) fail(`Ô ${id} đang có hàng. Điều chuyển pallet trước khi khóa bảo trì.`)
  l.maintenance = !l.maintenance
  l.note = l.maintenance ? note.trim() || 'Kiểm tra định kỳ' : undefined
  write(d, 'CONFIG', l.maintenance ? `Khóa bảo trì ô ${id}: ${l.note}` : `Mở lại ô ${id} sau bảo trì`, { to: id })
  return { msg: l.maintenance ? `Đã khóa bảo trì ô ${id}.` : `Ô ${id} hoạt động trở lại.` }
}
export function addRow(d: WmsState): OpOut {
  need(d, 'master.edit')
  const rows = [...new Set(d.locs.map((l) => l.row))].sort()
  if (rows.length >= 6) fail('Bản mô phỏng hỗ trợ tối đa 6 dãy.')
  const row = String.fromCharCode(rows[rows.length - 1].charCodeAt(0) + 1)
  d.locs.push(...makeRow(row))
  write(d, 'CONFIG', `Thêm dãy ${row} gồm 60 ô`, { to: row })
  return { msg: `Đã thêm dãy ${row} gồm 60 ô.`, id: row }
}
export function removeRow(d: WmsState, row: string): OpOut {
  need(d, 'master.edit')
  if (row === 'A' || row === 'B') fail('Dãy A và dãy B là khung kho mặc định, không xóa được.')
  if (d.pallets.some((p) => onRack(p) && p.loc!.startsWith(`${row}-`))) fail(`Dãy ${row} còn hàng.`)
  d.locs = d.locs.filter((l) => l.row !== row)
  write(d, 'CONFIG', `Gỡ dãy ${row}`, { from: row })
  return { msg: `Đã gỡ dãy ${row}.` }
}
export function savePartner(d: WmsState, x: Partner, isNew: boolean): OpOut {
  need(d, 'master.edit')
  text(x.name, 'tên đối tác')
  if (isNew) {
    const pre = x.kind === 'SUPPLIER' ? 'NCC' : 'KH'
    const n = Math.max(0, ...d.partners.filter((p) => p.kind === x.kind).map((p) => Number(p.id.split('-')[1]))) + 1
    x = { ...x, id: `${pre}-${String(n).padStart(2, '0')}` }
    d.partners.push(x)
  } else d.partners = d.partners.map((p) => (p.id === x.id ? x : p))
  write(d, 'CONFIG', `${isNew ? 'Thêm' : 'Sửa'} đối tác ${x.id} – ${x.name}`)
  return { msg: `Đã lưu ${x.id}.` }
}
export function togglePartner(d: WmsState, id: string): OpOut {
  need(d, 'master.edit')
  const p = d.partners.find((x) => x.id === id) ?? fail('Không tìm thấy đối tác.')
  p.active = !p.active
  write(d, 'CONFIG', `${p.active ? 'Mở lại' : 'Ngừng'} đối tác ${id}`)
  return { msg: p.active ? `Đã mở lại ${id}.` : `Đã ngừng ${id}.` }
}
export function saveDock(d: WmsState, x: Dock, isNew: boolean): OpOut {
  need(d, 'master.edit')
  text(x.name, 'tên cửa')
  if (isNew) {
    const pre = x.kind
    const n = Math.max(0, ...d.docks.filter((k) => k.kind === x.kind).map((k) => Number(k.id.split('-')[1]))) + 1
    x = { ...x, id: `${pre}-${n}` }
    d.docks.push(x)
  } else d.docks = d.docks.map((k) => (k.id === x.id ? x : k))
  write(d, 'CONFIG', `${isNew ? 'Thêm' : 'Sửa'} cửa kho ${x.id}`)
  return { msg: `Đã lưu cửa ${x.id}.` }
}
export function toggleDock(d: WmsState, id: string): OpOut {
  need(d, 'master.edit')
  const k = d.docks.find((x) => x.id === id) ?? fail('Không tìm thấy cửa kho.')
  const busy = k.active && (d.asns.some((a) => a.dockId === id && ['PLANNED', 'RECEIVING'].includes(a.status)) || d.orders.some((o) => o.dockId === id && !['SHIPPED', 'CANCELLED'].includes(o.status)))
  if (busy) fail(`Cửa ${id} còn phiếu đang mở.`)
  k.active = !k.active
  write(d, 'CONFIG', `${k.active ? 'Mở lại' : 'Ngừng'} cửa ${id}`)
  return { msg: k.active ? `Đã mở lại cửa ${id}.` : `Đã ngừng cửa ${id}.` }
}
export function saveSettings(d: WmsState, x: Partial<Settings>): OpOut {
  need(d, 'master.edit')
  const s = { ...d.settings, ...x }
  for (const k of ['bayWidth', 'levelHeight', 'vx', 'vy'] as const) if (!(s[k] > 0)) fail('Kích thước và tốc độ cần cẩu phải lớn hơn 0.')
  if (s.handling < 0 || s.nearDays < 1 || !Number.isInteger(s.nearDays)) fail('Thời gian gắp/đặt không âm; ngưỡng cận hạn là số ngày nguyên từ 1.')
  if (s.tempMin >= s.tempMax) fail('Nhiệt độ tối thiểu phải thấp hơn tối đa.')
  if (Object.values(s).some((v) => typeof v === 'number' && Number.isNaN(v))) fail('Có tham số chưa phải là số.')
  d.settings = s
  write(d, 'CONFIG', `Cập nhật tham số hệ thống: ${Object.keys(x).join(', ')}`)
  return { msg: 'Đã lưu tham số hệ thống.' }
}
export function setSimSpeed(d: WmsState, v: number): OpOut {
  d.settings.simSpeed = v
  return { msg: `Tốc độ mô phỏng ${v}×.` }
}

// ======================= SỰ CỐ =======================
export function injectFault(d: WmsState, type: FaultType): OpOut {
  need(d, 'fault.manage')
  if (openFault(d, type)) fail(`${FAULT[type].name} đang mở.`)
  const id = `BT-${year()}-${code3(d.seq.fault++)}`
  const f: Fault = { id, type, openedAt: nowIso(), steps: FAULT[type].steps.map(() => false) }
  d.faults.unshift(f)
  write(d, 'FAULT', `${FAULT[type].name}: tạo phiếu kiểm tra ${id}, ${FAULT[type].effect.toLowerCase()}`, { ref: id, from: FAULT[type].device })
  return { msg: `Đã ghi nhận sự cố, tạo phiếu ${id}.`, id, warn: 'fault' }
}
export function toggleFaultStep(d: WmsState, id: string, i: number): OpOut {
  need(d, 'fault.manage')
  const f = d.faults.find((x) => x.id === id && !x.closedAt) ?? fail('Phiếu đã đóng.')
  f.steps[i] = !f.steps[i]
  return { msg: `Đã cập nhật ${id}.` }
}
export function closeFault(d: WmsState, id: string, resolution: string): OpOut {
  need(d, 'fault.manage')
  const f = d.faults.find((x) => x.id === id && !x.closedAt) ?? fail('Phiếu đã đóng.')
  if (!f.steps.every(Boolean)) fail('Cần làm xong mọi bước kiểm tra trước khi đóng sự cố.')
  f.resolution = text(resolution, 'kết quả xử lý')
  f.closedAt = nowIso()
  write(d, 'FAULT', `Đóng ${id} – ${FAULT[f.type].name}: ${f.resolution}`, { ref: id })
  if (d.settings.manualMode && !d.faults.some((x) => !x.closedAt)) {
    d.settings.manualMode = false
    write(d, 'FAULT', 'Tắt chế độ dự phòng thủ công, mọi sự cố đã đóng', { ref: id })
  }
  return { msg: `Đã đóng ${id}.` }
}
export function setManualMode(d: WmsState, on: boolean): OpOut {
  need(d, 'fault.manage')
  if (on && !d.faults.some((f) => !f.closedAt)) fail('Chỉ bật chế độ dự phòng khi có sự cố đang mở.')
  d.settings.manualMode = on
  write(d, 'FAULT', on ? 'Bật chế độ dự phòng thủ công' : 'Tắt chế độ dự phòng thủ công')
  return { msg: on ? 'Đã bật chế độ dự phòng thủ công.' : 'Đã tắt chế độ dự phòng thủ công.' }
}
export function setRole(d: WmsState, role: Role): OpOut {
  d.role = role
  return { msg: `Đang thao tác với vai trò ${ROLE[role].name}.` }
}

// ======================= BẤT BIẾN =======================
/** Chạy sau mọi thao tác. Nếu vi phạm thì thao tác bị hủy toàn bộ. */
export function checkInvariants(d: WmsState): string | null {
  const seen = new Map<string, string>()
  const lpns = new Set<string>()
  const locs = new Map(d.locs.map((l) => [l.id, l]))
  for (const p of d.pallets) {
    if (lpns.has(p.lpn)) return `Trùng mã ${p.lpn}`
    lpns.add(p.lpn)
    if (p.cases < 0) return `${p.lpn} tồn âm`
    if ((p.zone === 'RACK') !== (p.loc !== null)) return `${p.lpn} sai vị trí`
    if (p.loc) {
      const l = locs.get(p.loc)
      if (!l) return `${p.lpn} nằm ở ô không tồn tại ${p.loc}`
      if (seen.has(p.loc)) return `Ô ${p.loc} chứa cả ${seen.get(p.loc)} và ${p.lpn}`
      seen.set(p.loc, p.lpn)
      if (l.maintenance) return `${p.lpn} nằm ở ô bảo trì ${p.loc}`
      if (p.weight > l.maxWeight) return `${p.lpn} vượt tải ô ${p.loc}`
    }
    if (p.allocatedTo && p.hold) return `${p.lpn} vừa cấp phát vừa khóa QA`
  }
  const held = new Map<string, string>()
  const byLpn = new Map(d.pallets.map((p) => [p.lpn, p]))
  for (const o of d.orders) {
    if (['SHIPPED', 'CANCELLED', 'NEW'].includes(o.status)) continue
    for (const k of o.picks) {
      if (held.has(k.lpn)) return `${k.lpn} bị cấp phát cho ${held.get(k.lpn)} và ${o.id}`
      held.set(k.lpn, o.id)
      if (byLpn.get(k.lpn)?.allocatedTo !== o.id) return `${k.lpn} không khớp với ${o.id}`
    }
  }
  for (const p of d.pallets) if (p.allocatedTo && held.get(p.lpn) !== p.allocatedTo) return `${p.lpn} giữ cho đơn không hợp lệ ${p.allocatedTo}`
  return null
}

export type Result = { ok: true; out: OpOut; state: WmsState } | { ok: false; msg: string }
export function run(state: WmsState, fn: (d: WmsState) => OpOut): Result {
  const d = structuredClone(state)
  try {
    const out = fn(d)
    const bad = checkInvariants(d)
    if (bad) return { ok: false, msg: `Hệ thống chặn thao tác để bảo vệ tồn kho: ${bad}.` }
    return { ok: true, out, state: d }
  } catch (e) {
    if (e instanceof WmsError) return { ok: false, msg: e.message }
    throw e
  }
}
