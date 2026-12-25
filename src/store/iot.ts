import { create } from 'zustand'
import type { Settings, WmsState } from '../types'
import { useWms } from './wms'
import { useCrane } from './crane'

export interface Reading {
  id: string
  group: 'EYE' | 'MOTOR' | 'ENV' | 'VEHICLE'
  name: string
  place: string
  /** giá trị chính và phụ, ý nghĩa theo nhóm */
  a: number
  b: number
  state: string
  bad: string | null
  hist: number[]
}
const R = (id: string, group: Reading['group'], name: string, place: string, a: number, b: number, state = ''): Reading => ({ id, group, name, place, a, b, state, bad: null, hist: Array(24).fill(a) })

const START: Reading[] = [
  R('PE-01', 'EYE', 'Cảm biến quang cổng nhập', 'Cửa nhập 1', 412, 18),
  R('PG-01', 'EYE', 'Khung đo biên dạng pallet', 'Cửa nhập', 36, 2),
  R('PE-07', 'EYE', 'Cảm biến quang máng xuất 2', 'Khu xuất hàng', 388, 16),
  R('PX-03', 'EYE', 'Cảm biến tiệm cận bàn nâng', 'Cần cẩu AS/RS', 96, 4),
  R('CV-01', 'MOTOR', 'Động cơ băng tải nhập', 'Khu Staging', 48, 7.2),
  R('CV-02', 'MOTOR', 'Động cơ M2 băng tải xuất', 'Khu xuất hàng', 51, 7.8),
  R('SC-01', 'MOTOR', 'Động cơ cần cẩu AS/RS', 'Lối đi A–B', 44, 3.1),
  R('TH-01', 'ENV', 'Nhiệt ẩm kế đầu kho', 'Khoang 01', 25.4, 61),
  R('TH-02', 'ENV', 'Nhiệt ẩm kế cuối kho', 'Khoang 10', 26.1, 63),
  R('TH-03', 'ENV', 'Nhiệt ẩm kế khu Staging', 'Khu Staging', 27.3, 66),
  R('AGV-01', 'VEHICLE', 'Xe tự hành AGV 01', 'Staging → kệ', 78, 6.4),
  R('AGV-02', 'VEHICLE', 'Xe tự hành AGV 02', 'Kệ → cửa xuất', 54, 8.1),
  R('FL-01', 'VEHICLE', 'Xe nâng tầm với điện', 'Lối đi A–B', 63, 3.7),
]
interface Iot { items: Reading[]; paused: boolean; tick: number; at: number }
export const useIot = create<Iot>(() => ({ items: START, paused: false, tick: 0, at: Date.now() }))

const j = (n: number) => (Math.random() - 0.5) * 2 * n
const toward = (v: number, target: number, k = 0.25) => v + (target - v) * k

export function evalReading(r: Reading, s: Settings): string | null {
  if (r.group === 'MOTOR') return r.a > s.motorTempMax ? `Nhiệt độ ${r.a.toFixed(1).replace('.', ',')} °C vượt ngưỡng ${s.motorTempMax} °C` : r.b > s.motorAmpMax ? `Dòng điện ${r.b.toFixed(1).replace('.', ',')} A vượt ngưỡng ${s.motorAmpMax} A` : null
  if (r.group === 'ENV') return r.a > s.tempMax || r.a < s.tempMin ? `Nhiệt độ ${r.a.toFixed(1).replace('.', ',')} °C ngoài khoảng ${s.tempMin}–${s.tempMax} °C` : r.b > s.humMax ? `Độ ẩm ${Math.round(r.b)}% vượt ngưỡng ${s.humMax}%` : null
  if (r.group === 'VEHICLE') return r.a < s.batteryMin ? `Pin ${Math.round(r.a)}% dưới ngưỡng ${s.batteryMin}%` : null
  return r.state === 'Đầy máng' || r.state === 'Lệch cỡ' ? r.state : null
}

function step(items: Reading[], w: WmsState): Reading[] {
  const on = (t: string) => w.faults.some((f) => f.type === t && !f.closedAt)
  const busy = !!useCrane.getState().job
  return items.map((r) => {
    let { a, b, state } = r
    switch (r.group) {
      case 'EYE': {
        const full = r.id === 'PE-07' && (on('CHUTE_FULL') || on('MOTOR_HOT'))
        const wrong = r.id === 'PG-01' && on('PALLET_SIZE')
        const n = full || wrong ? 0 : r.id === 'PX-03' ? (busy ? 2 : 0) : Math.random() < 0.7 ? Math.round(Math.random() * 3) : 0
        a += n
        b = toward(b, n * 10, 0.2)
        state = r.id === 'PE-07' && on('CHUTE_FULL') ? 'Đầy máng' : wrong ? 'Lệch cỡ' : full ? 'Dừng băng tải' : n ? 'Có kiện qua' : 'Thông suốt'
        break
      }
      case 'MOTOR': {
        const hot = r.id === 'CV-02' && on('MOTOR_HOT')
        const crane = r.id === 'SC-01'
        a = hot ? Math.max(toward(a, 92, 0.5), w.settings.motorTempMax + 4) : toward(a, crane ? (busy ? 58 : 44) : 50, 0.15) + j(0.5)
        b = hot ? toward(b, 17.5, 0.6) : toward(b, crane ? (busy ? 11.5 : 2.8) : 7.5, 0.5) + j(0.25)
        state = hot ? 'Quá nhiệt' : crane && on('WCS_LOST') ? 'Mất tín hiệu WCS' : crane && !busy ? 'Chờ lệnh' : 'Đang chạy'
        break
      }
      case 'ENV':
        a = toward(a, r.id === 'TH-03' ? 27.2 : 25.8, 0.1) + j(0.12)
        b = toward(b, r.id === 'TH-03' ? 66 : 62, 0.1) + j(0.5)
        state = 'Đang đo'
        break
      case 'VEHICLE': {
        const charging = r.state === 'Đang sạc' ? a < 95 : a < 26
        a = charging ? Math.min(100, a + 1.6) : a - 0.12 - Math.random() * 0.1
        if (!charging) b += 0.01 + Math.random() * 0.02
        state = charging ? 'Đang sạc' : 'Đang chạy'
        break
      }
    }
    const next = { ...r, a, b, state, hist: [...r.hist.slice(1), a] }
    return { ...next, bad: evalReading(next, w.settings) }
  })
}
export function tickIot(force = false) {
  const c = useIot.getState()
  if (c.paused && !force) return
  useIot.setState({ items: step(c.items, useWms.getState().s), tick: c.tick + 1, at: Date.now() })
}
// Chạy trước 24 nhịp để biểu đồ nhỏ và trạng thái có dữ liệu ngay khi mở trang
for (let i = 0; i < 24; i++) tickIot(true)
useIot.setState({ tick: 0 })
setInterval(() => tickIot(), 2500)
// Bật hoặc đóng sự cố thì số đo đổi ngay, kể cả khi đang tạm dừng
useWms.subscribe((n, p) => { if (n.s.faults !== p.s.faults || n.s.settings !== p.s.settings) tickIot(true) })
