import { create } from 'zustand'
import { BUILD, onWeb } from '../lib/env'
import { useUi } from './ui'

/**
 * Website có bản mới thì trang đang mở cũng đổi theo: đang rảnh thì tự tải lại, đang thao tác thì hiện nút để bấm khi tiện.
 * Dữ liệu kho nằm trong trình duyệt nên tải lại không mất gì.
 */
export const useUpdate = create<{ ready: boolean }>(() => ({ ready: false }))
const MARK = 'smartwms-ban-moi'

export function watchUpdate() {
  if (!onWeb() || BUILD === 'dev') return
  let touched = Date.now()
  for (const e of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(e, () => { touched = Date.now() }, { passive: true })
  const busy = () => { const u = useUi.getState(); return !!(u.ask || u.print || u.life || u.search || u.scannerDock || u.page === 'scanner') }
  const check = async () => {
    if (document.hidden) return
    const v = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ v: string }>).then((x) => x.v, () => '')
    if (!v || v === BUILD) return
    useUpdate.setState({ ready: true })
    // Mỗi bản chỉ tự tải lại một lần, tránh lặp khi trình duyệt còn giữ trang cũ
    if (Date.now() - touched < 60000 || busy() || sessionStorage.getItem(MARK) === v) return
    sessionStorage.setItem(MARK, v)
    location.reload()
  }
  setInterval(() => void check(), 60000)
  document.addEventListener('visibilitychange', () => void check())
}
