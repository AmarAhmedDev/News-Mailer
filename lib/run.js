import { allJobs, getJob, saveJob, lock, unlock } from "./store.js";
import { fetchNews } from "./news.js";
import { writeEmail } from "./writer.js";
import { sendEmail } from "./brevo.js";
import { latestSlot } from "./time.js";

function appendHistory(job, entry) {
  const history = [entry, ...(job.history || [])].slice(0, 20);
  job.history = history;
}

async function deliver(job) {
  const started = Date.now();
  const { items, errors } = await fetchNews(job);
  if (errors.length) console.error("Sources failed:", errors);

  if (!items.length) {
    const status = errors.length ? "error" : "empty";
    const summary = errors.length ? `Could not read: ${errors.join("; ")}` : "No new stories found.";
    appendHistory(job, {
      at: new Date().toISOString(),
      status,
      count: 0,
      summary,
      durationMs: Date.now() - started,
      errors: errors.slice(0, 5),
    });
    if (errors.length) throw new Error(summary);
    return "No new news, so no email was sent.";
  }

  const digest = await writeEmail(job, items);
  await sendEmail(job.email, digest);

  job.sent = [...(job.sent || []), ...items.map((n) => n.key)].slice(-500);
  const message = digest.aiError
    ? `Sent ${items.length} stories to ${job.email} (AI fallback: ${digest.aiError}).`
    : `Sent ${items.length} stories to ${job.email}.`;
  appendHistory(job, {
    at: new Date().toISOString(),
    status: "sent",
    count: items.length,
    subject: digest.subject,
    summary: message,
    usedAi: digest.usedAi,
    aiError: digest.aiError || undefined,
    durationMs: Date.now() - started,
    errors: errors.slice(0, 5),
  });
  return message;
}

export async function sendNow(id) {
  if (!(await lock(id))) return "Already sending. Try again shortly.";
  try {
    const job = await getJob(id);
    if (!job) return "Schedule not found.";
    let message;
    try {
      message = await deliver(job);
    } finally {
      await saveJob(job);
    }
    return message;
  } finally {
    await unlock(id);
  }
}

export async function tick() {
  const started = Date.now();
  const results = [];

  for (const jobSummary of await allJobs()) {
    if (jobSummary.enabled === false) continue;
    const slot = latestSlot(jobSummary.times, jobSummary.timezone, jobSummary.days);
    if (!slot || slot === jobSummary.lastSlot) continue;
    if (results.length > 0 && Date.now() - started > 42000) break;
    if (!(await lock(jobSummary.id))) continue;

    try {
      const job = await getJob(jobSummary.id);
      if (!job || job.enabled === false || job.lastSlot === slot) continue;
      const message = await deliver(job);
      job.lastSlot = slot;
      await saveJob(job);
      results.push(`${job.topic}: ${message}`);
    } catch (e) {
      console.error("Will retry:", e.message);
      const job = await getJob(jobSummary.id);
      if (job) {
        appendHistory(job, {
          at: new Date().toISOString(),
          status: "error",
          count: 0,
          summary: e.message,
          durationMs: Date.now() - started,
        });
        await saveJob(job);
      }
    } finally {
      await unlock(jobSummary.id);
    }
  }
  return results.length ? results.join(" | ") : "Nothing sent.";
}
