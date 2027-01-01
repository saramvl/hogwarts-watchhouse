import { Router } from "express";
import { z } from "zod";
import { getDb, withTransaction } from "../../db/index.js";
import { makeId } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { countWords, faTimeLabel, todayKey } from "../lib/normalize.js";
import { effectiveHouse, requireHouse } from "../middleware/auth.js";
import { requireNotBanned } from "../middleware/ban.js";
import { validate } from "../middleware/validate.js";
import { advanceUserQuest } from "../services/progression.js";

const router = Router();
router.use(requireHouse);

const MAX_SCROLL_WORDS = 300;
const HASHTAG_RE = /(?:^|\s)(#[\p{L}\p{N}_\u200c]+)/gu;

const createScrollSchema = z.object({
  text: z.string().trim().min(1, "طومار خالی را جغد نمی‌برد!").max(5000, "متن بیش از حد طولانی است."),
  grid: z.string().max(120).optional(),
});

const replySchema = z.object({
  text: z.string().trim().min(1, "پاسخ خالی است.").max(1000, "پاسخ بیش از حد طولانی است."),
});

function extractHashtags(text) {
  const found = [];
  const src = String(text || "");
  let match;
  HASHTAG_RE.lastIndex = 0;
  while ((match = HASHTAG_RE.exec(src)) !== null) {
    found.push(match[1]);
  }
  return found;
}

function loadScrollsList(userId, tag = "", limit = 60, db = getDb()) {
  const rows = tag
    ? db.prepare(`
        SELECT s.*, u.display_name AS author_name, u.username AS author_username,
               EXISTS(SELECT 1 FROM scroll_likes l WHERE l.scroll_id = s.id AND l.user_id = ?) AS liked,
               EXISTS(SELECT 1 FROM scrolls r WHERE r.repost_of_id = s.id AND r.author_id = ? AND r.deleted_at IS NULL) AS reposted
        FROM scrolls s
        JOIN users u ON u.id = s.author_id
        WHERE s.deleted_at IS NULL
          AND (
            s.body LIKE ?
            OR EXISTS (SELECT 1 FROM scrolls orig WHERE orig.id = s.repost_of_id AND orig.body LIKE ?)
          )
        ORDER BY s.created_at DESC
        LIMIT ?
      `).all(userId, userId, `%${tag}%`, `%${tag}%`, limit)
    : db.prepare(`
        SELECT s.*, u.display_name AS author_name, u.username AS author_username,
               EXISTS(SELECT 1 FROM scroll_likes l WHERE l.scroll_id = s.id AND l.user_id = ?) AS liked,
               EXISTS(SELECT 1 FROM scrolls r WHERE r.repost_of_id = s.id AND r.author_id = ? AND r.deleted_at IS NULL) AS reposted
        FROM scrolls s
        JOIN users u ON u.id = s.author_id
        WHERE s.deleted_at IS NULL
        ORDER BY s.created_at DESC
        LIMIT ?
      `).all(userId, userId, limit);

  if (!rows.length) return [];

  // Ensure any repost originals missing from the page are fetched too
  const presentIds = new Set(rows.map((r) => r.id));
  const missingOriginalIds = [...new Set(rows.map((r) => r.repost_of_id).filter((id) => id && !presentIds.has(id)))];
  let allTargetIds = rows.map((r) => r.id);
  const originalsById = new Map();
  if (missingOriginalIds.length) {
    const placeholders = missingOriginalIds.map(() => "?").join(",");
    const extra = db.prepare(`
      SELECT s.*, u.display_name AS author_name, u.username AS author_username,
             EXISTS(SELECT 1 FROM scroll_likes l WHERE l.scroll_id = s.id AND l.user_id = ?) AS liked,
             EXISTS(SELECT 1 FROM scrolls r WHERE r.repost_of_id = s.id AND r.author_id = ? AND r.deleted_at IS NULL) AS reposted
      FROM scrolls s
      JOIN users u ON u.id = s.author_id
      WHERE s.id IN (${placeholders}) AND s.deleted_at IS NULL
    `).all(userId, userId, ...missingOriginalIds);
    for (const row of extra) originalsById.set(row.id, row);
    allTargetIds = [...allTargetIds, ...extra.map((r) => r.id)];
  }

  const replyPlaceholders = allTargetIds.map(() => "?").join(",");
  const replyRows = db.prepare(`
    SELECT r.*, u.display_name AS author_name, u.username AS author_username
    FROM scroll_replies r
    JOIN users u ON u.id = r.author_id
    WHERE r.scroll_id IN (${replyPlaceholders})
    ORDER BY r.created_at ASC
  `).all(...allTargetIds);
  const repliesByScroll = new Map();
  for (const r of replyRows) {
    const list = repliesByScroll.get(r.scroll_id) || [];
    list.push({
      id: r.id,
      author: r.author_name || r.author_username || "جادوگر",
      house: r.house,
      text: r.body,
      time: faTimeLabel(r.created_at),
    });
    repliesByScroll.set(r.scroll_id, list);
  }

  const format = (row) => ({
    id: row.id,
    authorId: row.author_id,
    author: row.author_name || row.author_username || "جادوگر",
    house: row.house,
    time: faTimeLabel(row.created_at),
    createdAt: row.created_at,
    text: row.body,
    grid: row.grid || "",
    likes: Number(row.likes_count) || 0,
    liked: Boolean(row.liked),
    reposts: Number(row.reposts_count) || 0,
    reposted: Boolean(row.reposted),
    repostOf: row.repost_of_id || null,
    replies: repliesByScroll.get(row.id) || [],
  });

  const formattedMap = new Map();
  for (const row of rows) formattedMap.set(row.id, format(row));
  for (const [id, row] of originalsById) formattedMap.set(id, format(row));

  return rows.map((row) => {
    const item = formattedMap.get(row.id);
    if (item.repostOf && formattedMap.has(item.repostOf)) {
      item.original = formattedMap.get(item.repostOf);
    }
    return item;
  });
}

router.get("/hashtags", (req, res) => {
  const q = String(req.query.q || "").trim().replace(/^#/, "").toLowerCase();
  const db = getDb();
  const rows = db.prepare(`
    SELECT body FROM scrolls WHERE deleted_at IS NULL AND body LIKE '%#%' ORDER BY created_at DESC LIMIT 500
  `).all();
  const counts = new Map();
  for (const row of rows) {
    const seen = new Set(extractHashtags(row.body));
    for (const tag of seen) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  let hashtags = Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "fa"));
  if (q) {
    hashtags = hashtags.filter((item) => item.tag.toLowerCase().includes(q));
  }
  res.json({ ok: true, hashtags: hashtags.slice(0, 20) });
});

router.get("/", (req, res) => {
  const tag = String(req.query.tag || "").trim().slice(0, 60);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || "60"), 10) || 60));
  const scrolls = loadScrollsList(req.user.id, tag, limit, getDb());
  res.json({ ok: true, scrolls });
});

