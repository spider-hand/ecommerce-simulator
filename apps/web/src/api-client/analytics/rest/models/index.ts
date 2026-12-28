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
 * Best sellers could not be read.
 * @export
 * @interface BestSellersUnavailable
 */
export interface BestSellersUnavailable {
    /**
     * Reason the request failed.
     * @type {string}
     * @memberof BestSellersUnavailable
     */
    error: BestSellersUnavailableErrorEnum;
}


/**
 * @export
 */
export const BestSellersUnavailableErrorEnum = {
    BestSellersUnavailable: 'best_sellers_unavailable'
} as const;
export type BestSellersUnavailableErrorEnum = typeof BestSellersUnavailableErrorEnum[keyof typeof BestSellersUnavailableErrorEnum];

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
 * Revenue history could not be read.
 * @export
 * @interface RevenueUnavailable
 */
export interface RevenueUnavailable {
    /**
     * Reason the request failed.
     * @type {string}
     * @memberof RevenueUnavailable
     */
    error: RevenueUnavailableErrorEnum;
}


/**
 * @export
 */
export const RevenueUnavailableErrorEnum = {
    SalesUnavailable: 'sales_unavailable'
} as const;
export type RevenueUnavailableErrorEnum = typeof RevenueUnavailableErrorEnum[keyof typeof RevenueUnavailableErrorEnum];

