import type { DashboardSnapshotFragment } from '../api-client/commerce/graphql/operations.generated'
import { productColors } from '../const/products'
import { formatUsd } from '../utils/formatUsd'

export function Inventory({ items }: { items: DashboardSnapshotFragment['inventory'] }) {
  return (
    <ul>
      {items.map(({ product, quantity }) => (
        <li key={product.id} style={{ backgroundColor: productColors.get(product.id) }}>
          <img src={product.iconPath} alt="" />
          <h3>{product.name}</h3>
          <p>{formatUsd(product.unitPriceCents)}</p>
          <div className="stock">
            <strong>{quantity}</strong> of {product.initialQuantity} left
          </div>
          <meter aria-label={product.name + ' stock'} value={quantity} max={product.initialQuantity} />
        </li>
      ))}
    </ul>
  )
}
