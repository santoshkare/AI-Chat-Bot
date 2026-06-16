import express from "express";
import { createServer } from "http";
import { Server as SocketIO } from "socket.io";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import Chat from "./models/Chat.js";
import Session from "./models/Session.js";
import TrainingSample from "./models/TrainingSample.js";
import User from "./models/User.js";
import { authMiddleware, adminOnly } from "./middleware/auth.js";
import { generateLlmResponse, getLlmConfig } from "./services/llmClient.js";
import { createToken, hashPassword, verifyPassword } from "./services/authService.js";

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new SocketIO(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

const PORT = Number(process.env.PORT || 5001);
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/supportai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const EXT_TO_MIME = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const ext = path.extname(safe) || ".jpg";
    const base = path.basename(safe, ext).slice(0, 50) || "upload";
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e8)}-${base}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) return cb(new Error("Only jpeg, png, webp, gif allowed"));
    cb(null, true);
  },
});

// ─── Seed Data ────────────────────────────────────────────────────────────────
const SEED_DATA = [
  { question: "How can I return a product?", answer: "You can return a product within 7 days of delivery from the Orders page. Navigate to Orders → Select Order → Request Return. Refunds are processed in 3–5 business days after pickup.", category: "returns", tags: ["return", "refund", "orders"], source: "seed" },
  { question: "How long does delivery take?", answer: "Standard delivery takes 3–5 business days. Express delivery (selected locations) arrives in 1–2 days. You can track your order in real time from the Orders section.", category: "shipping", tags: ["delivery", "shipping", "timeline"], source: "seed" },
  { question: "Can I cancel my order?", answer: "Yes! You can cancel before the order is shipped from your Order History. If already shipped, initiate a return after delivery. Cancelled orders are refunded within 2 business days.", category: "orders", tags: ["cancel", "orders"], source: "seed" },
  { question: "How do I contact customer support?", answer: "You can reach us via: Live Chat (available 9 AM–9 PM), Email at support@example.com, or Phone helpline at 1800-XXX-XXXX (Mon–Sat, 10 AM–7 PM).", category: "support", tags: ["contact", "support", "helpline"], source: "seed" },
  { question: "Do you offer cash on delivery?", answer: "Cash on delivery (COD) is available for eligible products and pin codes. Availability is shown at checkout. COD orders are confirmed after a verification call.", category: "payments", tags: ["cod", "payment", "checkout"], source: "seed" },
  { question: "How do I track my order?", answer: "Go to My Orders → Select your order → Click Track. You'll see real-time status. You also receive SMS and email updates at every milestone.", category: "shipping", tags: ["track", "order", "status"], source: "seed" },
  { question: "What is the warranty period?", answer: "Most electronics come with a 1-year manufacturer warranty. Extended warranties (2–3 years) are available at purchase. Warranty claims can be raised from the Help section.", category: "warranty", tags: ["warranty", "electronics", "repair"], source: "seed" },
  { question: "How do I change my delivery address?", answer: "You can change your delivery address before the order is dispatched. Go to My Orders → Select Order → Edit Address. After dispatch, address changes are not possible.", category: "orders", tags: ["address", "delivery", "edit"], source: "seed" },
  { question: "Is my payment information secure?", answer: "Yes, all payments are processed through PCI-DSS compliant gateways. We never store your full card details. All transactions are encrypted using SSL/TLS.", category: "payments", tags: ["security", "payment", "safe"], source: "seed" },
  { question: "How do I apply a coupon or promo code?", answer: "Enter your coupon code in the 'Apply Coupon' field on the Cart or Checkout page. Discounts are applied instantly. Each coupon can only be used once per account unless stated otherwise.", category: "payments", tags: ["coupon", "discount", "promo"], source: "seed" },
];

// ─── Utility Functions ────────────────────────────────────────────────────────
function createSessionId() {
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function overlapScore(question, sample) {
  const tokens = new Set(
    question.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2)
  );
  if (!tokens.size) return 0;
  const haystack = `${sample.question} ${sample.answer} ${(sample.tags || []).join(" ")}`.toLowerCase();
  let matched = 0;
  for (const t of tokens) if (haystack.includes(t)) matched++;
  return matched / tokens.size;
}

