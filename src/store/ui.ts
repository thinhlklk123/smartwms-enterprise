import { create } from 'zustand'

export const PAGES = ['dashboard', 'inbound', 'outbound', 'map', 'inventory', 'manage', 'overview', 'tower', 'reports', 'master', 'sorting', 'scanner'] as const
export type Page = (typeof PAGES)[number]
/** Đối tượng cần mở sẵn khi chuyển màn hình. */
export interface Focus { asn?: string; order?: string; loc?: string; lpn?: string; count?: string; tab?: string; sku?: string }
export interface Toast { id: number; tone: 'ok' | 'err' | 'warn'; msg: string }
interface AskBase { title: string; body?: string; confirm: string; danger?: boolean }
export interface Ask extends AskBase { reason?: { label: string; suggestions: string[] }; resolve: (v: string | null) => void }
export interface PrintDoc { title: string; file: string; node: React.ReactNode }

const fromHash = (): Page => {
  const h = location.hash.slice(1) as Page
  return PAGES.includes(h) ? h : 'dashboard'
}

export type ScanTask = 'HOME' | 'PUTAWAY' | 'PICK' | 'COUNT' | 'MOVE'
export interface ScanStart { task: ScanTask; lpn?: string; doc?: string }

interface Ui {
  /** Việc mà màn hình khác giao cho máy quét. */
  scanStart: ScanStart | null
  startScan: (x: ScanStart) => void
  page: Page
  focus: Focus
  navOpen: boolean
  drawer: { loc?: string; lpn?: string } | null
  search: boolean
  scannerDock: boolean
  toasts: Toast[]
  ask: Ask | null
  print: PrintDoc | null
  life: string | null
  go: (page: Page, focus?: Focus) => void
  toast: (tone: Toast['tone'], msg: string) => void
  dropToast: (id: number) => void
}
let tid = 1
export const useUi = create<Ui>((set, get) => ({
  page: fromHash(), focus: {}, navOpen: window.innerWidth >= 1180, drawer: null, search: false, scannerDock: false, toasts: [], ask: null, print: null, life: null,
  go: (page, focus = {}) => {
    if (location.hash.slice(1) !== page) history.pushState(null, '', `#${page}`)
    set({ page, focus, drawer: focus.loc || focus.lpn ? (page === 'map' ? { loc: focus.loc, lpn: focus.lpn } : null) : null, search: false })
    window.scrollTo(0, 0)
  },
  scanStart: null,
  // Màn hình rộng: mở máy quét bên phải để vừa quét vừa thấy phiếu đổi theo. Màn hình nhỏ: mở toàn màn hình
  startScan: (x) => { set({ scanStart: x }); if (window.innerWidth >= 1024) set({ scannerDock: true }); else get().go('scanner') },
  toast: (tone, msg) => {
    const id = tid++
    set({ toasts: [...get().toasts.slice(-2), { id, tone, msg }] })
    setTimeout(() => get().dropToast(id), tone === 'err' ? 8000 : 4500)
  },
  dropToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))
window.addEventListener('popstate', () => useUi.setState({ page: fromHash(), focus: {}, drawer: null }))
window.addEventListener('hashchange', () => { const page = fromHash(); if (page !== useUi.getState().page) useUi.setState({ page, focus: {}, drawer: null }) })

/** Hộp thoại xác nhận trong trang, không dùng window.confirm. */
export const askConfirm = (o: AskBase) => new Promise<boolean>((r) => useUi.setState({ ask: { ...o, resolve: (v) => r(v !== null) } }))
export const askReason = (o: AskBase & { label: string; suggestions: string[] }) =>
  new Promise<string | null>((resolve) => useUi.setState({ ask: { ...o, reason: { label: o.label, suggestions: o.suggestions }, resolve } }))
