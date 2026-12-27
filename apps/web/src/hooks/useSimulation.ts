import { useQuery } from '@tanstack/react-query'
import { getSimulation } from '../api-client/commerce/graphql/simulation'
import type { DashboardSnapshotFragment } from '../api-client/commerce/graphql/operations.generated'

export function useSimulation(initial: DashboardSnapshotFragment) {
  const { data, isError } = useQuery({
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
    isGetSimulationError: isError,
  }
}
