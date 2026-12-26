export function customerResolvers(customerIds: () => Promise<string[]>) {
  return {
    Query: { customerIds: () => customerIds() },
  }
}
