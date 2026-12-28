import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../src/App'
import { Dashboard } from '../../src/components/Dashboard'
import { useSimulation } from '../../src/hooks/useSimulation'

vi.mock('../../src/hooks/useSimulation')
vi.mock('../../src/components/Dashboard', () => ({ Dashboard: vi.fn(() => 'Dashboard') }))

const idle = {
  simulation: null,
  isGetSimulationError: false,
  updateSimulation: vi.fn(),
  isUpdatingSimulation: false,
  isUpdateSimulationError: false,
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('waits for the initial lookup before offering Start', () => {
  // Commerce has not returned its first snapshot.
  vi.mocked(useSimulation).mockReturnValue({ ...idle, simulation: undefined })

  // Open the store while the lookup is pending.
  render(createElement(App))

  // Do not offer Start until the absence of an active run is confirmed.
  expect(screen.getByRole('status').textContent).toContain('Checking store')
  expect(screen.queryByText('Start')).toBeNull()
})

it('disables Start during submission and lets the user retry after failure', () => {
  // Start with an idle store.
  vi.mocked(useSimulation).mockReturnValue(idle)
  const page = render(createElement(App))

  // Try to start twice while the first request is pending.
  fireEvent.click(screen.getByText('Start'))
  vi.mocked(useSimulation).mockReturnValue({ ...idle, isUpdatingSimulation: true })
  page.rerender(createElement(App))
  fireEvent.click(screen.getByText('Starting…'))

  // Only one submission was made. A failure offers a retry.
  expect(idle.updateSimulation).toHaveBeenCalledExactlyOnceWith(null)
  vi.mocked(useSimulation).mockReturnValue({ ...idle, isUpdateSimulationError: true })
  page.rerender(createElement(App))
  expect(screen.getByRole('alert').textContent).toContain('Commerce')
  fireEvent.click(screen.getByText('Start'))
  expect(idle.updateSimulation).toHaveBeenCalledTimes(2)
})

it('displays the active run and forwards its ID and restart state', () => {
  // A run is already active when the page opens.
  const simulation = { id: 'one', inventory: [], orders: [] }
  const active = { ...idle, simulation }
  const props = () => vi.mocked(Dashboard).mock.calls.at(-1)![0]
  vi.mocked(useSimulation).mockReturnValue(active)

  // Opening the page leaves the run untouched until Restart is requested.
  const page = render(createElement(App))
  expect(props().simulation).toEqual(simulation)
  expect(idle.updateSimulation).not.toHaveBeenCalled()
  props().onRestart()

  // Keep rendering the dashboard while restarting and after a failure.
  expect(idle.updateSimulation).toHaveBeenCalledExactlyOnceWith(simulation.id)
  vi.mocked(useSimulation).mockReturnValue({ ...active, isUpdatingSimulation: true })
  page.rerender(createElement(App))
  expect(props().restarting).toBe(true)

  vi.mocked(useSimulation).mockReturnValue({ ...active, isUpdateSimulationError: true })
  page.rerender(createElement(App))
  expect(props().restartFailed).toBe(true)
  expect(props().restarting).toBe(false)
  expect(props().simulation).toEqual(simulation)
})
