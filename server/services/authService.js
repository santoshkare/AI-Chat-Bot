import crypto from "crypto";

const TOKEN_VERSION = "v1";
const TOKEN_TTL_MS = Number(process.env.AUTH_TOKEN_TTL_MS || 1000 * 60 * 60 * 24);
const SECRET = process.env.AUTH_SECRET || "change_this_supportai_dev_secret";

function base64Url(input) {
  return Buffer.from(input).toString("base64url");
}

function fromBase64Url(input) {
  return Buffer.from(input, "base64url").toString("utf8");
}

function sign(value) {
  return crypto.createHmac("sha256", SECRET).update(value).digest("base64url");
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("base64url");
  const hash = crypto.pbkdf2Sync(password, salt, 210000, 32, "sha256").toString("base64url");
  return `pbkdf2_sha256$210000$${salt}$${hash}`;
}

export function verifyPassword(password, storedHash) {
  const [scheme, iterationsText, salt, expected] = String(storedHash || "").split("$");
  if (scheme !== "pbkdf2_sha256" || !iterationsText || !salt || !expected) return false;
  const iterations = Number(iterationsText);
  const hash = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("base64url");
  return timingSafeEqual(hash, expected);
}

export function createToken(user) {
  const now = Date.now();
  const payload = {
    sub: String(user._id),
    username: user.username,
    role: user.role,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encoded = `${TOKEN_VERSION}.${base64Url(JSON.stringify(payload))}`;
  return `${encoded}.${sign(encoded)}`;
}

export function verifyToken(token) {
  const [version, payloadPart, signature] = String(token || "").split(".");
  if (version !== TOKEN_VERSION || !payloadPart || !signature) {
    throw new Error("Invalid token");
  }

  const signedValue = `${version}.${payloadPart}`;
  if (!timingSafeEqual(sign(signedValue), signature)) {
    throw new Error("Invalid token signature");
  }

  const payload = JSON.parse(fromBase64Url(payloadPart));
  if (!payload.exp || Date.now() > payload.exp) {
    throw new Error("Token expired");
  }

  return payload;
}
