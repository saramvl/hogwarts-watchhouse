import { Router } from "express";
import { z } from "zod";
import { getDb, withTransaction } from "../../db/index.js";
import { hashPassword, makeId, randomToken } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { HOUSE_IDS, HOUSE_META, cleanText, isHouse, nextSevenDays } from "../lib/normalize.js";
import { requireFullAdmin, requireStaff } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { formatBan } from "../services/moderation.js";
import { cleanQuestDef, getChallengeForDate, getQuestDefsForDate, getRiddleForDate } from "../services/progression.js";

const router = Router();
router.use(requireStaff);

const isFull = (req) => req.user.role === "full";
const scopedHouse = (req) => (isFull(req) ? null : req.user.admin_house);

function formatMember(row) {
  return {
    id: row.id,
    name: row.display_name || row.username,
    username: row.username || "",
    house: row.house || "gryffindor",
    points: Number(row.personal_points) || 0,
    galleons: Number(row.galleons) || 0,
    warningsCount: Number(row.warnings_count) || 0,
  };
}

function formatScoreLog(row) {
  return {
    id: row.id,
    type: row.target_type,
    target: row.target_type === "house" ? row.target_house : row.target_user_id,
    targetName: row.target_name,
    targetUsername: row.target_username || "",
    house: row.house || row.target_house || "",
    delta: Number(row.delta) || 0,
    before: Number(row.before_value) || 0,
    after: Number(row.after_value) || 0,
    reason: row.reason || "",
    actor: row.actor_name || "مدیر سایت",
    at: row.created_at,
  };
}

function formatReport(row) {
  return {
    id: row.id,
    messageId: row.message_id,
    channel: row.channel,
    author: row.author_name,
    house: row.house || "",
    reporter: row.reporter_name,
    reason: row.reason,
    details: row.details || "",
    status: row.status,
    createdAt: row.created_at,
    handledBy: row.handled_by_name || "",
    resolution: row.resolution || "",
    resolvedAt: row.resolved_at || "",
  };
}

function formatStaffReport(row) {
  return {
    id: row.id,
    reporterId: row.reporter_id,
    reporter: row.reporter_name,
    house: row.house || "",
    targetName: row.target_name || "",
    messageId: row.message_id || "",
    reason: row.reason,
    details: row.details || "",
    status: row.status,
    handledBy: row.handled_by_name || "",
    resolution: row.resolution || "",
    resolvedAt: row.resolved_at || "",
    createdAt: row.created_at,
  };
}

function formatGalleonLog(row) {
  return {
    id: row.id,
    scope: row.scope,
    targetName: row.target_name,
    amount: Number(row.amount) || 0,
    reason: row.reason || "",
    actor: row.actor_name || "مدیر سایت",
    at: row.created_at,
  };
}

function formatWarning(row) {
  return {
    id: row.id,
    memberId: row.user_id,
    targetName: row.target_name,
    targetUsername: row.target_username || "",
    house: row.house || "",
    severity: row.severity,
    reason: row.reason,
    actor: row.actor_name || "مدیر سایت",
    at: row.created_at,
  };
}

function fetchMembers(req, db = getDb()) {
  const house = scopedHouse(req);
  const rows = house
    ? db.prepare(`
        SELECT u.*,
          (SELECT COUNT(*) FROM warnings w WHERE w.user_id = u.id) AS warnings_count
        FROM users u
        WHERE u.role = 'member' AND u.house = ?
        ORDER BY u.display_name ASC
      `).all(house)
    : db.prepare(`
        SELECT u.*,
          (SELECT COUNT(*) FROM warnings w WHERE w.user_id = u.id) AS warnings_count
        FROM users u
        WHERE u.role = 'member' AND u.house IS NOT NULL
        ORDER BY CASE u.house
          WHEN 'gryffindor' THEN 0
          WHEN 'hufflepuff' THEN 1
          WHEN 'ravenclaw' THEN 2
          WHEN 'slytherin' THEN 3
          ELSE 4 END, u.display_name ASC
      `).all();
  return rows.map(formatMember);
}

