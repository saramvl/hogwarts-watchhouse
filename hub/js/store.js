/**
 * store.js — مدیریت متمرکز State داشبورد با پشتیبانی localStorage
 * آماده اتصال به بک‌اند: متد setAdapter({ load, persist, sendChat }) را ببینید.
 */

import {
  ADMIN_STATE_KEY,
  ADMIN_EVENT,
  getActiveBan,
  getConfiguredQuestDefs,
  getCurrentIdentity,
  getHousePoints as getAdminHousePoints,
  getMemberScoreForIdentity,
  syncMemberScore,
} from "./admin-store.js";

/** ریشهٔ سایت، مستقل از این‌که پوسته از کدام مسیر بارگذاری شده (hogwarts-challenge.html یا hub/) */
export const SITE_BASE = new URL("../../", import.meta.url).href;
export const ASSET_BASE = `${SITE_BASE}assets/`;

export const HOUSE_KEY = "hogwartsMyHouse";
export const STATE_KEY = "hogwartsHubState_v1";
export const STATE_VERSION = 2;
export const BUS_EVENT = "hub:store";

export const HOUSES = {
  gryffindor: {
    id: "gryffindor",
    fa: "گریفیندور",
    en: "GRYFFINDOR",
    main: "#c62f3b",
    glow: "#ff7a66",
    crest: `${ASSET_BASE}gryffindor/house-gryffindor-crest.webp`,
    button: `${ASSET_BASE}gryffindor/house-button.webp`,
    trait: "شجاعت و دلیری",
    basePoints: 0,
  },
  hufflepuff: {
    id: "hufflepuff",
    fa: "هافلپاف",
    en: "HUFFLEPUFF",
    main: "#e8b021",
    glow: "#ffd94d",
    crest: `${ASSET_BASE}hufflepuff/house-hufflepuff-crest.webp`,
    button: `${ASSET_BASE}hufflepuff/house-button.webp`,
    trait: "وفاداری و صبر",
    basePoints: 0,
  },
  ravenclaw: {
    id: "ravenclaw",
    fa: "ریونکلا",
    en: "RAVENCLAW",
    main: "#3a7bd5",
    glow: "#7db8ff",
    crest: `${ASSET_BASE}ravenclaw/house-ravenclaw-crest.webp`,
    button: `${ASSET_BASE}ravenclaw/house-button.webp`,
    trait: "خرد و دانش",
    basePoints: 0,
  },
  slytherin: {
    id: "slytherin",
    fa: "اسلیترین",
    en: "SLYTHERIN",
    main: "#2e9e5b",
    glow: "#5fe08a",
    crest: `${ASSET_BASE}slytherin/house-slytherin-crest.webp`,
    button: `${ASSET_BASE}slytherin/house-button.webp`,
    trait: "جاه‌طلبی و زیرکی",
    basePoints: 0,
  },
};

export const HOUSE_IDS = Object.keys(HOUSES);

export const PEERS = [
  { id: "hermione", name: "هرمیون گرنجر", house: "gryffindor" },
  { id: "ron", name: "رون ویزلی", house: "gryffindor" },
  { id: "luna", name: "لونا لاوگود", house: "ravenclaw" },
];

/** گروه قطعی اعضای شناخته‌شده؛ رنگ بج/آواتار هر عضو همیشه از گروه خودش گرفته می‌شود */
export const MEMBER_HOUSES = {
  "هرمیون گرنجر": "gryffindor",
  "رون ویزلی": "gryffindor",
  "جینی ویزلی": "gryffindor",
  "نویل لانگباتم": "gryffindor",
  "سدریک دیگوری": "hufflepuff",
  "لونا لاوگود": "ravenclaw",
  "پدما پاتیل": "ravenclaw",
  "دراکو مالفوی": "slytherin",
};

export const QUEST_DEFS = [
  { id: "tweet", title: "ارسال 1 توییت", target: 1, unit: "توییت", reward: 15, galleons: 2, step: 1, icon: "📜" },
  { id: "book", title: "خواندن 5 صفحه کتاب(ذکر اسم کتاب و یه جمله از کتاب)", target: 5, unit: "صفحه", reward: 20, galleons: 3, step: 5, icon: "📖" },
  { id: "globalChat", title: "ارسال 3 پیام در چت تالار بزرگ", target: 3, unit: "پیام", reward: 10, galleons: 1, step: 1, icon: "🦉" },
];

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** هش پایدار برای انتخاب محتوای روزانه (کلمه، معما، مخفیگاه اسنیچ) */
export function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

