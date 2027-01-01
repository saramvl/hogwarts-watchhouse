import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import { getDb, withTransaction } from "../../db/index.js";
import { hashPassword, makeId, randomToken, sha256, verifyPassword } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { RESERVED_USERNAMES, isHouse, isStaffRole } from "../lib/normalize.js";
import { effectiveHouse } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { getActiveBansSummary } from "../services/moderation.js";
import {
  clearSessionCookie,
  createSession,
  formatPublicUser,
  revokeSession,
  setSessionCookie,
} from "../services/sessions.js";
import { getSortingStatus } from "../services/sorting.js";

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "تعداد تلاش‌ها زیاد است؛ کمی بعد دوباره تلاش کن." },
});

const registerSchema = z.object({
  username: z.string().trim().min(3, "نام کاربری باید بین ۳ تا ۲۴ نویسه باشد.").max(24, "نام کاربری باید بین ۳ تا ۲۴ نویسه باشد.").regex(/^[A-Za-z0-9_]{3,24}$/, "نام کاربری باید فقط شامل A–Z، a–z، عدد و آندرلاین (_) باشد."),
  password: z.string().min(8, "رمز عبور باید حداقل ۸ نویسه باشد.").max(64, "رمز عبور نباید بیشتر از ۶۴ نویسه باشد.").regex(/^[A-Za-z0-9@$]+$/, "رمز عبور فقط می‌تواند شامل حروف انگلیسی، عدد، @ و $ باشد."),
  email: z.string().trim().email("یک ایمیل معتبر برای بازیابی اطلاعات وارد کن."),
  deviceId: z.string().trim().max(64).optional(),
  house: z.enum(["gryffindor", "hufflepuff", "ravenclaw", "slytherin"]).optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, "نام کاربری را وارد کن.").max(64),
  password: z.string().min(1, "رمز عبور را وارد کن.").max(64),
  deviceId: z.string().trim().max(64).optional(),
});

const forgotSchema = z.object({
  email: z.string().trim().email("یک ایمیل معتبر وارد کن."),
});

const resetSchema = z.object({
  token: z.string().trim().min(16),
  password: z.string().min(8).max(64).regex(/^[A-Za-z0-9@$]+$/),
});

function claimDeviceSorting(tx, userId, deviceId) {
  if (!deviceId) return "";
  const claimedAttempts = tx.prepare(`
    SELECT house_result FROM sorting_attempts
    WHERE user_id IS NULL AND device_id = ?
    ORDER BY created_at DESC
  `).all(deviceId);
  if (claimedAttempts.length) {
    tx.prepare("UPDATE sorting_attempts SET user_id = ? WHERE user_id IS NULL AND device_id = ?").run(userId, deviceId);
  }
  tx.prepare("UPDATE sorting_credits SET user_id = ? WHERE user_id IS NULL AND device_id = ?").run(userId, deviceId);
  return claimedAttempts[0]?.house_result || "";
}

router.get("/me", (req, res) => {
  const db = getDb();
  const deviceId = String(req.query.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 64) || "web";
  if (!req.user) {
    const sorting = getSortingStatus({ userId: null, deviceId }, db);
    res.json({
      ok: true,
      isLoggedIn: false,
      isAuthenticated: false,
      user: null,
      house: sorting.house,
      hasHouse: sorting.hasHouse,
      bans: { chat: null, scrolls: null },
      googleEnabled: Boolean(config.googleClientId),
    });
    return;
  }

  const user = formatPublicUser(req.user);
  const house = effectiveHouse(req.user);
  const bans = getActiveBansSummary(req.user.id, db);
  res.json({
    ok: true,
    isLoggedIn: true,
    isAuthenticated: Boolean(house),
    user,
    house,
    hasHouse: Boolean(house),
    bans,
    googleEnabled: Boolean(config.googleClientId),
  });
});