router.get("/state", (req, res) => {
  const db = getDb();
  const house = scopedHouse(req);
  const days = nextSevenDays();

  const housesRows = db.prepare("SELECT id, points FROM houses").all();
  const housePoints = Object.fromEntries(HOUSE_IDS.map((id) => [id, 0]));
  for (const r of housesRows) housePoints[r.id] = Number(r.points) || 0;

  const challenges = {};
  const riddles = {};
  let scoreLogRows = [];
  let warningRows = [];
  let reportRows = [];
  let banRows = [];
  let galleonLogRows = [];
  let staffReportRows = [];

  if (isFull(req)) {
    for (const date of days) {
      const ch = getChallengeForDate(date, db);
      if (ch) challenges[date] = ch;
      const rd = getRiddleForDate(date, db);
      if (rd.custom) riddles[date] = rd;
    }
    scoreLogRows = db.prepare("SELECT * FROM score_logs ORDER BY created_at DESC LIMIT 200").all();
    warningRows = db.prepare("SELECT * FROM warnings ORDER BY created_at DESC LIMIT 500").all();
    reportRows = db.prepare("SELECT * FROM moderation_reports ORDER BY created_at DESC LIMIT 500").all();
    banRows = db.prepare("SELECT * FROM bans ORDER BY created_at DESC LIMIT 500").all();
    galleonLogRows = db.prepare("SELECT * FROM galleon_logs ORDER BY created_at DESC LIMIT 200").all();
    staffReportRows = db.prepare("SELECT * FROM staff_reports ORDER BY created_at DESC LIMIT 500").all();
  } else {
    // House moderators currently only send direct reports to Dumbledore and view their own sent reports
    staffReportRows = db.prepare("SELECT * FROM staff_reports WHERE reporter_id = ? ORDER BY created_at DESC LIMIT 200").all(req.user.id);
    reportRows = db.prepare("SELECT * FROM moderation_reports WHERE house = ? ORDER BY created_at DESC LIMIT 200").all(house);
  }

  res.json({
    ok: true,
    days,
    housePoints,
    challenges,
    riddles,
    members: fetchMembers(req, db),
    scoreLog: scoreLogRows.map(formatScoreLog),
    warnings: warningRows.map(formatWarning),
    reports: reportRows.map(formatReport),
    staffReports: staffReportRows.map(formatStaffReport),
    galleonLog: galleonLogRows.map(formatGalleonLog),
    bans: banRows.map(formatBan),
  });
});

// ─── Direct Staff Reports to Dumbledore (allowed for both house moderators & full admin) ───
const staffReportSchema = z.object({
  targetName: z.string().trim().max(120).optional(),
  messageId: z.string().trim().max(100).optional(),
  reason: z.enum(["spam", "harassment", "inappropriate", "other"]),
  details: z.string().trim().min(1, "توضیح گزارش را بنویس.").max(1000),
});

router.post("/staff-reports", validate(staffReportSchema), (req, res) => {
  const db = getDb();
  const id = makeId("srpt");
  const now = new Date().toISOString();
  const house = isHouse(req.user.admin_house) ? req.user.admin_house : null;
  db.prepare(`
    INSERT INTO staff_reports (
      id, reporter_id, reporter_name, house, target_name, message_id, reason, details, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
  `).run(
    id,
    req.user.id,
    req.user.username,
    house,
    cleanText(req.body.targetName || "", 120),
    cleanText(req.body.messageId || "", 100) || null,
    req.body.reason,
    req.body.details,
    now
  );
  const row = db.prepare("SELECT * FROM staff_reports WHERE id = ?").get(id);
  res.status(201).json({ ok: true, report: formatStaffReport(row) });
});

const resolveReportSchema = z.object({
  status: z.enum(["open", "resolved", "dismissed"]),
  resolution: z.string().max(1000).optional(),
});

