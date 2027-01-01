/**
 * config.js — Public client settings for the Sorting Ceremony.
 * Sensitive unlock-code secrets live exclusively in backend/.env.
 */
export const SORTING_CONFIG = {
  /** Fallback display values until /api/v1/sorting/status responds */
  freeAttempts: 2,
  price: 15000,
  telegramBot: "https://t.me/HogwartsWatchhouseBot",
};
