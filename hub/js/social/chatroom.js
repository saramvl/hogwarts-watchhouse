/**
 * chatroom.js — پیام‌رسان جغد (تالار بزرگ، هم‌گروهی‌ها، خصوصی، Saved Letters)
 * رنگ‌بندی پیام‌ها بر اساس گروه هر عضو؛ قابلیت ریپلای و جست‌وجوی پیوی با آیدی.
 */

import { HOUSES } from "../store.js";
import { addReport } from "../admin-store.js";

const CHANNELS = [
  { id: "global", label: "تالار بزرگ", icon: "🌍" },
  { id: "house", label: "هم‌گروهی‌ها", icon: "🛡️" },
  { id: "private", label: "خصوصی", icon: "✉️" },
];

const APPLE_EMOJI_CDN = "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/";

const EMOJI_CATEGORIES = [
  {
    id: "faces",
    label: "شکلک‌ها",
    items: [
      ["😀", "1f600"], ["😁", "1f601"], ["😂", "1f602"], ["🤣", "1f923"], ["😊", "1f60a"], ["😇", "1f607"], ["🥰", "1f970"],
      ["😍", "1f60d"], ["😘", "1f618"], ["😉", "1f609"], ["😎", "1f60e"], ["🤩", "1f929"], ["🥳", "1f973"], ["😏", "1f60f"],
      ["🤔", "1f914"], ["🤨", "1f928"], ["😌", "1f60c"], ["😴", "1f634"], ["🥹", "1f979"], ["🥺", "1f97a"], ["😭", "1f62d"],
      ["😮", "1f62e"], ["😱", "1f631"], ["😳", "1f633"], ["🤯", "1f92f"], ["😅", "1f605"], ["🥲", "1f972"], ["🤪", "1f92a"],
      ["😤", "1f624"], ["😡", "1f621"], ["🤫", "1f92b"], ["🤭", "1f92d"], ["🙄", "1f644"], ["😬", "1f62c"], ["🤗", "1f917"],
    ],
  },
  {
    id: "magic",
    label: "هاگوارتز",
    items: [
      ["🦉", "1f989"], ["🪄", "1fa84"], ["✨", "2728"], ["⚡", "26a1"], ["🔮", "1f52e"], ["📜", "1f4dc"], ["📖", "1f4d6"],
      ["🏰", "1f3f0"], ["🦁", "1f981"], ["🐍", "1f40d"], ["🦅", "1f985"], ["🦡", "1f9a1"], ["🏆", "1f3c6"], ["🪙", "1fa99"],
      ["🔥", "1f525"], ["🌙", "1f319"], ["⭐", "2b50"], ["🌟", "1f31f"], ["🕯️", "1f56f-fe0f"], ["🧪", "1f9ea"], ["🎩", "1f3a9"],
      ["🧙", "1f9d9"], ["✉️", "2709-fe0f"], ["🗝️", "1f5dd-fe0f"], ["📚", "1f4da"], ["🎬", "1f3ac"], ["🍿", "1f37f"], ["☕", "2615"],
    ],
  },
  {
    id: "hands",
    label: "قلب و دست",
    items: [
      ["❤️", "2764-fe0f"], ["🧡", "1f9e1"], ["💛", "1f49b"], ["💚", "1f49a"], ["💙", "1f499"], ["💜", "1f49c"], ["🖤", "1f5a4"],
      ["🤍", "1f90d"], ["💖", "1f496"], ["💗", "1f497"], ["💕", "1f495"], ["💔", "1f494"], ["💯", "1f4af"], ["👑", "1f451"],
      ["👍", "1f44d"], ["👎", "1f44e"], ["👏", "1f44f"], ["🙌", "1f64c"], ["🙏", "1f64f"], ["🤝", "1f91d"], ["👌", "1f44c"],
      ["✌️", "270c-fe0f"], ["🤞", "1f91e"], ["🫶", "1faf6"], ["💪", "1f4aa"], ["👋", "1f44b"], ["🫡", "1fae1"], ["🎉", "1f389"],
    ],
  },
];

