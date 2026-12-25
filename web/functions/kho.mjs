import { getStore } from '@netlify/blobs'

/**
 * Kho dùng chung theo mã nối: máy chủ chỉ cất và trả bản ghi mới nhất, mọi quy tắc nghiệp vụ chạy trên trình duyệt.
 *   GET /api/kho/<mã>?co=<bản đang có>   200 kèm bản ghi, 204 khi chưa có gì mới, 404 khi mã không còn
 *   PUT /api/kho/<mã>                    ghi bản ghi mới, trả 204
 * Mã không ai ghi trong 24 giờ coi như hết hạn.
 */
const DAY = 24 * 3600e3
const MAX = 300_000
const CODE = /^[A-HJ-NP-Z2-9]{6}$/
const say = (status, body = null) => new Response(body, { status, headers: { 'cache-control': 'no-store', ...(body && { 'content-type': 'application/json' }) } })
const live = (r) => r && Date.now() - r.metadata.at < DAY
const valid = (x) => !!x && Number.isInteger(x.rev) && ['by', 'kind', 'msg', 'crane', 'z'].every((k) => typeof x[k] === 'string') && Array.isArray(x.ids) && x.ids.length <= 100

export default async (req, { params }) => {
  const code = params.ma ?? ''
  if (!CODE.test(code)) return say(400)
  const kho = getStore({ name: 'kho', consistency: 'strong' })
  if (req.method === 'GET') {
    const have = new URL(req.url).searchParams.get('co')
    if (have) {
      const m = await kho.getMetadata(code)
      if (!live(m)) return say(404)
      if (m.metadata.key === have) return say(204)
    }
    const r = await kho.getWithMetadata(code, { type: 'text' })
    return live(r) ? say(200, r.data) : say(404)
  }
  const text = await req.text()
  if (text.length > MAX) return say(413)
  let x = null
  try { x = JSON.parse(text) } catch { /* không phải JSON */ }
  if (!valid(x)) return say(400)
  await kho.set(code, text, { metadata: { key: `${x.by}:${x.rev}`, at: Date.now() } })
  return say(204)
}
export const config = { path: '/api/kho/:ma', method: ['GET', 'PUT'] }
