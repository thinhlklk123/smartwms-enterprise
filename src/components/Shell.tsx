import { useEffect, useMemo, useRef, useState } from 'react'
import { Bell, Boxes, ChartColumn, ChevronRight, ChevronsLeft, ChevronsRight, Cloud, CloudOff, House, PackageCheck, PackageOpen, RefreshCw, ScanLine, Search, Truck, Warehouse, X, type LucideIcon } from 'lucide-react'
import type { Role } from '../types'
import { ASN_STATUS, DISCLAIMER, DO_STATUS, ROLE } from '../lib/labels'
import { palletState, STATE_INFO, todos, type AlertItem } from '../lib/selectors'
import { inStock, onRack } from '../lib/rules'
import { fDate, fNum, norm } from '../lib/format'
import { setRole } from '../store/ops'
import { act, useWms } from '../store/wms'
import { useIot } from '../store/iot'
import { useSync } from '../store/sync'
import { useUpdate } from '../store/update'
import { inClaude, onWeb } from '../lib/env'
import { useUi, type Focus, type Page } from '../store/ui'
import { BackLink, Badge, Button, cx, Empty, Tabs } from './ui'

/** Năm mục chính. Các màn hình phân tích, thiết bị và cài đặt nằm trong "Quản lý". */
const NAV: { page: Page; name: string; short: string; icon: LucideIcon; group: Page[] }[] = [
  { page: 'dashboard', name: 'Trang chủ', short: 'Trang chủ', icon: House, group: ['dashboard'] },
  { page: 'inbound', name: 'Nhập kho', short: 'Nhập', icon: PackageOpen, group: ['inbound'] },
  { page: 'outbound', name: 'Xuất kho', short: 'Xuất', icon: Truck, group: ['outbound'] },
  { page: 'map', name: 'Kho hàng', short: 'Kho', icon: Boxes, group: ['map', 'inventory'] },
  { page: 'manage', name: 'Quản lý', short: 'Quản lý', icon: ChartColumn, group: ['manage', 'overview', 'tower', 'reports', 'sorting', 'master'] },
]
/** Danh sách đầy đủ màn hình cho ô tìm kiếm Ctrl+K. */
const SCREENS: { page: Page; name: string; focus?: Focus }[] = [
  { page: 'dashboard', name: 'Trang chủ' }, { page: 'inbound', name: 'Nhập kho' }, { page: 'outbound', name: 'Xuất kho' },
  { page: 'map', name: 'Sơ đồ kho' }, { page: 'inventory', name: 'Tồn kho' }, { page: 'inventory', name: 'Chuyển ô và khóa hàng', focus: { tab: 'move' } }, { page: 'inventory', name: 'Kiểm kê', focus: { tab: 'count' } }, { page: 'map', name: 'Cần cẩu và chu trình ghép đôi', focus: { tab: 'crane' } },
  { page: 'scanner', name: 'Quét mã' }, { page: 'overview', name: 'Số liệu kho' }, { page: 'tower', name: 'Thiết bị và sự cố' }, { page: 'reports', name: 'Báo cáo và nhật ký' }, { page: 'sorting', name: 'Chia chọn kiện hàng' }, { page: 'master', name: 'Danh mục và cài đặt' },
]

