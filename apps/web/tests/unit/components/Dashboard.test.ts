import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Dashboard } from '../../../src/components/Dashboard'
import { CumulativeSales } from '../../../src/components/CumulativeSales'
import { Inventory } from '../../../src/components/Inventory'
import type { DashboardSnapshotFragment } from '../../../src/api-client/commerce/graphql/operations.generated'
import { useAutoPurchase } from '../../../src/hooks/useAutoPurchase'
import { useSimulation } from '../../../src/hooks/useSimulation'

vi.mock('../../../src/hooks/useSimulation')
vi.mock('../../../src/hooks/useAutoPurchase')
vi.mock('../../../src/components/CumulativeSales', () => ({ CumulativeSales: vi.fn(() => null) }))
vi.mock('../../../src/components/OrderList', () => ({ OrderList: vi.fn(() => null) }))
vi.mock('../../../src/components/Inventory', () => ({ Inventory: vi.fn(() => null) }))

const initial: DashboardSnapshotFragment = { id: 'one', intakeStatus: 'OPEN', inventory: [], orders: [] }

const props = { initial, onRestart: vi.fn(), restarting: false, restartFailed: false }

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('keeps the last stock visible until updates resume', () => {
  // Simulate a failed refresh after receiving inventory.
  vi.mocked(useAutoPurchase).mockReturnValue({ phase: 'Running', error: '' })
  const product = { id: 'mouse', name: 'Mouse', iconPath: '/mouse.webp', unitPriceCents: 2900, initialQuantity: 200 }
  const simulation = { ...initial, inventory: [{ product, quantity: 75 }] }
  vi.mocked(useSimulation).mockReturnValue({ simulation, isGetSimulationError: true })

  // Display the last successful snapshot.
  const page = render(createElement(Dashboard, props))

  // The warning accompanies the last reported stock.
  expect(screen.getByRole('status').textContent).toBe('Running')
  expect(useSimulation).toHaveBeenCalledWith(initial)
  expect(screen.getByRole('alert').textContent).toContain('Retrying automatically')
  expect(vi.mocked(Inventory).mock.calls.at(-1)?.[0].items).toEqual(simulation.inventory)

  // Resume polling with a successful response.
  vi.mocked(useSimulation).mockReturnValue({ simulation, isGetSimulationError: false })
  page.rerender(createElement(Dashboard, props))

  // The warning clears after recovery.
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each(['Running', 'Retrying', 'Finishing', 'Error'] as const)('hides Restart during %s', phase => {
  // Supply a run that has not completed successfully.
  vi.mocked(useSimulation).mockReturnValue({ simulation: initial, isGetSimulationError: false })
  vi.mocked(useAutoPurchase).mockReturnValue({ phase, error: '' })

  // Display the current phase.
  render(createElement(Dashboard, props))

  // Restart is unavailable.
  expect(screen.queryByRole('button', { name: 'Restart' })).toBeNull()
})

it.each(['Running', 'Completed'] as const)('keeps sales connected while %s', phase => {
  // Use the same simulation before and after sellout.
  vi.mocked(useSimulation).mockReturnValue({ simulation: initial, isGetSimulationError: false })
  vi.mocked(useAutoPurchase).mockReturnValue({ phase, error: '' })

  // Render the dashboard in the selected phase.
  render(createElement(Dashboard, props))

  // The sales panel still receives the current ID.
  expect(vi.mocked(CumulativeSales).mock.calls.at(-1)?.[0].simulationId).toBe(initial.id)
})

it('disables Restart while pending and offers another attempt after failure', () => {
  // Show a completed simulation.
  vi.mocked(useSimulation).mockReturnValue({ simulation: initial, isGetSimulationError: false })
  vi.mocked(useAutoPurchase).mockReturnValue({ phase: 'Completed', error: '' })
  const page = render(createElement(Dashboard, props))

  // Try to restart twice while the request is pending.
  fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
  page.rerender(createElement(Dashboard, { ...props, restarting: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Restarting…' }))

  // Only one request was made. A failure restores the button and explains recovery.
  expect(props.onRestart).toHaveBeenCalledTimes(1)
  page.rerender(createElement(Dashboard, { ...props, restartFailed: true }))
  expect(screen.getByRole('alert').textContent).toContain('Commerce')
  fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
  expect(props.onRestart).toHaveBeenCalledTimes(2)
})
