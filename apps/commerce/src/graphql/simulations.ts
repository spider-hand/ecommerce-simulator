import { GraphQLError } from 'graphql'
import { intakeStatus, type Simulation, type SimulationService } from '../service/simulations.ts'

function requireSimulation(run: Simulation | undefined) {
  if (!run) {
    throw new GraphQLError('Simulation not found', {
      extensions: { code: 'SIMULATION_NOT_FOUND' },
    })
  }

  return run
}

export function simulationResolvers(simulations: SimulationService) {
  return {
    Query: {
      currentSimulation: () => simulations.current(),
      simulation: async (_: unknown, { id }: { id: string }) =>
        requireSimulation(await simulations.find(id)),
    },

    Mutation: {
      startSimulation: () => simulations.start(),
      restartSimulation: async (_: unknown, { simulationId }: { simulationId: string }) =>
        requireSimulation(await simulations.restart(simulationId)),
      closeSimulation: async (_: unknown, { simulationId }: { simulationId: string }) =>
        requireSimulation(await simulations.close(simulationId)),
    },

    Simulation: {
      intakeStatus,
      inventory: (run: Simulation) => simulations.inventory(run.id),
    },
  }
}
