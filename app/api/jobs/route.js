import { allJobs, saveJob, storageMode } from "../../../lib/store.js";
import { latestSlot } from "../../../lib/time.js";
import { parseJobPayload, toPublicJob } from "../../../lib/validation.js";
import { activeAiProvider, hasAnyAiKey } from "../../../lib/writer.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const jobs = await allJobs();
  return Response.json({
    jobs: jobs.map(toPublicJob),
    system: {
      hasAi: hasAnyAiKey(),
      aiProvider: activeAiProvider(),
      hasBrevo: Boolean(process.env.BREVO_API_KEY && process.env.SENDER_EMAIL),
      storage: storageMode(),
      model: process.env.CLAUDE_MODEL || process.env.GEMINI_MODEL || process.env.GROQ_MODEL || process.env.OPENAI_MODEL || "auto",
    },
  });
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const parsed = parseJobPayload(body);
  if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });

  const nowIso = new Date().toISOString();
  const job = {
    id: crypto.randomUUID(),
    ...parsed.data,
    sent: [],
    history: [],
    lastSlot: latestSlot(parsed.data.times, parsed.data.timezone, parsed.data.days),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await saveJob(job);
  return Response.json({ message: "Newsletter saved and scheduled.", job: toPublicJob(job) });
}
