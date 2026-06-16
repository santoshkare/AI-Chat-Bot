import { useState, useEffect } from "react";
import Login from "./Login";
import AdminPanel from "./AdminPanel";
import ClientPanel from "./ClientPanel";

const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:5001/api";

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [username, setUsername] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function checkSession() {
      const token = localStorage.getItem("token");
      if (!token) {
        setCheckingAuth(false);
        return;
      }

      try {
        const res = await fetch(`${API}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error("Session expired");
        const user = await res.json();
        if (cancelled) return;
        localStorage.setItem("userRole", user.role);
        localStorage.setItem("username", user.username);
        localStorage.setItem("displayName", user.displayName || user.username);
        setIsAuthenticated(true);
        setUserRole(user.role);
        setUsername(user.displayName || user.username);
      } catch {
        localStorage.removeItem("token");
        localStorage.removeItem("userRole");
        localStorage.removeItem("username");
        localStorage.removeItem("displayName");
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    }

    checkSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogin = (data) => {
    setIsAuthenticated(true);
    setUserRole(data.role);
    setUsername(data.displayName || data.username);
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("userRole");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    setIsAuthenticated(false);
    setUserRole(null);
    setUsername(null);
  };

  if (checkingAuth) {
    return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>Checking session...</div>;
  }

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  if (userRole === "admin") {
    return <AdminPanel username={username} onLogout={handleLogout} />;
  }

  return <ClientPanel username={username} onLogout={handleLogout} />;
}
