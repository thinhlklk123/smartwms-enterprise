import type { Pallet, WmsState } from '../types'
import type { Focus, Page } from '../store/ui'
import { FAULT } from './labels'
import { addDays, fDateTime } from './format'
import { expiryOf, inStock, isAvailable, isExpired, onRack } from './rules'

export type CellState = 'OK' | 'NEAR' | 'EXPIRED' | 'HOLD'
export const palletState = (p: Pallet, s: WmsState): CellState => (isExpired(p) ? 'EXPIRED' : p.hold ? 'HOLD' : expiryOf(p, s.settings) === 'NEAR' ? 'NEAR' : 'OK')
export const STATE_INFO: Record<CellState, { name: string; tone: 'green' | 'amber' | 'red' | 'violet' }> = {
  OK: { name: 'Còn hạn', tone: 'green' },
  NEAR: { name: 'Cận hạn', tone: 'amber' },
  EXPIRED: { name: 'Hết hạn – khóa xuất', tone: 'red' },
  HOLD: { name: 'Tạm khóa QA', tone: 'violet' },
}

export function kpis(s: WmsState) {
  const rack = s.pallets.filter(onRack)
  const avail = rack.filter(isAvailable)
  const sum = (a: Pallet[]) => a.reduce((n, p) => n + p.cases, 0)
  const openAsn = s.asns.filter((a) => ['PLANNED', 'RECEIVING', 'PUTAWAY'].includes(a.status))
  const staging = s.pallets.filter((p) => p.zone === 'STAGING')
  const openDo = s.orders.filter((o) => !['SHIPPED', 'CANCELLED'].includes(o.status))
  const expired = rack.filter(isExpired)
  const near = rack.filter((p) => expiryOf(p, s.settings) === 'NEAR')
  const lines = s.counts.filter((c) => c.status === 'APPROVED').flatMap((c) => c.lines)
  const right = lines.filter((l) => l.counted === l.system).length
  const shipped = s.orders.filter((o) => o.status === 'SHIPPED')
  const asked = shipped.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.qty, 0), 0)
  const given = shipped.reduce((n, o) => n + o.picks.length, 0)
  return {
    locs: s.locs.length, used: rack.length, fill: (rack.length / s.locs.length) * 100, maint: s.locs.filter((l) => l.maintenance).length,
    pallets: s.pallets.filter(inStock).length, availPallets: avail.length, availCases: sum(avail), allCases: sum(s.pallets.filter(inStock)),
    openAsn, staging, openDo, waitingDo: openDo.filter((o) => o.status === 'NEW').length, expired, near, holds: s.pallets.filter((p) => inStock(p) && p.hold),
    accuracy: lines.length ? (right / lines.length) * 100 : null, countedLines: lines.length, fillRate: asked ? (given / asked) * 100 : null, asked, given,
  }
}

export interface FlowDay { day: string; inbound: number; outbound: number }
export function dailyFlow(s: WmsState, days = 14): FlowDay[] {
  const m = new Map<string, FlowDay>()
  for (let i = days - 1; i >= 0; i--) { const day = addDays(-i); m.set(day, { day, inbound: 0, outbound: 0 }) }
  for (const e of s.log) {
    const d = m.get(e.at.slice(0, 10))
    if (!d) continue
    if (e.action === 'GRN' && e.lpn) d.inbound += e.pallets ?? 0
    if (e.action === 'SHIP') d.outbound += e.pallets ?? 0
  }
  return [...m.values()]
}

export function skuStock(s: WmsState) {
  return s.skus.map((k) => {
    const all = s.pallets.filter((p) => p.sku === k.code && inStock(p))
    const rack = all.filter(onRack)
    const st = (x: CellState) => rack.filter((p) => palletState(p, s) === x)
    const avail = rack.filter(isAvailable)
    return {
      sku: k, pallets: all.length, rack: rack.length, cases: all.reduce((n, p) => n + p.cases, 0), weight: all.reduce((n, p) => n + p.weight, 0),
      avail: avail.length, availCases: avail.reduce((n, p) => n + p.cases, 0), allocated: all.filter((p) => p.allocatedTo).length,
      ok: st('OK').length, near: st('NEAR').length, expired: st('EXPIRED').length, hold: all.filter((p) => p.hold && !isExpired(p)).length,
      low: k.active && avail.length < k.minPallets, nextExp: avail.map((p) => p.exp).sort()[0] ?? null,
    }
  })
}

