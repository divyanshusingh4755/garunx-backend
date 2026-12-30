// Leave dates are UTC-midnight labels for Indian calendar days, not instants in IST.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export function indianLeaveDateRange(scheduledAt) {
    const instant = new Date(scheduledAt).getTime();
    if (!Number.isFinite(instant))
        throw new Error("Invalid scheduled date");
    const label = Math.floor((instant + IST_OFFSET_MS) / DAY_MS) * DAY_MS;
    return { startOfDay: new Date(label), endOfDay: new Date(label + DAY_MS) };
}
export function indianBookingDayRange(scheduledAt) {
    const { startOfDay, endOfDay } = indianLeaveDateRange(scheduledAt);
    return {
        startOfDay: new Date(startOfDay.getTime() - IST_OFFSET_MS),
        endOfDay: new Date(endOfDay.getTime() - IST_OFFSET_MS - 1),
    };
}
export function bookingRangeForLeaveLabel(label) {
    const day = new Date(label);
    day.setUTCHours(0, 0, 0, 0);
    return {
        $gte: new Date(day.getTime() - IST_OFFSET_MS),
        $lt: new Date(day.getTime() + DAY_MS - IST_OFFSET_MS),
    };
}
//# sourceMappingURL=coordinatorBookingDate.js.map