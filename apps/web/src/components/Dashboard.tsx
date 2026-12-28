import { RevenueOverTime } from './RevenueOverTime'
import { Header } from './Header'
import { BestSellers } from './BestSellers'
import { OrderList } from './OrderList'
import type { DashboardSnapshotFragment } from '../api-client/commerce/graphql/operations.generated'
import { Inventory } from './Inventory'

type Props = {
  simulation: DashboardSnapshotFragment
  onRestart: () => void
  restarting: boolean
  restartFailed: boolean
}

export function Dashboard({ simulation, onRestart, restarting, restartFailed }: Props) {
  return (
    <>
      <Header>
        <strong className="simulation-status" role="status">Running</strong>
        <button disabled={restarting} onClick={onRestart}>
          {restarting ? 'Restarting…' : 'Restart'}
        </button>
      </Header>

      {restartFailed && (
        <p role="alert">Could not restart. Check Commerce and PostgreSQL, then try again.</p>
      )}

      <div className="dashboard">
        <section className="panel inventory">
          <h2 className="panel-title">Inventory</h2>
          <Inventory items={simulation.inventory} />
        </section>

        <OrderList orders={simulation.orders} inventory={simulation.inventory} />
        <BestSellers simulationId={simulation.id} inventory={simulation.inventory} />
        <RevenueOverTime simulationId={simulation.id} />
      </div>
    </>
  )
}
