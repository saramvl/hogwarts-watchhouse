import { config } from "../config.js";
import { getDb } from "../../db/index.js";
import { makeId, randomToken, sha256 } from "../lib/crypto.js";
import { isHouse, isStaffRole } from "../lib/normalize.js";

export function formatPublicUser(row) {
  if (!row) return null;
  const house = isHouse(row.house) ? row.house : "";
  const adminHouse = isHouse(row.admin_house) ? row.admin_house : "";
  const role = isStaffRole(row.role) ? row.role : "";
  const effectiveHouse = role && adminHouse ? adminHouse : house;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    house: effectiveHouse,
    role,
    adminHouse,
    personalPoints: Number(row.personal_points) || 0,
    galleons: Number(row.galleons) || 0,
    streak: Number(row.streak) || 0,
    profile: {
      username: row.username,
      email: row.email,
      name: row.display_name || row.username,
      age: row.age === null || row.age === undefined ? "" : Number(row.age),
      phone: row.phone || "",
      interests: row.interests || "",
      skills: row.skills || "",
    },
    createdAt: row.created_at || "",
  };
}

export function createSession(userId, userAgent = "", db = getDb()) {
  const rawToken = randomToken(32);
  const tokenHash = sha256(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.sessionTtlDays * 86400_000);
  db.prepare(`
    INSERT INTO sessions (id, token_hash, user_id, user_agent, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(makeId("sess"), tokenHash, userId, String(userAgent || "").slice(0, 300), expiresAt.toISOString(), now.toISOString());
  return { rawToken, expiresAt };
}

export function findSessionUser(rawToken, db = getDb()) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const tokenHash = sha256(rawToken);
  const row = db.prepare(`
    SELECT s.id AS session_id, s.expires_at AS session_expires_at, u.*
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);
  if (!row) return null;
  if (Date.parse(row.session_expires_at) <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(row.session_id);
    return null;
  }
  return { sessionId: row.session_id, user: { ...row } };
}

export function revokeSession(rawToken, db = getDb()) {
  if (!rawToken || typeof rawToken !== "string") return;
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(rawToken));
}

export function setSessionCookie(res, rawToken, expiresAt) {
  res.cookie(config.sessionCookieName, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    expires: expiresAt,
    path: "/",
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
  });
}
