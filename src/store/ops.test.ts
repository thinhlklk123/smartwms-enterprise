import { describe, expect, it } from 'vitest'
import type { WmsState } from '../types'
import { createSeed } from '../lib/seed'
import { addDays, daysLeft, today } from '../lib/format'
import { dualCycle, singleCycle } from '../lib/crane'
import { expiryOf, onRack, planAllocation, suggestPutaway } from '../lib/rules'
import * as ops from './ops'

const ok = (s: WmsState, fn: (d: WmsState) => ops.OpOut) => {
  const r = ops.run(s, fn)
  if (!r.ok) throw new Error(r.msg)
  return r
}
const bad = (s: WmsState, fn: (d: WmsState) => ops.OpOut) => {
  const r = ops.run(s, fn)
  expect(r.ok).toBe(false)
  return r.ok ? '' : r.msg
}
const good = { lot: 'CAM-T1', mfg: addDays(-5), exp: addDays(200), cases: 60, weight: 740, size: '1200×1000' as const }

describe('dữ liệu mẫu', () => {
  const s = createSeed()
  const rack = s.pallets.filter(onRack)
  it('có 66/120 ô với cơ cấu 53 – 7 – 4 – 2', () => {
    expect(s.locs).toHaveLength(120)
    expect(rack).toHaveLength(66)
    const kind = (p: (typeof rack)[number]) => (p.hold ? 'HOLD' : expiryOf(p, s.settings))
    const n = (k: string) => rack.filter((p) => kind(p) === k).length
    expect([n('OK'), n('NEAR'), n('EXPIRED'), n('HOLD')]).toEqual([53, 7, 4, 2])
    expect(rack.map((p) => p.lpn).sort()[65]).toBe('PL-00066')
    expect(s.locs.filter((l) => l.maintenance)).toHaveLength(2)
  })
  it('thỏa mọi bất biến và có nhật ký đủ dài', () => {
    expect(ops.checkInvariants(s)).toBeNull()
    expect(s.log.length).toBeGreaterThanOrEqual(25)
    expect(s.log.every((e) => e.at <= `${addDays(1)}`)).toBe(true)
  })
})

describe('cần cẩu', () => {
  const s = createSeed().settings
  it('chu trình đơn A-05-2 = 12,0 giây với thông số mặc định', () => {
    expect(singleCycle({ bay: 5, level: 2 }, s)).toBeCloseTo(3.5 * 2 + 2.5 * 2)
  })
  it('ghép đôi luôn không chậm hơn hai chu trình đơn', () => {
    for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) expect(dualCycle({ bay: a, level: 3 }, { bay: b, level: 6 }, s).saved).toBeGreaterThanOrEqual(-1e-9)
  })
})

