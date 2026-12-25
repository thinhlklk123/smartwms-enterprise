import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, Forklift } from 'lucide-react'
import { fSec } from '../lib/format'
import { useCrane } from '../store/crane'
import { useWms } from '../store/wms'
import { useUi } from '../store/ui'
import { MiniCrane } from './Rack'
import { Button } from './ui'

export function CraneProgress() {
  const { job, startedAt } = useCrane()
  const speed = useWms((x) => x.s.settings.simSpeed)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!job) return; const t = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(t) }, [job])
  if (!job) return null
  const el = Math.min(job.seconds, Math.max(0, ((now - startedAt) / 1000) * speed))
  return <div><div className="h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-act" style={{ width: `${(el / job.seconds) * 100}%` }} /></div><p className="mt-1 flex justify-between text-xs text-mute"><span>{fSec(el)}</span><span>{fSec(job.seconds)}</span></p></div>
}

/** Khung nổi báo cần cẩu đang chạy, hiện ở mọi màn hình trừ Sơ đồ kho. */
export function CraneDock() {
  const { job, queue, phase } = useCrane()
  const page = useUi((u) => u.page)
  const [min, setMin] = useState(true)
  if (!job || page === 'map' || page === 'scanner') return null
  return (
    <section aria-label="Cần cẩu đang chạy" className="anim-pop fixed bottom-4 left-4 z-20 w-[250px] max-md:hidden rounded-lg border border-line bg-white p-3 shadow-pop lg:left-[max(16px,calc(var(--nav)+16px))] print:hidden">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setMin(!min)}><Forklift size={16} className="text-act" aria-hidden /><b className="min-w-0 flex-1 truncate font-medium">{job.label}</b>{min ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
      {!min && <div className="mt-2 space-y-2"><MiniCrane /><p className="text-xs text-sub">{phase}{queue.length > 0 && `. Còn ${queue.length} lệnh chờ`}</p><CraneProgress /><Button size="sm" className="w-full" onClick={() => useUi.getState().go('map', { tab: 'crane' })}>Xem cần cẩu chạy</Button></div>}
    </section>
  )
}
