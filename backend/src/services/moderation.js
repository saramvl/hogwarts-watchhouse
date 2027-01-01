import { getDb } from "../../db/index.js";

export function formatBan(row) {
  if (!row) return null;
  return {
    id: row.id,
    targetId: row.user_id,
    targetUsername: row.target_username || "",
    targetName: row.target_name || "",
    house: row.house || "",
    channel: row.channel,
    reason: row.reason,
    actor: row.actor_name || "مدیر سایت",
    startsAt: Number(row.starts_at),
    expiresAt: Number(row.expires_at),
    createdAt: row.created_at,
    liftedAt: row.lifted_at || "",
    liftedBy: row.lifted_by_name || "",
  };
}

export function getActiveBanForUser(userId, channel = null, at = Date.now(), db = getDb()) {
  if (!userId) return null;
  const rows = db.prepare(`
    SELECT * FROM bans
    WHERE user_id = ?
      AND lifted_at IS NULL
      AND starts_at <= ?
      AND expires_at > ?
    ORDER BY expires_at DESC
  `).all(userId, at, at);
  for (const row of rows) {
    if (!channel || row.channel === "both" || row.channel === channel) {
      return formatBan(row);
    }
  }
  return null;
}

export function getActiveBansSummary(userId, db = getDb()) {
  return {
    chat: getActiveBanForUser(userId, "chat", Date.now(), db),
    scrolls: getActiveBanForUser(userId, "scrolls", Date.now(), db),
  };
}
