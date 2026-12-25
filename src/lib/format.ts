const p2 = (n: number) => String(n).padStart(2, '0')

/** Ngày địa phương dạng yyyy-MM-dd (không dùng toISOString để tránh lệch múi giờ). */
export const isoDate = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const isoDateTime = (d: Date) => `${isoDate(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`
export const today = () => isoDate(new Date())
export const nowIso = () => isoDateTime(new Date())
export const addDays = (n: number, from = new Date()) => {
  const d = new Date(from)
  d.setDate(d.getDate() + n)
  return isoDate(d)
}
const parse = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00` : s)
export const daysBetween = (a: string, b: string) =>
  Math.round((parse(b.slice(0, 10)).getTime() - parse(a.slice(0, 10)).getTime()) / 864e5)
export const daysLeft = (exp: string) => daysBetween(today(), exp)

export const fDate = (s?: string | null) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '–')
export const fTime = (s: string) => s.slice(11, 16)
export const fDateTime = (s?: string | null) => (s ? `${fDate(s)} ${fTime(s)}` : '–')
export const fShortDay = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`

export const fNum = (n: number, digits = 0) =>
  n.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const fPct = (n: number, digits = 1) => `${fNum(n, digits)}%`
export const fSec = (n: number) => `${fNum(n, 1)} giây`
export const fKg = (n: number) => `${fNum(n)} kg`

export const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
