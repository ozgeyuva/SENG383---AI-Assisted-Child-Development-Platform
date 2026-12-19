import { expect, test } from 'vitest'
import { moveStatisticsWeek, statisticsWeek } from '../src/statisticsWeek'

test.each([
  ['2024-02-29', '2024-02-26', '2024-03-03'],
  ['2025-12-31', '2025-12-29', '2026-01-04'],
  ['2026-03-29', '2026-03-23', '2026-03-29'],
])('normalizes %s without local timezone shifts', (input, weekStart, weekEnd) => {
  expect(statisticsWeek(input)).toEqual({ weekStart, weekEnd })
})
test.each(['', 'abc', '2026-02-30', '2026-99-99', '0000-01-01', '9999-12-31'])('rejects invalid or unsupported dates: %s', input => {
  expect(statisticsWeek(input)).toBeNull()
})
test('stops navigation at supported calendar boundaries', () => {
  expect(moveStatisticsWeek('0001-01-01', -1)).toBeNull()
  expect(moveStatisticsWeek('9999-12-20', 1)).toBeNull()
})
