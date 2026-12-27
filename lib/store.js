// Upstash Redis when configured (Vercel), otherwise a local data.json file.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ALL_DAYS, DEFAULT_TIMEZONE, isValidTimezone } from "./time.js";

const DATA_FILE = path.join(process.cwd(), "data.json");

const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const storageMode = () => (url() && token() ? "redis" : "local");

/**
 * Normalizes stored job objects so older records work seamlessly with new fields.
 */
export function normalizeJob(raw) {
  if (!raw || typeof raw !== "object") return null;
  const days = Array.isArray(raw.days) && raw.days.length
    ? raw.days.filter((d) => ALL_DAYS.includes(d))
    : ALL_DAYS;
  return {
    id: raw.id,
    email: raw.email || "",
    topic: raw.topic || "News",
    notes: raw.notes || "",
    keywords: raw.keywords || "",
    sources: Array.isArray(raw.sources) ? raw.sources : [],
    times: Array.isArray(raw.times) ? raw.times : ["07:00"],
    timezone: isValidTimezone(raw.timezone) ? raw.timezone : DEFAULT_TIMEZONE,
    days: days.length ? days : ALL_DAYS,
    enabled: raw.enabled !== false,
    style: ["brief", "concise", "deep"].includes(raw.style) ? raw.style : "concise",
    maxItems: Number.isFinite(Number(raw.maxItems)) ? Math.min(20, Math.max(1, Number(raw.maxItems))) : 8,
    maxAgeHours: Number.isFinite(Number(raw.maxAgeHours)) ? Math.min(168, Math.max(6, Number(raw.maxAgeHours))) : 48,
    includeLinks: raw.includeLinks !== false,
    sent: Array.isArray(raw.sent) ? raw.sent : [],
    lastSlot: raw.lastSlot ?? null,
    history: Array.isArray(raw.history) ? raw.history.slice(0, 20) : [],
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

async function redis(...command) {
  const r = await fetch(url(), {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  if (!r.ok) throw new Error(`Database error ${r.status}`);
  return (await r.json()).result;
}

async function readLocal() {
  try {
    return JSON.parse(await readFile(DATA_FILE, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return {};
    throw e;
  }
}

let writeQueue = Promise.resolve();
function mutateLocal(fn) {
  const run = writeQueue.then(async () => {
    const data = await readLocal();
    const next = await fn(data);
    await writeFile(DATA_FILE, JSON.stringify(next, null, 2));
    return next;
  });
  writeQueue = run.catch(() => {});
  return run;
}

export async function allJobs() {
  if (storageMode() === "redis") {
    const values = (await redis("HVALS", "jobs")) || [];
    return values.map((v) => normalizeJob(JSON.parse(v))).filter(Boolean);
  }
  return Object.values(await readLocal()).map(normalizeJob).filter(Boolean);
}

export async function getJob(id) {
  if (storageMode() === "redis") {
    const val = await redis("HGET", "jobs", id);
    return val ? normalizeJob(JSON.parse(val)) : null;
  }
  const data = await readLocal();
  return data[id] ? normalizeJob(data[id]) : null;
}

export async function saveJob(job) {
  const normalized = normalizeJob(job);
  if (storageMode() === "redis") {
    return redis("HSET", "jobs", normalized.id, JSON.stringify(normalized));
  }
  await mutateLocal((data) => {
    data[normalized.id] = normalized;
    return data;
  });
}

export async function deleteJob(id) {
  if (storageMode() === "redis") {
    return redis("HDEL", "jobs", id);
  }
  await mutateLocal((data) => {
    delete data[id];
    return data;
  });
}

const held = (globalThis.__locks ??= new Set());

export async function lock(id) {
  if (storageMode() === "redis") {
    return (await redis("SET", `lock:${id}`, "1", "NX", "EX", 120)) === "OK";
  }
  if (held.has(id)) return false;
  held.add(id);
  return true;
}

export async function unlock(id) {
  if (storageMode() === "redis") return redis("DEL", `lock:${id}`);
  held.delete(id);
}
