import mongoose from "mongoose";

const sessionSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    customerName: { type: String, default: "Guest User", trim: true },
    customerEmail: { type: String, default: "", trim: true },
    ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    ownerUsername: { type: String, default: "", trim: true, lowercase: true, index: true },
    channel: { type: String, default: "web", trim: true },
    userRole: { type: String, default: "client", enum: ["client", "admin"], index: true },
    status: { type: String, default: "active", enum: ["active", "closed", "escalated"] },
    priority: { type: String, default: "normal", enum: ["low", "normal", "high", "urgent"] },
    tags: { type: [String], default: [] },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
    closedAt: { type: Date, default: null },
  },
  { versionKey: false }
);

export default mongoose.model("Session", sessionSchema);
