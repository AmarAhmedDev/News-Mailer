import { sendNow } from "../../../../lib/run.js";
import { deleteJob, getJob, saveJob } from "../../../../lib/store.js";
import { latestSlot } from "../../../../lib/time.js";
import { parseJobPayload, toPublicJob } from "../../../../lib/validation.js";

export const maxDuration = 60;

export async function POST(_request, { params }) {
  try {
    return Response.json({ message: await sendNow((await params).id) });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  const { id } = await params;
  const existing = await getJob(id);
  if (!existing) return Response.json({ error: "Schedule not found." }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const parsed = parseJobPayload(body, existing);
  if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });

  const scheduleChanged =
    JSON.stringify(parsed.data.times) !== JSON.stringify(existing.times) ||
    parsed.data.timezone !== existing.timezone ||
    JSON.stringify(parsed.data.days) !== JSON.stringify(existing.days);
  const resumed = existing.enabled === false && parsed.data.enabled === true;

  const updated = {
    ...existing,
    ...parsed.data,
    sent: body.resetSent ? [] : existing.sent,
    lastSlot: scheduleChanged || resumed
      ? latestSlot(parsed.data.times, parsed.data.timezone, parsed.data.days)
      : existing.lastSlot,
    updatedAt: new Date().toISOString(),
  };

  await saveJob(updated);
  return Response.json({ message: "Schedule updated.", job: toPublicJob(updated) });
}

export async function DELETE(_request, { params }) {
  await deleteJob((await params).id);
  return Response.json({ message: "Deleted." });
}
