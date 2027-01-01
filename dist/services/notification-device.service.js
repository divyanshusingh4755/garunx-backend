import { User } from "../models/user.model.js";
import { Types } from "mongoose";
import { firebaseMessaging } from "../config/firebase.js";
import { NotificationDevice } from "../models/notification-device.model.js";
export class NotificationDeviceService {
    static async registerDevice(params) {
        const { userId, token, platform, deviceId } = params;
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        // Token is globally unique. If this token already belongs to another user, reassign it to the currently authenticated user. This can happen when: User A logs out from a device User B logs in on the same device.
        const device = await NotificationDevice.findOneAndUpdate({ token }, {
            $set: {
                userId,
                platform,
                isActive: true,
                lastUsedAt: new Date(),
                ...(deviceId !== undefined && { deviceId }),
            },
            ...(deviceId === undefined ? { $unset: { deviceId: "" } } : {}),
        }, { new: true, upsert: true, runValidators: true });
        return device;
    }
    static async deactivateDevice(params) {
        const { userId, token } = params;
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const device = await NotificationDevice.findOneAndUpdate({ userId, token }, { $set: { isActive: false, lastUsedAt: new Date() } }, { new: true });
        if (!device) {
            throw new Error("Notification device not found");
        }
        return device;
    }
    static async sendToUser(params) {
        const { userId, title, message, data } = params;
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        if (!(await User.exists({ _id: userId, isActive: true })))
            return { attempted: 0, successCount: 0, failureCount: 0, deactivatedCount: 0 };
        const devices = await NotificationDevice.find({ userId, isActive: true }).select("_id token");
        if (!devices.length) {
            return { attempted: 0, successCount: 0, failureCount: 0, deactivatedCount: 0 };
        }
        let successCount = 0, failureCount = 0, deactivatedCount = 0;
        // FCM limits multicast to 500 registration tokens; recheck ownership before each chunk.
        for (let i = 0; i < devices.length; i += 500) {
            const chunk = devices.slice(i, i + 500);
            const current = await NotificationDevice.find({
                _id: { $in: chunk.map((d) => d._id) },
                userId,
                isActive: true,
            }).select("_id token");
            if (!current.length)
                continue;
            try {
                const response = await firebaseMessaging.sendEachForMulticast({
                    tokens: current.map((d) => d.token),
                    notification: { title, body: message },
                    ...(data && { data }),
                });
                successCount += response.successCount;
                failureCount += response.failureCount;
                for (const [index, item] of response.responses.entries()) {
                    if (item.success ||
                        ![
                            "messaging/registration-token-not-registered",
                            "messaging/invalid-registration-token",
                        ].includes(item.error?.code ?? ""))
                        continue;
                    const device = current[index];
                    if (!device)
                        continue;
                    // A token may have been reassigned since send; never deactivate another user's registration.
                    try {
                        const result = await NotificationDevice.updateOne({ _id: device._id, userId, token: device.token, isActive: true }, { $set: { isActive: false, lastUsedAt: new Date() } });
                        deactivatedCount += result.modifiedCount;
                    }
                    catch {
                        console.error("[FCM] Invalid token cleanup failed");
                    }
                }
            }
            catch {
                // If a later batch fails, retain partial success; do not replay the already successful batch.
                failureCount += current.length;
            }
        }
        return { attempted: successCount + failureCount, successCount, failureCount, deactivatedCount };
    }
}
//# sourceMappingURL=notification-device.service.js.map