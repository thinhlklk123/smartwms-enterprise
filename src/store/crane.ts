import { create } from 'zustand'
import type { Settings } from '../types'
import type { CraneJob } from './ops'
import { travel } from '../lib/crane'

/**
 * Mô phỏng chuyển động cần cẩu (WCS). Tồn kho đã được cập nhật ngay khi xác nhận;
 * phần này phát lại đúng thời gian tính theo công thức, chia cho hệ số tốc độ mô phỏng.
 */
interface CraneState {
  row: string
  bay: number
  level: number
  /** thời lượng chuyển động (giây thực) của hai trục */
  dx: number
  dy: number
  carrying: string | null
  job: CraneJob | null
  leg: number
  phase: string
  queue: CraneJob[]
  startedAt: number
  runs: number
}
export const useCrane = create<CraneState>(() => ({ row: 'A', bay: 0, level: 1, dx: 0, dy: 0, carrying: null, job: null, leg: 0, phase: 'Chờ lệnh tại vị trí gốc', queue: [], startedAt: 0, runs: 0 }))

let settings: () => Settings = () => { throw new Error('Chưa khởi tạo') }
export const bindCraneSettings = (f: () => Settings) => { settings = f }

const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000))
const place = (p: { row: string; bay: number; level: number }) => (p.bay === 0 ? 'vị trí gốc' : `${p.row}-${String(p.bay).padStart(2, '0')}-${p.level}`)
let running = false

async function move(to: { row: string; bay: number; level: number }) {
  const s = settings()
  const c = useCrane.getState()
  const v = travel(c, to, s)
  if (v.t > 0) {
    useCrane.setState({ row: to.row, bay: to.bay, level: to.level, dx: v.x / s.simSpeed, dy: v.y / s.simSpeed, phase: `Di chuyển tới ${place(to)}` })
    await wait(v.t / s.simSpeed)
  } else useCrane.setState({ row: to.row })
}
async function loop() {
  if (running) return
  running = true
  while (useCrane.getState().queue.length) {
    const [job, ...queue] = useCrane.getState().queue
    useCrane.setState({ job, queue, leg: 0, startedAt: Date.now() })
    for (let i = 0; i < job.legs.length; i++) {
      const leg = job.legs[i]
      useCrane.setState({ leg: i })
      await move(leg)
      useCrane.setState({ phase: `${leg.act === 'pick' ? 'Lấy' : 'Đặt'} pallet tại ${place(leg)}` })
      await wait(settings().handling / settings().simSpeed)
      useCrane.setState({ carrying: leg.act === 'pick' ? leg.sku ?? 'PALLET' : null, leg: i + 1 })
    }
    await move({ row: useCrane.getState().row, bay: 0, level: 1 })
    useCrane.setState((c) => ({ job: null, leg: 0, runs: c.runs + 1, phase: 'Chờ lệnh tại vị trí gốc' }))
  }
  running = false
}
export function enqueueCrane(job: CraneJob) {
  useCrane.setState((c) => ({ queue: [...c.queue, job] }))
  void loop()
}
export async function craneIdle() {
  while (useCrane.getState().job || useCrane.getState().queue.length) await wait(0.1)
}
/** Các ô đang có lệnh chưa chạy tới: dùng để vẽ pallet "đang đến" hoặc "đang lấy". */
export function pendingCells(c: Pick<CraneState, 'job' | 'leg' | 'queue'>) {
  const m = new Map<string, { act: 'pick' | 'place'; sku?: string }>()
  const add = (j: CraneJob, from: number) => j.legs.slice(from).forEach((l) => { if (l.bay > 0) { const k = `${l.row}-${String(l.bay).padStart(2, '0')}-${l.level}`; if (!m.has(k)) m.set(k, l) } })
  if (c.job && !c.job.test) add(c.job, c.leg)
  c.queue.forEach((j) => { if (!j.test) add(j, 0) })
  return m
}
