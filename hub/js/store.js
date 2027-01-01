/**
 * store.js — Centralized Hub state store backed by Hogwarts Watchhouse REST API + WebSocket.
 */

export const SITE_BASE = new URL("../../", import.meta.url).href;
export const ASSET_BASE = `${SITE_BASE}assets/`;
export const HOUSE_KEY = "hogwartsMyHouse";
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
    fa: "ریونکلاو",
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

export const PEERS = [];

export const QUEST_DEFS = [
  { id: "tweet", title: "ارسال 1 توییت", target: 1, unit: "توییت", reward: 15, galleons: 0, step: 1, icon: "📜", skipCost: 35 },
  { id: "book", title: "خواندن 5 صفحه کتاب(ذکر اسم کتاب و یه جمله از کتاب)", target: 5, unit: "صفحه", reward: 20, galleons: 0, step: 5, icon: "📖", skipCost: 35 },
  { id: "globalChat", title: "ارسال 3 پیام در چت تالار بزرگ", target: 3, unit: "پیام", reward: 10, galleons: 0, step: 1, icon: "🦉", skipCost: 35 },
];

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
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

const api = () => window.HogwartsAPI;

function detectInitialHouse() {
  try {
    const stored = window.localStorage.getItem(HOUSE_KEY) || "";
    if (HOUSE_IDS.includes(stored)) return stored;
  } catch { /* ignore */ }
  return "gryffindor";
}

