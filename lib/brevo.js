export async function sendEmail(to, payload, legacyText) {
  const { BREVO_API_KEY, SENDER_EMAIL, SENDER_NAME } = process.env;
  if (!BREVO_API_KEY || !SENDER_EMAIL) throw new Error("Set BREVO_API_KEY and SENDER_EMAIL first.");

  const email = typeof payload === "string"
    ? { subject: payload, text: legacyText, html: null }
    : payload;

  const body = {
    sender: { email: SENDER_EMAIL, name: SENDER_NAME || "My News AI" },
    to: [{ email: to }],
    subject: email.subject,
    textContent: email.text,
  };
  if (email.html) body.htmlContent = email.html;

  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { "api-key": BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Brevo error ${r.status}: ${(await r.text()).slice(0, 300)}`);
}