router.post("/register", authLimiter, validate(registerSchema), async (req, res, next) => {
  try {
    const { username, password, email, deviceId } = req.body;
    if (RESERVED_USERNAMES.has(username.toLowerCase())) {
      throw new AppError(400, "این نام کاربری رزرو شده است؛ یک نام دیگر انتخاب کن.", { field: "username" });
    }
    const db = getDb();
    if (db.prepare("SELECT id FROM users WHERE username = ?").get(username)) {
      throw new AppError(409, "این نام کاربری قبلاً گرفته شده است.", { field: "username" });
    }
    if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
      throw new AppError(409, "این ایمیل قبلاً برای یک حساب استفاده شده است.", { field: "email" });
    }

    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();
    const userId = makeId("usr");

    const userRow = withTransaction((tx) => {
      tx.prepare(`
        INSERT INTO users (
          id, username, email, password_hash, role, admin_house, house,
          display_name, galleons, personal_points, streak, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'member', NULL, NULL, ?, 42, 0, 0, ?, ?)
      `).run(userId, username, email, passwordHash, username, now, now);

      const claimedHouse = claimDeviceSorting(tx, userId, deviceId);
      const chosenHouse = isHouse(claimedHouse) ? claimedHouse : null;
      if (chosenHouse) {
        tx.prepare("UPDATE users SET house = ?, updated_at = ? WHERE id = ?").run(chosenHouse, now, userId);
      }

      return tx.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    }, db);

    const { rawToken, expiresAt } = createSession(userId, req.headers["user-agent"], db);
    setSessionCookie(res, rawToken, expiresAt);

    res.status(201).json({
      ok: true,
      account: formatPublicUser(userRow),
      bans: getActiveBansSummary(userId, db),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/login", authLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const cleanUsername = req.body.username.replace(/^@/, "");
    const { password, deviceId } = req.body;
    const db = getDb();
    const row = db.prepare("SELECT * FROM users WHERE username = ?").get(cleanUsername);
    if (!row) {
      throw new AppError(401, "نام کاربری یا رمز عبور درست نیست.");
    }
    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      throw new AppError(401, "نام کاربری یا رمز عبور درست نیست.");
    }

    const updated = withTransaction((tx) => {
      if (!isStaffRole(row.role) && deviceId) {
        const claimedHouse = claimDeviceSorting(tx, row.id, deviceId);
        if (claimedHouse && !isHouse(row.house)) {
          tx.prepare("UPDATE users SET house = ?, updated_at = ? WHERE id = ?").run(
            claimedHouse,
            new Date().toISOString(),
            row.id
          );
        }
      }
      if (isStaffRole(row.role) && isHouse(row.admin_house) && row.house !== row.admin_house) {
        tx.prepare("UPDATE users SET house = ?, updated_at = ? WHERE id = ?").run(
          row.admin_house,
          new Date().toISOString(),
          row.id
        );
      }
      return tx.prepare("SELECT * FROM users WHERE id = ?").get(row.id);
    }, db);

    const { rawToken, expiresAt } = createSession(updated.id, req.headers["user-agent"], db);
    setSessionCookie(res, rawToken, expiresAt);

    res.json({
      ok: true,
      account: formatPublicUser(updated),
      bans: getActiveBansSummary(updated.id, db),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", (req, res) => {
  const token = req.cookies?.[config.sessionCookieName];
  if (token) revokeSession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.post("/forgot-password", authLimiter, validate(forgotSchema), (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT id FROM users WHERE email = ?").get(req.body.email);
  let devResetToken = undefined;
  if (row) {
    const raw = randomToken(24);
    const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
    db.prepare(`
      INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(makeId("rst"), row.id, sha256(raw), expiresAt, new Date().toISOString());
    if (!config.isProd) devResetToken = raw;
  }
  res.json({
    ok: true,
    message: "اگر این ایمیل ثبت شده باشد، لینک بازیابی ارسال می‌شود.",
    ...(devResetToken ? { devResetToken } : {}),
  });
});

router.post("/reset-password", authLimiter, validate(resetSchema), async (req, res, next) => {
  try {
    const db = getDb();
    const record = db.prepare(`
      SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL
    `).get(sha256(req.body.token));
    if (!record || Date.parse(record.expires_at) <= Date.now()) {
      throw new AppError(400, "توکن بازیابی نامعتبر یا منقضی شده است.");
    }
    const newHash = await hashPassword(req.body.password);
    const now = new Date().toISOString();
    withTransaction((tx) => {
      tx.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(newHash, now, record.user_id);
      tx.prepare("UPDATE password_resets SET used_at = ? WHERE id = ?").run(now, record.id);
      tx.prepare("DELETE FROM sessions WHERE user_id = ?").run(record.user_id);
    }, db);
    res.json({ ok: true, message: "رمز عبور با موفقیت تغییر کرد." });
  } catch (err) {
    next(err);
  }
});

router.get("/google", (_req, res) => {
  if (!config.googleClientId) {
    res.status(501).json({
      ok: false,
      message: "ورود با گوگل هنوز فعال نشده است؛ GOOGLE_CLIENT_ID را در تنظیمات سرور وارد کن.",
    });
    return;
  }
  res.status(501).json({ ok: false, message: "در حال آماده‌سازی جریان Google OAuth." });
});

export default router;
