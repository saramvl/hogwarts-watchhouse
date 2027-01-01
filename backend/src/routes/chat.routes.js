import { Router } from "express";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { makeId } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { faTimeLabel, isHouse, todayKey } from "../lib/normalize.js";
import { effectiveHouse, requireHouse } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { getActiveBanForUser } from "../services/moderation.js";
import { advanceUserQuest } from "../services/progression.js";

export function createChatRouter(getRealtime) {
  const router = Router();
  router.use(requireHouse);

  const sendSchema = z.object({
    channel: z.enum(["global", "house", "private"]),
    peerId: z.string().trim().max(80).optional(),
    replyToId: z.string().trim().max(80).optional().nullable(),
    text: z.string().trim().min(1, "متن پیام را بنویس.").max(1000, "پیام بیش از حد طولانی است."),
  });

  const reportSchema = z.object({
    messageId: z.string().trim().min(1).max(100),
    reason: z.enum(["spam", "harassment", "inappropriate", "other"]),
    details: z.string().max(1000).optional(),
  });

  const SELECT_WITH_META = `
    SELECT m.*,
           u.display_name AS sender_name,
           u.username AS sender_username,
           u.house AS sender_house,
           rm.body AS reply_body,
           ru.display_name AS reply_author_name,
           ru.username AS reply_author_username,
           ru.house AS reply_house
    FROM chat_messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN chat_messages rm ON rm.id = m.reply_to_id AND rm.deleted_at IS NULL
    LEFT JOIN users ru ON ru.id = rm.sender_id
  `;

  function formatMsg(row, currentUserId) {
    const isSaved = row.channel === "private" && row.sender_id === currentUserId && row.recipient_id === currentUserId;
    return {
      id: row.id,
      channel: row.channel,
      authorId: row.sender_id,
      author: row.sender_name || row.sender_username || "جادوگر",
      username: row.sender_username || "",
      house: row.house || row.sender_house || "gryffindor",
      peerId: isSaved ? "saved" : (row.recipient_id || ""),
      saved: isSaved,
      time: faTimeLabel(row.created_at),
      createdAt: row.created_at,
      text: row.body,
      mine: row.sender_id === currentUserId,
      replyTo: row.reply_to_id && row.reply_body
        ? {
            id: row.reply_to_id,
            author: row.reply_author_name || row.reply_author_username || "جادوگر",
            house: row.reply_house || "gryffindor",
            text: String(row.reply_body).slice(0, 120),
          }
        : null,
    };
  }

  // Search members by @username (ID) or display name to start a private DM
  router.get("/users/search", (req, res) => {
    const q = String(req.query.q || "").trim().replace(/^@/, "").slice(0, 64);
    if (!q) {
      res.json({ ok: true, users: [] });
      return;
    }
    const db = getDb();
    const pattern = `%${q}%`;
    const rows = db.prepare(`
      SELECT id, username, display_name AS name, house
      FROM users
      WHERE id != ?
        AND house IS NOT NULL
        AND (username LIKE ? OR display_name LIKE ?)
      ORDER BY
        CASE WHEN LOWER(username) = LOWER(?) THEN 0
             WHEN LOWER(username) LIKE LOWER(?) THEN 1
             ELSE 2 END,
        username ASC
      LIMIT 20
    `).all(req.user.id, pattern, pattern, q, `${q}%`);

    res.json({
      ok: true,
      users: rows.map((r) => ({
        id: r.id,
        username: r.username,
        name: r.name || r.username,
        house: r.house || "gryffindor",
      })),
    });
  });

  router.get("/contacts", (req, res) => {
    const db = getDb();
    // Pinned Saved Letters always first
    const savedContact = {
      id: "saved",
      username: req.user.username,
      name: "Saved Letters",
      house: effectiveHouse(req.user) || "gryffindor",
      saved: true,
      pinned: true,
    };

    // Include users with existing DM threads + seeded iconic contacts
    const rows = db.prepare(`
      SELECT DISTINCT u.id, u.username, u.display_name AS name, u.house,
        (SELECT MAX(cm.created_at) FROM chat_messages cm
         WHERE cm.channel = 'private' AND cm.deleted_at IS NULL
           AND ((cm.sender_id = ? AND cm.recipient_id = u.id) OR (cm.sender_id = u.id AND cm.recipient_id = ?))) AS last_at
      FROM users u
      WHERE u.id != ?
        AND u.house IS NOT NULL
        AND (
          EXISTS (
            SELECT 1 FROM chat_messages cm
            WHERE cm.channel = 'private' AND cm.deleted_at IS NULL
              AND ((cm.sender_id = ? AND cm.recipient_id = u.id) OR (cm.sender_id = u.id AND cm.recipient_id = ?))
          )
          OR u.is_seed = 1
        )
      ORDER BY (last_at IS NULL) ASC, last_at DESC, u.display_name ASC
      LIMIT 40
    `).all(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);

    const contacts = [
      savedContact,
      ...rows.map((r) => ({
        id: r.id,
        username: r.username,
        name: r.name || r.username,
        house: r.house || "gryffindor",
        saved: false,
      })),
    ];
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
          ${SELECT_WITH_META}
          WHERE m.channel = 'global' AND m.deleted_at IS NULL
          ORDER BY m.created_at DESC
          LIMIT ?
        `).all(limit).reverse();
      } else if (channel === "house") {
        rows = db.prepare(`
          ${SELECT_WITH_META}
          WHERE m.channel = 'house' AND m.house = ? AND m.deleted_at IS NULL
          ORDER BY m.created_at DESC
          LIMIT ?
        `).all(house, limit).reverse();
      } else {
        const peerId = String(req.query.peerId || "").trim();
        if (!peerId) throw new AppError(400, "مخاطب گفت‌وگوی خصوصی مشخص نیست.");
        const targetId = peerId === "saved" ? req.user.id : peerId;
        if (targetId === req.user.id) {
          rows = db.prepare(`
            ${SELECT_WITH_META}
            WHERE m.channel = 'private'
              AND m.deleted_at IS NULL
              AND m.sender_id = ?
              AND m.recipient_id = ?
            ORDER BY m.created_at DESC
            LIMIT ?
          `).all(req.user.id, req.user.id, limit).reverse();
        } else {
          rows = db.prepare(`
            ${SELECT_WITH_META}
            WHERE m.channel = 'private'
              AND m.deleted_at IS NULL
              AND (
                (m.sender_id = ? AND m.recipient_id = ?)
                OR (m.sender_id = ? AND m.recipient_id = ?)
              )
            ORDER BY m.created_at DESC
            LIMIT ?
          `).all(req.user.id, targetId, targetId, req.user.id, limit).reverse();
        }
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

  router.post("/messages", validate(sendSchema), (req, res, next) => {
    try {
      const db = getDb();
      const { channel, text, replyToId } = req.body;
      // Bans apply only to Great Hall (global) and house group chats — never to private DMs or Saved Letters
      if (channel === "global" || channel === "house") {
        const ban = getActiveBanForUser(req.user.id, "chat", Date.now(), db);
        if (ban) {
          throw new AppError(403, "بن چت گروهی و تالار بزرگ فعال است.", {
            code: "BANNED",
            details: { ban },
          });
        }
      }
      const myHouse = effectiveHouse(req.user);
      let targetHouse = null;
      let recipientId = null;
      let isSaved = false;

      if (channel === "house") {
        targetHouse = myHouse;
      } else if (channel === "private") {
        const rawPeer = String(req.body.peerId || "").trim();
        if (!rawPeer) throw new AppError(400, "مخاطب معتبر انتخاب کن.");
        if (rawPeer === "saved" || rawPeer === req.user.id) {
          recipientId = req.user.id;
          isSaved = true;
        } else {
          const peer = db.prepare("SELECT id FROM users WHERE id = ? OR LOWER(username) = LOWER(?)").get(rawPeer, rawPeer.replace(/^@/, ""));
          if (!peer) throw new AppError(404, "مخاطب پیدا نشد.");
          recipientId = peer.id;
          isSaved = peer.id === req.user.id;
        }
      }

      // Validate reply target if provided
      let validReplyToId = null;
      if (replyToId) {
        const target = db.prepare("SELECT id, channel, house, sender_id, recipient_id FROM chat_messages WHERE id = ? AND deleted_at IS NULL").get(replyToId);
        if (target && target.channel === channel) {
          const sameRoom =
            channel === "global" ||
            (channel === "house" && target.house === myHouse) ||
            (channel === "private" &&
              ((target.sender_id === req.user.id && target.recipient_id === recipientId) ||
               (target.sender_id === recipientId && target.recipient_id === req.user.id)));
          if (sameRoom) validReplyToId = target.id;
        }
      }

      const id = makeId("msg");
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO chat_messages (id, channel, house, sender_id, recipient_id, body, reply_to_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, channel, channel === "house" ? targetHouse : myHouse, req.user.id, recipientId, text, validReplyToId, now);

      const row = db.prepare(`${SELECT_WITH_META} WHERE m.id = ?`).get(id);

      let questUpdate = null;
      if (channel === "global") {
        questUpdate = advanceUserQuest(req.user.id, "globalChat", 1, null, todayKey(), db);
      }

      const formatted = formatMsg(row, req.user.id);
      const realtime = getRealtime?.();
      if (realtime && !isSaved) {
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
