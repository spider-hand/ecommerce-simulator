import type { Simulation, SimulationRepository } from '../repository/simulations.ts'

export type { Simulation }

export function intakeStatus(run: Simulation) {
  return run.closedAt === null ? 'OPEN' : 'CLOSED'
}

export function simulationService(repository: SimulationRepository) {
  return {
    current: repository.current,
    find: repository.find,
    inventory: repository.inventory,

    async start() {
      // The competing run may have closed before we could read it.
      for (;;) {
        const run = await repository.tryStart()

        if (run) return run
      }
    },

    restart: repository.restart,

    async close(id: string) {
      // A retry returns the first closing time. Only an unknown ID stays missing.
      return await repository.closeOpen(id) ?? repository.find(id)
    },
  }
}

export type SimulationService = ReturnType<typeof simulationService>
