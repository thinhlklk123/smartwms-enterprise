import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Download, Printer } from 'lucide-react'
import type { Asn, DeliveryOrder, Pallet, WmsState } from '../types'
import { DEFECT, DISCLAIMER, ROLE, RULE } from '../lib/labels'
import { fDate, fDateTime, fKg, fNum, fSec, nowIso } from '../lib/format'
import { singleCycle } from '../lib/crane'
import { isAvailable, isExpired, suggestPutaway } from '../lib/rules'
import { isEmbedded, saveFile, useFiles } from '../lib/files'
import { useWms } from '../store/wms'
import { useUi } from '../store/ui'
import { Barcode, Qr } from './Codes'
import { Button, Modal, Note } from './ui'

const CSS = `
.sheet{font-family:Inter,'Segoe UI',Arial,sans-serif;color:#111;font-size:12px;line-height:17px;font-variant-numeric:tabular-nums}
.sheet h1{font-size:20px;line-height:26px;font-weight:700;text-align:center;margin:14px 0 2px}
.sheet p{margin:0}
.sheet table{width:100%;border-collapse:collapse;margin:10px 0}
.sheet th,.sheet td{border:1px solid #94A3B8;padding:5px 7px;text-align:left;vertical-align:top}
.sheet th{background:#EEF2F7;font-weight:600;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet tr{break-inside:avoid}
.sheet .num{text-align:right;white-space:nowrap}
.sheet .nw{white-space:nowrap}
.sheet .head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.sheet .info{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;margin:12px 0}
.sheet .signs{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;text-align:center;margin-top:24px;min-height:100px;break-inside:avoid}
.sheet .signs i{display:block;color:#555;font-size:11px}
.sheet .foot{margin-top:14px;color:#555;font-size:10px;text-align:center}
.sheet .label{border:2px solid #111;padding:16px;max-width:560px;margin:0 auto;break-inside:avoid}
.sheet .big{font-size:30px;line-height:36px;font-weight:700}
.sheet .label+.label{margin-top:16px}
.sheet .grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sheet .tag{border:1px solid #111;border-radius:6px;padding:8px;text-align:center;break-inside:avoid}
.sheet .tag svg{margin:0 auto}
.sheet .tag b{display:block;font-size:17px;line-height:22px}
.sheet h2{font-size:14px;margin:16px 0 8px;font-weight:700;break-after:avoid}
`

function Head({ code, children }: { code: string; children: ReactNode }) {
  return (
    <div className="head">
      <div><b style={{ fontSize: 14 }}>SmartWMS Enterprise</b><p>Kho chính HCM-01, Kho Pallet AS/RS</p><p>In lúc {fDateTime(nowIso())}, người in {ROLE[useWms.getState().s.role].user}</p></div>
      <div style={{ textAlign: 'center' }}><Barcode text={code} height={34} scale={1.1} />{children}</div>
    </div>
  )
}
const Signs = ({ names }: { names: string[] }) => <div className="signs">{names.map((n) => <div key={n}><b>{n}</b><i>(Ký, ghi rõ họ tên)</i></div>)}</div>
const Foot = () => <p className="foot">{DISCLAIMER}</p>
const nameOf = (s: WmsState, code: string) => s.skus.find((k) => k.code === code)?.name ?? code
const partner = (s: WmsState, id: string) => s.partners.find((p) => p.id === id)

