import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderList } from '../../../src/components/OrderList'

afterEach(cleanup)

it('shows a waiting message before any orders arrive', () => {
  // Start with an empty list.
  const props = { orders: [] }

  // Render the list.
  render(createElement(OrderList, props))

  // Show the empty state.
  expect(screen.getByText('Waiting for the first order')).toBeTruthy()
})

it('shows the order count, time, customer and total in a read-only list', () => {
  // Supply two orders for the same customer.
  const order = { id: 'a', customerName: 'Ari', confirmedAt: '2026-01-01T01:02:03Z', totalCents: 1050 }

  // Render both summaries.
  render(createElement(OrderList, { orders: [order, { ...order, id: 'b' }] }))

  // Each order has its own row without a selection control.
  const rows = screen.getAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(screen.getByText('2')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
  expect(rows[0].textContent).toContain(new Date(order.confirmedAt).toLocaleTimeString('en-GB'))
  expect(rows[0].textContent).toContain('Ari')
  expect(rows[0].textContent).toContain('$10.50')
})

it.each([0, 75])('preserves the reading position at scrollTop %i after two arrivals', scrollTop => {
  // Model layout with 50px rows because jsdom has no rendering engine.
  const row = (id: string) => ({ id, customerName: id, confirmedAt: '2026-01-01T00:00:00Z', totalCents: 100 })
  const view = (...ids: string[]) => createElement(OrderList, { orders: ids.map(row) })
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
