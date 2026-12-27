import { useSales } from '../hooks/useSales'
import { formatUsd } from '../utils/formatUsd'

export function CumulativeSales({ simulationId }: { simulationId: string }) {
  const { sales, isGetSalesError } = useSales(simulationId)

  const latest = sales?.at(-1)

  return (
    <section className="panel sales" aria-label="Cumulative sales">
      <h2>Cumulative sales</h2>

      {latest && (
        <dl>
          <div>
            <dt>Revenue</dt>
            <dd>{formatUsd(latest.cumulativeRevenueCents)}</dd>
          </div>
          <div>
            <dt>Orders</dt>
            <dd>{latest.cumulativeOrderCount}</dd>
          </div>
          <div>
            <dt>Last updated</dt>
            <dd>
              <time dateTime={latest.windowEnd}>{new Date(latest.windowEnd).toLocaleTimeString('en-GB')}</time>
            </dd>
          </div>
        </dl>
      )}

      {!latest && !isGetSalesError && <p>Waiting for sales data</p>}
      {isGetSalesError && <p role="alert">Could not update sales. Retrying automatically.</p>}
    </section>
  )
}
