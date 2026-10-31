import { renderMail, type Mail } from "../email-layout";
import { SITE } from "../site";

/** The staff password reset email (sent by Better Auth from lib/auth.ts). Pure, so it is previewed and tested. */
export function passwordResetMail(name: string, url: string): Mail {
  return renderMail({
    subject: `Reset your ${SITE.shortName} password`,
    preheader: "Open the link within one hour to choose a new password.",
    status: { tone: "brand", label: "Password reset" },
    heading: "Reset your password",
    blocks: [
      { type: "p", text: `Hello ${name},` },
      { type: "p", text: `Someone asked to reset the password for your ${SITE.shortName} staff account. Open this link within **one hour** to choose a new password.` },
      { type: "button", label: "Choose a new password", href: url },
      { type: "p", text: "If you did not ask for this, ignore this email; your password stays the same.", muted: true },
    ],
    audience: "staff",
  });
}