router.patch("/staff-reports/:id", requireFullAdmin, validate(resolveReportSchema), (req, res, next) => {
  try {
    const db = getDb();
    const report = db.prepare("SELECT * FROM staff_reports WHERE id = ?").get(req.params.id);
    if (!report) throw new AppError(404, "گزارش پیدا نشد.");
    const now = new Date().toISOString();
    const resolvedAt = req.body.status === "open" ? null : now;
    db.prepare(`
      UPDATE staff_reports
      SET status = ?, handled_by_id = ?, handled_by_name = ?, resolution = ?, resolved_at = ?
      WHERE id = ?
    `).run(req.body.status, req.user.id, req.user.username, cleanText(req.body.resolution || "", 1000), resolvedAt, report.id);
    const updated = db.prepare("SELECT * FROM staff_reports WHERE id = ?").get(report.id);
    res.json({ ok: true, report: formatStaffReport(updated) });
  } catch (err) {
    next(err);
  }
});

// ─── Challenges (Full admin only) ───
const challengeSchema = z.object({
  title: z.string().trim().min(1).max(180),
  description: z.string().max(1000).optional(),
  quests: z.array(z.object({
    id: z.string().trim().min(1).max(60),
    title: z.string().trim().min(1).max(180),
    target: z.union([z.number(), z.string()]),
    unit: z.string().max(40).optional(),
    reward: z.union([z.number(), z.string()]),
    galleons: z.union([z.number(), z.string()]).optional(),
    step: z.union([z.number(), z.string()]).optional(),
    icon: z.string().max(12).optional(),
  })).min(1).max(10),
});

router.put("/challenges/:date", requireFullAdmin, validate(challengeSchema), (req, res, next) => {
  try {
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError(400, "تاریخ نامعتبر است.");
    const quests = req.body.quests.map((q, idx) => cleanQuestDef({ ...q, galleons: 0 }, idx));
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO daily_challenges (date_key, title, description, quests_json, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(date_key) DO UPDATE SET
        title = excluded.title,
        description = excluded.description,
        quests_json = excluded.quests_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `).run(date, cleanText(req.body.title, 180), cleanText(req.body.description || "", 1000), JSON.stringify(quests), req.user.id, now);
    res.json({ ok: true, challenge: getChallengeForDate(date), quests: getQuestDefsForDate(date) });
  } catch (err) {
    next(err);
  }
});

// ─── Riddles (Full admin only) ───
const riddleSchema = z.object({
  q: z.string().trim().min(1, "متن معما لازم است.").max(1200),
  hint: z.string().max(1000).optional(),
  answers: z.array(z.string().trim().min(1).max(180)).min(1, "حداقل یک پاسخ درست لازم است.").max(20),
  reward: z.union([z.number(), z.string()]).optional(),
  galleons: z.union([z.number(), z.string()]).optional(),
});

router.put("/riddles/:date", requireFullAdmin, validate(riddleSchema), (req, res, next) => {
  try {
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError(400, "تاریخ نامعتبر است.");
    const reward = Math.max(0, Math.min(1000000, Math.trunc(Number(req.body.reward ?? 30) || 0)));
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO daily_riddles (date_key, question, hint, answers_json, reward, galleons, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?)
      ON CONFLICT(date_key) DO UPDATE SET
        question = excluded.question,
        hint = excluded.hint,
        answers_json = excluded.answers_json,
        reward = excluded.reward,
        galleons = 0,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `).run(date, req.body.q, cleanText(req.body.hint || "", 1000), JSON.stringify(req.body.answers), reward, req.user.id, now);
    res.json({ ok: true, riddle: getRiddleForDate(date) });
  } catch (err) {
    next(err);
  }
});

// ─── Members ───
const createMemberSchema = z.object({
  name: z.string().trim().min(1, "نام عضو را وارد کن.").max(120),
  username: z.string().trim().max(64).optional(),
  house: z.enum(["gryffindor", "hufflepuff", "ravenclaw", "slytherin"]),
  points: z.union([z.number(), z.string()]).optional(),
});

router.get("/members", (req, res) => {
  res.json({ ok: true, members: fetchMembers(req) });
});

