import { expect, test } from 'vitest'
import { sortParcel } from './sorting'

test('chọn máy chia theo khối lượng và hình dạng', () => {
  expect(sortParcel(35, 'BAG').to).toBe('WHEEL')
  expect(sortParcel(1.2, 'BOX').to).toBe('CROSS')
  expect(sortParcel(0.3, 'ROUND').to).toBe('AGV')
  expect(sortParcel(30, 'BOX').to).toBe('CROSS')
  expect(sortParcel(0.05, 'BOX').to).toBe('AGV')
  expect(sortParcel(36, 'ROUND').to).toBe('HAND')
  expect(sortParcel(1, 'BOX', false).to).toBe('HAND')
})
