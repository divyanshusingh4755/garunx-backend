import "dotenv/config";
import { EmailService } from "../utils/sendEmail.js";
async function main() {
    await EmailService.verify();
    console.log("SMTP connection and authentication verified.");
    if (process.argv.includes("--send")) {
        const recipient = process.env.EMAIL_TEST_TO;
        if (!recipient)
            throw new Error("Set EMAIL_TEST_TO to a mailbox you control");
        await EmailService.sendExternalEmail(recipient, "GarunX – Email infrastructure test", {
            title: "Email infrastructure test",
            paragraphs: [
                "GarunX SMTP accepted this test message.",
                "This is a test only. No account changes have been made.",
            ],
        });
        console.log("SMTP accepted test email. Check the recipient inbox and spam folder.");
    }
}
main().catch(() => {
    console.error("Email check failed. Confirm the SMTP settings, provider access and test recipient.");
    process.exitCode = 1;
});
//# sourceMappingURL=email-check.js.map