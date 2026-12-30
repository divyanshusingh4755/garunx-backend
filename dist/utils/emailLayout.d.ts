export declare function escapeHtml(value: string): string;
export interface BrandedEmail {
    title: string;
    paragraphs: string[];
    code?: string;
}
export declare function renderEmail(input: BrandedEmail): {
    html: string;
    text: string;
};
//# sourceMappingURL=emailLayout.d.ts.map