import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { App } from '../../src/App'
import { client } from '../../src/graphql'
import type { OrderSummaryFragment } from '../../src/graphql/operations.generated'

afterEach(cleanup)

it('updates inventory and follows new purchases unless the reader pins an order', async () => {
  // Start the real app against the isolated Commerce server.
  const cache = new QueryClient()
  render(createElement(QueryClientProvider, { client: cache }, createElement(App)))
  fireEvent.click(screen.getByText('Start'))
  const orders = within(await screen.findByRole('region', { name: 'Live orders' }))
  const details = within(screen.getByRole('region', { name: 'Order details' }))
  const simulationId = cache.getQueryCache().find({ queryKey: ['simulation'], exact: false })!.queryKey[1]

  async function buy(customerId: string, productId: string, quantity: number) {
    const input = { simulationId, customerId, requestKey: customerId, items: [{ productId, quantity }] }
    const { purchase } = await client.request<{ purchase: OrderSummaryFragment }>(
      'mutation Buy($input: PurchaseInput!) { purchase(input: $input) { id customerName totalCents confirmedAt } }',
      { input },
    )

    await orders.findByText(purchase.customerName, {}, { timeout: 4000 })

    return purchase
  }

  // Observe two automatic updates, then pin the first purchase while a third arrives.
  const a = await buy('customer-001', 'keyboard', 1)
  await details.findByText('ID ' + a.id)
  const b = await buy('customer-002', 'monitor', 2)
  await details.findByText('ID ' + b.id)
  fireEvent.click(orders.getByText(a.customerName))
  await details.findByText('ID ' + a.id)
  const c = await buy('customer-003', 'mouse', 3)

  // The summary and inventory advance independently of the pinned detail.
  expect(orders.getAllByRole('button').map(row => row.querySelector('span')?.textContent))
    .toEqual([c.customerName, b.customerName, a.customerName])
  expect(screen.getByRole('meter', { name: 'Mouse stock' }).getAttribute('value')).toBe('197')
  expect(details.getByText('ID ' + a.id)).toBeTruthy()

  // Resume following and compare the receipt with the purchase and seeded catalog.
  fireEvent.click(details.getByText('Back to latest'))
  await details.findByText('ID ' + c.id)
  expect(details.getByText(c.customerName)).toBeTruthy()
  expect(details.getByText(new Date(c.confirmedAt).toLocaleString('en-GB'))).toBeTruthy()
  expect(details.getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Mouse', '3', '$29.00'])
  expect(details.getByText('$' + (c.totalCents / 100).toFixed(2))).toBeTruthy()
}, 20000)
