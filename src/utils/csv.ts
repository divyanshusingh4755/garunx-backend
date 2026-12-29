/**
 * Escape CSV cells and mitigate spreadsheet formula injection.
 */
export const escapeCsv = (value: unknown): string => {
    if (value === null || value === undefined) {
        return "";
    }

    if (typeof value === "number" && Number.isFinite(value)) {
        return String(value);
    }

    let text =
        value instanceof Date
            ? value.toISOString()
            : String(value);

    const dangerousPrefix =
        /^(?:[\t\r\n]|[\s\u0000-\u001F\u007F\uFEFF]*[=+\-@＝＋－＠])/u;

    if (dangerousPrefix.test(text)) {
        text = `'${text}`;
    }

    return `"${text.replace(/"/g, '""')}"`;
};