/** یکسان‌سازی حروف فارسی برای مقایسه پاسخ‌ها */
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

export function nowTimeLabel() {
  return new Date().toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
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
  } catch {
    /* ذخیره محلی در دسترس نیست */
  }
}

function detectHouse() {
  let fromUrl = "";
  try {
    fromUrl = new URLSearchParams(window.location.search).get("house") || "";
  } catch {
    /* محیط غیرمرورگری */
  }
  let stored = "";
  try {
    stored = window.localStorage.getItem(HOUSE_KEY) || "";
  } catch {
    /* ذخیره محلی در دسترس نیست */
  }
  const picked = HOUSE_IDS.includes(fromUrl) ? fromUrl : HOUSE_IDS.includes(stored) ? stored : "gryffindor";
  return picked;
}

function makeDaily(date) {
  const questDefs = getConfiguredQuestDefs(date, QUEST_DEFS);
  return {
    date,
    spell: { guesses: [], finished: false, won: false },
    riddle: { solved: false, answer: "" },
    snitch: { found: false, location: "", attempts: 0 },
    quests: Object.fromEntries(questDefs.map((q) => [q.id, { progress: 0, done: false }])),
    bookReadings: [],
    rewardGivenToday: false,
  };
}

function seedScrolls() {
  return [
    {
      id: "seed-1",
      author: "هرمیون گرنجر",
      house: "gryffindor",
      time: "۱۰:۱۲",
      text: "امروز کشف معما واقعاً زیرکانه بود! یادآوری کرد که گاهی ساده‌ترین پاسخ، همانی است که جلوی چشممان پرواز می‌کند 🦉 #کشف_معما #هاگوارتز",
      likes: 14,
      liked: false,
      reposts: 3,
      reposted: false,
      replies: [{ author: "رون ویزلی", text: "من سه بار جواب دادم تا بالاخره فهمیدم 😅" }],
    },
    {
      id: "seed-2",
      author: "جینی ویزلی",
      house: "gryffindor",
      time: "۰۹:۴۵",
      text: "امروز پنج صفحه از یک کتاب خواندم؛ اسم کتاب و یک جمله‌اش را با شما به اشتراک می‌گذارم 📖 #کتاب",
      likes: 21,
      liked: false,
      reposts: 6,
      reposted: false,
      replies: [],
    },
    {
      id: "seed-3",
      author: "لونا لاوگود",
      house: "ravenclaw",
      time: "دیروز",
      text: "امروز سه پیام در تالار بزرگ فرستادم و با دوستانم گفت‌وگو کردم 🦉 #تالار_بزرگ",
      likes: 9,
      liked: false,
      reposts: 1,
      reposted: false,
      grid: "",
      replies: [],
    },
  ];
}

function seedChats() {
  return {
    global: [
      { id: "g1", author: "رون ویزلی", house: "gryffindor", time: "۰۹:۳۰", text: "صبح بخیر همه! امروز مأموریت توییت را انجام دادید؟" },
      { id: "g2", author: "هرمیون گرنجر", house: "gryffindor", time: "۰۹:۳۴", text: "من پنج صفحه از کتاب امروز را خواندم 📖 اسم کتاب و یک جمله‌اش را هم ثبت کردم." },
      { id: "g3", author: "سدریک دیگوری", house: "hufflepuff", time: "۰۹:۴۱", text: "امروز سه پیام در تالار بزرگ فرستادم، شما هم شرکت کنید 🦉" },
      { id: "g4", author: "دراکو مالفوی", house: "slytherin", time: "۰۹:۵۲", text: "البته که اسلیترین امروز جام را پس می‌گیرد." },
    ],
    house: {
      gryffindor: [
        { id: "hg1", author: "جینی ویزلی", house: "gryffindor", time: "۰۹:۲۰", text: "گریفیندورها! مأموریت‌های تازه را فراموش نکنید، شجاعت یعنی شروع زودتر 😄" },
        { id: "hg2", author: "نویل لانگباتم", house: "gryffindor", time: "۰۹:۴۴", text: "من پنج صفحه از کتاب خواندم و اسمش و یک جمله‌اش را ثبت کردم." },
      ],
      hufflepuff: [
        { id: "hh1", author: "سدریک دیگوری", house: "hufflepuff", time: "۰۹:۲۲", text: "همه با هم مأموریت‌ها را تمام کنیم، وفاداری یعنی پیشرفت گروهی 🌻" },
      ],
      ravenclaw: [
        { id: "hr1", author: "پدما پاتیل", house: "ravenclaw", time: "۰۹:۱۸", text: "راهنمایی معمای امروز را در طومارها گذاشتم، فقط برای اعضای کنجکاو 🦅" },
      ],
      slytherin: [
        { id: "hs1", author: "دراکو مالفوی", house: "slytherin", time: "۰۹:۱۶", text: "امروز سه پیام در تالار بزرگ می‌فرستم؛ پیروزی قطعی است." },
      ],
    },
    private: {
      hermione: [
        { id: "ph1", author: "هرمیون گرنجر", house: "gryffindor", time: "۰۹:۳۵", text: "سلام! اگر توییت امروز را فرستادی، در طومار هم با ما به اشتراک بگذار." },
      ],
      ron: [
        { id: "pr1", author: "رون ویزلی", house: "gryffindor", time: "۰۹:۳۸", text: "بعد از مأموریت کتاب می‌بینمت!" },
      ],
      luna: [
        { id: "pl1", author: "لونا لاوگود", house: "ravenclaw", time: "۰۹:۴۰", text: "کتاب خوبی پیدا کردم؛ پنج صفحه‌اش را خواندم و جمله‌ای برای شما آوردم 🌙" },
      ],
    },
  };
}

