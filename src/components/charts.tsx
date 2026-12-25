import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { FlowDay } from '../lib/selectors'
import { IN_COLOR, OUT_COLOR } from '../lib/colors'
import { fDate, fNum, fPct, fShortDay } from '../lib/format'

const AXIS = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: '#475569' } } as const
const GRID = <CartesianGrid vertical={false} stroke="#E2E8F0" />
const LEGEND = { iconType: 'square', iconSize: 9, wrapperStyle: { fontSize: 12 }, formatter: (v: string) => <span style={{ color: '#475569' }}>{v}</span> } as const

function Tip({ active, payload, label, fmt, title }: { active?: boolean; payload?: readonly { name?: unknown; value?: unknown; color?: string; fill?: string }[]; label?: unknown; fmt?: (v: number, name: string) => string; title?: (l: string) => ReactNode }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border border-line bg-white px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-semibold">{title ? title(String(label)) : String(label)}</p>
      {payload.map((p) => <p key={String(p.name)} className="flex items-center gap-2"><i className="size-2 rounded-[2px]" style={{ background: p.color ?? p.fill }} /><span className="text-sub">{String(p.name)}</span><b className="ml-auto pl-4 font-semibold">{fmt ? fmt(Number(p.value), String(p.name)) : fNum(Number(p.value))}</b></p>)}
    </div>
  )
}

export function FlowChart({ data, height = 230 }: { data: FlowDay[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 6, right: 4, left: -22, bottom: 0 }} barGap={2}>
        {GRID}
        <XAxis dataKey="day" tickFormatter={fShortDay} {...AXIS} interval="preserveStartEnd" minTickGap={8} />
        <YAxis allowDecimals={false} {...AXIS} />
        <Tooltip cursor={{ fill: '#F1F5F9' }} content={<Tip title={fDate} fmt={(v) => `${fNum(v)} pallet`} />} />
        <Legend {...LEGEND} />
        <Bar dataKey="inbound" name="Nhập kho" fill={IN_COLOR} radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} />
        <Bar dataKey="outbound" name="Xuất kho" fill={OUT_COLOR} radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export interface StockRow { code: string; ok: number; near: number; expired: number; hold: number; total: number }
export const STATE_SERIES = [['ok', 'Còn hạn', '#16A34A'], ['near', 'Cận hạn', '#F59E0B'], ['expired', 'Hết hạn', '#DC2626'], ['hold', 'Tạm khóa QA', '#7C3AED']] as const
export function StockChart({ data, height = 230 }: { data: StockRow[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, left: -14, bottom: 0 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="code" width={60} {...AXIS} tick={{ fontSize: 12, fill: '#0F172A' }} />
        <Tooltip cursor={{ fill: '#F1F5F9' }} content={<Tip fmt={(v) => `${fNum(v)} pallet`} />} />
        <Legend {...LEGEND} />
        {STATE_SERIES.map(([k, name, color], i) => (
          <Bar key={k} dataKey={k} name={name} stackId="s" fill={color} stroke="#fff" strokeWidth={1.5} maxBarSize={20} isAnimationActive={false}>
            {/* tổng đặt cạnh đoạn cuối cùng khác 0 của mỗi hàng */}
            <LabelList content={(p) => {
              const r = data[p.index ?? -1]
              if (!r || !r[k] || STATE_SERIES.slice(i + 1).some(([n]) => r[n] > 0)) return null
              return <text x={Number(p.x) + Number(p.width) + 6} y={Number(p.y) + Number(p.height) / 2} dy="0.35em" fontSize={12} fontWeight={600} fill="#0F172A">{r.total}</text>
            }} />
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

export function AgeChart({ data }: { data: { name: string; pallets: number; color: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 18, right: 4, left: -22, bottom: 0 }}>
        {GRID}<XAxis dataKey="name" {...AXIS} interval={0} /><YAxis allowDecimals={false} {...AXIS} />
        <Tooltip cursor={{ fill: '#F1F5F9' }} content={<Tip fmt={(v) => `${fNum(v)} pallet`} />} />
        <Bar dataKey="pallets" name="Số pallet" radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}>{data.map((d) => <Cell key={d.name} fill={d.color} />)}<LabelList dataKey="pallets" position="top" style={{ fontSize: 12, fontWeight: 600, fill: '#0F172A' }} /></Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Pareto trên một trục phần trăm: cột là tỷ trọng, đường là tỷ trọng lũy kế. */
export function ParetoChart({ data }: { data: { code: string; share: number; cum: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={data} margin={{ top: 18, right: 8, left: -10, bottom: 0 }}>
        {GRID}<XAxis dataKey="code" {...AXIS} /><YAxis domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickFormatter={(v: number) => `${v}%`} {...AXIS} />
        <Tooltip cursor={{ fill: '#F1F5F9' }} content={<Tip fmt={(v) => fPct(v)} />} /><Legend {...LEGEND} />
        <Bar dataKey="share" name="Tỷ trọng" fill={IN_COLOR} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false} />
        <Line dataKey="cum" name="Lũy kế" stroke={OUT_COLOR} strokeWidth={2} dot={{ r: 4, fill: OUT_COLOR, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
export function RateChart({ data, name, unit, color = IN_COLOR, max }: { data: { name: string; value: number }[]; name: string; unit: string; color?: string; max?: number }) {
  const f = (v: number) => `${fNum(v, unit === '%' || unit === ' giây' ? 1 : 0)}${unit}`
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 18, right: 4, left: -14, bottom: 0 }}>
        {GRID}<XAxis dataKey="name" {...AXIS} interval="preserveStartEnd" /><YAxis {...AXIS} domain={max ? [0, max] : undefined} tickFormatter={(v: number) => fNum(v)} />
        <Tooltip cursor={{ fill: '#F1F5F9' }} content={<Tip fmt={f} />} />
        <Bar dataKey="value" name={name} fill={color} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false}>{data.length <= 8 && <LabelList dataKey="value" position="top" formatter={(v: unknown) => f(Number(v))} style={{ fontSize: 11, fontWeight: 600, fill: '#0F172A' }} />}</Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
export function Spark({ data, color = '#1E3A8A' }: { data: number[]; color?: string }) {
  const lo = Math.min(...data); const hi = Math.max(...data); const k = hi - lo || 1
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${22 - ((v - lo) / k) * 20}`).join(' ')
  return <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-20" aria-hidden><polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" /></svg>
}
