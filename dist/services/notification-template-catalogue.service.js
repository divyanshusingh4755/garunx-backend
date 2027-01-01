import { NotificationTemplate } from "../models/notification-template.model.js";
import { AUTH_NOTIFICATION_TEMPLATES } from "../template/auth-notification-templates.js";
import { BOOKING_NOTIFICATION_TEMPLATES } from "../template/booking-notifications.js";
import { COUPON_NOTIFICATION_TEMPLATES } from "../template/coupon-notification-tempalte.js";
import { FAMILY_RESEARCH_EMAIL_TEMPLATES } from "../template/family-research-email-templates.js";
import { FAMILY_TREE_NOTIFICATION_TEMPLATES } from "../template/family-tree-notification-template.js";
import { QUERY_NOTIFICATION_TEMPLATES } from "../template/query-notification-templates.js";
import { REVIEW_NOTIFICATION_TEMPLATES } from "../template/review-notification-templates.js";
import { WALLET_NOTIFICATION_TEMPLATES } from "../template/wallet-notification-templates.js";
import { PHASE6C_NOTIFICATION_TEMPLATES } from "../template/notification-templates.js";
import { isValidPreferenceModeForCategory } from "../constants/notification-policy.js";
export const templateCatalogue = Array.from(new Map([
    ...AUTH_NOTIFICATION_TEMPLATES,
    ...BOOKING_NOTIFICATION_TEMPLATES,
    ...COUPON_NOTIFICATION_TEMPLATES,
    ...FAMILY_RESEARCH_EMAIL_TEMPLATES,
    ...FAMILY_TREE_NOTIFICATION_TEMPLATES,
    ...QUERY_NOTIFICATION_TEMPLATES,
    ...REVIEW_NOTIFICATION_TEMPLATES,
    ...WALLET_NOTIFICATION_TEMPLATES,
    ...PHASE6C_NOTIFICATION_TEMPLATES,
].map((t) => [t.code, t])).values());
const variables = (values) => new Set(values.flatMap((v) => [...(v ?? "").matchAll(/{{\s*([^{}]+?)\s*}}/g)].map((m) => m[1].trim())));
const fields = [
    "title",
    "message",
    "emailSubject",
    "emailBody",
    "pushTitle",
    "pushMessage",
];
export async function auditNotificationTemplates() {
    const actual = await NotificationTemplate.find({
        code: { $in: templateCatalogue.map((t) => t.code) },
    }).lean();
    const issues = [];
    for (const expected of templateCatalogue) {
        const entry = actual.find((t) => t.code === expected.code);
        if (!entry) {
            issues.push({ code: expected.code, issue: "MISSING" });
            continue;
        }
        if (!entry.isActive)
            issues.push({ code: expected.code, issue: "INACTIVE" });
        if (!isValidPreferenceModeForCategory(entry.category, entry.preferenceMode) ||
            entry.category !== expected.category ||
            entry.type !== expected.type ||
            entry.preferenceMode !== expected.preferenceMode)
            issues.push({ code: expected.code, issue: "POLICY_MISMATCH" });
        const known = variables(fields.map((f) => expected[f]));
        const unknown = [...variables(fields.map((f) => entry[f]))].filter((v) => !known.has(v));
        if (unknown.length)
            issues.push({ code: expected.code, issue: "UNKNOWN_VARIABLE", variables: unknown });
        for (const f of fields)
            if (expected[f] && !entry[f]?.trim())
                issues.push({ code: expected.code, issue: "MISSING_FIELD", field: f });
    }
    return { expected: templateCatalogue.length, configured: actual.length, issues };
}
export async function seedMissingNotificationTemplates() {
    // Never overwrite custom content, preferences or deliberately disabled templates.
    for (const template of templateCatalogue) {
        await NotificationTemplate.updateOne({ code: template.code }, { $setOnInsert: template }, { upsert: true, runValidators: true });
    }
    return auditNotificationTemplates();
}
//# sourceMappingURL=notification-template-catalogue.service.js.map