import { useLayoutEffect, useRef } from 'react'
import type { OrderSummaryFragment } from '../graphql/operations.generated'
import { formatUsd } from '../utils/formatUsd'

type Props = {
  orders: OrderSummaryFragment[]
  activeId?: string
  onSelect: (id: string) => void
}

export function OrderList({ orders, activeId, onSelect }: Props) {
  const list = useRef<HTMLDivElement>(null)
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

      <div className="orders" ref={list}>
        {orders.length === 0 && <p className="empty">Waiting for the first order</p>}
        {orders.map(order => (
          <button key={order.id} aria-current={order.id === activeId} onClick={() => onSelect(order.id)}>
            <time dateTime={order.confirmedAt}>{new Date(order.confirmedAt).toLocaleTimeString('en-GB')}</time>
            <span>{order.customerName}</span>
            <b>{formatUsd(order.totalCents)}</b>
          </button>
        ))}
      </div>
    </section>
  )
}