export function Sidebar() {
  const { page, go, navOpen } = useUi()
  return (
    <aside className={cx('fixed inset-y-0 left-0 z-40 hidden flex-col bg-side text-slate-300 transition-[width] duration-200 md:flex', navOpen ? 'w-[216px]' : 'w-[68px]')}>
      <div className="flex h-16 shrink-0 items-center gap-3 px-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-act text-white"><Warehouse size={20} aria-hidden /></span>
        {navOpen && <span className="min-w-0 leading-tight"><b className="block text-base font-semibold text-white">SmartWMS</b><span className="text-xs text-slate-400">Kho chính HCM-01</span></span>}
      </div>
      <nav aria-label="Menu chính" className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {NAV.map((n) => { const on = n.group.includes(page); return (
          <button key={n.page} type="button" title={navOpen ? undefined : n.name} aria-label={n.name} aria-current={on ? 'page' : undefined} onClick={() => go(n.page)}
            className={cx('flex h-12 w-full items-center gap-3 rounded-lg px-3.5 text-left text-base transition-colors', on ? 'bg-white/12 font-medium text-white' : 'hover:bg-white/6 hover:text-white')}>
            <n.icon size={20} className={cx('shrink-0', on && 'text-orange-400')} aria-hidden />{navOpen && n.name}
          </button>
        ) })}
      </nav>
      <button type="button" aria-label={navOpen ? 'Thu gọn menu' : 'Mở rộng menu'} onClick={() => useUi.setState({ navOpen: !navOpen })} className="flex h-12 shrink-0 items-center justify-center border-t border-white/10 hover:text-white">{navOpen ? <ChevronsLeft size={18} /> : <ChevronsRight size={18} />}</button>
    </aside>
  )
}
/** Thanh dưới màn hình trên điện thoại, nút quét nằm giữa. */
export function BottomBar() {
  const { page, go } = useUi()
  const Item = ({ n }: { n: (typeof NAV)[number] }) => <button type="button" aria-current={n.group.includes(page) ? 'page' : undefined} onClick={() => go(n.page)} className={cx('flex flex-1 flex-col items-center gap-0.5 py-2 text-2xs', n.group.includes(page) ? 'font-semibold text-navy' : 'text-mute')}><n.icon size={22} aria-hidden />{n.short}</button>
  return (
    <nav aria-label="Menu chính" className="fixed inset-x-0 bottom-0 z-30 flex items-end border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      {NAV.slice(0, 2).map((n) => <Item key={n.page} n={n} />)}
      <button type="button" onClick={() => go('scanner')} className="flex flex-1 flex-col items-center gap-0.5 pb-2 text-2xs font-semibold text-act"><span className="-mt-5 grid size-13 place-items-center rounded-full bg-act text-white shadow-pop"><ScanLine size={26} aria-hidden /></span>Quét mã</button>
      {NAV.slice(2, 4).map((n) => <Item key={n.page} n={n} />)}
    </nav>
  )
}

export function Header() {
  const role = useWms((x) => x.s.role)
  const dock = useUi((u) => u.scannerDock)
  const page = useUi((u) => u.page)
  const sync = useSync()
  const scan = () => { if (window.innerWidth < 1024) useUi.getState().go('scanner'); else useUi.setState({ scannerDock: !dock }) }
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-white px-3 sm:gap-3 sm:px-6">
      <button type="button" aria-label="Tìm kiếm" onClick={() => useUi.setState({ search: true })} className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-line-2 bg-slate-50 px-3 text-left text-mute hover:border-slate-400 sm:max-w-[360px]">
        <Search size={17} className="shrink-0" aria-hidden /><span className="flex-1 truncate">Tìm mã pallet, ô kệ, phiếu</span>
      </button>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {sync.state !== 'off' && <span role="status" title={inClaude() ? 'Mở liên kết này trên thiết bị khác để làm chung một kho' : 'Máy khác quét mã nối ở màn hình Quét mã là vào chung kho này'} className={cx('hidden items-center gap-1.5 text-xs whitespace-nowrap xl:inline-flex', sync.state === 'error' ? 'text-amber-700' : 'text-green-700')}>{sync.state === 'error' ? <CloudOff size={16} aria-hidden /> : <Cloud size={16} aria-hidden />}{sync.state === 'on' ? 'Đang dùng chung' : sync.state === 'error' ? 'Chưa đồng bộ' : 'Đang nối'}</span>}
        {page !== 'scanner' && <Button variant="action" icon={ScanLine} className="max-md:hidden" aria-pressed={dock} onClick={scan}>Quét mã</Button>}
        <AlertBell />
        <select value={role} aria-label="Vai trò vận hành" title="Vai trò đang thao tác" onChange={(e) => act((d) => setRole(d, e.target.value as Role), { local: true })} className="fld max-w-[124px] sm:max-w-none sm:!w-auto">
          {(Object.keys(ROLE) as Role[]).map((r) => <option key={r} value={r}>{ROLE[r].name}</option>)}
        </select>
      </div>
    </header>
  )
}

const WARE: { page: Page; tab?: string; name: string }[] = [{ page: 'map', name: 'Sơ đồ' }, { page: 'inventory', name: 'Tồn kho' }, { page: 'inventory', tab: 'move', name: 'Chuyển ô và khóa hàng' }, { page: 'inventory', tab: 'count', name: 'Kiểm kê' }, { page: 'map', tab: 'crane', name: 'Cần cẩu' }]
/** Tab của mục Kho hàng. */
export function WareTabs({ tab }: { tab: string }) {
  const { page, go } = useUi()
  return <div className="mb-5"><Tabs value={`${page}/${tab}`} onChange={(v) => { const w = WARE.find((x) => `${x.page}/${x.tab ?? ''}` === v)!; go(w.page, w.tab ? { tab: w.tab } : {}) }} tabs={WARE.map((w) => ({ value: `${w.page}/${w.tab ?? ''}`, label: w.name }))} /></div>
}

