/**
 * admin-store.js — registry shared by the admin panel and the public hub.
 *
 * The site is deployed as static files, so this module intentionally uses the
 * same browser-local persistence model as store.js. It is also the seam for a
 * future backend: all mutations go through these functions and all reads are
 * plain data. No credentials are stored here.
 */

export const ADMIN_STATE_KEY = "hogwartsAdminState_v1";
export const ADMIN_EVENT = "hogwarts:admin-changed";
export const HOUSE_IDS = ["gryffindor", "hufflepuff", "ravenclaw", "slytherin"];
export const HOUSE_LABELS = {
  gryffindor: "گریفیندور",
  hufflepuff: "هافلپاف",
  ravenclaw: "ریونکلا",
  slytherin: "اسلیترین",
};

const PROFILE_KEY = "hogwartsUserProfile";
const HUB_STATE_KEY = "hogwartsHubState_v1";
const VERSION = 1;

const DEFAULT_MEMBERS = [
  { id: "member-hermione", name: "هرمیون گرنجر", house: "gryffindor" },
  { id: "member-ron", name: "رون ویزلی", house: "gryffindor" },
  { id: "member-ginny", name: "جینی ویزلی", house: "gryffindor" },
  { id: "member-neville", name: "نویل لانگباتم", house: "gryffindor" },
  { id: "member-cedric", name: "سدریک دیگوری", house: "hufflepuff" },
  { id: "member-luna", name: "لونا لاوگود", house: "ravenclaw" },
  { id: "member-padma", name: "پدما پاتیل", house: "ravenclaw" },
  { id: "member-draco", name: "دراکو مالفوی", house: "slytherin" },
];

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function cleanText(value, max = 500) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

function cleanNumber(value, fallback = 0, min = 0, max = 1000000000) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(number)));
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeKey(value) {
  return cleanText(value, 100).replace(/^@/, "").toLowerCase();
}

