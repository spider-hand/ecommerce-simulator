import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as autoPurchase from '../../src/hooks/useAutoPurchase'
import { closeSimulation, getSimulation } from '../../src/graphql/simulation'
import { App } from '../../src/App'
import { client } from '../../src/graphql'
import type { OrderSummaryFragment } from '../../src/graphql/operations.generated'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('updates inventory and shows purchases newest first', async () => {
  // Keep the three manual orders isolated from automatic purchases.
  vi.spyOn(autoPurchase, 'useAutoPurchase').mockReturnValue({ phase: 'Running', error: '' })
  const cache = new QueryClient()
  render(createElement(QueryClientProvider, { client: cache }, createElement(App)))
  fireEvent.click(screen.getByText('Start'))
  const orders = within(await screen.findByRole('region', { name: 'Live orders' }))
  const simulationId = cache.getQueryCache().find({ queryKey: ['simulation'], exact: false })!.queryKey[1] as string

  async function buy(customerId: string, productId: string, quantity: number) {
    const input = { simulationId, customerId, requestKey: customerId, items: [{ productId, quantity }] }
    const { purchase } = await client.request<{ purchase: OrderSummaryFragment }>(
      'mutation Buy($input: PurchaseInput!) { purchase(input: $input) { id customerName totalCents confirmedAt } }',
      { input },
    )

    await orders.findByText(purchase.customerName, {}, { timeout: 4000 })

    return purchase
  }

  // Submit three purchases across polling intervals.
  const a = await buy('customer-001', 'keyboard', 1)
  const b = await buy('customer-002', 'monitor', 2)
  const c = await buy('customer-003', 'mouse', 3)

  // Display the latest order first and deduct all three mice.
  const rows = orders.getAllByRole('listitem')
  expect(rows.map(row => row.querySelector('span')?.textContent)).toEqual([c.customerName, b.customerName, a.customerName])
  expect(rows[0].textContent).toContain('$87.00')
  expect(screen.getByRole('meter', { name: 'Mouse stock' }).getAttribute('value')).toBe('197')

  await closeSimulation(simulationId)
}, 20000)

it('sells out and closes intake after all purchases settle', async () => {
  // Use the real browser client, Commerce and seeded PostgreSQL inventory.
  const cache = new QueryClient()
  render(createElement(QueryClientProvider, { client: cache }, createElement(App)))

  // Run unattended through the final close response.
  fireEvent.click(screen.getByText('Start'))
  await screen.findByText('Completed', {}, { timeout: 150000 })

  // Reconcile every line of every confirmed order with the stock reduction.
  const id = cache.getQueryCache().find({ queryKey: ['simulation'], exact: false })!.queryKey[1] as string
  const run = await getSimulation(id, AbortSignal.timeout(5000))
  expect(run.intakeStatus).toBe('CLOSED')

  type Line = { productId: string; quantity: number }
  const { simulation } = await client.request<{ simulation: { orders: { items: Line[] }[] } }>(
    'query Reconcile($id: ID!) { simulation(id: $id) { orders { items { productId quantity } } } }',
    { id },
  )

  const sold = new Map<string, number>()

  for (const { items } of simulation.orders) {
    for (const { productId, quantity } of items) {
      sold.set(productId, (sold.get(productId) ?? 0) + quantity)
    }
  }

  for (const { product, quantity } of run.inventory) {
    expect(quantity).toBe(0)
    expect(sold.get(product.id)).toBe(product.initialQuantity - quantity)
  }
}, 180000)
