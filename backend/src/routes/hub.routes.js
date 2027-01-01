import { Router } from "express";
import { getDb } from "../../db/index.js";
import { todayKey } from "../lib/normalize.js";
import { effectiveHouse, requireHouse } from "../middleware/auth.js";
import { getActiveBansSummary } from "../services/moderation.js";
import { getBookReadings, getChallengeForDate, getRiddleForDate, getUserQuests } from "../services/progression.js";
import { formatPublicUser } from "../services/sessions.js";

const router = Router();
router.use(requireHouse);

router.get("/summary", (req, res) => {
  const db = getDb();
  const date = todayKey();
  const house = effectiveHouse(req.user);

  const houses = db.prepare(`
    SELECT id, name_fa AS fa, name_en AS en, trait, points
    FROM houses
    ORDER BY points DESC, id ASC
  `).all().map((h) => ({ ...h, points: Number(h.points) || 0 }));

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

  const quests = getUserQuests(req.user.id, date, db);
  const challenge = getChallengeForDate(date, db);
  const bookReadings = getBookReadings(req.user.id, date, db);

  const globalChatCount = db.prepare(`
    SELECT COUNT(*) AS count FROM chat_messages
    WHERE channel = 'global' AND deleted_at IS NULL
  `).get().count;
  const houseChatCount = db.prepare(`
    SELECT COUNT(*) AS count FROM chat_messages
    WHERE channel = 'house' AND house = ? AND deleted_at IS NULL
  `).get(house).count;
  const scrollsCount = db.prepare(`
    SELECT COUNT(*) AS count FROM scrolls WHERE deleted_at IS NULL
  `).get().count;

  const user = formatPublicUser(req.user);
  res.json({
    ok: true,
    date,
    user,
    house,
    houses,
    bans: getActiveBansSummary(req.user.id, db),
    counts: {
      chat: Number(globalChatCount) + Number(houseChatCount),
      scrolls: Number(scrollsCount),
    },
    challenge,
    quests,
    bookReadings,
    riddle: {
      date,
      q: riddle.q,
      hint: riddle.hint,
      reward: riddle.reward,
      galleons: riddle.galleons,
      solved: Boolean(solvedRow),
      answer: solvedRow?.answer_text || lastAttempt?.answer_text || "",
      ...(solvedRow ? { canonicalAnswer: riddle.answers[0] || "" } : {}),
    },
  });
});

export default router;
