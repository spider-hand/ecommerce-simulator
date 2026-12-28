import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RevenueChart } from '../../../src/components/RevenueChart'

const chart = vi.hoisted(() => ({ setOption: vi.fn(), dispose: vi.fn() }))

vi.mock('echarts/core', () => ({ init: () => chart, use: vi.fn() }))

const point = { windowEnd: '2026-01-01T12:00:00Z', revenueCents: 3456 }
const time = Date.parse(point.windowEnd)

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it('shows a single point, replaces it on refresh and disposes the chart on unmount', () => {
  // The first completed second has no surrounding data.
  const { rerender, unmount } = render(createElement(RevenueChart, { points: [point] }))
  expect(screen.getByRole('img', { name: /\$34.56/ })).toBeTruthy()
  expect(chart.setOption.mock.calls[0][0].series[0]).toMatchObject({ showSymbol: true, data: [[time, 3456]] })

  // Replace the first value and add the next consecutive second.
  const points = [{ ...point, revenueCents: 0 }, { ...point, windowEnd: '2026-01-01T12:00:01Z' }]
  rerender(createElement(RevenueChart, { points }))

  // Preserve the stored zero and the real timestamps.
  expect(chart.setOption.mock.calls.at(-1)![0].series[0].data).toEqual([[time, 0], [time + 1000, 3456]])
  unmount()
  expect(chart.dispose).toHaveBeenCalledOnce()
})

it('plots zero only between recorded seconds and replaces it when a late order arrives', () => {
  // Leave one missing second and a long pause.
  const second = { ...point, windowEnd: '2026-01-01T12:00:02Z' }
  const last = { ...point, windowEnd: '2026-01-01T12:05:00Z' }

  // Draw both gaps without expanding the pause into hundreds of points.
  const { rerender } = render(createElement(RevenueChart, { points: [point, second, last] }))
  expect(chart.setOption.mock.calls[0][0].series[0].data).toEqual([
    [time, 3456], [time + 1000, 0], [time + 2000, 3456],
    [time + 3000, 0], [time + 299000, 0], [time + 300000, 3456],
  ])

  // A late sale replaces the zero at the same timestamp.
  const late = { windowEnd: '2026-01-01T12:00:01Z', revenueCents: 100 }
  rerender(createElement(RevenueChart, { points: [point, late, second, last] }))
  expect(chart.setOption.mock.calls.at(-1)![0].series[0].data[1]).toEqual([time + 1000, 100])
})