function calculateConfidence(question, answer, contextCount) {
  const uncertain = ["maybe", "might", "not sure", "cannot", "unable", "unknown"];
  const al = answer.toLowerCase();
  const penalty = uncertain.some((w) => al.includes(w)) ? 0.15 : 0;
  const lengthBoost = Math.min(answer.length / 400, 0.25);
  const contextBoost = Math.min(contextCount * 0.06, 0.2);
  const coverage = Math.min(answer.length / Math.max(question.length * 2.2, 1), 0.2);
  return Number(Math.max(0, Math.min(1, 0.35 + lengthBoost + contextBoost + coverage - penalty)).toFixed(2));
}

function isTimeQuestion(q) {
  const patterns = ["what is time", "what's the time", "current time", "time now", "tell me the time"];
  return patterns.some((p) => q.toLowerCase().includes(p));
}

function looksLikeClarification(answer) {
  if (!answer) return false;
  const t = answer.toLowerCase();
  return t.includes("could you please clarify") || t.includes("can you clarify") || t.includes("do you mean") || t.includes("are you asking about");
}

function looksLikeImageRefusal(answer) {
  if (!answer) return false;
  const t = answer.toLowerCase();
  const hasImage = t.includes("image") || t.includes("photo") || t.includes("picture");
  const hasRefusal = t.includes("cannot") || t.includes("can't") || t.includes("unable") || t.includes("sorry");
  const hasAction = t.includes("view") || t.includes("see") || t.includes("analyze") || t.includes("describe");
  return (hasImage && hasRefusal && hasAction) || t.includes("i cannot view or analyze images");
}

function generateOfflineResponse(question, provider) {
  const q = question.toLowerCase();

  if (
    (q.includes("dog") || q.includes("puppy")) &&
    (q.includes("image") || q.includes("picture") || q.includes("photo") || q.includes("create") || q.includes("generate"))
  ) {
    return "Here is a dog image:\n\n![Friendly dog illustration](/dog-image.svg)";
  }

  if (q.includes("hello") || q.includes("hi ") || q === "hi") {
    return "Hi! I can help with support questions, orders, returns, payments, and general questions. Ask me anything and I will do my best to answer.";
  }

  if (q.includes("who are you") || q.includes("what are you")) {
    return "I am SupportAI, an AI assistant for customer support and general questions. The live LLM is not configured yet, so I am answering with a limited built-in fallback.";
  }

  if (q.includes("return") || q.includes("refund")) {
    return "You can usually request a return from your Orders page by selecting the order and choosing Request Return. Refund timing depends on your store policy, but many refunds are processed after pickup or inspection.";
  }

  if (q.includes("delivery") || q.includes("shipping") || q.includes("track")) {
    return "You can track delivery from the Orders or Tracking section. If tracking has not updated for more than 24-48 hours, contact support with your order ID.";
  }

  if (q.includes("cancel") && q.includes("order")) {
    return "You can usually cancel an order before it ships from your Order History. If it has already shipped, you may need to wait for delivery and request a return.";
  }

  return `I can answer this fully once the LLM is configured. Add a valid ${provider} API key in server/.env, then restart the server. For now, I can still help with common support topics like returns, refunds, delivery, cancellations, payments, and account support.`;
}

