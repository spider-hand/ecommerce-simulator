import { expect, it } from 'vitest'
import { client } from '../../../../../src/api-client/commerce/graphql'
import { closeSimulation, purchase } from '../../../helpers/commerce'
import { currentSimulation, startSimulation } from '../../../../../src/api-client/commerce/graphql/simulation'

it('shows the newest 100 orders on start and refresh without losing history', async () => {
  // Place 101 orders against the seeded store.
  const { id } = await startSimulation()
  const ids: string[] = []

  try {
    for (let i = 0; i < 101; i++) {
      const order = await purchase({
        simulationId: id, customerId: 'customer-001', requestKey: String(i),
        items: [{ productId: 'mouse', quantity: 1 }],
      })

      ids.unshift(order.id)
    }

    // Read the open run through both dashboard operations and the full order history.
    const initial = await startSimulation()
    const refreshed = await currentSimulation(AbortSignal.timeout(5000))
    const { simulation } = await client.request<{ simulation: { orders: { id: string }[] } }>(
      'query History($id: ID!) { simulation(id: $id) { orders { id } } }', { id },
    )

    // The display limit leaves the oldest confirmed order in the store.
    expect(initial.orders.map(order => order.id)).toEqual(ids.slice(0, 100))
    expect(refreshed?.orders).toEqual(initial.orders)
    expect(simulation.orders.map(order => order.id)).toEqual(ids)
  } finally {
    await closeSimulation(id)
  }
}, 20000)
