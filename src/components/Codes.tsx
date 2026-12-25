import { useMemo } from 'react'
import { code128, qrPath } from '../lib/barcode'

export function Qr({ text, size = 116 }: { text: string; size?: number }) {
  const q = useMemo(() => qrPath(text), [text])
  return <svg role="img" aria-label={`Mã QR ${text}`} width={size} height={size} viewBox={`0 0 ${q.size} ${q.size}`} shapeRendering="crispEdges"><rect width={q.size} height={q.size} fill="#fff" /><path d={q.d} fill="#000" /></svg>
}
export function Barcode({ text, height = 46, scale = 1.5, caption = true }: { text: string; height?: number; scale?: number; caption?: boolean }) {
  const b = useMemo(() => code128(text), [text])
  return (
    <figure style={{ margin: 0, display: 'inline-block', maxWidth: '100%', textAlign: 'center' }}>
      <svg role="img" aria-label={`Mã vạch Code 128 ${text}`} width={b.width * scale} height={height} viewBox={`0 0 ${b.width} ${height}`} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ maxWidth: '100%', display: 'block' }}>
        <rect width={b.width} height={height} fill="#fff" />{b.bars.map((r) => <rect key={r.x} x={r.x} width={r.w} height={height} fill="#000" />)}
      </svg>
      {caption && <figcaption style={{ fontSize: 12, letterSpacing: 1 }}>{text}</figcaption>}
    </figure>
  )
}
