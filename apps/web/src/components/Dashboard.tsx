import type { InventorySnapshotFragment } from '../graphql/operations.generated'
import { useSimulation } from '../hooks/useSimulation'
import { Inventory } from './Inventory'

export function Dashboard({ initial }: { initial: InventorySnapshotFragment }) {
  const { simulation, simulationUpdatedAt, isGetSimulationError } = useSimulation(initial)

  return (
    <section>
      <div className="heading">
        <h2>Store inventory</h2>
        <span className="status" role="status">
          {isGetSimulationError ? 'Updates paused' : simulation.intakeStatus === 'OPEN' ? 'Live' : 'Closed'}
        </span>
      </div>

      <p>Last updated <time>{new Date(simulationUpdatedAt).toLocaleTimeString()}</time></p>
      {isGetSimulationError && (
        <p role="alert">Check Commerce and PostgreSQL. Retrying automatically.</p>
      )}

      <Inventory items={simulation.inventory} />
    </section>
  )
}
