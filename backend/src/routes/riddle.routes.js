import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { getDb, withTransaction } from "../../db/index.js";
import { makeId } from "../lib/crypto.js";
import { todayKey } from "../lib/normalize.js";
import { requireHouse } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { awardUserRewards, getRiddleForDate, isRiddleAnswerCorrect } from "../services/progression.js";

const router = Router();
router.use(requireHouse);

const answerLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "کمی صبر کن و دوباره امتحان کن." },
});

const answerSchema = z.object({
  answer: z.string().trim().min(1, "هنوز منتظر پاسخ هستی؛ پاسخی بنویس.").max(200),
});

router.get("/today", (req, res) => {
  const db = getDb();
  const date = todayKey();
  const riddle = getRiddleForDate(date, db);
  const solvedRow = db.prepare(`
    SELECT answer_text FROM riddle_attempts
    WHERE user_id = ? AND date_key = ? AND is_correct = 1
    LIMIT 1
  `).get(req.user.id, date);
  const lastAttempt = db.prepare(`
    SELECT answer_text FROM riddle_attempts
    WHERE user_id = ? AND date_key = ?
    ORDER BY created_at DESC LIMIT 1
  `).get(req.user.id, date);

  res.json({
    ok: true,
    riddle: {
      date,
      q: riddle.q,
      hint: req.query.hint === "1" || solvedRow ? riddle.hint : "",
      hasHint: Boolean(riddle.hint),
      reward: riddle.reward,
      galleons: riddle.galleons,
      solved: Boolean(solvedRow),
      answer: solvedRow?.answer_text || lastAttempt?.answer_text || "",
      ...(solvedRow ? { canonicalAnswer: riddle.answers[0] || "" } : {}),
    },
  });
});

router.post("/today/answer", answerLimiter, validate(answerSchema), (req, res) => {
  const db = getDb();
  const date = todayKey();
  const riddle = getRiddleForDate(date, db);
  const answer = req.body.answer;

  const result = withTransaction((tx) => {
    const alreadySolved = tx.prepare(`
      SELECT answer_text FROM riddle_attempts
      WHERE user_id = ? AND date_key = ? AND is_correct = 1
      LIMIT 1
    `).get(req.user.id, date);
    if (alreadySolved) {
      return {
        correct: true,
        alreadySolved: true,
        canonicalAnswer: riddle.answers[0] || "",
        rewards: null,
      };
    }

    const correct = isRiddleAnswerCorrect(answer, riddle);
    tx.prepare(`
      INSERT INTO riddle_attempts (id, user_id, date_key, answer_text, is_correct, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(makeId("rtry"), req.user.id, date, answer, correct ? 1 : 0, new Date().toISOString());

    if (!correct) {
      return { correct: false, alreadySolved: false, rewards: null };
    }

    const rewards = awardUserRewards(req.user.id, riddle.reward, riddle.galleons, date, tx);
    return {
      correct: true,
      alreadySolved: false,
      canonicalAnswer: riddle.answers[0] || "",
      reward: riddle.reward,
      galleons: riddle.galleons,
      rewards,
    };
  }, db);

  res.json({ ok: true, ...result });
});

export default router;
