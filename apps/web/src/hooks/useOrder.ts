import { skipToken, useQuery } from '@tanstack/react-query'
import { getOrder } from '../graphql/simulation'

export function useOrder(simulationId: string, orderId?: string) {
  const { data, isError, refetch } = useQuery({
    queryKey: ['order', simulationId, orderId],
    queryFn: orderId ? ({ signal }) => getOrder(simulationId, orderId, signal) : skipToken,
    staleTime: Infinity,
    retry: false,
    networkMode: 'always',
  })

  return {
    order: data,
    isGetOrderError: isError,
    retryOrder: () => { void refetch() },
  }
}
