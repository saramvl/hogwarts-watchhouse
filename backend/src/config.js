import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, "..");
export const REPO_ROOT = path.resolve(BACKEND_ROOT, "..");

dotenv.config({ path: path.join(BACKEND_ROOT, ".env") });

function parseBool(value, fallback = false) {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function parseIntSafe(value, fallback) {
  const n = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseList(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const rawDbPath = process.env.DB_PATH || "./data/watchhouse.db";
const dbPath =
  rawDbPath === ":memory:"
    ? ":memory:"
    : path.isAbsolute(rawDbPath)
      ? rawDbPath
      : path.resolve(BACKEND_ROOT, rawDbPath);

export const config = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: (process.env.NODE_ENV || "development") === "production",
  port: parseIntSafe(process.env.PORT, 4000),
  host: process.env.HOST || "127.0.0.1",
  frontendOrigins: parseList(
    process.env.FRONTEND_ORIGIN ||
      "http://localhost:5500,http://127.0.0.1:5500,http://localhost:4000,http://127.0.0.1:4000"
  ),
  dbPath,
  serveFrontend: parseBool(process.env.SERVE_FRONTEND, true),
  sessionCookieName: process.env.SESSION_COOKIE_NAME || "hw_session",
  sessionTtlDays: Math.max(1, parseIntSafe(process.env.SESSION_TTL_DAYS, 14)),
  cookieSecure: parseBool(
    process.env.COOKIE_SECURE,
    (process.env.NODE_ENV || "development") === "production"
  ),
  trustProxy: parseBool(process.env.TRUST_PROXY, false),
  sorting: {
    freeAttempts: parseIntSafe(process.env.SORTING_FREE_ATTEMPTS, 2),
    price: parseIntSafe(process.env.SORTING_PRICE, 15000),
    telegramBot: process.env.SORTING_TELEGRAM_BOT || "https://t.me/HogwartsWatchhouseBot",
    secret: process.env.SORTING_SECRET || "hogwarts-watchhouse-sorting-2026",
    staticCodes: parseList(process.env.SORTING_STATIC_CODES),
  },
  staffPasswords: {
    dumbledore: process.env.STAFF_PASSWORD_DUMBLEDORE || "",
    snape: process.env.STAFF_PASSWORD_SNAPE || "",
    mcgonagall: process.env.STAFF_PASSWORD_MCGONAGALL || "",
    flitwick: process.env.STAFF_PASSWORD_FLITWICK || "",
    sprout: process.env.STAFF_PASSWORD_SPROUT || "",
  },
  botApiKey: process.env.BOT_API_KEY || "",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
};
