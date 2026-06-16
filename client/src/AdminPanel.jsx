import { useEffect, useRef, useState, useMemo } from "react";

const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:5001/api";

async function api(path, opts = {}) {
  const token = localStorage.getItem("token");
  const isFormData = opts.body instanceof FormData;
  const res = await fetch(`${API}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(opts.headers || {}),
    },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function fmt(v, s = "") {
  return v === null || v === undefined || isNaN(v) ? "—" : `${v}${s}`;
}
function fmtTime(d) {
  return new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}
function fmtDate(d) {
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const IMAGE_MARKDOWN_RE = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
const IMAGE_URL_RE = /(https?:\/\/[^\s)]+?\.(?:png|jpe?g|gif|webp|svg)(?:\?[^\s)]*)?|\/[^\s)]+?\.(?:png|jpe?g|gif|webp|svg)(?:\?[^\s)]*)?)/gi;

function isSafeImageSrc(src) {
  return /^(https?:\/\/|\/|data:image\/)/i.test(src);
}

function renderRichText(text) {
  const content = String(text || "");
  if (!content) return null;

  const parts = [];
  let lastIndex = 0;
  let match;

  IMAGE_MARKDOWN_RE.lastIndex = 0;
  while ((match = IMAGE_MARKDOWN_RE.exec(content))) {
    const [raw, alt, src] = match;
    if (!isSafeImageSrc(src)) continue;
    if (match.index > lastIndex) {
      parts.push({ type: "text", value: content.slice(lastIndex, match.index) });
    }
    parts.push({ type: "image", src, alt: alt || "Generated image" });
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < content.length) {
    parts.push({ type: "text", value: content.slice(lastIndex) });
  }

  const normalizedParts = parts.some((part) => part.type === "image")
    ? parts
    : content.split(IMAGE_URL_RE).filter(Boolean).map((value) => {
        IMAGE_URL_RE.lastIndex = 0;
        return IMAGE_URL_RE.test(value) && isSafeImageSrc(value)
          ? { type: "image", src: value, alt: "Generated image" }
          : { type: "text", value };
      });

  return (
    <>
      {normalizedParts.map((part, index) =>
        part.type === "image" ? (
          <a key={`${part.src}-${index}`} href={part.src} target="_blank" rel="noreferrer">
            <img src={part.src} alt={part.alt} className="msg-image bot-generated" />
          </a>
        ) : (
          <span key={index} className="rich-text">
            {part.value}
          </span>
        )
      )}
    </>
  );
}

// Icons
const I = {
  Analytics: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>,
  Train: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>,
  Chat: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  Sessions: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  Star: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  Search: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  Chevron: ({ dir = "right" }) => <svg style={{ transform: dir === "left" ? "rotate(180deg)" : dir === "down" ? "rotate(90deg)" : "none" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>,
  Plus: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  Trash: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>,
  Seed: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22V12M12 12C12 7 7 4 2 4c0 5 3 8 10 8zM12 12c0-5 5-8 10-8 0 5-3 8-10 8z"/></svg>,
  Msg: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  Speed: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a10 10 0 1 0 10 10H12V2z"/><path d="M12 2a10 10 0 0 1 10 10"/></svg>,
  Low: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18 22.18 18zM12 9v4M12 17h.01"/></svg>,
};

function confClass(c) {
  return c >= 0.7 ? "high" : c >= 0.5 ? "mid" : "low";
}

export default function AdminPanel({ username, onLogout }) {
  const [tab, setTab] = useState("analytics");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [error, setError] = useState("");

  // Analytics
  const [overview, setOverview] = useState(null);
  const [trend, setTrend] = useState([]);
  const [catData, setCatData] = useState([]);

  // Training
  const [trainStats, setTrainStats] = useState({ totalSamples: 0, categories: [] });
  const [samples, setSamples] = useState([]);
  const [trainForm, setTrainForm] = useState({ question: "", answer: "", category: "general", tags: "" });
  const [seedLoading, setSeedLoading] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState([]);
  const [selSession, setSelSession] = useState("");
  const [selMsgs, setSelMsgs] = useState([]);
  const [sessionSearch, setSessionSearch] = useState("");

  const sessCount = useMemo(() => overview?.totalSessions || 0, [overview]);

  // Init
  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (selSession) loadSessionMsgs(selSession);
  }, [selSession]);

  async function loadAll() {
    try {
      const [ov, tr, cat, ts, sm, sess] = await Promise.all([
        api("/analytics/overview"),
        api("/analytics/trend?days=14"),
        api("/analytics/categories"),
        api("/training/stats"),
        api("/training/samples"),
        api("/sessions"),
      ]);
      setOverview(ov);
      setTrend(tr);
      setCatData(cat);
      setTrainStats(ts);
      setSamples(sm);
      setSessions(sess);
      if (!selSession && sess.length > 0) setSelSession(sess[0].sessionId);
    } catch (e) {
      setError(e.message);
    }
  }

  async function seedData() {
    setSeedLoading(true);
    try {
      await api("/training/seed-common", { method: "POST" });
      await loadAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setSeedLoading(false);
    }
  }

  async function addSample(e) {
    e.preventDefault();
    const { question, answer, category, tags } = trainForm;
    if (!question.trim() || !answer.trim()) return;
    try {
      await api("/training/samples", {
        method: "POST",
        body: JSON.stringify({
          question: question.trim(),
          answer: answer.trim(),
          category: category.trim() || "general",
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
        }),
      });
      setTrainForm({ question: "", answer: "", category: "general", tags: "" });
      await loadAll();
    } catch (e) {
      setError(e.message);
    }
  }

  async function deleteSample(id) {
    try {
      await api(`/training/samples/${id}`, { method: "DELETE" });
      await loadAll();
    } catch (e) {
      setError(e.message);
    }
  }

  async function loadSessionMsgs(sid) {
    try {
      setSelMsgs(await api(`/sessions/${sid}/messages`));
    } catch (e) {
      setError(e.message);
    }
  }

  const filteredSessions = useMemo(
    () =>
      sessions.filter(
        (s) =>
          !sessionSearch ||
          s.customerName.toLowerCase().includes(sessionSearch.toLowerCase()) ||
          s.sessionId.includes(sessionSearch)
      ),
    [sessions, sessionSearch]
  );

  const maxTrend = useMemo(() => Math.max(...trend.map((t) => t.messages), 1), [trend]);
  const maxCat = useMemo(() => Math.max(...catData.map((c) => c.count), 1), [catData]);
  const perfPct = useMemo(() => Math.round((overview?.avgConfidence || 0) * 100), [overview]);
  const selSessionInfo = useMemo(() => sessions.find((s) => s.sessionId === selSession), [sessions, selSession]);

  const NAV = [
    { key: "analytics", label: "Analytics", icon: "Analytics" },
    { key: "training", label: "Training", icon: "Train", badge: trainStats.totalSamples > 0 ? trainStats.totalSamples : null },
    { key: "sessions", label: "Sessions", icon: "Sessions", badge: sessCount > 0 ? sessCount : null },
  ];

  return (
    <div className="shell">
      {/* Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="sidebar-logo">
          <div className="logo-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="10" rx="2"/>
              <circle cx="12" cy="5" r="2"/>
              <path d="M12 7v4M8 11v2M16 11v2"/>
            </svg>
          </div>
          {!sidebarCollapsed && (
            <div className="logo-text">
              <h2>SupportAI</h2>
              <span className="admin-label">Admin Dashboard</span>
            </div>
          )}
        </div>

        <nav className="sidebar-nav">
          {!sidebarCollapsed && <div className="nav-section-label">Navigation</div>}
          {NAV.map(({ key, label, icon, badge }) => (
            <button key={key} className={`nav-item ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>
              <span className="nav-icon">{I[icon]()}</span>
              <span className="nav-label">{label}</span>
              {badge && <span className="nav-badge">{badge}</span>}
            </button>
          ))}

          {!sidebarCollapsed && <div className="nav-section-label" style={{ marginTop: 16 }}>Admin</div>}
          <button
            onClick={onLogout}
            style={{
              padding: "8px 10px",
              background: "none",
              border: "none",
              color: "var(--ink2)",
              fontSize: 12,
              cursor: "pointer",
              width: "100%",
              textAlign: "left",
            }}
          >
            {!sidebarCollapsed && "🚪 Logout"}
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            className="sidebar-collapse-btn"
            onClick={() => setSidebarCollapsed((p) => !p)}
          >
            <span className="nav-icon">
              <I.Chevron dir={sidebarCollapsed ? "right" : "left"} />
            </span>
            {!sidebarCollapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="main-content">
        {/* Topbar */}
        <div className="topbar">
          <div>
            <div className="topbar-title">{NAV.find((n) => n.key === tab)?.label}</div>
            <div className="topbar-sub">
              {tab === "analytics" && `${overview?.totalMessages || 0} total interactions`}
              {tab === "training" && `${trainStats.totalSamples} knowledge samples`}
              {tab === "sessions" && `${sessions.length} sessions`}
            </div>
          </div>
          <div className="topbar-right">
            <div className="status-dot" />
            <span className="status-text">Accuracy {perfPct}%</span>
            <span style={{ fontSize: 12, marginLeft: 16 }}>👤 {username} (Admin)</span>
          </div>
        </div>

        {/* Error bar */}
        {error && (
          <div className="error-bar">
            <span>⚠</span>
            <span>{error}</span>
            <button onClick={() => setError("")}>✕</button>
          </div>
        )}

        {/* Content */}
        <div className="content-area">
          {/* ANALYTICS TAB */}
          {tab === "analytics" && (
            <div className="analytics-page">
              <div>
                <h2>Analytics Dashboard</h2>
                <p>Performance metrics across all chatbot sessions</p>
              </div>

              <div className="metrics-grid">
                {[
                  { label: "Total Sessions", value: fmt(overview?.totalSessions), icon: "Sessions", color: "indigo" },
                  { label: "Total Messages", value: fmt(overview?.totalMessages), icon: "Msg", color: "cyan" },
                  { label: "Avg Confidence", value: `${perfPct}%`, icon: "Analytics", color: "green" },
                  { label: "Avg User Rating", value: overview?.avgFeedbackRating > 0 ? `${overview.avgFeedbackRating}/5` : "—", icon: "Star", color: "amber" },
                  { label: "Low Confidence", value: fmt(overview?.lowConfidenceResponses), icon: "Low", color: "red" },
                  { label: "Avg Response", value: overview?.avgResponseTimeMs > 0 ? `${overview.avgResponseTimeMs}ms` : "—", icon: "Speed", color: "purple" },
                ].map(({ label, value, icon, color }) => (
                  <div key={label} className={`metric-card ${color}`}>
                    <div className={`metric-icon ${color}`}>{I[icon]()}</div>
                    <div className="metric-value">{value}</div>
                    <div className="metric-label">{label}</div>
                  </div>
                ))}
              </div>

              <div className="charts-row">
                <div className="chart-card">
                  <div className="chart-card-title">14-Day Message Trend</div>
                  {trend.length === 0 ? (
                    <p style={{ color: "var(--ink3)", fontSize: 13 }}>No trend data yet.</p>
                  ) : (
                    <div className="bar-list">
                      {trend.map((t) => (
                        <div key={t.date} className="bar-item">
                          <span className="bar-date">{t.date.slice(5)}</span>
                          <div className="bar-track">
                            <div className="bar-fill" style={{ width: `${(t.messages / maxTrend) * 100}%` }} />
                          </div>
                          <span className="bar-count">{t.messages} msgs</span>
                          <span className="bar-conf">{Math.round(t.avgConfidence * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="chart-card">
                  <div className="chart-card-title">By Category</div>
                  {catData.length === 0 ? (
                    <p style={{ color: "var(--ink3)", fontSize: 13 }}>No category data yet.</p>
                  ) : (
                    <div className="cat-list">
                      {catData.slice(0, 8).map((c) => (
                        <div key={c.category} className="cat-item">
                          <div className="cat-header">
                            <span className="cat-name">{c.category}</span>
                            <span className="cat-count">{c.count}</span>
                          </div>
                          <div className="cat-track">
                            <div className="cat-fill" style={{ width: `${(c.count / maxCat) * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TRAINING TAB */}
          {tab === "training" && (
            <div className="training-page">
              <div className="page-header">
                <div className="page-header-text">
                  <h2>Knowledge Base Training</h2>
                  <p>Manage Q&A pairs that power the AI's responses</p>
                </div>
                <button className="btn btn-secondary" onClick={seedData} disabled={seedLoading}>
                  <I.Seed /> {seedLoading ? "Seeding…" : "Seed Common FAQs"}
                </button>
              </div>

              {/* Stats */}
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div className="tag" style={{ fontSize: 13, padding: "6px 14px" }}>
                  📚 {trainStats.totalSamples} total samples
                </div>
                <div className="cat-pills">
                  {trainStats.categories.slice(0, 8).map((c) => (
                    <div key={c._id || "gen"} className="cat-pill">
                      {c._id || "general"} <span className="cat-pill-count">{c.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="training-two-col">
                {/* Sample list */}
                <div>
                  <div className="samples-grid">
                    {samples.slice(0, 18).map((s) => (
                      <div key={s._id} className="sample-card">
                        <span className="sample-cat">{s.category}</span>
                        <div className="sample-q">{s.question}</div>
                        <div className="sample-a">{s.answer.slice(0, 120)}{s.answer.length > 120 ? "…" : ""}</div>
                        <div className="sample-footer">
                          <span className="sample-usage">Used {s.usageCount || 0}×</span>
                          <button className="delete-btn" onClick={() => deleteSample(s._id)} title="Delete">
                            <I.Trash />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Add form */}
                <div className="card" style={{ alignSelf: "start" }}>
                  <div className="card-title">Add Training Sample</div>
                  <form onSubmit={addSample}>
                    <div className="form-group">
                      <label className="form-label">Question *</label>
                      <input className="form-input" value={trainForm.question} placeholder="e.g. How do I reset my password?" onChange={(e) => setTrainForm((p) => ({ ...p, question: e.target.value }))} required />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Answer *</label>
                      <textarea className="form-textarea" value={trainForm.answer} placeholder="Provide a clear, helpful answer…" onChange={(e) => setTrainForm((p) => ({ ...p, answer: e.target.value }))} required />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Category</label>
                      <select className="form-select" value={trainForm.category} onChange={(e) => setTrainForm((p) => ({ ...p, category: e.target.value }))}>
                        {["general", "returns", "shipping", "orders", "payments", "support", "warranty", "account"].map((c) => (
                          <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Tags (comma separated)</label>
                      <input className="form-input" value={trainForm.tags} placeholder="e.g. refund, return, policy" onChange={(e) => setTrainForm((p) => ({ ...p, tags: e.target.value }))} />
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ width: "100%" }}>
                      <I.Plus /> Save Sample
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* SESSIONS TAB */}
          {tab === "sessions" && (
            <div className="history-page">
              <div className="session-sidebar">
                <div className="session-sidebar-header">
                  <h3>All Sessions ({sessions.length})</h3>
                  <div className="search-input-wrap">
                    <I.Search />
                    <input
                      value={sessionSearch}
                      onChange={(e) => setSessionSearch(e.target.value)}
                      placeholder="Search sessions…"
                    />
                  </div>
                </div>
                <div className="session-list">
                  {filteredSessions.map((s) => (
                    <button
                      key={s.sessionId}
                      className={`session-item ${selSession === s.sessionId ? "active" : ""}`}
                      onClick={() => setSelSession(s.sessionId)}
                    >
                      <span className="session-item-name">{s.customerName}</span>
                      <span className="session-item-id">{s.sessionId}</span>
                      <div className="session-item-meta">
                        <span>{s.messageCount} msgs</span>
                        {s.lastMessageAt && <span>{fmtDate(s.lastMessageAt)}</span>}
                        <span className={`status-badge ${s.status}`}>{s.status}</span>
                      </div>
                    </button>
                  ))}
                  {filteredSessions.length === 0 && (
                    <div style={{ padding: 16, color: "var(--ink3)", fontSize: 13 }}>
                      No sessions found
                    </div>
                  )}
                </div>
              </div>

              {/* Session detail */}
              {selSession ? (
                <div className="session-detail">
                  {selSessionInfo && (
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>
                          {selSessionInfo.customerName}
                        </div>
                        <div style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--ink3)" }}>
                          {selSession}
                        </div>
                      </div>
                      <span
                        className={`status-badge ${selSessionInfo.status}`}
                        style={{ marginLeft: "auto" }}
                      >
                        {selSessionInfo.status}
                      </span>
                    </div>
                  )}
                  {selMsgs.length === 0 ? (
                    <div className="history-empty">No messages in this session.</div>
                  ) : (
                    selMsgs.map((m) => (
                      <div key={m._id} className="history-msg-card">
                        <div className="history-q">Q: {m.question}</div>
                        {m.imageUrl && (
                          <a href={m.imageUrl} target="_blank" rel="noreferrer">
                            <img
                              src={m.imageUrl}
                              alt={m.imageName || "Image"}
                              className="msg-image"
                            />
                          </a>
                        )}
                        <div className="history-a">A: {renderRichText(m.answer)}</div>
                        <div className="history-footer">
                          <span className={`confidence-chip ${confClass(m.confidence)}`}>
                            ◉ {Math.round(m.confidence * 100)}%
                          </span>
                          {m.feedbackRating && (
                            <span className="tag">
                              {"★".repeat(m.feedbackRating)} {m.feedbackRating}/5
                            </span>
                          )}
                          {m.category && <span className="source-chip">{m.category}</span>}
                          <span
                            className="msg-time"
                            style={{ marginLeft: "auto" }}
                          >
                            {fmtTime(m.timestamp)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="history-empty">
                  Select a session to view messages.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