async function getContext(question) {
  const samples = await TrainingSample.find({ isActive: true }).limit(300).lean();
  return samples
    .map((s) => ({ s, score: overlapScore(question, s) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .filter((x) => x.score > 0)
    .map((x) => x.s);
}

async function resolveImageInput(imageUrl) {
  if (!imageUrl) return "";
  try {
    const parsed = new URL(imageUrl);
    const filename = path.basename(parsed.pathname);
    const filePath = path.join(uploadsDir, filename);
    if (!fs.existsSync(filePath)) return imageUrl;
    const ext = path.extname(filename).toLowerCase();
    const mime = EXT_TO_MIME[ext] || "image/jpeg";
    const buf = await fs.promises.readFile(filePath);
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return imageUrl;
  }
}

async function findAccessibleSession(sessionId, user) {
  const session = await Session.findOne({ sessionId });
  if (!session) return null;
  if (user.role === "admin" || session.ownerUsername === user.username || !session.ownerUsername) {
    return session;
  }
  return false;
}

async function callLlm(question, context, history = [], forceAnswer = false, imageInput = "") {
  if (isTimeQuestion(question)) {
    return new Date().toLocaleString("en-IN", { hour12: true, timeZoneName: "short" });
  }
  const llmConfig = getLlmConfig();
  if (!llmConfig.configured) {
    return context.length > 0
      ? `${context[0].answer} *(fallback - add an ${llmConfig.provider} API key to server/.env)*`
      : generateOfflineResponse(question, llmConfig.provider);
  }

  const contextText = context
    .map((s, i) => `Reference ${i + 1}:\nQ: ${s.question}\nA: ${s.answer}\nCategory: ${s.category}`)
    .join("\n\n");

  const conversationHistory = history.slice(-8).flatMap((m) => [
    { role: "user", content: m.question },
    { role: "assistant", content: m.answer },
  ]);

  const userContent = imageInput
    ? [{ type: "text", text: question }, { type: "image_url", image_url: { url: imageInput } }]
    : question;

  const messages = [
    {
      role: "system",
      content: `You are SupportAI, a helpful AI assistant for customer support and general questions. Answer every clear question directly and use the knowledge base only when it is relevant. If the question is outside customer support, still answer using general knowledge. If the user asks for personal account data, private records, or current facts you do not have, say what you can and give the best next step. Do not ask for clarification unless the request is impossible to interpret.`,
    },
    forceAnswer ? { role: "system", content: "Do not ask for clarification. Make a reasonable assumption and give the best direct answer immediately." } : null,
    {
      role: "system",
      content: contextText
        ? `Use this knowledge base when relevant:\n${contextText}`
        : "No matching knowledge base entries. Answer from general knowledge and clearly mention any practical limitation only when needed.",
    },
    ...conversationHistory,
    { role: "user", content: userContent },
  ].filter(Boolean);

  try {
    let { answer } = await generateLlmResponse({ messages, imageInput });
    if (imageInput && looksLikeImageRefusal(answer) && llmConfig.model !== llmConfig.visionModel) {
      const retryResult = await generateLlmResponse({
        messages,
        imageInput,
        model: llmConfig.visionModel,
      });
      const retry = retryResult.answer;
      if (retry) answer = retry;
    }
    return answer || "I was unable to generate a response. Please try again.";
  } catch (error) {
    console.error("callLlm error:", error.response?.status, error.response?.data || error.message);
    const offlineAnswer = generateOfflineResponse(question, llmConfig.provider);
    if (!offlineAnswer.startsWith("I can answer this fully once the LLM is configured.")) {
      return offlineAnswer;
    }
    return context.length > 0
      ? `${context[0].answer} *(API error - ${error.response?.status || "unknown error"})*`
      : `${offlineAnswer} *(API error - ${error.response?.status || "unknown error"})*`;
  }
}

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(uploadsDir));

// ─── Socket.IO ────────────────────────────────────────────────────────────────
io.on("connection", (socket) => {
  socket.on("join_session", (sessionId) => socket.join(sessionId));
  socket.on("leave_session", (sessionId) => socket.leave(sessionId));
  socket.on("typing", ({ sessionId, isTyping }) => {
    socket.to(sessionId).emit("bot_typing", isTyping);
  });
});

// ─── Routes ───────────────────────────────────────────────────────────────────

app.get("/api/health", (_req, res) => {
  const llm = getLlmConfig();
  res.json({
    status: "ok",
    service: "SupportAI",
    version: "2.0.0",
    llm: {
      provider: llm.provider,
      model: llm.model,
      visionModel: llm.visionModel,
      configured: llm.configured,
    },
  });
});

// Auth Routes
app.post("/api/auth/login", (req, res) => {
  const username = (req.body?.username || "").trim().toLowerCase();
  const password = req.body?.password || "";
  const role = (req.body?.role || "client").trim();
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password required" });
  }

  User.findOne({ username, role, isActive: true })
    .then(async (user) => {
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ error: "Invalid username, password, or role" });
      }

      user.lastLoginAt = new Date();
      await user.save();

      res.json({
        token: createToken(user),
        role: user.role,
        username: user.username,
        displayName: user.displayName,
      });
    })
    .catch(() => res.status(500).json({ error: "Login failed" }));
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const username = (req.body?.username || "").trim().toLowerCase();
    const password = req.body?.password || "";
    const displayName = (req.body?.displayName || username).trim();

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return res.status(400).json({ error: "Username must be 3-32 letters, numbers, dots, underscores, or hyphens" });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }

    const existing = await User.findOne({ username });
    if (existing) return res.status(409).json({ error: "Username already exists" });

    const user = await User.create({
      username,
      displayName,
      passwordHash: hashPassword(password),
      role: "client",
    });

    res.status(201).json({
      token: createToken(user),
      role: user.role,
      username: user.username,
      displayName: user.displayName,
    });
  } catch {
    res.status(500).json({ error: "Registration failed" });
  }
});