export function printGrn(s: WmsState, a: Asn) {
  const ps = a.lpns.map((l) => s.pallets.find((p) => p.lpn === l)!)
  const code = a.grnId ?? a.id
  const where = (p: Pallet) => p.loc ?? s.log.find((e) => e.action === 'PUTAWAY' && e.lpn === p.lpn)?.to ?? (p.zone === 'QA_AREA' ? 'Khu QA' : 'Staging')
  show(`Phiếu nhập kho ${code}`, code, <>
    <Head code={code}>{null}</Head>
    <h1>PHIẾU NHẬP KHO (GRN)</h1><p style={{ textAlign: 'center' }}>Số {code}, ngày {fDate(a.closedAt ?? nowIso())}</p>
    <div className="info">
      <p>Nhà cung cấp: <b>{partner(s, a.supplierId)?.name}</b></p><p>Chứng từ gốc: <b>{a.id}</b></p>
      <p>Biển số xe: <b>{a.truck}</b></p><p>Tài xế: <b>{a.driver}</b></p><p>Cửa nhập: <b>{a.dockId}</b></p><p>Dự kiến đến: <b>{fDateTime(a.eta)}</b></p>
    </div>
    <table><thead><tr><th>STT</th><th>Mã LPN</th><th>Mặt hàng</th><th>Số lô</th><th>NSX</th><th>HSD</th><th className="num">Thùng</th><th className="num">Khối lượng</th><th>Pallet (mm)</th><th>Vị trí</th><th>Tình trạng</th></tr></thead>
      <tbody>{ps.map((p, i) => <tr key={p.lpn}><td>{i + 1}</td><td className="nw"><b>{p.lpn}</b></td><td>{p.sku} – {nameOf(s, p.sku)}</td><td>{p.lot}</td><td>{fDate(p.mfg)}</td><td>{fDate(p.exp)}</td><td className="num">{fNum(p.cases)}</td><td className="num">{fKg(p.weight)}</td><td className="nw">{p.size}</td><td className="nw">{where(p)}</td><td>{p.defects.length ? p.defects.map((d) => DEFECT[d]).join(', ') : p.hold ? 'Tạm khóa QA' : 'Đạt'}</td></tr>)}
        <tr><th colSpan={6}>Tổng cộng: {ps.length} pallet</th><th className="num">{fNum(ps.reduce((n, p) => n + p.cases, 0))}</th><th className="num">{fKg(ps.reduce((n, p) => n + p.weight, 0))}</th><th colSpan={3} /></tr></tbody></table>
    <table><thead><tr><th>Đối chiếu ASN</th><th className="num">Dự kiến (pallet)</th><th className="num">Thực nhận</th><th className="num">Chênh lệch</th></tr></thead><tbody>{a.lines.map((l) => <tr key={l.sku}><td>{l.sku} – {nameOf(s, l.sku)}</td><td className="num">{l.expected}</td><td className="num">{l.received}</td><td className="num">{l.received - l.expected}</td></tr>)}</tbody></table>
    <Signs names={['Người giao hàng', 'Thủ kho', 'Kiểm soát chất lượng', 'Quản lý kho']} /><Foot />
  </>)
}
export function printPickList(s: WmsState, o: DeliveryOrder) {
  const L = new Map(s.locs.map((l) => [l.id, l]))
  const total = o.picks.reduce((n, k) => { const l = L.get(k.loc); return n + (l ? singleCycle(l, s.settings) : 0) }, 0)
  show(`Phiếu lấy hàng ${o.id}`, `PickList-${o.id}`, <>
    <Head code={o.id}>{null}</Head>
    <h1>PHIẾU LẤY HÀNG (PICK LIST)</h1><p style={{ textAlign: 'center' }}>Đơn {o.id}, quy tắc {RULE[o.rule]}</p>
    <div className="info"><p>Khách hàng: <b>{partner(s, o.customerId)?.name}</b></p><p>Hạn giao: <b>{fDateTime(o.due)}</b></p><p>Tuyến: <b>{o.route}</b></p><p>Tập kết tại: <b>{o.dockId}</b></p></div>
    <table><thead><tr><th>Thứ tự</th><th>Vị trí</th><th>Mã LPN</th><th>Mặt hàng</th><th>Số lô</th><th>HSD</th><th className="num">Thùng</th><th className="num">Khối lượng</th><th className="num">Cần cẩu</th><th>Đã lấy</th></tr></thead>
      <tbody>{o.picks.map((k, i) => { const p = s.pallets.find((x) => x.lpn === k.lpn)!; const l = L.get(k.loc); return <tr key={k.lpn}><td>{i + 1}</td><td className="nw"><b style={{ fontSize: 14 }}>{k.loc}</b></td><td className="nw">{k.lpn}</td><td>{k.sku} – {nameOf(s, k.sku)}</td><td>{p.lot}</td><td>{fDate(p.exp)}</td><td className="num">{p.cases}</td><td className="num">{fKg(p.weight)}</td><td className="num">{l ? fSec(singleCycle(l, s.settings)) : '–'}</td><td>{k.picked ? 'Đã lấy' : ''}</td></tr> })}
        <tr><th colSpan={6}>Tổng cộng: {o.picks.length} pallet</th><th className="num">{fNum(o.picks.reduce((n, k) => n + (s.pallets.find((p) => p.lpn === k.lpn)?.cases ?? 0), 0))}</th><th className="num">{fKg(o.picks.reduce((n, k) => n + (s.pallets.find((p) => p.lpn === k.lpn)?.weight ?? 0), 0))}</th><th className="num">{fSec(total)}</th><th /></tr></tbody></table>
    <Signs names={['Người lập phiếu', 'Nhân viên soạn hàng', 'Thủ kho']} /><Foot />
  </>)
}
export function printIssue(s: WmsState, o: DeliveryOrder) {
  const c = partner(s, o.customerId)
  show(`Phiếu xuất kho ${o.id}`, `PXK-${o.id}`, <>
    <Head code={o.id}>{null}</Head>
    <h1>PHIẾU XUẤT KHO</h1><p style={{ textAlign: 'center' }}>Đơn {o.id}, ngày {fDate(o.shippedAt ?? nowIso())}</p>
    <div className="info"><p>Khách hàng: <b>{c?.name}</b></p><p>Địa chỉ: <b>{c?.address}</b></p><p>Tuyến: <b>{o.route}</b></p><p>Hạn giao: <b>{fDateTime(o.due)}</b></p><p>Cửa xuất: <b>{o.dockId}</b></p><p>Biển số xe: <b>{o.truck ?? 'Chưa gán'}</b></p><p>Vận đơn: <b>{o.waybill ?? 'Chưa có'}</b></p><p>Trạng thái: <b>{o.status === 'SHIPPED' ? `Đã xuất bến ${fDateTime(o.shippedAt)}` : 'Chưa xuất bến'}</b></p></div>
    <table><thead><tr><th>STT</th><th>Mã LPN</th><th>Mặt hàng</th><th>Số lô</th><th>HSD</th><th>ĐVT</th><th className="num">Số lượng</th><th className="num">Khối lượng cân</th></tr></thead>
      <tbody>{o.picks.map((k, i) => { const p = s.pallets.find((x) => x.lpn === k.lpn)!; return <tr key={k.lpn}><td>{i + 1}</td><td className="nw">{k.lpn}</td><td>{k.sku} – {nameOf(s, k.sku)}</td><td>{p.lot}</td><td>{fDate(p.exp)}</td><td>{s.skus.find((x) => x.code === k.sku)?.unit}</td><td className="num">{fNum(p.cases)}</td><td className="num">{fKg(k.measured ?? p.weight)}</td></tr> })}
        <tr><th colSpan={6}>Tổng cộng: {o.picks.length} pallet</th><th className="num">{fNum(o.picks.reduce((n, k) => n + (s.pallets.find((p) => p.lpn === k.lpn)?.cases ?? 0), 0))}</th><th className="num">{fKg(o.picks.reduce((n, k) => n + (k.measured ?? s.pallets.find((p) => p.lpn === k.lpn)?.weight ?? 0), 0))}</th></tr></tbody></table>
    {o.backorderId && <p>Phần còn thiếu giao theo đơn bổ sung <b>{o.backorderId}</b>.</p>}
    <Signs names={['Người lập phiếu', 'Thủ kho', 'Tài xế', 'Người nhận hàng']} /><Foot />
  </>)
}
export function printPalletLabel(s: WmsState, p: Pallet) {
  show(`Nhãn pallet ${p.lpn}`, `Nhan-${p.lpn}`, <div className="label">
    <div className="head"><div><p>MÃ PALLET (LPN)</p><p className="big">{p.lpn}</p><p style={{ fontSize: 15, marginTop: 6 }}><b>{p.sku}</b> – {nameOf(s, p.sku)}</p></div><Qr text={p.lpn} size={132} /></div>
    <table><tbody>
      <tr><th>Số lô</th><td>{p.lot}</td><th>Số thùng</th><td>{fNum(p.cases)}</td></tr>
      <tr><th>Ngày sản xuất</th><td>{fDate(p.mfg)}</td><th>Khối lượng</th><td>{fKg(p.weight)}</td></tr>
      <tr><th>Hạn sử dụng</th><td><b style={{ fontSize: 15 }}>{fDate(p.exp)}</b></td><th>Ngày nhập</th><td>{fDate(p.received)}</td></tr>
      <tr><th>Cỡ pallet</th><td>{p.size} mm (TCVN 9022:2011)</td><th>Vị trí</th><td><b>{p.loc ?? 'Ngoài kệ'}</b></td></tr>
    </tbody></table>
    <div style={{ textAlign: 'center' }}><Barcode text={p.lpn} height={56} scale={2.2} /></div>
  </div>)
}
const Tag = ({ code, note }: { code: string; note: string }) => <div className="tag"><Qr text={code} size={118} /><b>{code}</b><span>{note}</span></div>
const palletNote = (s: WmsState, lpn: string) => { const p = s.pallets.find((x) => x.lpn === lpn)!; return `${p.sku}, HSD ${fDate(p.exp)}` }
/** Bộ nhãn pallet khổ A4, ba cột, dùng để dán hoặc để quét thử. */
export function printLabels(s: WmsState, title: string, lpns: string[]) {
  show(title, title.replace(/\s+/g, '-'), <><h1>{title.toUpperCase()}</h1><p style={{ textAlign: 'center', marginBottom: 12 }}>{lpns.length} nhãn, cắt theo khung rồi dán lên pallet</p><div className="grid3">{lpns.map((x) => <Tag key={x} code={x} note={palletNote(s, x)} />)}</div></>)
}
export function printLocs(s: WmsState, row: string) {
  const list = s.locs.filter((l) => l.row === row)
  show(`Nhãn ô kệ dãy ${row}`, `Nhan-o-ke-day-${row}`, <><h1>NHÃN Ô KỆ DÃY {row}</h1><div className="grid3" style={{ marginTop: 12 }}>{list.map((l) => <Tag key={l.id} code={l.id} note={`Khoang ${l.bay}, tầng ${l.level}`} />)}</div></>)
}
/** Bộ nhãn cho buổi trình bày: đúng những mã mà các phiếu đang mở sẽ hỏi tới. */
export function printDemo(s: WmsState) {
  const open = s.orders.filter((o) => !['SHIPPED', 'CANCELLED'].includes(o.status))
  const picks = open.flatMap((o) => o.picks.filter((k) => !k.picked).map((k) => ({ code: k.lpn, note: `${o.id}, ô ${k.loc}` })))
  // Pallet đang chờ cất, rồi tới các pallet sắp nhận: mã cấp nối tiếp nên biết trước được
  const queue = s.pallets.filter((p) => p.zone === 'STAGING').map((p) => ({ code: p.lpn, sku: p.sku, weight: p.weight, note: `${p.sku}, chờ cất` }))
  let next = s.seq.lpn
  s.asns.filter((a) => a.status === 'RECEIVING').forEach((a) => a.lines.forEach((l) => { for (let i = l.received; i < l.expected; i++) queue.push({ code: `PL-${String(next++).padStart(5, '0')}`, sku: l.sku, weight: s.skus.find((k) => k.code === l.sku)!.palletWeight, note: `${l.sku}, sắp nhận theo ${a.id}` }) }))
  // Cất lần lượt trên bản sao để biết ô gợi ý của từng pallet
  const sim = { ...s, pallets: [...s.pallets] }
  const slots = queue.flatMap((q) => {
    const loc = suggestPutaway(sim, q, s.skus.find((k) => k.code === q.sku)!).best?.loc.id
    if (!loc) return []
    sim.pallets.push({ ...s.pallets[0], lpn: q.code, sku: q.sku, weight: q.weight, zone: 'RACK', loc })
    return [{ code: loc, note: `Ô gợi ý cho ${q.code}` }]
  })
  const cnt = s.counts.filter((c) => c.status === 'COUNTING' || c.status === 'REJECTED').flatMap((c) => c.lines.map((l) => ({ code: l.lpn, note: `${c.id}, ô ${l.loc}` })))
  const exp = s.pallets.find((p) => p.zone === 'RACK' && isExpired(p))
  const ok = s.pallets.find((p) => p.zone === 'RACK' && isAvailable(p))
  const groups: [string, { code: string; note: string }[]][] = [
    ['Pallet cần lấy theo đơn xuất', picks],
    ['Pallet cần cất lên kệ', queue],
    ['Ô kệ để cất', slots],
    ['Pallet cần đếm', cnt],
    ['Mã chứng từ', [...open.map((o) => ({ code: o.id, note: 'Đơn xuất' })), ...s.asns.filter((a) => !['DONE', 'CANCELLED'].includes(a.status)).map((a) => ({ code: a.id, note: 'Phiếu nhập' })), ...s.counts.filter((c) => c.status !== 'APPROVED').map((c) => ({ code: c.id, note: 'Phiếu kiểm kê' }))]],
    ['Nhãn để thử trường hợp bị chặn và tra cứu', [...(exp ? [{ code: exp.lpn, note: 'Đã hết hạn' }] : []), ...(ok ? [{ code: ok.lpn, note: `Còn hạn, ô ${ok.loc}` }] : []), ...s.locs.filter((l) => l.maintenance).slice(0, 1).map((l) => ({ code: l.id, note: 'Ô đang bảo trì' }))]],
  ]
  show('Bộ nhãn quét cho buổi trình bày', 'Bo-nhan-quet', <>
    <h1>BỘ NHÃN QUÉT CHO BUỔI TRÌNH BÀY</h1><p style={{ textAlign: 'center' }}>In lúc {fDateTime(nowIso())}. In lại nếu phiếu đã thay đổi.</p>
    {groups.filter(([, list]) => list.length).map(([name, list], i) => <section key={name}><h2>{i + 1}. {name}</h2><div className="grid3">{list.map((x) => <Tag key={x.code} {...x} />)}</div></section>)}
  </>)
}
export function printWaybill(s: WmsState, o: DeliveryOrder) {
  const c = partner(s, o.customerId)
  show(`Nhãn vận đơn ${o.waybill}`, `${o.waybill}`, <>{o.picks.map((k, i) => (
    <div className="label" key={k.lpn}>
      <div className="head"><div><p>NHÃN VẬN ĐƠN, kiện {i + 1}/{o.picks.length}</p><p className="big">{o.waybill}</p></div><Qr text={`${o.waybill}|${k.lpn}`} size={96} /></div>
      <table><tbody>
        <tr><th>Gửi từ</th><td>Kho chính HCM-01</td><th>Đơn hàng</th><td className="nw">{o.id}</td></tr>
        <tr><th>Giao tới</th><td><b>{c?.name}</b><br />{c?.address}</td><th>Tuyến</th><td>{o.route}</td></tr>
        <tr><th>Pallet</th><td>{k.lpn}, {nameOf(s, k.sku)}</td><th>Cân DWS</th><td className="nw">{k.measured ? fKg(k.measured) : '–'}</td></tr>
      </tbody></table>
      <div style={{ textAlign: 'center' }}><Barcode text={o.waybill!} height={54} scale={2} /></div>
    </div>))}</>)
}