describe('ràng buộc cứng', () => {
  it('không cấp phát pallet hết hạn, khóa QA hoặc đã giữ', () => {
    const s = createSeed()
    for (const rule of ['FEFO', 'FIFO', 'LIFO'] as const)
      for (const r of planAllocation(s, s.skus.map((k) => ({ sku: k.code, qty: 99 })), rule))
        for (const p of r.picks) {
          expect(daysLeft(p.exp)).toBeGreaterThanOrEqual(0)
          expect(p.hold).toBeNull()
          expect(p.allocatedTo).toBeNull()
        }
  })
  it('báo thiếu hàng thay vì âm thầm cho qua, rồi tạo đơn bổ sung', () => {
    let s = createSeed()
    const c = ok(s, (d) => ops.createOrder(d, { customerId: 'KH-01', route: 'x', dockId: 'OUT-1', priority: 'NORMAL', due: addDays(1), lines: [{ sku: 'CAF', qty: 9 }] }))
    s = c.state
    expect(bad(s, (d) => ops.allocateOrder(d, c.out.id!, 'FEFO'))).toMatch(/Thiếu 4 pallet CAF/)
    s = ok(s, (d) => ops.allocateOrder(d, c.out.id!, 'FEFO', [], true)).state
    s = ok(s, (d) => ops.startPicking(d, c.out.id!)).state
    for (const k of s.orders.find((o) => o.id === c.out.id)!.picks) s = ok(s, (d) => ops.confirmPick(d, c.out.id!, k.lpn)).state
    for (const k of s.orders.find((o) => o.id === c.out.id)!.picks) s = ok(s, (d) => ops.weighPallet(d, c.out.id!, k.lpn, d.pallets.find((p) => p.lpn === k.lpn)!.weight)).state
    s = ok(s, (d) => ops.shipOrder(d, c.out.id!, '51C-1')).state
    const o = s.orders.find((x) => x.id === c.out.id)!
    expect(s.orders.find((x) => x.id === o.backorderId)!.lines).toEqual([{ sku: 'CAF', qty: 4 }])
  })
  it('chặn ô có hàng, ô bảo trì, quá tải khi điều chuyển', () => {
    const s = createSeed()
    const p = s.pallets.find((x) => onRack(x) && x.sku === 'NUO' && !x.allocatedTo)!
    const busy = s.pallets.find((x) => onRack(x) && x !== p)!.loc!
    const free5 = s.locs.find((l) => l.level === 5 && !l.maintenance && !s.pallets.some((x) => x.loc === l.id))!.id
    expect(bad(s, (d) => ops.transferPallet(d, p.lpn, busy))).toMatch(/đang chứa/)
    expect(bad(s, (d) => ops.transferPallet(d, p.lpn, 'A-06-5'))).toMatch(/bảo trì/)
    expect(bad(s, (d) => ops.transferPallet(d, p.lpn, free5))).toMatch(/vượt tải trọng/)
  })
  it('phân quyền có hiệu lực ở lõi, không chỉ ở giao diện', () => {
    let s = createSeed()
    const held = s.pallets.find((p) => p.hold)!.lpn
    const exp = s.pallets.find((p) => onRack(p) && daysLeft(p.exp) < 0)!.lpn
    s = ok(s, (d) => ops.setRole(d, 'STOREKEEPER')).state
    expect(bad(s, (d) => ops.releasePallet(d, held, 'x'))).toMatch(/không có quyền/)
    expect(bad(s, (d) => ops.scrapPallet(d, exp, 'x'))).toMatch(/không có quyền/)
    s = ok(s, (d) => ops.setRole(d, 'QA')).state
    s = ok(s, (d) => ops.releasePallet(d, held, 'đạt')).state
    expect(s.pallets.find((p) => p.lpn === held)!.hold).toBeNull()
  })
  it('kiểm kê chỉ đổi tồn khi Quản lý kho duyệt', () => {
    let s = createSeed()
    s = ok(s, (d) => ops.startCount(d, 'CC-2026-01')).state
    const lines = s.counts.find((c) => c.id === 'CC-2026-01')!.lines
    const t = lines[0]
    for (const l of lines) s = ok(s, (d) => ops.enterCount(d, 'CC-2026-01', l.lpn, l === t ? l.system - 2 : l.system)).state
    s = ok(s, (d) => ops.submitCount(d, 'CC-2026-01')).state
    expect(s.pallets.find((p) => p.lpn === t.lpn)!.cases).toBe(t.system)
    const sk = ok(s, (d) => ops.setRole(d, 'STOREKEEPER')).state
    expect(bad(sk, (d) => ops.approveCount(d, 'CC-2026-01'))).toMatch(/không có quyền/)
    s = ok(s, (d) => ops.approveCount(d, 'CC-2026-01')).state
    expect(s.pallets.find((p) => p.lpn === t.lpn)!.cases).toBe(t.system - 2)
    expect(s.log.some((e) => e.action === 'ADJUST' && e.lpn === t.lpn && e.cases === -2)).toBe(true)
  })
  it('sự cố WCS chặn cần cẩu cho tới khi bật dự phòng', () => {
    let s = createSeed()
    s = ok(s, (d) => ops.injectFault(d, 'WCS_LOST')).state
    const p = s.pallets.find((x) => onRack(x) && x.sku === 'TRA' && !x.allocatedTo)!
    const to = suggestPutaway(s, p, s.skus.find((k) => k.code === 'TRA')!).best!.loc.id
    expect(bad(s, (d) => ops.transferPallet(d, p.lpn, to))).toMatch(/Mất kết nối/)
    s = ok(s, (d) => ops.setManualMode(d, true)).state
    expect(ok(s, (d) => ops.transferPallet(d, p.lpn, to)).out.crane).toBeUndefined()
  })
})

