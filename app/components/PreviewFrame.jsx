"use client";
import { useState } from "react";
import { Icon } from "./Icons.jsx";

export default function PreviewFrame({ preview }) {
  const [tab, setTab] = useState("html");
  const [mobile, setMobile] = useState(false);

  if (!preview) return null;

  return (
    <div className="preview-box">
      <div className="preview-bar">
        <div className="chip-row">
          <button type="button" className={`chip ${tab === "html" ? "active" : ""}`} onClick={() => setTab("html")}>
            <Icon name="mail" size={13} /> Email View
          </button>
          <button type="button" className={`chip ${tab === "text" ? "active" : ""}`} onClick={() => setTab("text")}>
            Plain Text
          </button>
          <button type="button" className={`chip ${tab === "stories" ? "active" : ""}`} onClick={() => setTab("stories")}>
            Stories ({preview.items?.length || 0})
          </button>
        </div>
        <div className="chip-row">
          {preview.usedAi && (
            <span className="pill accent">
              <Icon name="sparkles" size={12} /> AI Edited
            </span>
          )}
          {tab === "html" && preview.html && (
            <button type="button" className="btn ghost sm" onClick={() => setMobile(!mobile)}>
              {mobile ? "Desktop width" : "Mobile width"}
            </button>
          )}
        </div>
      </div>

      {preview.subject && (
        <div style={{ padding: "11px 14px", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
          <strong>Subject:</strong> {preview.subject}
          {preview.aiError && (
            <div style={{ marginTop: 4, color: "var(--warn)" }}>
              AI fallback used ({preview.aiError})
            </div>
          )}
          {preview.errors?.length > 0 && (
            <div style={{ marginTop: 4, color: "var(--muted)", fontSize: 12 }}>
              Skipped feeds ({preview.errors.length}): {preview.errors.join("; ")}
            </div>
          )}
        </div>
      )}

      {!preview.items?.length ? (
        <div style={{ padding: 20, fontSize: 14, color: "var(--muted)" }}>
          No matching stories found in the selected lookback window. Try widening the lookback window, removing restrictive keywords, or checking feed health.
          {preview.errors?.length > 0 && (
            <div style={{ marginTop: 8, color: "var(--bad)" }}>Feed errors: {preview.errors.join("; ")}</div>
          )}
        </div>
      ) : tab === "html" ? (
        <iframe
          title="Newsletter Preview"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={preview.html}
          className={`preview-frame ${mobile ? "mobile" : ""}`}
        />
      ) : tab === "text" ? (
        <pre className="preview-text">{preview.text}</pre>
      ) : (
        <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          {preview.items.map((item, idx) => (
            <div key={idx} className="feed-item">
              <div className="feed-meta">
                <div className="feed-url">{idx + 1}. {item.title}</div>
                <div className="feed-info">
                  {item.source} · {new Date(item.date).toLocaleString()}
                </div>
              </div>
              {item.link && (
                <a className="btn secondary sm" href={item.link} target="_blank" rel="noreferrer">Open</a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
