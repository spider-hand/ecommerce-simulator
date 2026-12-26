import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderList } from '../../../src/components/OrderList'

afterEach(cleanup)

it('shows a waiting message before any orders arrive', () => {
  // Start with an empty list.
  const props = { orders: [], onSelect: vi.fn() }

  // Render the list.
  render(createElement(OrderList, props))

  // No order can be selected yet.
  expect(screen.getByText('Waiting for the first order')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

it('marks the current row and sends the chosen ID', () => {
  // Supply two orders for the same customer.
  const order = { id: 'a', customerName: 'Ari', confirmedAt: '2026-01-01T01:02:03Z', totalCents: 1050 }
  const onSelect = vi.fn()

  // Choose the second row.
  render(createElement(OrderList, { orders: [order, { ...order, id: 'b' }], activeId: 'a', onSelect }))
  const [first, second] = screen.getAllByRole('button')
  fireEvent.click(second)

  // Check the displayed summary and distinguish the two IDs.
  expect(first.getAttribute('aria-current')).toBe('true')
  expect(first.textContent).toContain(new Date(order.confirmedAt).toLocaleTimeString('en-GB'))
  expect(first.textContent).toContain('Ari')
  expect(first.textContent).toContain('$10.50')
  expect(onSelect).toHaveBeenCalledWith('b')
})

it.each([0, 75])('preserves the reading position at scrollTop %i after two arrivals', scrollTop => {
  // Model layout with 50px rows because jsdom has no rendering engine.
  const row = (id: string) => ({ id, customerName: id, confirmedAt: '2026-01-01T00:00:00Z', totalCents: 100 })
  const view = (...ids: string[]) => createElement(OrderList, { orders: ids.map(row), onSelect: vi.fn() })
  const page = render(view('B', 'A'))
  const first = screen.getAllByRole('button')[0]
  const container = first.parentElement!
  container.scrollTop = scrollTop
  vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 200, 50))

  // Prepend two new orders.
  page.rerender(view('D', 'C', 'B', 'A'))

  // The top stays at zero. Readers in history move down by the combined row height.
  expect(container.scrollTop).toBe(scrollTop === 0 ? 0 : scrollTop + 100)
})
