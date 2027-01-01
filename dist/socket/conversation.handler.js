import { Types } from "mongoose";
import { getConversationRoom, getUserRoom } from "./socket.rooms.js";
import { ChatConversationService } from "../services/chatconversation.service.js";
import { ChatMessageService } from "../services/chatmessage.service.js";
import { ChatMessage, ChatMessageType } from "../models/chatmessage.model.js";
import { toChatMessageSocketDto } from "./socket.dto.js";
import { isUserOnline } from "./socket.presence.js";
export const registerReadHandlers = (io, socket) => {
    socket.on("conversation:read", async (payload, callback) => {
        try {
            if (!payload || typeof payload !== "object") {
                throw new Error("Invalid read payload");
            }
            const { conversationId, messageId } = payload;
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            if (!messageId || !Types.ObjectId.isValid(messageId)) {
                throw new Error("Invalid message ID");
            }
            const userId = socket.data.userId;
            const room = getConversationRoom(conversationId);
            // Require this socket to actually be inside the conversation
            if (!socket.rooms.has(room)) {
                throw new Error("Join the conversation before marking it as read");
            }
            const result = await ChatConversationService.markAsRead({
                conversationId,
                userId,
                messageId,
            });
            const readEvent = {
                conversationId: result.conversationId,
                userId: result.userId,
                messageId: result.messageId,
                readAt: result.readAt.toISOString(),
            };
            // ACK caller
            callback({ success: true, data: readEvent });
            try {
                // Tell other sockets in the room that this user has read the chat
                const conversation = await ChatConversationService.getById({
                    conversationId,
                    requestedBy: userId,
                });
                const otherParticipant = conversation.participants.find((participant) => participant.userId.toString() !== userId);
                if (otherParticipant) {
                    io.to(getUserRoom(otherParticipant.userId.toString())).emit("conversation:read", readEvent);
                }
                socket.to(getUserRoom(userId)).emit("conversation:read", readEvent);
                // Get updated unread count using Booking ID
                const unread = await ChatMessageService.getUnreadCountByBookingId({
                    bookingId: conversation.bookingId.toString(),
                    userId,
                });
                // Send updated unread count to all user's devices
                io.to(getUserRoom(userId)).emit("booking:unread-count:updated", unread);
            }
            catch (error) {
                console.error("[CHAT] Failed to publish read/unread updates:", error);
            }
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to mark conversation as read";
            callback({ success: false, message });
        }
    });
};
export const registerMessageHandlers = (io, socket) => {
    socket.on("message:send", async (payload, callback) => {
        const senderId = socket.data.userId;
        try {
            if (!payload || typeof payload !== "object") {
                throw new Error("Invalid message payload");
            }
            const { conversationId, clientMessageId, type, text, images, replyToMessageId } = payload;
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            if (!clientMessageId || typeof clientMessageId !== "string" || !clientMessageId.trim()) {
                throw new Error("Client message ID is required");
            }
            if (type !== ChatMessageType.TEXT && type !== ChatMessageType.IMAGE) {
                throw new Error("Message type must be TEXT or IMAGE");
            }
            const room = getConversationRoom(conversationId);
            // Require the socket to have joined this conversation first.
            if (!socket.rooms.has(room)) {
                throw new Error("Join the conversation before sending messages");
            }
            // Actual authorization + business
            const { message, created } = await ChatMessageService.sendMessage({
                conversationId,
                senderId,
                clientMessageId,
                type,
                ...(typeof text === "string" ? { text } : {}),
                ...(Array.isArray(images) ? { images } : {}),
                ...(typeof replyToMessageId === "string" ? { replyToMessageId } : {}),
            });
            let replyMessage = null;
            if (message.replyToMessageId) {
                replyMessage = await ChatMessage.findOne({
                    _id: message.replyToMessageId,
                    conversationId: message.conversationId,
                });
            }
            const messageDto = {
                ...toChatMessageSocketDto(message, { replyMessage }),
                deliveryStatus: "SENT",
            };
            // Ack the originating ChatSocket
            callback({ success: true, data: messageDto });
            // Broadcast to everyone else currently inside this conversation room.
            if (created) {
                const conversation = await ChatConversationService.getById({
                    conversationId,
                    requestedBy: senderId,
                });
                // Send the created message to every participant's
                for (const participant of conversation.participants) {
                    const participantId = participant.userId.toString();
                    socket.to(getUserRoom(participantId)).emit("message:created", messageDto);
                    // Update unread count for the recipient.
                    if (participantId !== senderId) {
                        try {
                            const unread = await ChatMessageService.getUnreadCountByBookingId({
                                bookingId: conversation.bookingId.toString(),
                                userId: participantId,
                            });
                            io.to(getUserRoom(participantId)).emit("booking:unread-count:updated", unread);
                        }
                        catch (error) {
                            console.error("[CHAT] Failed to publish unread count:", error);
                        }
                    }
                }
            }
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to send message";
            callback({ success: false, message });
        }
    });
};
export const registerConversationHandlers = (_io, socket) => {
    // Join booking conversation
    socket.on("conversation:join", async ({ conversationId }) => {
        try {
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            // UserId came from JWT authentication
            const userId = socket.data.userId;
            await ChatConversationService.assertParticipant({ conversationId, userId });
            const room = getConversationRoom(conversationId);
            await socket.join(room);
            socket.emit("conversation:joined", { conversationId });
            console.log(`User ${userId} joined ${room}`);
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to join conversation";
            socket.emit("socket:error", { event: "conversation:join", message });
        }
    });
    // Leaver conversation
    socket.on("conversation:leave", async ({ conversationId }) => {
        try {
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            const room = getConversationRoom(conversationId);
            await socket.leave(room);
            socket.emit("conversation:left", { conversationId });
            console.log(`User ${socket.data.userId} left ${room}`);
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to leave conversation";
            socket.emit("socket:error", { event: "conversation:leave", message });
        }
    });
};
export const registerPresenceHandlers = (_io, socket) => {
    socket.on("presence:get", async (payload) => {
        try {
            if (!payload || typeof payload !== "object") {
                throw new Error("Invalid presence payload");
            }
            const { conversationId } = payload;
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            const currentUserId = socket.data.userId;
            const conversation = await ChatConversationService.assertParticipant({
                conversationId,
                userId: currentUserId,
            });
            const otherParticipant = conversation.participants.find((participant) => participant.userId.toString() !== currentUserId);
            if (!otherParticipant) {
                throw new Error("Other chat participant not found");
            }
            const otherUserId = otherParticipant.userId.toString();
            socket.emit("presence:state", {
                conversationId,
                userId: otherUserId,
                isOnline: isUserOnline(otherUserId),
            });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to get presence";
            socket.emit("socket:error", { event: "presence:get", message });
        }
    });
};
export const registerDeliveryHandlers = (io, socket) => {
    socket.on("message:delivered", async (payload, callback) => {
        try {
            if (!payload || typeof payload !== "object") {
                throw new Error("Invalid delivery payload");
            }
            const { conversationId, messageId } = payload;
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            if (!messageId || !Types.ObjectId.isValid(messageId)) {
                throw new Error("Invalid message ID");
            }
            const userId = socket.data.userId;
            const result = await ChatConversationService.markAsDelivered({
                conversationId,
                userId,
                messageId,
            });
            const deliveredEvent = {
                conversationId: result.conversationId,
                userId: result.userId,
                messageId: result.messageId,
                deliveredAt: result.deliveredAt.toISOString(),
            };
            callback({ success: true, data: deliveredEvent });
            const conversation = await ChatConversationService.getById({
                conversationId,
                requestedBy: userId,
            });
            const senderParticipant = conversation.participants.find((participant) => participant.userId.toString() !== userId);
            if (!senderParticipant) {
                return;
            }
            io.to(getUserRoom(senderParticipant.userId.toString())).emit("conversation:delivered", deliveredEvent);
            socket.to(getUserRoom(userId)).emit("conversation:delivered", deliveredEvent);
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to mark as delivered";
            callback({ success: false, message });
        }
    });
};
export const registerTypingHandlers = (_io, socket) => {
    socket.on("typing:start", async (payload) => {
        try {
            if (!payload || typeof payload !== "object") {
                throw new Error("Invalid typing payload");
            }
            const { conversationId } = payload;
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            const userId = socket.data.userId;
            const room = getConversationRoom(conversationId);
            if (!socket.rooms.has(room)) {
                throw new Error("Join the conversation before typing");
            }
            const conversation = await ChatConversationService.assertParticipant({
                conversationId,
                userId,
                requireActive: true,
            });
            for (const participant of conversation.participants)
                if (String(participant.userId) !== userId)
                    socket.to(getUserRoom(String(participant.userId))).emit("typing:changed", {
                        conversationId,
                        userId,
                        isTyping: true,
                    });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to start typing";
            socket.emit("socket:error", { event: "typing:start", message });
        }
    });
    socket.on("typing:stop", async (payload) => {
        try {
            if (!payload || typeof payload !== "object") {
                throw new Error("Invalid typing payload");
            }
            const { conversationId } = payload;
            if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
                throw new Error("Invalid conversation ID");
            }
            const userId = socket.data.userId;
            const room = getConversationRoom(conversationId);
            if (!socket.rooms.has(room)) {
                return;
            }
            const conversation = await ChatConversationService.assertParticipant({
                conversationId,
                userId,
                requireActive: true,
            });
            for (const participant of conversation.participants)
                if (String(participant.userId) !== userId)
                    socket.to(getUserRoom(String(participant.userId))).emit("typing:changed", {
                        conversationId,
                        userId,
                        isTyping: false,
                    });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to stop typing";
            socket.emit("socket:error", { event: "typing:stop", message });
        }
    });
};
export const registerBookingUnreadCountHandlers = (_io, socket) => {
    socket.on("booking:unread-count:get", async (payload, callback) => {
        try {
            if (!payload || typeof payload !== "object") {
                throw new Error("Invalid payload");
            }
            const { bookingId } = payload;
            if (!bookingId || !Types.ObjectId.isValid(bookingId)) {
                throw new Error("Invalid booking ID");
            }
            const userId = socket.data.userId;
            const result = await ChatMessageService.getUnreadCountByBookingId({ bookingId, userId });
            callback({ success: true, data: result });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Failed to get unread count";
            callback({ success: false, message });
        }
    });
};
//# sourceMappingURL=conversation.handler.js.map