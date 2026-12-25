import type { Loc, Pallet, Rule, Settings, Sku, WmsState } from '../types'
import { daysLeft } from './format'
import { singleCycle } from './crane'

export type ExpiryState = 'OK' | 'NEAR' | 'EXPIRED'
export const expiryOf = (p: Pick<Pallet, 'exp'>, s: Pick<Settings, 'nearDays'>): ExpiryState => {
  const d = daysLeft(p.exp)
  return d < 0 ? 'EXPIRED' : d <= s.nearDays ? 'NEAR' : 'OK'
}
export const isExpired = (p: Pick<Pallet, 'exp'>) => daysLeft(p.exp) < 0
export const inStock = (p: Pallet) => p.zone === 'RACK' || p.zone === 'STAGING' || p.zone === 'QA_AREA' || p.zone === 'OUTBOUND'
export const onRack = (p: Pallet) => p.zone === 'RACK' && p.loc !== null

/** Lý do pallet không được xuất thương mại; null nghĩa là khả dụng. */
export function blockReason(p: Pallet): string | null {
  if (!onRack(p)) return 'không nằm trên kệ'
  if (isExpired(p)) return 'đã hết hạn, hệ thống khóa xuất'
  if (p.hold) return 'đang tạm khóa QA'
  if (p.allocatedTo) return `đã giữ cho đơn ${p.allocatedTo}`
  return null
}
export const isAvailable = (p: Pallet) => blockReason(p) === null

export type Ordering = Exclude<Rule, 'MANUAL'>
export function sortByRule(list: Pallet[], rule: Ordering, locs: Map<string, Loc>, s: Settings) {
  const crane = (p: Pallet) => { const l = p.loc ? locs.get(p.loc) : undefined; return l ? singleCycle(l, s) : 0 }
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return [...list].sort((a, b) => {
    const main =
      rule === 'FEFO' ? cmp(a.exp, b.exp) || cmp(a.received, b.received)
      : rule === 'FIFO' ? cmp(a.received, b.received) || cmp(a.exp, b.exp)
      : cmp(b.received, a.received) || cmp(a.exp, b.exp)
    return main || crane(a) - crane(b) || cmp(a.lpn, b.lpn)
  })
}

export interface LineResult { sku: string; need: number; picks: Pallet[]; short: number; blocked: { expired: number; hold: number; allocated: number } }

/** Bộ máy phân bổ: chỉ lấy pallet khả dụng, báo rõ số thiếu, không bao giờ chọn một pallet hai lần. */
export function planAllocation(st: Pick<WmsState, 'pallets' | 'locs' | 'settings'>, lines: { sku: string; qty: number }[], rule: Ordering): LineResult[] {
  const locs = new Map(st.locs.map((l) => [l.id, l]))
  const used = new Set<string>()
  return lines.map(({ sku, qty }) => {
    const all = st.pallets.filter((p) => p.sku === sku && onRack(p))
    const picks = sortByRule(all.filter((p) => isAvailable(p) && !used.has(p.lpn)), rule, locs, st.settings).slice(0, qty)
    picks.forEach((p) => used.add(p.lpn))
    return {
      sku, need: qty, picks, short: qty - picks.length,
      blocked: {
        expired: all.filter(isExpired).length,
        hold: all.filter((p) => !isExpired(p) && p.hold).length,
        allocated: all.filter((p) => !isExpired(p) && !p.hold && p.allocatedTo).length,
      },
    }
  })
}

/** Kiểm tra ô đích cho cất hàng và điều chuyển; null nghĩa là hợp lệ. */
export function checkTarget(st: Pick<WmsState, 'pallets' | 'locs'>, locId: string, weight: number): string | null {
  const l = st.locs.find((x) => x.id === locId)
  if (!l) return `Không có ô ${locId} trong danh mục vị trí.`
  if (l.maintenance) return `Ô ${locId} đang khóa bảo trì.`
  const p = st.pallets.find((x) => onRack(x) && x.loc === locId)
  if (p) return `Ô ${locId} đang chứa ${p.lpn}.`
  if (weight > l.maxWeight) return `Pallet nặng ${weight.toLocaleString('vi-VN')} kg, vượt tải trọng ${l.maxWeight.toLocaleString('vi-VN')} kg của ô ${locId}.`
  return null
}

