import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Dashboard } from '../../../src/components/Dashboard'
import { Inventory } from '../../../src/components/Inventory'
import type { InventorySnapshotFragment } from '../../../src/graphql/operations.generated'
import { useSimulation } from '../../../src/hooks/useSimulation'

vi.mock('../../../src/hooks/useSimulation')
vi.mock('../../../src/components/Inventory', () => ({ Inventory: vi.fn(() => null) }))

const initial: InventorySnapshotFragment = { id: 'one', intakeStatus: 'OPEN', inventory: [] }

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('keeps the last stock and timestamp visible until updates resume', () => {
  // Simulate a failed refresh after receiving inventory.
  const product = { id: 'mouse', name: 'Mouse', iconPath: '/mouse.webp', unitPriceCents: 2900, initialQuantity: 200 }
  const simulation = { ...initial, inventory: [{ product, quantity: 75 }] }
  vi.mocked(useSimulation).mockReturnValue({ simulation, simulationUpdatedAt: 1000, isGetSimulationError: true })

  // Display the last successful snapshot.
  const page = render(createElement(Dashboard, { initial }))

  // The warning accompanies the last reported stock and time.
  expect(useSimulation).toHaveBeenCalledWith(initial)
  expect(screen.getByRole('alert').textContent).toContain('Retrying automatically')
  expect(screen.getByRole('status').textContent).toBe('Updates paused')
  expect(page.container.querySelector('time')?.textContent).toBe(new Date(1000).toLocaleTimeString())
  expect(vi.mocked(Inventory).mock.calls.at(-1)?.[0].items).toEqual(simulation.inventory)

  // Resume polling with a successful response.
  vi.mocked(useSimulation).mockReturnValue({ simulation, simulationUpdatedAt: 5000, isGetSimulationError: false })
  page.rerender(createElement(Dashboard, { initial }))

  // The warning clears and the timestamp advances.
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('status').textContent).toBe('Live')
  expect(page.container.querySelector('time')?.textContent).toBe(new Date(5000).toLocaleTimeString())
})

it('shows Closed when Commerce closes intake', () => {
  // Return a closed run from the hook.
  vi.mocked(useSimulation).mockReturnValue({
    simulation: { ...initial, intakeStatus: 'CLOSED' },
    simulationUpdatedAt: 1000,
    isGetSimulationError: false,
  })

  // Render the dashboard after closure.
  render(createElement(Dashboard, { initial }))

  // The final inventory is no longer labeled live.
  expect(screen.getByRole('status').textContent).toBe('Closed')
})
