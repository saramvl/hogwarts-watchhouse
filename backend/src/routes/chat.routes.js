import { Router } from "express";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { makeId } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { faTimeLabel, isHouse, todayKey } from "../lib/normalize.js";
import { effectiveHouse, requireHouse } from "../middleware/auth.js";
import { requireNotBanned } from "../middleware/ban.js";
import { validate } from "../middleware/validate.js";
import { advanceUserQuest } from "../services/progression.js";

export function createChatRouter(getRealtime) {
  const router = Router();
  router.use(requireHouse);

  const sendSchema = z.object({
    channel: z.enum(["global", "house", "private"]),
    peerId: z.string().trim().max(80).optional(),
    text: z.string().trim().min(1, "متن پیام را بنویس.").max(280, "پیام نباید بیشتر از ۲۸۰ نویسه باشد."),
  });

  const reportSchema = z.object({
    messageId: z.string().trim().min(1).max(100),
    reason: z.enum(["spam", "harassment", "inappropriate", "other"]),
    details: z.string().max(1000).optional(),
  });

  function formatMsg(row, currentUserId) {
    return {
      id: row.id,
      channel: row.channel,
      authorId: row.sender_id,
      author: row.sender_name || row.sender_username || "جادوگر",
      username: row.sender_username || "",
      house: row.house || row.sender_house || "gryffindor",
      peerId: row.recipient_id || "",
      time: faTimeLabel(row.created_at),
      createdAt: row.created_at,
      text: row.body,
      mine: row.sender_id === currentUserId,
    };
  }

  router.get("/contacts", (req, res) => {
    const db = getDb();
    const rows = db.prepare(`
      SELECT id, username, display_name AS name, house
      FROM users
      WHERE id != ?
        AND role = 'member'
        AND house IS NOT NULL
      ORDER BY is_seed DESC, display_name ASC
      LIMIT 60
    `).all(req.user.id);
    const contacts = rows.map((r) => ({
      id: r.id,
      username: r.username,
      name: r.name || r.username,
      house: r.house || "gryffindor",
    }));
    res.json({ ok: true, contacts });
  });

  router.get("/messages", (req, res, next) => {
    try {
      const db = getDb();
      const channel = ["global", "house", "private"].includes(req.query.channel)
        ? req.query.channel
        : "global";
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || "60"), 10) || 60));
      const house = effectiveHouse(req.user);

      let rows = [];
      if (channel === "global") {
        rows = db.prepare(`
          SELECT m.*, u.display_name AS sender_name, u.username AS sender_username, u.house AS sender_house
          FROM chat_messages m
          JOIN users u ON u.id = m.sender_id
          WHERE m.channel = 'global' AND m.deleted_at IS NULL
          ORDER BY m.created_at DESC
          LIMIT ?
        `).all(limit).reverse();
      } else if (channel === "house") {
        rows = db.prepare(`
          SELECT m.*, u.display_name AS sender_name, u.username AS sender_username, u.house AS sender_house
          FROM chat_messages m
          JOIN users u ON u.id = m.sender_id
          WHERE m.channel = 'house' AND m.house = ? AND m.deleted_at IS NULL
          ORDER BY m.created_at DESC
          LIMIT ?
        `).all(house, limit).reverse();
      } else {
        const peerId = String(req.query.peerId || "").trim();
        if (!peerId) throw new AppError(400, "مخاطب گفت‌وگوی خصوصی مشخص نیست.");
        rows = db.prepare(`
          SELECT m.*, u.display_name AS sender_name, u.username AS sender_username, u.house AS sender_house
          FROM chat_messages m
          JOIN users u ON u.id = m.sender_id
          WHERE m.channel = 'private'
            AND m.deleted_at IS NULL
            AND (
              (m.sender_id = ? AND m.recipient_id = ?)
              OR (m.sender_id = ? AND m.recipient_id = ?)
            )
          ORDER BY m.created_at DESC
          LIMIT ?
        `).all(req.user.id, peerId, peerId, req.user.id, limit).reverse();
      }

      res.json({
        ok: true,
        channel,
        messages: rows.map((r) => formatMsg(r, req.user.id)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/messages", requireNotBanned("chat"), validate(sendSchema), (req, res, next) => {
    try {
      const db = getDb();
      const { channel, text } = req.body;
      const myHouse = effectiveHouse(req.user);
      let targetHouse = null;
      let recipientId = null;

      if (channel === "house") {
        targetHouse = myHouse;
      } else if (channel === "private") {
        const peerId = String(req.body.peerId || "").trim();
        if (!peerId || peerId === req.user.id) {
          throw new AppError(400, "مخاطب معتبر انتخاب کن.");
        }
        const peer = db.prepare("SELECT id FROM users WHERE id = ?").get(peerId);
        if (!peer) throw new AppError(404, "مخاطب پیدا نشد.");
        recipientId = peer.id;
      }

      const id = makeId("msg");
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO chat_messages (id, channel, house, sender_id, recipient_id, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, channel, channel === "house" ? targetHouse : myHouse, req.user.id, recipientId, text, now);

      const row = db.prepare(`
        SELECT m.*, u.display_name AS sender_name, u.username AS sender_username, u.house AS sender_house
        FROM chat_messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.id = ?
      `).get(id);

      let questUpdate = null;
      if (channel === "global") {
        questUpdate = advanceUserQuest(req.user.id, "globalChat", 1, null, todayKey(), db);
      }

      const formatted = formatMsg(row, req.user.id);
      const realtime = getRealtime?.();
      if (realtime) {
        realtime.broadcastChat({
          channel,
          house: channel === "house" ? targetHouse : myHouse,
          senderId: req.user.id,
          recipientId,
          message: { ...formatted, mine: false },
        });
      }

      res.status(201).json({
        ok: true,
        message: formatted,
        questUpdate,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/reports", validate(reportSchema), (req, res, next) => {
    try {
      const db = getDb();
      const msg = db.prepare(`
        SELECT m.*, u.display_name AS author_name, u.username AS author_username, u.house AS author_house
        FROM chat_messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.id = ? AND m.deleted_at IS NULL
      `).get(req.body.messageId);
      if (!msg) throw new AppError(404, "پیام موردنظر پیدا نشد.");

      const reportHouse = isHouse(msg.house) ? msg.house : (isHouse(msg.author_house) ? msg.author_house : null);
      const id = makeId("rpt");
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO moderation_reports (
          id, message_id, channel, author_id, author_name, house,
          reporter_id, reporter_name, reason, details, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
      `).run(
        id,
        msg.id,
        msg.channel,
        msg.sender_id,
        msg.author_name || msg.author_username || "کاربر",
        reportHouse,
        req.user.id,
        req.user.display_name || req.user.username,
        req.body.reason,
        String(req.body.details || "").trim().slice(0, 1000),
        now
      );

      res.status(201).json({
        ok: true,
        report: {
          id,
          messageId: msg.id,
          channel: msg.channel,
          status: "open",
          createdAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
