import { create } from 'zustand'
import type { CraneJob } from './ops'
import { applyRemote, useWms, watchLocal, type Op } from './wms'
import { enqueueCrane } from './crane'
import { useUi } from './ui'
import { host, isPhone, onWeb, type Host } from '../lib/env'
import { forgetRoom, httpDoc, keepRoom, newCode, savedRoom } from './room'

/**
 * Dùng chung một kho trên nhiều thiết bị: điện thoại quét, máy tính đổi theo.
 * - Trong trang Claude: các máy của chủ trang dùng chung một kho; người mở link công khai có kho riêng trên máy mình.
 * - Trên website: máy tính tạo mã nối, điện thoại quét mã QR là vào cùng kho, không cần đăng nhập.
 * - Mở từ tệp HTML: phần này tắt, dữ liệu chỉ nằm trên máy.
 * Cả kho được nén vào một bản ghi, nên mọi thiết bị luôn thấy trọn vẹn một trạng thái hợp lệ.
 */
export interface Snap { exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean; hasPendingWrites: boolean } }
export interface DocRef { set(x: Record<string, unknown>): Promise<void>; onSnapshot(next: (s: Snap) => void, err?: (e: { code: string }) => void): () => void }
interface Db { doc(path: string): DocRef }
interface User { can(name: string): Promise<boolean | null>; canEdit(): Promise<boolean> }

const me = { id: Math.random().toString(36).slice(2, 10), kind: isPhone ? 'Điện thoại' : 'Máy tính' }
export type SyncState = 'off' | 'connecting' | 'on' | 'error'
/** `room`: mã nối đang dùng trên website; `peer`: đã có thiết bị khác vào kho này. */
export const useSync = create<{ state: SyncState; from: string | null; room: string | null; peer: boolean }>(() => ({ state: 'off', from: null, room: null, peer: false }))

