import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderList } from '../../../src/components/OrderList'

afterEach(cleanup)

it('shows a waiting message before any orders arrive', () => {
  // Start with an empty list.
  const props = { orders: [], inventory: [] }

  // Render the list.
  render(createElement(OrderList, props))

  // Show the empty state.
  expect(screen.getByText('Waiting for the first order')).toBeTruthy()
})

it('shows the time, total and quantities of all products in one order', () => {
  // Supply the catalog and a purchase with two different products.
  const inventory = [
    { quantity: 198, product: { id: 'mouse', name: 'Mouse', iconPath: '/mouse.webp', unitPriceCents: 2900, initialQuantity: 200 } },
    { quantity: 199, product: { id: 'hub', name: 'USB Hub', iconPath: '/hub.webp', unitPriceCents: 2400, initialQuantity: 200 } },
  ]
  const order = {
    id: 'order-123',
    confirmedAt: '2026-01-01T01:02:03Z',
    totalCents: 8200,
    items: [{ productId: 'hub', quantity: 1 }, { productId: 'mouse', quantity: 2 }],
  }

  // Render the purchase.
  render(createElement(OrderList, { orders: [order], inventory }))

  // Keep the summary and both illustrated items together without exposing the order ID.
  const row = screen.getByRole('listitem')
  expect(screen.queryByRole('button')).toBeNull()
  expect(row.textContent).not.toContain(order.id)
  expect(row.textContent).toContain(new Date(order.confirmedAt).toLocaleTimeString('en-GB'))
  expect(row.textContent).toContain('$82.00')
  expect(row.textContent).toContain('USB Hub ×1')
  expect(row.textContent).toContain('Mouse ×2')
  expect(screen.getByText('Mouse').querySelector('img')?.getAttribute('src')).toBe('/mouse.webp')
})

it.each([0, 75])('preserves the reading position at scrollTop %i after two arrivals', scrollTop => {
  // Model layout with 50px rows because jsdom has no rendering engine.
  const row = (id: string) => ({ id, items: [], confirmedAt: '2026-01-01T00:00:00Z', totalCents: 100 })
  const view = (...ids: string[]) => createElement(OrderList, { orders: ids.map(row), inventory: [] })
  const page = render(view('B', 'A'))
  const first = screen.getAllByRole('listitem')[0]
  const container = first.parentElement!
  container.scrollTop = scrollTop
  vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 200, 50))

  // Prepend two new orders.
  page.rerender(view('D', 'C', 'B', 'A'))

  // The top stays at zero. Readers in history move down by the combined row height.
  expect(container.scrollTop).toBe(scrollTop === 0 ? 0 : scrollTop + 100)
})
