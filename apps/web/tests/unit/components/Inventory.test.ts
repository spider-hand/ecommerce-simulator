import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Inventory } from '../../../src/components/Inventory'

afterEach(cleanup)

it.each([200, 75, 0])('shows the product and %i units against the initial stock', quantity => {
  // Use a fractional dollar price and a fixed initial quantity.
  const product = { id: 'mouse', name: 'Mouse', iconPath: '/mouse.webp', unitPriceCents: 2995, initialQuantity: 200 }

  // Display one product at the requested stock level.
  render(createElement(Inventory, { items: [{ product, quantity }] }))

  // Check the visible details and accessible stock meter.
  const card = screen.getByRole('listitem')
  expect(card.style.backgroundColor).toBe('var(--ochre)')
  expect(card.querySelector('img')?.getAttribute('src')).toBe(product.iconPath)
  expect(screen.getByRole('heading').textContent).toBe('Mouse')
  expect(card.textContent).toContain('$29.95')
  expect(card.textContent).toContain(quantity + ' of 200 left')

  const meter = screen.getByRole('meter', { name: 'Mouse stock' }) as HTMLMeterElement
  expect(meter.value).toBe(quantity)
  expect(meter.max).toBe(200)
})