router.post("/members", requireFullAdmin, validate(createMemberSchema), async (req, res, next) => {
  try {
    const db = getDb();
    const rawUsername = String(req.body.username || "").trim().replace(/^@/, "");
    const username = rawUsername || `member_${randomToken(6).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    if (!/^[A-Za-z0-9_]{3,64}$/.test(username)) {
      throw new AppError(400, "نام کاربری عضو معتبر نیست.");
    }
    if (db.prepare("SELECT id FROM users WHERE username = ?").get(username)) {
      throw new AppError(409, "این نام کاربری برای عضو دیگری ثبت شده است.");
    }
    const id = makeId("usr");
    const points = Math.max(0, Math.min(1000000000, Math.trunc(Number(req.body.points) || 0)));
    const now = new Date().toISOString();
    const pwHash = await hashPassword(randomToken(24));
    db.prepare(`
      INSERT INTO users (
        id, username, email, password_hash, role, admin_house, house,
        display_name, personal_points, galleons, streak, is_seed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'member', NULL, ?, ?, ?, 50, 0, 1, ?, ?)
    `).run(id, username, `${username.toLowerCase()}@member.watchhouse.local`, pwHash, req.body.house, req.body.name, points, now, now);

    const row = db.prepare("SELECT u.*, 0 AS warnings_count FROM users u WHERE u.id = ?").get(id);
    res.status(201).json({ ok: true, member: formatMember(row) });
  } catch (err) {
    next(err);
  }
});

// ─── Points (Full admin only for now) ───
const pointsSchema = z.object({
  amount: z.union([z.number(), z.string()]),
  reason: z.string().trim().min(1, "دلیل تغییر امتیاز را بنویس.").max(500),
});

router.post("/members/:id/points", requireFullAdmin, validate(pointsSchema), (req, res, next) => {
  try {
    const amount = Math.trunc(Number(req.body.amount));
    if (!Number.isFinite(amount) || amount === 0) {
      throw new AppError(400, "مقدار امتیاز باید عددی غیر صفر باشد.");
    }
    const db = getDb();
    const outcome = withTransaction((tx) => {
      const member = tx.prepare("SELECT * FROM users WHERE id = ? AND role = 'member'").get(req.params.id);
      if (!member) throw new AppError(404, "عضو موردنظر پیدا نشد.");
      const before = Number(member.personal_points) || 0;
      const after = Math.max(0, before + amount);
      const now = new Date().toISOString();
      tx.prepare("UPDATE users SET personal_points = ?, updated_at = ? WHERE id = ?").run(after, now, member.id);
      tx.prepare(`
        INSERT INTO score_logs (
          id, target_type, target_user_id, target_house, target_name, target_username,
          house, delta, before_value, after_value, reason, actor_id, actor_name, created_at
        ) VALUES (?, 'member', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        makeId("score"),
        member.id,
        member.display_name || member.username,
        member.username,
        member.house,
        after - before,
        before,
        after,
        req.body.reason,
        req.user.id,
        req.user.username,
        now
      );
      const updated = tx.prepare(`
        SELECT u.*, (SELECT COUNT(*) FROM warnings w WHERE w.user_id = u.id) AS warnings_count
        FROM users u WHERE u.id = ?
      `).get(member.id);
      return { member: formatMember(updated), points: after };
    }, db);

    res.json({ ok: true, ...outcome });
  } catch (err) {
    next(err);
  }
});

