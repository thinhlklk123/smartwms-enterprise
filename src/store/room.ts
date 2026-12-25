import type { DocRef, Snap } from './sync'

/**
 * Kho dùng chung trên website. Mỗi mã nối ứng với một bản ghi ở `/api/kho/<mã>`; máy chủ chỉ cất và trả bản ghi,
 * mọi quy tắc nghiệp vụ vẫn chạy trên từng máy. Trình duyệt hỏi máy chủ theo nhịp, thưa dần khi kho không đổi.
 */
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE = /^[A-HJ-NP-Z2-9]{6}$/
const KEY = 'smartwms-ma-noi'
const LIVE = 12 * 3600e3

export const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((x) => ABC[x % ABC.length]).join('')
export const roomLink = (code: string) => `${location.origin}${location.pathname}?kho=${code}#scanner`
export function keepRoom(code: string) { try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })) } catch { /* không lưu được thì tải lại trang phải nối lại */ } }
export function forgetRoom() {
  try { localStorage.removeItem(KEY) } catch { /* bộ nhớ bị chặn */ }
  if (location.search.includes('kho=')) history.replaceState(null, '', location.pathname + location.hash)
}
/** Mã nối của trang này: lấy từ đường link vừa quét, không có thì lấy mã đang dùng dở trong 12 giờ gần nhất. */
export function savedRoom(): { code: string; fresh: boolean } | null {
  let old = ''
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code: string; at: number } | null; if (x && CODE.test(x.code) && Date.now() - x.at < LIVE) old = x.code } catch { /* bản ghi hỏng */ }
  const link = new URLSearchParams(location.search).get('kho')?.toUpperCase() ?? ''
  if (CODE.test(link)) return { code: link, fresh: link !== old }
  return old ? { code: old, fresh: false } : null
}

const snap = (x?: Record<string, unknown>): Snap => ({ exists: !!x, data: () => x, metadata: { fromCache: false, hasPendingWrites: false } })
/** `online` báo mỗi lần gọi máy chủ được hay không. */
export function httpDoc(code: string, online: (ok: boolean) => void): DocRef {
  const url = `/api/kho/${code}`
  let seen = ''
  let turn = 0
  let moved = Date.now()
  let wake = () => {}
  return {
    async set(x) {
      turn++
      const r = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) })
      turn++
      if (!r.ok) throw new Error(`Máy chủ trả lời ${r.status}`)
      seen = `${String(x.by)}:${String(x.rev)}`
      moved = Date.now()
      wake()
    },
    onSnapshot(next) {
      let stop = false
      let timer = 0
      let asking = false
      const pause = () => { const still = Date.now() - moved; return document.hidden ? 8000 : still > 18e5 ? 15000 : still > 3e5 ? 4000 : 1500 }
      const ask = async () => {
        clearTimeout(timer)
        if (stop || asking) return
        asking = true
        const at = turn
        try {
          const r = await fetch(`${url}?co=${encodeURIComponent(seen)}`, { cache: 'no-store' })
          if (r.status !== 200 && r.status !== 204 && r.status !== 404) throw new Error(String(r.status))
          const x = r.status === 200 ? ((await r.json()) as Record<string, unknown>) : undefined
          online(true)
          // Máy này vừa ghi trong lúc chờ trả lời: câu trả lời đã cũ, hỏi lại
          if (!stop && at === turn && r.status !== 204) {
            if (x) { seen = `${String(x.by)}:${String(x.rev)}`; moved = Date.now() }
            next(snap(x))
          }
        } catch { if (!stop) online(false) }
        asking = false
        if (!stop) timer = window.setTimeout(() => void ask(), at === turn ? pause() : 0)
      }
      wake = () => { clearTimeout(timer); timer = window.setTimeout(() => void ask(), 1500) }
      const back = () => { if (!document.hidden) void ask() }
      document.addEventListener('visibilitychange', back)
      void ask()
      return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back) }
    },
  }
}
