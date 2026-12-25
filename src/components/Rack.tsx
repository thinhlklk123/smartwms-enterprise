import { memo, useMemo } from 'react'
import { Wrench } from 'lucide-react'
import type { Loc, Pallet, WmsState } from '../types'
import { daysLeft, fNum } from '../lib/format'
import { onRack } from '../lib/rules'
import { palletState, STATE_INFO, type CellState } from '../lib/selectors'
import { mix, skuColor } from '../lib/colors'
import { pendingCells, useCrane } from '../store/crane'
import { cx } from './ui'

export type MapMode = 'status' | 'abc' | 'sku' | 'load'
export const MODE_NAME: Record<MapMode, string> = { status: 'hạn dùng', abc: 'nhóm ABC', sku: 'mặt hàng', load: 'tải trọng' }
export const STATUS_FILL: Record<CellState, { bg: string; fg: string; bd: string }> = {
  OK: { bg: '#DCFCE7', fg: '#14532D', bd: '#86EFAC' },
  NEAR: { bg: '#FEF3C7', fg: '#78350F', bd: '#FBBF24' },
  EXPIRED: { bg: '#FEE2E2', fg: '#7F1D1D', bd: '#F87171' },
  HOLD: { bg: '#EDE9FE', fg: '#4C1D95', bd: '#A78BFA' },
}
export const ABC_FILL = { A: { bg: '#1E3A8A', fg: '#fff' }, B: { bg: '#7E9BDB', fg: '#0F172A' }, C: { bg: '#D6E0F5', fg: '#0F172A' } }
export const loadColor = (pct: number) => mix('#EAF0FB', '#1E3A8A', Math.min(1, Math.max(0, (pct - 40) / 60)))

function paint(p: Pallet, l: Loc, s: WmsState, mode: MapMode, codes: string[]) {
  const st = palletState(p, s)
  if (mode === 'status') { const f = STATUS_FILL[st]; const d = daysLeft(p.exp); return { bg: f.bg, fg: f.fg, bd: f.bd, sub: st === 'HOLD' ? 'QA' : `${d}`, unit: st === 'HOLD' ? '' : 'ng' } }
  if (mode === 'abc') { const a = s.skus.find((k) => k.code === p.sku)?.abc ?? 'C'; return { ...ABC_FILL[a], bd: ABC_FILL[a].bg, sub: a, unit: '' } }
  if (mode === 'sku') { const c = skuColor(codes, p.sku); return { bg: mix(c, '#FFFFFF', 0.72), fg: '#0F172A', bd: c, sub: `${p.cases}`, unit: 'th' } }
  const pct = (p.weight / l.maxWeight) * 100
  return { bg: loadColor(pct), fg: pct > 80 ? '#fff' : '#0F172A', bd: loadColor(pct), sub: `${fNum(pct)}%`, unit: '' }
}

