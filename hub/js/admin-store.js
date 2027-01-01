/**
 * admin-store.js — API-backed store for the Hogwarts Watchhouse staff panel.
 */

export const ADMIN_STATE_KEY = "hogwartsAdminState_v1";
export const ADMIN_EVENT = "hogwarts:admin-changed";
export const HOUSE_IDS = ["gryffindor", "hufflepuff", "ravenclaw", "slytherin"];
export const HOUSE_LABELS = {
  gryffindor: "گریفیندور",
  hufflepuff: "هافلپاف",
  ravenclaw: "ریونکلاو",
  slytherin: "اسلیترین",
};

const api = () => window.HogwartsAPI;

let cache = {
  challenges: {},
  riddles: {},
  housePoints: Object.fromEntries(HOUSE_IDS.map((id) => [id, 0])),
  members: [],
  warnings: [],
  reports: [],
  staffReports: [],
  galleonLog: [],
  bans: [],
  scoreLog: [],
  days: [],
  loaded: false,
};

function notify(detail = {}) {
  if (typeof window === "undefined" || !window.dispatchEvent || typeof CustomEvent === "undefined") return;
  window.dispatchEvent(new CustomEvent(ADMIN_EVENT, { detail }));
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function dateOffset(offset, from = new Date()) {
  const date = new Date(from.getTime());
  date.setDate(date.getDate() + offset);
  return todayKey(date);
}

export function nextSevenDays() {
  return cache.days && cache.days.length === 7
    ? cache.days.slice()
    : Array.from({ length: 7 }, (_, index) => dateOffset(index));
}

export async function refreshAdminState() {
  if (!api()) return cache;
  const data = await api().get("/admin/state");
  cache = {
    challenges: data.challenges || {},
    riddles: data.riddles || {},
    housePoints: data.housePoints || Object.fromEntries(HOUSE_IDS.map((id) => [id, 0])),
    members: Array.isArray(data.members) ? data.members : [],
    warnings: Array.isArray(data.warnings) ? data.warnings : [],
    reports: Array.isArray(data.reports) ? data.reports : [],
    staffReports: Array.isArray(data.staffReports) ? data.staffReports : [],
    galleonLog: Array.isArray(data.galleonLog) ? data.galleonLog : [],
    bans: Array.isArray(data.bans) ? data.bans : [],
    scoreLog: Array.isArray(data.scoreLog) ? data.scoreLog : [],
    days: Array.isArray(data.days) ? data.days : nextSevenDays(),
    loaded: true,
  };
  notify({ type: "refresh" });
  return cache;
}

export function getAdminState() {
  return cache;
}

export function getConfiguredChallenge(date) {
  return cache.challenges[date] || null;
}

export function getConfiguredQuestDefs(date, fallbackDefs) {
  const fallback = Array.isArray(fallbackDefs) ? fallbackDefs : [];
  const challenge = getConfiguredChallenge(date);
  if (!challenge || !Array.isArray(challenge.quests) || !challenge.quests.length) return fallback;
  return fallback.map((base, index) => {
    const edited = challenge.quests.find((q) => q && q.id === base.id) || challenge.quests[index];
    return edited ? { ...base, ...edited } : base;
  });
}

export async function saveChallenge(date, config) {
  try {
    const data = await api().put(`/admin/challenges/${encodeURIComponent(date)}`, config);
    await refreshAdminState();
    return { ok: true, challenge: data.challenge };
  } catch (err) {
    return { ok: false, message: err.message || "ذخیرهٔ چالش انجام نشد." };
  }
}

export function getConfiguredRiddle(date) {
  return cache.riddles[date] || null;
}

export async function saveRiddle(date, riddle) {
  try {
    const data = await api().put(`/admin/riddles/${encodeURIComponent(date)}`, riddle);
    await refreshAdminState();
    return { ok: true, riddle: data.riddle };
  } catch (err) {
    return { ok: false, message: err.message || "ذخیرهٔ معما انجام نشد." };
  }
}

export function getHousePoints(id) {
  return HOUSE_IDS.includes(id) ? Number(cache.housePoints[id]) || 0 : 0;
}

export async function adjustHousePoints(id, delta, details = {}) {
  try {
    const data = await api().post(`/admin/houses/${encodeURIComponent(id)}/points`, {
      amount: delta,
      reason: details.reason || "",
    });
    await refreshAdminState();
    return { ok: true, points: data.points };
  } catch (err) {
    return { ok: false, message: err.message || "ثبت امتیاز گروه انجام نشد." };
  }
}

export function getMembers() {
  return cache.members.slice();
}

export async function saveMember(member = {}) {
  try {
    const data = await api().post("/admin/members", member);
    await refreshAdminState();
    return { ok: true, member: data.member };
  } catch (err) {
    return { ok: false, message: err.message || "افزودن عضو انجام نشد." };
  }
}

export async function adjustMemberPoints(target, delta, details = {}) {
  try {
    const data = await api().post(`/admin/members/${encodeURIComponent(target)}/points`, {
      amount: delta,
      reason: details.reason || "",
    });
    await refreshAdminState();
    return { ok: true, member: data.member, points: data.points };
  } catch (err) {
    return { ok: false, message: err.message || "ثبت امتیاز عضو انجام نشد." };
  }
}

export async function grantAllGalleons(amount, reason) {
  try {
    const data = await api().post("/admin/galleons/grant-all", { amount, reason });
    await refreshAdminState();
    return { ok: true, affected: data.affected, amount: data.amount };
  } catch (err) {
    return { ok: false, message: err.message || "اعطای گالیون انجام نشد." };
  }
}

export async function adjustMemberGalleons(target, amount, reason) {
  try {
    const data = await api().post(`/admin/members/${encodeURIComponent(target)}/galleons`, { amount, reason });
    await refreshAdminState();
    return { ok: true, member: data.member, galleons: data.galleons };
  } catch (err) {
    return { ok: false, message: err.message || "تغییر گالیون عضو انجام نشد." };
  }
}

export function getGalleonLog() {
  return cache.galleonLog.slice();
}

export function getScoreLog() {
  return cache.scoreLog.slice();
}

export async function addWarning(details = {}) {
  try {
    const data = await api().post("/admin/warnings", {
      target: details.target,
      severity: details.severity || "medium",
      reason: details.reason || "",
    });
    await refreshAdminState();
    return { ok: true, warning: data.warning };
  } catch (err) {
    return { ok: false, message: err.message || "ثبت اخطار انجام نشد." };
  }
}

export function getWarnings(filter = {}) {
  return cache.warnings.filter((warning) =>
    (!filter.house || warning.house === filter.house) &&
    (!filter.memberId || warning.memberId === filter.memberId)
  );
}

export async function addReport(details = {}) {
  try {
    const data = await api().post("/chat/reports", {
      messageId: details.messageId,
      reason: details.reason,
      details: details.details || "",
    });
    return { ok: true, report: data.report };
  } catch (err) {
    return { ok: false, message: err.message || "گزارش ثبت نشد." };
  }
}

export async function sendStaffReport(details = {}) {
  try {
    const data = await api().post("/admin/staff-reports", {
      targetName: details.targetName || "",
      messageId: details.messageId || "",
      reason: details.reason || "inappropriate",
      details: details.details || "",
    });
    await refreshAdminState();
    return { ok: true, report: data.report };
  } catch (err) {
    return { ok: false, message: err.message || "ارسال گزارش انجام نشد." };
  }
}

export async function resolveStaffReport(id, status, resolution = "") {
  try {
    const data = await api().patch(`/admin/staff-reports/${encodeURIComponent(id)}`, { status, resolution });
    await refreshAdminState();
    return { ok: true, report: data.report };
  } catch (err) {
    return { ok: false, message: err.message || "به‌روزرسانی گزارش انجام نشد." };
  }
}

export function getStaffReports() {
  return cache.staffReports.slice();
}

export function getReports(filter = {}) {
  return cache.reports.filter((report) =>
    (!filter.house || report.house === filter.house) &&
    (!filter.status || report.status === filter.status)
  );
}

export async function resolveReport(id, status, details = {}) {
  try {
    const data = await api().patch(`/admin/reports/${encodeURIComponent(id)}`, {
      status,
      resolution: details.resolution || "",
    });
    await refreshAdminState();
    return { ok: true, report: data.report };
  } catch (err) {
    return { ok: false, message: err.message || "به‌روزرسانی گزارش انجام نشد." };
  }
}

export async function addBan(details = {}) {
  try {
    const data = await api().post("/admin/bans", {
      target: details.target,
      channel: details.channel,
      duration: details.duration,
      unit: details.unit,
      reason: details.reason,
    });
    await refreshAdminState();
    return { ok: true, ban: data.ban };
  } catch (err) {
    return { ok: false, message: err.message || "ثبت بن انجام نشد." };
  }
}

export function getBans() {
  return cache.bans.slice().sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export function getActiveBans() {
  const now = Date.now();
  return getBans().filter((ban) => !ban.liftedAt && Number(ban.expiresAt) > now && Number(ban.startsAt || 0) <= now);
}

export async function liftBan(id) {
  try {
    const data = await api().post(`/admin/bans/${encodeURIComponent(id)}/lift`, {});
    await refreshAdminState();
    return { ok: true, ban: data.ban };
  } catch (err) {
    return { ok: false, message: err.message || "لغو بن انجام نشد." };
  }
}

export function getCurrentIdentity() {
  const account = window.HogwartsAuth?.getCurrentAccount?.() || null;
  return {
    id: account?.id || "",
    username: account?.username || "",
    name: account?.profile?.name || account?.username || "جادوگر هاگوارتز",
    house: account?.house || "",
    role: account?.role || "",
    adminHouse: account?.adminHouse || "",
  };
}

export function getActiveBan() { return null; }
export function isBanned() { return false; }
export function syncMemberScore() { return null; }
export function getMemberScoreForIdentity() { return null; }
export function syncHubScore() { return true; }
