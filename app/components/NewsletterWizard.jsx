"use client";
import { useState } from "react";
import { STARTER_PACKS } from "../../lib/presets.js";
import { ALL_DAYS, DEFAULT_TIMEZONE, TIMEZONES, formatTime12h, parseTimeInput } from "../../lib/time.js";
import { Icon } from "./Icons.jsx";
import PreviewFrame from "./PreviewFrame.jsx";

const STEPS = [
  { id: 1, title: "Topic & Pack" },
  { id: 2, title: "Sources" },
  { id: 3, title: "Style & Time" },
  { id: 4, title: "Preview & Save" },
];

const QUICK_TIMES = ["07:00", "12:00", "18:00", "21:00"];
const DAY_LABELS = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

function sourceShortLabel(url) {
  try {
    const u = new URL(url);
    const gh = u.pathname.match(/^\/[^/]+\/([^/]+)\/releases/);
    if (u.hostname.includes("github.com") && gh) return `github/${gh[1]}`;
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function buildInitial(initialJob) {
  if (initialJob) {
    return {
      packId: "custom",
      email: initialJob.email || "",
      topic: initialJob.topic || "",
      keywords: initialJob.keywords || "",
      notes: initialJob.notes || "",
      sources: initialJob.sources || [],
      times: initialJob.times || ["07:00"],
      timezone: initialJob.timezone || DEFAULT_TIMEZONE,
      days: initialJob.days || ALL_DAYS,
      style: initialJob.style || "concise",
      maxItems: initialJob.maxItems || 8,
      maxAgeHours: initialJob.maxAgeHours || 48,
      includeLinks: initialJob.includeLinks !== false,
      enabled: initialJob.enabled !== false,
    };
  }
  const starter = STARTER_PACKS[0];
  return {
    packId: starter.id,
    email: "",
    topic: starter.topic,
    keywords: starter.keywords,
    notes: starter.notes,
    sources: [...starter.sources],
    times: ["07:00", "18:00"],
    timezone: DEFAULT_TIMEZONE,
    days: [...ALL_DAYS],
    style: "concise",
    maxItems: 8,
    maxAgeHours: 48,
    includeLinks: true,
    enabled: true,
  };
}

export default function NewsletterWizard({ initialJob, system, onSaved, onCancel }) {
  const isEditing = Boolean(initialJob?.id);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(() => buildInitial(initialJob));
  const [feedInput, setFeedInput] = useState("");
  const [feedNotes, setFeedNotes] = useState({});
  const [bulkOpen, setBulkOpen] = useState(false);
  const [pickHour, setPickHour] = useState("9");
  const [pickMin, setPickMin] = useState("00");
  const [pickPeriod, setPickPeriod] = useState("AM");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);

  const patch = (updates) => setForm((f) => ({ ...f, ...updates }));

  const applyPack = (pack) => {
    setPreview(null);
    patch({
      packId: pack.id,
      topic: pack.topic,
      keywords: pack.keywords,
      notes: pack.notes,
      sources: [...pack.sources],
    });
  };

  async function addOrInspectFeed() {
    const raw = feedInput.trim();
    if (!raw) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/feeds/inspect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: raw }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not verify feed.");
      if (!form.sources.includes(data.feedUrl)) {
        patch({ sources: [...form.sources, data.feedUrl] });
      }
      setFeedNotes((prev) => ({ ...prev, [data.feedUrl]: data }));
      setFeedInput("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function removeSource(url) {
    patch({ sources: form.sources.filter((s) => s !== url) });
  }

  function toggleDay(day) {
    const next = form.days.includes(day)
      ? form.days.filter((d) => d !== day)
      : [...form.days, day];
    if (next.length) patch({ days: next });
  }

  function addCanonicalTime(canonical) {
    if (!canonical) return;
    if (!form.times.includes(canonical)) patch({ times: [...form.times, canonical].sort() });
  }

  function addTimeSlot() {
    addCanonicalTime(parseTimeInput(`${pickHour}:${pickMin} ${pickPeriod}`));
  }

  function removeTimeSlot(t) {
    if (form.times.length <= 1) return;
    patch({ times: form.times.filter((x) => x !== t) });
  }

  function detectTimezone() {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) patch({ timezone: tz });
  }

  async function runPreview(useAi) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, useAi, ignoreSent: true }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Preview failed.");
      setPreview(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function validateStep(targetStep) {
    setError("");
    if (targetStep > 1 && !form.topic.trim()) {
      setError("Enter a topic before continuing.");
      return false;
    }
    if (targetStep > 2 && !form.sources.length) {
      setError("Add at least one trusted feed before continuing.");
      return false;
    }
    if (targetStep > 3 && !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(form.email.trim())) {
      setError("Enter a valid recipient email address.");
      return false;
    }
    return true;
  }

  function goToStep(next) {
    if (next < step || validateStep(next)) setStep(next);
  }

  async function submit() {
    if (!validateStep(4)) return;
    setBusy(true);
    setError("");
    try {
      const endpoint = isEditing ? `/api/jobs/${initialJob.id}` : "/api/jobs";
      const method = isEditing ? "PATCH" : "POST";
      const r = await fetch(endpoint, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not save newsletter.");
      onSaved(data.message);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const timezoneOptions = TIMEZONES.some((z) => z.value === form.timezone)
    ? TIMEZONES
    : [{ value: form.timezone, label: `${form.timezone} (Detected)` }, ...TIMEZONES];

  return (
    <section className="card">
      <div className="job-card-head">
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
            {isEditing ? `Edit: ${initialJob.topic}` : "Build Your Personal Newsletter"}
          </h2>
          <p className="hint" style={{ margin: "4px 0 0" }}>
            Configure your topic, verify sources, pick your AM/PM schedule, and preview your real email.
          </p>
        </div>
        {onCancel && (
          <button type="button" className="btn ghost sm" onClick={onCancel}>Cancel</button>
        )}
      </div>

      <div className="stepper">
        {STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`step-btn ${step === s.id ? "active" : s.id < step ? "done" : ""}`}
            onClick={() => goToStep(s.id)}
          >
            <span className="step-num">{s.id < step ? <Icon name="check" size={13} /> : s.id}</span>
            <span className="step-label">{s.title}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="banner bad" role="alert">
          <span>{error}</span>
        </div>
      )}

      {step === 1 && (
        <div>
          {!isEditing && (
            <div className="field">
              <label>Choose a starter pack (or customize from scratch)</label>
              <div className="pack-grid">
                {STARTER_PACKS.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    className={`pack-card ${form.packId === pack.id ? "selected" : ""}`}
                    onClick={() => applyPack(pack)}
                  >
                    <div className="pack-head">
                      <span className="pack-title">{pack.name}</span>
                      <span className="pill">{pack.sources.length ? `${pack.sources.length} feeds` : pack.badge}</span>
                    </div>
                    <div className="pack-desc">{pack.description}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label htmlFor="topic">Newsletter Topic</label>
              <input
                id="topic"
                type="text"
                placeholder="e.g. AI coding tools"
                value={form.topic}
                onChange={(e) => patch({ topic: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="keywords">Filter Keywords (comma-separated)</label>
              <input
                id="keywords"
                type="text"
                placeholder="OpenCode, Claude Code, Cursor (leave empty for all)"
                value={form.keywords}
                onChange={(e) => patch({ keywords: e.target.value })}
              />
              <div className="hint">GitHub release feeds include all releases; news sites filter by these keywords.</div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="notes">What should the AI editor focus on?</label>
            <textarea
              id="notes"
              rows={3}
              placeholder="e.g. New versions, features, models and pricing changes. Explain simply."
              value={form.notes}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <div className="field">
            <label htmlFor="feed-url">Add an RSS/Atom feed or paste any website URL to auto-discover</label>
            <div className="row-inline">
              <input
                id="feed-url"
                type="url"
                placeholder="https://techcrunch.com or https://github.com/owner/repo/releases.atom"
                value={feedInput}
                onChange={(e) => setFeedInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addOrInspectFeed())}
              />
              <button type="button" className="btn" disabled={busy || !feedInput.trim()} onClick={addOrInspectFeed}>
                <Icon name="rss" size={14} /> {busy ? "Checking..." : "Discover & Add"}
              </button>
            </div>
            <div className="hint">We check the feed live and extract the latest story title right away (up to 20 feeds).</div>
          </div>

          <div className="feed-list">
            {!form.sources.length && <p className="hint">No feeds added yet. Add a link above or pick a starter pack in Step 1.</p>}
            {form.sources.map((src) => {
              const info = feedNotes[src];
              return (
                <div className="feed-item" key={src}>
                  <div className="feed-meta">
                    <div className="feed-url">
                      <span className="pill" style={{ marginRight: 8 }}>{sourceShortLabel(src)}</span>
                      {info ? info.title : src}
                    </div>
                    <div className="feed-info">
                      {info
                        ? `Verified · ${info.itemCount} items${info.latestTitle ? ` · Latest: "${info.latestTitle}"` : ""}`
                        : src}
                    </div>
                  </div>
                  <button type="button" className="btn ghost sm" onClick={() => removeSource(src)}>Remove</button>
                </div>
              );
            })}
          </div>

          <button type="button" className="btn ghost sm" onClick={() => setBulkOpen(!bulkOpen)}>
            {bulkOpen ? "Hide bulk editor" : "Bulk paste / edit URLs"}
          </button>

          {bulkOpen && (
            <div className="field" style={{ marginTop: 10 }}>
              <textarea
                rows={5}
                value={form.sources.join("\n")}
                onChange={(e) => patch({
                  sources: e.target.value.split(/\s+/).map((s) => s.trim()).filter(Boolean),
                })}
              />
              <div className="hint">One http:// or https:// feed link per line.</div>
            </div>
          )}
        </div>
      )}

      {step === 3 && (
        <div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="email">Send to Email</label>
              <input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => patch({ email: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="tz">Timezone</label>
              <div className="row-inline">
                <select id="tz" value={form.timezone} onChange={(e) => patch({ timezone: e.target.value })}>
                  {timezoneOptions.map((tz) => (
                    <option key={tz.value} value={tz.value}>{tz.label}</option>
                  ))}
                </select>
                <button type="button" className="btn secondary sm" onClick={detectTimezone}>Detect</button>
              </div>
            </div>
          </div>

          <div className="field">
            <label>AI Writing Style</label>
            <div className="grid-3">
              {[
                { id: "brief", title: "Quick Brief", desc: "2 crisp sentences + key facts. Fast scan." },
                { id: "concise", title: "Balanced Digest", desc: "3–4 plain-English sentences + takeaway." },
                { id: "deep", title: "Deep Dive", desc: "4–6 detailed sentences with full context." },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`style-card ${form.style === s.id ? "active" : ""}`}
                  onClick={() => patch({ style: s.id })}
                >
                  <strong>{s.title}</strong>
                  <span>{s.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid-3">
            <div className="field">
              <label htmlFor="maxItems">Max Stories</label>
              <select id="maxItems" value={form.maxItems} onChange={(e) => patch({ maxItems: Number(e.target.value) })}>
                {[5, 8, 12, 15, 20].map((n) => <option key={n} value={n}>{n} stories</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="maxAge">Lookback Window</label>
              <select id="maxAge" value={form.maxAgeHours} onChange={(e) => patch({ maxAgeHours: Number(e.target.value) })}>
                <option value={24}>Last 24 hours</option>
                <option value={48}>Last 48 hours</option>
                <option value={72}>Last 3 days</option>
                <option value={168}>Last 7 days</option>
              </select>
            </div>
            <div className="field">
              <label>Article Links</label>
              <button
                type="button"
                className={`chip ${form.includeLinks ? "active" : ""}`}
                onClick={() => patch({ includeLinks: !form.includeLinks })}
              >
                {form.includeLinks ? "✓ Include source links" : "Text only (no links)"}
              </button>
            </div>
          </div>

          <div className="field">
            <label>Delivery Days</label>
            <div className="chip-row" style={{ marginBottom: 8 }}>
              <button type="button" className="btn ghost sm" onClick={() => patch({ days: [...ALL_DAYS] })}>Every day</button>
              <button type="button" className="btn ghost sm" onClick={() => patch({ days: ["mon", "tue", "wed", "thu", "fri"] })}>Weekdays</button>
              <button type="button" className="btn ghost sm" onClick={() => patch({ days: ["sat", "sun"] })}>Weekends</button>
            </div>
            <div className="chip-row">
              {ALL_DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`chip ${form.days.includes(d) ? "active" : ""}`}
                  onClick={() => toggleDay(d)}
                >
                  {DAY_LABELS[d]}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Send Times (12-hour AM / PM)</label>
            <div className="chip-row" style={{ marginBottom: 10 }}>
              {form.times.map((t) => (
                <span key={t} className="chip active">
                  <Icon name="clock" size={13} />
                  {formatTime12h(t)}
                  {form.times.length > 1 && (
                    <button type="button" className="chip-x" onClick={() => removeTimeSlot(t)} aria-label={`Remove ${formatTime12h(t)}`}>×</button>
                  )}
                </span>
              ))}
            </div>
            <div className="row-inline" style={{ maxWidth: 370, marginBottom: 10 }}>
              <select aria-label="Hour" value={pickHour} onChange={(e) => setPickHour(e.target.value)}>
                {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((h) => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
              <select aria-label="Minute" value={pickMin} onChange={(e) => setPickMin(e.target.value)}>
                {Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0")).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <select aria-label="AM or PM" value={pickPeriod} onChange={(e) => setPickPeriod(e.target.value)}>
                <option value="AM">AM</option>
                <option value="PM">PM</option>
              </select>
              <button type="button" className="btn secondary sm" style={{ whiteSpace: "nowrap" }} onClick={addTimeSlot}>
                + Add time
              </button>
            </div>
            <div className="chip-row">
              <span className="hint" style={{ margin: 0 }}>Quick add:</span>
              {QUICK_TIMES.filter((q) => !form.times.includes(q)).map((q) => (
                <button key={q} type="button" className="btn ghost sm" onClick={() => addCanonicalTime(q)}>
                  + {formatTime12h(q)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 4 && (
        <div>
          <div className="grid-2" style={{ marginBottom: 14 }}>
            <div className="feed-item">
              <div className="feed-meta">
                <div className="feed-url">{form.topic || "Untitled"} → {form.email}</div>
                <div className="feed-info">
                  {form.sources.length} feeds · {form.style} style · up to {form.maxItems} stories
                </div>
              </div>
            </div>
            <div className="feed-item">
              <div className="feed-meta">
                <div className="feed-url">{form.times.map(formatTime12h).join(", ")} ({form.timezone})</div>
                <div className="feed-info">
                  Days: {form.days.length === 7 ? "Every day" : form.days.map((d) => DAY_LABELS[d]).join(", ")}
                </div>
              </div>
            </div>
          </div>

          <div className="chip-row">
            <button type="button" className="btn secondary" disabled={busy} onClick={() => runPreview(false)}>
              <Icon name="eye" size={14} /> {busy ? "Loading..." : "Quick Feed Preview"}
            </button>
            {system?.hasAi && (
              <button type="button" className="btn secondary" disabled={busy} onClick={() => runPreview(true)}>
                <Icon name="sparkles" size={14} /> {busy ? "Writing with AI..." : "Generate AI Email Preview"}
              </button>
            )}
          </div>

          <PreviewFrame preview={preview} />
        </div>
      )}

      <div className="wizard-foot">
        <div>
          {step > 1 && (
            <button type="button" className="btn ghost" onClick={() => setStep(step - 1)}>← Back</button>
          )}
        </div>
        <div className="chip-row">
          {step < 4 ? (
            <button type="button" className="btn" onClick={() => goToStep(step + 1)}>Continue →</button>
          ) : (
            <button type="button" className="btn" disabled={busy} onClick={submit}>
              <Icon name="check" size={15} /> {busy ? "Saving..." : isEditing ? "Save Changes" : "Save & Activate Newsletter"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
