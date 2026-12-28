import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SalesApi, type BestSeller } from '../../../src/api-client/analytics/rest'
import { useBestSellers } from '../../../src/hooks/useBestSellers'

function observe() {
  vi.useFakeTimers()
  const client = new QueryClient()

  return renderHook(useBestSellers, {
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
  expect(result.current.isGetBestSellersError).toBe(true)

  await advance(1000)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(result.current.isGetBestSellersError).toBe(false)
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
  const { result } = observe()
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
  const { result, rerender } = observe()

  // Restart and let the first request finish last.
  rerender('two')
  await advance(10)
  late.resolve([{ productId: 'mouse', quantity: 10 }])
  await advance(10)

  // Only the new, empty ranking is visible.
  expect(get).toHaveBeenLastCalledWith({ simulationId: 'two' }, expect.anything())
  expect(result.current.bestSellers).toEqual([])
})