const SEV_DOT = ['', 'bg-red-600', 'bg-amber-500', 'bg-slate-400']
export function AlertBell() {
  const s = useWms((x) => x.s)
  const sensors = useIot((x) => x.items)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const list = useMemo(() => todos(s, sensors), [s, sensors])
  useEffect(() => {
    if (!open) return
    const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', f); document.addEventListener('keydown', f)
    return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', f) }
  }, [open])
  return (
    <div ref={box} className="relative">
      <Button variant="ghost" icon={Bell} aria-label={`Cảnh báo: ${list.length}`} aria-expanded={open} onClick={() => setOpen(!open)} />
      {list.length > 0 && <span data-testid="alert-count" className="pointer-events-none absolute top-0 right-0 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-2xs font-semibold text-white">{list.length}</span>}
      {open && (
        <div className="anim-pop fixed top-16 right-2 z-50 w-[min(400px,calc(100vw-1rem))] overflow-hidden rounded-xl border border-line bg-white shadow-pop sm:absolute sm:top-12 sm:right-0">
          <b className="block border-b border-line px-4 py-3 text-base font-semibold">Cần chú ý</b>
          <TodoList list={list} onPick={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}
export function TodoList({ list, onPick }: { list: AlertItem[]; onPick?: () => void }) {
  if (!list.length) return <Empty title="Không còn việc tồn đọng" icon={PackageCheck} />
  return (
    <ul className="thin-scroll max-h-[60vh] overflow-y-auto">
      {list.map((a) => (
        <li key={a.id}><button type="button" onClick={() => { onPick?.(); useUi.getState().go(a.page, a.focus) }} className="group flex w-full items-center gap-3 border-b border-line px-5 py-3 text-left last:border-0 hover:bg-slate-50">
          <span title={a.sev === 1 ? 'Gấp' : a.sev === 2 ? 'Cần xử lý' : 'Theo dõi'} className={cx('size-2.5 shrink-0 rounded-full', SEV_DOT[a.sev])} />
          <span className="min-w-0 flex-1"><b className="block font-medium">{a.title}</b><span className="block truncate text-xs text-mute">{a.detail}</span></span>
          <ChevronRight size={18} className="shrink-0 text-slate-400 group-hover:text-navy" aria-hidden />
        </button></li>
      ))}
    </ul>
  )
}

interface Hit { key: string; group: string; title: string; sub: string; badge?: React.ReactNode; page: Page; focus: Focus }
export function GlobalSearch() {
  const open = useUi((u) => u.search)
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); useUi.setState({ search: !useUi.getState().search }) } }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])
  return open ? <SearchBox /> : null
}
function SearchBox() {
  const s = useWms((x) => x.s)
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const close = () => useUi.setState({ search: false })
  const hits = useMemo<Hit[]>(() => {
    const n = norm(q.trim())
    if (!n) return SCREENS.map((x) => ({ key: x.name, group: 'Màn hình', title: x.name, sub: '', page: x.page, focus: x.focus ?? {} }))
    const has = (...v: (string | undefined | null)[]) => v.some((x) => x && norm(x).includes(n))
    const name = new Map(s.skus.map((k) => [k.code, k.name]))
    const out: Hit[] = []
    s.pallets.filter((p) => has(p.lpn, p.lot)).slice(0, 8).forEach((p) => out.push({ key: p.lpn, group: 'Pallet (LPN)', title: p.lpn, sub: `${name.get(p.sku)}, ${p.loc ?? 'ngoài kệ'}, HSD ${fDate(p.exp)}`, badge: inStock(p) ? <Badge tone={STATE_INFO[palletState(p, s)].tone}>{STATE_INFO[palletState(p, s)].name}</Badge> : <Badge>Đã rời kho</Badge>, page: 'map', focus: { lpn: p.lpn } }))
    const at = new Map(s.pallets.filter(onRack).map((p) => [p.loc, p.lpn]))
    s.locs.filter((l) => has(l.id)).slice(0, 8).forEach((l) => out.push({ key: l.id, group: 'Vị trí', title: l.id, sub: l.maintenance ? 'Khóa bảo trì' : at.get(l.id) ?? 'Ô trống', page: 'map', focus: { loc: l.id } }))
    s.skus.filter((k) => has(k.code, k.name)).forEach((k) => out.push({ key: k.code, group: 'Mặt hàng (SKU)', title: `${k.code} – ${k.name}`, sub: `${fNum(s.pallets.filter((p) => p.sku === k.code && inStock(p)).length)} pallet tồn`, page: 'inventory', focus: { sku: k.code } }))
    s.asns.filter((a) => has(a.id, a.grnId, a.truck)).slice(0, 6).forEach((a) => out.push({ key: a.id, group: 'Phiếu nhập', title: a.grnId ? `${a.id} / ${a.grnId}` : a.id, sub: `Xe ${a.truck}`, badge: <Badge tone={ASN_STATUS[a.status].tone}>{ASN_STATUS[a.status].name}</Badge>, page: 'inbound', focus: { asn: a.id } }))
    s.orders.filter((o) => has(o.id, o.waybill, o.truck)).slice(0, 6).forEach((o) => out.push({ key: o.id, group: 'Đơn xuất', title: o.id, sub: o.route, badge: <Badge tone={DO_STATUS[o.status].tone}>{DO_STATUS[o.status].name}</Badge>, page: 'outbound', focus: { order: o.id } }))
    s.counts.filter((c) => has(c.id)).forEach((c) => out.push({ key: c.id, group: 'Kiểm kê', title: c.id, sub: c.scope, page: 'inventory', focus: { tab: 'count', count: c.id } }))
    return out
  }, [q, s])
  const cur = Math.min(at, Math.max(0, hits.length - 1))
  const pick = (h?: Hit) => { if (h) useUi.getState().go(h.page, h.focus) }
  useEffect(() => { document.getElementById(`hit-${cur}`)?.scrollIntoView({ block: 'nearest' }) }, [cur])
  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-slate-900/45 p-4 pt-[10vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div role="dialog" aria-modal="true" aria-label="Tìm kiếm toàn cục" className="anim-pop flex max-h-[70vh] w-full max-w-[620px] flex-col self-start overflow-hidden rounded-xl bg-white shadow-pop">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={18} className="text-mute" aria-hidden />
          <input autoFocus value={q} aria-label="Từ khóa" placeholder="Ví dụ: PL-00012, A-04-2, CAM, DO-2026-101" onChange={(e) => { setQ(e.target.value); setAt(0) }}
            onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(hits.length - 1, cur + 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, cur - 1)) } if (e.key === 'Enter') pick(hits[cur]); if (e.key === 'Escape') close() }}
            className="h-12 min-w-0 flex-1 text-base outline-none" />
          <Button variant="ghost" size="sm" icon={X} aria-label="Đóng" onClick={close} />
        </div>
        <ul className="thin-scroll overflow-y-auto py-1">
          {hits.map((h, i) => (
            <li key={h.group + h.key}>
              {hits[i - 1]?.group !== h.group && <p className="px-4 pt-2.5 pb-1 text-xs font-medium text-mute">{h.group}</p>}
              <button id={`hit-${i}`} type="button" onMouseMove={() => i !== cur && setAt(i)} onClick={() => pick(h)} className={cx('flex w-full items-center gap-3 px-4 py-2 text-left', i === cur && 'bg-navy-soft')}>
                <span className="min-w-0 flex-1"><b className="font-medium">{h.title}</b>{h.sub && <span className="block truncate text-xs text-mute">{h.sub}</span>}</span>{h.badge}
              </button>
            </li>
          ))}
          {!hits.length && <Empty title={`Không tìm thấy "${q}"`} icon={PackageCheck}>Thử mã LPN, vị trí dạng A-04-2, mã SKU hoặc số phiếu.</Empty>}
        </ul>
      </div>
    </div>
  )
}

