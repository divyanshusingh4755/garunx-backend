export declare function indianLeaveDateRange(scheduledAt: Date | string): {
    startOfDay: Date;
    endOfDay: Date;
};
export declare function indianBookingDayRange(scheduledAt: Date | string): {
    startOfDay: Date;
    endOfDay: Date;
};
export declare function bookingRangeForLeaveLabel(label: Date): {
    $gte: Date;
    $lt: Date;
};
//# sourceMappingURL=coordinatorBookingDate.d.ts.map