import { useEffect, useRef } from 'react'
import { init, use, type ECharts } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import type { RevenuePoint } from '../api-client/analytics/rest'
import { formatUsd } from '../utils/formatUsd'

use([LineChart, GridComponent, TooltipComponent, SVGRenderer])

function toChartData(points: RevenuePoint[]) {
  const data: [number, number][] = []

  for (const point of points) {
    const time = Date.parse(point.windowEnd)
    const previous = data.at(-1)?.[0]

    // Two endpoints draw the entire zero line even after a long pause.
    if (previous !== undefined && time - previous > 1000) {
      data.push([previous + 1000, 0])

      if (time - previous > 2000) data.push([time - 1000, 0])
    }

    data.push([time, point.revenueCents])
  }

  return data
}

function buildChartOptions(points: RevenuePoint[], style: CSSStyleDeclaration) {
  const data = toChartData(points)
  const single = data.length === 1
  const firstTime = data[0][0]
  const label = { color: style.getPropertyValue('--muted'), hideOverlap: true }

  return {
    animation: false,
    grid: { left: 4, right: 28, top: 12, bottom: 4 },
    tooltip: { trigger: 'axis', confine: true, valueFormatter: (value: number) => formatUsd(value) },
    xAxis: {
      type: 'time',
      min: single ? firstTime - 1000 : 'dataMin',
      max: single ? firstTime + 1000 : 'dataMax',
      minInterval: 1000,
      splitNumber: 5,
      axisLabel: { ...label, formatter: '{HH}:{mm}:{ss}' },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      splitNumber: 4,
      minInterval: 1,
      axisLabel: { ...label, formatter: (cents: number) => '$' + cents / 100 },
      splitLine: { lineStyle: { color: 'rgba(26,58,58,0.12)' } },
    },
    series: [{
      type: 'line',
      name: 'Revenue',
      color: style.getPropertyValue('--teal'),
      showSymbol: single,
      symbol: 'circle',
      symbolSize: 7,
      data,
    }],
  }
}

export function RevenueChart({ points }: { points: RevenuePoint[] }) {
  const container = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)

  useEffect(() => {
    const element = container.current!
    const instance = init(element, undefined, { renderer: 'svg' })
    chart.current = instance

    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(element)

    return () => {
      observer.disconnect()
      instance.dispose()
    }
  }, [])

  useEffect(() => {
    const style = getComputedStyle(container.current!)

    chart.current!.setOption(buildChartOptions(points, style))
  }, [points])

  const latest = points.at(-1)!

  return (
    <div
      ref={container}
      className="revenue-chart"
      role="img"
      aria-label={`Revenue per second. Latest: ${formatUsd(latest.revenueCents)} at ${new Date(latest.windowEnd).toLocaleTimeString()}.`}
    />
  )
}
