import { useEffect, useState } from 'react'
import { ArrowLeftRight, History, Lock, LockOpen, PackageOpen, Printer, Trash2, Truck, Wrench, X } from 'lucide-react'
import { DEFECT, ROLE, ZONE } from '../lib/labels'
import { palletState, STATE_INFO } from '../lib/selectors'
import { daysLeft, fDate, fDateTime, fKg, fNum, fPct } from '../lib/format'
import { isAvailable, isExpired, onRack, checkTarget, suggestPutaway } from '../lib/rules'
import * as ops from '../store/ops'
import { act, useWms } from '../store/wms'
import { askReason, useUi } from '../store/ui'
import { Barcode, Qr } from './Codes'
import { CraneFormula, locSpecs, PutawayPanel, QuickOrder, TransferForm } from './flows'
import { printPalletLabel } from './Print'
import { Badge, Bar, Button, Card, Code, Facts, Field, Input, Modal, More, Note, Select } from './ui'

export const holdAsk = (lpn: string) => askReason({ title: `Tạm khóa QA ${lpn}`, body: 'Pallet bị khóa sẽ không được cấp phát cho đơn xuất.', label: 'Lý do tạm khóa', confirm: 'Tạm khóa', suggestions: ['Rách màng co', 'Chờ kiểm mẫu', 'Thùng bị ướt', 'Nghi sai nhãn lô'] }).then((r) => r && act((d) => ops.holdPallet(d, lpn, r)))
export const releaseAsk = (lpn: string, defect = false) => askReason({ title: `Mở khóa QA ${lpn}`, body: defect ? 'Pallet lỗi phải được sang pallet đạt chuẩn trước khi mở khóa.' : undefined, label: 'Kết luận kiểm tra', confirm: 'Mở khóa', suggestions: defect ? ['Đã sang hàng qua pallet mới đạt chuẩn', 'Đã thay thanh đỡ và đóng lại đinh'] : ['Kiểm mẫu đạt', 'Đã quấn lại màng co, hàng nguyên vẹn'] }).then((r) => r && act((d) => ops.releasePallet(d, lpn, r)))
export const scrapAsk = (lpn: string) => askReason({ title: `Xuất hủy ${lpn}`, body: 'Pallet sẽ rời khỏi tồn kho. Thao tác này không hoàn lại được.', label: 'Lý do xuất hủy', confirm: 'Xuất hủy', danger: true, suggestions: ['Hết hạn sử dụng', 'Hàng hỏng, QA không đạt'] }).then((r) => r && act((d) => ops.scrapPallet(d, lpn, r)))

