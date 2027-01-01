export const HOUSE_IDS = ["gryffindor", "hufflepuff", "ravenclaw", "slytherin"];

export const HOUSE_META = {
  gryffindor: { id: "gryffindor", fa: "گریفیندور", en: "GRYFFINDOR", trait: "شجاعت و دلیری" },
  hufflepuff: { id: "hufflepuff", fa: "هافلپاف", en: "HUFFLEPUFF", trait: "وفاداری و صبر" },
  ravenclaw: { id: "ravenclaw", fa: "ریونکلاو", en: "RAVENCLAW", trait: "خرد و دانش" },
  slytherin: { id: "slytherin", fa: "اسلیترین", en: "SLYTHERIN", trait: "جاه‌طلبی و زیرکی" },
};

export const RESERVED_USERNAMES = new Set([
  "admin", "hogwarts", "support", "teacher", "staff", "root",
  "me", "user", "null", "test", "harry", "potter", "dumbledore",
]);

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function dateOffset(offset, from = new Date()) {
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + offset);
  return todayKey(d);
}

export function nextSevenDays(from = new Date()) {
  return Array.from({ length: 7 }, (_, i) => dateOffset(i, from));
}

export function normalizeFa(value) {
  return String(value ?? "")
    .trim()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function cleanText(value, max = 500) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

export function countWords(value) {
  const t = String(value || "").trim();
  return t ? t.split(/\s+/).length : 0;
}

export function normalizePhone(value) {
  const faDigits = "۰۱۲۳۴۵۶۷۸۹";
  const arDigits = "٠١٢٣٤٥٦٧٨٩";
  return String(value || "")
    .replace(/[۰-۹]/g, (ch) => String(faDigits.indexOf(ch)))
    .replace(/[٠-٩]/g, (ch) => String(arDigits.indexOf(ch)))
    .replace(/[\s-]/g, "");
}

export function hashString(input) {
  let hash = 2166136261;
  const s = String(input);
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

export function faTimeLabel(iso = new Date().toISOString()) {
  try {
    return new Date(iso).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function isHouse(value) {
  return HOUSE_IDS.includes(value);
}

export function isStaffRole(role) {
  return role === "full" || role === "house";
}

export function toPlain(row) {
  return row ? { ...row } : null;
}

export function toPlainList(rows) {
  return Array.isArray(rows) ? rows.map((r) => ({ ...r })) : [];
}
