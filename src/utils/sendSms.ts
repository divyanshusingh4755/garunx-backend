// Twilio Programmable Messaging. Configure an India-capable, approved sender.
export function normalizeIndianPhone(value: string): string {
  const match = /^(?:\+91|91)?([6-9]\d{9})$/.exec(value.trim());
  if (!match) throw new Error("Enter valid Indian Phone Number");
  return match[1]!;
}

export function phoneAliases(value: string): string[] {
  const phone = normalizeIndianPhone(value);
  return [phone, `+91${phone}`, `91${phone}`];
}

export class SmsDeliveryError extends Error {
  readonly statusCode = 503;
  constructor() {
    super("SMS delivery is temporarily unavailable. Please try again.");
  }
}

export async function sendRegistrationSms(phone: string, otp: string): Promise<void> {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID, SMS_OTP_TEMPLATE } =
    process.env;
  if (
    !TWILIO_ACCOUNT_SID ||
    !/^AC[a-f0-9]{32}$/i.test(TWILIO_ACCOUNT_SID) ||
    !TWILIO_AUTH_TOKEN ||
    !TWILIO_MESSAGING_SERVICE_SID ||
    !SMS_OTP_TEMPLATE?.includes("{otp}")
  )
    throw new SmsDeliveryError();
  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: `+91${normalizeIndianPhone(phone)}`,
          MessagingServiceSid: TWILIO_MESSAGING_SERVICE_SID,
          Body: SMS_OTP_TEMPLATE.replace(/\{otp\}/g, otp),
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok) throw new SmsDeliveryError();
    const result = (await response.json()) as { sid?: string; status?: string };
    if (!result.sid || ["failed", "undelivered", "canceled"].includes(result.status ?? ""))
      throw new SmsDeliveryError();
  } catch {
    throw new SmsDeliveryError();
  }
}
