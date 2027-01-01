import { getDb, withTransaction } from "../../db/index.js";
import { makeId } from "../lib/crypto.js";
import { cleanText, hashString, normalizeFa, todayKey } from "../lib/normalize.js";
import { DEFAULT_QUEST_DEFS, DEFAULT_RIDDLES, QUEST_SKIP_COST_GALLEONS } from "./defaults.js";
import { AppError } from "../lib/errors.js";

export function cleanQuestDef(quest, index = 0) {
  return {
    id: cleanText(quest?.id, 60) || `quest-${index + 1}`,
    title: cleanText(quest?.title, 180) || `مأموریت ${index + 1}`,
    target: Math.max(1, Math.min(100000, Math.trunc(Number(quest?.target) || 1))),
    unit: cleanText(quest?.unit, 40) || "واحد",
    reward: Math.max(0, Math.min(1000000, Math.trunc(Number(quest?.reward) || 0))),
    galleons: Math.max(0, Math.min(1000000, Math.trunc(Number(quest?.galleons) || 0))),
    step: Math.max(1, Math.min(100000, Math.trunc(Number(quest?.step) || 1))),
    icon: cleanText(quest?.icon, 12) || "✨",
  };
}

export function getChallengeForDate(date = todayKey(), db = getDb()) {
  const row = db.prepare("SELECT * FROM daily_challenges WHERE date_key = ?").get(date);
  if (!row) return null;
  let quests = [];
  try {
    const parsed = JSON.parse(row.quests_json);
    if (Array.isArray(parsed)) quests = parsed.map(cleanQuestDef);
  } catch {
    quests = [];
  }
  return {
    date: row.date_key,
    title: row.title,
    description: row.description || "",
    quests,
    updatedAt: row.updated_at,
  };
}

export function getQuestDefsForDate(date = todayKey(), db = getDb()) {
  const challenge = getChallengeForDate(date, db);
  if (!challenge || !challenge.quests.length) return DEFAULT_QUEST_DEFS.map((q) => ({ ...q }));
  return DEFAULT_QUEST_DEFS.map((base, index) => {
    const edited = challenge.quests.find((q) => q.id === base.id) || challenge.quests[index];
    return edited ? { ...base, ...cleanQuestDef(edited, index) } : { ...base };
  });
}

export function getRiddleForDate(date = todayKey(), db = getDb()) {
  const row = db.prepare("SELECT * FROM daily_riddles WHERE date_key = ?").get(date);
  if (row) {
    let answers = [];
    try {
      const parsed = JSON.parse(row.answers_json);
      if (Array.isArray(parsed)) answers = parsed.filter(Boolean);
    } catch {
      answers = [];
    }
    if (row.question && answers.length) {
      return {
        date: row.date_key,
        q: row.question,
        hint: row.hint || "",
        answers,
        reward: Number(row.reward) || 0,
        galleons: Number(row.galleons) || 0,
        custom: true,
        updatedAt: row.updated_at,
      };
    }
  }
  const fallback = DEFAULT_RIDDLES[hashString(`riddle:${date}`) % DEFAULT_RIDDLES.length];
  return {
    date,
    ...fallback,
    custom: false,
  };
}