router.post("/", requireNotBanned("scrolls"), validate(createScrollSchema), (req, res, next) => {
  try {
    if (countWords(req.body.text) > MAX_SCROLL_WORDS) {
      throw new AppError(400, `هر طومار حداکثر ${MAX_SCROLL_WORDS} کلمه می‌تواند داشته باشد.`, { field: "text" });
    }
    const db = getDb();
    const id = makeId("scr");
    const house = effectiveHouse(req.user);
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO scrolls (id, author_id, house, body, grid, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, req.user.id, house, req.body.text, String(req.body.grid || ""), now);

    const questUpdate = advanceUserQuest(req.user.id, "tweet", 1, null, todayKey(), db);
    const scrolls = loadScrollsList(req.user.id, "", 60, db);
    const created = scrolls.find((s) => s.id === id) || null;
    res.status(201).json({ ok: true, post: created, scrolls, questUpdate });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/like", requireNotBanned("scrolls"), (req, res, next) => {
  try {
    const db = getDb();
    const outcome = withTransaction((tx) => {
      const target = tx.prepare("SELECT id, repost_of_id, likes_count FROM scrolls WHERE id = ? AND deleted_at IS NULL").get(req.params.id);
      if (!target) throw new AppError(404, "طومار پیدا نشد.");
      const targetId = target.repost_of_id || target.id;
      const existing = tx.prepare("SELECT 1 FROM scroll_likes WHERE scroll_id = ? AND user_id = ?").get(targetId, req.user.id);
      if (existing) {
        tx.prepare("DELETE FROM scroll_likes WHERE scroll_id = ? AND user_id = ?").run(targetId, req.user.id);
        tx.prepare("UPDATE scrolls SET likes_count = MAX(0, likes_count - 1) WHERE id = ?").run(targetId);
        return { liked: false, id: targetId };
      }
      tx.prepare("INSERT INTO scroll_likes (scroll_id, user_id, created_at) VALUES (?, ?, ?)").run(targetId, req.user.id, new Date().toISOString());
      tx.prepare("UPDATE scrolls SET likes_count = likes_count + 1 WHERE id = ?").run(targetId);
      return { liked: true, id: targetId };
    }, db);

    res.json({ ok: true, ...outcome, scrolls: loadScrollsList(req.user.id, "", 60, db) });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/repost", requireNotBanned("scrolls"), (req, res, next) => {
  try {
    const db = getDb();
    const house = effectiveHouse(req.user);
    const outcome = withTransaction((tx) => {
      const target = tx.prepare("SELECT id, repost_of_id FROM scrolls WHERE id = ? AND deleted_at IS NULL").get(req.params.id);
      if (!target) throw new AppError(404, "طومار پیدا نشد.");
      const targetId = target.repost_of_id || target.id;
      const existing = tx.prepare(`
        SELECT id FROM scrolls WHERE repost_of_id = ? AND author_id = ? AND deleted_at IS NULL
      `).get(targetId, req.user.id);
      if (existing) {
        tx.prepare("DELETE FROM scrolls WHERE id = ?").run(existing.id);
        tx.prepare("UPDATE scrolls SET reposts_count = MAX(0, reposts_count - 1) WHERE id = ?").run(targetId);
        return { reposted: false, id: targetId };
      }
      tx.prepare(`
        INSERT INTO scrolls (id, author_id, house, body, grid, repost_of_id, created_at)
        VALUES (?, ?, ?, '', '', ?, ?)
      `).run(makeId("scr"), req.user.id, house, targetId, new Date().toISOString());
      tx.prepare("UPDATE scrolls SET reposts_count = reposts_count + 1 WHERE id = ?").run(targetId);
      return { reposted: true, id: targetId };
    }, db);

    res.json({ ok: true, ...outcome, scrolls: loadScrollsList(req.user.id, "", 60, db) });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/replies", requireNotBanned("scrolls"), validate(replySchema), (req, res, next) => {
  try {
    const db = getDb();
    const house = effectiveHouse(req.user);
    withTransaction((tx) => {
      const target = tx.prepare("SELECT id, repost_of_id FROM scrolls WHERE id = ? AND deleted_at IS NULL").get(req.params.id);
      if (!target) throw new AppError(404, "طومار پیدا نشد.");
      const targetId = target.repost_of_id || target.id;
      tx.prepare(`
        INSERT INTO scroll_replies (id, scroll_id, author_id, house, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(makeId("rep"), targetId, req.user.id, house, req.body.text, new Date().toISOString());
      tx.prepare("UPDATE scrolls SET replies_count = replies_count + 1 WHERE id = ?").run(targetId);
    }, db);

    res.status(201).json({ ok: true, scrolls: loadScrollsList(req.user.id, "", 60, db) });
  } catch (err) {
    next(err);
  }
});

export default router;
