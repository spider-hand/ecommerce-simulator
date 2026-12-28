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

test('closing an open run needs no second lookup', async t => {
  // The update returns the row it closed.
  const closed = { ...run, closedAt: new Date() }
  const find = t.mock.fn(async () => undefined)

  // Close the simulation once.
  const result = await service({ closeOpen: async () => closed, find }).close(run.id)

  // Expect the updated simulation directly.
  assert.equal(result, closed)
  assert.equal(find.mock.callCount(), 0)
})

test('repeated close returns the original record for the requested ID', async t => {
  // No open row was updated, but the closed simulation still exists.
  const closed = { ...run, closedAt: new Date() }
  const find = t.mock.fn(async (_id: string) => closed)

  // Retry the same close.
  const result = await service({ find }).close(run.id)

  // Expect the original close time from the same record.
  assert.deepEqual(find.mock.calls[0].arguments, [run.id])
  assert.equal(result, closed)
})

test('closing an unknown ID leaves it missing', async () => {
  // Neither update nor lookup finds a record.
  const simulations = service({})

  // Attempt to close that ID.
  const result = await simulations.close('missing')

  // Let the caller choose how to represent the missing record.
  assert.equal(result, undefined)
})
