export interface BookingFinancials {
    currency: "INR";
    grossCapturedAmount: number | null;
    successfulRefundAmount: number | null;
    netRevenueAfterRefunds: number | null;
    capturedBookingCount: number;
    invalidPaymentCount: number;
    status: "complete" | "incomplete";
}
interface FinanceRow {
    count: number;
    invalid: number;
    paid: number;
    refunded: number;
}
export declare function summarizeBookingFinancials(row?: FinanceRow): BookingFinancials;
export declare function getBookingFinancials(period?: {
    from: Date;
    to: Date;
}): Promise<BookingFinancials>;
export {};
//# sourceMappingURL=dashboard-booking-finance.service.d.ts.map