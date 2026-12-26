import { Header } from './Header'
import { useAutoPurchase } from '../hooks/useAutoPurchase'
import { OrderList } from './OrderList'
import type { DashboardSnapshotFragment } from '../graphql/operations.generated'
import { useSimulation } from '../hooks/useSimulation'
import { Inventory } from './Inventory'

export function Dashboard({ initial }: { initial: DashboardSnapshotFragment }) {
  const { simulation, isGetSimulationError } = useSimulation(initial)
  const { phase, error } = useAutoPurchase(initial.id)

  return (
    <>
      <Header>
        <strong className="simulation-status" role="status">{phase}</strong>
      </Header>

      {error && <p role="alert">{error}</p>}
      {!error && isGetSimulationError && (
        <p role="alert">Check Commerce and PostgreSQL. Retrying automatically.</p>
      )}

      <div className="dashboard">
        <section className="inventory">
          <h2>Inventory</h2>
          <Inventory items={simulation.inventory} />
        </section>

        <OrderList orders={simulation.orders} />
      </div>
    </>
  )
}