export const Rack = memo(function Rack({ row, s, mode, selected, hot, onSelect, tall }: {
  row: string; s: WmsState; mode: MapMode; selected?: string | null; hot?: Set<string> | null; onSelect: (loc: string) => void; tall?: boolean
}) {
  const crane = useCrane()
  const pend = useMemo(() => pendingCells(crane), [crane.job, crane.leg, crane.queue])
  const at = useMemo(() => new Map(s.pallets.filter(onRack).map((p) => [p.loc!, p])), [s.pallets])
  const locs = useMemo(() => new Map(s.locs.filter((l) => l.row === row).map((l) => [`${l.bay}-${l.level}`, l])), [s.locs, row])
  const codes = s.skus.map((k) => k.code)
  const here = crane.row === row
  const h = tall ? 62 : 48
  return (
    <div className="@container flex min-w-[430px]" data-rack={row}>
      <div className="flex w-7 shrink-0 flex-col text-2xs text-mute">
        {[6, 5, 4, 3, 2, 1].map((n) => <span key={n} className="grid place-items-center" style={{ height: h }}>T{n}</span>)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative border-b-2 border-slate-400">
          {[6, 5, 4, 3, 2, 1].map((lv) => (
            <div key={lv} className="grid grid-cols-11" style={{ height: h }}>
              <div className={cx('grid place-items-center text-2xs', lv === 1 ? 'm-[2px] !place-items-start justify-center rounded border border-slate-300 bg-slate-100 pt-0.5 font-medium text-sub' : '')}>{lv === 1 ? 'I/O' : ''}</div>
              {Array.from({ length: 10 }, (_, i) => {
                const l = locs.get(`${i + 1}-${lv}`)
                if (!l) return <span key={i} />
                const p = at.get(l.id)
                const wait = pend.get(l.id)
                const c = p && paint(p, l, s, mode, codes)
                const dim = hot ? !hot.has(l.id) : false
                const label = `Ô ${l.id}: ${p ? `${p.lpn}, ${p.sku}, ${STATE_INFO[palletState(p, s)].name}, ${daysLeft(p.exp)} ngày${p.allocatedTo ? `, giữ cho ${p.allocatedTo}` : ''}` : l.maintenance ? 'khóa bảo trì' : 'trống'}`
                return (
                  <button key={i} type="button" data-loc={l.id} data-lpn={p?.lpn} aria-label={label} title={label} onClick={() => onSelect(l.id)}
                    className={cx('relative m-[2px] flex scroll-my-24 min-w-0 flex-col items-center justify-center overflow-hidden rounded border leading-tight transition-opacity hover:brightness-95',
                      !p && !l.maintenance && !wait && 'border-dashed border-line-2 bg-white text-slate-400', l.maintenance && 'hatch border-slate-400 text-slate-600',
                      wait && 'border-dashed !border-sky-500', dim && 'opacity-25', selected === l.id && 'z-10 outline-3 outline-act')}
                    style={c ? { background: c.bg, color: c.fg, borderColor: c.bd, boxShadow: p?.allocatedTo ? 'inset 0 0 0 2px #0284C7' : undefined, opacity: wait?.act === 'place' ? 0.35 : undefined } : undefined}>
                    {p ? <><b className="text-xs font-semibold">{p.sku}</b>{tall && <span className="text-2xs opacity-90">{p.lpn.slice(3)}</span>}<span className="text-2xs whitespace-nowrap opacity-90">{c!.sub}{c!.unit && <span className="hidden @[540px]:inline"> {c!.unit}</span>}</span></>
                      : l.maintenance ? <Wrench size={14} aria-hidden /> : wait ? <span className="text-2xs font-medium text-sky-700">{wait.sku}<br />lấy ra</span> : <span className="text-2xs">{tall ? 'trống' : ''}</span>}
                  </button>
                )
              })}
            </div>
          ))}
          {/* Cần cẩu: cột chạy trục ngang, bàn nâng chạy trục đứng, hai chuyển động đồng thời */}
          <div aria-hidden className="pointer-events-none absolute inset-y-0 z-10" style={{ left: `${((crane.bay + 0.5) / 11) * 100}%`, transition: `left ${crane.dx}s linear`, opacity: here ? 1 : 0.18 }}>
            <div className="absolute inset-y-0 -left-[2px] w-1 rounded bg-side/80" />
            <div className="absolute -top-1.5 -left-2.5 h-1.5 w-5 rounded-sm bg-side" />
            <div className="absolute -bottom-1 -left-3.5 h-1.5 w-7 rounded-sm bg-side" />
            <div className="absolute -left-[17px] flex h-[26px] w-[34px] translate-y-1/2 flex-col justify-end" style={{ bottom: `${((crane.level - 0.5) / 6) * 100}%`, transition: `bottom ${crane.dy}s linear` }}>
              {crane.carrying && <span className="mx-auto grid h-[17px] w-[28px] place-items-center rounded-[2px] bg-act text-[9px] font-semibold text-white">{crane.carrying.slice(0, 3)}</span>}
              <span className="h-1.5 rounded-sm bg-act" />
            </div>
          </div>
        </div>
        <div className="mt-1 grid grid-cols-11 text-center text-2xs text-mute"><span>Gốc</span>{Array.from({ length: 10 }, (_, i) => <span key={i}>{String(i + 1).padStart(2, '0')}</span>)}</div>
      </div>
    </div>
  )
})

/** Sơ đồ thu nhỏ dùng trong khung cần cẩu nổi ở các màn hình khác. */
export function MiniCrane() {
  const c = useCrane()
  const target = c.job?.legs[c.leg]
  return (
    <div className="relative h-[66px] w-full overflow-hidden rounded bg-slate-100" aria-hidden>
      <div className="absolute inset-0 grid grid-cols-11 grid-rows-6 gap-px p-px">
        {Array.from({ length: 66 }, (_, i) => { const bay = i % 11; const lv = 6 - Math.floor(i / 11); return <i key={i} className={cx('rounded-[1px]', bay === 0 ? '' : target?.bay === bay && target.level === lv ? 'bg-orange-300' : 'bg-white')} /> })}
      </div>
      <div className="absolute inset-y-0" style={{ left: `${((c.bay + 0.5) / 11) * 100}%`, transition: `left ${c.dx}s linear` }}>
        <i className="absolute inset-y-0 -left-px w-0.5 bg-side" />
        <i className="absolute -left-2 h-2 w-4 translate-y-1/2 rounded-sm bg-act" style={{ bottom: `${((c.level - 0.5) / 6) * 100}%`, transition: `bottom ${c.dy}s linear` }} />
      </div>
    </div>
  )
}
