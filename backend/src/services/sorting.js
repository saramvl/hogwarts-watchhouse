import { QUESTIONS, HOUSES } from "../../../assets/sorting/questions.js";
import { config } from "../config.js";
import { getDb } from "../../db/index.js";

const HOUSE_KEYS = ["G", "S", "R", "H"];
const KEY_DECISION_IDS = new Set([3, 7, 15, 20, 25]);
const HATSTALL_MARGIN = 2.2;

export function getQuestionCount() {
  return QUESTIONS.length;
}

export function calculateSortingResult(answers) {
  const scores = { G: 0, S: 0, R: 0, H: 0 };
  const keyScores = { G: 0, S: 0, R: 0, H: 0 };
  const traitCount = {};

  QUESTIONS.forEach((q, qi) => {
    const ai = answers[qi];
    if (ai === null || ai === undefined) return;
    const opt = q.options[ai];
    if (!opt) return;
    HOUSE_KEYS.forEach((k) => {
      const w = Number(opt.weights?.[k] || 0);
      scores[k] += w;
      if (KEY_DECISION_IDS.has(q.id)) keyScores[k] += w;
    });
    (opt.traits || []).forEach((t) => {
      traitCount[t] = (traitCount[t] || 0) + 1;
    });
  });

  const ranked = HOUSE_KEYS.slice().sort((a, b) => scores[b] - scores[a]);
  let winner = ranked[0];
  const runnerUp = ranked[1];
  const margin = scores[winner] - scores[runnerUp];
  let isHatstall = false;

  if (margin <= HATSTALL_MARGIN) {
    isHatstall = true;
    if (keyScores[runnerUp] > keyScores[winner]) winner = runnerUp;
  }

  const topTraits = Object.entries(traitCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => t);

  return {
    letter: winner,
    houseId: HOUSES[winner].id,
    runnerUp,
    runnerUpHouseId: HOUSES[runnerUp].id,
    scores,
    keyScores,
    isHatstall,
    topTraits,
  };
}

export function getSortingStatus({ userId = null, deviceId }, db = getDb()) {
  const attemptsRow = userId
    ? db.prepare("SELECT COUNT(*) AS count FROM sorting_attempts WHERE user_id = ?").get(userId)
    : db.prepare("SELECT COUNT(*) AS count FROM sorting_attempts WHERE user_id IS NULL AND device_id = ?").get(deviceId);
  const creditsRow = userId
    ? db.prepare("SELECT COUNT(*) AS count FROM sorting_credits WHERE user_id = ?").get(userId)
    : db.prepare("SELECT COUNT(*) AS count FROM sorting_credits WHERE user_id IS NULL AND device_id = ?").get(deviceId);
  const lastRow = userId
    ? db.prepare("SELECT * FROM sorting_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(userId)
    : db.prepare("SELECT * FROM sorting_attempts WHERE user_id IS NULL AND device_id = ? ORDER BY created_at DESC LIMIT 1").get(deviceId);

  const attempts = Number(attemptsRow?.count) || 0;
  const unlocks = Number(creditsRow?.count) || 0;
  const free = config.sorting.freeAttempts;
  const freeLeft = Math.max(0, free - attempts);
  const paidCredits = Math.max(0, unlocks - Math.max(0, attempts - free));

  let house = "";
  if (userId) {
    const u = db.prepare("SELECT house, role, admin_house FROM users WHERE id = ?").get(userId);
    if (u) house = u.role && u.role !== "member" && u.admin_house ? u.admin_house : (u.house || "");
  } else if (lastRow) {
    house = lastRow.house_result;
  }

  let lastResult = null;
  if (lastRow) {
    let topTraits = [];
    try { topTraits = JSON.parse(lastRow.top_traits_json || "[]"); } catch { topTraits = []; }
    lastResult = {
      houseId: lastRow.house_result,
      runnerUpHouseId: lastRow.runner_up,
      isHatstall: Boolean(lastRow.is_hatstall),
      topTraits,
      attempt: lastRow.attempt_number,
      at: lastRow.created_at,
    };
  }

  return {
    attempts,
    unlocks,
    nextNumber: attempts + 1,
    freeLeft,
    paidCredits,
    isFree: attempts < free,
    canStart: attempts < free || paidCredits > 0,
    price: config.sorting.price,
    telegramBot: config.sorting.telegramBot,
    paymentRef: `${deviceId}-${attempts + 1}`,
    house,
    hasHouse: Boolean(house),
    lastResult,
  };
}
