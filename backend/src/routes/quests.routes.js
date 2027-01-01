import { Router } from "express";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { todayKey } from "../lib/normalize.js";
import { requireHouse } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { advanceUserQuest, getBookReadings, getChallengeForDate, getUserQuests } from "../services/progression.js";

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

export default router;
