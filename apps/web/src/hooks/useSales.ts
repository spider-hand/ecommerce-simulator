import { useQuery } from '@tanstack/react-query'
import { Configuration, SalesApi } from '../api-client/analytics/rest'

const api = new SalesApi(new Configuration({
  basePath: 'http://localhost:' + import.meta.env.ANALYTICS_PORT,
}))

export function useSales(simulationId: string) {
  const { data, isError } = useQuery({
    queryKey: ['sales', simulationId],
    queryFn: ({ signal }) => api.getSales({ simulationId }, { signal }),
    retry: false,
    networkMode: 'always',
    refetchInterval: 1000,
  })

  return {
    sales: data?.sales,
    isGetSalesError: isError,
  }
}
