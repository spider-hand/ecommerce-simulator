import { client } from './index'
import {
  CurrentSimulationDocument,
  RestartSimulationDocument,
  StartSimulationDocument,
} from './operations.generated'

export async function startSimulation() {
  const result = await client.request({
    document: StartSimulationDocument,
    signal: AbortSignal.timeout(5000),
  })

  return result.startSimulation
}

export async function currentSimulation(signal: AbortSignal) {
  const result = await client.request({
    document: CurrentSimulationDocument,
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  })

  return result.currentSimulation
}

export async function restartSimulation(simulationId: string) {
  const result = await client.request({
    document: RestartSimulationDocument,
    variables: { simulationId },
    signal: AbortSignal.timeout(5000),
  })

  return result.restartSimulation
}