export interface Suggestion { loc: Loc; score: number; reasons: string[]; cycle: number }
const BAND: Record<Sku['abc'], [number, number, string]> = {
  A: [1, 4, 'gần cửa'],
  B: [4, 7, 'giữa dãy'],
  C: [7, 10, 'cuối dãy'],
}

/** Smart Putaway: loại ô không hợp lệ, chấm điểm phần còn lại. Điểm tối đa 100. */
export function suggestPutaway(st: Pick<WmsState, 'pallets' | 'locs' | 'settings'>, pallet: Pick<Pallet, 'sku' | 'weight'>, sku: Sku, top = 5) {
  const occupied = new Map(st.pallets.filter(onRack).map((p) => [p.loc!, p]))
  const skipped = { occupied: 0, maintenance: 0, overweight: 0 }
  const same = st.locs.filter((l) => occupied.get(l.id)?.sku === pallet.sku)
  const [lo, hi, bandName] = BAND[sku.abc]
  const list: Suggestion[] = []
  /** tầng thấp nhất còn ô hợp lệ trong vùng khoang ưu tiên */
  const lowest = Math.min(9, ...st.locs.filter((l) => !l.maintenance && !occupied.has(l.id) && pallet.weight <= l.maxWeight && l.bay >= lo && l.bay <= hi).map((l) => l.level))
  const maxCycle = Math.max(...st.locs.map((l) => singleCycle(l, st.settings)), 1)
  for (const l of st.locs) {
    if (l.maintenance) { skipped.maintenance++; continue }
    if (occupied.has(l.id)) { skipped.occupied++; continue }
    if (pallet.weight > l.maxWeight) { skipped.overweight++; continue }
    const reasons: string[] = []
    const off = l.bay < lo ? lo - l.bay : l.bay > hi ? l.bay - hi : 0
    const zone = Math.max(0, 50 - off * 10)
    if (off === 0) reasons.push(`Nhóm ${sku.abc} được ưu tiên khoang ${lo}–${hi} (${bandName})`)
    else reasons.push(`Khoang ${l.bay} lệch ${off} khoang so với vùng ưu tiên của nhóm ${sku.abc}`)
    const heavy = Math.min(1, pallet.weight / 900)
    const low = 20 * (1 - ((l.level - 1) / 5) * heavy)
    if (l.level <= 2) reasons.push(`Tầng ${l.level} thấp, hợp pallet nặng ${pallet.weight.toLocaleString('vi-VN')} kg`)
    else if (off === 0 && l.level === lowest) reasons.push(`Tầng ${l.level} là tầng thấp nhất còn trống trong khoang ${lo}–${hi}`)
    const near = same.length ? Math.min(...same.map((x) => (x.row === l.row ? 0 : 1) + Math.abs(x.bay - l.bay) + Math.abs(x.level - l.level))) : 99
    const cluster = near === 99 ? 0 : Math.max(0, 15 - (near - 1) * 5)
    if (near <= 2) reasons.push(`Cạnh ô đang chứa cùng mặt hàng ${pallet.sku}`)
    const cycle = singleCycle(l, st.settings)
    const speed = 15 * (1 - cycle / maxCycle)
    reasons.push(`Tải trọng ô ${l.maxWeight.toLocaleString('vi-VN')} kg, còn dư ${(l.maxWeight - pallet.weight).toLocaleString('vi-VN')} kg`)
    list.push({ loc: l, score: zone + low + cluster + speed, reasons, cycle })
  }
  list.sort((a, b) => b.score - a.score || a.cycle - b.cycle || a.loc.id.localeCompare(b.loc.id))
  return { best: list[0] ?? null, options: list.slice(0, top), total: list.length, skipped }
}
