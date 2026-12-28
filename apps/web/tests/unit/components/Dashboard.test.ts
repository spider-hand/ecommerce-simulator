import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Dashboard } from '../../../src/components/Dashboard'
import { CumulativeSales } from '../../../src/components/CumulativeSales'
import { BestSellers } from '../../../src/components/BestSellers'
import { Inventory } from '../../../src/components/Inventory'
import type { DashboardSnapshotFragment } from '../../../src/api-client/commerce/graphql/operations.generated'

vi.mock('../../../src/components/CumulativeSales', () => ({ CumulativeSales: vi.fn(() => null) }))
vi.mock('../../../src/components/OrderList', () => ({ OrderList: vi.fn(() => null) }))
vi.mock('../../../src/components/BestSellers', () => ({ BestSellers: vi.fn(() => null) }))
vi.mock('../../../src/components/Inventory', () => ({ Inventory: vi.fn(() => null) }))

const initial: DashboardSnapshotFragment = { id: 'one', inventory: [], orders: [] }

const props = { simulation: initial, onRestart: vi.fn(), restarting: false, restartFailed: false }

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('displays inventory, ranking and sales for the running simulation', () => {
  // Supply the current stock and mock the panels.
  const product = { id: 'mouse', name: 'Mouse', iconPath: '/mouse.webp', unitPriceCents: 2900, initialQuantity: 200 }
  const simulation = { ...initial, inventory: [{ product, quantity: 75 }] }

  // Render the current snapshot.
  render(createElement(Dashboard, { ...props, simulation }))

  // All panels refer to the same run.
  expect(screen.getByRole('status').textContent).toBe('Running')
  expect(vi.mocked(Inventory).mock.calls.at(-1)?.[0].items).toEqual(simulation.inventory)
  expect(vi.mocked(BestSellers).mock.calls.at(-1)?.[0]).toEqual({ simulationId: initial.id, inventory: simulation.inventory })
  expect(vi.mocked(CumulativeSales).mock.calls.at(-1)?.[0].simulationId).toBe(initial.id)
})

it('disables Restart while pending and offers another attempt after failure', () => {
  // Show a running simulation.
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
