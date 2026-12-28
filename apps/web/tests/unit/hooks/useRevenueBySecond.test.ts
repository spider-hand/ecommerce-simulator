import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SalesApi, type RevenuePoint } from '../../../src/api-client/analytics/rest'
import { useRevenueBySecond } from '../../../src/hooks/useRevenueBySecond'

function observe() {
  vi.useFakeTimers()
  const client = new QueryClient()

  return renderHook(useRevenueBySecond, {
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

const revenueBySecond: RevenuePoint[] = [
  { windowEnd: '2026-01-01T11:59:59Z', revenueCents: 4000 },
  { windowEnd: '2026-01-01T12:00:00Z', revenueCents: 4800 },
]

it('requests revenue from the configured port and cancels on unmount', async () => {
  // Capture the generated request before it reaches Analytics.
  const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(new Promise(() => {}))
  vi.stubGlobal('fetch', fetch)

  // Start and stop observing this run.
  const { unmount } = observe()
  await advance(0)
  unmount()

  // The actual HTTP request includes the ID and receives the abort signal.
  expect(fetch).toHaveBeenCalledWith(
    'http://localhost:' + import.meta.env.ANALYTICS_PORT + '/simulations/one/revenue-by-second?limit=60',
    expect.objectContaining({ method: 'GET' }),
  )
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
})

it('aborts a stalled request after five seconds and resumes polling', async () => {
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
  const { result } = observe()
  await advance(4999)

  const signal = fetch.mock.calls[0][1]?.signal

  expect(signal?.aborted).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(1)

  // The timeout reports an error and the next scheduled request clears it.
  await advance(2)
  expect(signal?.reason?.name).toBe('TimeoutError')
  expect(result.current.isGetRevenueBySecondError).toBe(true)

  await advance(5000)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(result.current.isGetRevenueBySecondError).toBe(false)
})

it('polls pending revenue every five seconds and retains the last result until recovery', async () => {
  // Provide a pending result, a populated result, an outage and a recovery.
  const updated = [
    { ...revenueBySecond[0], revenueCents: 5100 },
    revenueBySecond[1],
  ]

  const getRevenueBySecond = vi.spyOn(SalesApi.prototype, 'getRevenueBySecond')
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(revenueBySecond)
    .mockRejectedValueOnce(Error('Unavailable'))
    .mockResolvedValue(updated)

  // Observe the first two requests.
  const { result } = observe()
  await advance(4990)
  expect(result.current.revenueBySecond).toEqual([])
  expect(getRevenueBySecond).toHaveBeenCalledTimes(1)
  await advance(20)
  expect(result.current.revenueBySecond).toEqual(revenueBySecond)

  // Keep the last figures on failure, then replace them and clear the warning.
  await advance(5000)
  expect(result.current).toEqual({ revenueBySecond, isGetRevenueBySecondError: true })
  await advance(5000)
  expect(result.current).toEqual({ revenueBySecond: updated, isGetRevenueBySecondError: false })

  // Polling an unchanged window must not append duplicate points.
  await advance(5000)
  expect(result.current.revenueBySecond).toEqual(updated)
})

it('ignores a previous run that resolves after restart', async () => {
  // Leave the first request in flight while the next run is pending.
  const late = Promise.withResolvers<RevenuePoint[]>()
  const getRevenueBySecond = vi.spyOn(SalesApi.prototype, 'getRevenueBySecond')
    .mockReturnValueOnce(late.promise)
    .mockResolvedValue([])
  const { result, rerender } = observe()

  // Switch runs and deliver the old response last.
  rerender('two')
  await advance(10)
  late.resolve(revenueBySecond)
  await advance(10)

  // Keep the new run independent even if the old request ignores cancellation.
  expect(getRevenueBySecond).toHaveBeenLastCalledWith({ simulationId: 'two', limit: 60 }, expect.anything())
  expect(result.current).toEqual({ revenueBySecond: [], isGetRevenueBySecondError: false })
})
