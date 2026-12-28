import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { currentSimulation, restartSimulation, startSimulation } from '../api-client/commerce/graphql/simulation'

const queryKey = ['currentSimulation']

export function useSimulation() {
  const client = useQueryClient()
  const { data, isError } = useQuery({
    queryKey,
    queryFn: ({ signal }) => currentSimulation(signal),
    retry: false,
    networkMode: 'always',
    refetchInterval: 1000,
  })

  const update = useMutation({
    mutationFn: (id: string | null) => id === null ? startSimulation() : restartSimulation(id),
    networkMode: 'always',
    onSuccess: async run => {
      await client.cancelQueries({ queryKey })
      client.setQueryData(queryKey, run)
    },
  })

  return {
    simulation: data,
    isGetSimulationError: isError,
    updateSimulation: update.mutate,
    isUpdatingSimulation: update.isPending,
    isUpdateSimulationError: update.isError && update.variables === (data?.id ?? null),
  }
}