function defaultState(house) {
  return {
    version: STATE_VERSION,
    house,
    /* earnedPoints is the personal score; it is deliberately not a house total. */
    user: { name: "جادوگر هاگوارتز", streak: 3, galleons: 42, earnedPoints: 0 },
    daily: makeDaily(todayKey()),
    chat: seedChats(),
    scrolls: seedScrolls(),
  };
}

/** Keep only the current mission ids; old library/watchhouse/owl progress is not carried over. */
function normalizeQuests(daily, reset = false) {
  const source = daily.quests && typeof daily.quests === "object" ? daily.quests : {};
  const questDefs = getConfiguredQuestDefs(daily.date || todayKey(), QUEST_DEFS);
  daily.quests = Object.fromEntries(questDefs.map((def) => {
    const current = reset ? null : source[def.id];
    const progress = current && typeof current === "object"
      ? Math.max(0, Math.min(def.target, Number(current.progress) || 0))
      : 0;
    return [def.id, {
      progress,
      done: Boolean(current && current.done) || progress >= def.target,
    }];
  }));
  if (reset || !Array.isArray(daily.bookReadings)) daily.bookReadings = [];
}

function mergeState(saved, house) {
  const base = defaultState(house);
  if (!saved || typeof saved !== "object") return base;
  const savedVersion = Number(saved.version) || 1;
  const needsMigration = savedVersion < STATE_VERSION;
  const merged = {
    ...base,
    ...saved,
    version: STATE_VERSION,
    house: HOUSE_IDS.includes(house) ? house : (HOUSE_IDS.includes(saved.house) ? saved.house : "gryffindor"),
    user: { ...base.user, ...(saved.user || {}) },
    chat: { ...base.chat, ...(saved.chat || {}) },
    scrolls: Array.isArray(saved.scrolls) ? saved.scrolls : base.scrolls,
    daily: { ...base.daily, ...(saved.daily || {}) },
  };
  merged.daily = refreshDaily(merged.daily);
  /* Version 1 scores belonged to the old house-total formula. Start the new
     personal competition at zero once, without clearing chat or scrolls. */
  if (needsMigration) merged.user.earnedPoints = 0;
  normalizeQuests(merged.daily, needsMigration);
  normalizeMemberHouses(merged);
  return merged;
}

/** گروه پیام‌ها/طومارهای اعضای شناخته‌شده را با نقشهٔ قطعی هماهنگ می‌کند و پیام‌های خود کاربر را به گروه فعلی‌اش می‌رساند */
function normalizeMemberHouses(state) {
  const fix = (item) => {
    if (!item || typeof item !== "object") return;
    if (item.mine || item.author === state.user.name) item.house = state.house;
    else if (MEMBER_HOUSES[item.author]) item.house = MEMBER_HOUSES[item.author];
    if (Array.isArray(item.replies)) item.replies.forEach(fix);
  };
  (state.chat.global || []).forEach(fix);
  Object.values(state.chat.house || {}).forEach((list) => (list || []).forEach(fix));
  Object.values(state.chat.private || {}).forEach((list) => (list || []).forEach(fix));
  (state.scrolls || []).forEach(fix);
}

