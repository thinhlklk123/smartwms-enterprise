import type { Tone } from './labels'

/** Thứ tự màu cố định theo vị trí mặt hàng trong danh mục, không đổi khi lọc. */
export const SERIES = ['#E8622A', '#D45BA8', '#0A9A78', '#A9791B', '#2C6FE0', '#008A17', '#6A4CE2', '#0891B2']
export const skuColor = (codes: string[], code: string) => SERIES[Math.max(0, codes.indexOf(code)) % SERIES.length]
export const IN_COLOR = '#1E3A8A'
export const OUT_COLOR = '#EA580C'

export const TONE: Record<Tone, { bg: string; text: string; dot: string; border: string }> = {
  green: { bg: 'bg-green-50', text: 'text-green-800', dot: '#16A34A', border: 'border-green-200' },
  amber: { bg: 'bg-amber-50', text: 'text-amber-800', dot: '#D97706', border: 'border-amber-200' },
  red: { bg: 'bg-red-50', text: 'text-red-700', dot: '#DC2626', border: 'border-red-200' },
  violet: { bg: 'bg-violet-50', text: 'text-violet-800', dot: '#7C3AED', border: 'border-violet-200' },
  sky: { bg: 'bg-sky-50', text: 'text-sky-800', dot: '#0284C7', border: 'border-sky-200' },
  slate: { bg: 'bg-slate-100', text: 'text-slate-700', dot: '#64748B', border: 'border-slate-200' },
  navy: { bg: 'bg-navy-soft', text: 'text-navy', dot: '#1E3A8A', border: 'border-blue-200' },
  orange: { bg: 'bg-act-soft', text: 'text-orange-800', dot: '#EA580C', border: 'border-orange-200' },
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
/** Trộn hai màu theo tỷ lệ t (0–1), dùng cho thang màu một sắc. */
export const mix = (a: string, b: string, t: number) => {
  const x = hex(a); const y = hex(b)
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(' ')})`
}