app.post("/api/auth/logout", (_req, res) => {
  res.json({ message: "Logged out successfully" });
});

app.get("/api/auth/me", authMiddleware, (req, res) => {
  res.json({
    username: req.user.username,
    displayName: req.user.displayName,
    role: req.user.role,
  });
});

app.use(authMiddleware);

// Sessions
app.post("/api/sessions", async (req, res) => {
  try {
    const customerName = (req.body?.customerName || req.user.displayName || "Guest User").trim();
    const customerEmail = (req.body?.customerEmail || "").trim();
    const channel = (req.body?.channel || "web").trim();
    const sessionId = createSessionId();
    const session = await Session.create({
      sessionId,
      customerName,
      customerEmail,
      channel,
      ownerUserId: req.user.id,
      ownerUsername: req.user.username,
      userRole: req.user.role,
    });
    res.status(201).json(session);
  } catch {
    res.status(500).json({ error: "Failed to create session" });
  }
});

app.get("/api/sessions", async (req, res) => {
  try {
    const filter = req.user.role === "admin" ? {} : { ownerUsername: req.user.username };
    const sessions = await Session.find(filter).sort({ updatedAt: -1 }).limit(100).lean();
    const ids = sessions.map((s) => s.sessionId);
    const counts = await Chat.aggregate([
      { $match: { sessionId: { $in: ids } } },
      { $group: { _id: "$sessionId", messages: { $sum: 1 }, avgConfidence: { $avg: "$confidence" }, lastMessageAt: { $max: "$timestamp" } } },
    ]);
    const map = counts.reduce((a, c) => { a[c._id] = c; return a; }, {});
    res.json(sessions.map((s) => ({
      ...s,
      messageCount: map[s.sessionId]?.messages || 0,
      avgConfidence: Number((map[s.sessionId]?.avgConfidence || 0).toFixed(2)),
      lastMessageAt: map[s.sessionId]?.lastMessageAt || null,
    })));
  } catch {
    res.status(500).json({ error: "Failed to load sessions" });
  }
});

app.get("/api/sessions/:sessionId/messages", async (req, res) => {
  try {
    const session = await findAccessibleSession(req.params.sessionId, req.user);
    if (session === false) return res.status(403).json({ error: "Access denied" });
    if (!session) return res.status(404).json({ error: "Session not found" });

    const messages = await Chat.find({ sessionId: req.params.sessionId }).sort({ timestamp: 1 }).lean();
    res.json(messages);
  } catch {
    res.status(500).json({ error: "Failed to load messages" });
  }
});

app.get("/api/sessions/:sessionId/export", async (req, res) => {
  try {
    const session = await findAccessibleSession(req.params.sessionId, req.user);
    if (session === false) return res.status(403).json({ error: "Access denied" });
    if (!session) return res.status(404).json({ error: "Session not found" });

    const messages = await Chat.find({ sessionId: req.params.sessionId }).sort({ timestamp: 1 }).lean();
    const transcript = [
      "SupportAI Transcript",
      `Session: ${session.sessionId}`,
      `Customer: ${session.customerName}`,
      `Status: ${session.status}`,
      `Priority: ${session.priority}`,
      `Created: ${session.createdAt?.toISOString?.() || session.createdAt}`,
      "",
      ...messages.flatMap((m, index) => [
        `Message ${index + 1} - ${new Date(m.timestamp).toLocaleString("en-IN")}`,
        `User: ${m.question}`,
        m.imageUrl ? `Image: ${m.imageUrl}` : null,
        `SupportAI: ${m.answer}`,
        `Confidence: ${Math.round((m.confidence || 0) * 100)}%`,
        m.feedbackRating ? `Rating: ${m.feedbackRating}/5` : null,
        "",
      ].filter(Boolean)),
    ].join("\n");

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${session.sessionId}-transcript.txt"`);
    res.send(transcript);
  } catch {
    res.status(500).json({ error: "Failed to export transcript" });
  }
});

