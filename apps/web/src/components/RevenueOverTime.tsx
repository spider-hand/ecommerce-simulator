import { useRevenueBySecond } from '../hooks/useSales'
import { RevenueChart } from './RevenueChart'

export function RevenueOverTime({ simulationId }: { simulationId: string }) {
  const { revenuePoints, isGetRevenueError } = useRevenueBySecond(simulationId)

  return (
    <section className="panel revenue" aria-label="Revenue over time">
      <h2 className="panel-title">Revenue over time</h2>

      {revenuePoints?.length ? (
        <RevenueChart points={revenuePoints} />
      ) : !isGetRevenueError && <p className="empty">Waiting for revenue data</p>}

      {isGetRevenueError && <p role="alert">Could not update revenue. Retrying automatically.</p>}
    </section>
  )
}
