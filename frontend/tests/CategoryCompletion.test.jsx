import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import CategoryCompletion from '../src/CategoryCompletion'

afterEach(cleanup)
test.each([[3, 2, 67, '67%'], [2, 0, 0, '0%'], [0, 0, null, 'N/A']])('shows completed/total counts (%i/%i) beside the supplied percentage', (totalTasks, completedTasks, completionRate, rate) => {
  render(<CategoryCompletion statistics={{ categories: [{ category: 'Academic', totalTasks, completedTasks, completionRate }] }} />)
  const row = screen.getByRole('listitem', { name: 'Academic' })
  expect(within(row).getByText(completedTasks + ' / ' + totalTasks, { exact: true })).toBeInTheDocument()
  expect(within(row).getByText(rate, { exact: true })).toBeInTheDocument()
  expect(within(row).getByText('Academic tasks completed:')).toHaveClass('sr-only')
})
test('loading or failed data never fabricates zero category counts', () => {
  render(<CategoryCompletion statistics={null} />)
  expect(screen.getByText('Category statistics are unavailable.')).toBeInTheDocument()
  expect(screen.queryByText('0 / 0')).not.toBeInTheDocument()
  expect(screen.queryByText('N/A')).not.toBeInTheDocument()
})