const show = (title: string, file: string, node: ReactNode) => useUi.setState({ print: { title, file, node } })

export function PrintModal() {
  const doc = useUi((u) => u.print)
  const canSave = useFiles((f) => f.save)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { document.body.classList.toggle('has-print', !!doc); return () => document.body.classList.remove('has-print') }, [doc])
  if (!doc) return null
  const embedded = isEmbedded()
  const download = async () => {
    const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${doc.title}</title><style>@page{size:A4;margin:12mm}body{margin:0 auto;max-width:190mm}${CSS}</style></head><body><div class="sheet">${box.current!.innerHTML}</div></body></html>`
    const r = await saveFile(`${doc.file}.html`, 'text/html;charset=utf-8', html)
    useUi.getState().toast(r === 'saved' ? 'ok' : 'warn', r === 'saved' ? 'Đã tải tệp in. Mở tệp rồi nhấn Ctrl+P để in.' : 'Trình duyệt không cho tải tệp trong khung này.')
  }
  return (
    <>
      <Modal title={doc.title} sub="Khổ A4" width={860} onClose={() => useUi.setState({ print: null })} footer={(canSave || !embedded) && <>
        {canSave && <Button icon={Download} onClick={download}>Tải tệp in (.html)</Button>}
        {!embedded && <Button icon={Printer} variant="primary" onClick={() => window.print()} data-autofocus>In</Button>}
      </>}>
        {embedded && <div className="mb-3"><Note tone="sky">{canSave ? 'Khung xem này không cho in trực tiếp. Tải tệp in rồi mở bằng trình duyệt để in.' : 'Đây là bản xem trước. Muốn in, hãy dùng bản chạy trên máy.'}</Note></div>}
        <style>{CSS}</style>
        <div className="thin-scroll overflow-x-auto rounded-md bg-slate-200 p-4"><div ref={box} className="sheet mx-auto min-w-[680px] bg-white p-8 shadow">{doc.node}</div></div>
      </Modal>
      {createPortal(<div className="sheet"><style>{CSS}</style>{doc.node}</div>, document.getElementById('print-root')!)}
    </>
  )
}
