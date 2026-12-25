import type { Asn, CycleCount, DeliveryOrder, Loc, LogAction, LogEntry, Pallet, PalletSize, Role, Settings, Sku, WmsState } from '../types'
import { addDays, isoDateTime } from './format'
import { singleCycle } from './crane'
import { planAllocation, suggestPutaway } from './rules'
import { ROLE } from './labels'

export const STATE_VERSION = 1

export const DEFAULT_SETTINGS: Settings = {
  defaultRule: 'FEFO', nearDays: 30,
  bayWidth: 1.4, levelHeight: 1.8, vx: 2, vy: 0.6, handling: 2.5,
  tempMin: 15, tempMax: 30, humMax: 75, motorTempMax: 75, motorAmpMax: 14, batteryMin: 20,
  dwsTolerance: 2, simSpeed: 4, csvSep: ',', manualMode: false,
}

/** Tầng thấp chịu tải lớn hơn: tầng 1–2 1.200 kg, tầng 3–4 1.000 kg, tầng 5–6 800 kg. */
const maxWeightOf = (level: number) => (level <= 2 ? 1200 : level <= 4 ? 1000 : 800)
export function makeRow(row: string): Loc[] {
  const out: Loc[] = []
  for (let bay = 1; bay <= 10; bay++)
    for (let level = 1; level <= 6; level++)
      out.push({ id: `${row}-${String(bay).padStart(2, '0')}-${level}`, row, bay, level, maxWeight: maxWeightOf(level), width: 1400, depth: 1300, height: 1800, maintenance: false })
  return out
}

export const SEED_SKUS: Sku[] = [
  { code: 'CAM', name: 'Nước ép cam 1 L', abc: 'A', unit: 'Thùng 12 hộp', casesPerPallet: 60, palletWeight: 740, minPallets: 12, caseValue: 420000, active: true },
  { code: 'DAU', name: 'Sữa dâu tiệt trùng 1 L', abc: 'A', unit: 'Thùng 12 hộp', casesPerPallet: 60, palletWeight: 750, minPallets: 8, caseValue: 390000, active: true },
  { code: 'TRA', name: 'Trà xanh không đường 500 ml', abc: 'B', unit: 'Thùng 12 chai', casesPerPallet: 80, palletWeight: 520, minPallets: 8, caseValue: 110000, active: true },
  { code: 'CAF', name: 'Cà phê đóng lon 240 ml', abc: 'B', unit: 'Thùng 24 lon', casesPerPallet: 90, palletWeight: 580, minPallets: 6, caseValue: 210000, active: true },
  { code: 'NUO', name: 'Nước tinh khiết 500 ml', abc: 'C', unit: 'Thùng 24 chai', casesPerPallet: 70, palletWeight: 860, minPallets: 6, caseValue: 85000, active: true },
]

/** Bộ sinh số giả ngẫu nhiên cố định, để dữ liệu mẫu giống nhau trên mọi máy. */
function rng(seed: number) {
  let x = seed
  return () => { x = (x * 48271) % 2147483647; return x / 2147483647 }
}

type Kind = 'OK' | 'NEAR' | 'EXPIRED' | 'HOLD'
const MIX: Record<string, Partial<Record<Kind, number>>> = {
  CAM: { OK: 15, NEAR: 3, EXPIRED: 1, HOLD: 1 },
  DAU: { OK: 11, NEAR: 2, EXPIRED: 1, HOLD: 1 },
  TRA: { OK: 13, NEAR: 1, EXPIRED: 1 },
  CAF: { OK: 4, NEAR: 1 },
  NUO: { OK: 10, EXPIRED: 1 },
}

