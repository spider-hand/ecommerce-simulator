import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CumulativeSales } from '../../../src/components/CumulativeSales'
import { useSales } from '../../../src/hooks/useSales'

vi.mock('../../../src/hooks/useSales')

const updatedAt = '2026-01-01T12:00:00Z'
const panel = createElement(CumulativeSales, { simulationId: 'one' })

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it.each([undefined, null])('waits without inventing totals when sales are %s', sales => {
  // Simulate loading or an explicit pending response.
  vi.mocked(useSales).mockReturnValue({ sales, isGetSalesError: false })

  // Open the current simulation.
  render(panel)

  // Show the waiting message instead of a zero total.
  expect(useSales).toHaveBeenCalledWith('one')
  expect(screen.getByText('Waiting for sales data')).toBeTruthy()
  expect(screen.queryByText('$0.00')).toBeNull()
})

it('displays a stored zero with the latest sales window end', () => {
  // Return a populated summary with no orders.
  vi.mocked(useSales).mockReturnValue({ sales: { revenueCents: 0, orderCount: 0, updatedAt }, isGetSalesError: false })

  // Display the summary.
  render(panel)

  // Show both zeros and format the original timestamp.
  expect(screen.getByText('$0.00')).toBeTruthy()
  expect(screen.getByText('0')).toBeTruthy()
  expect(screen.getByText('Last updated')).toBeTruthy()
  expect(screen.getByText(new Date(updatedAt).toLocaleTimeString('en-GB')).getAttribute('datetime')).toBe(updatedAt)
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
  const sales = { revenueCents: 123456, orderCount: 17, updatedAt }
  vi.mocked(useSales).mockReturnValue({ sales, isGetSalesError: true })

  // Render the failed refresh.
  render(panel)

  // Retain all three fields and mark them as stale.
  expect(screen.getByRole('alert').textContent).toContain('Could not update sales')
  expect(screen.getByText('$1,234.56')).toBeTruthy()
  expect(screen.getByText('17')).toBeTruthy()
  expect(screen.getByText(new Date(updatedAt).toLocaleTimeString('en-GB'))).toBeTruthy()
})
