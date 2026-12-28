import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SalesApi, type BestSeller, type RevenuePoint } from '../../../src/api-client/analytics/rest'
import { useBestSellers, useRevenueBySecond } from '../../../src/hooks/useSales'

const revenuePoints: RevenuePoint[] = [
  { windowEnd: '2026-01-01T11:59:59Z', revenueCents: 4000 },
  { windowEnd: '2026-01-01T12:00:00Z', revenueCents: 4800 },
]

function observe<T>(hook: (simulationId: string) => T) {
  vi.useFakeTimers()
  const client = new QueryClient()

  return renderHook(hook, {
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

it('requests revenue from the configured port and cancels on unmount', async () => {
  // Capture the generated request before it reaches Analytics.
  const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(new Promise(() => {}))
  vi.stubGlobal('fetch', fetch)

  // Start and stop observing this run.
  const { unmount } = observe(useRevenueBySecond)
  await advance(0)
  unmount()

  // The actual HTTP request includes the ID and receives the abort signal.
  expect(fetch).toHaveBeenCalledWith(
    'http://localhost:' + import.meta.env.ANALYTICS_PORT + '/simulations/one/revenue-by-second?limit=60',
    expect.objectContaining({ method: 'GET' }),
  )
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
})

it.each([
  { name: 'revenue', hook: useRevenueBySecond, interval: 5000, error: 'isGetRevenueError' },
  { name: 'ranking', hook: useBestSellers, interval: 1000, error: 'isGetBestSellersError' },
])('aborts a stalled $name request after five seconds and resumes polling', async ({ hook, interval, error }) => {
  // Drive the native timeout with Vitest's clock.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
    const controller = new AbortController()

    setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms)

    return controller.signal
  })

  // Leave the first HTTP request pending until its signal aborts.
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockImplementationOnce((_, init) => new Promise((_, reject) => {
      const signal = init!.signal!

      signal.addEventListener('abort', () => reject(signal.reason))
    }))
    .mockResolvedValueOnce(Response.json([]))

  vi.stubGlobal('fetch', fetch)

  // Polling must not interrupt the request before its deadline.
  const { result } = observe<unknown>(hook)
  await advance(4999)

  const signal = fetch.mock.calls[0][1]?.signal

  expect(signal?.aborted).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(1)

  // The timeout reports an error and the next scheduled request clears it.
  await advance(2)
  expect(signal?.reason?.name).toBe('TimeoutError')
  expect(result.current).toHaveProperty(error, true)

  await advance(interval)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(result.current).toHaveProperty(error, false)
})

it('polls pending revenue every five seconds and retains the last result until recovery', async () => {
  // Provide a pending result, a populated result, an outage and a recovery.
  const updated = [
    { ...revenuePoints[0], revenueCents: 5100 },
    revenuePoints[1],
  ]

  const getRevenueBySecond = vi.spyOn(SalesApi.prototype, 'getRevenueBySecond')
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(revenuePoints)
    .mockRejectedValueOnce(Error('Unavailable'))
    .mockResolvedValue(updated)

  // Observe the first two requests.
  const { result } = observe(useRevenueBySecond)
  await advance(4990)
  expect(result.current.revenuePoints).toEqual([])
  expect(getRevenueBySecond).toHaveBeenCalledTimes(1)
  await advance(20)
  expect(result.current.revenuePoints).toEqual(revenuePoints)

  // Keep the last figures on failure, then replace them and clear the warning.
  await advance(5000)
  expect(result.current).toEqual({ revenuePoints, isGetRevenueError: true })
  await advance(5000)
  expect(result.current).toEqual({ revenuePoints: updated, isGetRevenueError: false })

  // Polling an unchanged window must not append duplicate points.
  await advance(5000)
  expect(result.current.revenuePoints).toEqual(updated)
})

it('ignores a previous run that resolves after restart', async () => {
  // Leave the first request in flight while the next run is pending.
  const late = Promise.withResolvers<RevenuePoint[]>()
  const getRevenueBySecond = vi.spyOn(SalesApi.prototype, 'getRevenueBySecond')
    .mockReturnValueOnce(late.promise)
    .mockResolvedValue([])
  const { result, rerender } = observe(useRevenueBySecond)

  // Switch runs and deliver the old response last.
  rerender('two')
  await advance(10)
  late.resolve(revenuePoints)
  await advance(10)

  // Keep the new run independent even if the old request ignores cancellation.
  expect(getRevenueBySecond).toHaveBeenLastCalledWith({ simulationId: 'two', limit: 60 }, expect.anything())
  expect(result.current).toEqual({ revenuePoints: [], isGetRevenueError: false })
})

it('polls every second and keeps the last ranking until Analytics recovers', async () => {
  // Fail the first refresh and return a different product on recovery.
  const ranking = [{ productId: 'mouse', quantity: 10 }]
  const updated = [{ productId: 'keyboard', quantity: 7 }]
  const get = vi.spyOn(SalesApi.prototype, 'getBestSellers')
    .mockResolvedValueOnce(ranking)
    .mockRejectedValueOnce(Error('Unavailable'))
    .mockResolvedValue(updated)

  // Observe the successful request and the first failed poll.
  const { result } = observe(useBestSellers)
  await advance(990)
  expect(get).toHaveBeenCalledTimes(1)
  await advance(20)

  // The previous ranking survives the error and the next poll clears it.
  expect(result.current.bestSellers).toEqual(ranking)
  expect(result.current.isGetBestSellersError).toBe(true)
  await advance(1000)
  expect(result.current.bestSellers).toEqual(updated)
  expect(result.current.isGetBestSellersError).toBe(false)
})

it('discards a pending response from the previous simulation', async () => {
  // The old request ignores cancellation.
  const late = Promise.withResolvers<BestSeller[]>()
  const get = vi.spyOn(SalesApi.prototype, 'getBestSellers')
    .mockReturnValueOnce(late.promise)
    .mockResolvedValue([])
  const { result, rerender } = observe(useBestSellers)

  // Restart and let the first request finish last.
  rerender('two')
  await advance(10)
  late.resolve([{ productId: 'mouse', quantity: 10 }])
  await advance(10)

  // Only the new, empty ranking is visible.
  expect(get).toHaveBeenLastCalledWith({ simulationId: 'two' }, expect.anything())
  expect(result.current.bestSellers).toEqual([])
})
