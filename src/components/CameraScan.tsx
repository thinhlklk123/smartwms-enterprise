import { useEffect, useRef, useState } from 'react'
import { Camera, Flashlight, ImageUp, Scan, SwitchCamera, X } from 'lucide-react'
import { isPhone, LIVE_CAMERA } from '../lib/env'
import { decodeFrame, decodeImage } from '../lib/scan'
import { useUi } from '../store/ui'
import { Button, cx } from './ui'

const WHY: Record<string, string> = {
  NotAllowedError: 'Camera chưa được cho phép ở đây. Hãy cho phép camera trong trình duyệt, hoặc chụp ảnh nhãn bằng nút bên dưới.',
  NotFoundError: 'Máy này không có camera. Dùng điện thoại, hoặc gõ mã in dưới nhãn.',
  NotReadableError: 'Ứng dụng khác đang dùng camera. Đóng ứng dụng đó rồi bật lại.',
}
const canLive = () => !!navigator.mediaDevices?.getUserMedia
/** Ô quét: camera chạy liên tục, đọc được mã thì gọi `onCode`. Cùng một mã chỉ báo lại khi đã rời khung hình. */
export function CameraScan({ onCode, tone }: { onCode: (code: string) => void; tone: 'ok' | 'err' | 'warn' | 'idle' }) {
  const [on, setOn] = useState(false)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [mirror, setMirror] = useState(false)
  const [torch, setTorch] = useState<boolean | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack | null>(null)
  const send = useRef(onCode)
  send.current = onCode

  useEffect(() => {
    if (!on) return
    let stop = false
    let stream: MediaStream | null = null
    let last = ''
    let seen = 0
    const tick = async () => {
      if (stop) return
      const code = video.current ? await decodeFrame(video.current, 900, 0.86).catch(() => null) : null
      if (stop) return
      const now = Date.now()
      if (code && code !== last) { last = code; seen = now; send.current(code) } else if (code) seen = now
      else if (last && now - seen > 1500) last = ''
      setTimeout(tick, 90)
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } }).then(async (m) => {
      if (stop) { m.getTracks().forEach((t) => t.stop()); return }
      stream = m
      const t = m.getVideoTracks()[0]
      track.current = t
      setMirror(t.getSettings().facingMode === 'user' || (!t.getSettings().facingMode && !/Android|iPhone|iPad/i.test(navigator.userAgent)))
      setTorch((t.getCapabilities?.() as { torch?: boolean } | undefined)?.torch ? false : null)
      video.current!.srcObject = m
      await video.current!.play().catch(() => undefined)
      void tick()
    }, (e: DOMException) => { if (!stop) { setOn(false); setError(WHY[e.name] ?? 'Không mở được camera. Hãy chụp ảnh nhãn hoặc gõ mã.') } })
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); track.current = null }
  }, [on, facing])

  const open = () => { setError(''); if (canLive()) setOn(true); else setError(WHY.NotAllowedError) }
  const photo = async (f?: File) => {
    if (!f) return
    const code = await decodeImage(f).catch(() => null)
    if (code) { setError(''); onCode(code) } else useUi.getState().toast('warn', 'Ảnh chưa rõ mã. Chụp gần hơn, đủ sáng và lấy trọn mã QR.')
  }
  const line = { ok: 'border-green-400', err: 'border-red-500', warn: 'border-amber-400', idle: 'border-white' }[tone]
  if (on) return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black">
      <video ref={video} playsInline muted aria-label="Hình từ camera" className={cx('size-full object-cover', mirror && '-scale-x-100')} />
      <div aria-hidden className={cx('pointer-events-none absolute inset-x-[12%] inset-y-[10%] rounded-xl border-4 transition-colors', line)} />
      <p className="absolute inset-x-0 bottom-2 text-center text-xs font-medium text-white [text-shadow:0_1px_3px_#000]">Đưa mã QR hoặc mã vạch vào khung</p>
      <div className="absolute top-2 right-2 flex gap-1.5">
        {torch !== null && <Button icon={Flashlight} aria-label="Đèn" aria-pressed={torch} onClick={() => { void track.current?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch) }} />}
        <Button icon={SwitchCamera} aria-label="Đổi camera trước, sau" onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')} />
        <Button icon={X} aria-label="Tắt camera" onClick={() => setOn(false)} />
      </div>
    </div>
  )
  const pick = <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = '' }} />
  const big = 'flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-navy bg-navy-soft px-4 py-6 text-navy hover:bg-[#DDE7F9]'
  if (!LIVE_CAMERA) return (
    <label className={cx(big, 'focus-within:ring-2 focus-within:ring-navy')}>
      <Camera size={48} strokeWidth={1.5} aria-hidden />
      <b className="text-lg font-semibold">{isPhone ? 'Chụp nhãn để quét' : 'Chọn ảnh nhãn để quét'}</b>
      {pick}
    </label>
  )
  return (
    <div>
      <button type="button" onClick={open} className={big}>
        <span className="relative"><Scan size={60} strokeWidth={1.4} aria-hidden /><Camera size={26} className="absolute inset-0 m-auto" aria-hidden /></span>
        <b className="text-lg font-semibold">Bật camera để quét</b>
      </button>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {error && <label className="mt-2 flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line-2 bg-white font-medium hover:bg-slate-50"><ImageUp size={17} aria-hidden />Chụp ảnh nhãn{pick}</label>}
    </div>
  )
}
