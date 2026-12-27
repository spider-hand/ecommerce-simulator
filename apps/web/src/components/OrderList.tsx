import { useLayoutEffect, useRef } from 'react'
import type { OrderSummaryFragment } from '../api-client/commerce/graphql/operations.generated'
import { formatUsd } from '../utils/formatUsd'

type Props = {
  orders: OrderSummaryFragment[]
}

export function OrderList({ orders }: Props) {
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
      <div className="panel-title">
        <h2>Live orders</h2>
        <span>{orders.length}</span>
      </div>

      <ol className="orders" ref={list}>
        {orders.length === 0 && <li className="empty">Waiting for the first order</li>}
        {orders.map(order => (
          <li key={order.id}>
            <time dateTime={order.confirmedAt}>{new Date(order.confirmedAt).toLocaleTimeString('en-GB')}</time>
            <span>{order.customerName}</span>
            <b>{formatUsd(order.totalCents)}</b>
          </li>
        ))}
      </ol>
    </section>
  )
}
