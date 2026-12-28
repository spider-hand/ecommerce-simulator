import { useQuery } from '@tanstack/react-query'
import { salesApi } from '../api-client/analytics'

export function useBestSellers(simulationId: string) {
  const { data, isError } = useQuery({
    queryKey: ['bestSellers', simulationId],
    queryFn: ({ signal }) =>
      salesApi.getBestSellers({ simulationId }, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      }),
    retry: false,
    networkMode: 'always',
    refetchInterval: 1000,
  })

  return {
    bestSellers: data,
    isGetBestSellersError: isError,
  }
}
