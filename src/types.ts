export type Role = 'MANAGER' | 'STOREKEEPER' | 'PICKER' | 'QA'
export type Abc = 'A' | 'B' | 'C'
export type Rule = 'FEFO' | 'FIFO' | 'LIFO' | 'MANUAL'
export type PalletSize = '1200×800' | '1200×1000' | '1219×1016' | '1067×1067' | '1100×1100' | '1140×1140'
export type Defect = 'CRACKED_DECK' | 'NAIL_OUT' | 'BLOCK_MISSING'

export interface Sku {
  code: string
  name: string
  abc: Abc
  unit: string
  casesPerPallet: number
  palletWeight: number
  minPallets: number
  /** Giá trị một thùng (đồng) – số giả định, dùng cho phân tích ABC */
  caseValue: number
  active: boolean
}

export interface Loc {
  id: string
  row: string
  bay: number
  level: number
  maxWeight: number
  width: number
  depth: number
  height: number
  maintenance: boolean
  note?: string
}

/** RACK: trên kệ · STAGING: chờ cất · QA_AREA: khu xử lý pallet lỗi · OUTBOUND: đã lấy, chờ xuất · còn lại: đã rời kho */
export type Zone = 'RACK' | 'STAGING' | 'QA_AREA' | 'OUTBOUND' | 'SHIPPED' | 'SCRAPPED' | 'LOST'

export interface Pallet {
  lpn: string
  sku: string
  cases: number
  weight: number
  size: PalletSize
  lot: string
  mfg: string
  received: string
  exp: string
  zone: Zone
  loc: string | null
  hold: { reason: string; by: string; at: string } | null
  allocatedTo: string | null
  defects: Defect[]
  asnId?: string
}

export type AsnStatus = 'PLANNED' | 'RECEIVING' | 'PUTAWAY' | 'DONE' | 'CANCELLED'
export interface AsnLine { sku: string; expected: number; received: number }
export interface Asn {
  id: string
  grnId: string | null
  supplierId: string
  truck: string
  driver: string
  dockId: string
  eta: string
  status: AsnStatus
  lines: AsnLine[]
  lpns: string[]
  createdAt: string
  closedAt?: string
}

export type DoStatus = 'NEW' | 'ALLOCATED' | 'PICKING' | 'PACKING' | 'SHIPPED' | 'CANCELLED'
export interface DoLine { sku: string; qty: number }
export interface Pick { lpn: string; sku: string; loc: string; picked: boolean; pickedAt?: string; measured?: number; measureOk?: boolean }
export interface DeliveryOrder {
  id: string
  customerId: string
  route: string
  dockId: string
  priority: 'NORMAL' | 'URGENT'
  due: string
  status: DoStatus
  rule: Rule
  lines: DoLine[]
  picks: Pick[]
  waybill?: string
  truck?: string
  createdAt: string
  shippedAt?: string
  backorderOf?: string
  backorderId?: string
}

export type CountStatus = 'DRAFT' | 'COUNTING' | 'REVIEW' | 'APPROVED' | 'REJECTED'
export interface CountLine { lpn: string; loc: string; sku: string; system: number; counted: number | null; note?: string }
export interface CycleCount {
  id: string
  scope: string
  row: string | 'ALL'
  abc: Abc | 'ALL'
  blind: boolean
  status: CountStatus
  lines: CountLine[]
  createdAt: string
  createdBy: string
  approvedAt?: string
  approvedBy?: string
}

export type LogAction =
  | 'ASN' | 'GRN' | 'PUTAWAY' | 'ORDER' | 'ALLOCATE' | 'PICK' | 'PACK' | 'SHIP' | 'TRANSFER' | 'HOLD' | 'RELEASE'
  | 'COUNT' | 'ADJUST' | 'SCRAP' | 'FAULT' | 'CONFIG'
export interface LogEntry {
  id: number
  at: string
  action: LogAction
  user: string
  role: Role
  lpn?: string
  sku?: string
  ref?: string
  from?: string
  to?: string
  /** số pallet của giao dịch (dùng cho biểu đồ nhập – xuất) */
  pallets?: number
  cases?: number
  /** thời gian cần cẩu của giao dịch, giây */
  crane?: number
  detail: string
}

export type FaultType = 'CHUTE_FULL' | 'MOTOR_HOT' | 'PALLET_SIZE' | 'WCS_LOST'
export interface Fault {
  id: string
  type: FaultType
  openedAt: string
  closedAt?: string
  steps: boolean[]
  resolution?: string
}

export interface Partner { id: string; kind: 'SUPPLIER' | 'CUSTOMER'; name: string; address: string; phone: string; active: boolean }
export interface Dock { id: string; kind: 'IN' | 'OUT'; name: string; active: boolean }

export interface Settings {
  defaultRule: Exclude<Rule, 'MANUAL'>
  nearDays: number
  bayWidth: number
  levelHeight: number
  vx: number
  vy: number
  handling: number
  tempMin: number
  tempMax: number
  humMax: number
  motorTempMax: number
  motorAmpMax: number
  batteryMin: number
  dwsTolerance: number
  simSpeed: number
  csvSep: ',' | ';'
  manualMode: boolean
}

export interface WmsState {
  version: number
  skus: Sku[]
  locs: Loc[]
  pallets: Pallet[]
  asns: Asn[]
  orders: DeliveryOrder[]
  counts: CycleCount[]
  log: LogEntry[]
  faults: Fault[]
  partners: Partner[]
  docks: Dock[]
  settings: Settings
  role: Role
  seq: { lpn: number; asn: number; order: number; count: number; fault: number; log: number; waybill: number }
}