router.post("/houses/:houseId/points", requireFullAdmin, validate(pointsSchema), (req, res, next) => {
  try {
    const houseId = req.params.houseId;
    if (!isHouse(houseId)) throw new AppError(400, "گروه نامعتبر است.");
    const amount = Math.trunc(Number(req.body.amount));
    if (!Number.isFinite(amount) || amount === 0) {
      throw new AppError(400, "مقدار امتیاز باید عددی غیر صفر باشد.");
    }
    const db = getDb();
    const outcome = withTransaction((tx) => {
      const house = tx.prepare("SELECT * FROM houses WHERE id = ?").get(houseId);
      const before = Number(house?.points) || 0;
      const after = Math.max(0, before + amount);
      const now = new Date().toISOString();
      tx.prepare("UPDATE houses SET points = ?, updated_at = ? WHERE id = ?").run(after, now, houseId);
      tx.prepare(`
        INSERT INTO score_logs (
          id, target_type, target_user_id, target_house, target_name, target_username,
          house, delta, before_value, after_value, reason, actor_id, actor_name, created_at
        ) VALUES (?, 'house', NULL, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        makeId("score"),
        houseId,
        HOUSE_META[houseId].fa,
        houseId,
        after - before,
        before,
        after,
        req.body.reason,
        req.user.id,
        req.user.username,
        now
      );
      return { houseId, points: after };
    }, db);

    res.json({ ok: true, ...outcome });
  } catch (err) {
    next(err);
  }
});

// ─── Galleons manual grant (Dumbledore / Full admin only) ───
const galleonGrantSchema = z.object({
  amount: z.union([z.number(), z.string()]),
  reason: z.string().trim().min(1, "دلیل اعطای گالیون را بنویس.").max(500),
});

router.post("/galleons/grant-all", requireFullAdmin, validate(galleonGrantSchema), (req, res, next) => {
  try {
    const amount = Math.trunc(Number(req.body.amount));
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
      throw new AppError(400, "مقدار گالیون باید عددی مثبت باشد.");
    }
    const db = getDb();
    const now = new Date().toISOString();
    const affected = withTransaction((tx) => {
      const info = tx.prepare(`
        UPDATE users SET galleons = galleons + ?, updated_at = ? WHERE role = 'member'
      `).run(amount, now);
      tx.prepare(`
        INSERT INTO galleon_logs (id, scope, target_user_id, target_name, amount, reason, actor_id, actor_name, created_at)
        VALUES (?, 'all', NULL, 'همه اعضا', ?, ?, ?, ?, ?)
      `).run(makeId("gal"), amount, req.body.reason, req.user.id, req.user.username, now);
      return Number(info.changes) || 0;
    }, db);
    res.json({ ok: true, affected, amount });
  } catch (err) {
    next(err);
  }
});

router.post("/members/:id/galleons", requireFullAdmin, validate(galleonGrantSchema), (req, res, next) => {
  try {
    const amount = Math.trunc(Number(req.body.amount));
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100000) {
      throw new AppError(400, "مقدار گالیون نامعتبر است.");
    }
    const db = getDb();
    const outcome = withTransaction((tx) => {
      const member = tx.prepare("SELECT * FROM users WHERE id = ? AND role = 'member'").get(req.params.id);
      if (!member) throw new AppError(404, "عضو موردنظر پیدا نشد.");
      const before = Number(member.galleons) || 0;
      const after = Math.max(0, before + amount);
      const now = new Date().toISOString();
      tx.prepare("UPDATE users SET galleons = ?, updated_at = ? WHERE id = ?").run(after, now, member.id);
      tx.prepare(`
        INSERT INTO galleon_logs (id, scope, target_user_id, target_name, amount, reason, actor_id, actor_name, created_at)
        VALUES (?, 'member', ?, ?, ?, ?, ?, ?, ?)
      `).run(makeId("gal"), member.id, member.display_name || member.username, after - before, req.body.reason, req.user.id, req.user.username, now);
      const updated = tx.prepare(`
        SELECT u.*, (SELECT COUNT(*) FROM warnings w WHERE w.user_id = u.id) AS warnings_count
        FROM users u WHERE u.id = ?
      `).get(member.id);
      return { member: formatMember(updated), galleons: after };
    }, db);
    res.json({ ok: true, ...outcome });
  } catch (err) {
    next(err);
  }
});

// ─── Reports (Full admin resolves) ───
router.patch("/reports/:id", requireFullAdmin, validate(resolveReportSchema), (req, res, next) => {
  try {
    const db = getDb();
    const report = db.prepare("SELECT * FROM moderation_reports WHERE id = ?").get(req.params.id);
    if (!report) throw new AppError(404, "گزارش پیدا نشد.");
    const now = new Date().toISOString();
    const resolvedAt = req.body.status === "open" ? null : now;
    db.prepare(`
      UPDATE moderation_reports
      SET status = ?, handled_by_id = ?, handled_by_name = ?, resolution = ?, resolved_at = ?
      WHERE id = ?
    `).run(req.body.status, req.user.id, req.user.username, cleanText(req.body.resolution || "", 1000), resolvedAt, report.id);
    const updated = db.prepare("SELECT * FROM moderation_reports WHERE id = ?").get(report.id);
    res.json({ ok: true, report: formatReport(updated) });
  } catch (err) {
    next(err);
  }
});

// ─── Warnings (Full admin only for now) ───
const warningSchema = z.object({
  target: z.string().trim().min(1),
  severity: z.enum(["low", "medium", "high"]).default("medium"),
  reason: z.string().trim().min(1, "دلیل اخطار را بنویس.").max(1000),
});

router.post("/warnings", requireFullAdmin, validate(warningSchema), (req, res, next) => {
  try {
    const db = getDb();
    const member = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'member'").get(req.body.target);
    if (!member) throw new AppError(404, "عضو موردنظر برای اخطار پیدا نشد.");
    const id = makeId("warn");
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO warnings (id, user_id, target_name, target_username, house, severity, reason, actor_id, actor_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, member.id, member.display_name || member.username, member.username, member.house, req.body.severity, req.body.reason, req.user.id, req.user.username, now);
    const row = db.prepare("SELECT * FROM warnings WHERE id = ?").get(id);
    res.status(201).json({ ok: true, warning: formatWarning(row) });
  } catch (err) {
    next(err);
  }
});

// ─── Bans (Full admin only, supports minutes/hours/days) ───
const banSchema = z.object({
  target: z.string().trim().min(1),
  channel: z.enum(["chat", "scrolls", "both"]),
  duration: z.union([z.number(), z.string()]),
  unit: z.enum(["minutes", "hours", "days"]),
  reason: z.string().trim().min(1, "دلیل بن را بنویس.").max(1000),
});

const UNIT_MS = {
  minutes: 60_000,
  hours: 3600_000,
  days: 86400_000,
};

router.post("/bans", requireFullAdmin, validate(banSchema), (req, res, next) => {
  try {
    const db = getDb();
    const member = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'member'").get(req.body.target);
    if (!member) throw new AppError(404, "عضو موردنظر برای بن پیدا نشد.");
    const duration = Math.trunc(Number(req.body.duration));
    if (!Number.isFinite(duration) || duration < 1 || duration > 10000) {
      throw new AppError(400, "مدت بن را مشخص کن.");
    }
    const startsAt = Date.now();
    const expiresAt = startsAt + duration * UNIT_MS[req.body.unit];
    const id = makeId("ban");
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO bans (
        id, user_id, target_name, target_username, house, channel,
        reason, actor_id, actor_name, starts_at, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, member.id, member.display_name || member.username, member.username, member.house, req.body.channel, req.body.reason, req.user.id, req.user.username, startsAt, expiresAt, now);
    const row = db.prepare("SELECT * FROM bans WHERE id = ?").get(id);
    res.status(201).json({ ok: true, ban: formatBan(row) });
  } catch (err) {
    next(err);
  }
});

router.post("/bans/:id/lift", requireFullAdmin, (req, res, next) => {
  try {
    const db = getDb();
    const ban = db.prepare("SELECT * FROM bans WHERE id = ?").get(req.params.id);
    if (!ban) throw new AppError(404, "بن پیدا نشد.");
    const now = new Date().toISOString();
    db.prepare("UPDATE bans SET lifted_at = ?, lifted_by_id = ?, lifted_by_name = ? WHERE id = ?").run(
      now,
      req.user.id,
      req.user.username,
      ban.id
    );
    const updated = db.prepare("SELECT * FROM bans WHERE id = ?").get(ban.id);
    res.json({ ok: true, ban: formatBan(updated) });
  } catch (err) {
    next(err);
  }
});

export default router;
