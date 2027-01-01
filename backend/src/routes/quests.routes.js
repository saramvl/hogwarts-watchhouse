import { Router } from "express";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { todayKey } from "../lib/normalize.js";
import { requireHouse } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { QUEST_SKIP_COST_GALLEONS } from "../services/defaults.js";
import {
  advanceUserQuest,
  getBookReadings,
  getChallengeForDate,
  getUserQuests,
  skipUserQuest,
} from "../services/progression.js";

const router = Router();
router.use(requireHouse);

const bookSchema = z.object({
  title: z.string().trim().min(1, "اسم کتاب را بنویس.").max(120),
  sentence: z.string().trim().min(1, "یک جمله از کتاب را بنویس.").max(240),
});

router.get("/today", (req, res) => {
  const db = getDb();
  const date = todayKey();
  res.json({
    ok: true,
    date,
    skipCost: QUEST_SKIP_COST_GALLEONS,
    challenge: getChallengeForDate(date, db),
    quests: getUserQuests(req.user.id, date, db),
    bookReadings: getBookReadings(req.user.id, date, db),
  });
});

router.post("/book", validate(bookSchema), (req, res) => {
  const db = getDb();
  const date = todayKey();
  const outcome = advanceUserQuest(
    req.user.id,
    "book",
    5,
    { title: req.body.title, sentence: req.body.sentence },
    date,
    db
  );
  res.json({
    ok: true,
    ...outcome,
    quests: getUserQuests(req.user.id, date, db),
    bookReadings: getBookReadings(req.user.id, date, db),
  });
});

router.post("/:questId/skip", (req, res, next) => {
  try {
    const db = getDb();
    const date = todayKey();
    const outcome = skipUserQuest(req.user.id, req.params.questId, date, db);
    res.json({
      ok: true,
      ...outcome,
      quests: getUserQuests(req.user.id, date, db),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
