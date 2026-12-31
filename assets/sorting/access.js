/**
 * access.js — سهمیهٔ آزمون، شناسهٔ پرداخت و کد فعال‌سازی
 *
 * کلیدهای ذخیره‌سازی:
 *   hogwartsSortingAttempts   تعداد آزمون‌های کامل‌شده
 *   hogwartsSortingUnlocks    تعداد آزمون‌های پولیِ فعال‌شده
 *   hogwartsSortingDevice     شناسهٔ یکتای دستگاه (برای ساخت شناسهٔ پرداخت)
 *   hogwartsSortingUsedCodes  کدهای فعال‌سازی مصرف‌شده
 *   hogwartsSortingResult     آخرین نتیجهٔ آزمون (برای نمایش و ثبت سیستماتیک)
 */

import { SORTING_CONFIG } from "./config.js";

const KEYS = {
  attempts: "hogwartsSortingAttempts",
  unlocks: "hogwartsSortingUnlocks",
  device: "hogwartsSortingDevice",
  used: "hogwartsSortingUsedCodes",
  result: "hogwartsSortingResult",
  house: "hogwartsMyHouse",
};

function get(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function set(key, value) {
  try { window.localStorage.setItem(key, String(value)); } catch { /* نادیده */ }
}

function getInt(key) {
  const n = parseInt(get(key, "0"), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** هش سادهٔ قطعی (FNV-1a 32-bit) روی رشتهٔ UTF-8 — قابل پیاده‌سازی در هر زبانی برای بات */
export function fnv1a(input) {
  const bytes = new TextEncoder().encode(String(input));
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; /* بدون حروف/ارقام گمراه‌کننده */

function toCode(num, len) {
  let out = "";
  let n = num;
  for (let i = 0; i < len; i += 1) {
    out = ALPHABET[n % ALPHABET.length] + out;
    n = Math.floor(n / ALPHABET.length);
  }
  return out;
}

/** شناسهٔ دستگاه: یک بار ساخته و ذخیره می‌شود */
export function deviceId() {
  let id = get(KEYS.device, "");
  if (!id) {
    const bytes = (window.crypto && window.crypto.getRandomValues)
      ? Array.from(window.crypto.getRandomValues(new Uint8Array(8)))
      : Array.from({ length: 8 }, () => Math.floor(Math.random() * 256));
    id = bytes.map((b) => ALPHABET[b % ALPHABET.length]).join("");
    set(KEYS.device, id);
  }
  return id;
}

/** شناسهٔ پرداخت: دستگاه + شمارهٔ آزمون بعدی؛ کاربر این را به بات می‌دهد */
export function paymentRef() {
  return `${deviceId()}-${getInt(KEYS.attempts) + 1}`;
}

/**
 * کد فعال‌سازی ۸ حرفی از روی کلید مشترک و شناسهٔ پرداخت.
 * الگوریتم برای بات: h1 = fnv1a(secret + ":" + ref), h2 = fnv1a(ref + ":" + secret)
 *   code = base32(h1, 4 حرف) + base32(h2, 4 حرف) با الفبای ABCDEFGHJKLMNPQRSTUVWXYZ23456789
 */
export function unlockCode(secret, ref) {
  const h1 = fnv1a(`${secret}:${ref}`);
  const h2 = fnv1a(`${ref}:${secret}`);
  return toCode(h1, 4) + toCode(h2, 4);
}

export function normalizeCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/I/g, "1");
}

export function getStatus() {
  const attempts = getInt(KEYS.attempts);
  const unlocks = getInt(KEYS.unlocks);
  const free = SORTING_CONFIG.freeAttempts;
  const nextNumber = attempts + 1;
  const freeLeft = Math.max(0, free - attempts);
  const paidCredits = Math.max(0, unlocks - Math.max(0, attempts - free));
  return {
    attempts,
    unlocks,
    nextNumber,
    freeLeft,
    paidCredits,
    isFree: attempts < free,
    canStart: attempts < free || paidCredits > 0,
    price: SORTING_CONFIG.price,
    telegramBot: SORTING_CONFIG.telegramBot,
    paymentRef: paymentRef(),
    hasHouse: ["gryffindor", "hufflepuff", "ravenclaw", "slytherin"].includes(get(KEYS.house, "")),
    lastResult: (() => {
      try { return JSON.parse(get(KEYS.result, "null")); } catch { return null; }
    })(),
  };
}

/** بررسی کد فعال‌سازی؛ در صورت درستی یک اعتبار آزمون اضافه می‌کند */
export function redeemCode(input) {
  const code = normalizeCode(input);
  if (code.length < 6) return { ok: false, reason: "کد کوتاه است." };

  let used = [];
  try { used = JSON.parse(get(KEYS.used, "[]")) || []; } catch { used = []; }
  if (used.includes(code)) return { ok: false, reason: "این کد قبلاً استفاده شده است." };

  const expected = normalizeCode(unlockCode(SORTING_CONFIG.secret, paymentRef()));
  const isStatic = (SORTING_CONFIG.staticCodes || []).map(normalizeCode).includes(code);
  if (code !== expected && !isStatic) {
    return { ok: false, reason: "کد فعال‌سازی معتبر نیست. شناسهٔ پرداخت را دقیق به بات بدهید." };
  }

  used.push(code);
  set(KEYS.used, JSON.stringify(used));
  set(KEYS.unlocks, getInt(KEYS.unlocks) + 1);
  return { ok: true };
}

/** ثبت سیستماتیک نتیجهٔ آزمون: گروه کاربر + سوابق */
export function recordResult(result) {
  const attempts = getInt(KEYS.attempts) + 1;
  set(KEYS.attempts, attempts);
  set(KEYS.house, result.houseId);
  set(KEYS.result, JSON.stringify({
    houseId: result.houseId,
    isHatstall: Boolean(result.isHatstall),
    topTraits: result.topTraits || [],
    attempt: attempts,
    at: new Date().toISOString(),
  }));
  /* کلید قدیمی «سهم تغییر گروه» دیگر معنا ندارد؛ تغییر گروه فقط با آزمون مجدد انجام می‌شود */
  try { window.localStorage.removeItem("hogwartsMyHouseChangesLeft"); } catch { /* نادیده */ }

  /* داشبورد چالش‌ها: گروه و امتیاز گروهی با گروه جدید هماهنگ می‌شود */
  try {
    const raw = window.localStorage.getItem("hogwartsHubState_v1");
    if (raw) {
      const hub = JSON.parse(raw);
      if (hub && typeof hub === "object") {
        if (hub.house && hub.house !== result.houseId && hub.user) hub.user.earnedPoints = 0;
        hub.house = result.houseId;
        window.localStorage.setItem("hogwartsHubState_v1", JSON.stringify(hub));
      }
    }
  } catch { /* نادیده */ }

  /* Keep the shared login/registration gate in sync with the new house. */
  try {
    if (window.HogwartsAuth && typeof window.HogwartsAuth.onHouseChanged === "function") {
      window.HogwartsAuth.onHouseChanged();
    }
  } catch { /* Auth UI must never prevent the sorting result from appearing. */ }
  return attempts;
}

export { KEYS };
