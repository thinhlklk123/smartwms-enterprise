import type { AsnStatus, CountStatus, Defect, DoStatus, FaultType, LogAction, PalletSize, Role, Rule, Zone } from '../types'

export const DISCLAIMER =
  'Bản mô phỏng vận hành – toàn bộ hàng hóa và thông số là dữ liệu giả định phục vụ học tập & minh họa'

export const ROLE: Record<Role, { name: string; user: string }> = {
  MANAGER: { name: 'Quản lý kho', user: 'QLK-01' },
  STOREKEEPER: { name: 'Thủ kho', user: 'TK-02' },
  PICKER: { name: 'Nhân viên soạn hàng', user: 'SH-07' },
  QA: { name: 'Kiểm soát chất lượng QA', user: 'QA-03' },
}

export const PALLET_SIZES: PalletSize[] = ['1200×800', '1200×1000', '1219×1016', '1067×1067', '1100×1100', '1140×1140']

export const DEFECT: Record<Defect, string> = {
  CRACKED_DECK: 'Thanh đỡ nứt',
  NAIL_OUT: 'Đinh nhô',
  BLOCK_MISSING: 'Mất khối chân',
}

export const RULE: Record<Rule, string> = {
  FEFO: 'FEFO – Hết hạn trước, xuất trước',
  FIFO: 'FIFO – Nhập trước, xuất trước',
  LIFO: 'LIFO – Nhập sau, xuất trước',
  MANUAL: 'Chọn thủ công',
}

export const ZONE: Record<Zone, string> = {
  RACK: 'Trên kệ',
  STAGING: 'Khu Staging',
  QA_AREA: 'Khu xử lý pallet lỗi / QA',
  OUTBOUND: 'Khu xuất hàng',
  SHIPPED: 'Đã xuất bến',
  SCRAPPED: 'Đã xuất hủy',
  LOST: 'Điều chỉnh mất',
}

export type Tone = 'green' | 'amber' | 'red' | 'violet' | 'sky' | 'slate' | 'navy' | 'orange'

export const ASN_STATUS: Record<AsnStatus, { name: string; tone: Tone }> = {
  PLANNED: { name: 'Xe chờ ở cửa', tone: 'amber' },
  RECEIVING: { name: 'Đang nhận hàng', tone: 'violet' },
  PUTAWAY: { name: 'Chờ cất lên kệ', tone: 'sky' },
  DONE: { name: 'Hoàn tất', tone: 'green' },
  CANCELLED: { name: 'Đã hủy', tone: 'slate' },
}

export const DO_STATUS: Record<DoStatus, { name: string; tone: Tone }> = {
  NEW: { name: 'Chờ giữ hàng', tone: 'amber' },
  ALLOCATED: { name: 'Đã giữ hàng', tone: 'sky' },
  PICKING: { name: 'Đang lấy hàng', tone: 'orange' },
  PACKING: { name: 'Cân, đóng gói', tone: 'violet' },
  SHIPPED: { name: 'Đã xuất bến', tone: 'green' },
  CANCELLED: { name: 'Đã hủy', tone: 'slate' },
}

export const COUNT_STATUS: Record<CountStatus, { name: string; tone: Tone }> = {
  DRAFT: { name: 'Nháp', tone: 'slate' },
  COUNTING: { name: 'Đang đếm', tone: 'sky' },
  REVIEW: { name: 'Chờ duyệt', tone: 'amber' },
  APPROVED: { name: 'Đã duyệt', tone: 'green' },
  REJECTED: { name: 'Trả lại đếm lại', tone: 'red' },
}

export const ACTION: Record<LogAction, { name: string; tone: Tone }> = {
  ASN: { name: 'Lập ASN', tone: 'slate' },
  GRN: { name: 'Nhận hàng', tone: 'green' },
  PUTAWAY: { name: 'Cất hàng', tone: 'green' },
  ORDER: { name: 'Lập đơn xuất', tone: 'slate' },
  ALLOCATE: { name: 'Cấp phát', tone: 'sky' },
  PICK: { name: 'Lấy hàng', tone: 'orange' },
  PACK: { name: 'Đóng gói DWS', tone: 'orange' },
  SHIP: { name: 'Xuất bến', tone: 'navy' },
  TRANSFER: { name: 'Điều chuyển', tone: 'sky' },
  HOLD: { name: 'Tạm khóa', tone: 'violet' },
  RELEASE: { name: 'Mở khóa', tone: 'green' },
  COUNT: { name: 'Kiểm kê', tone: 'slate' },
  ADJUST: { name: 'Điều chỉnh', tone: 'amber' },
  SCRAP: { name: 'Xuất hủy', tone: 'red' },
  FAULT: { name: 'Sự cố', tone: 'red' },
  CONFIG: { name: 'Danh mục', tone: 'slate' },
}

export const FAULT: Record<FaultType, { name: string; device: string; effect: string; fallback: string; steps: string[] }> = {
  CHUTE_FULL: {
    name: 'Cảm biến báo đầy máng',
    device: 'Máng xuất số 2 – cảm biến quang PE-07',
    effect: 'Dừng công đoạn đóng gói & cân đo DWS',
    fallback: 'Mở máng phụ, chuyển kiện sang bàn đóng gói thủ công và cân bằng cân sàn.',
    steps: ['Dừng cấp kiện vào máng số 2', 'Lấy hết kiện tồn trong máng', 'Lau cảm biến PE-07 và thử với 3 kiện mẫu'],
  },
  MOTOR_HOT: {
    name: 'Quá nhiệt động cơ băng tải',
    device: 'Băng tải xuất CV-02 – động cơ M2',
    effect: 'Dừng công đoạn đóng gói & cân đo DWS',
    fallback: 'Dùng xe nâng tay điện đưa pallet tới cân sàn, không chạy CV-02.',
    steps: ['Ngắt điện và treo biển khóa động cơ M2', 'Chờ nhiệt độ xuống dưới ngưỡng, kiểm tra ổ trục và độ căng băng', 'Chạy không tải 5 phút, đo lại dòng điện'],
  },
  PALLET_SIZE: {
    name: 'Pallet lệch cỡ ở cửa nhập',
    device: 'Khung đo biên dạng PG-01 – cửa nhập',
    effect: 'Dừng xác nhận nhận hàng (GRN)',
    fallback: 'Đo kích thước bằng thước, đối chiếu TCVN 9022:2011 rồi nhập tay.',
    steps: ['Đưa pallet lệch cỡ ra khỏi khung đo', 'Sang hàng qua pallet đúng cỡ hoặc quấn lại màng co', 'Quét lại khung đo với pallet chuẩn'],
  },
  WCS_LOST: {
    name: 'Mất kết nối WMS–WCS',
    device: 'Cổng giao tiếp WMS–WCS',
    effect: 'Cần cẩu AS/RS không nhận lệnh cất, lấy, điều chuyển',
    fallback: 'Dùng xe nâng tầm với (reach truck) theo phiếu in, quét xác nhận bằng PDA.',
    steps: ['Kiểm tra cáp mạng và nguồn của máy chủ WCS', 'Khởi động lại dịch vụ kết nối, gửi lệnh thử', 'Đối chiếu các lệnh đã làm tay với tồn trên hệ thống'],
  },
}