app.patch("/api/sessions/:sessionId", async (req, res) => {
  try {
    const session = await findAccessibleSession(req.params.sessionId, req.user);
    if (session === false) return res.status(403).json({ error: "Access denied" });
    if (!session) return res.status(404).json({ error: "Session not found" });

    const update = {};
    if (req.body.status) {
      if (!["active", "closed", "escalated"].includes(req.body.status)) {
        return res.status(400).json({ error: "Invalid session status" });
      }
      update.status = req.body.status;
      update.closedAt = req.body.status === "closed" ? new Date() : null;
    }
    if (req.body.priority && req.user.role === "admin") {
      if (!["low", "normal", "high", "urgent"].includes(req.body.priority)) {
        return res.status(400).json({ error: "Invalid session priority" });
      }
      update.priority = req.body.priority;
    }
    if (req.body.customerName) update.customerName = req.body.customerName;
    update.updatedAt = new Date();
    const updated = await Session.findOneAndUpdate({ sessionId: req.params.sessionId }, { $set: update }, { new: true });
    if (!updated) return res.status(404).json({ error: "Session not found" });
    res.json(updated);
  } catch {
    res.status(500).json({ error: "Failed to update session" });
  }
});

// Chat
app.post("/api/chat", async (req, res) => {
  const question = (req.body?.question || "").trim();
  const imageUrl = (req.body?.imageUrl || "").trim();
  const imageName = (req.body?.imageName || "").trim();
  const category = (req.body?.category || "general").trim();
  let sessionId = (req.body?.sessionId || "").trim();

  if (!question && !imageUrl) return res.status(400).json({ error: "Question or image required" });

  const startTime = Date.now();

  try {
    if (!sessionId) {
      sessionId = createSessionId();
      await Session.create({
        sessionId,
        customerName: req.user.displayName || "Guest User",
        ownerUserId: req.user.id,
        ownerUsername: req.user.username,
        userRole: req.user.role,
      });
    } else {
      const exists = await findAccessibleSession(sessionId, req.user);
      if (exists === false) return res.status(403).json({ error: "Access denied" });
      if (!exists) {
        await Session.create({
          sessionId,
          customerName: req.user.displayName || "Guest User",
          ownerUserId: req.user.id,
          ownerUsername: req.user.username,
          userRole: req.user.role,
        });
      }
    }

    const effectiveQ = question || "User shared an image for support.";
    const imageInput = await resolveImageInput(imageUrl);
    const modelQ = imageUrl ? `${effectiveQ}\nImage: ${imageName || "uploaded"}` : effectiveQ;
    const context = await getContext(modelQ);
    const recentMsgs = await Chat.find({ sessionId }).sort({ timestamp: -1 }).limit(8).lean();

    let answer = await callLlm(modelQ, context, recentMsgs.reverse(), false, imageInput);
    if (looksLikeClarification(answer)) {
      answer = await callLlm(modelQ, context, recentMsgs, true, imageInput);
    }

    const confidence = calculateConfidence(modelQ, answer, context.length);
    const responseTimeMs = Date.now() - startTime;

    // Detect if escalation needed (low confidence + negative sentiment)
    const needsEscalation = confidence < 0.4 && answer.toLowerCase().includes("unable");

    const saved = await Chat.create({
      sessionId, question: effectiveQ, imageUrl, imageName, answer, confidence,
      category, sourceHints: context.map((c) => c.category || "general"),
      responseTimeMs, isEscalated: needsEscalation,
    });

    // Update usage count for matched training samples
    if (context.length > 0) {
      const ids = context.map((c) => c._id).filter(Boolean);
      await TrainingSample.updateMany({ _id: { $in: ids } }, { $inc: { usageCount: 1 } });
    }

    await Session.updateOne({ sessionId }, { $set: { updatedAt: new Date() } });

    // Emit to socket room
    io.to(sessionId).emit("new_message", { messageId: saved._id, answer, confidence });

    return res.status(201).json({
      sessionId, messageId: saved._id, answer, confidence,
      sourceHints: saved.sourceHints, imageUrl: saved.imageUrl,
      imageName: saved.imageName, responseTimeMs, isEscalated: needsEscalation,
    });
  } catch (error) {
    const fallback = "I'm unable to reach the AI service right now. Please try again or contact our support team directly.";
    const effectiveQ = question || "User shared an image for support.";
    const saved = await Chat.create({
      sessionId, question: effectiveQ, imageUrl, imageName,
      answer: fallback, confidence: 0.3, category,
      sourceHints: ["fallback"], responseTimeMs: Date.now() - startTime,
    }).catch(() => ({ _id: "local" }));

    await Session.updateOne({ sessionId }, { $set: { updatedAt: new Date() } }).catch(() => {});

    return res.status(201).json({
      sessionId, messageId: saved._id, answer: fallback, confidence: 0.3,
      sourceHints: ["fallback"], warning: error.message,
    });
  }
});

