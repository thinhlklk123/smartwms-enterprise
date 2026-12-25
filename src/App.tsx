import type { ComponentType, CSSProperties } from 'react'
import { useUi, type Page } from './store/ui'
import { BottomBar, Footer, GlobalSearch, Header, Sidebar, UpdateBar } from './components/Shell'
import { AskDialog, cx, Toaster } from './components/ui'
import { Inspector } from './components/Inspector'
import { LifeModal } from './components/flows'
import { PrintModal } from './components/Print'
import { CraneDock } from './components/CraneDock'
import { Home } from './pages/Home'
import { Overview } from './pages/Overview'
import { Manage } from './pages/Manage'
import { WarehouseMap } from './pages/WarehouseMap'
import { Inbound } from './pages/Inbound'
import { Outbound } from './pages/Outbound'
import { Inventory } from './pages/Inventory'
import { ScannerDock, ScannerPage } from './pages/Scanner'
import { ControlTower } from './pages/ControlTower'
import { MasterData } from './pages/MasterData'
import { Reports } from './pages/Reports'
import { Sorting } from './pages/Sorting'

const PAGE: Record<Page, ComponentType> = {
  dashboard: Home, inbound: Inbound, outbound: Outbound, map: WarehouseMap, inventory: Inventory,
  manage: Manage, overview: Overview, tower: ControlTower, reports: Reports, master: MasterData, sorting: Sorting, scanner: ScannerPage,
}
export function App() {
  const { page, navOpen, scannerDock } = useUi()
  const View = PAGE[page]
  const nav = navOpen ? 216 : 68
  const dock = scannerDock && page !== 'scanner'
  // Trên điện thoại, màn hình quét chiếm trọn màn hình như máy cầm tay
  const full = page === 'scanner' && 'max-md:hidden'
  return (
    <div style={{ '--nav': `${nav}px` } as CSSProperties} className="min-h-screen">
      <div className="print:hidden"><Sidebar /></div>
      <div className={cx('flex min-h-screen flex-col transition-[padding] duration-200 md:pl-[var(--nav)] print:!pl-0', dock && 'lg:pr-[392px]')}>
        <div className={cx('contents print:hidden', full)}><Header /></div>
        <main className={cx('@container mx-auto w-full max-w-[1360px] flex-1', page === 'scanner' ? 'md:px-6 md:py-6' : 'px-3 py-5 max-md:pb-24 sm:px-6 sm:py-6')}><View /></main>
        <div className={cx('max-md:pb-20', full)}><Footer /></div>
      </div>
      <div className="print:hidden">
        {dock && <ScannerDock />}
        {page !== 'scanner' && <BottomBar />}
        <Inspector />
        <CraneDock />
        <LifeModal />
        <PrintModal />
        <GlobalSearch />
        <AskDialog />
        <Toaster />
        <UpdateBar />
      </div>
    </div>
  )
}