export function isRiddleAnswerCorrect(answer, riddle) {
  const clean = (v) => normalizeFa(v).replace(/[«»"'_]/g, "").trim();
  const normalized = clean(answer);
  if (!normalized) return false;
  return (riddle.answers || []).some((accepted) => {
    const a = clean(accepted);
    return a && (normalized === a || normalized.includes(a));
  });
}

export function awardUserRewards(userId, pointsDelta, galleonsDelta, date = todayKey(), db = getDb()) {
  const pts = Math.max(0, Math.trunc(Number(pointsDelta) || 0));
  const gal = Math.max(0, Math.trunc(Number(galleonsDelta) || 0));
  const user = db.prepare("SELECT personal_points, galleons, streak, last_reward_date FROM users WHERE id = ?").get(userId);
  if (!user) return null;

  let nextStreak = Number(user.streak) || 0;
  let nextLastReward = user.last_reward_date || null;
  let streakBumped = false;
  if (pts > 0 && nextLastReward !== date) {
    nextStreak += 1;
    nextLastReward = date;
    streakBumped = true;
  }

  const nextPoints = (Number(user.personal_points) || 0) + pts;
  const nextGalleons = (Number(user.galleons) || 0) + gal;
  db.prepare(`
    UPDATE users
    SET personal_points = ?, galleons = ?, streak = ?, last_reward_date = ?, updated_at = ?
    WHERE id = ?
  `).run(nextPoints, nextGalleons, nextStreak, nextLastReward, new Date().toISOString(), userId);

  return {
    personalPoints: nextPoints,
    galleons: nextGalleons,
    streak: nextStreak,
    streakBumped,
  };
}

export function getUserQuests(userId, date = todayKey(), db = getDb()) {
  const defs = getQuestDefsForDate(date, db);
  const progressRows = db.prepare(`
    SELECT quest_id, progress, done, skipped, completed_at
    FROM daily_quest_progress
    WHERE user_id = ? AND date_key = ?
  `).all(userId, date);
  const byId = new Map(progressRows.map((r) => [r.quest_id, r]));
  return defs.map((def) => {
    const row = byId.get(def.id);
    const progress = row ? Math.min(def.target, Number(row.progress) || 0) : 0;
    const skipped = Boolean(row && row.skipped);
    const done = Boolean(row && row.done) || skipped || progress >= def.target;
    return { ...def, progress, done, skipped, skipCost: QUEST_SKIP_COST_GALLEONS };
  });
}

export function advanceUserQuest(userId, questId, amount = 1, details = null, date = todayKey(), db = getDb()) {
  return withTransaction((tx) => {
    const defs = getQuestDefsForDate(date, tx);
    const def = defs.find((q) => q.id === questId);
    if (!def) return null;

    const existing = tx.prepare(`
      SELECT id, progress, done FROM daily_quest_progress
      WHERE user_id = ? AND date_key = ? AND quest_id = ?
    `).get(userId, date, questId);

    if (existing && existing.done) {
      return {
        quest: { ...def, progress: def.target, done: true },
        newlyCompleted: false,
        rewards: null,
      };
    }

    const prev = existing ? Number(existing.progress) || 0 : 0;
    const next = Math.min(def.target, prev + Math.max(0, Math.trunc(Number(amount) || 0)));
    const done = next >= def.target;
    const now = new Date().toISOString();

    if (existing) {
      tx.prepare(`
        UPDATE daily_quest_progress
        SET progress = ?, done = ?, completed_at = ?
        WHERE id = ?
      `).run(next, done ? 1 : 0, done ? now : null, existing.id);
    } else {
      tx.prepare(`
        INSERT INTO daily_quest_progress (id, user_id, date_key, quest_id, progress, done, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(makeId("qp"), userId, date, questId, next, done ? 1 : 0, done ? now : null);
    }

    let reading = null;
    if (questId === "book" && next > prev && details?.title && details?.sentence) {
      reading = {
        id: makeId("book"),
        title: cleanText(details.title, 120),
        sentence: cleanText(details.sentence, 240),
        pages: next - prev,
        date,
      };
      tx.prepare(`
        INSERT INTO book_readings (id, user_id, date_key, title, sentence, pages, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(reading.id, userId, date, reading.title, reading.sentence, reading.pages, now);
    }

    const rewards = done ? awardUserRewards(userId, def.reward, 0, date, tx) : null;
    return {
      quest: { ...def, progress: next, done, skipped: false, skipCost: QUEST_SKIP_COST_GALLEONS },
      newlyCompleted: done,
      rewards,
      reading,
    };
  }, db);
}

export function skipUserQuest(userId, questId, date = todayKey(), db = getDb()) {
  return withTransaction((tx) => {
    const defs = getQuestDefsForDate(date, tx);
    const def = defs.find((q) => q.id === questId);
    if (!def) throw new AppError(404, "مأموریت پیدا نشد.");

    const existing = tx.prepare(`
      SELECT id, done, skipped FROM daily_quest_progress
      WHERE user_id = ? AND date_key = ? AND quest_id = ?
    `).get(userId, date, questId);
    if (existing && (existing.done || existing.skipped)) {
      throw new AppError(409, "این مأموریت قبلاً انجام یا رد شده است.");
    }

    const user = tx.prepare("SELECT id, username, display_name, personal_points, galleons, streak FROM users WHERE id = ?").get(userId);
    const balance = Number(user?.galleons) || 0;
    if (balance < QUEST_SKIP_COST_GALLEONS) {
      throw new AppError(400, `برای رد کردن این مأموریت به ${QUEST_SKIP_COST_GALLEONS} گالیون نیاز داری (موجودی فعلی: ${balance}).`, {
        code: "INSUFFICIENT_GALLEONS",
      });
    }

    const now = new Date().toISOString();
    const nextGalleons = balance - QUEST_SKIP_COST_GALLEONS;
    tx.prepare("UPDATE users SET galleons = ?, updated_at = ? WHERE id = ?").run(nextGalleons, now, userId);

    if (existing) {
      tx.prepare(`
        UPDATE daily_quest_progress
        SET progress = ?, done = 1, skipped = 1, completed_at = ?
        WHERE id = ?
      `).run(def.target, now, existing.id);
    } else {
      tx.prepare(`
        INSERT INTO daily_quest_progress (id, user_id, date_key, quest_id, progress, done, skipped, completed_at)
        VALUES (?, ?, ?, ?, ?, 1, 1, ?)
      `).run(makeId("qp"), userId, date, questId, def.target, now);
    }

    tx.prepare(`
      INSERT INTO galleon_logs (id, scope, target_user_id, target_name, amount, reason, actor_id, actor_name, created_at)
      VALUES (?, 'skip_quest', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      makeId("gal"),
      userId,
      user.display_name || user.username,
      -QUEST_SKIP_COST_GALLEONS,
      `رد کردن مأموریت: ${def.title}`,
      userId,
      user.username,
      now
    );

    return {
      quest: { ...def, progress: def.target, done: true, skipped: true, skipCost: QUEST_SKIP_COST_GALLEONS },
      rewards: {
        personalPoints: Number(user.personal_points) || 0,
        galleons: nextGalleons,
        streak: Number(user.streak) || 0,
        streakBumped: false,
      },
    };
  }, db);
}

export function getBookReadings(userId, date = todayKey(), db = getDb()) {
  return db.prepare(`
    SELECT id, title, sentence, pages, date_key AS date, created_at AS createdAt
    FROM book_readings
    WHERE user_id = ? AND date_key = ?
    ORDER BY created_at ASC
  `).all(userId, date).map((r) => ({ ...r }));
}
