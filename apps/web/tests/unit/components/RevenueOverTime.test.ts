import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RevenueChart } from '../../../src/components/RevenueChart'
import { RevenueOverTime } from '../../../src/components/RevenueOverTime'
import { useRevenueBySecond } from '../../../src/hooks/useRevenueBySecond'

vi.mock('../../../src/components/RevenueChart', () => ({ RevenueChart: vi.fn(() => null) }))
vi.mock('../../../src/hooks/useRevenueBySecond')

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('distinguishes waiting from an initial failure', () => {
  // Analytics has no completed window.
  vi.mocked(useRevenueBySecond).mockReturnValue({ revenueBySecond: [], isGetRevenueBySecondError: false })

  // Show the waiting message, then fail the next request.
  const { rerender } = render(createElement(RevenueOverTime, { simulationId: 'one' }))
  expect(screen.getByText('Waiting for revenue data')).toBeTruthy()
  vi.mocked(useRevenueBySecond).mockReturnValue({ revenueBySecond: undefined, isGetRevenueBySecondError: true })
  rerender(createElement(RevenueOverTime, { simulationId: 'one' }))

  // An alert replaces the message and no empty chart is mounted.
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(screen.queryByText('Waiting for revenue data')).toBeNull()
  expect(RevenueChart).not.toHaveBeenCalled()
})

it('keeps the last chart on failure and passes corrected revenue on recovery', () => {
  // A failed refresh leaves one cached point.
  const point = { windowEnd: '2026-01-01T12:00:00Z', revenueCents: 3456 }
  vi.mocked(useRevenueBySecond).mockReturnValue({ revenueBySecond: [point], isGetRevenueBySecondError: true })

  // Display the cached points with an alert, then recover.
  const { rerender } = render(createElement(RevenueOverTime, { simulationId: 'one' }))
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(vi.mocked(RevenueChart).mock.calls[0][0].points).toEqual([point])

  const corrected = [{ ...point, revenueCents: 4200 }]
  vi.mocked(useRevenueBySecond).mockReturnValue({ revenueBySecond: corrected, isGetRevenueBySecondError: false })
  rerender(createElement(RevenueOverTime, { simulationId: 'one' }))

  // The chart receives the correction and the alert clears.
  expect(vi.mocked(RevenueChart).mock.calls.at(-1)![0].points).toEqual(corrected)
  expect(screen.queryByRole('alert')).toBeNull()
})
