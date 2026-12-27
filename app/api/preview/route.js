import { fetchNews } from "../../../lib/news.js";
import { getJob } from "../../../lib/store.js";
import { DEFAULT_TIMEZONE, isValidTimezone } from "../../../lib/time.js";
import { writeEmail } from "../../../lib/writer.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  let draft;

  if (body.jobId) {
    draft = await getJob(body.jobId);
    if (!draft) return Response.json({ error: "Schedule not found." }, { status: 404 });
  } else {
    const sources = Array.isArray(body.sources)
      ? body.sources.map((s) => String(s || "").trim()).filter(Boolean)
      : String(body.sources || "").split(/\s+/).filter(Boolean);
    if (!sources.length || !sources.every((s) => /^https?:\/\//.test(s))) {
      return Response.json({ error: "Add at least one valid RSS/Atom feed URL to preview." }, { status: 400 });
    }
    draft = {
      topic: String(body.topic || "My News").trim() || "My News",
      notes: String(body.notes || "").trim(),
      keywords: String(body.keywords || "").trim(),
      sources: sources.slice(0, 20),
      timezone: isValidTimezone(body.timezone) ? body.timezone : DEFAULT_TIMEZONE,
      style: ["brief", "concise", "deep"].includes(body.style) ? body.style : "concise",
      maxItems: Math.min(20, Math.max(1, Number(body.maxItems) || 8)),
      maxAgeHours: Math.min(168, Math.max(6, Number(body.maxAgeHours) || 48)),
      includeLinks: body.includeLinks !== false,
      sent: [],
    };
  }

  const { items, errors, stats } = await fetchNews(draft, { ignoreSent: body.ignoreSent !== false });
  if (!items.length) {
    return Response.json({
      subject: `${draft.topic} — No matching stories`,
      text: "",
      html: "",
      usedAi: false,
      items: [],
      errors,
      stats,
    });
  }

  const digest = await writeEmail(draft, items, { useAi: body.useAi !== false });
  return Response.json({
    ...digest,
    items: items.map(({ title, source, link, date }) => ({ title, source, link, date })),
    errors,
    stats,
  });
}
