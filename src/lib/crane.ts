import type { Loc, Settings } from '../types'
import { fNum, fSec } from './format'

export interface Point { row: string; bay: number; level: number }
/** Vị trí gốc: khoang 0, tầng 1. */
export const HOME: Omit<Point, 'row'> = { bay: 0, level: 1 }

type P2 = { bay: number; level: number }

/** Một lượt di chuyển: hai trục chạy đồng thời nên thời gian bằng trục chậm hơn. */
export function travel(a: P2, b: P2, s: Settings) {
  const x = (Math.abs(b.bay - a.bay) * s.bayWidth) / s.vx
  const y = (Math.abs(b.level - a.level) * s.levelHeight) / s.vy
  return { x, y, t: Math.max(x, y) }
}

/** Chu trình đơn: gốc → ô → gốc, hai lần gắp/đặt. */
export const singleCycle = (p: P2, s: Settings) => 2 * travel(HOME, p, s).t + 2 * s.handling

/** Chu trình ghép đôi: cất ở ô thứ nhất rồi lấy ngay ở ô thứ hai trong cùng chuyến. */
export function dualCycle(put: P2, pick: P2, s: Settings) {
  const dual = travel(HOME, put, s).t + travel(put, pick, s).t + travel(pick, HOME, s).t + 4 * s.handling
  const single = singleCycle(put, s) + singleCycle(pick, s)
  return { dual, single, saved: single - dual, pct: ((single - dual) / single) * 100 }
}

/** Điều chuyển: gốc → ô đi → ô đến → gốc. */
export const transferCycle = (from: P2, to: P2, s: Settings) =>
  travel(HOME, from, s).t + travel(from, to, s).t + travel(to, HOME, s).t + 2 * s.handling

export function explainSingle(loc: Pick<Loc, 'id' | 'bay' | 'level'>, s: Settings) {
  const v = travel(HOME, loc, s)
  const dx = loc.bay * s.bayWidth
  const dy = (loc.level - 1) * s.levelHeight
  const total = singleCycle(loc, s)
  return {
    total,
    lines: [
      `Trục ngang: ${loc.bay} khoang × ${fNum(s.bayWidth, 1)} m = ${fNum(dx, 1)} m; ${fNum(dx, 1)} ÷ ${fNum(s.vx, 1)} m/s = ${fSec(v.x)}`,
      `Trục nâng: ${loc.level - 1} tầng × ${fNum(s.levelHeight, 1)} m = ${fNum(dy, 1)} m; ${fNum(dy, 1)} ÷ ${fNum(s.vy, 1)} m/s = ${fSec(v.y)}`,
      `Hai trục chạy cùng lúc nên một lượt = max(${fNum(v.x, 1)}; ${fNum(v.y, 1)}) = ${fSec(v.t)}`,
      `Chu kỳ = ${fNum(v.t, 1)} (đi) + ${fNum(s.handling, 1)} (gắp/đặt) + ${fNum(v.t, 1)} (về) + ${fNum(s.handling, 1)} (gắp/đặt)`,
    ],
    summary: `Đi & về ${loc.id}: ${fSec(total)}`,
  }
}

/** Sắp danh sách lấy hàng theo ô gần nhất kế tiếp để rút ngắn đường chạy. */
export function optimizeRoute<T extends { loc: string }>(items: T[], locs: Map<string, Loc>, s: Settings): T[] {
  const rest = [...items]
  const out: T[] = []
  let cur: P2 = HOME
  while (rest.length) {
    let best = 0
    let bt = Infinity
    rest.forEach((it, i) => {
      const l = locs.get(it.loc)
      const t = l ? travel(cur, l, s).t : 1e9
      if (t < bt - 1e-9) { bt = t; best = i }
    })
    const [it] = rest.splice(best, 1)
    out.push(it)
    cur = locs.get(it.loc) ?? HOME
  }
  return out
}
