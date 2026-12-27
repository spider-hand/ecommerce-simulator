import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { GraphQLError } from 'graphql'
import { ClientError } from 'graphql-request'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DashboardSnapshotFragment } from '../../../src/api-client/commerce/graphql/operations.generated'
import { closeSimulation, getCustomerIds, getSimulation, purchase } from '../../../src/api-client/commerce/graphql/simulation'
import { useSimulation } from '../../../src/hooks/useSimulation'
import { generatePurchase, nextPurchaseDelayMs } from '../../../src/utils/purchase'
import { useAutoPurchase } from '../../../src/hooks/useAutoPurchase'

vi.mock('../../../src/api-client/commerce/graphql/simulation')
vi.mock('../../../src/utils/purchase', { spy: true })

const key = ['simulation', 'run']
const product = { id: 'a', name: 'A', initialQuantity: 5, unitPriceCents: 50, iconPath: '' }
const run: DashboardSnapshotFragment = {
  id: 'run', intakeStatus: 'OPEN',
  inventory: [{ product, quantity: 5 }], orders: [],
}
const sold = { ...run, inventory: [{ product, quantity: 0 }] }
const closed = { ...sold, intakeStatus: 'CLOSED' as const }

function start(client = new QueryClient()) {
  client.setQueryData(key, run)

  return renderHook(() => useAutoPurchase('run'), {
    wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children),
  })
}

async function advance(ms: number) {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(nextPurchaseDelayMs).mockReturnValue(250)
  vi.mocked(getCustomerIds).mockResolvedValue(['customer'])
  vi.mocked(purchase).mockResolvedValue({ id: 'order' })
  vi.mocked(closeSimulation).mockResolvedValue(closed)
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.useRealTimers()
})

it('sends immediately, overlaps requests and drains them before closing once', async () => {
  // Hold the first response while a second purchase sells out the store.
  const client = new QueryClient()
  const first = Promise.withResolvers<{ id: string }>()
  vi.mocked(purchase).mockReturnValueOnce(first.promise)
  const { result, rerender } = start(client)

  // Rerender before the next timer fires, then report the final stock.
  await advance(0)
  expect(purchase).toHaveBeenCalledTimes(1)
  rerender()
  await advance(250)
  client.setQueryData(key, sold)
  await advance(1000)

  // No new orders or closure while the original response is pending.
  expect(purchase).toHaveBeenCalledTimes(2)
  expect(result.current.phase).toBe('Finishing')
  expect(closeSimulation).not.toHaveBeenCalled()

  first.resolve({ id: 'first' })
  await advance(1000)
  expect(closeSimulation).toHaveBeenCalledTimes(1)
  expect(result.current.phase).toBe('Completed')
  expect(client.getQueryData(key)).toEqual(closed)
})

it('pauses until all retries settle and preserves each request key', async () => {
  // Both requests fail, then the second retry stays in flight.
  const first = Promise.withResolvers<{ id: string }>()
  const last = Promise.withResolvers<{ id: string }>()
  vi.mocked(purchase).mockReturnValueOnce(first.promise).mockRejectedValueOnce(new TypeError())
    .mockResolvedValueOnce({ id: 'ok' }).mockReturnValueOnce(last.promise)
  const { result } = start()

  // Let the second fail before the first, then advance beyond both retry timers.
  await advance(300)
  first.reject(new TypeError())
  await advance(2000)

  // Only retries were sent, in failure order. Resume after the last one.
  const calls = vi.mocked(purchase).mock.calls
  expect(calls).toHaveLength(4)
  expect(calls[2]).toEqual(calls[1])
  expect(calls[3]).toEqual(calls[0])
  expect(result.current.phase).toBe('Retrying')

  last.resolve({ id: 'ok' })
  await advance(250)
  expect(result.current.phase).toBe('Running')
  expect(calls).toHaveLength(5)
})

it('stops after three retries even when inventory is depleted', async () => {
  // Simulate a lost response and a sold-out snapshot during backoff.
  const client = new QueryClient()
  vi.mocked(purchase).mockRejectedValue(new DOMException('Timeout', 'TimeoutError'))
  const { result } = start(client)

  // Allow all retries to time out.
  await advance(0)
  client.setQueryData(key, sold)
  await advance(10000)

  // Unknown outcomes must not be marked complete.
  expect(purchase).toHaveBeenCalledTimes(4)
  expect(result.current.phase).toBe('Error')
  expect(closeSimulation).not.toHaveBeenCalled()
})

function rejection(code: string) {
  return new ClientError({
    status: 200, body: '', headers: new Headers(), errors: [new GraphQLError('Rejected', { extensions: { code } })],
  }, { query: 'mutation Purchase' })
}