export const Footer = () => <footer className="px-5 pt-2 pb-5 text-center text-xs text-mute">{DISCLAIMER}{onWeb() && <>. <a href="ma-nguon.zip" download className="underline hover:text-navy">Tải mã nguồn</a></>}</footer>
/** Website vừa có bản mới mà trang này còn chạy bản cũ. */
export function UpdateBar() {
  const ready = useUpdate((u) => u.ready)
  return ready ? <div role="status" className="anim-pop fixed inset-x-0 bottom-24 z-50 mx-auto flex w-fit items-center gap-3 rounded-xl bg-slate-900 py-2 pr-2 pl-4 text-white shadow-pop md:bottom-6">Phần mềm vừa có bản mới<Button variant="action" icon={RefreshCw} onClick={() => location.reload()}>Tải lại</Button></div> : null
}
/** Tiêu đề trang. `manage`: màn hình nằm trong mục Quản lý, có nút quay lại. */
export function PageHead({ title, sub, children, manage }: { title: string; sub?: string; children?: React.ReactNode; manage?: boolean }) {
  return (<>
    {manage && <BackLink onClick={() => useUi.getState().go('manage')}>Quản lý</BackLink>}
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0"><h1 className="text-xl font-semibold">{title}</h1>{sub && <p className="text-mute">{sub}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  </>)
}