const B = 0x8000
async function pack(x: unknown) {
  const buf = new Uint8Array(await new Response(new Blob([JSON.stringify(x)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += B) s += String.fromCharCode(...buf.subarray(i, i + B))
  return btoa(s)
}
async function unpack(z: string) {
  const buf = Uint8Array.from(atob(z), (c) => c.charCodeAt(0))
  return JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text()) as unknown
}

/**
 * Hai máy có thể bấm cùng lúc, mà kho chung chỉ giữ bản ghi sau cùng. Vì vậy mỗi thao tác có một mã, bản ghi
 * kèm mã của các thao tác gần nhất. Nhận bản ghi thiếu thao tác vừa làm thì máy này làm lại thao tác đó rồi gửi lại.
 */
interface Mine { id: string; at: number; op: Op }
let doc: DocRef | null = null
let rev = 0
/** Bản ghi mà dữ liệu trên máy này đang dựa vào; mọi máy luôn quay về bản ghi cuối cùng của kho chung. */
let base = ''
let ready = false
let dirty = false
let busy = false
let timer = 0
let ids: string[] = []
let mine: Mine[] = []
let note: { msg: string; crane?: CraneJob } = { msg: '' }
let off: (() => void) | null = null
/** Điện thoại vừa quét mã nối: nhận kho xong thì báo cho máy tính biết. */
let greet = false
let gone: (() => void) | null = null
/** Chưa chắc máy này được ghi vào kho chung: bị từ chối thì tách ra dùng riêng. */
let trial = false

async function push() {
  if (!doc || !ready || busy || !dirty) return
  busy = true
  dirty = false
  try {
    const n = note
    const x = { rev: ++rev, by: me.id, kind: me.kind, msg: n.msg, crane: n.crane ? JSON.stringify(n.crane) : '', ids: [...ids], z: await pack(useWms.getState().s) }
    base = `${me.id}:${rev}`
    await doc.set(x)
    useSync.setState({ state: 'on' })
  } catch (e) {
    if (trial && (e as { code?: string } | undefined)?.code !== 'unavailable') { detach(); return }
    dirty = true
    useSync.setState({ state: 'error' })
    setTimeout(() => void push(), 4000)
  } finally { busy = false }
  if (dirty) schedule()
}
const schedule = () => { clearTimeout(timer); timer = window.setTimeout(() => void push(), 250) }

async function receive(snap: Snap) {
  if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
  const x = snap.data()
  const first = !ready
  if (first && gone && !snap.exists) { gone(); return }
  const key = x ? `${x.by}:${x.rev}` : ''
  if (snap.exists && x && key !== base) {
    const own = x.by === me.id
    const got = (x.ids as string[] | undefined) ?? []
    const s = await unpack(String(x.z))
    mine = mine.filter((m) => Date.now() - m.at < 20000)
    const redo = mine.filter((m) => !got.includes(m.id))
    try {
      const lost = applyRemote(s, redo.map((m) => m.op))
      if (lost.length) useUi.getState().toast('err', `Kho vừa được thiết bị khác thay đổi: ${lost[0]}`)
      ids = [...got, ...redo.map((m) => m.id)].slice(-80)
      if (redo.length) dirty = true
      base = key
      if (!first && !own) {
        useSync.setState({ from: String(x.kind), peer: true })
        if (x.msg) useUi.getState().toast('ok', `${x.kind}: ${x.msg}`)
        if (x.crane) enqueueCrane(JSON.parse(String(x.crane)) as CraneJob)
      }
    } catch { /* bản ghi của phiên bản cũ: giữ dữ liệu trên máy, lần ghi sau sẽ thay */ }
    rev = Math.max(rev, Number(x.rev))
  }
  ready = true
  useSync.setState({ state: 'on' })
  if (greet) {
    greet = false
    note = { msg: 'đã nối vào kho này' }
    dirty = true
    useSync.setState({ peer: true })
    useUi.getState().toast('ok', 'Đã nối với máy tính. Quét nhãn trên máy này, kho trên máy tính đổi theo.')
  }
  if (dirty) schedule()
}

function attach(d: DocRef) {
  doc = d
  let n = 0
  watchLocal((op, out) => {
    const id = `${me.id}-${n++}`
    ids = [...ids, id].slice(-80)
    mine.push({ id, at: Date.now(), op })
    note = { msg: out.msg, crane: out.crane }
    dirty = true
    schedule()
  })
  let chain = Promise.resolve()
  off = d.onSnapshot((s) => { chain = chain.then(() => receive(s)).catch(() => useSync.setState({ state: 'error' })) }, () => useSync.setState({ state: 'error' }))
}

/** Được ghi vào kho chung hay không; `null` là nền tảng không cho biết. */
async function canWrite(h: Host) {
  const u = (await h.use('user').catch(() => null)) as User | null
  return u && ((await u.can('data.write')) ?? (await u.canEdit()))
}
export async function startSync() {
  if (typeof CompressionStream === 'undefined') return
  const h = host()
  if (h?.use) {
    const [db, may] = await Promise.all([h.use('db').catch(() => null) as Promise<Db | null>, canWrite(h)])
    if (!db || may === false) return
    trial = may === null
    useSync.setState({ state: 'connecting' })
    attach(db.doc('kho/chinh'))
  } else if (onWeb()) {
    const r = savedRoom()
    if (r) join(r.code, r.fresh)
  }
}

const online = (ok: boolean) => { if (ready) useSync.setState({ state: ok ? 'on' : 'error' }) }
/** Máy tính tạo mã nối và đưa kho đang có lên máy chủ. */
export function openRoom() {
  const code = newCode()
  keepRoom(code)
  ready = true
  dirty = true
  note = { msg: '' }
  useSync.setState({ state: 'connecting', room: code, peer: false })
  attach(httpDoc(code, online))
  void push()
}
function join(code: string, fresh: boolean) {
  keepRoom(code)
  greet = fresh
  gone = () => { leaveRoom(); if (fresh) useUi.getState().toast('warn', 'Mã nối này không còn dùng được. Trên máy tính, mở Quét mã rồi bấm Nối điện thoại để lấy mã mới.') }
  useSync.setState({ state: 'connecting', room: code })
  attach(httpDoc(code, online))
}
/** Tách khỏi kho chung: máy này giữ nguyên kho đang có và lại dùng riêng. */
function detach() {
  off?.()
  clearTimeout(timer)
  watchLocal(null)
  off = doc = gone = null
  ready = dirty = greet = false
  base = ''
  ids = []
  mine = []
  useSync.setState({ state: 'off', room: null, peer: false, from: null })
}
export function leaveRoom() {
  detach()
  forgetRoom()
}
