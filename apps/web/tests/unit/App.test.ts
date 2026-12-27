import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../src/App'
import { Dashboard } from '../../src/components/Dashboard'
import type { DashboardSnapshotFragment } from '../../src/api-client/commerce/graphql/operations.generated'
import { startSimulation } from '../../src/api-client/commerce/graphql/simulation'

vi.mock('../../src/api-client/commerce/graphql/simulation')
vi.mock('../../src/components/Dashboard', () => ({ Dashboard: vi.fn(() => 'Dashboard') }))

const run: DashboardSnapshotFragment = { id: 'one', intakeStatus: 'OPEN', inventory: [], orders: [] }

function openPage(client = new QueryClient()) {
  return render(createElement(QueryClientProvider, { client }, createElement(App)))
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('waits for Start and prevents repeated submissions until inventory arrives', async () => {
  // Keep the first start request pending.
  const request = Promise.withResolvers<DashboardSnapshotFragment>()
  vi.mocked(startSimulation).mockReturnValue(request.promise)
  openPage()

  // Click Start twice before the response arrives.
  expect(startSimulation).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Start'))
  const pending = await screen.findByText('Starting…')
  fireEvent.click(pending)
  request.resolve(run)

  // Only the first click starts a simulation and passes it to Dashboard.
  await screen.findByText('Dashboard')
  expect(startSimulation).toHaveBeenCalledTimes(1)
  expect(vi.mocked(Dashboard).mock.calls.at(-1)?.[0].initial).toEqual(run)
})

it('lets the user retry after a failed start', async () => {
  // Make Commerce available on the second attempt.
  vi.mocked(startSimulation).mockRejectedValueOnce(Error()).mockResolvedValue(run)
  openPage()

  // Start, follow the recovery instructions and try again.
  fireEvent.click(screen.getByText('Start'))
  expect((await screen.findByRole('alert')).textContent).toContain('Commerce')
  fireEvent.click(screen.getByText('Start'))

  // Success clears the warning.
  await screen.findByText('Dashboard')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('requires Start again on reload and observes the run returned by Commerce', async () => {
  // Commerce still has the same open run.
  vi.mocked(startSimulation).mockResolvedValue(run)
  const page = openPage()
  fireEvent.click(screen.getByText('Start'))
  await screen.findByText('Dashboard')

  // Reload and explicitly resume.
  page.unmount()
  vi.mocked(Dashboard).mockClear()
  openPage()
  expect(Dashboard).not.toHaveBeenCalled()
  expect(startSimulation).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Start'))

  // The new page observes the resumed simulation.
  await screen.findByText('Dashboard')
  expect(vi.mocked(Dashboard).mock.calls.at(-1)?.[0].initial).toEqual(run)
})

it('keeps the previous dashboard until a restart succeeds', async () => {
  // Fail the first restart and return a new run on retry.
  const client = new QueryClient()
  const request = Promise.withResolvers<DashboardSnapshotFragment>()
  const next = { ...run, id: 'two' }
  const props = () => vi.mocked(Dashboard).mock.calls.at(-1)![0]
  vi.mocked(startSimulation).mockResolvedValueOnce(run).mockReturnValueOnce(request.promise).mockResolvedValueOnce(next)
  openPage(client)
  fireEvent.click(screen.getByText('Start'))
  await screen.findByText('Dashboard')

  // Restart, then reject the pending request.
  act(() => props().onRestart())
  await waitFor(() => expect(props().restarting).toBe(true))
  expect(props().initial).toEqual(run)
  request.reject(Error())

  // The previous dashboard remains mounted and can retry.
  await waitFor(() => expect(props().restartFailed).toBe(true))
  expect(screen.getByText('Dashboard')).toBeTruthy()
  expect(props().initial).toEqual(run)
  expect(props().restarting).toBe(false)

  // A successful retry seeds the new cache and clears the error.
  act(() => props().onRestart())
  await waitFor(() => expect(props().initial).toEqual(next))
  expect(client.getQueryData(['simulation', next.id])).toEqual(next)
  expect(props().restartFailed).toBe(false)
})
