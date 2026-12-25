import { useState } from 'react'
import { Hand, PackageSearch, RotateCcw } from 'lucide-react'
import { sortParcel, SORTER, SHAPE, type Shape, type Sorter } from '../lib/sorting'
import { fNum } from '../lib/format'
import { PageHead } from '../components/Shell'
import { Button, Card, Check2, cx, Field, NumInput, Select } from '../components/ui'

const SAMPLES: { name: string; kg: number; shape: Shape }[] = [
  { name: 'Bao tải mềm 35 kg', kg: 35, shape: 'BAG' }, { name: 'Hộp giày 1,2 kg', kg: 1.2, shape: 'BOX' }, { name: 'Ống áp phích 0,3 kg', kg: 0.3, shape: 'ROUND' },
]
interface Done { id: number; name: string; to: Sorter }

/** Chọn hệ thống chia cho từng kiện theo khối lượng và hình dạng. Không ảnh hưởng tồn kho. */
export function Sorting() {
  const [kg, setKg] = useState(1.2)
  const [shape, setShape] = useState<Shape>('BOX')
  const [readable, setReadable] = useState(true)
  const [done, setDone] = useState<Done[]>([])
  const [why, setWhy] = useState('')
  const bad = !(kg > 0 && kg <= 200)
  const run = (name: string, w: number, f: Shape, ok = true) => {
    const r = sortParcel(w, f, ok)
    setWhy(`${name}: ${SORTER[r.to].name}. ${r.why}`)
    setDone((d) => [...d, { id: d.length, name, to: r.to }])
  }
  const last = done[done.length - 1]
  return (
    <>
      <PageHead manage title="Chia chọn kiện hàng" sub="Nhập một kiện, xem kiện đó đi máy nào và vì sao" />
      <div className="grid items-start gap-5 @[900px]:grid-cols-[360px_minmax(0,1fr)]">
        <Card title="Kiện hàng">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Khối lượng (kg)" error={bad ? 'Từ trên 0 đến 200 kg' : null}><NumInput digits={2} value={kg} onChange={setKg} /></Field>
            <Field label="Hình dạng"><Select value={shape} onChange={(e) => setShape(e.target.value as Shape)} options={(Object.keys(SHAPE) as Shape[]).map((x) => ({ value: x, label: SHAPE[x] }))} /></Field>
          </div>
          <div className="mt-3"><Check2 checked={readable} onChange={setReadable}>Nhãn đọc được</Check2></div>
          <Button className="mt-4 w-full" size="lg" variant="action" icon={PackageSearch} disabled={bad} onClick={() => run(`${SHAPE[shape]} ${fNum(kg, 2)} kg`, kg, shape, readable)}>Chia kiện này</Button>
          <p className="mt-5 mb-2 font-medium">Kiện mẫu</p>
          <div className="space-y-2">{SAMPLES.map((x) => <Button key={x.name} className="w-full !justify-start" onClick={() => run(x.name, x.kg, x.shape)}>{x.name}</Button>)}</div>
        </Card>
        <div className="space-y-3">
          {(Object.keys(SORTER) as Sorter[]).map((k) => {
            const list = done.filter((d) => d.to === k)
            const hit = last?.to === k
            return (
              <section key={k} data-lane={k} aria-label={SORTER[k].name} className={cx('rounded-2xl border bg-white p-4 shadow-card transition-colors', hit ? 'border-act bg-act-soft' : 'border-line')}>
                <div className="flex items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 text-lg font-semibold">{k === 'HAND' && <Hand size={18} aria-hidden />}{SORTER[k].name}</h2><p className="text-mute">{SORTER[k].note}</p></div><output className="text-2xl font-semibold">{list.length}</output></div>
                {list.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{list.slice(-6).map((d) => <span key={d.id} className={cx('rounded-lg border px-2.5 py-1', d === last ? 'border-act bg-white font-semibold' : 'border-line-2 bg-slate-50')}>{d.name}</span>)}</div>}
              </section>
            )
          })}
          <p role="status" className="min-h-6 font-medium">{why}</p>
          {done.length > 0 && <Button icon={RotateCcw} onClick={() => { setDone([]); setWhy('') }}>Xóa kết quả</Button>}
          <p className="text-xs text-mute">Mốc 0,1 và 30 kg theo phụ lục báo cáo FPTS về Viettel Post (12/2025). Các kiện hàng là giả định, phần này không làm thay đổi tồn kho.</p>
        </div>
      </div>
    </>
  )
}
