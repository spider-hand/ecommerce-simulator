import type { DashboardSnapshotFragment } from '../api-client/commerce/graphql/operations.generated'
import { useBestSellers } from '../hooks/useBestSellers'
import { ProductCard } from './ProductCard'

type Props = {
  simulationId: string
  inventory: DashboardSnapshotFragment['inventory']
}

export function BestSellers({ simulationId, inventory }: Props) {
  const { bestSellers, isGetBestSellersError } = useBestSellers(simulationId)

  return (
    <section className="panel ranking" aria-label="Best sellers">
      <h2 className="panel-title">Best sellers</h2>

      {bestSellers?.length ? (
        <ol>
          {bestSellers.map(({ productId, quantity }, index) => {
            const product = inventory.find(item => item.product.id === productId)?.product

            return (
              <ProductCard
                key={productId}
                rank={index + 1}
                productId={productId}
                name={product?.name ?? productId}
                iconPath={product?.iconPath}
                quantity={quantity}
              />
            )
          })}
        </ol>
      ) : !isGetBestSellersError && <p className="empty">Waiting for ranking data</p>}

      {isGetBestSellersError && <p role="alert">Could not update ranking. Retrying automatically.</p>}
    </section>
  )
}
