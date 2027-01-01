import crypto from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeId(prefix = "id") {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

export function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(String(password), salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`scrypt$${salt}$${derivedKey.toString("hex")}`);
    });
  });
}

export function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    if (typeof storedHash !== "string" || !storedHash.startsWith("scrypt$")) {
      resolve(false);
      return;
    }
    const parts = storedHash.split("$");
    if (parts.length !== 3) {
      resolve(false);
      return;
    }
    const [, salt, hex] = parts;
    const expected = Buffer.from(hex, "hex");
    crypto.scrypt(String(password), salt, expected.length, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err || derivedKey.length !== expected.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derivedKey, expected));
    });
  });
}

/** Deterministic FNV-1a 32-bit hash compatible with tools/sorting-unlock-code.py */
export function fnv1a(input) {
  const bytes = Buffer.from(String(input), "utf8");
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function toCode(num, len) {
  let out = "";
  let n = num;
  for (let i = 0; i < len; i += 1) {
    out = ALPHABET[n % ALPHABET.length] + out;
    n = Math.floor(n / ALPHABET.length);
  }
  return out;
}

export function normalizeCode(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/O/g, "0")
    .replace(/I/g, "1");
}

export function generateUnlockCode(secret, paymentRef) {
  const ref = String(paymentRef || "").trim().toUpperCase();
  const h1 = fnv1a(`${secret}:${ref}`);
  const h2 = fnv1a(`${ref}:${secret}`);
  return toCode(h1, 4) + toCode(h2, 4);
}

export function generateDeviceId() {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function safeEqualString(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}
