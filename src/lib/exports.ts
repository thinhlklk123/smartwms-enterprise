import type { LogEntry, Pallet, WmsState } from '../types'
import { useUi } from '../store/ui'
import { useWms } from '../store/wms'
import { copyText, saveFile, toCsv, toTsv, useFiles, type SaveResult } from './files'
import { daysLeft, fDate, fDateTime, nowIso } from './format'
import { ACTION, ROLE, ZONE } from './labels'
import { inStock } from './rules'
import { palletState, STATE_INFO } from './selectors'

const stamp = () => nowIso().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')
function report(r: SaveResult, name: string) {
  const t = useUi.getState().toast
  if (r === 'saved') t('ok', `Đã lưu tệp ${name}.`)
  else if (r === 'cancelled') t('warn', 'Tệp chưa được lưu.')
  else t('err', 'Link này không cho tải tệp. Hãy dùng bản chạy trên máy.')
}
/** Trang không cho tải tệp thì chép bảng sẵn, người dùng dán vào Excel. */
async function csv(title: string, head: string[], rows: (string | number | null)[][]) {
  const sep = useWms.getState().s.settings.csvSep
  const name = `${title}-${stamp()}.csv`
  const r = useFiles.getState().save ? await saveFile(name, 'text/csv;charset=utf-8', toCsv(head, rows, sep)) : 'unavailable'
  if (r === 'unavailable' && await copyText(toTsv(head, rows, sep))) useUi.getState().toast('ok', 'Link này không cho tải tệp nên bảng đã được chép sẵn. Mở Excel rồi dán vào.')
  else report(r, name)
}

const row = (s: WmsState) => (p: Pallet) => [p.lpn, p.sku, s.skus.find((k) => k.code === p.sku)?.name ?? '', p.loc ?? ZONE[p.zone], p.lot, p.cases, p.weight, p.size, fDate(p.mfg), fDate(p.received), fDate(p.exp), daysLeft(p.exp), STATE_INFO[palletState(p, s)].name, p.allocatedTo ?? '']
const HEAD = ['Mã LPN', 'SKU', 'Tên hàng', 'Vị trí', 'Số lô', 'Số thùng', 'Khối lượng (kg)', 'Cỡ pallet (mm)', 'Ngày sản xuất', 'Ngày nhập', 'Hạn sử dụng', 'Số ngày còn lại', 'Tình trạng', 'Giữ cho đơn']

export const exportStock = (s: WmsState, list?: Pallet[]) => csv('ton-kho', HEAD, (list ?? s.pallets.filter(inStock)).map(row(s)))
export const exportExpiry = (s: WmsState) => csv('bao-cao-het-han', HEAD, s.pallets.filter((p) => inStock(p) && daysLeft(p.exp) <= s.settings.nearDays).sort((a, b) => a.exp.localeCompare(b.exp)).map(row(s)))
export const exportLog = (list: LogEntry[]) => csv('nhat-ky-giao-dich', ['Số bút toán', 'Thời điểm', 'Loại', 'Diễn giải loại', 'Nội dung', 'Mã LPN', 'SKU', 'Chứng từ', 'Từ', 'Đến', 'Số thùng', 'Cần cẩu (giây)', 'Người thực hiện', 'Vai trò'],
  list.map((e) => [e.id, fDateTime(e.at), e.action, ACTION[e.action].name, e.detail, e.lpn ?? '', e.sku ?? '', e.ref ?? '', e.from ?? '', e.to ?? '', e.cases ?? '', e.crane === undefined ? '' : Math.round(e.crane * 10) / 10, e.user, ROLE[e.role].name]))
export async function exportJson(s: WmsState) {
  const name = `smartwms-sao-luu-${stamp()}.json`
  report(await saveFile(name, 'application/json', JSON.stringify(s)), name)
}
