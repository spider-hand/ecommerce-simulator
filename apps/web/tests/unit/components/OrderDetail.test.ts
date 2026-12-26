import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderDetail } from '../../../src/components/OrderDetail'
import { useOrder } from '../../../src/hooks/useOrder'

vi.mock('../../../src/hooks/useOrder')

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('distinguishes an empty history from a pending order', () => {
  // The hook has no receipt in either state.
  vi.mocked(useOrder).mockReturnValue({ order: undefined, isGetOrderError: false, retryOrder: vi.fn() })
  const props = { simulationId: 'run', pinned: false, onResume: vi.fn() }

  // Render before and after the first ID arrives.
  const page = render(createElement(OrderDetail, props))
  expect(screen.getByText('No order yet')).toBeTruthy()
  page.rerender(createElement(OrderDetail, { ...props, orderId: 'A' }))

  // Show progress while following the latest order.
  expect(screen.getByText('Loading order…')).toBeTruthy()
  expect(screen.getByText('Latest')).toBeTruthy()
  expect(screen.queryByText('Back to latest')).toBeNull()
})

it('shows the pinned receipt and notifies the parent on resume', () => {
  // Supply the confirmed purchase through the hook.
  const order = {
    id: 'A', customerName: 'Ari', confirmedAt: '2026-01-01T01:02:03Z', totalCents: 5800,
    items: [{ productName: 'Mouse', quantity: 2, unitPriceCents: 2900 }],
  }
  const onResume = vi.fn()
  vi.mocked(useOrder).mockReturnValue({ order, isGetOrderError: false, retryOrder: vi.fn() })

  // Open the pinned order and request automatic updates.
  render(createElement(OrderDetail, { simulationId: 'run', orderId: 'A', pinned: true, onResume }))
  fireEvent.click(screen.getByText('Back to latest'))

  // Verify the formatted confirmation and callback.
  expect(useOrder).toHaveBeenCalledWith('run', 'A')
  expect(screen.getByText('ID A')).toBeTruthy()
  expect(screen.getByText('Ari')).toBeTruthy()
  expect(screen.getByText(new Date(order.confirmedAt).toLocaleString('en-GB'))).toBeTruthy()
  expect(screen.getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Mouse', '2', '$29.00'])
  expect(screen.getByText('$58.00')).toBeTruthy()
  expect(onResume).toHaveBeenCalledOnce()
})

it('offers a retry when loading a receipt fails', () => {
  // Report a failed request.
  const retryOrder = vi.fn()
  vi.mocked(useOrder).mockReturnValue({ order: undefined, isGetOrderError: true, retryOrder })

  // Retry from the error message.
  render(createElement(OrderDetail, { simulationId: 'run', orderId: 'A', pinned: false, onResume: vi.fn() }))
  fireEvent.click(screen.getByText('Retry'))

  // Delegate the request to the hook.
  expect(screen.getByRole('alert').textContent).toContain('Could not load order')
  expect(retryOrder).toHaveBeenCalledOnce()
})
