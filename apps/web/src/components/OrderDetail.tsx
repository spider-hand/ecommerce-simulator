import { useOrder } from '../hooks/useOrder'
import { formatUsd } from '../utils/formatUsd'

type Props = {
  simulationId: string
  orderId?: string
  pinned: boolean
  onResume: () => void
}

export function OrderDetail({ simulationId, orderId, pinned, onResume }: Props) {
  const { order, isGetOrderError, retryOrder } = useOrder(simulationId, orderId)

  return (
    <section className="panel detail" aria-label="Order details">
      <div className="panel-title">
        <h2>Order details</h2>
        {pinned ? <button onClick={onResume}>Back to latest</button> : <span>Latest</span>}
      </div>

      {!orderId ? <p className="empty">No order yet</p> : isGetOrderError ? (
        <p role="alert">Could not load order. <button onClick={retryOrder}>Retry</button></p>
      ) : !order ? <p className="empty">Loading order…</p> : (
        <div className="receipt">
          <h3>{order.customerName}</h3>
          <time dateTime={order.confirmedAt}>{new Date(order.confirmedAt).toLocaleString('en-GB')}</time>
          <p className="reference">ID {order.id}</p>

          <table>
            <thead>
              <tr><th>Product</th><th>Qty</th><th>Unit price</th></tr>
            </thead>
            <tbody>
              {order.items.map((item, index) => (
                <tr key={index}>
                  <td>{item.productName}</td>
                  <td>{item.quantity}</td>
                  <td>{formatUsd(item.unitPriceCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="total">Total <strong>{formatUsd(order.totalCents)}</strong></p>
        </div>
      )}
    </section>
  )
}