it('discards the whole rejected order and refreshes stock before choosing again', async () => {
  // Delay the refresh after a stock conflict.
  const client = new QueryClient()
  const refresh = Promise.withResolvers<void>()
  vi.spyOn(client, 'invalidateQueries').mockReturnValue(refresh.promise)
  vi.mocked(purchase).mockRejectedValueOnce(rejection('INSUFFICIENT_STOCK'))
  start(client)

  // Supply a new snapshot with just one remaining unit.
  await advance(1000)
  expect(purchase).toHaveBeenCalledTimes(1)
  client.setQueryData(key, { ...run, inventory: [{ product, quantity: 1 }] })
  refresh.resolve()
  await advance(250)

  // Start a fresh order for the available quantity.
  const [[original], [next]] = vi.mocked(purchase).mock.calls
  expect(next.requestKey).not.toBe(original.requestKey)
  expect(next.items).toEqual([{ productId: 'a', quantity: 1 }])
})

it('stops on other domain errors', async () => {
  // Reject the request for a non-stock reason.
  vi.mocked(purchase).mockRejectedValue(rejection('PURCHASE_REJECTED'))
  const { result } = start()

  // Advance beyond the retry window.
  await advance(10000)

  // Avoid retrying invalid input.
  expect(purchase).toHaveBeenCalledTimes(1)
  expect(result.current.phase).toBe('Error')
})

it('reports a failed close without displaying completion', async () => {
  // Fail the final mutation.
  const client = new QueryClient()
  vi.mocked(closeSimulation).mockRejectedValue(Error())
  const { result } = start(client)

  // Report sold-out inventory.
  await advance(0)
  client.setQueryData(key, sold)
  await advance(250)

  // Offer a recovery action.
  expect(result.current.phase).toBe('Error')
  expect(result.current.error).toContain('reload')
})

it('cancels a scheduled retry on unmount', async () => {
  // Start a retry timer.
  vi.mocked(purchase).mockRejectedValue(new TypeError())
  const page = start()
  await advance(0)

  // Leave before retrying.
  page.unmount()
  await advance(10000)

  // No more requests may start.
  expect(purchase).toHaveBeenCalledTimes(1)
})

it('waits for a successful retry even after the final unit sells', async () => {
  // Lose the original response and hold the retry open.
  const client = new QueryClient()
  const retry = Promise.withResolvers<{ id: string }>()
  vi.mocked(purchase).mockRejectedValueOnce(new TypeError()).mockReturnValueOnce(retry.promise)
  const { result } = start(client)

  // Discover the sale before the retry returns.
  await advance(0)
  client.setQueryData(key, sold)
  await advance(1000)
  expect(closeSimulation).not.toHaveBeenCalled()

  // Close only once the original order has been confirmed.
  retry.resolve({ id: 'confirmed' })
  await advance(1000)
  expect(purchase).toHaveBeenCalledTimes(2)
  expect(closeSimulation).toHaveBeenCalledTimes(1)
  expect(result.current.phase).toBe('Completed')
})

it('does not resume from late responses after unmount', async () => {
  // Hold a normal purchase open while another purchase is scheduled.
  const pending = Promise.withResolvers<{ id: string }>()
  vi.mocked(purchase).mockReturnValueOnce(pending.promise)
  const page = start()
  await advance(0)

  // Leave and then deliver the late response.
  page.unmount()
  pending.resolve({ id: 'late' })
  await advance(1000)

  // Neither the timer nor the callback may place another order.
  expect(purchase).toHaveBeenCalledTimes(1)
  expect(closeSimulation).not.toHaveBeenCalled()
})

it('draws new purchases and ignores a late inventory response from the previous run', async () => {
  // Keep the first poll pending while both hooks share the dashboard cache.
  const client = new QueryClient()
  const poll = Promise.withResolvers<DashboardSnapshotFragment>()
  vi.mocked(getSimulation).mockReturnValueOnce(poll.promise)

  function mount(initial: DashboardSnapshotFragment) {
    return renderHook(() => {
      const { simulation } = useSimulation(initial)
      useAutoPurchase(initial.id)

      return simulation
    }, {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children),
    })
  }

  // Replace the dashboard while the old request is in flight.
  const first = mount(run)
  await advance(1010)
  expect(getSimulation).toHaveBeenCalledWith(run.id, expect.anything())
  first.unmount()

  const next = { ...run, id: 'next' }
  const previousCount = vi.mocked(purchase).mock.calls.length
  const second = mount(next)
  await advance(0)

  // A late sold-out snapshot must not change the new stock, orders or purchase cadence.
  poll.resolve({
    ...closed,
    orders: [{ id: 'old', customerName: 'Ari', confirmedAt: '2026-01-01T00:00:00Z', totalCents: 50 }],
  })
  await advance(249)
  expect(second.result.current).toEqual(next)
  expect(purchase).toHaveBeenCalledTimes(previousCount + 1)
  expect(purchase).toHaveBeenLastCalledWith(expect.objectContaining({ simulationId: next.id }))
  expect(generatePurchase).toHaveBeenCalledTimes(previousCount + 1)

  await advance(1)
  expect(purchase).toHaveBeenCalledTimes(previousCount + 2)
  expect(closeSimulation).not.toHaveBeenCalled()
})