function emojiToUnified(str) {
  return Array.from(str)
    .map((ch) => ch.codePointAt(0).toString(16).padStart(4, "0"))
    .join("-");
}

function appleEmojiImg(char, exactHex = "") {
  const full = exactHex || emojiToUnified(char);
  const altHex = full.replace(/-fe0f/g, "");
  const fallbackScript = altHex !== full
    ? `if(!this.dataset.t){this.dataset.t=1;this.src='${APPLE_EMOJI_CDN}${altHex}.png';}else{this.replaceWith(document.createTextNode(this.alt));}`
    : `this.replaceWith(document.createTextNode(this.alt));`;
  return `<img class="apple-emoji" src="${APPLE_EMOJI_CDN}${full}.png" alt="${escapeHtml(char)}" loading="lazy" decoding="async" onerror="${fallbackScript}" />`;
}

const EMOJI_REGEX = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*)/gu;

function formatChatText(text) {
  return escapeHtml(text).replace(EMOJI_REGEX, (match) => appleEmojiImg(match));
}

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const initials = (name) => String(name || "?").trim().charAt(0);

function houseVars(houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  return `style="--badge-main:${house.main};--badge-glow:${house.glow}"`;
}

function replyVars(houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  return `style="--reply-main:${house.main};--reply-glow:${house.glow}"`;
}

function banDate(value) {
  try {
    return new Date(value).toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return "زمان نامشخص";
  }
}

