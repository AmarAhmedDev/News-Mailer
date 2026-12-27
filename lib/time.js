export const DEFAULT_TIMEZONE = "Africa/Addis_Ababa";
export const ALL_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const TIMEZONES = [
  { value: "Africa/Addis_Ababa", label: "Ethiopia (Africa/Addis_Ababa, UTC+3)" },
  { value: "UTC", label: "UTC (Coordinated Universal Time)" },
  { value: "Europe/London", label: "London (Europe/London)" },
  { value: "Europe/Berlin", label: "Berlin / Paris (Europe/Berlin)" },
  { value: "Asia/Dubai", label: "Dubai (Asia/Dubai, UTC+4)" },
  { value: "Asia/Riyadh", label: "Riyadh (Asia/Riyadh, UTC+3)" },
  { value: "Asia/Kolkata", label: "India (Asia/Kolkata, UTC+5:30)" },
  { value: "Asia/Singapore", label: "Singapore (Asia/Singapore, UTC+8)" },
  { value: "Asia/Tokyo", label: "Tokyo (Asia/Tokyo, UTC+9)" },
  { value: "America/New_York", label: "US Eastern (America/New_York)" },
  { value: "America/Chicago", label: "US Central (America/Chicago)" },
  { value: "America/Los_Angeles", label: "US Pacific (America/Los_Angeles)" },
  { value: "Australia/Sydney", label: "Sydney (Australia/Sydney)" },
];

/**
 * Checks whether an IANA timezone identifier is supported by Intl.
 */
export function isValidTimezone(tz) {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns { date: "YYYY-MM-DD", time: "HH:MM", weekday: "mon".."sun", timezone }
 * for the given IANA timezone (defaults to Ethiopia UTC+3).
 */
export function now(timezone = DEFAULT_TIMEZONE, at = new Date(Date.now())) {
  const tz = isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(at);

  const get = (type) => parts.find((p) => p.type === type)?.value || "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hour}:${get("minute")}`,
    weekday: get("weekday").toLowerCase().slice(0, 3),
    timezone: tz,
  };
}

/**
 * Returns the latest scheduled slot ("YYYY-MM-DD HH:MM") due today in `timezone`,
 * or null if no time has elapsed yet today or today is excluded by `days`.
 */
export function latestSlot(times, timezone = DEFAULT_TIMEZONE, days = ALL_DAYS) {
  const activeDays = Array.isArray(days) && days.length ? days : ALL_DAYS;
  const current = now(timezone);
  if (!activeDays.includes(current.weekday)) return null;
  const past = (times || []).filter((t) => t <= current.time).sort();
  return past.length ? `${current.date} ${past.at(-1)}` : null;
}

/**
 * Formats a 24-hour "HH:MM" string as 12-hour "h:MM AM/PM".
 */
export function formatTime12h(hhmm) {
  const match = String(hhmm || "").trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return String(hhmm || "");
  const h24 = Number(match[1]);
  const min = match[2];
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${min} ${period}`;
}

/**
 * Parses either 24-hour ("18:30") or 12-hour ("6:30 PM") input into canonical "HH:MM".
 */
export function parseTimeInput(raw) {
  const text = String(raw || "").trim();
  const m12 = text.match(/^(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const period = m12[3].toUpperCase();
    if (period === "AM" && h === 12) h = 0;
    else if (period === "PM" && h !== 12) h += 12;
    return `${String(h).padStart(2, "0")}:${m12[2]}`;
  }
  const m24 = text.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (m24) return `${m24[1].padStart(2, "0")}:${m24[2]}`;
  return null;
}

/**
 * Returns a human-readable label for the next upcoming send window in 12-hour AM/PM format.
 */
export function nextRunLabel(times, timezone = DEFAULT_TIMEZONE, days = ALL_DAYS, enabled = true) {
  if (!enabled) return "Paused";
  const sortedTimes = [...new Set(times || [])].sort();
  if (!sortedTimes.length) return "No times set";
  const activeDays = Array.isArray(days) && days.length ? days : ALL_DAYS;
  const current = now(timezone);

  for (let offset = 0; offset < 8; offset++) {
    const probe = new Date(Date.now() + offset * 86400e3);
    const info = now(timezone, probe);
    if (!activeDays.includes(info.weekday)) continue;
    const candidate = offset === 0
      ? sortedTimes.find((t) => t > current.time)
      : sortedTimes[0];
    if (!candidate) continue;
    const dayLabel = offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : info.weekday.toUpperCase();
    return `${dayLabel} at ${formatTime12h(candidate)}`;
  }
  return "No active days";
}
