import { useSales } from '../hooks/useSales'
import { formatUsd } from '../utils/formatUsd'

export function CumulativeSales({ simulationId }: { simulationId: string }) {
  const { sales, isGetSalesError } = useSales(simulationId)

  return (
    <section className="panel sales" aria-label="Cumulative sales">
      <h2>Cumulative sales</h2>

      {sales && (
        <dl>
          <div>
            <dt>Revenue</dt>
            <dd>{formatUsd(sales.revenueCents)}</dd>
          </div>
          <div>
            <dt>Orders</dt>
            <dd>{sales.orderCount}</dd>
          </div>
          <div>
            <dt>Last updated</dt>
            <dd>
              <time dateTime={sales.updatedAt}>{new Date(sales.updatedAt).toLocaleTimeString('en-GB')}</time>
            </dd>
          </div>
        </dl>
      )}

      {!sales && !isGetSalesError && <p>Waiting for sales data</p>}
      {isGetSalesError && <p role="alert">Could not update sales. Retrying automatically.</p>}
    </section>
  )
}
