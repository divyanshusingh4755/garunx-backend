export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

export interface BrandedEmail {
  title: string;
  paragraphs: string[];
  code?: string;
}

export function renderEmail(input: BrandedEmail): { html: string; text: string } {
  const { title, paragraphs, code } = input;
  const body = paragraphs
    .map((p) => '<p style="margin:0 0 16px;line-height:1.6">' + escapeHtml(p) + "</p>")
    .join("");
  const codeBlock = code
    ? '<p style="background:#edf6fc;color:#123552;padding:16px;text-align:center;font-size:28px;font-weight:bold;letter-spacing:5px">' +
      escapeHtml(code) +
      "</p>"
    : "";
  return {
    html:
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f3f6fa;font-family:Arial,sans-serif;color:#24344a"><table role="presentation" width="100%" cellspacing="0" cellpadding="16"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="24" style="max-width:600px;background:#fff;border-radius:12px"><tr><td style="background:#1089cb;color:white;font-size:24px;font-weight:bold">GarunX</td></tr><tr><td><h1 style="font-size:22px;margin:0 0 20px">' +
      escapeHtml(title) +
      "</h1>" +
      codeBlock +
      body +
      '</td></tr><tr><td style="border-top:1px solid #e0e5f2;font-size:12px;color:#64748b">GarunX · Automated email</td></tr></table></td></tr></table></body></html>',
    text: [title, ...(code ? [code] : []), ...paragraphs, "GarunX · Automated email"].join("\n\n"),
  };
}
