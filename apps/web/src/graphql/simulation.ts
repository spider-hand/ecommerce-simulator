import { client } from './index'
import {
  CloseSimulationDocument,
  GetCustomerIdsDocument,
  GetSimulationDocument,
  PurchaseDocument,
  StartSimulationDocument,
  type PurchaseInput,
} from './operations.generated'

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

export async function getCustomerIds() {
  const result = await client.request({
    document: GetCustomerIdsDocument,
    signal: AbortSignal.timeout(5000),
  })

  return result.customerIds
}

export async function purchase(input: PurchaseInput) {
  const result = await client.request({
    document: PurchaseDocument,
    variables: { input },
    signal: AbortSignal.timeout(5000),
  })

  return result.purchase
}

export async function closeSimulation(simulationId: string) {
  const result = await client.request({
    document: CloseSimulationDocument,
    variables: { simulationId },
    signal: AbortSignal.timeout(5000),
  })

  return result.closeSimulation
}
