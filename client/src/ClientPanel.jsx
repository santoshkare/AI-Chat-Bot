import { useEffect, useRef, useState, useCallback, useMemo } from "react";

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

function renderRichText(text, className = "") {
  const content = String(text || "");
  if (!content) return null;

  const parts = [];
  const consumed = [];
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
    consumed.push([match.index, match.index + raw.length]);
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < content.length) {
    parts.push({ type: "text", value: content.slice(lastIndex) });
  }

  const hasMarkdownImages = consumed.length > 0;
  const normalizedParts = hasMarkdownImages
    ? parts
    : content.split(IMAGE_URL_RE).filter(Boolean).map((value) => {
        IMAGE_URL_RE.lastIndex = 0;
        return IMAGE_URL_RE.test(value) && isSafeImageSrc(value)
          ? { type: "image", src: value, alt: "Generated image" }
          : { type: "text", value };
      });

  return (
    <div className={className || undefined}>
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
    </div>
  );
}

// Icons
const I = {
  Chat: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  Send: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>,
  Image: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>,
  History: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  Search: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  Chevron: ({ dir = "right" }) => <svg style={{ transform: dir === "left" ? "rotate(180deg)" : dir === "down" ? "rotate(90deg)" : "none" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>,
  Analytics: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>,
  Download: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  Plus: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
};

function confClass(c) {
  return c >= 0.7 ? "high" : c >= 0.5 ? "mid" : "low";
}
function confLabel(c) {
  return c >= 0.7 ? "High" : c >= 0.5 ? "Medium" : "Low";
}

const QUICK_PROMPTS = [
  "How do I return a product?",
  "Where's my order?",
  "Cancel my order",
  "Payment failed, help?",
  "What's the delivery time?",
];

export default function ClientPanel({ username, onLogout }) {
  const [tab, setTab] = useState("chat");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [error, setError] = useState("");

  // Chat
  const [sessionId, setSessionId] = useState("");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [imgFile, setImgFile] = useState(null);
  const [imgPreview, setImgPreview] = useState("");
  const [ratedMsgs, setRatedMsgs] = useState({});
  const streamEndRef = useRef(null);

  // History
  const [sessions, setSessions] = useState([]);
  const [selSession, setSelSession] = useState("");
  const [selMsgs, setSelMsgs] = useState([]);
  const [sessionSearch, setSessionSearch] = useState("");

  // Init
  useEffect(() => {
    initSession();
    loadAll();
  }, []);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (selSession) loadSessionMsgs(selSession);
  }, [selSession]);

  useEffect(() => () => {
    if (imgPreview) URL.revokeObjectURL(imgPreview);
  }, [imgPreview]);

  async function initSession() {
    try {
      const s = await api("/sessions", {
        method: "POST",
        body: JSON.stringify({
          customerName: username || "Web Visitor",
          channel: "web",
        }),
      });
      setSessionId(s.sessionId);
    } catch (e) {
      setError(e.message);
    }
  }

  async function loadAll() {
    try {
      const sess = await api("/sessions");
      setSessions(sess);
      if (!selSession && sess.length > 0) setSelSession(sess[0].sessionId);
    } catch (e) {
      setError(e.message);
    }
  }

  async function startNewChat() {
    setMessages([]);
    setRatedMsgs({});
    setInput("");
    setImgFile(null);
    if (imgPreview) URL.revokeObjectURL(imgPreview);
    setImgPreview("");
    await initSession();
    await loadAll();
    setTab("chat");
  }

  async function updateSessionStatus(status) {
    if (!sessionId) return;
    try {
      await api(`/sessions/${sessionId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadAll();
    } catch (e) {
      setError(e.message);
    }
  }

  async function exportTranscript(targetSessionId = sessionId) {
    if (!targetSessionId) return;
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API}/sessions/${targetSessionId}/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${targetSessionId}-transcript.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    }
  }

  async function sendMessage(text) {
    const q = (text || input).trim();
    if ((!q && !imgFile) || loading) return;
    setError("");
    setLoading(true);
    setInput("");
    const prevPreview = imgPreview;

    setMessages((p) => [
      ...p,
      {
        id: `u-${Date.now()}`,
        sender: "user",
        text: q,
        imagePreview: prevPreview,
        imgName: imgFile?.name || "",
        ts: new Date().toISOString(),
      },
    ]);
    setImgFile(null);
    setImgPreview("");

    try {
      let uploadedImg = null;
      if (imgFile) {
        const fd = new FormData();
        fd.append("image", imgFile);
        uploadedImg = await api("/upload-image", { method: "POST", body: fd });
      }
      const res = await api("/chat", {
        method: "POST",
        body: JSON.stringify({
          sessionId,
          question: q,
          imageUrl: uploadedImg?.imageUrl || "",
          imageName: uploadedImg?.originalName || "",
        }),
      });
      if (!sessionId) setSessionId(res.sessionId);
      setMessages((p) => [
        ...p,
        {
          id: res.messageId,
          sender: "bot",
          text: res.answer,
          confidence: res.confidence,
          sourceHints: res.sourceHints || [],
          imageUrl: res.imageUrl,
          imgName: res.imageName,
          isEscalated: res.isEscalated,
          responseTimeMs: res.responseTimeMs,
          ts: new Date().toISOString(),
        },
      ]);
      await loadAll();
    } catch (e) {
      setMessages((p) => [
        ...p,
        {
          id: `e-${Date.now()}`,
          sender: "bot",
          text: "⚠️ " + e.message,
          confidence: 0,
          sourceHints: [],
          ts: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function submitFeedback(msgId, rating) {
    try {
      await api(`/messages/${msgId}/feedback`, {
        method: "POST",
        body: JSON.stringify({ feedbackRating: rating }),
      });
      setRatedMsgs((p) => ({ ...p, [msgId]: rating }));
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

  function pickImage(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError("Please select a valid image.");
      return;
    }
    if (imgPreview) URL.revokeObjectURL(imgPreview);
    setImgFile(f);
    setImgPreview(URL.createObjectURL(f));
    e.target.value = "";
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

  const selSessionInfo = useMemo(
    () => sessions.find((s) => s.sessionId === selSession),
    [sessions, selSession]
  );

  const NAV = [
    { key: "chat", label: "Chat", icon: "Chat" },
    { key: "history", label: "My Sessions", icon: "History" },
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
              <span className="client-label">Client</span>
            </div>
          )}
        </div>

        <nav className="sidebar-nav">
          {!sidebarCollapsed && <div className="nav-section-label">Navigation</div>}
          {NAV.map(({ key, label, icon }) => (
            <button
              key={key}
              className={`nav-item ${tab === key ? "active" : ""}`}
              onClick={() => setTab(key)}
            >
              <span className="nav-icon">{I[icon]()}</span>
              <span className="nav-label">{label}</span>
            </button>
          ))}

          {!sidebarCollapsed && <div className="nav-section-label" style={{ marginTop: 16 }}>Account</div>}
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
            <div className="topbar-title">
              {NAV.find((n) => n.key === tab)?.label}
            </div>
            <div className="topbar-sub">
              {tab === "chat" &&
                sessionId && (
                  <span style={{ fontFamily: "var(--mono)", fontSize: 11 }}>
                    {sessionId}
                  </span>
                )}
              {tab === "history" && `${sessions.length} sessions`}
            </div>
          </div>
          <div className="topbar-right">
            {tab === "chat" && (
              <>
                <button className="btn btn-ghost" onClick={() => exportTranscript()} disabled={!sessionId}>
                  <I.Download /> Export
                </button>
                <button className="btn btn-secondary" onClick={startNewChat}>
                  <I.Plus /> New Chat
                </button>
              </>
            )}
            <span style={{ fontSize: 12 }}>👤 {username}</span>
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
          {/* CHAT TAB */}
          {tab === "chat" && (
            <div className="chat-layout">
              <div className="chat-main">
                <div className="chat-stream">
                  {messages.length === 0 ? (
                    <div className="chat-empty">
                      <div className="chat-empty-icon">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--primary-light)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="11" width="18" height="10" rx="2"/>
                          <circle cx="12" cy="5" r="2"/>
                          <path d="M12 7v4M8 11v2M16 11v2"/>
                        </svg>
                      </div>
                      <h3>How can we help?</h3>
                      <p>
                        Ask any questions about your orders, returns, delivery, payments, or support.
                      </p>
                      <div className="quick-prompts">
                        {QUICK_PROMPTS.map((p) => (
                          <button
                            key={p}
                            className="quick-prompt"
                            onClick={() => sendMessage(p)}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div key={msg.id} className={`msg-row ${msg.sender}`}>
                        <div className={`msg-avatar ${msg.sender}`}>
                          {msg.sender === "bot" ? "AI" : "U"}
                        </div>
                        <div className="msg-bubble-wrap">
                          <div className={`msg-bubble ${msg.sender}`}>
                            {renderRichText(msg.text)}
                            {(msg.imagePreview || msg.imageUrl) && (
                              <a
                                href={msg.imageUrl || msg.imagePreview}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <img
                                  src={msg.imagePreview || msg.imageUrl}
                                  alt={msg.imgName || "Image"}
                                  className="msg-image"
                                />
                              </a>
                            )}
                          </div>
                          <div className="msg-meta">
                            <span className="msg-time">{fmtTime(msg.ts)}</span>
                            {msg.sender === "bot" &&
                              msg.confidence !== undefined && (
                                <span
                                  className={`confidence-chip ${confClass(
                                    msg.confidence
                                  )}`}
                                >
                                  ◉ {confLabel(msg.confidence)} (
                                  {Math.round(msg.confidence * 100)}%)
                                </span>
                              )}
                          </div>
                          {msg.sender === "bot" && msg.id && !msg.id.startsWith("e-") && (
                            <div className="star-rating">
                              {[1, 2, 3, 4, 5].map((r) => (
                                <button
                                  key={r}
                                  className={`star-btn ${
                                    ratedMsgs[msg.id] >= r ? "active" : ""
                                  }`}
                                  onClick={() => submitFeedback(msg.id, r)}
                                  title={`Rate ${r} star${r > 1 ? "s" : ""}`}
                                >
                                  ★
                                </button>
                              ))}
                              {ratedMsgs[msg.id] && (
                                <span className="tag">
                                  {ratedMsgs[msg.id]}/5 rated
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  {loading && (
                    <div className="typing-row">
                      <div className="msg-avatar bot">AI</div>
                      <div className="typing-bubble">
                        <div className="typing-dot" />
                        <div className="typing-dot" />
                        <div className="typing-dot" />
                      </div>
                    </div>
                  )}
                  <div ref={streamEndRef} />
                </div>

                {imgPreview && (
                  <div className="img-preview-bar">
                    <img
                      src={imgPreview}
                      alt="preview"
                      className="img-preview-thumb"
                    />
                    <div className="img-preview-info">
                      <p>{imgFile?.name}</p>
                      <span>{(imgFile?.size / 1024).toFixed(0)} KB</span>
                    </div>
                    <button
                      className="img-remove-btn"
                      onClick={() => {
                        URL.revokeObjectURL(imgPreview);
                        setImgFile(null);
                        setImgPreview("");
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )}

                <div className="composer-bar">
                  <div className="composer-input-wrap">
                    <textarea
                      className="composer-input"
                      value={input}
                      placeholder="Type your question…"
                      rows={1}
                      onChange={(e) => {
                        setInput(e.target.value);
                        e.target.style.height = "auto";
                        e.target.style.height = e.target.scrollHeight + "px";
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendMessage();
                        }
                      }}
                    />
                    <label className="composer-action-btn" title="Attach image">
                      <I.Image />
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: "none" }}
                        onChange={pickImage}
                      />
                    </label>
                  </div>
                  <button
                    className="send-btn"
                    onClick={() => sendMessage()}
                    disabled={loading || (!input.trim() && !imgFile)}
                  >
                    <I.Send />
                  </button>
                </div>
              </div>

              {/* Chat info panel */}
              <div className="chat-info-panel">
                <div className="info-card">
                  <div className="info-card-title">Session Info</div>
                  <div className="info-row">
                    <span className="info-label">ID</span>
                    <span
                      className="info-value"
                      style={{ fontFamily: "var(--mono)", fontSize: 11 }}
                    >
                      {sessionId.slice(-8) || "—"}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="info-label">Messages</span>
                    <span className="info-value">
                      {messages.filter((m) => m.sender === "user").length}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="info-label">Status</span>
                    <span className={`status-badge ${selSessionInfo?.status || "active"}`}>
                      {selSessionInfo?.status || "active"}
                    </span>
                  </div>
                </div>

                <div className="info-card">
                  <div className="info-card-title">Quick Actions</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {QUICK_PROMPTS.slice(0, 3).map((p) => (
                      <button
                        key={p}
                        className="quick-prompt"
                        style={{
                          justifyContent: "flex-start",
                          borderRadius: 8,
                          textAlign: "left",
                        }}
                        onClick={() => sendMessage(p)}
                      >
                        {p}
                      </button>
                    ))}
                    <button className="btn btn-ghost" onClick={() => updateSessionStatus("closed")} disabled={!sessionId}>
                      Close Current Session
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* HISTORY TAB */}
          {tab === "history" && (
            <div className="history-page">
              <div className="session-sidebar">
                <div className="session-sidebar-header">
                  <h3>My Sessions ({sessions.length})</h3>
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
                      className={`session-item ${
                        selSession === s.sessionId ? "active" : ""
                      }`}
                      onClick={() => setSelSession(s.sessionId)}
                    >
                      <span className="session-item-name">{s.customerName}</span>
                      <span className="session-item-id">{s.sessionId}</span>
                      <div className="session-item-meta">
                        <span>{s.messageCount} msgs</span>
                        {s.lastMessageAt && <span>{fmtDate(s.lastMessageAt)}</span>}
                        <span className={`status-badge ${s.status}`}>
                          {s.status}
                        </span>
                      </div>
                    </button>
                  ))}
                  {filteredSessions.length === 0 && (
                    <div
                      style={{
                        padding: 16,
                        color: "var(--ink3)",
                        fontSize: 13,
                      }}
                    >
                      No sessions found
                    </div>
                  )}
                </div>
              </div>

              {/* Session detail */}
              {selSession ? (
                <div className="session-detail">
                  {selSessionInfo && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        marginBottom: 4,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>
                          {selSessionInfo.customerName}
                        </div>
                        <div
                          style={{
                            fontFamily: "var(--mono)",
                            fontSize: 11,
                            color: "var(--ink3)",
                          }}
                        >
                          {selSession}
                        </div>
                      </div>
                      <span
                        className={`status-badge ${selSessionInfo.status}`}
                        style={{ marginLeft: "auto" }}
                      >
                        {selSessionInfo.status}
                      </span>
                      <button className="btn btn-ghost" onClick={() => exportTranscript(selSession)}>
                        <I.Download /> Export
                      </button>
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
                          <span
                            className={`confidence-chip ${confClass(
                              m.confidence
                            )}`}
                          >
                            ◉ {Math.round(m.confidence * 100)}%
                          </span>
                          {m.feedbackRating && (
                            <span className="tag">
                              {"★".repeat(m.feedbackRating)} {m.feedbackRating}/5
                            </span>
                          )}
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
