import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Dashboard } from '../../../src/components/Dashboard'
import { Inventory } from '../../../src/components/Inventory'
import type { DashboardSnapshotFragment } from '../../../src/graphql/operations.generated'
import { useSimulation } from '../../../src/hooks/useSimulation'

vi.mock('../../../src/hooks/useSimulation')
vi.mock('../../../src/hooks/useAutoPurchase', () => ({ useAutoPurchase: () => ({ phase: 'Running' }) }))
vi.mock('../../../src/components/OrderList', () => ({ OrderList: vi.fn(() => null) }))
vi.mock('../../../src/components/Inventory', () => ({ Inventory: vi.fn(() => null) }))

const initial: DashboardSnapshotFragment = { id: 'one', intakeStatus: 'OPEN', inventory: [], orders: [] }

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('keeps the last stock visible until updates resume', () => {
  // Simulate a failed refresh after receiving inventory.
  const product = { id: 'mouse', name: 'Mouse', iconPath: '/mouse.webp', unitPriceCents: 2900, initialQuantity: 200 }
  const simulation = { ...initial, inventory: [{ product, quantity: 75 }] }
  vi.mocked(useSimulation).mockReturnValue({ simulation, isGetSimulationError: true })

  // Display the last successful snapshot.
  const page = render(createElement(Dashboard, { initial }))

  // The warning accompanies the last reported stock.
  expect(screen.getByRole('status').textContent).toBe('Running')
  expect(useSimulation).toHaveBeenCalledWith(initial)
  expect(screen.getByRole('alert').textContent).toContain('Retrying automatically')
  expect(vi.mocked(Inventory).mock.calls.at(-1)?.[0].items).toEqual(simulation.inventory)

  // Resume polling with a successful response.
  vi.mocked(useSimulation).mockReturnValue({ simulation, isGetSimulationError: false })
  page.rerender(createElement(Dashboard, { initial }))

  // The warning clears after recovery.
  expect(screen.queryByRole('alert')).toBeNull()
})