export function createStore() {
  let state = {
    loaded: false,
    date: todayKey(),
    house: detectInitialHouse(),
    housePoints: Object.fromEntries(HOUSE_IDS.map((id) => [id, 0])),
    user: { id: "", name: "جادوگر هاگوارتز", username: "", streak: 0, galleons: 0, earnedPoints: 0 },
    bans: { chat: null, scrolls: null },
    counts: { chat: 0, scrolls: 0 },
    challenge: null,
    quests: QUEST_DEFS.map((q) => ({ ...q, progress: 0, done: false })),
    bookReadings: [],
    riddle: { date: todayKey(), q: "", hint: "", hasHint: false, reward: 30, galleons: 3, solved: false, answer: "" },
    contacts: [],
    chat: { global: [], house: [], private: {} },
    scrolls: [],
  };

  const listeners = new Set();
  let ws = null;
  let wsRetryTimer = null;

  function emit(type, detail = {}) {
    const payload = { type, detail, state };
    listeners.forEach((fn) => {
      try { fn(payload); } catch { /* ignore listener errors */ }
    });
    if (typeof window !== "undefined" && window.dispatchEvent) {
      window.dispatchEvent(new CustomEvent(BUS_EVENT, { detail: payload }));
    }
  }

  function applyRewards(rewards, reason = "") {
    if (!rewards) return;
    state.user.earnedPoints = Number(rewards.personalPoints ?? state.user.earnedPoints);
    state.user.galleons = Number(rewards.galleons ?? state.user.galleons);
    state.user.streak = Number(rewards.streak ?? state.user.streak);
    emit("points", {
      total: getHousePoints(),
      personalTotal: state.user.earnedPoints,
      house: getHouse(),
      streakBumped: Boolean(rewards.streakBumped),
      reason,
    });
    emit("galleons", { total: state.user.galleons, reason });
  }

  function connectWebSocket() {
    if (!api() || typeof WebSocket === "undefined" || ws) return;
    try {
      const socket = new WebSocket(api().wsUrl());
      ws = socket;
      socket.addEventListener("message", (event) => {
        let data = null;
        try { data = JSON.parse(event.data); } catch { return; }
        if (!data || data.type !== "chat:message" || !data.message) return;
        const msg = data.message;
        // Skip echo of our own message already appended from POST response
        if (msg.authorId && msg.authorId === state.user.id) return;
        if (data.channel === "global") {
          if (!state.chat.global.some((m) => m.id === msg.id)) {
            state.chat.global = [...state.chat.global, msg];
            state.counts.chat += 1;
            emit("chat", { channel: "global", peer: "", message: msg });
          }
        } else if (data.channel === "house" && data.house === getHouse()) {
          if (!state.chat.house.some((m) => m.id === msg.id)) {
            state.chat.house = [...state.chat.house, msg];
            state.counts.chat += 1;
            emit("chat", { channel: "house", peer: "", message: msg });
          }
        } else if (data.channel === "private") {
          const peerId = data.senderId === state.user.id ? data.recipientId : data.senderId;
          const list = state.chat.private[peerId] || [];
          if (!list.some((m) => m.id === msg.id)) {
            state.chat.private[peerId] = [...list, msg];
            emit("chat", { channel: "private", peer: peerId, message: msg });
          }
        }
      });
      socket.addEventListener("close", () => {
        ws = null;
        if (!wsRetryTimer) {
          wsRetryTimer = window.setTimeout(() => {
            wsRetryTimer = null;
            if (window.HogwartsAuth?.canAccessProtected?.()) connectWebSocket();
          }, 4000);
        }
      });
      socket.addEventListener("error", () => {
        socket.close();
      });
    } catch {
      ws = null;
    }
  }

  async function refreshSummary() {
    if (!api()) return state;
    const data = await api().get("/hub/summary");
    state.date = data.date || todayKey();
    if (HOUSE_IDS.includes(data.house)) state.house = data.house;
    if (Array.isArray(data.houses)) {
      data.houses.forEach((h) => {
        if (HOUSE_IDS.includes(h.id)) state.housePoints[h.id] = Number(h.points) || 0;
      });
    }
    if (data.user) {
      state.user = {
        id: data.user.id || "",
        username: data.user.username || "",
        name: data.user.profile?.name || data.user.username || "جادوگر هاگوارتز",
        streak: Number(data.user.streak) || 0,
        galleons: Number(data.user.galleons) || 0,
        earnedPoints: Number(data.user.personalPoints) || 0,
      };
    }
    state.bans = data.bans || { chat: null, scrolls: null };
    if (data.counts) state.counts = data.counts;
    state.challenge = data.challenge || null;
    if (Array.isArray(data.quests)) state.quests = data.quests;
    if (Array.isArray(data.bookReadings)) state.bookReadings = data.bookReadings;
    if (data.riddle) state.riddle = data.riddle;
    state.loaded = true;
    emit("remoteSync", {});
    connectWebSocket();
    return state;
  }

  async function loadRiddle(includeHint = false) {
    if (!api()) return state.riddle;
    const data = await api().get(`/riddle/today${includeHint ? "?hint=1" : ""}`);
    if (data.riddle) {
      state.riddle = { ...state.riddle, ...data.riddle };
      emit("daily", { section: "riddle", data: state.riddle });
    }
    return state.riddle;
  }

  async function submitRiddleAnswer(answer) {
    const data = await api().post("/riddle/today/answer", { answer });
    if (data.correct) {
      state.riddle = {
        ...state.riddle,
        solved: true,
        answer,
        canonicalAnswer: data.canonicalAnswer || state.riddle.canonicalAnswer || "",
      };
      if (data.rewards) applyRewards(data.rewards, "کشف معما");
      emit("daily", { section: "riddle", data: state.riddle });
    } else {
      state.riddle = { ...state.riddle, answer };
    }
    return data;
  }

  async function recordBookReading(details = {}) {
    try {
      const data = await api().post("/quests/book", {
        title: String(details.title || "").trim(),
        sentence: String(details.sentence || "").trim(),
      });
      if (Array.isArray(data.quests)) state.quests = data.quests;
      if (Array.isArray(data.bookReadings)) state.bookReadings = data.bookReadings;
      if (data.rewards) applyRewards(data.rewards, "مأموریت کتاب");
      emit("quest", { id: "book", done: Boolean(data.newlyCompleted || data.quest?.done) });
      return data.quest || { done: Boolean(data.newlyCompleted) };
    } catch (err) {
      return { error: err.message || "ثبت کتاب انجام نشد." };
    }
  }

  async function skipQuest(questId) {
    try {
      const data = await api().post(`/quests/${encodeURIComponent(questId)}/skip`, {});
      if (Array.isArray(data.quests)) state.quests = data.quests;
      if (data.rewards) applyRewards(data.rewards, "رد کردن مأموریت");
      emit("quest", { id: questId, done: true, skipped: true });
      return { ok: true, quest: data.quest, rewards: data.rewards };
    } catch (err) {
      return { ok: false, message: err.message || "رد کردن مأموریت انجام نشد." };
    }
  }

  async function searchChatUsers(query) {
    if (!api()) return [];
    const q = String(query || "").trim();
    if (!q) return [];
    const data = await api().get(`/chat/users/search?q=${encodeURIComponent(q)}`);
    return Array.isArray(data.users) ? data.users : [];
  }

  async function loadContacts() {
    if (!api()) return [];
    const data = await api().get("/chat/contacts");
    state.contacts = Array.isArray(data.contacts) ? data.contacts : [];
    emit("contacts", { contacts: state.contacts });
    return state.contacts;
  }

  async function loadChat(channel, peerId = "") {
    if (!api()) return [];
    const query = channel === "private"
      ? `channel=private&peerId=${encodeURIComponent(peerId)}`
      : `channel=${encodeURIComponent(channel)}`;
    const data = await api().get(`/chat/messages?${query}`);
    const messages = Array.isArray(data.messages) ? data.messages : [];
    if (channel === "house") state.chat.house = messages;
    else if (channel === "private") state.chat.private[peerId] = messages;
    else state.chat.global = messages;
    emit("chatLoaded", { channel, peer: peerId });
    return messages;
  }

  async function sendChatMessage(channel, { text, peerId = "", replyToId = null }) {
    try {
      const data = await api().post("/chat/messages", {
        channel,
        peerId: channel === "private" ? peerId : undefined,
        replyToId: replyToId || undefined,
        text,
      });
      const msg = data.message;
      if (channel === "house") {
        if (!state.chat.house.some((m) => m.id === msg.id)) state.chat.house = [...state.chat.house, msg];
      } else if (channel === "private") {
        const list = state.chat.private[peerId] || [];
        if (!list.some((m) => m.id === msg.id)) state.chat.private[peerId] = [...list, msg];
      } else {
        if (!state.chat.global.some((m) => m.id === msg.id)) state.chat.global = [...state.chat.global, msg];
      }
      state.counts.chat += 1;
      if (data.questUpdate) {
        if (data.questUpdate.quest) {
          state.quests = state.quests.map((q) => (q.id === data.questUpdate.quest.id ? data.questUpdate.quest : q));
        }
        if (data.questUpdate.rewards) applyRewards(data.questUpdate.rewards, "مأموریت تالار بزرگ");
        emit("quest", { id: "globalChat", done: Boolean(data.questUpdate.newlyCompleted) });
      }
      emit("chat", { channel, peer: peerId, message: msg });
      return { ok: true, message: msg, questUpdate: data.questUpdate };
    } catch (err) {
      if (err.code === "BANNED" && err.data?.details?.ban) {
        state.bans.chat = err.data.details.ban;
        emit("ban", { channel: "chat", ban: err.data.details.ban });
      }
      return { ok: false, message: err.message || "پیام ارسال نشد.", banned: err.code === "BANNED" };
    }
  }

  async function searchHashtags(query = "") {
    if (!api()) return [];
    const data = await api().get(`/scrolls/hashtags?q=${encodeURIComponent(String(query || "").trim())}`);
    return Array.isArray(data.hashtags) ? data.hashtags : [];
  }

  async function loadScrolls(tag = "") {
    if (!api()) return [];
    const qs = tag ? `?tag=${encodeURIComponent(tag)}` : "";
    const data = await api().get(`/scrolls${qs}`);
    state.scrolls = Array.isArray(data.scrolls) ? data.scrolls : [];
    state.counts.scrolls = state.scrolls.length;
    emit("scroll", { action: "load" });
    return state.scrolls;
  }

  async function addScroll(payload = {}) {
    try {
      const data = await api().post("/scrolls", {
        text: payload.text || "",
        grid: payload.grid || "",
      });
      if (Array.isArray(data.scrolls)) {
        state.scrolls = data.scrolls;
        state.counts.scrolls = data.scrolls.length;
      }
      if (data.questUpdate) {
        if (data.questUpdate.quest) {
          state.quests = state.quests.map((q) => (q.id === data.questUpdate.quest.id ? data.questUpdate.quest : q));
        }
        if (data.questUpdate.rewards) applyRewards(data.questUpdate.rewards, "مأموریت توییت");
        emit("quest", { id: "tweet", done: Boolean(data.questUpdate.newlyCompleted) });
      }
      emit("scroll", { action: "add", post: data.post });
      return { ok: true, post: data.post, questUpdate: data.questUpdate };
    } catch (err) {
      if (err.code === "BANNED" && err.data?.details?.ban) {
        state.bans.scrolls = err.data.details.ban;
        emit("ban", { channel: "scrolls", ban: err.data.details.ban });
      }
      return { ok: false, message: err.message || "طومار ارسال نشد.", banned: err.code === "BANNED" };
    }
  }

  async function toggleLike(id) {
    try {
      const data = await api().post(`/scrolls/${encodeURIComponent(id)}/like`, {});
      if (Array.isArray(data.scrolls)) state.scrolls = data.scrolls;
      emit("scroll", { action: "like", id });
      return { ok: true, liked: Boolean(data.liked) };
    } catch (err) {
      if (err.code === "BANNED" && err.data?.details?.ban) {
        state.bans.scrolls = err.data.details.ban;
        emit("ban", { channel: "scrolls", ban: err.data.details.ban });
      }
      return { ok: false, message: err.message, banned: err.code === "BANNED" };
    }
  }

  async function retweet(id) {
    try {
      const data = await api().post(`/scrolls/${encodeURIComponent(id)}/repost`, {});
      if (Array.isArray(data.scrolls)) state.scrolls = data.scrolls;
      emit("scroll", { action: "retweet", id });
      return { ok: true, reposted: Boolean(data.reposted) };
    } catch (err) {
      if (err.code === "BANNED" && err.data?.details?.ban) {
        state.bans.scrolls = err.data.details.ban;
        emit("ban", { channel: "scrolls", ban: err.data.details.ban });
      }
      return { ok: false, message: err.message, banned: err.code === "BANNED" };
    }
  }

  async function addReply(id, text) {
    try {
      const data = await api().post(`/scrolls/${encodeURIComponent(id)}/replies`, { text });
      if (Array.isArray(data.scrolls)) state.scrolls = data.scrolls;
      emit("scroll", { action: "reply", id });
      return { ok: true };
    } catch (err) {
      if (err.code === "BANNED" && err.data?.details?.ban) {
        state.bans.scrolls = err.data.details.ban;
        emit("ban", { channel: "scrolls", ban: err.data.details.ban });
      }
      return { ok: false, message: err.message, banned: err.code === "BANNED" };
    }
  }

  function getHouse() {
    return HOUSE_IDS.includes(state.house) ? state.house : "gryffindor";
  }

  function getHouseInfo(id = getHouse()) {
    return HOUSES[id] || HOUSES.gryffindor;
  }

  function getBanStatus(channel) {
    const ban = state.bans?.[channel] || null;
    if (!ban || ban.liftedAt || Number(ban.expiresAt) <= Date.now()) return null;
    return ban;
  }

  function getHousePoints(id = getHouse()) {
    return Math.max(0, Number(state.housePoints[id]) || 0);
  }

  function getAllHousePoints() {
    return HOUSE_IDS.map((id) => ({ ...HOUSES[id], points: getHousePoints(id) }));
  }

  function getChat(channel, peer = "") {
    if (channel === "house") return state.chat.house || [];
    if (channel === "private") return state.chat.private[peer] || [];
    return state.chat.global || [];
  }

  return {
    getState: () => state,
    refreshSummary,
    getHouse,
    getHouseInfo,
    getHousePoints,
    getAllHousePoints,
    getBanStatus,
    getUser: () => state.user,
    getPersonalPoints: () => Math.max(0, Number(state.user.earnedPoints) || 0),
    getDaily: () => ({ date: state.date, riddle: state.riddle, bookReadings: state.bookReadings, quests: state.quests }),
    getChallenge: () => state.challenge,
    getCounts: () => state.counts,
    getQuests: () => state.quests,
    recordBookReading,
    skipQuest,
    getRiddle: () => state.riddle,
    loadRiddle,
    submitRiddleAnswer,
    getContacts: () => state.contacts,
    searchChatUsers,
    loadContacts,
    getChat,
    loadChat,
    addChatMessage: sendChatMessage,
    getScrolls: () => state.scrolls,
    searchHashtags,
    loadScrolls,
    addScroll,
    toggleLike,
    retweet,
    addReply,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
