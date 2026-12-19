import { expect, test } from 'vitest'
import { currentMonday, formatSummaryWeek, weekEnding } from '../src/aiSummaryDates'

test.each([
  [new Date(2026, 11, 14, 0, 5), '2026-12-14'],
  [new Date(2026, 11, 20, 23, 55), '2026-12-14'],
  [new Date(2027, 0, 1, 9), '2026-12-28'],
])('uses local calendar dates to choose the Monday for %s', (date, expected) => {
  expect(currentMonday(date)).toBe(expected)
})

test.each([
  ['2026-12-14', '2026-12-20'],
  ['2026-12-28', '2027-01-03'],
  ['2024-02-26', '2024-03-03'],
])('finds the inclusive Sunday for %s', (start, end) => {
  expect(weekEnding(start)).toBe(end)
})

test.each(['', '2026-12-15', '2026-02-30', 'not-a-date', '2026-2-02'])('rejects invalid week %s', value => {
  expect(weekEnding(value)).toBeNull()
  expect(formatSummaryWeek(value)).toBe('')
})

test('formats the covered dates without a timezone shift', () => {
  expect(formatSummaryWeek('2026-12-14')).toBe('14 Dec 2026 – 20 Dec 2026')
})
