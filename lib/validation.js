import { ALL_DAYS, DEFAULT_TIMEZONE, isValidTimezone, nextRunLabel, parseTimeInput } from "./time.js";

function toList(val, splitPattern) {
  if (Array.isArray(val)) return val.map((x) => String(x || "").trim()).filter(Boolean);
  return String(val || "").split(splitPattern).map((x) => x.trim()).filter(Boolean);
}

/**
 * Validates and normalizes newsletter job fields for creation or partial update.
 */
export function parseJobPayload(body, existing = null) {
  const pick = (key, fallback) => (body[key] !== undefined ? body[key] : fallback);

  const email = String(pick("email", existing?.email ?? "")).trim();
  const topic = String(pick("topic", existing?.topic ?? "")).trim();
  const notes = String(pick("notes", existing?.notes ?? "")).trim();
  const keywords = String(pick("keywords", existing?.keywords ?? "")).trim();
  const rawTimes = toList(pick("times", existing?.times ?? []), ",");
  const parsedTimes = rawTimes.map(parseTimeInput);
  const times = parsedTimes.every(Boolean) ? [...new Set(parsedTimes)].sort() : [];
  const sources = [...new Set(toList(pick("sources", existing?.sources ?? []), /\s+/))];
  const timezone = String(pick("timezone", existing?.timezone ?? DEFAULT_TIMEZONE)).trim();
  const daysRaw = pick("days", existing?.days ?? ALL_DAYS);
  const days = (Array.isArray(daysRaw) ? daysRaw : ALL_DAYS).filter((d) => ALL_DAYS.includes(d));
  const style = String(pick("style", existing?.style ?? "concise"));
  const maxItems = Number(pick("maxItems", existing?.maxItems ?? 8));
  const maxAgeHours = Number(pick("maxAgeHours", existing?.maxAgeHours ?? 48));
  const includeLinks = pick("includeLinks", existing?.includeLinks ?? true) !== false;
  const enabled = pick("enabled", existing?.enabled ?? true) !== false;

  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) return { error: "Enter one valid email address." };
  if (!topic) return { error: "Enter a newsletter topic." };
  if (!rawTimes.length || !times.length) {
    return { error: "Write times like 7:00 AM, 6:30 PM." };
  }
  if (!sources.length || sources.length > 20 || !sources.every((s) => /^https?:\/\//.test(s))) {
    return { error: "Provide 1 to 20 valid http:// or https:// feed links." };
  }
  if (!isValidTimezone(timezone)) return { error: "Select a valid timezone." };
  if (!days.length) return { error: "Select at least one day of the week." };
  if (!["brief", "concise", "deep"].includes(style)) return { error: "Invalid writing style." };
  if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 20) {
    return { error: "Max stories must be between 1 and 20." };
  }
  if (!Number.isInteger(maxAgeHours) || maxAgeHours < 6 || maxAgeHours > 168) {
    return { error: "Lookback window must be between 6 and 168 hours." };
  }

  return {
    data: {
      email,
      topic,
      notes,
      keywords,
      sources,
      times,
      timezone,
      days,
      style,
      maxItems,
      maxAgeHours,
      includeLinks,
      enabled,
    },
  };
}

/**
 * Strips large/internal sent array before returning job data to the UI.
 */
export function toPublicJob(job) {
  const { sent, ...rest } = job;
  return {
    ...rest,
    sentCount: Array.isArray(sent) ? sent.length : 0,
    nextRun: nextRunLabel(job.times, job.timezone, job.days, job.enabled),
  };
}
