import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SalesApi } from '../../src/api-client/analytics/rest'
import { App } from '../../src/App'
import { client } from '../../src/api-client/commerce/graphql'
import type { DashboardSnapshotFragment } from '../../src/api-client/commerce/graphql/operations.generated'
import { closeSimulation, purchase } from './helpers/commerce'

async function getSimulation(id: string) {
  const result = await client.request<{ simulation: { intakeStatus: string; orders: { id: string }[] } }>(
    'query Run($id: ID!) { simulation(id: $id) { intakeStatus orders(limit: 1) { id } } }',
    { id },
  )

  return result.simulation
}

beforeEach(() => {
  // This suite runs Commerce in isolation from Analytics.
  vi.spyOn(SalesApi.prototype, 'getBestSellers').mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('updates inventory and shows purchases newest first', async () => {
  // Keep the three manual orders isolated from automatic purchases.
  vi.spyOn(SalesApi.prototype, 'getSales').mockResolvedValue([])
  const cache = new QueryClient()
  render(createElement(QueryClientProvider, { client: cache }, createElement(App)))
  fireEvent.click(await screen.findByText('Start'))
  const orders = within(await screen.findByRole('region', { name: 'Live orders' }))
  const simulationId = cache.getQueryData<{ id: string }>(['currentSimulation'])!.id

  async function buy(customerId: string, productId: string, quantity: number) {
    const input = { simulationId, customerId, requestKey: customerId, items: [{ productId, quantity }] }
    await purchase(input)

    await orders.findByText(`×${quantity}`, {}, { timeout: 4000 })
  }

  // Submit three purchases across polling intervals.
  await buy('customer-001', 'keyboard', 1)
  await buy('customer-002', 'monitor', 2)
  await buy('customer-003', 'mouse', 3)

  // Display the latest order first and deduct all three mice.
  const rows = orders.getAllByRole('listitem')
  expect(rows).toHaveLength(3)
  expect(rows[0].textContent).toContain('Mouse ×3')
  expect(rows[1].textContent).toContain('Monitor ×2')
  expect(rows[2].textContent).toContain('Keyboard ×1')
  expect(rows[0].textContent).toContain('$87.00')
  expect(screen.getByRole('meter', { name: 'Mouse stock' }).getAttribute('value')).toBe('197')

  await closeSimulation(simulationId)
}, 20000)

it('restarts a running store and keeps the previous history separate', async () => {
  // Use real Commerce and supply analytics only for the original run.
  const sales = vi.spyOn(SalesApi.prototype, 'getSales').mockResolvedValue([])
  const cache = new QueryClient()
  render(createElement(QueryClientProvider, { client: cache }, createElement(App)))
  fireEvent.click(await screen.findByText('Start'))
  await screen.findByText('Restart')

  const current = () => cache.getQueryData<DashboardSnapshotFragment>(['currentSimulation'])!
  const { id, inventory } = current()

  const point = {
    windowEnd: '2026-01-01T12:00:00Z',
    revenueCents: 8800,
    orderCount: 2,
    cumulativeRevenueCents: 8800,
    cumulativeOrderCount: 2,
  }

  sales.mockImplementation(async ({ simulationId }) => simulationId === id ? [point] : [])

  vi.mocked(SalesApi.prototype.getBestSellers).mockImplementation(async ({ simulationId }) =>
    simulationId === id ? [{ productId: 'mouse', quantity: 12 }] : [])

  const summary = within(screen.getByRole('region', { name: 'Cumulative sales' }))
  await summary.findByText('$88.00', {}, { timeout: 4000 })
  expect(summary.queryByRole('alert')).toBeNull()
  await within(screen.getByRole('region', { name: 'Best sellers' })).findByText('Mouse', {}, { timeout: 4000 })

  // Restart without stopping Commerce.
  fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
  await screen.findByText('Waiting for sales data')

  // Only the new run is active, with every item restocked and no old sales.
  const nextId = current().id
  expect(nextId).not.toBe(id)
  expect(sales).toHaveBeenCalledWith({ simulationId: nextId }, expect.anything())
  expect(screen.getByText('Waiting for sales data')).toBeTruthy()
  expect(screen.queryByText('$88.00')).toBeNull()
  expect(screen.getByText('Waiting for ranking data')).toBeTruthy()
  expect(within(screen.getByRole('region', { name: 'Live orders' })).getAllByRole('listitem')).toHaveLength(1)

  for (const { product } of inventory) {
    const meter = screen.getByRole('meter', { name: product.name + ' stock' })
    expect(meter.getAttribute('value')).toBe(String(product.initialQuantity))
  }

  expect((await getSimulation(id)).intakeStatus).toBe('CLOSED')
  await closeSimulation(nextId)
}, 15000)

it('keeps two dashboards on the same run without generating browser orders', async () => {
  // Open two independent query caches against Commerce without its background worker.
  vi.spyOn(SalesApi.prototype, 'getSales').mockResolvedValue([])
  const first = new QueryClient()
  const second = new QueryClient()
  const id = (cache: QueryClient) => cache.getQueryData<{ id: string }>(['currentSimulation'])?.id

  render(createElement(QueryClientProvider, { client: first }, createElement(App)))
  fireEvent.click(await screen.findByText('Start'))
  await screen.findByText('Restart')

  // Open the second dashboard and restart from the first.
  render(createElement(QueryClientProvider, { client: second }, createElement(App)))
  await waitFor(() => expect(screen.getAllByText('Restart')).toHaveLength(2))
  const previous = id(first)!
  expect(id(second)).toBe(previous)
  fireEvent.click(screen.getAllByText('Restart')[0])

  // Both dashboards follow the replacement, with no client-side orders.
  await waitFor(() => {
    expect(id(first)).not.toBe(previous)
    expect(id(second)).toBe(id(first))
  }, { timeout: 4000 })

  expect((await getSimulation(previous)).orders).toEqual([])
  expect((await closeSimulation(id(first)!)).orders).toEqual([])
})
