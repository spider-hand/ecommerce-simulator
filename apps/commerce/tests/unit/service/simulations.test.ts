import assert from 'node:assert/strict'
import test from 'node:test'
import type { SimulationRepository } from '../../../src/repository/simulations.ts'
import { simulationService } from '../../../src/service/simulations.ts'

const run = { id: 'run-1', startedAt: new Date(), closedAt: null }

function service(overrides: Partial<SimulationRepository>) {
  return simulationService({
    current: async () => undefined,
    restock: async () => {},
    tryStart: async () => run,
    restart: async () => run,
    find: async () => undefined,
    closeOpen: async () => undefined,
    inventory: async () => [],
    ...overrides,
  })
}

test('start retries when the conflicting simulation has already closed', async t => {
  // The first attempt lost a race, then the winner closed before the read.
  const tryStart = t.mock.fn(async (): Promise<typeof run | undefined> => run)
  tryStart.mock.mockImplementationOnce(async () => undefined)

  // Start through the service with the simulated race.
  const result = await service({ tryStart }).start()

  // Expect a second attempt and no more retries once a run is available.
  assert.equal(result, run)
  assert.equal(tryStart.mock.callCount(), 2)
})
