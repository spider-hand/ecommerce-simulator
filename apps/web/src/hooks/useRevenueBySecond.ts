import { useQuery } from '@tanstack/react-query'
import { salesApi } from '../api-client/analytics'

const REVENUE_POINT_LIMIT = 60

export function useRevenueBySecond(simulationId: string) {
  const { data, isError } = useQuery({
    queryKey: ['revenue-by-second', simulationId, REVENUE_POINT_LIMIT],
    queryFn: ({ signal }) =>
      salesApi.getRevenueBySecond({ simulationId, limit: REVENUE_POINT_LIMIT }, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      }),
    retry: false,
    networkMode: 'always',
    refetchInterval: 5000,
  })

  return {
    revenueBySecond: data,
    isGetRevenueBySecondError: isError,
  }
}
