import { useQuery } from '@tanstack/react-query'
import { salesApi } from '../api-client/analytics'

const REVENUE_POINT_LIMIT = 60

function salesRequestOptions(signal: AbortSignal) {
  return { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) }
}

export function useRevenueBySecond(simulationId: string) {
  const { data, isError } = useQuery({
    queryKey: ['revenue-by-second', simulationId, REVENUE_POINT_LIMIT],
    queryFn: ({ signal }) =>
      salesApi.getRevenueBySecond({ simulationId, limit: REVENUE_POINT_LIMIT }, salesRequestOptions(signal)),
    retry: false,
    networkMode: 'always',
    refetchInterval: 5000,
  })

  return {
    revenuePoints: data,
    isGetRevenueError: isError,
  }
}

export function useBestSellers(simulationId: string) {
  const { data, isError } = useQuery({
    queryKey: ['bestSellers', simulationId],
    queryFn: ({ signal }) => salesApi.getBestSellers({ simulationId }, salesRequestOptions(signal)),
    retry: false,
    networkMode: 'always',
    refetchInterval: 1000,
  })

  return {
    bestSellers: data,
    isGetBestSellersError: isError,
  }
}