export function init({ root, store, ui }) {
  let channel = "global";
  let peer = "saved";
  let draft = "";
  let replyTarget = null;
  let reportTarget = null;
  let reportReason = "spam";
  let reportDetails = "";
  let banTimer = null;
  let loading = false;
  let userSearchQuery = "";
  let userSearchResults = [];
  let searchTimer = null;
  let customPeer = null;
  let emojiOpen = false;
  let emojiTab = "faces";

  function contacts() {
    const list = store.getContacts() || [];
    if (customPeer && !list.some((c) => c.id === customPeer.id)) {
      return [list[0], customPeer, ...list.slice(1)].filter(Boolean);
    }
    return list;
  }

  function ensurePeer() {
    const list = contacts();
    if (!list.length) return { id: "saved", name: "Saved Letters", saved: true, house: store.getHouse() };
    if (!peer || !list.some((p) => p.id === peer)) peer = list[0].id;
    return list.find((p) => p.id === peer) || list[0];
  }

  function currentMessages() {
    return store.getChat(channel, peer);
  }

  async function syncChannelMessages() {
    if (!window.HogwartsAuth?.canAccessProtected?.()) return;
    loading = true;
    try {
      if (channel === "private") {
        if (!store.getContacts().length) await store.loadContacts();
        const active = ensurePeer();
        if (active) await store.loadChat("private", active.id);
      } else {
        await store.loadChat(channel);
      }
    } catch {
      // handled gracefully by api.js offline banner
    } finally {
      loading = false;
      render();
    }
  }

  function renderMessages() {
    if (loading && !currentMessages().length) {
      return `<p class="hub-empty">در حال دریافت پیام‌ها…</p>`;
    }
    const messages = currentMessages();
    if (!messages.length) {
      return `<p class="hub-empty">${peer === "saved" && channel === "private" ? "یادداشت‌ها و نامه‌های مهمت را اینجا ذخیره کن." : "هنوز پیامی اینجا نیست."}</p>`;
    }
    return messages.map((m) => `
      <div class="chat__msg ${m.mine ? "is-mine" : ""} ${m.system ? "is-system" : ""}" ${houseVars(m.house)} data-house="${escapeHtml(m.house || "")}">
        <span class="chat__avatar" aria-hidden="true">${initials(m.author)}</span>
        <div class="chat__bubble">
          <div class="chat__meta">
            <span class="chat__name">${escapeHtml(m.author)}</span>
            <time class="chat__time">${escapeHtml(m.time)}</time>
          </div>
          ${m.replyTo ? `
            <div class="chat__reply-quote" ${replyVars(m.replyTo.house)}>
              <strong>${escapeHtml(m.replyTo.author)}</strong>
              <span>${formatChatText(m.replyTo.text)}</span>
            </div>` : ""}
          <p class="chat__text">${formatChatText(m.text)}</p>
          ${m.system ? "" : `
            <div class="chat__msg-actions">
              <button type="button" class="chat__reply-btn" data-reply-msg="${escapeHtml(m.id)}">پاسخ</button>
              ${!m.saved && !m.mine ? `<button type="button" class="chat__report-btn" data-report="${escapeHtml(m.id)}">گزارش</button>` : ""}
            </div>`}
        </div>
      </div>`).join("");
  }

  function renderReportPanel() {
    if (!reportTarget) return "";
    const reasons = [
      ["spam", "تبلیغات یا اسپم"],
      ["harassment", "توهین یا آزار"],
      ["inappropriate", "محتوای نامناسب"],
      ["other", "دلیل دیگر"],
    ];
    return `
      <form class="chat-report" id="chatReportForm" autocomplete="off">
        <div class="chat-report__head">
          <strong>گزارش پیام ${escapeHtml(reportTarget.author)}</strong>
          <button type="button" class="chat-report__close" data-cancel-report aria-label="بستن فرم گزارش">×</button>
        </div>
        <label>دلیل گزارش
          <select class="hub-input" id="reportReason" name="reason">
            ${reasons.map(([value, label]) => `<option value="${value}" ${reportReason === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
        <label>توضیح تکمیلی (اختیاری)
          <textarea class="hub-input" id="reportDetails" name="details" maxlength="1000">${escapeHtml(reportDetails)}</textarea>
        </label>
        <div class="chat-report__actions">
          <button type="submit" class="hub-btn hub-btn--sm">ارسال گزارش</button>
          <button type="button" class="hub-btn hub-btn--ghost hub-btn--sm" data-cancel-report>انصراف</button>
        </div>
      </form>`;
  }

  function renderSearchResults() {
    if (!userSearchQuery.trim()) return "";
    if (!userSearchResults.length) {
      return `<div class="chat__search-results"><span class="hub-empty" style="padding:4px 0">کاربری پیدا نشد.</span></div>`;
    }
    return `
      <div class="chat__search-results">
        ${userSearchResults.map((u) => `
          <button type="button" class="chat__contact" data-open-user="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.name)}" data-user-handle="${escapeHtml(u.username)}" data-user-house="${escapeHtml(u.house)}" ${houseVars(u.house)}>
            <span class="chat__avatar chat__avatar--sm" aria-hidden="true">${initials(u.name)}</span>
            <span dir="ltr">@${escapeHtml(u.username)}</span>
          </button>`).join("")}
      </div>`;
  }

  function renderEmojiPicker() {
    if (!emojiOpen) return "";
    const activeCat = EMOJI_CATEGORIES.find((c) => c.id === emojiTab) || EMOJI_CATEGORIES[0];
    return `
      <div class="chat__emoji-picker" id="chatEmojiPicker" role="dialog" aria-label="انتخاب ایموجی">
        <div class="chat__emoji-tabs" role="tablist">
          ${EMOJI_CATEGORIES.map((c) => `
            <button type="button" role="tab" class="chat__emoji-tab ${c.id === emojiTab ? "is-active" : ""}" aria-selected="${c.id === emojiTab}" data-emoji-tab="${c.id}">${c.label}</button>`).join("")}
        </div>
        <div class="chat__emoji-grid">
          ${activeCat.items.map(([char, hex]) => `
            <button type="button" class="chat__emoji-item" data-pick-emoji="${escapeHtml(char)}" aria-label="${escapeHtml(char)}">${appleEmojiImg(char, hex)}</button>`).join("")}
        </div>
      </div>`;
  }

  function insertEmojiAtCursor(emoji) {
    const input = root.querySelector("#chatInput");
    if (!input) {
      draft += emoji;
      return;
    }
    const start = typeof input.selectionStart === "number" ? input.selectionStart : input.value.length;
    const end = typeof input.selectionEnd === "number" ? input.selectionEnd : input.value.length;
    const next = input.value.slice(0, start) + emoji + input.value.slice(end);
    input.value = next.slice(0, 1000);
    draft = input.value;
    const caret = Math.min(input.value.length, start + emoji.length);
    input.focus({ preventScroll: true });
    try { input.setSelectionRange(caret, caret); } catch { /* ignore */ }
  }

  function render() {
    const myHouse = store.getHouseInfo();
    const list = contacts();
    const activePeer = channel === "private" ? ensurePeer() : null;
    const activeBan = typeof store.getBanStatus === "function" ? store.getBanStatus("chat") : null;
    // Private DMs and Saved Letters are never blocked by chat bans — only global & house chats
    const ban = channel === "global" || channel === "house" ? activeBan : null;
    if (banTimer) {
      window.clearTimeout(banTimer);
      banTimer = null;
    }
    if (ban) {
      const delay = Math.max(0, Number(ban.expiresAt) - Date.now());
      banTimer = window.setTimeout(() => { banTimer = null; render(); }, Math.min(delay + 100, 2147483647));
    }
    const subtitle = channel === "global"
      ? "تالار بزرگ"
      : channel === "house"
        ? myHouse.fa
        : activePeer?.saved
          ? "Saved Letters"
          : activePeer
            ? `${activePeer.name}${activePeer.username ? ` (@${activePeer.username})` : ""}`
            : "گفت‌وگوی خصوصی";

    const composerDisabled = Boolean(ban) || (channel === "private" && !activePeer);

    root.innerHTML = `
      <article class="hub-card" aria-labelledby="chatTitle">
        <div class="hub-card__head">
          <div class="hub-card__title-group">
            <span class="hub-card__icon" aria-hidden="true">🦉</span>
            <div>
              <h3 class="hub-card__title" id="chatTitle">پیام‌رسان جغد</h3>
              <p class="hub-card__sub">${escapeHtml(subtitle)}</p>
            </div>
          </div>
          ${ban ? `<span class="hub-chip hub-chip--muted">بن چت فعال</span>` : ""}
        </div>

        <div class="chat__tabs" role="tablist" aria-label="کانال‌های چت">
          ${CHANNELS.map((c) => `
            <button type="button" role="tab" class="chat__tab ${c.id === channel ? "is-active" : ""}" aria-selected="${c.id === channel}" data-channel="${c.id}">
              <span aria-hidden="true">${c.icon}</span> ${c.label}
            </button>`).join("")}
        </div>

        ${channel === "private" ? `
          <form class="chat__search" id="chatUserSearchForm" autocomplete="off">
            <input class="hub-input" id="chatUserSearch" type="text" dir="ltr" placeholder="جست‌وجو با آیدی (@username)..." value="${escapeHtml(userSearchQuery)}" aria-label="جست‌وجوی کاربر با آیدی" />
            <button class="hub-btn hub-btn--ghost hub-btn--sm" type="submit">جست‌وجو</button>
          </form>
          ${renderSearchResults()}
          <div class="chat__contacts" role="tablist" aria-label="مخاطبان">
            ${list.map((p) => `
              <button type="button" role="tab" class="chat__contact ${p.saved ? "chat__contact--saved" : ""} ${p.id === peer ? "is-active" : ""}" aria-selected="${p.id === peer}" data-peer="${escapeHtml(p.id)}" ${houseVars(p.house)}>
                <span class="chat__avatar chat__avatar--sm" aria-hidden="true">${p.saved ? "📌" : initials(p.name)}</span>
                <span>${escapeHtml(p.saved ? "Saved Letters" : p.name)}</span>
              </button>`).join("")}
          </div>` : ""}

        ${ban ? `<div class="chat__ban" role="alert">بن چت در تالار بزرگ و گروه فعال است؛ تا ${banDate(ban.expiresAt)} نمی‌توانی اینجا پیام بفرستی (خصوصی و Saved Letters آزاد است). دلیل: ${escapeHtml(ban.reason)}</div>` : ""}

        <div class="chat__messages" id="chatMessages" role="log" aria-live="polite">
          ${renderMessages()}
        </div>

        ${replyTarget ? `
          <div class="chat__reply-bar">
            <span class="chat__reply-bar__info">پاسخ به <strong>${escapeHtml(replyTarget.author)}</strong>: ${escapeHtml(replyTarget.text.slice(0, 70))}</span>
            <button type="button" class="chat__reply-bar__cancel" data-cancel-reply aria-label="لغو پاسخ">×</button>
          </div>` : ""}

        <div class="chat__composer-wrap">
          ${renderEmojiPicker()}
          <form class="chat__composer" id="chatComposer" autocomplete="off">
            <button type="button" class="chat__emoji-btn" id="chatEmojiToggle" aria-label="انتخاب ایموجی" aria-expanded="${emojiOpen}" title="ایموجی" ${composerDisabled ? "disabled" : ""}>
              ${appleEmojiImg("😊", "1f60a")}
            </button>
            <input class="hub-input" id="chatInput" type="text" maxlength="1000" placeholder="${channel === "private" && activePeer?.saved ? "یادداشت یا نامه برای خودت…" : "پیامی بنویسید…"}" aria-label="متن پیام" value="${escapeHtml(draft)}" ${composerDisabled ? "disabled" : ""} />
            <button class="hub-btn" type="submit" ${composerDisabled ? "disabled" : ""}>ارسال</button>
          </form>
        </div>
        ${renderReportPanel()}
      </article>`;

    scrollToEnd();
  }

  function scrollToEnd() {
    const box = root.querySelector("#chatMessages");
    if (box) box.scrollTop = box.scrollHeight;
  }

  async function runUserSearch() {
    const q = userSearchQuery.trim();
    if (!q) {
      userSearchResults = [];
      render();
      return;
    }
    try {
      userSearchResults = await store.searchChatUsers(q);
    } catch {
      userSearchResults = [];
    }
    render();
    const input = root.querySelector("#chatUserSearch");
    if (input) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  root.addEventListener("click", (event) => {
    if (event.target.closest("#chatEmojiToggle")) {
      emojiOpen = !emojiOpen;
      render();
      return;
    }
    const emojiTabBtn = event.target.closest("[data-emoji-tab]");
    if (emojiTabBtn) {
      emojiTab = emojiTabBtn.dataset.emojiTab;
      render();
      return;
    }
    const pickEmoji = event.target.closest("[data-pick-emoji]");
    if (pickEmoji) {
      insertEmojiAtCursor(pickEmoji.dataset.pickEmoji);
      return;
    }
    const tab = event.target.closest("[data-channel]");
    if (tab) {
      channel = tab.dataset.channel;
      reportTarget = null;
      replyTarget = null;
      syncChannelMessages();
      root.querySelector("#chatInput")?.focus({ preventScroll: true });
      return;
    }
    const contact = event.target.closest("[data-peer]");
    if (contact) {
      peer = contact.dataset.peer;
      reportTarget = null;
      replyTarget = null;
      syncChannelMessages();
      return;
    }
    const openUser = event.target.closest("[data-open-user]");
    if (openUser) {
      customPeer = {
        id: openUser.dataset.openUser,
        name: openUser.dataset.userName || openUser.dataset.userHandle,
        username: openUser.dataset.userHandle || "",
        house: openUser.dataset.userHouse || "gryffindor",
        saved: false,
      };
      peer = customPeer.id;
      userSearchQuery = "";
      userSearchResults = [];
      reportTarget = null;
      replyTarget = null;
      syncChannelMessages();
      return;
    }
    const replyBtn = event.target.closest("[data-reply-msg]");
    if (replyBtn) {
      const msg = currentMessages().find((item) => item.id === replyBtn.dataset.replyMsg);
      if (msg) {
        replyTarget = { id: msg.id, author: msg.author, text: msg.text };
        render();
        root.querySelector("#chatInput")?.focus({ preventScroll: true });
      }
      return;
    }
    if (event.target.closest("[data-cancel-reply]")) {
      replyTarget = null;
      render();
      return;
    }
    const reportButton = event.target.closest("[data-report]");
    if (reportButton) {
      const message = currentMessages().find((item) => item.id === reportButton.dataset.report);
      if (!message) return;
      reportTarget = {
        id: message.id,
        author: message.author,
        house: message.house,
        channel,
      };
      reportReason = "spam";
      reportDetails = "";
      render();
      root.querySelector("#reportReason")?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest("[data-cancel-report]")) {
      reportTarget = null;
      render();
    }
  });

  root.addEventListener("input", (event) => {
    if (event.target.id === "chatInput") draft = event.target.value;
    if (event.target.id === "reportDetails") reportDetails = event.target.value;
    if (event.target.id === "chatUserSearch") {
      userSearchQuery = event.target.value;
      if (searchTimer) window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(runUserSearch, 280);
    }
  });

  root.addEventListener("change", (event) => {
    if (event.target.id === "reportReason") reportReason = event.target.value;
  });

  root.addEventListener("submit", async (event) => {
    if (event.target.id === "chatUserSearchForm") {
      event.preventDefault();
      if (searchTimer) window.clearTimeout(searchTimer);
      await runUserSearch();
      return;
    }

    if (event.target.id === "chatReportForm") {
      event.preventDefault();
      if (!reportTarget) return;
      const result = await addReport({
        messageId: reportTarget.id,
        reason: root.querySelector("#reportReason")?.value || reportReason,
        details: root.querySelector("#reportDetails")?.value ?? reportDetails,
      });
      if (!result.ok) {
        ui.toast(result.message || "گزارش ثبت نشد.", "⚠️");
        return;
      }
      reportTarget = null;
      reportDetails = "";
      ui.toast("گزارش ثبت شد.", "✅");
      render();
      return;
    }

    if (event.target.id !== "chatComposer") return;
    event.preventDefault();
    const input = root.querySelector("#chatInput");
    const text = (input?.value || "").trim();
    if (!text) return;

    const submitBtn = event.target.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    const result = await store.addChatMessage(channel, {
      text,
      peerId: peer,
      replyToId: replyTarget ? replyTarget.id : null,
    });
    if (submitBtn) submitBtn.disabled = false;
    if (!result.ok) {
      ui.toast(result.message || "پیام ارسال نشد.", "🚫");
      render();
      return;
    }
    draft = "";
    replyTarget = null;
    emojiOpen = false;
    render();
    root.querySelector("#chatInput")?.focus({ preventScroll: true });
  });

  document.addEventListener("click", (event) => {
    if (!emojiOpen) return;
    if (event.target.closest("#chatEmojiPicker") || event.target.closest("#chatEmojiToggle")) return;
    emojiOpen = false;
    const picker = root.querySelector("#chatEmojiPicker");
    if (picker) picker.hidden = true;
    const btn = root.querySelector("#chatEmojiToggle");
    if (btn) btn.setAttribute("aria-expanded", "false");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && emojiOpen) {
      emojiOpen = false;
      const picker = root.querySelector("#chatEmojiPicker");
      if (picker) picker.hidden = true;
      const btn = root.querySelector("#chatEmojiToggle");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });

  window.addEventListener("hub:open-chat", (event) => {
    const next = event.detail && event.detail.channel;
    if (!CHANNELS.some((item) => item.id === next)) return;
    channel = next;
    reportTarget = null;
    replyTarget = null;
    syncChannelMessages();
  });

  store.subscribe(({ type, detail }) => {
    if (type === "ban") {
      ui.toast("بن فعال مانع ارسال پیام شد.", "🚫");
      render();
    } else if (type === "chat") {
      const sameChannel = detail.channel === channel && (channel !== "private" || detail.peer === peer || !detail.peer);
      if (sameChannel && !detail.message?.mine) {
        const box = root.querySelector("#chatMessages");
        if (box) {
          box.innerHTML = renderMessages();
          scrollToEnd();
        }
        if (detail.channel === "private") ui.toast(`پیام جدید از ${detail.message.author}`, "🦉");
      } else if (!detail.message?.mine && detail.channel === "private") {
        ui.toast(`پیام جدید از ${detail.message.author}`, "🦉");
      }
    } else if (["remoteSync"].includes(type)) {
      if (!currentMessages().length) syncChannelMessages();
      else render();
    }
  });

  render();
  syncChannelMessages();
  return { getChannel: () => channel };
}