export function rowStats(s: WmsState) {
  return [...new Set(s.locs.map((l) => l.row))].sort().map((row) => {
    const locs = s.locs.filter((l) => l.row === row)
    const byId = new Map(locs.map((l) => [l.id, l]))
    const ps = s.pallets.filter((p) => onRack(p) && byId.has(p.loc!))
    const load = ps.length ? (ps.reduce((n, p) => n + p.weight / byId.get(p.loc!)!.maxWeight, 0) / ps.length) * 100 : 0
    return { row, cap: locs.length, used: ps.length, pct: (ps.length / locs.length) * 100, maint: locs.filter((l) => l.maintenance).length, load, avgWeight: ps.length ? ps.reduce((n, p) => n + p.weight, 0) / ps.length : 0 }
  })
}

export interface AlertItem { id: string; sev: 1 | 2 | 3; title: string; detail: string; page: Page; focus: Focus }

/** Việc cần làm, gom theo nhóm để danh sách ngắn. Luôn tính lại từ trạng thái kho, không lưu riêng. */
export function todos(s: WmsState, sensors: { id: string; name: string; bad: string | null }[] = []): AlertItem[] {
  const out: AlertItem[] = []
  const add = (id: string, sev: 1 | 2 | 3, title: string, detail: string, page: Page, focus: Focus = {}) => out.push({ id, sev, title, detail, page, focus })
  const names = (x: string[]) => (x.length > 3 ? `${x.slice(0, 3).join(', ')} và ${x.length - 3} mã khác` : x.join(', '))
  for (const f of s.faults) if (!f.closedAt) add(f.id, 1, FAULT[f.type].name, FAULT[f.type].effect, 'tower')
  const covered = new Set(s.faults.filter((f) => !f.closedAt).map((f) => ({ CHUTE_FULL: 'PE-07', MOTOR_HOT: 'CV-02', PALLET_SIZE: 'PG-01', WCS_LOST: 'SC-01' })[f.type]))
  for (const r of sensors) if (r.bad && !covered.has(r.id)) add(`S-${r.id}`, 2, `${r.id} – ${r.name}`, r.bad, 'tower')
  for (const o of s.orders) if (o.status === 'NEW') add(o.id, o.priority === 'URGENT' ? 1 : 2, `${o.id} chưa giữ hàng`, `${o.lines.reduce((n, l) => n + l.qty, 0)} pallet, hạn giao ${fDateTime(o.due)}`, 'outbound', { order: o.id })
  const live = s.pallets.filter(inStock)
  const exp = live.filter(isExpired)
  if (exp.length) add('EXPIRED', 1, `${exp.length} pallet quá hạn, chờ xuất hủy`, names(exp.map((p) => p.lpn)), 'inventory', { tab: 'move' })
  for (const a of s.asns) if (a.status === 'PLANNED' || a.status === 'RECEIVING') add(a.id, 2, `${a.id} ${a.status === 'PLANNED' ? 'xe đang chờ ở cửa' : 'đang nhận hàng'}`, `Xe ${a.truck}, cửa ${a.dockId}`, 'inbound', { asn: a.id })
  const st = live.filter((p) => p.zone === 'STAGING')
  if (st.length) add('STAGING', 2, `${st.length} pallet chờ cất lên kệ`, names(st.map((p) => p.lpn)), 'inbound', { tab: 'staging' })
  const bad = live.filter((p) => p.zone === 'QA_AREA')
  if (bad.length) add('QA', 2, `${bad.length} pallet lỗi chờ xử lý`, names(bad.map((p) => p.lpn)), 'inbound', { tab: 'staging' })
  for (const c of s.counts) if (c.status === 'REVIEW') add(c.id, 2, `${c.id} chờ duyệt kiểm kê`, c.scope, 'inventory', { tab: 'count', count: c.id })
  const low = skuStock(s).filter((k) => k.low)
  if (low.length) add('LOW', 2, `${low.length} mặt hàng dưới tồn tối thiểu`, low.map((k) => `${k.sku.code} còn ${k.avail}/${k.sku.minPallets} pallet`).join(', '), 'inventory')
  const near = live.filter((p) => p.zone === 'RACK' && !isExpired(p) && expiryOf(p, s.settings) === 'NEAR')
  if (near.length) add('NEAR', 3, `${near.length} pallet cận hạn`, `Còn không quá ${s.settings.nearDays} ngày, nên xuất trước`, 'reports', { tab: 'age' })
  return out.sort((a, b) => a.sev - b.sev)
}
