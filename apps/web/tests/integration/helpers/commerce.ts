import { client } from '../../../src/api-client/commerce/graphql'

export async function purchase(input: {
  simulationId: string
  customerId: string
  requestKey: string
  items: { productId: string; quantity: number }[]
}) {
  const result = await client.request<{ purchase: { id: string; customerName: string } }>(
    'mutation Buy($input: PurchaseInput!) { purchase(input: $input) { id customerName } }',
    { input },
  )

  return result.purchase
}

export async function closeSimulation(simulationId: string) {
  const result = await client.request<{ closeSimulation: { orders: { id: string }[] } }>(
    'mutation Close($simulationId: ID!) { closeSimulation(simulationId: $simulationId) { orders(limit: 1) { id } } }',
    { simulationId },
  )

  return result.closeSimulation
}
