import { defaultHomepage } from "../config/homepage-content.js";
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const safeUrl = (value) => {
    if (!value)
        return true;
    if (/\s|[\\\u0000-\u001f\u007f]/.test(value))
        return false;
    if (value.startsWith("#"))
        return /^#[a-zA-Z0-9_-]+$/.test(value);
    if (value.startsWith("/"))
        return !value.startsWith("//");
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password;
    }
    catch {
        return false;
    }
};
// These four design-only fields were added after v1. Preserve the existing DB
// content and supply defaults for new fields without overwriting user edits.
const newFields = new Set([
    "content.package.benefit",
    "content.package.contactEyebrow",
    "content.package.fields.firstName",
    "content.package.fields.lastName",
]);
// Rebuild the content from a strict template. No arbitrary document keys, HTML or
// Mongo operators are accepted. Array order defines display order.
function validateValue(template, value, path) {
    if (value === undefined && newFields.has(path))
        return template;
    if (typeof template === "string") {
        if (typeof value !== "string" || value.length > 4000)
            throw new Error(path + " must be a string (max 4000 characters)");
        const result = value.trim();
        if (/\.(href|\w*[Uu]rl)$/.test(path) && !safeUrl(result))
            throw new Error(path + " must be a safe HTTPS, relative or anchor URL");
        return result;
    }
    if (typeof template === "number") {
        if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 5)
            throw new Error(path + " must be an integer from 0 to 5");
        return value;
    }
    if (Array.isArray(template)) {
        if (!Array.isArray(value) || value.length > 40)
            throw new Error(path + " must be an array of at most 40 items");
        const itemTemplate = template[0] ?? { label: "", href: "" };
        return value.map((item, index) => validateValue(itemTemplate, item, path + "." + index));
    }
    if (isRecord(template)) {
        if (!isRecord(value))
            throw new Error(path + " must be an object");
        if (Object.keys(value).some((key) => !Object.prototype.hasOwnProperty.call(template, key)))
            throw new Error(path + " contains an unsupported field");
        return Object.fromEntries(Object.entries(template).map(([key, child]) => [
            key,
            validateValue(child, value[key], path + "." + key),
        ]));
    }
    throw new Error("Unsupported homepage field");
}
export function validateHomepage(value) {
    const validated = validateValue(defaultHomepage, value, "content");
    if (Buffer.byteLength(JSON.stringify(validated), "utf8") > 90000)
        throw new Error("Homepage content exceeds 90 KB");
    return validated;
}
export function withHomepageAdditions(content) {
    return {
        ...content,
        package: {
            ...content.package,
            benefit: content.package.benefit ?? defaultHomepage.package.benefit,
            contactEyebrow: content.package.contactEyebrow ?? defaultHomepage.package.contactEyebrow,
            fields: {
                ...content.package.fields,
                firstName: content.package.fields.firstName ?? defaultHomepage.package.fields.firstName,
                lastName: content.package.fields.lastName ?? defaultHomepage.package.fields.lastName,
            },
        },
    };
}
//# sourceMappingURL=homepage-validation.js.map