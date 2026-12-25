export type Shape = 'BOX' | 'BAG' | 'FLAT' | 'ROUND'
export type Sorter = 'AGV' | 'CROSS' | 'WHEEL' | 'HAND'
export const SHAPE: Record<Shape, string> = { BOX: 'Hộp, đáy phẳng', BAG: 'Bao, túi mềm', FLAT: 'Mỏng, nhẹ', ROUND: 'Tròn, dễ lăn' }
export const SORTER: Record<Sorter, { name: string; note: string }> = {
  AGV: { name: 'Robot AGV', note: 'Kiện mỏng, tròn hoặc dưới 0,1 kg' }, CROSS: { name: 'Cross-belt Sorter', note: 'Hộp, túi từ 0,1 đến 30 kg' },
  WHEEL: { name: 'Wheel Sorter Matrix', note: 'Kiện trên 30 kg' }, HAND: { name: 'Chia tay', note: 'Nhãn không đọc được, kiện không hợp máy nào' },
}

/** Quy tắc chọn máy của tổ hợp Quang Minh: khối lượng trước, hình dạng sau. */
export function sortParcel(kg: number, shape: Shape, readable = true): { to: Sorter; why: string } {
  if (!readable) return { to: 'HAND', why: 'Máy không đọc được nhãn nên không biết điểm đến.' }
  if (kg > 30) return shape === 'ROUND' ? { to: 'HAND', why: 'Kiện nặng và tròn: vượt tải của khay robot, lại khó nằm yên trên cụm bánh xe.' } : { to: 'WHEEL', why: 'Kiện trên 30 kg, vượt mức của cross-belt.' }
  if (shape === 'ROUND') return { to: 'AGV', why: 'Kiện tròn dễ lăn khỏi băng tải, cần nằm trên khay.' }
  if (shape === 'FLAT') return { to: 'AGV', why: 'Kiện mỏng, nhẹ dễ trượt hoặc kẹt ở khe băng tải.' }
  if (kg < 0.1) return { to: 'AGV', why: 'Kiện dưới 0,1 kg, nhẹ hơn mức phù hợp của cross-belt.' }
  return { to: 'CROSS', why: 'Kiện tiêu chuẩn từ 0,1 đến 30 kg.' }
}
