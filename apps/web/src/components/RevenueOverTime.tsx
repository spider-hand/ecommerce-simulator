import { useRevenueBySecond } from '../hooks/useRevenueBySecond'
import { RevenueChart } from './RevenueChart'

export function RevenueOverTime({ simulationId }: { simulationId: string }) {
  const { revenueBySecond, isGetRevenueBySecondError } = useRevenueBySecond(simulationId)

  return (
    <section className="panel revenue" aria-label="Revenue over time">
      <h2 className="panel-title">Revenue over time</h2>

      {revenueBySecond?.length ? (
        <RevenueChart points={revenueBySecond} />
      ) : !isGetRevenueBySecondError && <p className="empty">Waiting for revenue data</p>}

      {isGetRevenueBySecondError && <p role="alert">Could not update revenue. Retrying automatically.</p>}
    </section>
  )
}
