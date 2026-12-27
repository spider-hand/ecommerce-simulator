import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SalesApi, type SalesPoint } from '../../../src/api-client/analytics/rest'
import { useSales } from '../../../src/hooks/useSales'

const sales: SalesPoint[] = [
  { windowEnd: '2026-01-01T11:59:59Z', revenueCents: 4000, orderCount: 1, cumulativeRevenueCents: 4000, cumulativeOrderCount: 1 },
  { windowEnd: '2026-01-01T12:00:00Z', revenueCents: 4800, orderCount: 1, cumulativeRevenueCents: 8800, cumulativeOrderCount: 2 },
]

function observe() {
  vi.useFakeTimers()
  const client = new QueryClient()

  return renderHook(useSales, {
    initialProps: 'one',
    wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children),
  })
}

async function advance(ms: number) {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('requests sales from the configured port and cancels on unmount', async () => {
  // Capture the generated request before it reaches Analytics.
  const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(new Promise(() => {}))
  vi.stubGlobal('fetch', fetch)

  // Start and stop observing this run.
  const { unmount } = observe()
  await advance(0)
  unmount()

  // The actual HTTP request includes the ID and receives the abort signal.
  expect(fetch).toHaveBeenCalledWith(
    'http://localhost:' + import.meta.env.ANALYTICS_PORT + '/simulations/one/sales',
    expect.objectContaining({ method: 'GET' }),
  )
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
})

it('polls pending sales every second and retains the last result until recovery', async () => {
  // Provide a pending result, a populated result, an outage and a recovery.
  const updated = [
    { ...sales[0], revenueCents: 5100, orderCount: 2, cumulativeRevenueCents: 5100, cumulativeOrderCount: 2 },
    { ...sales[1], cumulativeRevenueCents: 9900, cumulativeOrderCount: 3 },
  ]

  const getSales = vi.spyOn(SalesApi.prototype, 'getSales')
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(sales)
    .mockRejectedValueOnce(Error('Unavailable'))
    .mockResolvedValue(updated)

  // Observe the first two requests.
  const { result } = observe()
  await advance(990)
  expect(result.current.sales).toEqual([])
  expect(getSales).toHaveBeenCalledTimes(1)
  await advance(20)
  expect(result.current.sales).toEqual(sales)

  // Keep the last figures on failure, then replace them and clear the warning.
  await advance(1000)
  expect(result.current).toEqual({ sales, isGetSalesError: true })
  await advance(1000)
  expect(result.current).toEqual({ sales: updated, isGetSalesError: false })
})

it('ignores a previous run that resolves after restart', async () => {
  // Leave the first request in flight while the next run is pending.
  const late = Promise.withResolvers<SalesPoint[]>()
  const getSales = vi.spyOn(SalesApi.prototype, 'getSales')
    .mockReturnValueOnce(late.promise)
    .mockResolvedValue([])
  const { result, rerender } = observe()

  // Switch runs and deliver the old response last.
  rerender('two')
  await advance(10)
  late.resolve(sales)
  await advance(10)

  // Keep the new run independent even if the old request ignores cancellation.
  expect(getSales).toHaveBeenLastCalledWith({ simulationId: 'two' }, expect.anything())
  expect(result.current).toEqual({ sales: [], isGetSalesError: false })
})
