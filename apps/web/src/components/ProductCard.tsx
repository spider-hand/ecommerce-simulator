import { useLayoutEffect, useRef } from 'react'
import { productColors } from '../const/products'

type Props = {
  rank: number
  productId: string
  name: string
  iconPath?: string
  quantity: number
}

export function ProductCard({ rank, productId, name, iconPath, quantity }: Props) {
  const card = useRef<HTMLDivElement>(null)
  const previousRank = useRef(rank)

  useLayoutEffect(() => {
    const rankChange = previousRank.current - rank

    previousRank.current = rank

    if (!rankChange || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    // Each step spans the current card height and the gap between rows.
    const distance = `calc(${rankChange} * (100% + var(--ranking-gap)))`
    const zIndex = rankChange > 0 ? 2 : 1
    const animation = card.current!.animate([
      { transform: `translateY(${distance})`, zIndex },
      { transform: 'translateY(0)', zIndex },
    ], { duration: 380, easing: 'cubic-bezier(.22,.7,.21,1)' })

    return () => animation.cancel()
  }, [rank])

  return (
    <li>
      <span aria-hidden="true">{rank}</span>
      <div ref={card} className="ranking-card" style={{ backgroundColor: productColors.get(productId) }}>
        {iconPath && <img src={iconPath} alt="" width="44" height="44" />}
        <span>{name}</span>
        <strong aria-label={`${quantity} units sold`}>{quantity}</strong>
      </div>
    </li>
  )
}
