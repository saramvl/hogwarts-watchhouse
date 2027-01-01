/**
 * access.js — Sorting Ceremony quota, unlock-code redemption, and result sync.
 * Authoritative state, grading, and unlock-code validation run on the backend.
 */

import { SORTING_CONFIG } from "./config.js";

const KEYS = {
  device: "hogwartsSortingDevice",
  result: "hogwartsSortingResult",
  house: "hogwartsMyHouse",
};

const api = () => window.HogwartsAPI;

function get(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function set(key, value) {
  try { window.localStorage.setItem(key, String(value)); } catch { /* ignore */ }
}

export function deviceId() {
  if (api() && typeof api().getDeviceId === "function") return api().getDeviceId();
  let id = get(KEYS.device, "");
  if (!id) {
    id = "WEBDEV01";
    set(KEYS.device, id);
  }
  return id;
}

let cachedStatus = {
  attempts: 0,
  unlocks: 0,
  nextNumber: 1,
  freeLeft: SORTING_CONFIG.freeAttempts,
  paidCredits: 0,
  isFree: true,
  canStart: true,
  price: SORTING_CONFIG.price,
  telegramBot: SORTING_CONFIG.telegramBot,
  paymentRef: `${deviceId()}-1`,
  house: get(KEYS.house, ""),
  hasHouse: ["gryffindor", "hufflepuff", "ravenclaw", "slytherin"].includes(get(KEYS.house, "")),
  lastResult: (() => {
    try { return JSON.parse(get(KEYS.result, "null")); } catch { return null; }
  })(),
};

function applyStatus(data) {
  if (!data || typeof data !== "object") return cachedStatus;
  cachedStatus = {
    attempts: Number(data.attempts) || 0,
    unlocks: Number(data.unlocks) || 0,
    nextNumber: Number(data.nextNumber) || 1,
    freeLeft: Math.max(0, Number(data.freeLeft ?? SORTING_CONFIG.freeAttempts)),
    paidCredits: Math.max(0, Number(data.paidCredits) || 0),
    isFree: Boolean(data.isFree),
    canStart: Boolean(data.canStart),
    price: Number(data.price) || SORTING_CONFIG.price,
    telegramBot: data.telegramBot || SORTING_CONFIG.telegramBot,
    paymentRef: data.paymentRef || `${deviceId()}-1`,
    house: data.house || "",
    hasHouse: Boolean(data.hasHouse),
    lastResult: data.lastResult || null,
  };
  if (cachedStatus.house) set(KEYS.house, cachedStatus.house);
  if (cachedStatus.lastResult) set(KEYS.result, JSON.stringify(cachedStatus.lastResult));
  return cachedStatus;
}

export function getStatus() {
  return cachedStatus;
}

export function paymentRef() {
  return cachedStatus.paymentRef || `${deviceId()}-1`;
}

export async function refreshStatus() {
  if (!api()) return cachedStatus;
  try {
    const data = await api().get(`/sorting/status?deviceId=${encodeURIComponent(deviceId())}`);
    applyStatus(data);
  } catch {
    // Keep cached status if temporarily offline
  }
  return cachedStatus;
}

export async function redeemCode(input) {
  const code = String(input || "").trim();
  if (code.length < 6) return { ok: false, reason: "کد کوتاه است." };
  if (!api()) return { ok: false, reason: "ارتباط با سرور در دسترس نیست." };
  try {
    const data = await api().post("/sorting/redeem", {
      deviceId: deviceId(),
      code,
    });
    if (data.status) applyStatus(data.status);
    return { ok: true, status: cachedStatus };
  } catch (err) {
    return { ok: false, reason: err.message || "کد فعال‌سازی معتبر نیست." };
  }
}

export async function submitQuiz(answers) {
  if (!api()) throw new Error("ارتباط با سرور در دسترس نیست.");
  const data = await api().post("/sorting/submit", {
    deviceId: deviceId(),
    answers,
  });
  if (data.status) applyStatus(data.status);
  const houseId = data.result?.houseId || "";
  if (houseId) {
    set(KEYS.house, houseId);
    set(KEYS.result, JSON.stringify({
      houseId,
      isHatstall: Boolean(data.result.isHatstall),
      topTraits: data.result.topTraits || [],
      attempt: data.attempt,
      at: new Date().toISOString(),
    }));
    try {
      if (window.HogwartsAuth && typeof window.HogwartsAuth.onHouseChanged === "function") {
        window.HogwartsAuth.onHouseChanged(houseId);
      }
    } catch { /* ignore */ }
  }
  return data;
}

export { KEYS };
