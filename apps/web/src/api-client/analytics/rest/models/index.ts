/* tslint:disable */
/* eslint-disable */
/**
 * A product sold in the latest ten-second window.
 * @export
 * @interface BestSeller
 */
export interface BestSeller {
    /**
     * Product identifier from Commerce.
     * @type {string}
     * @memberof BestSeller
     */
    productId: string;
    /**
     * Units sold in the window.
     * @type {number}
     * @memberof BestSeller
     */
    quantity: number;
}
/**
 * Revenue for one stored second.
 * @export
 * @interface RevenuePoint
 */
export interface RevenuePoint {
    /**
     * Exclusive end of the one-second window in UTC.
     * @type {string}
     * @memberof RevenuePoint
     */
    windowEnd: string;
    /**
     * Revenue from orders confirmed in this second.
     * @type {number}
     * @memberof RevenuePoint
     */
    revenueCents: number;
}
/**
 * A failed request for history or rankings.
 * @export
 * @interface SalesError
 */
export interface SalesError {
    /**
     * Reason the request failed.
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
    InvalidLimit: 'invalid_limit',
    SalesUnavailable: 'sales_unavailable',
    BestSellersUnavailable: 'best_sellers_unavailable'
} as const;
export type SalesErrorErrorEnum = typeof SalesErrorErrorEnum[keyof typeof SalesErrorErrorEnum];

