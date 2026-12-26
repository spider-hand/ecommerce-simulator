import { useState } from 'react'
import { OrderList } from './OrderList'
import { OrderDetail } from './OrderDetail'
import type { DashboardSnapshotFragment } from '../graphql/operations.generated'
import { useSimulation } from '../hooks/useSimulation'
import { Inventory } from './Inventory'

export function Dashboard({ initial }: { initial: DashboardSnapshotFragment }) {
  const { simulation, isGetSimulationError } = useSimulation(initial)

  const [pinnedId, setPinnedId] = useState<string>()
  const activeId = pinnedId ?? simulation.orders[0]?.id

  return (
    <>
      {isGetSimulationError && (
        <p role="alert">Check Commerce and PostgreSQL. Retrying automatically.</p>
      )}

      <div className="dashboard">
        <section className="inventory">
          <h2>Inventory</h2>
          <Inventory items={simulation.inventory} />
        </section>

        <OrderList orders={simulation.orders} activeId={activeId} onSelect={setPinnedId} />

        <OrderDetail
          simulationId={simulation.id}
          orderId={activeId}
          pinned={!!pinnedId}
          onResume={() => setPinnedId(undefined)}
        />
      </div>
    </>
  )
}
