import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { getSimulation } from '../../../src/graphql/simulation'
import type { InventorySnapshotFragment } from '../../../src/graphql/operations.generated'
import { useSimulation } from '../../../src/hooks/useSimulation'

vi.mock('../../../src/graphql/simulation')

const run: InventorySnapshotFragment = { id: 'first', intakeStatus: 'OPEN', inventory: [] }

function observe() {
  vi.useFakeTimers()
  const client = new QueryClient()

  return renderHook(useSimulation, {
    initialProps: run,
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

it('uses the start response for one second and separates runs by ID', async () => {
  // Return a closed snapshot for the first simulation.
  vi.mocked(getSimulation).mockResolvedValue({ ...run, intakeStatus: 'CLOSED' })
  const { result, rerender } = observe()

  // Poll once and switch to a new open run.
  await advance(999)
  expect(getSimulation).not.toHaveBeenCalled()
  await advance(10)
  expect(result.current.simulation.intakeStatus).toBe('CLOSED')
  rerender({ ...run, id: 'next' })

  // The previous closed state must not leak into the new run.
  expect(result.current.simulation).toEqual({ ...run, id: 'next' })
  expect(getSimulation).toHaveBeenCalledTimes(1)
})

it('keeps the last successful snapshot on failure, recovers and stops when closed', async () => {
  // Reject the first poll and succeed on the next one.
  vi.mocked(getSimulation).mockRejectedValueOnce(Error()).mockResolvedValue({ ...run, intakeStatus: 'CLOSED' })
  const { result } = observe()
  const updated = result.current.simulationUpdatedAt

  // Simulate one failed refresh.
  await advance(1010)

  // Retain stock and timestamp, then resume automatically until closure.
  expect(result.current.isGetSimulationError).toBe(true)
  expect(result.current.simulation).toEqual(run)
  expect(result.current.simulationUpdatedAt).toBe(updated)

  await advance(4000)
  expect(result.current.isGetSimulationError).toBe(false)
  expect(result.current.simulationUpdatedAt).toBeGreaterThan(updated)
  expect(result.current.simulation.intakeStatus).toBe('CLOSED')
  expect(getSimulation).toHaveBeenCalledTimes(2)
})