function discoveredId(kind, value) {
  const text = `${kind}:${normalizeKey(value)}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `discovered-${(hash >>> 0).toString(36)}`;
}

function samePerson(a, b) {
  const aUsername = normalizeKey(a && a.username);
  const bUsername = normalizeKey(b && b.username);
  if (aUsername && bUsername) return aUsername === bUsername;
  return normalizeKey(a && a.name) === normalizeKey(b && b.name);
}

/* Discover ordinary accounts without turning staff into player records. The
   deterministic ids let a score/warning/ban target a discovered account before
   it has been explicitly added to the editable member list. */
function discoveredMembers(state) {
  const found = [];
  const profile = readJson(PROFILE_KEY, {}) || {};
  const hub = readJson(HUB_STATE_KEY, {}) || {};
  const hubUser = isObject(hub) && isObject(hub.user) ? hub.user : {};
  const accounts = readJson("hogwartsAuthAccounts_v1", []);
  const accountList = Array.isArray(accounts) ? accounts : [];
  const staff = new Set(accountList.filter((account) =>
    account && (account.adminSeed || account.role === "full" || account.role === "house")
  ).map((account) => normalizeKey(account.username)));
  const add = (member) => {
    if (!member || !member.name || !HOUSE_IDS.includes(member.house)) return;
    if ([...state.members, ...found].some((item) => samePerson(item, member))) return;
    found.push(member);
  };
  const latestScore = (member) => {
    const entry = state.scoreLog.find((item) => item.type === "member" && (
      (member.username && normalizeKey(item.targetUsername) === normalizeKey(member.username)) ||
      (!member.username && normalizeKey(item.targetName) === normalizeKey(member.name))
    ));
    return entry ? cleanNumber(entry.after, member.points) : member.points;
  };
  accountList.forEach((account) => {
    if (!account || staff.has(normalizeKey(account.username)) || !HOUSE_IDS.includes(account.house)) return;
    const username = cleanText(account.username, 64).replace(/^@/, "");
    const accountProfile = isObject(account.profile) ? account.profile : {};
    const hubMatches = (username && normalizeKey(username) === normalizeKey(profile.username)) ||
      normalizeKey(hubUser.name) === normalizeKey(accountProfile.name || username);
    const member = {
      id: discoveredId("account", username),
      name: cleanText(accountProfile.name, 120) || username,
      username,
      house: account.house,
      points: hubMatches ? cleanNumber(hubUser.earnedPoints, 0) : 0,
    };
    member.points = Math.max(cleanNumber(member.points, 0), latestScore(member));
    add(member);
  });
  const username = cleanText((profile && profile.username) || "", 64).replace(/^@/, "");
  const house = HOUSE_IDS.includes(hub.house) ? hub.house : (profile && profile.house);
  if (!staff.has(normalizeKey(username)) && HOUSE_IDS.includes(house)) {
    const member = {
      id: username ? discoveredId("account", username) : discoveredId("name", hubUser.name || profile.name),
      name: cleanText(hubUser.name || (profile && profile.name) || username, 120) || "جادوگر هاگوارتز",
      username,
      house,
      points: cleanNumber(hubUser.earnedPoints, 0),
    };
    member.points = Math.max(cleanNumber(hubUser.earnedPoints, 0), latestScore(member));
    add(member);
  }
  return found;
}

function defaultState() {
  return {
    version: VERSION,
    challenges: {},
    riddles: {},
    housePoints: Object.fromEntries(HOUSE_IDS.map((id) => [id, 0])),
    members: DEFAULT_MEMBERS.map((member) => ({ ...member, username: "", points: 0 })),
    warnings: [],
    reports: [],
    bans: [],
    scoreLog: [],
    updatedAt: new Date().toISOString(),
  };
}

function normalizeState(raw) {
  const base = defaultState();
  if (!isObject(raw)) return base;
  const state = {
    ...base,
    ...raw,
    version: VERSION,
    challenges: isObject(raw.challenges) ? raw.challenges : {},
    riddles: isObject(raw.riddles) ? raw.riddles : {},
    housePoints: { ...base.housePoints, ...(isObject(raw.housePoints) ? raw.housePoints : {}) },
    members: Array.isArray(raw.members) ? raw.members : base.members,
    warnings: Array.isArray(raw.warnings) ? raw.warnings : [],
    reports: Array.isArray(raw.reports) ? raw.reports : [],
    bans: Array.isArray(raw.bans) ? raw.bans : [],
    scoreLog: Array.isArray(raw.scoreLog) ? raw.scoreLog : [],
  };
  HOUSE_IDS.forEach((id) => {
    state.housePoints[id] = cleanNumber(state.housePoints[id], 0);
  });
  state.members = state.members.filter(isObject).map((member, index) => ({
    id: cleanText(member.id, 100) || `member-restored-${index}`,
    name: cleanText(member.name, 120) || "عضو بدون نام",
    username: cleanText(member.username, 64).replace(/^@/, ""),
    house: HOUSE_IDS.includes(member.house) ? member.house : "gryffindor",
    points: cleanNumber(member.points, 0),
  }));
  return state;
}

function notify(detail = {}) {
  if (typeof window === "undefined" || !window.dispatchEvent || typeof CustomEvent === "undefined") return;
  window.dispatchEvent(new CustomEvent(ADMIN_EVENT, { detail }));
}

function saveState(state) {
  state.updatedAt = new Date().toISOString();
  const saved = writeJson(ADMIN_STATE_KEY, state);
  if (saved) notify({ type: "save", state });
  return saved;
}

export function getAdminState() {
  return normalizeState(readJson(ADMIN_STATE_KEY, null));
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
  return Array.from({ length: 7 }, (_, index) => dateOffset(index));
}

function cleanQuest(quest, index) {
  return {
    id: cleanText(quest && quest.id, 60) || `quest-${index + 1}`,
    title: cleanText(quest && quest.title, 180) || `مأموریت ${index + 1}`,
    target: cleanNumber(quest && quest.target, 1, 1, 100000),
    unit: cleanText(quest && quest.unit, 40) || "واحد",
    reward: cleanNumber(quest && quest.reward, 0, 0, 1000000),
    galleons: cleanNumber(quest && quest.galleons, 0, 0, 1000000),
    step: cleanNumber(quest && quest.step, 1, 1, 100000),
    icon: cleanText(quest && quest.icon, 12) || "✨",
  };
}

export function getConfiguredChallenge(date) {
  const challenge = getAdminState().challenges[date];
  return isObject(challenge) ? challenge : null;
}

/** Merge an admin's edits over the site's original three mission definitions. */
export function getConfiguredQuestDefs(date, fallbackDefs) {
  const fallback = Array.isArray(fallbackDefs) ? fallbackDefs : [];
  const challenge = getConfiguredChallenge(date);
  if (!challenge || !Array.isArray(challenge.quests) || !challenge.quests.length) return fallback;
  return fallback.map((base, index) => {
    const edited = challenge.quests.find((quest) => quest && quest.id === base.id) || challenge.quests[index];
    return edited ? { ...base, ...cleanQuest(edited, index) } : base;
  });
}

export function saveChallenge(date, config) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return { ok: false, message: "تاریخ نامعتبر است." };
  const state = getAdminState();
  const quests = Array.isArray(config && config.quests) ? config.quests.map(cleanQuest) : [];
  if (!quests.length) return { ok: false, message: "حداقل یک مأموریت برای چالش لازم است." };
  state.challenges[date] = {
    title: cleanText(config && config.title, 180) || "چالش روزانه",
    description: cleanText(config && config.description, 1000),
    quests,
    updatedAt: new Date().toISOString(),
  };
  return saveState(state)
    ? { ok: true, challenge: state.challenges[date] }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

function cleanRiddle(riddle) {
  const answers = Array.isArray(riddle && riddle.answers)
    ? riddle.answers
    : String((riddle && riddle.answers) || "").split(/[\n,،]+/);
  return {
    q: cleanText(riddle && riddle.q, 1200),
    hint: cleanText(riddle && riddle.hint, 1000),
    answers: answers.map((answer) => cleanText(answer, 180)).filter(Boolean).slice(0, 20),
    reward: cleanNumber(riddle && riddle.reward, 30, 0, 1000000),
    galleons: cleanNumber(riddle && riddle.galleons, 3, 0, 1000000),
  };
}

export function getConfiguredRiddle(date) {
  const riddle = getAdminState().riddles[date];
  if (!isObject(riddle)) return null;
  const cleaned = cleanRiddle(riddle);
  return cleaned.q && cleaned.answers.length ? cleaned : null;
}

export function saveRiddle(date, riddle) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return { ok: false, message: "تاریخ نامعتبر است." };
  const cleaned = cleanRiddle(riddle);
  if (!cleaned.q || !cleaned.answers.length) {
    return { ok: false, message: "متن معما و حداقل یک پاسخ درست لازم است." };
  }
  const state = getAdminState();
  state.riddles[date] = { ...cleaned, updatedAt: new Date().toISOString() };
  return saveState(state)
    ? { ok: true, riddle: state.riddles[date] }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function getHousePoints(id) {
  return HOUSE_IDS.includes(id) ? cleanNumber(getAdminState().housePoints[id], 0) : 0;
}

function logScore(state, entry) {
  state.scoreLog = [{
    id: makeId("score"),
    at: new Date().toISOString(),
    actor: cleanText(entry.actor, 100) || "مدیر سایت",
    reason: cleanText(entry.reason, 500),
    ...entry,
  }, ...state.scoreLog].slice(0, 500);
}

export function adjustHousePoints(id, delta, details = {}) {
  if (!HOUSE_IDS.includes(id)) return { ok: false, message: "گروه نامعتبر است." };
  const amount = Math.trunc(Number(delta));
  if (!Number.isFinite(amount) || amount === 0) return { ok: false, message: "مقدار امتیاز باید عددی غیر صفر باشد." };
  const state = getAdminState();
  const before = getHousePoints(id);
  const after = Math.max(0, before + amount);
  state.housePoints[id] = after;
  logScore(state, {
    type: "house",
    target: id,
    targetName: HOUSE_LABELS[id],
    delta: after - before,
    before,
    after,
    ...details,
  });
  return saveState(state)
    ? { ok: true, points: after }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function getMembers() {
  const state = getAdminState();
  const members = state.members.slice();
  discoveredMembers(state).forEach((member) => {
    if (!members.some((item) => samePerson(item, member))) members.push(member);
  });
  return members.sort((a, b) => {
    const houseOrder = HOUSE_IDS.indexOf(a.house) - HOUSE_IDS.indexOf(b.house);
    return houseOrder || a.name.localeCompare(b.name, "fa");
  });
}

export function findMember(target) {
  if (target && typeof target === "object") {
    if (target.id) return getMembers().find((member) => member.id === target.id) || null;
    target = target.username || target.name || target.id || "";
  }
  const key = normalizeKey(target);
  if (!key) return null;
  return getMembers().find((member) =>
    normalizeKey(member.id) === key ||
    normalizeKey(member.username) === key ||
    normalizeKey(member.name) === key
  ) || null;
}

export function saveMember(member = {}) {
  const name = cleanText(member && member.name, 120);
  const house = member && member.house;
  const username = cleanText(member && member.username, 64).replace(/^@/, "");
  if (!name) return { ok: false, message: "نام عضو را وارد کن." };
  if (!HOUSE_IDS.includes(house)) return { ok: false, message: "گروه عضو را انتخاب کن." };
  if (username && !/^[A-Za-z0-9_]{3,64}$/.test(username)) {
    return { ok: false, message: "نام کاربری عضو معتبر نیست." };
  }
  if (username && getMembers().some((item) => normalizeKey(item.username) === normalizeKey(username) && item.id !== member.id)) {
    return { ok: false, message: "این نام کاربری برای عضو دیگری ثبت شده است." };
  }
  const state = getAdminState();
  const existing = member && member.id ? state.members.find((item) => item.id === member.id) : null;
  const record = {
    id: existing ? existing.id : makeId("member"),
    name,
    username,
    house,
    points: existing ? existing.points : cleanNumber(member && member.points, 0),
  };
  if (existing) state.members = state.members.map((item) => item.id === existing.id ? record : item);
  else state.members.push(record);
  return saveState(state)
    ? { ok: true, member: record }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function adjustMemberPoints(target, delta, details = {}) {
  const member = findMember(target);
  if (!member) return { ok: false, message: "عضو موردنظر پیدا نشد." };
  const amount = Math.trunc(Number(delta));
  if (!Number.isFinite(amount) || amount === 0) return { ok: false, message: "مقدار امتیاز باید عددی غیر صفر باشد." };
  const state = getAdminState();
  let index = state.members.findIndex((item) => item.id === member.id);
  if (index === -1) {
    state.members.push({ ...member, points: cleanNumber(member.points, 0) });
    index = state.members.length - 1;
  }
  const before = cleanNumber(state.members[index].points, 0);
  const after = Math.max(0, before + amount);
  state.members[index] = { ...state.members[index], points: after };
  logScore(state, {
    type: "member",
    target: member.id,
    targetName: member.name,
    targetUsername: member.username,
    house: member.house,
    delta: after - before,
    before,
    after,
    ...details,
  });
  return saveState(state)
    ? { ok: true, member: state.members[index], points: after }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function getScoreLog() {
  return getAdminState().scoreLog.slice();
}

export function addWarning(details = {}) {
  const member = findMember(details.target || details.member);
  const reason = cleanText(details.reason, 1000);
  if (!member) return { ok: false, message: "عضو موردنظر برای اخطار پیدا نشد." };
  if (!reason) return { ok: false, message: "دلیل اخطار را بنویس." };
  const state = getAdminState();
  const warning = {
    id: makeId("warning"),
    memberId: member.id,
    targetName: member.name,
    targetUsername: member.username,
    house: member.house,
    reason,
    severity: ["low", "medium", "high"].includes(details.severity) ? details.severity : "medium",
    actor: cleanText(details.actor, 100) || "مدیر سایت",
    at: new Date().toISOString(),
  };
  state.warnings = [warning, ...state.warnings].slice(0, 1000);
  return saveState(state)
    ? { ok: true, warning }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function getWarnings(filter = {}) {
  return getAdminState().warnings.filter((warning) =>
    (!filter.house || warning.house === filter.house) &&
    (!filter.memberId || warning.memberId === filter.memberId)
  );
}

export function addReport(details = {}) {
  const reason = cleanText(details.reason, 1000);
  if (!cleanText(details.messageId, 100) || !reason) {
    return { ok: false, message: "پیام و دلیل گزارش لازم است." };
  }
  const state = getAdminState();
  const report = {
    id: makeId("report"),
    messageId: cleanText(details.messageId, 100),
    channel: ["global", "house", "private"].includes(details.channel) ? details.channel : "global",
    author: cleanText(details.author, 120) || "کاربر ناشناس",
    house: HOUSE_IDS.includes(details.house) ? details.house : "",
    reporter: cleanText(details.reporter, 120) || "کاربر",
    reason,
    details: cleanText(details.details, 1000),
    status: "open",
    createdAt: new Date().toISOString(),
    handledBy: "",
    resolution: "",
  };
  state.reports = [report, ...state.reports].slice(0, 1000);
  return saveState(state)
    ? { ok: true, report }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function getReports(filter = {}) {
  return getAdminState().reports.filter((report) =>
    (!filter.house || report.house === filter.house) &&
    (!filter.status || report.status === filter.status)
  );
}

export function resolveReport(id, status, details = {}) {
  if (!["open", "resolved", "dismissed"].includes(status)) return { ok: false, message: "وضعیت گزارش نامعتبر است." };
  const state = getAdminState();
  const index = state.reports.findIndex((report) => report.id === id);
  if (index === -1) return { ok: false, message: "گزارش پیدا نشد." };
  state.reports[index] = {
    ...state.reports[index],
    status,
    handledBy: cleanText(details.handledBy, 100) || "مدیر سایت",
    resolution: cleanText(details.resolution, 1000),
    resolvedAt: status === "open" ? "" : new Date().toISOString(),
  };
  return saveState(state)
    ? { ok: true, report: state.reports[index] }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function addBan(details = {}) {
  const member = findMember(details.target || details.member);
  const channel = ["chat", "scrolls", "both"].includes(details.channel) ? details.channel : "";
  const parsedDuration = Number(details.duration);
  const duration = Number.isFinite(parsedDuration) ? Math.min(10000, Math.trunc(parsedDuration)) : 0;
  const unit = details.unit === "hours" ? "hours" : details.unit === "days" ? "days" : "";
  const reason = cleanText(details.reason, 1000);
  if (!member) return { ok: false, message: "عضو موردنظر برای بن پیدا نشد." };
  if (!channel) return { ok: false, message: "بخش چت یا طومار را انتخاب کن." };
  if (!unit || duration < 1) return { ok: false, message: "مدت بن را مشخص کن." };
  if (!reason) return { ok: false, message: "دلیل بن را بنویس." };
  const startsAt = Date.now();
  const expiresAt = startsAt + duration * (unit === "days" ? 86400000 : 3600000);
  const state = getAdminState();
  const ban = {
    id: makeId("ban"),
    targetId: member.id,
    targetUsername: member.username,
    targetName: member.name,
    house: member.house,
    channel,
    reason,
    actor: cleanText(details.actor, 100) || "مدیر سایت",
    startsAt,
    expiresAt,
    createdAt: new Date().toISOString(),
    liftedAt: "",
    liftedBy: "",
  };
  state.bans = [ban, ...state.bans].slice(0, 1000);
  return saveState(state)
    ? { ok: true, ban }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function getBans() {
  return getAdminState().bans.slice().sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export function getActiveBans() {
  const now = Date.now();
  return getBans().filter((ban) => !ban.liftedAt && Number(ban.expiresAt) > now && Number(ban.startsAt || 0) <= now);
}

export function liftBan(id, details = {}) {
  const state = getAdminState();
  const index = state.bans.findIndex((ban) => ban.id === id);
  if (index === -1) return { ok: false, message: "بن پیدا نشد." };
  state.bans[index] = {
    ...state.bans[index],
    liftedAt: new Date().toISOString(),
    liftedBy: cleanText(details.actor, 100) || "مدیر سایت",
  };
  return saveState(state)
    ? { ok: true, ban: state.bans[index] }
    : { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست." };
}

export function getCurrentIdentity() {
  let account = null;
  try {
    account = window.HogwartsAuth && typeof window.HogwartsAuth.getCurrentAccount === "function"
      ? window.HogwartsAuth.getCurrentAccount()
      : null;
  } catch { /* Auth is optional for the public store. */ }
  const profile = readJson(PROFILE_KEY, {});
  const hub = readJson(HUB_STATE_KEY, {});
  const username = cleanText((account && account.username) || (profile && profile.username) || "", 64);
  const name = cleanText(
    (account && account.profile && account.profile.name) ||
    (profile && profile.name) ||
    (hub && hub.user && hub.user.name) || username || "جادوگر هاگوارتز",
    120
  );
  const house = (account && account.house) || (profile && profile.house) || (hub && hub.house) || "";
  const role = account && (account.role === "full" || account.role === "house") ? account.role : "";
  return {
    username,
    name,
    house: HOUSE_IDS.includes(house) ? house : "",
    role,
    adminHouse: account && HOUSE_IDS.includes(account.adminHouse) ? account.adminHouse : "",
  };
}

/** Return the active ban for the current browser identity, if any. */
export function getActiveBan(identity, channel, at = Date.now()) {
  const current = identity || getCurrentIdentity();
  const username = normalizeKey(current.username);
  const name = normalizeKey(current.name);
  const id = normalizeKey(current.id);
  return getActiveBans().find((ban) => {
    if (at < Number(ban.startsAt || 0) || at >= Number(ban.expiresAt)) return false;
    if (ban.channel !== "both" && ban.channel !== channel) return false;
    const targetUsername = normalizeKey(ban.targetUsername);
    const targetName = normalizeKey(ban.targetName);
    const targetId = normalizeKey(ban.targetId);
    return (username && targetUsername && username === targetUsername) ||
      (name && targetName && name === targetName) ||
      (id && targetId && id === targetId);
  }) || null;
}

export function isBanned(identity, channel, at = Date.now()) {
  return Boolean(getActiveBan(identity, channel, at));
}

/** Keep the local hub's personal score in step with the shared member registry. */
export function syncMemberScore(identity, points, options = {}) {
  const current = identity || getCurrentIdentity();
  if (current.role === "full" || current.role === "house") return null;
  const state = getAdminState();
  let index = state.members.findIndex((member) =>
    (current.username && normalizeKey(member.username) === normalizeKey(current.username)) ||
    (!current.username && normalizeKey(member.name) === normalizeKey(current.name))
  );
  if (index === -1) {
    const discovered = getMembers().find((member) =>
      (current.username && normalizeKey(member.username) === normalizeKey(current.username)) ||
      (!current.username && normalizeKey(member.name) === normalizeKey(current.name))
    );
    if (discovered && !state.members.some((member) => member.id === discovered.id)) {
      state.members.push({ ...discovered });
      index = state.members.length - 1;
    }
  }
  if (index === -1 && current.username) {
    state.members.push({
      id: makeId("member"),
      name: current.name || current.username,
      username: current.username,
      house: HOUSE_IDS.includes(current.house) ? current.house : "gryffindor",
      points: 0,
    });
    index = state.members.length - 1;
  }
  if (index === -1) return null;
  state.members[index] = {
    ...state.members[index],
    name: current.name || state.members[index].name,
    house: HOUSE_IDS.includes(current.house) ? current.house : state.members[index].house,
    points: cleanNumber(points, state.members[index].points),
  };
  if (options.silent) {
    writeJson(ADMIN_STATE_KEY, state);
  } else if (!saveState(state)) {
    return null;
  }
  return state.members[index];
}

export function getMemberScoreForIdentity(identity) {
  const current = identity || getCurrentIdentity();
  const member = getMembers().find((item) =>
    (current.username && normalizeKey(item.username) === normalizeKey(current.username)) ||
    (!current.username && normalizeKey(item.name) === normalizeKey(current.name))
  );
  return member ? member.points : null;
}

/** Update the current hub only when the awarded member is this browser's user. */
export function syncHubScore(member) {
  if (!member) return false;
  const identity = getCurrentIdentity();
  const matches = (member.username && normalizeKey(member.username) === normalizeKey(identity.username)) ||
    (!member.username && normalizeKey(member.name) === normalizeKey(identity.name));
  if (!matches) return false;
  const hub = readJson(HUB_STATE_KEY, null);
  if (!isObject(hub) || !isObject(hub.user)) return false;
  hub.user.earnedPoints = cleanNumber(member.points, hub.user.earnedPoints);
  writeJson(HUB_STATE_KEY, hub);
  notify({ type: "hub-score", member });
  return true;
}

export function readHubState() {
  return readJson(HUB_STATE_KEY, null);
}
