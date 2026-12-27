"use client";
import { useEffect, useState } from "react";
import { formatTime12h } from "../lib/time.js";
import NewsletterWizard from "./components/NewsletterWizard.jsx";
import PreviewFrame from "./components/PreviewFrame.jsx";

export default function Home() {
  const [jobs, setJobs] = useState([]);
  const [system, setSystem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [banner, setBanner] = useState(null);
  const [wizardMode, setWizardMode] = useState(null); // null | { type: "create" } | { type: "edit", job }
  const [openHistory, setOpenHistory] = useState({});
  const [modalPreview, setModalPreview] = useState(null);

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

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <h1>My News AI</h1>
          <p>Your personal AI newsletter — curated from trusted feeds, delivered on your schedule.</p>
        </div>
        <div className="topbar-actions">
          {system && (
            <>
              <span className={`pill ${system.hasAi ? "ok" : "warn"}`}>
                {system.hasAi ? `${system.aiProvider || "AI"} Ready` : "Excerpts Mode (No AI Key)"}
              </span>
              <span className={`pill ${system.hasBrevo ? "ok" : "bad"}`}>
                {system.hasBrevo ? "Brevo Email Ready" : "Brevo Not Set"}
              </span>
              <span className="pill">{system.storage === "redis" ? "Upstash Redis" : "Local JSON"}</span>
            </>
          )}
          {!wizardMode && (
            <button className="btn" onClick={() => setWizardMode({ type: "create" })}>
              + New Newsletter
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
          <h2 style={{ fontSize: 16, margin: "8px 0 12px", color: "var(--muted)" }}>
            Your Newsletters ({jobs.length})
          </h2>
          {jobs.map((job) => {
            const lastRun = job.history?.[0];
            const isBusy = busyId === job.id;
            const showingHistory = Boolean(openHistory[job.id]);

            return (
              <article className="card" key={job.id}>
                <div className="job-card-head">
                  <div>
                    <h3 className="job-title">{job.topic}</h3>
                    <div className="job-sub">
                      To <strong>{job.email}</strong> · {job.times.map(formatTime12h).join(", ")} ({job.timezone})
                    </div>
                  </div>
                  <span className={`pill ${job.enabled ? "ok" : "warn"}`}>
                    {job.enabled ? `Next: ${job.nextRun}` : "Paused"}
                  </span>
                </div>

                <div className="job-meta">
                  <span className="pill">{job.sources.length} feeds</span>
                  <span className="pill">{job.style} style</span>
                  <span className="pill">Up to {job.maxItems} stories</span>
                  <span className="pill">{job.sentCount} stories remembered</span>
                  {lastRun && (
                    <span className={`pill ${lastRun.status === "sent" ? "ok" : lastRun.status === "error" ? "bad" : ""}`}>
                      Last run: {lastRun.summary}
                    </span>
                  )}
                </div>

                <div className="job-actions">
                  <button className="btn sm" disabled={isBusy} onClick={() => sendNow(job)}>
                    {isBusy ? "Working..." : "Send Now"}
                  </button>
                  <button className="btn secondary sm" disabled={isBusy} onClick={() => previewJob(job)}>
                    Preview
                  </button>
                  <button className="btn secondary sm" disabled={isBusy} onClick={() => setWizardMode({ type: "edit", job })}>
                    Edit
                  </button>
                  <button className="btn ghost sm" disabled={isBusy} onClick={() => toggleEnabled(job)}>
                    {job.enabled ? "Pause" : "Resume"}
                  </button>
                  <button
                    className="btn ghost sm"
                    onClick={() => setOpenHistory((prev) => ({ ...prev, [job.id]: !prev[job.id] }))}
                  >
                    History ({job.history?.length || 0})
                  </button>
                  <button className="btn danger sm" disabled={isBusy} onClick={() => removeJob(job)}>
                    Delete
                  </button>
                </div>

                {showingHistory && (
                  <div className="history-list">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ fontSize: 13 }}>Recent Delivery Log</strong>
                      {job.sentCount > 0 && (
                        <button className="btn ghost sm" disabled={isBusy} onClick={() => resetSentCache(job)}>
                          Clear Sent Cache
                        </button>
                      )}
                    </div>
                    {!job.history?.length ? (
                      <div className="hint">No delivery runs recorded yet. Click "Send Now" or wait for the next scheduled time.</div>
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
              </article>
            );
          })}
        </section>
      )}

      {modalPreview && (
        <div className="modal-backdrop" onClick={() => setModalPreview(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="job-card-head" style={{ marginBottom: 8 }}>
              <div>
                <h3 style={{ margin: 0 }}>Live Preview: {modalPreview.topic}</h3>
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
