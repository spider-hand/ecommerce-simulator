import { useQuery } from '@tanstack/react-query'
import { salesApi } from '../api-client/analytics'

export function useBestSellers(simulationId: string) {
  const { data, isError } = useQuery({
    queryKey: ['bestSellers', simulationId],
    queryFn: ({ signal }) => salesApi.getBestSellers({ simulationId }, { signal }),
    retry: false,
    networkMode: 'always',
    refetchInterval: 1000,
  })

  return {
    bestSellers: data,
    isGetBestSellersError: isError,
  }
}
