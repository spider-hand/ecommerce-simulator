/* tslint:disable */
/* eslint-disable */
/**
 * 
 * @export
 * @interface SalesError
 */
export interface SalesError {
    /**
     * 
     * @type {string}
     * @memberof SalesError
     */
    error: SalesErrorErrorEnum;
}


/**
 * @export
 */
export const SalesErrorErrorEnum = {
    InvalidSimulationId: 'invalid_simulation_id',
    SalesUnavailable: 'sales_unavailable'
} as const;
export type SalesErrorErrorEnum = typeof SalesErrorErrorEnum[keyof typeof SalesErrorErrorEnum];

/**
 * 
 * @export
 * @interface SalesSummary
 */
export interface SalesSummary {
    /**
     * 
     * @type {string}
     * @memberof SalesSummary
     */
    simulationId: string;
    /**
     * 
     * @type {string}
     * @memberof SalesSummary
     */
    status: SalesSummaryStatusEnum;
    /**
     * 
     * @type {SalesSummarySales}
     * @memberof SalesSummary
     */
    sales: SalesSummarySales | null;
}


/**
 * @export
 */
export const SalesSummaryStatusEnum = {
    Pending: 'pending',
    Ready: 'ready'
} as const;
export type SalesSummaryStatusEnum = typeof SalesSummaryStatusEnum[keyof typeof SalesSummaryStatusEnum];

/**
 * Null while pending. A ready result includes totals even when both are zero.
 * @export
 * @interface SalesSummarySales
 */
export interface SalesSummarySales {
    /**
     * 
     * @type {number}
     * @memberof SalesSummarySales
     */
    orderCount: number;
    /**
     * 
     * @type {number}
     * @memberof SalesSummarySales
     */
    revenueCents: number;
    /**
     * Exclusive end of the latest sales window in UTC.
     * @type {string}
     * @memberof SalesSummarySales
     */
    updatedAt: string;
}
