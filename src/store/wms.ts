import { create } from 'zustand'
import type { WmsState } from '../types'
import { createSeed, DEFAULT_SETTINGS, STATE_VERSION } from '../lib/seed'
import { checkInvariants, run, type OpOut, type Result } from './ops'
import { bindCraneSettings, enqueueCrane } from './crane'
import { useUi } from './ui'

const KEY = 'smartwms-enterprise'

/** Kiểm tra tệp hoặc dữ liệu đã lưu trước khi dùng, tránh làm hỏng kho vì tệp sai định dạng. */
export function validateState(x: unknown): WmsState {
  const s = x as WmsState
  const lists = ['skus', 'locs', 'pallets', 'asns', 'orders', 'counts', 'log', 'faults', 'partners', 'docks'] as const
  if (!s || typeof s !== 'object' || s.version !== STATE_VERSION) throw new Error('Tệp không đúng định dạng SmartWMS Enterprise hoặc khác phiên bản.')
  for (const k of lists) if (!Array.isArray(s[k])) throw new Error(`Tệp thiếu danh sách "${k}".`)
  if (!s.settings || !s.seq || !s.role) throw new Error('Tệp thiếu tham số hệ thống.')
  const known = new Set(s.skus.map((k) => k.code))
  const lost = s.pallets.find((p) => !known.has(p.sku))
  if (lost) throw new Error(`Pallet ${lost.lpn} có mã hàng ${lost.sku} không tồn tại trong danh mục.`)
  const bad = checkInvariants(s)
  if (bad) throw new Error(`Dữ liệu vi phạm ràng buộc tồn kho: ${bad}.`)
  return { ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings } }
}

function load(): WmsState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return validateState(JSON.parse(raw))
  } catch { /* dữ liệu cũ hỏng hoặc bộ nhớ bị chặn: dùng dữ liệu mẫu */ }
  return createSeed()
}
let saveOk = true
function save(s: WmsState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); saveOk = true } catch {
    if (saveOk) useUi.getState().toast('warn', 'Trình duyệt không cho lưu dữ liệu. Thay đổi sẽ mất khi đóng trang, hãy xuất tệp JSON để giữ lại.')
    saveOk = false
  }
}

export const useWms = create<{ s: WmsState }>(() => ({ s: load() }))
save(useWms.getState().s)
bindCraneSettings(() => useWms.getState().s.settings)
// Mở hai thẻ trình duyệt: thẻ này nhận thay đổi của thẻ kia
window.addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue) try { useWms.setState({ s: validateState(JSON.parse(e.newValue)) }) } catch { /* bỏ qua bản ghi lỗi */ }
})

export type Op = (d: WmsState) => OpOut
type Watcher = (op: Op, out: OpOut) => void
let watcher: Watcher | null = null
/** Phần đồng bộ nhiều thiết bị đăng ký để biết mỗi lần dữ liệu tại máy này thay đổi. */
export const watchLocal = (f: Watcher | null) => { watcher = f }
/** Nhận kho từ thiết bị khác, giữ vai trò đang chọn trên máy này, rồi làm lại các thao tác `redo` mà bên kia chưa có. */
export function applyRemote(x: unknown, redo: Op[]): string[] {
  let s: WmsState = { ...validateState(x), role: useWms.getState().s.role }
  const lost: string[] = []
  for (const f of redo) { const r = run(s, f); if (r.ok) s = r.state; else lost.push(r.msg) }
  useWms.setState({ s })
  save(s)
  return lost
}

/** Cửa duy nhất để thay đổi dữ liệu kho. `silent`: không báo thành công; `quiet`: không báo gì, nơi gọi tự hiển thị kết quả; `local`: chỉ đổi trên máy này, không gửi cho thiết bị khác. */
export function act(fn: (d: WmsState) => OpOut, opt: { silent?: boolean; quiet?: boolean; local?: boolean } = {}): Result {
  const r = run(useWms.getState().s, fn)
  const { toast } = useUi.getState()
  if (!r.ok) { if (!opt.quiet) toast('err', r.msg); return r }
  useWms.setState({ s: r.state })
  save(r.state)
  if (!opt.local) watcher?.(fn, r.out)
  if (r.out.crane) enqueueCrane(r.out.crane)
  if (!opt.silent && !opt.quiet) toast(r.out.warn ? 'warn' : 'ok', r.out.warn && !['defect', 'dws', 'fault'].includes(r.out.warn) ? `${r.out.msg} ${r.out.warn}` : r.out.msg)
  return r
}
export function replaceState(s: WmsState) {
  useWms.setState({ s }); save(s)
  watcher?.((d) => { Object.assign(d, structuredClone(s), { role: d.role }); return { msg: '' } }, { msg: 'Đã thay toàn bộ dữ liệu kho.' })
}
export const resetSeed = () => replaceState(createSeed())
