import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { currentSimulation, restartSimulation, startSimulation } from '../../../src/api-client/commerce/graphql/simulation'
import type { DashboardSnapshotFragment } from '../../../src/api-client/commerce/graphql/operations.generated'
import { useSimulation } from '../../../src/hooks/useSimulation'

vi.mock('../../../src/api-client/commerce/graphql/simulation')

const run: DashboardSnapshotFragment = { id: 'first', inventory: [], orders: [] }

function observe() {
  vi.useFakeTimers()
  const client = new QueryClient()

  return renderHook(useSimulation, {
    wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children),
  })
}

async function advance(ms: number) {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
})

it('observes a run started and restarted in another tab', async () => {
  // The server starts idle, then reports two successive IDs.
  const next = { ...run, id: 'next' }
  vi.mocked(currentSimulation).mockResolvedValueOnce(null).mockResolvedValueOnce(run).mockResolvedValue(next)

  // Open the page and poll twice.
  const { result } = observe()
  await advance(10)
  expect(result.current.simulation).toBeNull()
  await advance(1000)
  expect(result.current.simulation).toEqual(run)
  await advance(1000)

  // The new run replaces the previous snapshot.
  expect(result.current.simulation).toEqual(next)
})

it('keeps the last snapshot on failure and recovers on the next poll', async () => {
  // Reject only the first refresh.
  vi.mocked(currentSimulation).mockResolvedValueOnce(run).mockRejectedValueOnce(Error()).mockResolvedValue(run)

  // Wait for a failed poll.
  const { result } = observe()
  await advance(1010)

  // Retain the snapshot and clear the error on recovery.
  expect(result.current.isGetSimulationError).toBe(true)
  expect(result.current.simulation).toEqual(run)

  await advance(1000)
  expect(result.current.isGetSimulationError).toBe(false)
})

it('starts an idle store and replaces the cached run on restart', async () => {
  // Keep the next refresh pending while Restart completes.
  const next = { ...run, id: 'next' }
  const refresh = Promise.withResolvers<DashboardSnapshotFragment>()
  vi.mocked(currentSimulation).mockResolvedValueOnce(null).mockReturnValueOnce(refresh.promise)
  vi.mocked(startSimulation).mockResolvedValueOnce(run)
  vi.mocked(restartSimulation).mockResolvedValueOnce(next)
  const { result } = observe()
  await advance(10)

  // Start the store, then restart during the first refresh.
  act(() => result.current.updateSimulation(null))
  await advance(10)
  expect(startSimulation).toHaveBeenCalledTimes(1)
  expect(result.current.simulation).toEqual(run)
  await advance(1000)
  act(() => result.current.updateSimulation(run.id))
  await advance(10)

  // The old response cannot overwrite the replacement.
  expect(restartSimulation).toHaveBeenCalledWith(run.id)
  expect(currentSimulation).toHaveBeenCalledTimes(2)
  refresh.resolve(run)
  await advance(10)
  expect(result.current.simulation).toEqual(next)
})

it('only reports a failed restart for the run that requested it', async () => {
  // A second tab will replace the run on the next refresh.
  const next = { ...run, id: 'next' }
  const request = Promise.withResolvers<DashboardSnapshotFragment>()
  vi.mocked(currentSimulation).mockResolvedValueOnce(run).mockResolvedValueOnce(next)
  vi.mocked(restartSimulation).mockReturnValueOnce(request.promise)
  const { result } = observe()
  await advance(10)

  // Reject the pending restart.
  act(() => result.current.updateSimulation(run.id))
  await advance(10)
  expect(result.current.isUpdatingSimulation).toBe(true)
  request.reject(Error())
  await advance(10)

  // Keep the original snapshot and clear the warning when the ID changes.
  expect(result.current.isUpdatingSimulation).toBe(false)
  expect(result.current.isUpdateSimulationError).toBe(true)
  expect(result.current.simulation).toEqual(run)
  await advance(1000)
  expect(result.current.simulation).toEqual(next)
  expect(result.current.isUpdateSimulationError).toBe(false)
})
