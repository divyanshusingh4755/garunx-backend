import type { NotificationType } from "../models/notification.model.js";
import type { NotificationCategory } from "../models/notification-template.model.js";

function required(code: string, type: NotificationType, category: NotificationCategory, title: string, message: string) {
  return { code, type, category, preferenceMode: "REQUIRED" as const, title, message,
    emailSubject: title, emailBody: message, pushTitle: title, pushMessage: message, isActive: true };
}
export const PHASE6C_NOTIFICATION_TEMPLATES = [
  required("BOOKING_LIFECYCLE", "BOOKING", "BOOKING", "Booking update", "{{message}}"),
  required("BOOKING_REVIEW_REQUIRED", "BOOKING", "BOOKING", "Booking review needed", "Booking {{bookingReference}} requires operational review. Open the booking dashboard."),
  required("BOOKING_2_HOUR_REMINDER", "BOOKING", "BOOKING", "Upcoming ritual", "Booking {{bookingReference}} is scheduled for {{scheduledAt}}. Please check your booking details."),
  required("COORDINATOR_BOOKING_2_HOUR_REMINDER", "BOOKING", "BOOKING", "Upcoming assigned ritual", "Booking {{bookingReference}} is scheduled for {{scheduledAt}}. Please check your assignment."),
  required("HOMEPAGE_ENQUIRY_CREATED", "QUERY", "QUERY", "New website enquiry", "A new enquiry is waiting in Homepage Management. Sign in to review it."),
];
