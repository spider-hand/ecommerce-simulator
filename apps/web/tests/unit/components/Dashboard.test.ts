import { act, createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Dashboard } from '../../../src/components/Dashboard'
import { OrderDetail } from '../../../src/components/OrderDetail'
import { OrderList } from '../../../src/components/OrderList'
import { Inventory } from '../../../src/components/Inventory'
import type { DashboardSnapshotFragment } from '../../../src/graphql/operations.generated'
import { useSimulation } from '../../../src/hooks/useSimulation'

vi.mock('../../../src/hooks/useSimulation')
vi.mock('../../../src/components/OrderList', () => ({ OrderList: vi.fn(() => null) }))
vi.mock('../../../src/components/OrderDetail', () => ({ OrderDetail: vi.fn(() => null) }))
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
  expect(useSimulation).toHaveBeenCalledWith(initial)
  expect(screen.getByRole('alert').textContent).toContain('Retrying automatically')
  expect(vi.mocked(Inventory).mock.calls.at(-1)?.[0].items).toEqual(simulation.inventory)

  // Resume polling with a successful response.
  vi.mocked(useSimulation).mockReturnValue({ simulation, isGetSimulationError: false })
  page.rerender(createElement(Dashboard, { initial }))

  // The warning clears after recovery.
  expect(screen.queryByRole('alert')).toBeNull()
})

it('follows new orders until a row is pinned and resumes with the latest order', () => {
  // Supply successive snapshots and inspect the props passed to each child.
  function update(...ids: string[]) {
    const orders = ids.map(id => ({ id, customerName: 'Ari', confirmedAt: '2026-01-01T00:00:00Z', totalCents: 100 }))
    vi.mocked(useSimulation).mockReturnValue({
      simulation: { ...initial, orders }, isGetSimulationError: false,
    })

    return createElement(Dashboard, { initial })
  }

  const list = () => vi.mocked(OrderList).mock.calls.at(-1)![0]
  const detail = () => vi.mocked(OrderDetail).mock.calls.at(-1)![0]
  const page = render(update())

  // Let two orders arrive before selecting the older one.
  expect(detail().orderId).toBeUndefined()
  page.rerender(update('A'))
  expect(detail().orderId).toBe('A')
  page.rerender(update('B', 'A'))
  expect(detail().orderId).toBe('B')
  act(() => list().onSelect('A'))
  page.rerender(update('C', 'B', 'A'))

  // The selection survives new arrivals until explicitly released.
  expect(list().activeId).toBe('A')
  expect(detail()).toMatchObject({ orderId: 'A', pinned: true })
  act(() => detail().onResume())
  expect(detail()).toMatchObject({ orderId: 'C', pinned: false })
  page.rerender(update('D', 'C', 'B', 'A'))
  expect(list().activeId).toBe('D')
})
