import { Configuration, SalesApi } from './rest'

export const salesApi = new SalesApi(new Configuration({
  basePath: 'http://localhost:' + import.meta.env.ANALYTICS_PORT,
}))
