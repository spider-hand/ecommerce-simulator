import { expect, it } from 'vitest'
import { formatUsd } from '../../../src/utils/formatUsd'

it('formats integer cents as USD with grouping and two decimal places', () => {
  // Use a four-digit dollar amount with five cents.
  const cents = 123405

  // Convert the amount for display.
  const price = formatUsd(cents)

  // Keep the leading zero in the fractional part.
  expect(price).toBe('$1,234.05')
})
