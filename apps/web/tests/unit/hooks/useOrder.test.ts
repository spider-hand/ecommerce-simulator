import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { getOrder } from '../../../src/graphql/simulation'
import { useOrder } from '../../../src/hooks/useOrder'

vi.mock('../../../src/graphql/simulation')

const order = {
  id: 'A', customerName: 'Ari', confirmedAt: '2026-01-01T01:02:03Z', totalCents: 5800,
  items: [{ productName: 'Mouse', quantity: 2, unitPriceCents: 2900 }],
}

function observe(orderId?: string) {
  const client = new QueryClient()

  return renderHook(({ run, id }) => useOrder(run, id), {
    initialProps: { run: 'first', id: orderId },
    wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children),
  })
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('waits for an ID and reuses confirmed orders only within the same simulation', async () => {
  // Begin without an order and supply separate results for two runs.
  vi.mocked(getOrder).mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, customerName: 'Bo' })
  const { result, rerender } = observe()
  expect(getOrder).not.toHaveBeenCalled()

  // Read the same ID in both runs and return to the first.
  rerender({ run: 'first', id: 'A' })
  await waitFor(() => expect(result.current.order).toEqual(order))
  rerender({ run: 'second', id: 'A' })
  await waitFor(() => expect(result.current.order?.customerName).toBe('Bo'))
  rerender({ run: 'first', id: 'A' })

  // Each run has its own cache entry, with no extra fetch on return.
  expect(result.current.order).toEqual(order)
  expect(getOrder).toHaveBeenCalledWith('first', 'A', expect.anything())
  expect(getOrder).toHaveBeenCalledTimes(2)
})

it('ignores a late response for a previously selected order', async () => {
  // Delay A until after B arrives.
  const pending = Promise.withResolvers<typeof order>()
  vi.mocked(getOrder).mockReturnValueOnce(pending.promise).mockResolvedValue({ ...order, id: 'B' })
  const { result, rerender } = observe('A')

  // Switch to B before completing A.
  rerender({ run: 'first', id: 'B' })
  await waitFor(() => expect(result.current.order?.id).toBe('B'))
  await act(async () => pending.resolve(order))

  // The previous request is cancelled and cannot replace B.
  expect(vi.mocked(getOrder).mock.calls[0][2].aborted).toBe(true)
  expect(result.current.order?.id).toBe('B')
})

it('recovers from a failed request on manual retry', async () => {
  // Fail once and return a confirmed order on the next attempt.
  vi.mocked(getOrder).mockRejectedValueOnce(Error()).mockResolvedValue(order)
  const { result } = observe('A')
  await waitFor(() => expect(result.current.isGetOrderError).toBe(true))

  // Retry the current selection.
  act(() => result.current.retryOrder())

  // The successful response clears the error.
  await waitFor(() => expect(result.current.order).toEqual(order))
  expect(result.current.isGetOrderError).toBe(false)
  expect(getOrder).toHaveBeenCalledTimes(2)
})
