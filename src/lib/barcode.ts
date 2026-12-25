import qrcode from 'qrcode-generator'

/** Mã QR dạng đường dẫn SVG, mỗi mô-đun một ô vuông đơn vị, viền trắng 4 mô-đun theo ISO/IEC 18004. */
export function qrPath(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`
  return { size: n + 8, d }
}

const PATTERNS = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ')

/** Code 128 bộ B: ký tự bắt đầu 104, ký tự kiểm tra modulo 103, ký tự kết thúc 106. */
export function code128(text: string) {
  const vals = [...text].map((ch) => {
    const v = ch.charCodeAt(0) - 32
    if (v < 0 || v > 94) throw new Error(`Code 128 B không mã hóa được ký tự "${ch}"`)
    return v
  })
  const check = (104 + vals.reduce((s, v, i) => s + v * (i + 1), 0)) % 103
  const bars: { x: number; w: number }[] = []
  let x = 10
  for (const code of [104, ...vals, check, 106]) {
    [...PATTERNS[code]].forEach((w, i) => { if (i % 2 === 0) bars.push({ x, w: Number(w) }); x += Number(w) })
  }
  return { width: x + 10, bars }
}