describe('luồng đầy đủ theo đề bài', () => {
  it('ASN → 1 pallet tốt, 1 pallet lỗi → DO 3 CAM → xuất bến', () => {
    let s = createSeed()
    const a = ok(s, (d) => ops.createAsn(d, { supplierId: 'NCC-01', truck: '61C-1', driver: 'T', dockId: 'IN-1', eta: '', lines: [{ sku: 'CAM', expected: 2 }] }))
    s = ok(a.state, (d) => ops.startReceive(d, a.out.id!)).state
    const g = ok(s, (d) => ops.receivePallet(d, a.out.id!, { sku: 'CAM', ...good, defects: [] }))
    const f = ok(g.state, (d) => ops.receivePallet(d, a.out.id!, { sku: 'CAM', ...good, defects: ['NAIL_OUT'] }))
    s = f.state
    expect([g.out.id, f.out.id]).toEqual(['PL-00067', 'PL-00068'])
    expect(s.pallets.find((p) => p.lpn === f.out.id)!.zone).toBe('QA_AREA')
    const sug = suggestPutaway(s, s.pallets.find((p) => p.lpn === g.out.id)!, s.skus[0]).best!
    expect(sug.loc.bay).toBeLessThanOrEqual(4)
    expect(bad(s, (d) => ops.putaway(d, f.out.id!, sug.loc.id))).toMatch(/không được đưa lên kệ/)
    s = ok(s, (d) => ops.putaway(d, g.out.id!, sug.loc.id)).state
    expect(s.asns.find((x) => x.id === a.out.id)!.status).toBe('DONE')
    const o = ok(s, (d) => ops.createOrder(d, { customerId: 'KH-01', route: 'x', dockId: 'OUT-1', priority: 'NORMAL', due: today(), lines: [{ sku: 'CAM', qty: 3 }] }))
    s = o.state
    const id = o.out.id!
    const names = (r: 'FEFO' | 'FIFO') => planAllocation(s, [{ sku: 'CAM', qty: 3 }], r)[0].picks.map((p) => p.lpn).join()
    expect(names('FEFO')).not.toBe(names('FIFO'))
    const onHand = s.pallets.filter((p) => p.sku === 'CAM' && onRack(p)).length
    s = ok(s, (d) => ops.allocateOrder(d, id, 'FEFO')).state
    s = ok(s, (d) => ops.startPicking(d, id)).state
    const lpns = s.orders.find((x) => x.id === id)!.picks.map((k) => k.lpn)
    expect(bad(s, (d) => ops.confirmPick(d, id, 'PL-00001'))).toMatch(/không thuộc/)
    for (const l of lpns) s = ok(s, (d) => ops.confirmPick(d, id, l)).state
    expect(bad(s, (d) => ops.shipOrder(d, id, '51C-9'))).toMatch(/chưa cân/)
    expect(ok(s, (d) => ops.weighPallet(d, id, lpns[0], 600)).out.warn).toBe('dws')
    for (const l of lpns) s = ok(s, (d) => ops.weighPallet(d, id, l, d.pallets.find((p) => p.lpn === l)!.weight + 3)).state
    s = ok(s, (d) => ops.shipOrder(d, id, '51C-9')).state
    expect(s.pallets.filter((p) => p.sku === 'CAM' && onRack(p)).length).toBe(onHand - 3)
    expect(s.log.filter((e) => e.action === 'SHIP' && e.ref === id)).toHaveLength(3)
    expect(JSON.parse(JSON.stringify(s))).toEqual(JSON.parse(JSON.stringify(s)))
  })
})
