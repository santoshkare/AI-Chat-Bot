import User from "../models/User.js";
import { verifyToken } from "../services/authService.js";

export async function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];
  
  if (!token) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const payload = verifyToken(token);
    const user = await User.findById(payload.sub).lean();
    if (!user || !user.isActive) {
      return res.status(401).json({ error: "Invalid or inactive user" });
    }

    req.user = {
      id: String(user._id),
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    };
    next();
  } catch (e) {
    res.status(401).json({ error: e.message === "Token expired" ? "Session expired" : "Invalid token" });
  }
}

export function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
}
