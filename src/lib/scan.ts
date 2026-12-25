import jsQR from 'jsqr'
import { BinaryBitmap, HybridBinarizer, RGBLuminanceSource } from '@zxing/library'
import Code128Reader from '@zxing/library/esm/core/oned/Code128Reader'

/**
 * Đọc mã QR và mã vạch Code 128 từ một khung hình.
 * Trình duyệt có sẵn bộ đọc (Chrome trên Android, macOS) thì dùng bộ đọc đó; nơi khác dùng jsQR và ZXing đóng gói kèm.
 */
interface Detector { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
interface DetectorClass { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> }

let native: Promise<Detector | null> | null = null
const getNative = () => (native ??= (async () => {
  const C = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector
  if (!C) return null
  try {
    const ok = await C.getSupportedFormats()
    return ok.includes('qr_code') && ok.includes('code_128') ? new C({ formats: ['qr_code', 'code_128'] }) : null
  } catch { return null }
})())

const c128 = new Code128Reader()
function readCode128(img: ImageData): string | null {
  const { width, height, data } = img
  const gray = new Uint8ClampedArray(width * height)
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8
  try { return c128.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(gray, width, height)))).getText() } catch { return null }
}

const canvas = document.createElement('canvas')
/**
 * Đọc mã trong phần giữa của khung hình (`part`), để không bắt nhầm nhãn nằm bên cạnh.
 * Hình được thu nhỏ trước khi đọc nên điện thoại cũ vẫn quét được nhiều lần mỗi giây.
 */
export async function decodeFrame(src: HTMLVideoElement | ImageBitmap, max = 900, part = 1): Promise<string | null> {
  const w = src instanceof HTMLVideoElement ? src.videoWidth : src.width
  const h = src instanceof HTMLVideoElement ? src.videoHeight : src.height
  if (!w || !h) return null
  const k = Math.min(1, max / (Math.max(w, h) * part))
  canvas.width = Math.round(w * part * k)
  canvas.height = Math.round(h * part * k)
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(src, (w * (1 - part)) / 2, (h * (1 - part)) / 2, w * part, h * part, 0, 0, canvas.width, canvas.height)
  const det = await getNative()
  if (det) { try { return (await det.detect(canvas))[0]?.rawValue ?? null } catch { /* chuyển sang bộ đọc đóng gói */ } }
  const img = g.getImageData(0, 0, canvas.width, canvas.height)
  return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data || readCode128(img)
}

/** Đọc mã từ ảnh chụp, thử vài cỡ vì ảnh điện thoại thường rất lớn. */
export async function decodeImage(file: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(file)
  try {
    for (const m of [1000, 1600, 600]) { const r = await decodeFrame(bmp, m); if (r) return r }
    return null
  } finally { bmp.close() }
}

let audio: AudioContext | null = null
/** Tiếng bíp và rung như máy quét cầm tay: một tiếng cao khi đạt, hai tiếng trầm khi bị chặn. */
export function beep(ok: boolean) {
  try { navigator.vibrate?.(ok ? 60 : [90, 60, 90]) } catch { /* thiết bị không rung */ }
  try {
    audio ??= new AudioContext()
    const play = (at: number, f: number, len: number) => {
      const o = audio!.createOscillator(); const g = audio!.createGain()
      o.type = 'square'; o.frequency.value = f; g.gain.value = 0.05
      o.connect(g).connect(audio!.destination); o.start(audio!.currentTime + at); o.stop(audio!.currentTime + at + len)
    }
    if (ok) play(0, 1760, 0.09); else { play(0, 330, 0.12); play(0.17, 330, 0.12) }
  } catch { /* trình duyệt chưa cho phát âm thanh */ }
}
