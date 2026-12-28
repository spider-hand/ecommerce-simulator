import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ProductCard } from '../../../src/components/ProductCard'

const mouse = { productId: 'mouse', name: 'Mouse', iconPath: '/Mouse.webp', quantity: 12, rank: 1 }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the rank, product image, name, color and units sold', () => {
  // Use a ranked product with a known inventory color.
  const props = { ...mouse, rank: 2 }

  // Render the card.
  render(createElement(ProductCard, props))

  // The product keeps its own color regardless of rank.
  expect(screen.getByRole('listitem').textContent).toBe('2Mouse12')
  expect(screen.getByText('Mouse').parentElement?.style.backgroundColor).toBe('var(--ochre)')
  expect(screen.getByRole('listitem').querySelector('img')?.getAttribute('src')).toBe(mouse.iconPath)
})

it.each([false, true])('animates rank changes with reduced motion set to %s', reduced => {
  // Capture the browser animation on a single product.
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  const page = render(createElement(ProductCard, mouse))
  const animate = vi.fn((_frames: Keyframe[]) => ({ cancel: vi.fn() }))
  Object.assign(screen.getByText('Mouse').parentElement!, { animate })

  // Change quantity alone, then move down two places and back up.
  page.rerender(createElement(ProductCard, { ...mouse, quantity: 15 }))
  expect(animate).not.toHaveBeenCalled()
  page.rerender(createElement(ProductCard, { ...mouse, rank: 3 }))
  page.rerender(createElement(ProductCard, mouse))

  // Each move starts at the previous rank unless reduced motion is enabled.
  expect(animate.mock.calls.map(([frames]) => frames[0].transform)).toEqual(reduced ? [] : [
    'translateY(calc(-2 * (100% + var(--ranking-gap))))',
    'translateY(calc(2 * (100% + var(--ranking-gap))))',
  ])
})
