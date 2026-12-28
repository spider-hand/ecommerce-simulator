import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BestSellers } from '../../../src/components/BestSellers'
import { ProductCard } from '../../../src/components/ProductCard'
import type { BestSeller } from '../../../src/api-client/analytics/rest'

vi.mock('../../../src/components/ProductCard', () => ({ ProductCard: vi.fn(() => null) }))

const ranking = vi.hoisted(() => vi.fn())
vi.mock('../../../src/hooks/useBestSellers', () => ({ useBestSellers: ranking }))

const inventory = ['Keyboard', 'Mouse', 'Monitor'].map(name => ({
  product: { id: name.toLowerCase(), name, iconPath: '/' + name + '.webp', unitPriceCents: 2900, initialQuantity: 200 },
  quantity: 150,
}))
const mouse = { productId: 'mouse', quantity: 12 }
const keyboard = { productId: 'keyboard', quantity: 8 }

function view(bestSellers: BestSeller[], isGetBestSellersError = false) {
  ranking.mockReturnValue({ bestSellers, isGetBestSellersError })

  return createElement(BestSellers, { simulationId: 'one', inventory })
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('distinguishes an empty ranking from a failed update', () => {
  // Analytics has no completed window yet.
  const page = render(view([]))
  expect(screen.getByText('Waiting for ranking data')).toBeTruthy()

  // Simulate failures before and after the first result.
  page.rerender(view([], true))
  expect(screen.queryByText('Waiting for ranking data')).toBeNull()
  page.rerender(view([mouse], true))

  // A failure leaves the last known product visible with a warning.
  expect(screen.getByRole('alert').textContent).toContain('Retrying')
  expect(vi.mocked(ProductCard).mock.calls.at(-1)?.[0].productId).toBe('mouse')
})

it('passes ranks and inventory details to cards in API order', () => {
  // Supply tied sales in a different order from the inventory.
  const rows = [mouse, { ...keyboard, quantity: 12 }]

  // Render the list with the card component mocked.
  render(view(rows))

  // Only ranked products receive props, with sales quantities and matching images.
  expect(vi.mocked(ProductCard).mock.calls.map(([props]) => props)).toEqual([
    { ...rows[0], rank: 1, name: 'Mouse', iconPath: '/Mouse.webp' },
    { ...rows[1], rank: 2, name: 'Keyboard', iconPath: '/Keyboard.webp' },
  ])
})
