"use client";
import { useEffect, useState } from "react";
import { formatTime12h } from "../lib/time.js";
import { BrandLogo, Icon } from "./components/Icons.jsx";
import NewsletterWizard from "./components/NewsletterWizard.jsx";
import PreviewFrame from "./components/PreviewFrame.jsx";

function sourceTag(url) {
  try {
    const u = new URL(url);
    const gh = u.pathname.match(/^\/[^/]+\/([^/]+)\/releases/);
    if (u.hostname.includes("github.com") && gh) return gh[1];
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function daysLabel(days = []) {
  if (days.length === 7) return "Every day";
  if (days.length === 5 && !days.includes("sat") && !days.includes("sun")) return "Weekdays";
  if (days.length === 2 && days.includes("sat") && days.includes("sun")) return "Weekends";
  return days.map((d) => d.charAt(0).toUpperCase() + d.slice(1)).join(", ");
}

function relativeTime(iso) {
  const diffMin = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (Number.isNaN(diffMin)) return "";
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.round(diffMin / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export default function Home() {
  const [jobs, setJobs] = useState([]);
  const [system, setSystem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [banner, setBanner] = useState(null);
  const [wizardMode, setWizardMode] = useState(null);
  const [openHistory, setOpenHistory] = useState({});
  const [modalPreview, setModalPreview] = useState(null);
  const [theme, setTheme] = useState("dark");

  useEffect(() => {
    const saved = localStorage.getItem("news-ai-theme");
    const initial = saved || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("news-ai-theme", next);
    document.documentElement.setAttribute("data-theme", next);
  }

  async function load(autoOpenWizard = false) {
    try {
      const r = await fetch("/api/jobs");
      if (!r.ok) throw new Error("Could not load schedules.");
      const data = await r.json();
      setJobs(data.jobs || []);
      setSystem(data.system || null);
      if (autoOpenWizard && !(data.jobs || []).length) {
        setWizardMode({ type: "create" });
      }
    } catch (e) {
      setBanner({ kind: "bad", text: e.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(true); }, []);

  async function sendNow(job) {
    setBusyId(job.id);
    setBanner({ kind: "info", text: `Fetching news and sending "${job.topic}"...` });
    try {
      const r = await fetch(`/api/jobs/${job.id}`, { method: "POST" });
      const data = await r.json();
      setBanner({ kind: r.ok ? "ok" : "bad", text: data.error || data.message });
      await load();
    } catch {
      setBanner({ kind: "bad", text: "Send failed. Check server logs." });
    } finally {
      setBusyId(null);
    }
  }

  async function toggleEnabled(job) {
    setBusyId(job.id);
    try {
      const r = await fetch(`/api/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: !job.enabled }),
      });
      const data = await r.json();
      setBanner({ kind: r.ok ? "ok" : "bad", text: data.error || (job.enabled ? "Newsletter paused." : "Newsletter resumed.") });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function previewJob(job) {
    setBusyId(job.id);
    setBanner({ kind: "info", text: `Building live preview for "${job.topic}"...` });
    try {
      const r = await fetch("/api/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: job.id, useAi: Boolean(system?.hasAi), ignoreSent: true }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Preview failed.");
      setBanner(null);
      setModalPreview({ topic: job.topic, data });
    } catch (e) {
      setBanner({ kind: "bad", text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  async function resetSentCache(job) {
    setBusyId(job.id);
    try {
      const r = await fetch(`/api/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ resetSent: true }),
      });
      const data = await r.json();
      setBanner({ kind: r.ok ? "ok" : "bad", text: r.ok ? "Cleared sent story history for this newsletter." : data.error });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function removeJob(job) {
    if (!confirm(`Delete "${job.topic}"?`)) return;
    setBusyId(job.id);
    try {
      const r = await fetch(`/api/jobs/${job.id}`, { method: "DELETE" });
      const data = await r.json();
      setBanner({ kind: r.ok ? "ok" : "bad", text: data.error || data.message });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = jobs.filter((j) => j.enabled).length;
  const uniqueFeeds = new Set(jobs.flatMap((j) => j.sources || [])).size;
  const totalRemembered = jobs.reduce((sum, j) => sum + (j.sentCount || 0), 0);
  const nextActive = jobs.find((j) => j.enabled && j.nextRun);

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <BrandLogo />
          <div>
            <h1>My News AI</h1>
            <p>Personal AI briefings from trusted sources, on your exact schedule.</p>
          </div>
        </div>
        <div className="topbar-actions">
          {system && (
            <>
              <span className={`pill ${system.hasAi ? "ok" : "warn"}`}>
                <span className="dot" />
                {system.hasAi ? `${system.aiProvider || "AI"} Ready` : "Excerpts Mode"}
              </span>
              <span className={`pill ${system.hasBrevo ? "ok" : "bad"}`}>
                <span className="dot" />
                {system.hasBrevo ? "Brevo Ready" : "Brevo Not Set"}
              </span>
              <span className="pill">{system.storage === "redis" ? "Upstash Redis" : "Local JSON"}</span>
            </>
          )}
          <button
            type="button"
            className="btn ghost icon-only"
            onClick={toggleTheme}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-label="Toggle theme"
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
          </button>
          {!wizardMode && (
            <button className="btn" onClick={() => setWizardMode({ type: "create" })}>
              <Icon name="plus" size={15} /> New Newsletter
            </button>
          )}
        </div>
      </header>

      {banner && (
        <div role="status" className={`banner ${banner.kind}`}>
          <span>{banner.text}</span>
          <button className="btn ghost sm" onClick={() => setBanner(null)}>Dismiss</button>
        </div>
      )}

      {!loading && jobs.length > 0 && !wizardMode && (
        <section className="kpi-grid" aria-label="Overview">
          <div className="kpi-card">
            <div className="kpi-label"><Icon name="sparkles" size={14} /> Active Schedules</div>
            <div className="kpi-value">{activeCount} <span style={{ fontSize: 13, fontWeight: 500, color: "var(--muted)" }}>/ {jobs.length}</span></div>
            <div className="kpi-sub">{jobs.length - activeCount} paused</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Icon name="rss" size={14} /> Monitored Feeds</div>
            <div className="kpi-value">{uniqueFeeds}</div>
            <div className="kpi-sub">Unique RSS &amp; GitHub sources</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Icon name="mail" size={14} /> Stories Tracked</div>
            <div className="kpi-value">{totalRemembered}</div>
            <div className="kpi-sub">Deduplicated across runs</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Icon name="clock" size={14} /> Next Dispatch</div>
            <div className="kpi-value" style={{ fontSize: 16, paddingTop: 3 }}>{nextActive ? nextActive.nextRun : "Paused"}</div>
            <div className="kpi-sub">{nextActive ? nextActive.topic : "Resume a schedule"}</div>
          </div>
        </section>
      )}

      {wizardMode && (
        <NewsletterWizard
          key={wizardMode.job?.id || "create"}
          initialJob={wizardMode.job || null}
          system={system}
          onCancel={jobs.length ? () => setWizardMode(null) : null}
          onSaved={(msg) => {
            setWizardMode(null);
            setBanner({ kind: "ok", text: msg });
            load();
          }}
        />
      )}

      {!loading && jobs.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Your Newsletters ({jobs.length})</h2>
          </div>

          <div className="jobs-grid">
            {jobs.map((job) => {
              const lastRun = job.history?.[0];
              const isBusy = busyId === job.id;
              const showingHistory = Boolean(openHistory[job.id]);

              return (
                <article className="card job-card" key={job.id}>
                  <div>
                    <div className="job-card-head">
                      <div>
                        <h3 className="job-title">{job.topic}</h3>
                        <div className="job-sub">
                          <Icon name="mail" size={13} />
                          <span>{job.email}</span>
                        </div>
                      </div>
                      <span className={`pill ${job.enabled ? "ok" : "warn"}`}>
                        <span className={`dot ${job.enabled ? "pulse" : ""}`} />
                        {job.enabled ? `Next: ${job.nextRun}` : "Paused"}
                      </span>
                    </div>

                    <div className="info-rows">
                      <div className="info-row">
                        <Icon name="clock" size={14} />
                        <span>
                          <strong>{job.times.map(formatTime12h).join(", ")}</strong> · {daysLabel(job.days)}
                        </span>
                      </div>
                      <div className="info-row">
                        <Icon name="globe" size={14} />
                        <span>
                          {job.timezone} · <strong>{job.style}</strong> style · up to {job.maxItems} stories ({job.maxAgeHours}h)
                        </span>
                      </div>
                    </div>

                    <div className="source-chips">
                      {job.sources.slice(0, 6).map((src) => (
                        <span key={src} className="source-chip" title={src}>
                          <Icon name="rss" size={11} />
                          {sourceTag(src)}
                        </span>
                      ))}
                      {job.sources.length > 6 && (
                        <span className="source-chip">+{job.sources.length - 6} more</span>
                      )}
                    </div>

                    {lastRun && (
                      <div className={`run-strip ${lastRun.status === "sent" ? "ok" : lastRun.status === "error" ? "bad" : ""}`}>
                        <span>
                          {lastRun.summary}
                          {lastRun.usedAi ? " · AI Summarized" : ""}
                        </span>
                        <span style={{ opacity: 0.8, whiteSpace: "nowrap" }}>{relativeTime(lastRun.at)}</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="job-actions">
                      <button className="btn sm" disabled={isBusy} onClick={() => sendNow(job)}>
                        <Icon name="send" size={13} /> {isBusy ? "Working..." : "Send Now"}
                      </button>
                      <button className="btn secondary sm" disabled={isBusy} onClick={() => previewJob(job)}>
                        <Icon name="eye" size={13} /> Preview
                      </button>
                      <button className="btn secondary sm" disabled={isBusy} onClick={() => setWizardMode({ type: "edit", job })}>
                        <Icon name="edit" size={13} /> Edit
                      </button>
                      <button className="btn ghost sm" disabled={isBusy} onClick={() => toggleEnabled(job)}>
                        <Icon name={job.enabled ? "pause" : "play"} size={13} /> {job.enabled ? "Pause" : "Resume"}
                      </button>
                      <button
                        className="btn ghost sm"
                        onClick={() => setOpenHistory((prev) => ({ ...prev, [job.id]: !prev[job.id] }))}
                      >
                        <Icon name="history" size={13} /> History ({job.history?.length || 0})
                      </button>
                      <button className="btn danger sm" disabled={isBusy} onClick={() => removeJob(job)}>
                        <Icon name="trash" size={13} /> Delete
                      </button>
                    </div>

                    {showingHistory && (
                      <div className="history-list">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong style={{ fontSize: 13 }}>Recent Delivery Log</strong>
                          {job.sentCount > 0 && (
                            <button className="btn ghost sm" disabled={isBusy} onClick={() => resetSentCache(job)}>
                              Clear Sent Cache ({job.sentCount})
                            </button>
                          )}
                        </div>
                        {!job.history?.length ? (
                          <div className="hint">No delivery runs recorded yet.</div>
                        ) : (
                          job.history.map((h, i) => (
                            <div className="history-item" key={i}>
                              <div>
                                <strong>{h.status.toUpperCase()}</strong> — {h.summary}
                                {h.subject && <div className="hint" style={{ marginTop: 2 }}>Subject: {h.subject}</div>}
                              </div>
                              <div className="hint">{new Date(h.at).toLocaleString()}</div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {modalPreview && (
        <div className="modal-backdrop" onClick={() => setModalPreview(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="job-card-head" style={{ marginBottom: 8 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Live Preview: {modalPreview.topic}</h3>
                <div className="hint">Shows current matching stories without marking them as sent.</div>
              </div>
              <button className="btn ghost sm" onClick={() => setModalPreview(null)}>Close</button>
            </div>
            <PreviewFrame preview={modalPreview.data} />
          </div>
        </div>
      )}
    </main>
  );
}
