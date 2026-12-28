import { randomUUID } from 'node:crypto'
import { generatePurchase, nextPurchaseDelayMs } from '../domain/purchase.ts'
import type { SimulationRepository } from '../repository/simulations.ts'
import type { OrderService } from './orders.ts'

// Schedule after completion so slow database calls cannot pile up.
function repeat(task: () => Promise<void>, delay: () => number, onError: (error: unknown) => void) {
  let stopped = false
  let pending: Promise<void> | undefined
  let timer: NodeJS.Timeout

  function schedule() {
    timer = setTimeout(() => {
      pending = task().catch(onError).then(() => {
        if (!stopped) schedule()
      })
    }, delay())
  }

  schedule()

  return async () => {
    stopped = true
    clearTimeout(timer)
    await pending
  }
}

export function startStore(
  simulations: Pick<SimulationRepository, 'current' | 'inventory' | 'restock'>,
  loadCustomers: () => Promise<string[]>,
  purchase: OrderService['purchase'],
  onError: (error: unknown) => void,
) {
  let customers: string[] = []

  async function buy() {
    const run = await simulations.current()

    if (!run) return

    if (!customers.length) customers = await loadCustomers()

    const candidate = generatePurchase(customers, await simulations.inventory(run.id))

    if (!candidate) return

    await purchase({ ...candidate, simulationId: run.id, requestKey: randomUUID() })
  }

  const stopBuying = repeat(buy, nextPurchaseDelayMs, onError)
  const stopRestocking = repeat(simulations.restock, () => 5000, onError)

  return async () => {
    await Promise.all([stopBuying(), stopRestocking()])
  }
}
