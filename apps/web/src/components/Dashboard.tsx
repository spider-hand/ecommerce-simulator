import { CumulativeSales } from './CumulativeSales'
import { Header } from './Header'
import { useAutoPurchase } from '../hooks/useAutoPurchase'
import { OrderList } from './OrderList'
import type { DashboardSnapshotFragment } from '../api-client/commerce/graphql/operations.generated'
import { useSimulation } from '../hooks/useSimulation'
import { Inventory } from './Inventory'

type Props = {
  initial: DashboardSnapshotFragment
  onRestart: () => void
  restarting: boolean
  restartFailed: boolean
}

export function Dashboard({ initial, onRestart, restarting, restartFailed }: Props) {
  const { simulation, isGetSimulationError } = useSimulation(initial)
  const { phase, error } = useAutoPurchase(initial.id)

  return (
    <>
      <Header>
        <strong className="simulation-status" role="status">{phase}</strong>
        {phase === 'Completed' && (
          <button disabled={restarting} onClick={onRestart}>
            {restarting ? 'Restarting…' : 'Restart'}
          </button>
        )}
      </Header>

      {restartFailed && (
        <p role="alert">Could not restart. Check Commerce and PostgreSQL, then try again.</p>
      )}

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
        <CumulativeSales simulationId={initial.id} />
      </div>
    </>
  )
}
