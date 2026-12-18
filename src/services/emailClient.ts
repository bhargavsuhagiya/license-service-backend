/**
 * Thin client for the SSI email service (ssi-email-server). We POST the signed license to its
 * /email/sdkLicense endpoint, which attaches it as license.lic and mails the client.
 * Mirrors tg-super-admin-backend/src/controllers/email/emailClient.ts (which calls the same service).
 */
const EMAIL_REQUEST_TIMEOUT_MS = 10000;

interface SdkLicenseEmailParams {
  to: string;
  userName: string;
  companyName?: string | null;
  /** The raw licenseString (itself Base64 JSON) — we Base64 it again for the file bytes. */
  licenseString: string;
  expiresAt?: string;
  subject?: string;
}

/** Send the license.lic email. Throws on failure; callers decide whether to swallow it. */
export async function sendSdkLicenseEmail(params: SdkLicenseEmailParams): Promise<void> {
  const base = process.env.EMAIL_SERVICE_BASE_URL;
  if (!base) throw new Error("EMAIL_SERVICE_BASE_URL is not configured");
  if (!params.to) throw new Error("sendSdkLicenseEmail: 'to' is required");

  // The file's raw bytes are the licenseString text; Graph wants those bytes Base64-encoded.
  const licenseBase64 = Buffer.from(params.licenseString, "utf8").toString("base64");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EMAIL_REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/email/sdkLicense`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        to: params.to,
        userName: params.userName,
        companyName: params.companyName ?? undefined,
        subject:
          params.subject ?? "Your TrustGrid SSI SDK Access Request Has Been Approved",
        licenseBase64,
        expiresAt: params.expiresAt,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`email service responded ${res.status}: ${body.slice(0, 200)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}
