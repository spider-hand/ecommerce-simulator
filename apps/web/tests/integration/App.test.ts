import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api-client/commerce/graphql/simulation'
import { SalesApi } from '../../src/api-client/analytics/rest'
import * as autoPurchase from '../../src/hooks/useAutoPurchase'
import { closeSimulation, getSimulation } from '../../src/api-client/commerce/graphql/simulation'
import { App } from '../../src/App'
import { client } from '../../src/api-client/commerce/graphql'
import type { OrderSummaryFragment } from '../../src/api-client/commerce/graphql/operations.generated'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('updates inventory and shows purchases newest first', async () => {
  // Keep the three manual orders isolated from automatic purchases.
  vi.spyOn(SalesApi.prototype, 'getSales').mockImplementation(async ({ simulationId }) => ({ simulationId, status: 'pending', sales: null }))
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

it('closes after sellout and restarts with fresh inventory and orders', async () => {
  // Use the real browser client, Commerce and seeded PostgreSQL inventory.
  const sales = vi.spyOn(SalesApi.prototype, 'getSales').mockRejectedValue(Error('Analytics unavailable'))
  const cache = new QueryClient()
  render(createElement(QueryClientProvider, { client: cache }, createElement(App)))

  // Run unattended through the final close response.
  fireEvent.click(screen.getByText('Start'))
  await screen.findByText(/Could not update sales/)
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

  // Recover Analytics after sellout. The completed run still receives updates.
  sales.mockImplementation(async ({ simulationId }) => simulationId === id
    ? { simulationId, status: 'ready', sales: { revenueCents: 8800, orderCount: 2, updatedAt: '2026-01-01T12:00:00Z' } }
    : { simulationId, status: 'pending', sales: null })
  const summary = within(screen.getByRole('region', { name: 'Cumulative sales' }))
  await summary.findByText('$88.00', {}, { timeout: 4000 })
  expect(summary.queryByRole('alert')).toBeNull()

  // Hold the next customer lookup so the initial display cannot race the first purchase.
  const ready = Promise.withResolvers<void>()
  const loadCustomers = api.getCustomerIds
  vi.spyOn(api, 'getCustomerIds').mockImplementationOnce(() => ready.promise.then(loadCustomers))

  // Restart without changing the database or restarting Commerce.
  fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
  await screen.findByText('Waiting for the first order')

  // Only the new run is active, with every item replenished and no old order rows.
  const active = cache.getQueryCache().findAll({ queryKey: ['simulation'], type: 'active' })
  expect(active).toHaveLength(1)
  const nextId = active[0].queryKey[1] as string
  expect(nextId).not.toBe(id)
  expect(sales).toHaveBeenCalledWith({ simulationId: nextId }, expect.anything())
  expect(screen.getByText('Waiting for sales data')).toBeTruthy()
  expect(screen.queryByText('$88.00')).toBeNull()
  expect(within(screen.getByRole('region', { name: 'Live orders' })).getAllByRole('listitem')).toHaveLength(1)

  for (const { product } of run.inventory) {
    const meter = screen.getByRole('meter', { name: product.name + ' stock' })
    expect(meter.getAttribute('value')).toBe(String(product.initialQuantity))
  }

  // Resume automatic purchases and verify that the closed run stays unchanged.
  ready.resolve()
  await waitFor(() => expect(screen.queryByText('Waiting for the first order')).toBeNull(), { timeout: 5000 })
  expect((await getSimulation(nextId, AbortSignal.timeout(5000))).orders.length).toBeGreaterThan(0)
  expect(await getSimulation(id, AbortSignal.timeout(5000))).toEqual(run)
}, 180000)