// Image upload
app.post("/api/upload-image", async (req, res) => {
  try {
    await new Promise((resolve, reject) => {
      upload.single("image")(req, res, (err) => (err ? reject(err) : resolve()));
    });
    if (!req.file) return res.status(400).json({ error: "Image file required" });
    return res.status(201).json({
      filename: req.file.filename, originalName: req.file.originalname,
      mimeType: req.file.mimetype, size: req.file.size,
      imageUrl: `${req.protocol}://${req.get("host")}/uploads/${req.file.filename}`,
    });
  } catch (error) {
    return res.status(400).json({ error: error.message || "Upload failed" });
  }
});

// Feedback
app.post("/api/messages/:messageId/feedback", async (req, res) => {
  try {
    const feedbackRating = Number(req.body?.feedbackRating);
    const feedbackComment = (req.body?.feedbackComment || "").trim();
    if (!Number.isFinite(feedbackRating) || feedbackRating < 1 || feedbackRating > 5)
      return res.status(400).json({ error: "feedbackRating must be 1–5" });
    const updated = await Chat.findByIdAndUpdate(
      req.params.messageId, { feedbackRating, feedbackComment }, { new: true }
    );
    if (!updated) return res.status(404).json({ error: "Message not found" });
    res.json(updated);
  } catch {
    res.status(500).json({ error: "Failed to save feedback" });
  }
});

// Training
app.use("/api/training", adminOnly);

app.get("/api/training/samples", async (req, res) => {
  try {
    const { category, search, limit = 200 } = req.query;
    const filter = { isActive: true };
    if (category) filter.category = category;
    if (search) filter.$text = { $search: search };
    const samples = await TrainingSample.find(filter).sort({ createdAt: -1 }).limit(Number(limit)).lean();
    res.json(samples);
  } catch {
    res.status(500).json({ error: "Failed to fetch samples" });
  }
});

app.post("/api/training/samples", async (req, res) => {
  try {
    const question = (req.body?.question || "").trim();
    const answer = (req.body?.answer || "").trim();
    const category = (req.body?.category || "general").trim();
    const tags = Array.isArray(req.body?.tags) ? req.body.tags : [];
    if (!question || !answer) return res.status(400).json({ error: "Question and answer required" });
    const created = await TrainingSample.create({ question, answer, category, tags, source: "manual" });
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: "Failed to create sample" });
  }
});

app.delete("/api/training/samples/:id", async (req, res) => {
  try {
    await TrainingSample.findByIdAndUpdate(req.params.id, { isActive: false });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to delete sample" });
  }
});

app.post("/api/training/seed-common", async (_req, res) => {
  try {
    let inserted = 0;
    for (const s of SEED_DATA) {
      const exists = await TrainingSample.findOne({ question: s.question });
      if (!exists) { await TrainingSample.create(s); inserted++; }
    }
    res.json({ inserted, total: SEED_DATA.length });
  } catch {
    res.status(500).json({ error: "Seed failed" });
  }
});

