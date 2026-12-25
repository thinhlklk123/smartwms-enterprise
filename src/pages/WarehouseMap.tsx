import { useEffect, useMemo, useState } from 'react'
import { Forklift, Play, Search, X } from 'lucide-react'
import { dualCycle, singleCycle, travel } from '../lib/crane'
import { isAvailable, isExpired, onRack, suggestPutaway } from '../lib/rules'
import { palletState, STATE_INFO, type CellState } from '../lib/selectors'
import { fNum, fPct, fSec } from '../lib/format'
import { mix, skuColor } from '../lib/colors'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { enqueueCrane, useCrane } from '../store/crane'
import { useUi } from '../store/ui'
import { ABC_FILL, loadColor, MODE_NAME, Rack, STATUS_FILL, type MapMode } from '../components/Rack'
import { CraneProgress } from '../components/CraneDock'
import { CraneFormula } from '../components/flows'
import { WareTabs } from '../components/Shell'
import { Badge, Button, Card, cx, Field, match, Note, Segmented, Select } from '../components/ui'

export function WarehouseMap() {
  const s = useWms((x) => x.s)
  const { focus, drawer } = useUi()
  const rows = useMemo(() => [...new Set(s.locs.map((l) => l.row))].sort(), [s.locs])
  const [view, setView] = useState('ALL')
  const [mode, setMode] = useState<MapMode>('status')
  const [sku, setSku] = useState(focus.sku ?? '')
  const [q, setQ] = useState('')
  const selPallet = drawer?.lpn ? s.pallets.find((p) => p.lpn === drawer.lpn) : undefined
  const selected = drawer?.loc ?? selPallet?.loc ?? null
  const shown = view === 'ALL' || !rows.includes(view) ? rows : [view]
  useEffect(() => { if (selected && view !== 'ALL' && !selected.startsWith(view)) setView(selected[0]) }, [selected])

  const hot = useMemo(() => {
    if (!sku && !q.trim()) return null
    return new Set(s.pallets.filter((p) => onRack(p) && (!sku || p.sku === sku) && (!q.trim() || match(q, p.lpn, p.lot, p.loc, p.allocatedTo))).map((p) => p.loc!))
  }, [s.pallets, sku, q])
  const find = () => { const hit = s.pallets.find((p) => p.lpn.toLowerCase() === q.trim().toLowerCase()) ?? (hot?.size === 1 ? s.pallets.find((p) => p.loc === [...hot][0]) : undefined); if (hit) useUi.setState({ drawer: { lpn: hit.lpn } }); else if (!hot?.size) useUi.getState().toast('warn', `Không có pallet nào khớp "${q.trim()}" trên kệ.`) }
  useEffect(() => { if (selected) document.querySelector(`[data-loc="${selected}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [selected])
  const pick = (loc: string) => useUi.setState({ drawer: { loc } })
  const rack = s.pallets.filter(onRack)

  const crane = focus.tab === 'crane'
  const Racks = () => (
    <div className={cx('grid gap-6 px-4 pt-5 pb-3', shown.length > 1 && '@[960px]:grid-cols-2')}>
      {shown.map((r) => (
        <div key={r} className="min-w-0"><h3 className="mb-2 font-semibold">Dãy {r}<span className="ml-2 font-normal text-mute">{rack.filter((p) => p.loc!.startsWith(`${r}-`)).length}/{s.locs.filter((l) => l.row === r).length} ô có hàng</span></h3>
          <div className="thin-scroll overflow-x-auto pt-2 pb-1"><Rack row={r} s={s} mode={crane ? 'sku' : mode} selected={selected} hot={hot} onSelect={pick} tall={shown.length === 1} /></div></div>
      ))}
    </div>
  )
  return (
    <div className={cx('@container', drawer && 'lg:pr-[400px]')}>
      <WareTabs tab={crane ? 'crane' : ''} />
      <h1 className="sr-only">{crane ? 'Cần cẩu' : 'Sơ đồ kho'}</h1>
      {crane ? <>
        <Card pad={false}>{Racks()}</Card>
        <div className="mt-5 grid items-start gap-5 @[900px]:grid-cols-2"><CranePanel selected={selected} /><DualPanel selected={selected} /></div>
      </> : (
        <Card pad={false}>
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <span className="relative block w-full sm:w-64"><input aria-label="Tìm trên sơ đồ" className="fld pr-9" value={q} placeholder="Tìm mã pallet, lô, đơn" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} /><button type="button" aria-label="Tìm" onClick={find} className="absolute top-1/2 right-2.5 -translate-y-1/2 text-mute hover:text-navy"><Search size={16} /></button></span>
            <Select aria-label="Làm nổi bật mặt hàng" className="sm:!w-48" value={sku} onChange={(e) => setSku(e.target.value)} options={[{ value: '', label: 'Mọi mặt hàng' }, ...s.skus.map((k) => ({ value: k.code, label: `${k.code} – ${k.name}` }))]} />
            <Select aria-label="Tô màu theo" className="sm:!w-52" value={mode} onChange={(e) => setMode(e.target.value as MapMode)} options={(Object.keys(MODE_NAME) as MapMode[]).map((m) => ({ value: m, label: `Màu theo ${MODE_NAME[m]}` }))} />
            {(sku || q) && <Button variant="ghost" icon={X} onClick={() => { setSku(''); setQ('') }}>Bỏ lọc ({hot?.size ?? 0} ô khớp)</Button>}
            {rows.length > 1 && <div className="@[700px]:ml-auto"><Segmented label="Dãy kệ" value={shown.length > 1 ? 'ALL' : shown[0]} onChange={setView} options={[{ value: 'ALL', label: 'Tất cả' }, ...rows.map((r) => ({ value: r, label: `Dãy ${r}` }))]} /></div>}
          </div>
          {Racks()}
          <Legend mode={mode} />
        </Card>
      )}
    </div>
  )
}

function Legend({ mode }: { mode: MapMode }) {
  const s = useWms((x) => x.s)
  const rack = s.pallets.filter(onRack)
  const codes = s.skus.map((k) => k.code)
  const Box = ({ bg, bd, children }: { bg?: string; bd?: string; children: React.ReactNode }) => <span className="inline-flex items-center gap-1.5"><i className="size-3.5 rounded-[3px] border" style={{ background: bg, borderColor: bd ?? bg }} />{children}</span>
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-line px-4 py-3 text-xs text-sub">
      {mode === 'status' && (Object.keys(STATUS_FILL) as CellState[]).map((k) => <Box key={k} bg={STATUS_FILL[k].bg} bd={STATUS_FILL[k].bd}>{STATE_INFO[k].name}: <b className="text-ink">{rack.filter((p) => palletState(p, s) === k).length}</b></Box>)}
      {mode === 'status' && <span>Số nhỏ trong ô là số ngày còn hạn</span>}
      {mode === 'abc' && (['A', 'B', 'C'] as const).map((a) => <Box key={a} bg={ABC_FILL[a].bg}>Nhóm {a}: <b className="text-ink">{rack.filter((p) => s.skus.find((k) => k.code === p.sku)?.abc === a).length}</b></Box>)}
      {mode === 'sku' && s.skus.map((k) => <Box key={k.code} bg={mix(skuColor(codes, k.code), '#FFFFFF', 0.72)} bd={skuColor(codes, k.code)}>{k.code}: <b className="text-ink">{rack.filter((p) => p.sku === k.code).length}</b></Box>)}
      {mode === 'load' && <span className="inline-flex items-center gap-2">≤ 40%<i className="h-3 w-28 rounded" style={{ background: `linear-gradient(90deg, ${loadColor(40)}, ${loadColor(100)})` }} />100% tải trọng ô</span>}
      <span className="inline-flex items-center gap-1.5"><i className="size-3.5 rounded-[3px] bg-white" style={{ boxShadow: 'inset 0 0 0 2px #0284C7' }} />Đã giữ hàng: <b className="text-ink">{rack.filter((p) => p.allocatedTo).length}</b></span>
      <span className="inline-flex items-center gap-1.5"><i className="hatch size-3.5 rounded-[3px] border border-slate-400" />Bảo trì: <b className="text-ink">{s.locs.filter((l) => l.maintenance).length}</b></span>
      <Box bg="#fff" bd="#CBD5E1">Trống: <b className="text-ink">{s.locs.length - rack.length - s.locs.filter((l) => l.maintenance).length}</b></Box>
    </div>
  )
}

function CranePanel({ selected }: { selected: string | null }) {
  const { job, queue, phase } = useCrane()
  const s = useWms((x) => x.s)
  const st = s.settings
  const demo = s.locs.find((l) => l.id === (selected ?? 'A-05-2'))
  return (
    <Card title="Cần cẩu AS/RS" actions={<Badge tone={job ? 'sky' : 'slate'}>{job ? 'Đang chạy' : 'Chờ lệnh'}</Badge>}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><p className="font-semibold">{job?.label ?? 'Chưa có lệnh'}</p><p className="text-mute" data-testid="crane-phase">{phase}</p></div>
        <Segmented label="Tốc độ mô phỏng" value={String(st.simSpeed)} onChange={(v) => act((d) => ops.setSimSpeed(d, Number(v)), { silent: true })} options={['1', '2', '4', '8'].map((v) => ({ value: v, label: `${v}×` }))} />
      </div>
      {job && <div className="mt-3"><CraneProgress /></div>}
      {queue.length > 0 && <ul className="mt-2 text-xs text-sub">{queue.slice(0, 4).map((j, i) => <li key={i}>Chờ {i + 1}: {j.label} ({fSec(j.seconds)})</li>)}</ul>}
      {demo && <div className="mt-3"><p className="mb-1 text-xs text-mute">{selected ? 'Ô đang chọn' : 'Ví dụ, bấm một ô trên sơ đồ để đổi'}</p><CraneFormula loc={demo} /></div>}
      <p className="mt-3 text-xs text-mute">Ngang {fNum(st.vx, 1)} m/s, nâng {fNum(st.vy, 1)} m/s, gắp hoặc đặt {fNum(st.handling, 1)} giây/lần. Hoạt ảnh nhanh gấp {st.simSpeed} lần, số giây ghi là thời gian thực. Bản mô phỏng dùng một cần cẩu cho mọi dãy.</p>
    </Card>
  )
}

function DualPanel({ selected }: { selected: string | null }) {
  const s = useWms((x) => x.s)
  const busy = useMemo(() => new Map(s.pallets.filter(onRack).map((p) => [p.loc!, p])), [s.pallets])
  const free = s.locs.filter((l) => !busy.has(l.id) && !l.maintenance)
  const full = s.locs.filter((l) => busy.has(l.id))
  const waiting = s.pallets.find((p) => p.zone === 'STAGING')
  const order = s.orders.find((o) => o.status === 'PICKING' && o.picks.some((k) => !k.picked))
  const next = order?.picks.find((k) => !k.picked)
  const best = waiting && suggestPutaway(s, waiting, s.skus.find((k) => k.code === waiting.sku)!).best?.loc.id
  const [put, setPut] = useState('')
  const [take, setTake] = useState('')
  const b = s.locs.find((l) => l.id === (take || next?.loc || full.find((l) => l.bay > 5 && isAvailable(busy.get(l.id)!))?.id || full[0]?.id))
  const near = b && [...free].sort((x, y) => travel(x, b, s.settings).t - travel(y, b, s.settings).t)[0]
  const a = s.locs.find((l) => l.id === (put || best || near?.id))
  useEffect(() => { if (!selected) return; const p = busy.get(selected); if (p) { if (!isExpired(p)) setTake(selected) } else if (free.some((l) => l.id === selected)) setPut(selected) }, [selected])
  if (!a || !b) return <Card title="Chu trình đơn và ghép đôi"><Note>Cần ít nhất một ô trống và một ô có hàng để so sánh.</Note></Card>
  const st = s.settings
  const c = dualCycle(a, b, st)
  const real = waiting && next && order && best && a.id === best && b.id === next.loc
  const W = Math.max(c.single, 1)
  return (
    <Card title="Chu trình đơn và ghép đôi" sub="Ghép đôi: vừa cất vừa lấy trong một chuyến">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Cất vào ô"><Select value={a.id} onChange={(e) => setPut(e.target.value)} options={free.map((l) => ({ value: l.id, label: `${l.id} (${fSec(singleCycle(l, st))})` }))} /></Field>
        <Field label="Lấy từ ô"><Select value={b.id} onChange={(e) => setTake(e.target.value)} options={full.map((l) => ({ value: l.id, label: `${l.id} – ${busy.get(l.id)!.lpn} (${fSec(singleCycle(l, st))})` }))} /></Field>
      </div>
      <dl className="mt-3 space-y-2">
        <div><dt className="flex justify-between text-xs"><span className="text-sub">Hai chu trình đơn: {fNum(singleCycle(a, st), 1)} + {fNum(singleCycle(b, st), 1)}</span><b>{fSec(c.single)}</b></dt><dd className="mt-1 flex h-3 gap-0.5"><i className="rounded-l bg-slate-400" style={{ width: `${(singleCycle(a, st) / W) * 100}%` }} /><i className="rounded-r bg-slate-400" style={{ width: `${(singleCycle(b, st) / W) * 100}%` }} /></dd></div>
        <div><dt className="flex justify-between text-xs"><span className="text-sub">Một chu trình ghép đôi, 4 lần gắp/đặt</span><b>{fSec(c.dual)}</b></dt><dd className="mt-1 h-3"><i className="block h-full rounded bg-act" style={{ width: `${(c.dual / W) * 100}%` }} /></dd></div>
      </dl>
      <p className="mt-2 font-semibold" data-testid="dual-saved">Tiết kiệm {fSec(c.saved)}, tương đương {fPct(c.pct)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button icon={Play} onClick={() => enqueueCrane({ label: `Chạy thử ghép đôi ${a.id} → ${b.id}`, seconds: c.dual, test: true, legs: [{ row: a.row, bay: 0, level: 1, act: 'pick', sku: 'THỬ' }, { row: a.row, bay: a.bay, level: a.level, act: 'place', sku: 'THỬ' }, { row: b.row, bay: b.bay, level: b.level, act: 'pick', sku: 'THỬ' }, { row: b.row, bay: 0, level: 1, act: 'place', sku: 'THỬ' }] })}>Chạy thử (không đổi tồn)</Button>
        {waiting && next && order && best && (real
          ? <Button variant="action" perm="inbound.putaway" icon={Forklift} onClick={() => { if (act((d) => ops.dualCommand(d, waiting.lpn, best, '', order.id, next.lpn)).ok) { setPut(''); setTake('') } }}>Cất {waiting.lpn} và lấy {next.lpn}</Button>
          : <Button onClick={() => { setPut(best); setTake(next.loc) }}>Dùng lệnh thật: {waiting.lpn} và {next.lpn}</Button>)}
      </div>
      {!(waiting && next) && <p className="mt-2 text-xs text-mute">Khi có pallet ở Staging và một đơn đang lấy hàng, có thể thực hiện lệnh ghép đôi thật tại đây.</p>}
    </Card>
  )
}
