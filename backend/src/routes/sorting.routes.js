import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import { getDb, withTransaction } from "../../db/index.js";
import {
  generateDeviceId,
  generateUnlockCode,
  makeId,
  normalizeCode,
  safeEqualString,
  sha256,
} from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { isStaffRole } from "../lib/normalize.js";
import { validate } from "../middleware/validate.js";
import { calculateSortingResult, getQuestionCount, getSortingStatus } from "../services/sorting.js";

const router = Router();

const redeemLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "تعداد تلاش برای ثبت کد زیاد است؛ کمی بعد دوباره تلاش کن." },
});

function resolveDeviceId(req) {
  const fromInput = String(
    req.body?.deviceId || req.query?.deviceId || req.headers["x-device-id"] || ""
  ).trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
  return fromInput.length >= 4 ? fromInput : generateDeviceId();
}

const submitSchema = z.object({
  deviceId: z.string().trim().min(4).max(24).optional(),
  answers: z.array(z.number().int().min(0).max(6)).length(getQuestionCount()),
});

const redeemSchema = z.object({
  deviceId: z.string().trim().min(4).max(24).optional(),
  code: z.string().trim().min(6, "کد کوتاه است.").max(24),
});

router.get("/status", (req, res) => {
  const deviceId = resolveDeviceId(req);
  const status = getSortingStatus({ userId: req.user?.id || null, deviceId }, getDb());
  res.json({ ok: true, deviceId, ...status });
});

router.post("/submit", validate(submitSchema), (req, res, next) => {
  try {
    const db = getDb();
    const deviceId = resolveDeviceId(req);
    const userId = req.user?.id || null;

    const result = withTransaction((tx) => {
      const status = getSortingStatus({ userId, deviceId }, tx);
      if (!status.canStart) {
        throw new AppError(402, "سهمیهٔ رایگان تمام شده است؛ برای آزمون مجدد کد فعال‌سازی را وارد کن.", {
          code: "PAYMENT_REQUIRED",
        });
      }

      const calc = calculateSortingResult(req.body.answers);
      const attemptNumber = status.attempts + 1;
      const now = new Date().toISOString();

      tx.prepare(`
        INSERT INTO sorting_attempts (
          id, user_id, device_id, attempt_number, house_result, runner_up,
          is_hatstall, scores_json, top_traits_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        makeId("sort"),
        userId,
        deviceId,
        attemptNumber,
        calc.houseId,
        calc.runnerUpHouseId,
        calc.isHatstall ? 1 : 0,
        JSON.stringify(calc.scores),
        JSON.stringify(calc.topTraits),
        now
      );

      // Update member's house (staff accounts retain their assigned admin house)
      if (userId && !isStaffRole(req.user.role)) {
        const prev = tx.prepare("SELECT house FROM users WHERE id = ?").get(userId);
        if (prev && prev.house && prev.house !== calc.houseId) {
          tx.prepare("UPDATE users SET house = ?, personal_points = 0, updated_at = ? WHERE id = ?").run(
            calc.houseId,
            now,
            userId
          );
        } else {
          tx.prepare("UPDATE users SET house = ?, updated_at = ? WHERE id = ?").run(
            calc.houseId,
            now,
            userId
          );
        }
      }

      const nextStatus = getSortingStatus({ userId, deviceId }, tx);
      return { attempt: attemptNumber, result: calc, status: nextStatus };
    }, db);

    res.json({ ok: true, deviceId, ...result });
  } catch (err) {
    next(err);
  }
});

router.post("/redeem", redeemLimiter, validate(redeemSchema), (req, res, next) => {
  try {
    const db = getDb();
    const deviceId = resolveDeviceId(req);
    const userId = req.user?.id || null;
    const code = normalizeCode(req.body.code);
    if (code.length < 6) {
      throw new AppError(400, "کد کوتاه است.");
    }
    const codeHash = sha256(code);

    const status = withTransaction((tx) => {
      const alreadyUsed = tx.prepare("SELECT id FROM sorting_unlock_codes WHERE code_hash = ? AND used_at IS NOT NULL").get(codeHash);
      if (alreadyUsed) {
        throw new AppError(409, "این کد قبلاً استفاده شده است.");
      }

      const currentStatus = getSortingStatus({ userId, deviceId }, tx);
      const expected = normalizeCode(generateUnlockCode(config.sorting.secret, currentStatus.paymentRef));
      const staticCodes = config.sorting.staticCodes.map(normalizeCode);
      const dbIssued = tx.prepare("SELECT id FROM sorting_unlock_codes WHERE code_hash = ? AND used_at IS NULL").get(codeHash);
      const isValid = safeEqualString(code, expected) || staticCodes.includes(code) || Boolean(dbIssued);

      if (!isValid) {
        throw new AppError(400, "کد فعال‌سازی معتبر نیست. شناسهٔ پرداخت را دقیق به بات بدهید.");
      }

      const now = new Date().toISOString();
      if (dbIssued) {
        tx.prepare(`
          UPDATE sorting_unlock_codes
          SET used_by_user_id = ?, used_by_device_id = ?, used_at = ?
          WHERE id = ?
        `).run(userId, deviceId, now, dbIssued.id);
      } else {
        tx.prepare(`
          INSERT INTO sorting_unlock_codes (id, code_hash, payment_ref, used_by_user_id, used_by_device_id, used_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(makeId("ucode"), codeHash, currentStatus.paymentRef, userId, deviceId, now, now);
      }

      tx.prepare(`
        INSERT INTO sorting_credits (id, user_id, device_id, source, created_at)
        VALUES (?, ?, ?, 'code', ?)
      `).run(makeId("cred"), userId, deviceId, now);

      return getSortingStatus({ userId, deviceId }, tx);
    }, db);

    res.json({ ok: true, deviceId, status });
  } catch (err) {
    next(err);
  }
});

// Optional Telegram bot / admin integration endpoint to issue deterministic unlock codes
router.post("/issue-code", (req, res, next) => {
  try {
    const providedKey = String(req.headers["x-bot-api-key"] || "");
    const isBot = Boolean(config.botApiKey && safeEqualString(providedKey, config.botApiKey));
    const isFullAdmin = req.user?.role === "full";
    if (!isBot && !isFullAdmin) {
      throw new AppError(403, "دسترسی غیرمجاز.");
    }
    const paymentRef = String(req.body?.paymentRef || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{4,24}-\d{1,6}$/.test(paymentRef)) {
      throw new AppError(400, "شناسهٔ پرداخت نامعتبر است.");
    }
    const code = generateUnlockCode(config.sorting.secret, paymentRef);
    const db = getDb();
    db.prepare(`
      INSERT OR IGNORE INTO sorting_unlock_codes (id, code_hash, payment_ref, created_at)
      VALUES (?, ?, ?, ?)
    `).run(makeId("ucode"), sha256(normalizeCode(code)), paymentRef, new Date().toISOString());
    res.json({ ok: true, paymentRef, code });
  } catch (err) {
    next(err);
  }
});

export default router;
