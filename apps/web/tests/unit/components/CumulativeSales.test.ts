import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CumulativeSales } from '../../../src/components/CumulativeSales'
import { useSales } from '../../../src/hooks/useSales'

vi.mock('../../../src/hooks/useSales')

const windowEnd = '2026-01-01T12:00:00Z'
const panel = createElement(CumulativeSales, { simulationId: 'one' })

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it.each([{ sales: undefined }, { sales: [] }])('waits without inventing totals when sales are $sales', ({ sales }) => {
  // Simulate loading or an empty history.
  vi.mocked(useSales).mockReturnValue({ sales, isGetSalesError: false })

  // Open the current simulation.
  render(panel)

  // Show the waiting message instead of a zero total.
  expect(useSales).toHaveBeenCalledWith('one')
  expect(screen.getByText('Waiting for sales data')).toBeTruthy()
  expect(screen.queryByText('$0.00')).toBeNull()
})

it('displays a stored zero with the latest sales window end', () => {
  // Return a stored second with no orders.
  const sales = [{ windowEnd, revenueCents: 0, orderCount: 0, cumulativeRevenueCents: 0, cumulativeOrderCount: 0 }]
  vi.mocked(useSales).mockReturnValue({ sales, isGetSalesError: false })

  // Display the summary.
  render(panel)

  // Show both zeros and format the original timestamp.
  expect(screen.getByText('$0.00')).toBeTruthy()
  expect(screen.getByText('0')).toBeTruthy()
  expect(screen.getByText('Last updated')).toBeTruthy()
  expect(screen.getByText(new Date(windowEnd).toLocaleTimeString('en-GB')).getAttribute('datetime')).toBe(windowEnd)
  expect(screen.queryByText('Waiting for sales data')).toBeNull()
})

it('reports an initial outage without displaying totals', () => {
  // Fail before the first result arrives.
  vi.mocked(useSales).mockReturnValue({ sales: undefined, isGetSalesError: true })

  // Display the unavailable state.
  render(panel)

  // Explain automatic recovery without a misleading waiting message or value.
  expect(screen.getByRole('alert').textContent).toContain('Retrying automatically')
  expect(screen.queryByText('Waiting for sales data')).toBeNull()
  expect(screen.queryByText('Revenue')).toBeNull()
})

it('displays the last summary alongside a refresh warning', () => {
  // Supply previously loaded data during an outage.
  const sales = [
    { windowEnd: '2026-01-01T11:59:59Z', revenueCents: 120000, orderCount: 15, cumulativeRevenueCents: 120000, cumulativeOrderCount: 15 },
    { windowEnd, revenueCents: 3456, orderCount: 2, cumulativeRevenueCents: 123456, cumulativeOrderCount: 17 },
  ]

  vi.mocked(useSales).mockReturnValue({ sales, isGetSalesError: true })

  // Render the failed refresh.
  render(panel)

  // Show the final row’s cumulative values and time alongside the warning.
  expect(screen.getByRole('alert').textContent).toContain('Could not update sales')
  expect(screen.getByText('$1,234.56')).toBeTruthy()
  expect(screen.getByText('17')).toBeTruthy()
  expect(screen.getByText(new Date(windowEnd).toLocaleTimeString('en-GB'))).toBeTruthy()
})
