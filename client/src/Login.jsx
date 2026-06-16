import { useState } from "react";

const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:5001/api";

const inputStyle = {
  width: "100%",
  padding: "12px 14px",
  border: "1px solid #d8dee9",
  borderRadius: 8,
  fontSize: 14,
  boxSizing: "border-box",
  background: "#fff",
  color: "#1f2937",
};

export default function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [role, setRole] = useState("client");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isRegister = mode === "register";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${API}/auth/${isRegister ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
          role: isRegister ? "client" : role,
          displayName: displayName.trim() || username.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Authentication failed");
        return;
      }

      localStorage.setItem("token", data.token);
      localStorage.setItem("userRole", data.role);
      localStorage.setItem("username", data.username);
      localStorage.setItem("displayName", data.displayName || data.username);
      onLogin(data);
    } catch (err) {
      setError(err.message || "Network error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#eef2f7", padding: 16 }}>
      <div style={{ background: "white", borderRadius: 8, padding: 32, boxShadow: "0 18px 50px rgba(15,23,42,0.14)", width: "100%", maxWidth: 420 }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ width: 54, height: 54, margin: "0 auto 14px", borderRadius: 8, background: "#2563eb", color: "white", display: "grid", placeItems: "center", fontWeight: 800 }}>
            AI
          </div>
          <h1 style={{ margin: 0, color: "#111827", fontSize: 26 }}>SupportAI</h1>
          <p style={{ margin: "8px 0 0", color: "#6b7280", fontSize: 14 }}>Secure customer support portal</p>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 18 }}>
          <button
            type="button"
            onClick={() => setMode("login")}
            style={{
              padding: 10,
              border: "1px solid " + (!isRegister ? "#2563eb" : "#d8dee9"),
              background: !isRegister ? "#eff6ff" : "white",
              borderRadius: 8,
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setRole("client");
            }}
            style={{
              padding: 10,
              border: "1px solid " + (isRegister ? "#2563eb" : "#d8dee9"),
              background: isRegister ? "#eff6ff" : "white",
              borderRadius: 8,
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            Create account
          </button>
        </div>

        {!isRegister && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 18 }}>
            {["client", "admin"].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setRole(item)}
                style={{
                  padding: 10,
                  border: "1px solid " + (role === item ? "#10b981" : "#d8dee9"),
                  background: role === item ? "#ecfdf5" : "white",
                  borderRadius: 8,
                  cursor: "pointer",
                  fontWeight: 700,
                  textTransform: "capitalize",
                }}
              >
                {item}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", marginBottom: 6, color: "#374151", fontWeight: 700, fontSize: 13 }}>Full name</label>
              <input style={inputStyle} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" required />
            </div>
          )}

          <div style={{ marginBottom: 14 }}>
            <label style={{ display: "block", marginBottom: 6, color: "#374151", fontWeight: 700, fontSize: 13 }}>Username</label>
            <input style={inputStyle} value={username} onChange={(e) => setUsername(e.target.value)} placeholder={role === "admin" ? "admin" : "your username"} required />
          </div>

          <div style={{ marginBottom: 18 }}>
            <label style={{ display: "block", marginBottom: 6, color: "#374151", fontWeight: 700, fontSize: 13 }}>Password</label>
            <input
              style={inputStyle}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isRegister ? "minimum 8 characters" : "your password"}
              minLength={isRegister ? 8 : undefined}
              required
            />
          </div>

          {error && (
            <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", padding: 12, borderRadius: 8, marginBottom: 16, fontSize: 13, fontWeight: 600 }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              padding: 13,
              background: "#2563eb",
              color: "white",
              border: "none",
              borderRadius: 8,
              fontSize: 15,
              fontWeight: 800,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.75 : 1,
            }}
          >
            {loading ? "Please wait..." : isRegister ? "Create account" : "Login"}
          </button>
        </form>

        <p style={{ margin: "18px 0 0", textAlign: "center", color: "#6b7280", fontSize: 12, lineHeight: 1.5 }}>
          {isRegister ? "New accounts are created as clients." : role === "admin" ? "Default admin: admin / admin12345" : "Use a registered client account to sign in."}
        </p>
      </div>
    </div>
  );
}
