import { useQuery } from '@tanstack/react-query'
import { salesApi } from '../api-client/analytics'

export function useSales(simulationId: string) {
  const { data, isError } = useQuery({
    queryKey: ['sales', simulationId],
    queryFn: ({ signal }) => salesApi.getSales({ simulationId }, { signal }),
    retry: false,
    networkMode: 'always',
    refetchInterval: 1000,
  })

  return {
    sales: data,
    isGetSalesError: isError,
  }
}
