export type AuthEmailKind = "password-reset" | "magic-link" | "verify-email";

export interface SendAuthEmailInput {
  kind: AuthEmailKind;
  to: string;
  actionUrl: string;
  recipientName?: string | null;
}

export interface SendAuthEmailResult {
  delivered: boolean;
  devFallback: boolean;
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

export function isAuthEmailAvailable(): boolean {
  return isEmailDeliveryConfigured() || process.env.NODE_ENV !== "production";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildEmailContent(input: SendAuthEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const safeName = input.recipientName?.trim()
    ? escapeHtml(input.recipientName.trim())
    : "there";
  const safeUrl = escapeHtml(input.actionUrl);

  const meta =
    input.kind === "password-reset"
      ? {
          subject: "Reset your ResumeForge password",
          heading: "Reset your password",
          intro:
            "We received a request to reset the password for your ResumeForge account. This link expires in 1 hour.",
          cta: "Reset Password",
          outro: "If you did not request a password reset, you can safely ignore this email.",
        }
      : input.kind === "magic-link"
        ? {
            subject: "Your ResumeForge sign-in link",
            heading: "Sign in to ResumeForge",
            intro:
              "Use this single-use link to sign in to your ResumeForge workspace. It expires in 5 minutes.",
            cta: "Sign In",
            outro: "If you did not try to sign in, you can safely ignore this email.",
          }
        : {
            subject: "Verify your ResumeForge email",
            heading: "Verify your email address",
            intro: "Confirm your email address for your ResumeForge account.",
            cta: "Verify Email",
            outro: "If you did not create a ResumeForge account, you can safely ignore this email.",
          };

  const text = [
    `Hi ${input.recipientName?.trim() || "there"},`,
    "",
    meta.intro,
    "",
    `${meta.cta}: ${input.actionUrl}`,
    "",
    meta.outro,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#121010;color:#f4eee7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#1b1716;border:1px solid #3a322f;border-radius:10px;padding:28px;">
      <tr>
        <td>
          <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#f7bd3f;margin-bottom:12px;">ResumeForge</div>
          <h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:#f4eee7;">${escapeHtml(meta.heading)}</h1>
          <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#d0c5b9;">Hi ${safeName},</p>
          <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#d0c5b9;">${escapeHtml(meta.intro)}</p>
          <p style="margin:0 0 24px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background-color:#f7bd3f;color:#2a1c00;font-weight:700;font-size:14px;text-decoration:none;border-radius:6px;">${escapeHtml(meta.cta)}</a>
          </p>
          <p style="margin:0 0 12px 0;font-size:12px;line-height:1.5;color:#9e9287;word-break:break-all;">Or open this link: ${safeUrl}</p>
          <p style="margin:0;font-size:13px;line-height:1.5;color:#9e9287;">${escapeHtml(meta.outro)}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: meta.subject, html, text };
}

export async function sendAuthEmail(input: SendAuthEmailInput): Promise<SendAuthEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const content = buildEmailContent(input);

  if (apiKey && from) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: content.subject,
        html: content.html,
        text: content.text,
      }),
    });

    if (!response.ok) {
      throw new Error(`Email delivery failed with status ${response.status}`);
    }

    return { delivered: true, devFallback: false };
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(
      `[Auth Email Dev Fallback] kind=${input.kind} to=${input.to} url=${input.actionUrl}`
    );
    return { delivered: false, devFallback: true };
  }

  console.warn("[Auth Email] RESEND_API_KEY / EMAIL_FROM not configured; skipping email send.");
  return { delivered: false, devFallback: false };
}
