import { ChatMessage } from "../models/chatmessage.model.js";
import { ChatConversation, ChatConversationStatus } from "../models/chatconversation.model.js";
import { User } from "../models/user.model.js";
import { NotificationPreferenceService } from "./notification-preference.service.js";
import { NotificationDeviceService } from "./notification-device.service.js";
import { Booking } from "../models/booking.model.js";
import { Role } from "../types/rbac.js";
/** A durable chat event stores the message ID, not the private preview. */
export async function deliverChatNotification(messageId, expectedRecipient) {
    const message = await ChatMessage.findById(messageId)
        .select("bookingId conversationId senderId createdAt")
        .lean();
    if (!message || Date.now() - +message.createdAt > 24 * 3600_000)
        return { skipped: true };
    const chat = await ChatConversation.findOne({
        _id: message.conversationId,
        bookingId: message.bookingId,
        status: ChatConversationStatus.ACTIVE,
    }).lean();
    const booking = await Booking.findOne({
        _id: message.bookingId,
        isDeleted: false,
        status: { $in: ["ASSIGNED", "IN_PROGRESS"] },
    })
        .select("userId assignment.assignedCoordinatorId")
        .lean();
    if (!chat ||
        !booking ||
        !chat.participants.some((p) => String(p.userId) === String(message.senderId)))
        return { skipped: true };
    const target = chat.participants.find((p) => String(p.userId) !== String(message.senderId) &&
        (!expectedRecipient || String(p.userId) === expectedRecipient) &&
        ((p.role === Role.USER && String(booking.userId) === String(p.userId)) ||
            (p.role === Role.COORDINATOR &&
                String(booking.assignment?.assignedCoordinatorId) === String(p.userId))));
    if (!target)
        return { skipped: true };
    // lastReadAt is acknowledgement time, not the timestamp of the last message read.
    // Match the ordered read cursor used by unread counts and read receipts.
    if (target.lastReadMessageId) {
        const cursor = await ChatMessage.findOne({
            _id: target.lastReadMessageId,
            bookingId: message.bookingId,
            conversationId: message.conversationId,
        })
            .select("_id createdAt")
            .lean();
        if (cursor &&
            (+message.createdAt < +cursor.createdAt ||
                (+message.createdAt === +cursor.createdAt && String(message._id) <= String(cursor._id))))
            return { skipped: true };
    }
    const id = String(target.userId);
    if (!(await User.exists({ _id: id, role: target.role, isActive: true })))
        return { skipped: true };
    const pref = await NotificationPreferenceService.getOrCreatePreferences(id);
    if (!pref.channels.push)
        return { skipped: true };
    const result = await NotificationDeviceService.sendToUser({
        userId: id,
        title: "New GarunX message",
        message: "Open GarunX to read your message.",
        data: {
            type: "CHAT_MESSAGE",
            messageId,
            conversationId: String(chat._id),
            bookingId: String(message.bookingId),
            senderId: String(message.senderId),
        },
    });
    if (result.attempted > 0 &&
        result.successCount === 0 &&
        result.deactivatedCount !== result.attempted)
        throw new Error("CHAT_PUSH_RETRYABLE");
    return result;
}
//# sourceMappingURL=chat-notification-delivery.service.js.map