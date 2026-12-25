import { ChartColumn, Database, Radar, ScrollText, Split, type LucideIcon } from 'lucide-react'
import { useWms } from '../store/wms'
import { useUi, type Focus, type Page } from '../store/ui'
import { PageHead } from '../components/Shell'
import { Badge } from '../components/ui'

const ITEMS: { icon: LucideIcon; name: string; note: string; page: Page; focus?: Focus }[] = [
  { icon: ChartColumn, name: 'Số liệu kho', note: 'Lấp đầy, tồn khả dụng, sản lượng nhập xuất', page: 'overview' },
  { icon: Radar, name: 'Thiết bị và sự cố', note: 'Cảm biến, băng tải, cần cẩu, giả lập sự cố', page: 'tower' },
  { icon: ScrollText, name: 'Báo cáo và nhật ký', note: 'Tuổi tồn, ABC, hiệu suất, truy vết, xuất CSV', page: 'reports' },
  { icon: Split, name: 'Chia chọn kiện hàng', note: 'Kiện nào đi robot, cross-belt hay wheel sorter', page: 'sorting' },
  { icon: Database, name: 'Danh mục và cài đặt', note: 'Mặt hàng, ô kệ, đối tác, tham số, sao lưu', page: 'master' },
]
export function Manage() {
  const faults = useWms((x) => x.s.faults).filter((f) => !f.closedAt).length
  return (
    <>
      <PageHead title="Quản lý" sub="Phần dành cho quản lý kho, nhân viên không cần dùng hằng ngày" />
      <div className="grid gap-4 sm:grid-cols-2">
        {ITEMS.map((x) => (
          <button key={x.page} type="button" onClick={() => useUi.getState().go(x.page, x.focus)} className="flex items-center gap-4 rounded-2xl border border-line bg-white p-5 text-left shadow-card transition-colors hover:border-navy">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy-soft text-navy"><x.icon size={24} aria-hidden /></span>
            <span className="min-w-0"><b className="flex flex-wrap items-center gap-2 text-lg font-semibold">{x.name}{x.page === 'tower' && faults > 0 && <Badge tone="red">{faults} sự cố</Badge>}</b><span className="text-mute">{x.note}</span></span>
          </button>
        ))}
      </div>
    </>
  )
}
