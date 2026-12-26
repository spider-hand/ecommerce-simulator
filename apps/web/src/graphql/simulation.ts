import { client } from './index'
import { GetSimulationDocument, StartSimulationDocument } from './operations.generated'

export async function startSimulation() {
  const result = await client.request({
    document: StartSimulationDocument,
    signal: AbortSignal.timeout(5000),
  })

  return result.startSimulation
}

export async function getSimulation(id: string, signal: AbortSignal) {
  const result = await client.request({
    document: GetSimulationDocument,
    variables: { id },
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  })

  return result.simulation
}
