import { useQuery } from '@tanstack/react-query'
import { getSimulation } from '../graphql/simulation'
import type { InventorySnapshotFragment } from '../graphql/operations.generated'

export function useSimulation(initial: InventorySnapshotFragment) {
  const { data, dataUpdatedAt, isError } = useQuery({
    queryKey: ['simulation', initial.id],
    queryFn: ({ signal }) => getSimulation(initial.id, signal),
    initialData: initial,
    staleTime: 1000,
    retry: false,
    networkMode: 'always',
    refetchInterval: 1000,
    enabled: query => query.state.data?.intakeStatus !== 'CLOSED',
  })

  return {
    simulation: data,
    simulationUpdatedAt: dataUpdatedAt,
    isGetSimulationError: isError,
  }
}