export function Inspector() {
  const drawer = useUi((u) => u.drawer)
  const s = useWms((x) => x.s)
  const [dlg, setDlg] = useState<'move' | 'order' | null>(null)
  const p = drawer ? s.pallets.find((x) => (drawer.lpn ? x.lpn === drawer.lpn : onRack(x) && x.loc === drawer.loc)) : undefined
  const locId = drawer?.lpn ? p?.loc : drawer?.loc
  const l = s.locs.find((x) => x.id === locId)
  const close = () => useUi.setState({ drawer: null })
  useEffect(() => {
    if (!drawer) return
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-modal]')) close() }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [drawer])
  if (!drawer) return null
  const st = p && palletState(p, s)
  const sku = p && s.skus.find((k) => k.code === p.sku)
  const d = p ? daysLeft(p.exp) : 0
  const stored = p && ['RACK', 'STAGING', 'QA_AREA'].includes(p.zone)
  return (
    <aside aria-label="Chi tiết ô" className="anim-slide fixed top-16 right-0 bottom-0 z-[25] max-md:top-0 max-md:z-40 flex w-full max-w-[400px] flex-col border-l border-line bg-white shadow-pop">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0"><p className="text-xs text-mute">{l ? `Ô kệ ${l.id}` : p ? ZONE[p.zone] : 'Không tìm thấy'}</p><h2 className="text-lg font-semibold">{p ? p.lpn : l ? (l.maintenance ? 'Khóa bảo trì' : 'Ô trống') : drawer.lpn ?? drawer.loc}</h2></div>
        <div className="flex items-center gap-2">{st && stored && <Badge tone={STATE_INFO[st].tone}>{STATE_INFO[st].name}</Badge>}<Button variant="ghost" icon={X} aria-label="Đóng chi tiết" onClick={close} /></div>
      </header>
      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto p-4">
        {p && sku && <>
          <div className="flex items-center gap-4"><Qr text={p.lpn} size={104} /><div className="min-w-0"><p className="text-base font-semibold">{sku.name}</p><p className="text-mute">SKU {sku.code}, nhóm {sku.abc}</p><div className="mt-1.5"><Barcode text={p.lpn} height={30} scale={1.15} caption={false} /></div></div></div>
          {st === 'EXPIRED' && stored && <Note tone="red">Quá hạn {-d} ngày. Hệ thống khóa xuất, chỉ được xuất hủy bởi Quản lý kho.</Note>}
          {p.hold && <Note tone="amber" icon={Lock}>Tạm khóa: {p.hold.reason}. {p.hold.by}, {fDateTime(p.hold.at)}</Note>}
          {p.allocatedTo && <Note tone="sky">Đang giữ cho đơn <Code onClick={() => useUi.getState().go('outbound', { order: p.allocatedTo! })}>{p.allocatedTo}</Code></Note>}
          <Facts items={[['Hạn sử dụng', fDate(p.exp)], ['Còn hạn', d < 0 ? `Quá hạn ${-d} ngày` : `${fNum(d)} ngày`], ['Số thùng', `${fNum(p.cases)} / ${fNum(sku.casesPerPallet)}`], ['Khối lượng', fKg(p.weight)]]} />
          {stored && <div className="grid grid-cols-2 gap-2">
            {p.zone === 'RACK' && <Button icon={ArrowLeftRight} perm="stock.transfer" disabled={!!p.allocatedTo} title={p.allocatedTo ? 'Pallet đang giữ cho đơn xuất' : undefined} onClick={() => setDlg('move')}>Điều chuyển ô</Button>}
            {p.hold ? <Button icon={LockOpen} perm="qa.release" onClick={() => releaseAsk(p.lpn, p.defects.length > 0)}>Mở khóa QA</Button> : <Button icon={Lock} perm="qa.hold" disabled={!!p.allocatedTo} title={p.allocatedTo ? 'Hủy cấp phát trước khi khóa' : undefined} onClick={() => holdAsk(p.lpn)}>Tạm khóa QA</Button>}
            {p.zone === 'RACK' && <Button icon={Truck} perm="order.allocate" disabled={!isAvailable(p)} title={isAvailable(p) ? undefined : 'Pallet không khả dụng để xuất'} onClick={() => setDlg('order')}>Tạo lệnh xuất nhanh</Button>}
            {(isExpired(p) || p.hold) && <Button icon={Trash2} variant="danger" perm="stock.scrap" disabled={!!p.allocatedTo} onClick={() => scrapAsk(p.lpn)}>Xuất hủy</Button>}
            <Button icon={Printer} onClick={() => printPalletLabel(s, p)}>In nhãn pallet</Button>
          </div>}
          <More label="Thông tin thêm">
            <Facts items={[['Số lô', p.lot], ['Cỡ pallet (TCVN 9022:2011)', `${p.size} mm`], ['Ngày sản xuất', fDate(p.mfg)], ['Ngày nhập kho', fDate(p.received)], ...(p.defects.length ? [['Lỗi pallet', p.defects.map((x) => DEFECT[x]).join(', ')] as [string, string]] : [])]} />
            {l && <div className="mt-3"><div className="mb-1 flex justify-between text-xs"><span className="text-mute">Tải trọng ô: {fKg(p.weight)} / {fKg(l.maxWeight)}</span><b className="font-medium">{fPct((p.weight / l.maxWeight) * 100)}</b></div><Bar value={(p.weight / l.maxWeight) * 100} /></div>}
            <Button icon={History} className="mt-3 w-full" onClick={() => useUi.setState({ life: p.lpn })}>Xem vòng đời pallet</Button>
          </More>
          {p.zone === 'STAGING' && <Card title="Cất lên kệ"><PutawayPanel pallet={p} /></Card>}
          {!stored && <Note>Pallet {ZONE[p.zone].toLowerCase()}. Xem vòng đời để biết từng bước.</Note>}
        </>}
        {!p && l && <EmptyCell key={l.id} id={l.id} />}
        {l && <More label="Thời gian cần cẩu tới ô này"><CraneFormula loc={l} /></More>}
        {!p && !l && <Note tone="amber">Không tìm thấy {drawer.lpn ?? drawer.loc} trong dữ liệu kho.</Note>}
      </div>
      {dlg === 'move' && p && <Modal title={`Điều chuyển ${p.lpn}`} width={560} onClose={() => setDlg(null)}><TransferForm lpn={p.lpn} onDone={() => { setDlg(null); useUi.setState({ drawer: { lpn: p.lpn } }) }} /></Modal>}
      {dlg === 'order' && p && <QuickOrder lpn={p.lpn} onClose={() => setDlg(null)} />}
    </aside>
  )
}

function EmptyCell({ id }: { id: string }) {
  const s = useWms((x) => x.s)
  const l = s.locs.find((x) => x.id === id)!
  const staging = s.pallets.filter((p) => p.zone === 'STAGING')
  const [lpn, setLpn] = useState('')
  const [reason, setReason] = useState('')
  const chosen = staging.find((p) => p.lpn === lpn) ?? staging[0]
  const best = chosen && suggestPutaway(s, chosen, s.skus.find((k) => k.code === chosen.sku)!).best?.loc.id
  const err = chosen && checkTarget(s, id, chosen.weight)
  return (
    <>
      <Facts items={locSpecs(l, s)} />
      {l.maintenance && <Note tone="amber" icon={Wrench}>Ô đang khóa bảo trì: {l.note}. Hệ thống không gợi ý cất hàng vào đây.</Note>}
      <Button icon={Wrench} className="w-full" perm="loc.maintenance" onClick={() => l.maintenance ? act((d) => ops.toggleMaintenance(d, id)) : askReason({ title: `Khóa bảo trì ô ${id}`, label: 'Nội dung bảo trì', confirm: 'Khóa bảo trì', suggestions: ['Kiểm tra định kỳ', 'Thay thanh ngang', 'Hiệu chỉnh cảm biến vị trí'] }).then((r) => r && act((d) => ops.toggleMaintenance(d, id, r)))}>{l.maintenance ? 'Mở lại ô sau bảo trì' : 'Khóa bảo trì ô'}</Button>
      {!l.maintenance && (
        <Card title="Cất pallet từ khu Staging vào đây">
          {!chosen ? <div className="space-y-2"><p className="text-mute">Khu Staging đang trống. Nhận hàng ở màn hình Nhập kho để có pallet chờ cất.</p><Button icon={PackageOpen} onClick={() => useUi.getState().go('inbound')}>Mở Nhập kho</Button></div> : (
            <div className="space-y-3">
              <Field label="Pallet chờ cất" error={err}><Select value={chosen.lpn} onChange={(e) => setLpn(e.target.value)} options={staging.map((p) => ({ value: p.lpn, label: `${p.lpn} (${p.sku}, ${fKg(p.weight)})` }))} /></Field>
              {best !== id && !err && <Field label={`Gợi ý là ${best}. Lý do chọn ${id} (bắt buộc)`}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
              <Button variant="action" perm="inbound.putaway" disabled={!!err || (best !== id && !reason.trim())} onClick={() => act((d) => ops.putaway(d, chosen.lpn, id, reason))}>Cất {chosen.lpn} vào {id}</Button>
            </div>
          )}
        </Card>
      )}
      <p className="text-xs text-mute">Người thao tác: {ROLE[s.role].user} ({ROLE[s.role].name})</p>
    </>
  )
}
