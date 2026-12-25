import { create } from 'zustand'
import { CLAUDE_LINK, host } from './env'

/** Lưu tệp: dùng Blob khi chạy độc lập, dùng khả năng tải xuống của Claude khi chạy trong artifact. */
export type SaveResult = 'saved' | 'cancelled' | 'unavailable'
interface Downloads { save(x: { filename: string; data: string | Blob }): Promise<unknown> }

const downloads = host()?.use('downloads').catch(() => null) as Promise<Downloads | null> | undefined
/** `save`: trang có cho tải tệp không. Người mở link công khai của Claude thì không. */
export const useFiles = create<{ save: boolean }>(() => ({ save: !CLAUDE_LINK || !!downloads }))
void downloads?.then((d) => useFiles.setState({ save: !!d }))

export const isEmbedded = () => { try { return window.self !== window.top || !!host()?.use } catch { return true } }

export async function saveFile(filename: string, mime: string, content: string): Promise<SaveResult> {
  if (downloads) {
    // Nền tảng có thể trả lời rất lâu khi người xem không đăng nhập
    const dl = await Promise.race([downloads, new Promise<null>((r) => setTimeout(r, 4000, null))])
    if (!dl) return 'unavailable'
    try { await dl.save({ filename, data: new Blob([content], { type: mime }) }); return 'saved' } catch { return 'cancelled' }
  }
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'saved'
}

/** Chép văn bản; trình duyệt chặn cách mới thì dùng cách cũ. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { /* thử cách bên dưới */ }
  const box = document.createElement('textarea')
  box.value = text
  box.className = 'fixed -left-full'
  document.body.append(box)
  box.select()
  const ok = document.execCommand('copy')
  box.remove()
  return ok
}

type Cell = string | number | null | undefined
const cell = (v: Cell, comma: boolean) => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return comma ? String(v).replace('.', ',') : String(v)
  return /^[=+\-@]/.test(v) ? `'${v}` : v
}
/**
 * CSV cho Excel tiếng Việt: BOM UTF-8 ở đầu tệp, không thêm dòng `sep=` vì dòng đó khiến Excel bỏ qua BOM và vỡ dấu.
 * Phân cách bằng dấu phẩy thì số thập phân dùng dấu chấm; phân cách bằng chấm phẩy thì dùng dấu phẩy.
 */
export function toCsv(head: string[], rows: Cell[][], sep: ',' | ';' = ',') {
  const q = (v: Cell) => { const s = cell(v, sep === ';'); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return '\uFEFF' + [head.map(q).join(sep), ...rows.map((r) => r.map(q).join(sep))].join('\r\n')
}
/** Bảng để dán thẳng vào Excel: các cột cách nhau bằng dấu tab. */
export const toTsv = (head: string[], rows: Cell[][], sep: ',' | ';' = ',') => [head, ...rows].map((r) => r.map((v) => cell(v, sep === ';').replace(/\s+/g, ' ')).join('\t')).join('\n')