function refreshDaily(daily) {
  const today = todayKey();
  if (daily && daily.date === today) return daily;
  return makeDaily(today);
}

/** House totals are independent from the personal score and start at zero. */
export function createStore() {
  const house = detectHouse();
  const saved = readJson(STATE_KEY, null);
  const needsMigration = Boolean(saved && (Number(saved.version) || 1) < STATE_VERSION);
  let state = mergeState(saved, house);
  const identity = getCurrentIdentity();
  const registeredScore = getMemberScoreForIdentity(identity);
  if (registeredScore !== null && registeredScore > Number(state.user.earnedPoints || 0)) {
    state.user.earnedPoints = registeredScore;
    writeJson(STATE_KEY, state);
  }
  if (needsMigration) writeJson(STATE_KEY, state);
  let adapter = null;
  const listeners = new Set();

  function persist() {
    writeJson(STATE_KEY, state);
    if (adapter && typeof adapter.persist === "function") {
      try { adapter.persist(state); } catch { /* بک‌اند در دسترس نیست */ }
    }
  }

  function emit(type, detail = {}) {
    const payload = { type, detail, state };
    listeners.forEach((fn) => {
      try { fn(payload); } catch { /* خطای یک شنونده نباید بقیه را متوقف کند */ }
    });
    if (typeof window !== "undefined" && window.dispatchEvent) {
      window.dispatchEvent(new CustomEvent(BUS_EVENT, { detail: payload }));
    }
  }

  function getHouse() {
    if (!HOUSE_IDS.includes(state.house)) state.house = "gryffindor";
    return state.house;
  }

  function getHouseInfo(id = getHouse()) {
    return HOUSES[id] || HOUSES.gryffindor;
  }

  function getBanStatus(channel) {
    return getActiveBan(getCurrentIdentity(), channel);
  }

  function rejectBan(channel) {
    const ban = getBanStatus(channel);
    if (!ban) return false;
    emit("ban", { channel, ban });
    return true;
  }

  function getHousePoints(id = getHouse()) {
    return Math.max(0, Number(getAdminHousePoints(id)) || 0);
  }

  function getAllHousePoints() {
    return HOUSE_IDS.map((id) => ({ ...HOUSES[id], points: getHousePoints(id) }));
  }

  function setHouse(id) {
    if (!HOUSE_IDS.includes(id) || id === state.house) return;
    state.house = id;
    state.user.earnedPoints = 0;
    normalizeMemberHouses(state);
    if (typeof document !== "undefined") document.documentElement.dataset.house = id;
    try { window.localStorage.setItem(HOUSE_KEY, id); } catch { /* نادیده */ }
    persist();
    emit("house", { house: id });
  }

  function getUser() {
    return state.user;
  }

  /** Personal score = the accumulated addPoints awards; house points never include it. */
  function getPersonalPoints() {
    const localScore = Math.max(0, Number(state.user.earnedPoints) || 0);
    const registeredScore = getMemberScoreForIdentity(getCurrentIdentity());
    return Math.max(localScore, registeredScore === null ? 0 : registeredScore);
  }

  function getDaily() {
    state.daily = refreshDaily(state.daily);
    return state.daily;
  }

  function updateDaily(section, patch) {
    const daily = getDaily();
    daily[section] = { ...(daily[section] || {}), ...patch };
    persist();
    emit("daily", { section, data: daily[section] });
    return daily[section];
  }

  /** رگه روزانه فقط یک بار در روز با نخستین پاداش ثبت می‌شود */
  function markActiveToday() {
    const daily = getDaily();
    if (!daily.rewardGivenToday) {
      state.user.streak = Number(state.user.streak || 0) + 1;
      daily.rewardGivenToday = true;
      return true;
    }
    return false;
  }

  function addPoints(amount, reason = "") {
    const delta = Math.max(0, Number(amount) || 0);
    const streakBumped = markActiveToday();
    state.user.earnedPoints = getPersonalPoints() + delta;
    const identity = getCurrentIdentity();
    identity.house = getHouse();
    syncMemberScore(identity, state.user.earnedPoints, { silent: true });
    persist();
    emit("points", {
      delta,
      reason,
      total: getHousePoints(),
      personalTotal: getPersonalPoints(),
      house: getHouse(),
      streakBumped,
    });
    return getHousePoints();
  }

  function addGalleons(amount, reason = "") {
    const delta = Math.round(Number(amount) || 0);
    state.user.galleons = Math.max(0, Number(state.user.galleons || 0) + delta);
    persist();
    emit("galleons", { delta, reason, total: state.user.galleons });
    return state.user.galleons;
  }

  function getQuests() {
    const daily = getDaily();
    normalizeQuests(daily);
    const quests = daily.quests && typeof daily.quests === "object" ? daily.quests : {};
    const questDefs = getConfiguredQuestDefs(daily.date || todayKey(), QUEST_DEFS);
    return questDefs.map((def) => ({
      ...def,
      ...(quests[def.id] || { progress: 0, done: false }),
    }));
  }

  function advanceQuest(id, amount = 1, details = {}) {
    const daily = getDaily();
    const def = getConfiguredQuestDefs(daily.date || todayKey(), QUEST_DEFS).find((q) => q.id === id);
    if (!def) return null;
    daily.quests = daily.quests && typeof daily.quests === "object" ? daily.quests : {};
    const current = daily.quests[id] || { progress: 0, done: false };
    if (current.done) return current;
    const previousProgress = Number(current.progress) || 0;
    const progress = Math.min(def.target, previousProgress + Math.max(0, Number(amount) || 0));
    const done = progress >= def.target;
    daily.quests[id] = { progress, done };

    /* The book mission has one deliberately simple record: title + one sentence.
       The UI submits five pages at once; no page-by-page tracking system is needed. */
    if (id === "book" && progress > previousProgress && details && details.title && details.sentence) {
      daily.bookReadings = [...(Array.isArray(daily.bookReadings) ? daily.bookReadings : []), {
        id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: String(details.title).trim(),
        sentence: String(details.sentence).trim(),
        pages: progress - previousProgress,
        date: todayKey(),
      }];
    }

    if (done) {
      addPoints(def.reward, `مأموریت: ${def.title}`);
      addGalleons(def.galleons, `مأموریت: ${def.title}`);
    }
    persist();
    emit("quest", { id, progress, done, def });
    return daily.quests[id];
  }

  function recordBookReading(details = {}) {
    const cleanTitle = String(details?.title || "").trim();
    const cleanSentence = String(details?.sentence || "").trim();
    if (!cleanTitle || !cleanSentence) return null;
    return advanceQuest("book", 5, { title: cleanTitle, sentence: cleanSentence });
  }

  function getChat(channel, peer = "") {
    if (channel === "house") return (state.chat.house && state.chat.house[getHouse()]) || [];
    if (channel === "private") return (state.chat.private && state.chat.private[peer]) || [];
    return state.chat.global || [];
  }

  function addChatMessage(channel, payload) {
    payload = payload || {};
    const isOwnMessage = payload.mine === true
      || payload.author === state.user.name
      || (!payload.author && payload.mine !== false);
    if (isOwnMessage && rejectBan("chat")) return null;
    const message = {
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      author: payload.author || state.user.name,
      house: payload.house || getHouse(),
      time: payload.time || nowTimeLabel(),
      text: String(payload.text || "").trim(),
      mine: Boolean(payload.mine),
    };
    if (!message.text) return null;

    if (channel === "house") {
      const key = message.house || getHouse();
      state.chat.house = state.chat.house || {};
      state.chat.house[key] = [...(state.chat.house[key] || []), message];
    } else if (channel === "private") {
      const peer = payload.peer || "hermione";
      state.chat.private = state.chat.private || {};
      state.chat.private[peer] = [...(state.chat.private[peer] || []), message];
    } else {
      state.chat.global = [...(state.chat.global || []), message];
    }

    persist();
    emit("chat", { channel, peer: payload.peer || "", message });
    if (channel === "global" && isOwnMessage) advanceQuest("globalChat", 1);

    /* درگاه آماده اتصال به Firebase / WebSocket */
    if (adapter && typeof adapter.sendChat === "function") {
      try { adapter.sendChat({ channel, ...payload, message }); } catch { /* نادیده */ }
    }
    return message;
  }

  function getScrolls() {
    return Array.isArray(state.scrolls) ? state.scrolls : [];
  }

  function addScroll(payload) {
    payload = payload || {};
    const isOwnScroll = payload.mine === true
      || payload.author === state.user.name
      || (!payload.author && payload.mine !== false);
    if (isOwnScroll && rejectBan("scrolls")) return null;
    const post = {
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      author: payload.author || state.user.name,
      house: payload.house || getHouse(),
      time: payload.time || nowTimeLabel(),
      text: String(payload.text || "").trim(),
      grid: payload.grid || "",
      likes: 0,
      liked: false,
      reposts: 0,
      reposted: false,
      replies: [],
      repostOf: payload.repostOf || null,
    };
    if (!post.text && !post.grid) return null;
    state.scrolls = [post, ...getScrolls()];
    persist();
    emit("scroll", { action: "add", post });
    if (payload.mine !== false && post.author === state.user.name) advanceQuest("tweet", 1);
    return post;
  }

  function toggleLike(id) {
    if (rejectBan("scrolls")) return null;
    const post = getScrolls().find((p) => p.id === id);
    if (!post) return null;
    post.liked = !post.liked;
    post.likes = Math.max(0, Number(post.likes || 0) + (post.liked ? 1 : -1));
    persist();
    emit("scroll", { action: "like", post });
    return post;
  }

  /** بازنشر با جغد: یک طومار بازنشری در ابتدای فید می‌سازد و با لغو، آن را حذف می‌کند */
  function retweet(id) {
    if (rejectBan("scrolls")) return null;
    const post = getScrolls().find((p) => p.id === id);
    if (!post) return null;
    const targetId = post.repostOf || post.id;
    const target = getScrolls().find((p) => p.id === targetId) || post;
    target.reposted = !target.reposted;
    target.reposts = Math.max(0, Number(target.reposts || 0) + (target.reposted ? 1 : -1));
    if (target.reposted) {
      state.scrolls = [{
        id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        author: state.user.name,
        house: getHouse(),
        time: nowTimeLabel(),
        text: "",
        grid: "",
        likes: 0,
        liked: false,
        reposts: 0,
        reposted: true,
        replies: [],
        repostOf: target.id,
      }, ...getScrolls()];
    } else {
      state.scrolls = getScrolls().filter((p) => !(p.repostOf === target.id && p.author === state.user.name));
    }
    persist();
    emit("scroll", { action: "retweet", post: target });
    return target;
  }

  function addReply(id, text) {
    if (rejectBan("scrolls")) return null;
    const post = getScrolls().find((p) => p.id === id);
    const clean = String(text || "").trim();
    if (!post || !clean) return null;
    post.replies = [...(post.replies || []), { author: state.user.name, house: getHouse(), text: clean }];
    persist();
    emit("scroll", { action: "reply", post });
    return post;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function setAdapter(next) {
    adapter = next;
    if (adapter && typeof adapter.load === "function") {
      try {
        const remote = adapter.load();
        if (remote && typeof remote === "object") {
          state = mergeState(remote, getHouse());
          emit("remoteSync", {});
        }
      } catch { /* نادیده */ }
    }
  }

  /* هماهنگی با تب‌های دیگر مرورگر و پنل مدیریت */
  if (typeof window !== "undefined") {
    const syncAdmin = () => {
      state = mergeState(readJson(STATE_KEY, null), detectHouse());
      emit("adminSync", {});
    };
    window.addEventListener(ADMIN_EVENT, syncAdmin);
    window.addEventListener("storage", (event) => {
      if (event.key === STATE_KEY) {
        state = mergeState(readJson(STATE_KEY, null), detectHouse());
        emit("storageSync", {});
      } else if (event.key === ADMIN_STATE_KEY) {
        syncAdmin();
      } else if (event.key === HOUSE_KEY) {
        const next = detectHouse();
        if (next !== state.house) {
          state.house = next;
          state.user.earnedPoints = 0;
          normalizeMemberHouses(state);
          persist();
          if (typeof document !== "undefined") document.documentElement.dataset.house = next;
          emit("house", { house: next });
        }
      }
    });
  }

  return {
    getState: () => state,
    getHouse,
    setHouse,
    getHouseInfo,
    getHousePoints,
    getAllHousePoints,
    getBanStatus,
    getUser,
    getPersonalPoints,
    getDaily,
    updateDaily,
    addPoints,
    addGalleons,
    getQuests,
    advanceQuest,
    recordBookReading,
    getChat,
    addChatMessage,
    getScrolls,
    addScroll,
    toggleLike,
    retweet,
    addReply,
    subscribe,
    setAdapter,
  };
}