app.get("/api/training/stats", async (_req, res) => {
  try {
    const totalSamples = await TrainingSample.countDocuments({ isActive: true });
    const categories = await TrainingSample.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: "$category", count: { $sum: 1 }, avgUsage: { $avg: "$usageCount" } } },
      { $sort: { count: -1 } },
    ]);
    res.json({ totalSamples, categories });
  } catch {
    res.status(500).json({ error: "Failed to fetch stats" });
  }
});

// Analytics
app.use("/api/analytics", adminOnly);

app.get("/api/analytics/overview", async (_req, res) => {
  try {
    const [totalSessions, totalMessages, confData, feedData, lowConf, escalated, avgResponseTime] = await Promise.all([
      Session.countDocuments(),
      Chat.countDocuments(),
      Chat.aggregate([{ $group: { _id: null, avg: { $avg: "$confidence" } } }]),
      Chat.aggregate([{ $match: { feedbackRating: { $ne: null } } }, { $group: { _id: null, avg: { $avg: "$feedbackRating" } } }]),
      Chat.countDocuments({ confidence: { $lt: 0.5 } }),
      Chat.countDocuments({ isEscalated: true }),
      Chat.aggregate([{ $group: { _id: null, avg: { $avg: "$responseTimeMs" } } }]),
    ]);
    res.json({
      totalSessions, totalMessages,
      avgConfidence: Number((confData[0]?.avg || 0).toFixed(2)),
      avgFeedbackRating: Number((feedData[0]?.avg || 0).toFixed(2)),
      lowConfidenceResponses: lowConf,
      escalatedCount: escalated,
      avgResponseTimeMs: Math.round(avgResponseTime[0]?.avg || 0),
    });
  } catch {
    res.status(500).json({ error: "Failed to fetch overview" });
  }
});

app.get("/api/analytics/trend", async (req, res) => {
  try {
    const days = Math.max(1, Math.min(60, Number(req.query.days || 14)));
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days + 1);
    startDate.setHours(0, 0, 0, 0);
    const trend = await Chat.aggregate([
      { $match: { timestamp: { $gte: startDate } } },
      { $group: { _id: { y: { $year: "$timestamp" }, m: { $month: "$timestamp" }, d: { $dayOfMonth: "$timestamp" } }, messages: { $sum: 1 }, avgConfidence: { $avg: "$confidence" }, avgRating: { $avg: "$feedbackRating" } } },
      { $sort: { "_id.y": 1, "_id.m": 1, "_id.d": 1 } },
    ]);
    res.json(trend.map((t) => ({
      date: `${t._id.y}-${String(t._id.m).padStart(2, "0")}-${String(t._id.d).padStart(2, "0")}`,
      messages: t.messages,
      avgConfidence: Number((t.avgConfidence || 0).toFixed(2)),
      avgRating: Number((t.avgRating || 0).toFixed(2)),
    })));
  } catch {
    res.status(500).json({ error: "Failed to fetch trend" });
  }
});

app.get("/api/analytics/categories", async (_req, res) => {
  try {
    const data = await Chat.aggregate([
      { $group: { _id: "$category", count: { $sum: 1 }, avgConf: { $avg: "$confidence" } } },
      { $sort: { count: -1 } },
    ]);
    res.json(data.map((d) => ({ category: d._id || "general", count: d.count, avgConfidence: Number((d.avgConf || 0).toFixed(2)) })));
  } catch {
    res.status(500).json({ error: "Failed to fetch category stats" });
  }
});

// Start server
async function ensureDefaultAdmin() {
  const username = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "admin12345";
  const displayName = (process.env.ADMIN_DISPLAY_NAME || "Administrator").trim();

  const existing = await User.findOne({ username });
  if (!existing) {
    await User.create({
      username,
      displayName,
      passwordHash: hashPassword(password),
      role: "admin",
    });
    console.log(`Default admin created: ${username}`);
  }
}

async function start() {
  try {
    await mongoose.connect(MONGODB_URI);
    await ensureDefaultAdmin();
    console.log("✅ MongoDB connected");
    httpServer.listen(PORT, () => console.log(`🚀 SupportAI Server running on port ${PORT}`));
  } catch (error) {
    console.error("❌ Failed to start:", error.message);
    process.exit(1);
  }
}

start();