export function createSeed(): WmsState {
  const rand = rng(20261)
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]
  const settings = { ...DEFAULT_SETTINGS }
  const locs = [...makeRow('A'), ...makeRow('B')]
  for (const [id, note] of [['A-06-5', 'Thay thanh ngang bị cong'], ['B-03-3', 'Hiệu chỉnh cảm biến vị trí ô']] as const) {
    const l = locs.find((x) => x.id === id)!
    l.maintenance = true
    l.note = note
  }
  const skus = SEED_SKUS.map((s) => ({ ...s }))
  const skuOf = (c: string) => skus.find((s) => s.code === c)!
  const sizes: PalletSize[] = ['1200×1000', '1200×1000', '1200×800', '1100×1100']
  const now = new Date()
  const ago = (min: number) => isoDateTime(new Date(now.getTime() - min * 60000))
  const at = (day: string, h = int(7, 16), m = int(0, 59)) => `${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}`

  const log: LogEntry[] = []
  const add = (time: string, action: LogAction, role: Role, detail: string, x: Partial<LogEntry> = {}) =>
    log.push({ id: 0, at: time, action, role, user: ROLE[role].user, detail, ...x })

  // ---------- 66 pallet trên kệ ----------
  const raw: { sku: string; kind: Kind; age: number; exp: number }[] = []
  for (const [sku, mix] of Object.entries(MIX))
    for (const [k, n] of Object.entries(mix))
      for (let i = 0; i < n!; i++) {
        const kind = k as Kind
        const age = kind === 'EXPIRED' ? int(60, 80) : kind === 'NEAR' ? int(30, 58) : kind === 'HOLD' ? int(4, 9) : rand() < 0.72 ? int(1, 13) : int(14, 55)
        const exp = kind === 'EXPIRED' ? -int(3, 25) : kind === 'NEAR' ? int(4, 28) : int(38, 260)
        raw.push({ sku, kind, age, exp })
      }
  raw.sort((a, b) => b.age - a.age)
  const pallets: Pallet[] = []
  const holdReasons = ['Màng co bị rách ở góc, chờ quấn lại', 'Chờ kết quả kiểm mẫu cảm quan của lô']
  raw.forEach((r, i) => {
    const sku = skuOf(r.sku)
    const lpn = `PL-${String(i + 1).padStart(5, '0')}`
    const weight = sku.palletWeight + int(-6, 8)
    const spot = suggestPutaway({ pallets, locs, settings }, { sku: r.sku, weight }, sku).best!
    const received = addDays(-r.age)
    const p: Pallet = {
      lpn, sku: r.sku, cases: sku.casesPerPallet, weight, size: pick(sizes),
      lot: `${r.sku}-${addDays(-r.age - 6).slice(2).replace(/-/g, '')}`,
      mfg: addDays(-r.age - int(4, 12)), received, exp: addDays(r.exp),
      zone: 'RACK', loc: spot.loc.id, hold: null, allocatedTo: null, defects: [],
    }
    const t = at(received, int(7, 14))
    add(t, 'GRN', 'STOREKEEPER', `Nhận ${lpn}: ${p.cases} thùng ${sku.name}, lô ${p.lot}`, { lpn, sku: p.sku, to: 'STAGING', pallets: 1, cases: p.cases })
    add(`${received}T${String(int(15, 17)).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}:00`, 'PUTAWAY', 'STOREKEEPER', `Cất ${lpn} vào ${p.loc} theo gợi ý`, { lpn, sku: p.sku, from: 'STAGING', to: p.loc!, pallets: 1, cases: p.cases, crane: singleCycle(spot.loc, settings) })
    if (r.kind === 'HOLD') {
      const reason = holdReasons.shift()!
      const ht = at(addDays(-2), 10)
      p.hold = { reason, by: ROLE.QA.user, at: ht }
      add(ht, 'HOLD', 'QA', `Tạm khóa ${lpn}: ${reason}`, { lpn, sku: p.sku, from: p.loc!, cases: p.cases })
    }
    pallets.push(p)
  })

  // ---------- Đối tác, cửa kho ----------
  const partners: WmsState['partners'] = [
    { id: 'NCC-01', kind: 'SUPPLIER', name: 'Nhà máy Nước giải khát Bình Minh', address: 'KCN Sóng Thần, Bình Dương', phone: '0274 000 0101', active: true },
    { id: 'NCC-02', kind: 'SUPPLIER', name: 'Nhà máy Sữa Cao Nguyên', address: 'KCN Lộc Sơn, Lâm Đồng', phone: '0263 000 0102', active: true },
    { id: 'NCC-03', kind: 'SUPPLIER', name: 'Công ty Đồ uống Trà Việt', address: 'KCN Phú Bài, Huế', phone: '0234 000 0103', active: true },
    { id: 'KH-01', kind: 'CUSTOMER', name: 'Siêu thị Thành Phố – kho Thủ Đức', address: 'Đường số 7, TP. Thủ Đức, TP.HCM', phone: '028 0000 0201', active: true },
    { id: 'KH-02', kind: 'CUSTOMER', name: 'Chuỗi cửa hàng Tiện Lợi 24', address: 'Quận 12, TP.HCM', phone: '028 0000 0202', active: true },
    { id: 'KH-03', kind: 'CUSTOMER', name: 'Nhà phân phối Miền Tây', address: 'Quận Cái Răng, Cần Thơ', phone: '0292 000 0203', active: true },
    { id: 'KH-04', kind: 'CUSTOMER', name: 'Đại lý Đồng Nai', address: 'TP. Biên Hòa, Đồng Nai', phone: '0251 000 0204', active: true },
  ]
  const docks: WmsState['docks'] = [
    ...[1, 2, 3].map((n) => ({ id: `IN-${n}`, kind: 'IN' as const, name: `Cửa nhập ${n} (Inbound Dock ${n})`, active: true })),
    ...[1, 2, 3].map((n) => ({ id: `OUT-${n}`, kind: 'OUT' as const, name: `Cửa xuất ${n} (Outbound Dock ${n})`, active: true })),
  ]
  const routes: Record<string, string> = { 'KH-01': 'HCM – Thủ Đức', 'KH-02': 'HCM – Quận 12', 'KH-03': 'HCM – Cần Thơ', 'KH-04': 'HCM – Biên Hòa' }

  // ---------- Đơn đã xuất trong 13 ngày qua (LPN thuộc dải số cũ PL-09xxx) ----------
  const orders: DeliveryOrder[] = []
  let old = 9901
  for (let d = 13; d >= 1; d--) {
    const id = `DO-2026-${String(101 - d).padStart(3, '0')}`
    const day = addDays(-d)
    const customerId = `KH-0${(d % 4) + 1}`
    const truck = `51C-${int(100, 999)}.${int(10, 99)}`
    const mix = d % 3 === 0 ? ['CAM', 'CAM', 'DAU', 'TRA'] : d % 3 === 1 ? ['CAM', 'DAU', 'CAF'] : ['CAM', 'DAU', 'NUO', 'TRA', 'CAM']
    const shortSku = d === 6 ? 'CAF' : null
    const lines = [...new Set(mix)].map((sku) => ({ sku, qty: mix.filter((x) => x === sku).length }))
    if (shortSku) lines.push({ sku: shortSku, qty: 1 })
    const o: DeliveryOrder = {
      id, customerId, route: routes[customerId], dockId: `OUT-${(d % 3) + 1}`, priority: d % 5 === 0 ? 'URGENT' : 'NORMAL', due: `${day}T17:00:00`,
      status: 'SHIPPED', rule: 'FEFO', lines, picks: [], waybill: `VD${addDays(-d).replace(/-/g, '')}${String(100 + d)}`, truck, createdAt: at(addDays(-d - 1), 9), shippedAt: `${day}T16:${String(int(10, 50))}:00`,
    }
    mix.forEach((code, i) => {
      const sku = skuOf(code)
      const lpn = `PL-${String(old++).padStart(5, '0')}`
      const inAge = d + int(16, 40)
      const oldLoc = `${pick(['A', 'B'])}-${String(sku.abc === 'A' ? int(1, 4) : sku.abc === 'B' ? int(4, 7) : int(7, 10)).padStart(2, '0')}-${int(1, 4)}`
      const l = locs.find((x) => x.id === oldLoc)!
      const p: Pallet = {
        lpn, sku: code, cases: sku.casesPerPallet, weight: sku.palletWeight + int(-6, 8), size: pick(sizes), lot: `${code}-${addDays(-inAge - 5).slice(2).replace(/-/g, '')}`,
        mfg: addDays(-inAge - 5), received: addDays(-inAge), exp: addDays(int(40, 200)), zone: 'SHIPPED', loc: null, hold: null, allocatedTo: null, defects: [],
      }
      const crane = singleCycle(l, settings)
      add(at(p.received, 9), 'GRN', 'STOREKEEPER', `Nhận ${lpn}: ${p.cases} thùng ${sku.name}, lô ${p.lot}`, { lpn, sku: code, to: 'STAGING', pallets: 1, cases: p.cases })
      add(at(p.received, 15), 'PUTAWAY', 'STOREKEEPER', `Cất ${lpn} vào ${l.id} theo gợi ý`, { lpn, sku: code, from: 'STAGING', to: l.id, pallets: 1, cases: p.cases, crane })
      add(`${day}T14:${String(5 + i * 7).padStart(2, '0')}:00`, 'PICK', 'PICKER', `Lấy ${lpn} từ ${l.id} cho ${id}`, { lpn, sku: code, ref: id, from: l.id, to: o.dockId, pallets: 1, cases: p.cases, crane })
      add(o.shippedAt!, 'SHIP', 'STOREKEEPER', `Xuất bến ${lpn} theo ${id}, xe ${truck}`, { lpn, sku: code, ref: id, from: o.dockId, to: customerId, pallets: 1, cases: p.cases })
      o.picks.push({ lpn, sku: code, loc: l.id, picked: true, pickedAt: `${day}T14:${String(5 + i * 7).padStart(2, '0')}:00`, measured: p.weight, measureOk: true })
      pallets.push(p)
    })
    orders.push(o)
  }

  // ---------- 3 đơn đang mở ----------
  const tomorrow = addDays(1)
  orders.push({
    id: 'DO-2026-101', customerId: 'KH-03', route: routes['KH-03'], dockId: 'OUT-1', priority: 'URGENT', due: `${tomorrow}T10:00:00`, status: 'NEW', rule: 'FEFO',
    lines: [{ sku: 'CAM', qty: 3 }, { sku: 'DAU', qty: 2 }, { sku: 'TRA', qty: 2 }], picks: [], createdAt: ago(150),
  })
  add(ago(150), 'ORDER', 'STOREKEEPER', 'Lập DO-2026-101 cho KH-03: 7 pallet, 3 mặt hàng', { ref: 'DO-2026-101' })
  const l102 = [{ sku: 'TRA', qty: 2 }, { sku: 'NUO', qty: 1 }]
  const o102: DeliveryOrder = { id: 'DO-2026-102', customerId: 'KH-01', route: routes['KH-01'], dockId: 'OUT-2', priority: 'NORMAL', due: `${tomorrow}T15:30:00`, status: 'ALLOCATED', rule: 'FEFO', lines: l102, picks: [], createdAt: ago(210) }
  add(ago(210), 'ORDER', 'STOREKEEPER', 'Lập DO-2026-102 cho KH-01: 3 pallet, 2 mặt hàng', { ref: 'DO-2026-102' })
  planAllocation({ pallets, locs, settings }, l102, 'FEFO').forEach((r) => r.picks.forEach((p) => {
    p.allocatedTo = o102.id
    o102.picks.push({ lpn: p.lpn, sku: p.sku, loc: p.loc!, picked: false })
    add(ago(120), 'ALLOCATE', 'STOREKEEPER', `Giữ ${p.lpn} tại ${p.loc} cho ${o102.id} theo FEFO`, { lpn: p.lpn, sku: p.sku, ref: o102.id, from: p.loc!, pallets: 1, cases: p.cases })
  }))
  orders.push(o102)
  const o103: DeliveryOrder = { id: 'DO-2026-103', customerId: 'KH-02', route: routes['KH-02'], dockId: 'OUT-3', priority: 'URGENT', due: `${addDays(0)}T20:00:00`, status: 'PACKING', rule: 'FEFO', lines: [{ sku: 'CAF', qty: 1 }, { sku: 'CAM', qty: 1 }], picks: [], createdAt: ago(300) }
  add(ago(300), 'ORDER', 'STOREKEEPER', 'Lập DO-2026-103 cho KH-02: 2 pallet, 2 mặt hàng', { ref: 'DO-2026-103' })
  ;([['CAF', 'A-05-3'], ['CAM', 'B-02-5']] as const).forEach(([code, loc], i) => {
    const sku = skuOf(code)
    const lpn = `PL-0998${i + 1}`
    const l = locs.find((x) => x.id === loc)!
    const received = addDays(-24 - i)
    pallets.push({ lpn, sku: code, cases: sku.casesPerPallet, weight: sku.palletWeight + 3, size: '1200×1000', lot: `${code}-${addDays(-30).slice(2).replace(/-/g, '')}`, mfg: addDays(-30), received, exp: addDays(34 + i * 5), zone: 'OUTBOUND', loc: null, hold: null, allocatedTo: o103.id, defects: [] })
    add(at(received, 9), 'GRN', 'STOREKEEPER', `Nhận ${lpn}: ${sku.casesPerPallet} thùng ${sku.name}`, { lpn, sku: code, to: 'STAGING', pallets: 1, cases: sku.casesPerPallet })
    add(at(received, 15), 'PUTAWAY', 'STOREKEEPER', `Cất ${lpn} vào ${loc} theo gợi ý`, { lpn, sku: code, from: 'STAGING', to: loc, pallets: 1, cases: sku.casesPerPallet, crane: singleCycle(l, settings) })
    add(ago(90 - i * 8), 'ALLOCATE', 'STOREKEEPER', `Giữ ${lpn} tại ${loc} cho ${o103.id} theo FEFO`, { lpn, sku: code, ref: o103.id, from: loc, pallets: 1, cases: sku.casesPerPallet })
    add(ago(60 - i * 8), 'PICK', 'PICKER', `Lấy ${lpn} từ ${loc} cho ${o103.id}`, { lpn, sku: code, ref: o103.id, from: loc, to: 'OUT-3', pallets: 1, cases: sku.casesPerPallet, crane: singleCycle(l, settings) })
    o103.picks.push({ lpn, sku: code, loc, picked: true, pickedAt: ago(60 - i * 8) })
  })
  orders.push(o103)

  // ---------- 2 phiếu nhập ----------
  const asns: Asn[] = [
    { id: 'ASN-2026-001', grnId: null, supplierId: 'NCC-01', truck: '61C-245.18', driver: 'Tài xế ca sáng 01', dockId: 'IN-1', eta: `${addDays(0)}T09:30:00`, status: 'PLANNED', lines: [{ sku: 'CAM', expected: 3, received: 0 }, { sku: 'CAF', expected: 2, received: 0 }], lpns: [], createdAt: ago(240) },
    { id: 'ASN-2026-002', grnId: null, supplierId: 'NCC-02', truck: '49H-031.77', driver: 'Tài xế ca chiều 02', dockId: 'IN-2', eta: `${addDays(0)}T13:00:00`, status: 'RECEIVING', lines: [{ sku: 'DAU', expected: 2, received: 0 }], lpns: [], createdAt: ago(320) },
  ]
  asns.forEach((a) => add(a.createdAt, 'ASN', 'STOREKEEPER', `Lập ${a.id} từ ${a.supplierId}, xe ${a.truck}`, { ref: a.id }))
  add(ago(45), 'ASN', 'STOREKEEPER', 'Xe 49H-031.77 vào cửa nhập 2, chờ kiểm QA', { ref: 'ASN-2026-002', to: 'IN-2' })

  // ---------- Kiểm kê: một đợt đã duyệt, một đợt nháp ----------
  const counted = pallets.filter((p) => p.zone === 'RACK' && p.loc!.startsWith('B') && !p.allocatedTo).slice(0, 14)
  const ccDay = addDays(-1)
  const done: CycleCount = {
    id: 'CC-2025-12', scope: 'Dãy B – 14 pallet', row: 'B', abc: 'ALL', blind: true, status: 'APPROVED', createdAt: `${ccDay}T08:05:00`, createdBy: ROLE.STOREKEEPER.user, approvedAt: `${ccDay}T17:20:00`, approvedBy: ROLE.MANAGER.user,
    lines: counted.map((p, i) => ({ lpn: p.lpn, loc: p.loc!, sku: p.sku, system: p.cases, counted: i === 5 ? p.cases - 1 : p.cases, note: i === 5 ? 'Thiếu 1 thùng, vỏ thùng bị móp đã loại' : undefined })),
  }
  const adj = counted[5]
  const before = adj.cases
  adj.cases -= 1
  add(done.createdAt, 'COUNT', 'STOREKEEPER', 'Bắt đầu CC-2025-12: 14 pallet dãy B, kiểm đếm mù', { ref: done.id })
  add(done.approvedAt!, 'ADJUST', 'MANAGER', `Duyệt ${done.id}: ${adj.lpn} từ ${before} còn ${adj.cases} thùng`, { lpn: adj.lpn, sku: adj.sku, ref: done.id, from: adj.loc!, cases: -1 })
  const counts: CycleCount[] = [done, { id: 'CC-2026-01', scope: 'Dãy A – nhóm A', row: 'A', abc: 'A', blind: true, status: 'DRAFT', lines: [], createdAt: ago(80), createdBy: ROLE.STOREKEEPER.user }]
  add(ago(80), 'COUNT', 'STOREKEEPER', 'Lập nháp CC-2026-01: dãy A, nhóm A', { ref: 'CC-2026-01' })

  log.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  log.forEach((e, i) => (e.id = log.length - i))
  return {
    version: STATE_VERSION, skus, locs, pallets, asns, orders, counts, log, faults: [], partners, docks, settings, role: 'MANAGER',
    seq: { lpn: 67, asn: 3, order: 104, count: 2, fault: 1, log: log.length + 1, waybill: 1 },
  }
}
