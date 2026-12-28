import { useLayoutEffect, useRef } from 'react'
import type { DashboardSnapshotFragment } from '../api-client/commerce/graphql/operations.generated'
import { formatUsd } from '../utils/formatUsd'

type Props = Pick<DashboardSnapshotFragment, 'orders' | 'inventory'>

export function OrderList({ orders, inventory }: Props) {
  const products = new Map(inventory.map(({ product }) => [product.id, product]))


  const list = useRef<HTMLOListElement>(null)
  const previousFirst = useRef<Element | null>(null)

  useLayoutEffect(() => {
    const container = list.current!
    const anchor = previousFirst.current
    const first = container.firstElementChild

    // New rows precede the old first row. Compensate only while reading history.
    if (first && first !== anchor && container.scrollTop > 0 && anchor?.parentElement === container) {
      container.scrollTop += anchor.getBoundingClientRect().top - first.getBoundingClientRect().top
    }

    previousFirst.current = first
  }, [orders])

  return (
    <section className="panel" aria-label="Live orders">
      <h2 className="panel-title">Live orders</h2>

      <ol className="orders" ref={list}>
        {orders.length === 0 && <li className="empty">Waiting for the first order</li>}
        {orders.map(order => (
          <li key={order.id}>
            <time dateTime={order.confirmedAt}>{new Date(order.confirmedAt).toLocaleTimeString('en-GB')}</time>
            <b>{formatUsd(order.totalCents)}</b>

            <div className="order-items">
              {order.items.map(({ productId, quantity }) => {
                const product = products.get(productId)

                return (
                  <span key={productId}>
                    {product && <img src={product.iconPath} alt="" width="28" height="28" />}
                    {product?.name ?? productId} <strong>×{quantity}</strong>
                  </span>
                )
              })}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
