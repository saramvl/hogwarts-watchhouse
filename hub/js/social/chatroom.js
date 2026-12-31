/**
 * chatroom.js — پیام‌رسان جغد (تالار بزرگ، هم‌گروهی‌ها، خصوصی)
 * گزارش پیام‌ها در registry مشترک پنل مدیریت ثبت می‌شود.
 */

import { HOUSES, PEERS } from "../store.js";
import { addReport, getCurrentIdentity } from "../admin-store.js";

const CHANNELS = [
  { id: "global", label: "تالار بزرگ", icon: "🌍", title: "جهانی" },
  { id: "house", label: "هم‌گروهی‌ها", icon: "🛡️", title: "دانشکده" },
  { id: "private", label: "خصوصی", icon: "✉️", title: "PV" },
];

const AUTO_REPLIES = {
  global: [
    { author: "هرمیون گرنجر", house: "ravenclaw", text: "موافقم! راستی کشف معما امروز را حل کردی؟" },
    { author: "سدریک دیگوری", house: "hufflepuff", text: "خوش آمدی به تالار بزرگ 🌟" },
  ],
  house: [
    { text: "شجاعت یعنی همین پیام‌ها! به‌پیش برای جام 🏆" },
    { text: "امروز مأموریت‌های روزانه را با هم تمام می‌کنیم!" },
  ],
  private: [
    { text: "پیامت رسید 🦉 بعد از کلاس معجون‌سازی جواب کامل می‌دهم!" },
    { text: "عالیه! در طومار هم نتیجه‌ات را بگذار." },
  ],
};

const HOUSE_SPOKESPERSON = {
  gryffindor: "جینی ویزلی",
  hufflepuff: "سدریک دیگوری",
  ravenclaw: "پدما پاتیل",
  slytherin: "دراکو مالفوی",
};

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const initials = (name) => String(name || "?").trim().charAt(0);

function badge(houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  return `<span class="hub-house-badge" style="--badge-main:${house.main};--badge-glow:${house.glow}">${house.fa}</span>`;
}

function avatarStyle(houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  return `style="--badge-main:${house.main};--badge-glow:${house.glow}"`;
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
  let peer = PEERS[0].id;
  let draft = "";
  let reportTarget = null;
  let reportReason = "spam";
  let reportDetails = "";
  let banTimer = null;

  function currentMessages() {
    return store.getChat(channel, peer);
  }

  function renderMessages() {
    const messages = currentMessages();
    if (!messages.length) {
      return `<p class="hub-empty">هنوز پیامی اینجا نیست؛ اولین جغد را تو بفرست 🦉</p>`;
    }
    return messages.map((m) => `
      <div class="chat__msg ${m.mine ? "is-mine" : ""} ${m.system ? "is-system" : ""}" ${avatarStyle(m.house)} data-house="${escapeHtml(m.house || "")}">
        <span class="chat__avatar" aria-hidden="true">${initials(m.author)}</span>
        <div class="chat__bubble">
          <div class="chat__meta">
            <span class="chat__name">${escapeHtml(m.author)}</span>
            ${m.system ? "" : badge(m.house)}
            <time class="chat__time">${escapeHtml(m.time)}</time>
          </div>
          <p class="chat__text">${escapeHtml(m.text)}</p>
          ${m.system ? "" : `<button type="button" class="chat__report-btn" data-report="${escapeHtml(m.id)}" title="گزارش این پیام به ناظران">گزارش</button>`}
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
          <textarea class="hub-input" id="reportDetails" name="details" maxlength="1000" placeholder="جزئیات را بنویس…">${escapeHtml(reportDetails)}</textarea>
        </label>
        <div class="chat-report__actions">
          <button type="submit" class="hub-btn hub-btn--sm">ارسال گزارش 🦉</button>
          <button type="button" class="hub-btn hub-btn--ghost hub-btn--sm" data-cancel-report>انصراف</button>
        </div>
      </form>`;
  }

  function render() {
    const myHouse = store.getHouseInfo();
    const activePeer = PEERS.find((p) => p.id === peer) || PEERS[0];
    const ban = typeof store.getBanStatus === "function" ? store.getBanStatus("chat") : null;
    if (banTimer) {
      window.clearTimeout(banTimer);
      banTimer = null;
    }
    if (ban) {
      const delay = Math.max(0, Number(ban.expiresAt) - Date.now());
      banTimer = window.setTimeout(() => { banTimer = null; render(); }, Math.min(delay + 100, 2147483647));
    }
    const subtitle = channel === "global"
      ? "گفت‌وگوی همه دانشکده‌ها در تالار بزرگ"
      : channel === "house"
        ? `فقط اعضای ${myHouse.fa}`
        : `گفت‌وگوی خصوصی با ${activePeer.name}`;

    root.innerHTML = `
      <article class="hub-card" aria-labelledby="chatTitle">
        <div class="hub-card__head">
          <div class="hub-card__title-group">
            <span class="hub-card__icon" aria-hidden="true">🦉</span>
            <div>
              <h3 class="hub-card__title" id="chatTitle">پیام‌رسان جغد</h3>
              <p class="hub-card__sub">${subtitle}</p>
            </div>
          </div>
          <span class="hub-chip hub-chip--muted">${ban ? "بن چت فعال" : "آنلاین"}</span>
        </div>

        <div class="chat__tabs" role="tablist" aria-label="کانال‌های چت">
          ${CHANNELS.map((c) => `
            <button type="button" role="tab" class="chat__tab ${c.id === channel ? "is-active" : ""}" aria-selected="${c.id === channel}" data-channel="${c.id}">
              <span aria-hidden="true">${c.icon}</span> ${c.label}
            </button>`).join("")}
        </div>

        ${channel === "private" ? `
          <div class="chat__contacts" role="tablist" aria-label="مخاطبان">
            ${PEERS.map((p) => `
              <button type="button" role="tab" class="chat__contact ${p.id === peer ? "is-active" : ""}" aria-selected="${p.id === peer}" data-peer="${p.id}" ${avatarStyle(p.house)}>
                <span class="chat__avatar chat__avatar--sm" aria-hidden="true">${initials(p.name)}</span>
                ${p.name}
              </button>`).join("")}
          </div>` : ""}

        ${ban ? `<div class="chat__ban" role="alert">🚫 بن چت فعال است؛ تا ${banDate(ban.expiresAt)} نمی‌توانی پیام بفرستی. دلیل: ${escapeHtml(ban.reason)}</div>` : ""}

        <div class="chat__messages" id="chatMessages" role="log" aria-live="polite">
          ${renderMessages()}
        </div>

        <form class="chat__composer" id="chatComposer" autocomplete="off">
          <input class="hub-input" id="chatInput" type="text" maxlength="280" placeholder="${channel === "private" ? `پیام به ${activePeer.name}…` : "پیامی بنویسید…"}" aria-label="متن پیام" value="${escapeHtml(draft)}" ${ban ? "disabled" : ""} />
          <button class="hub-btn" type="submit" ${ban ? "disabled" : ""}>ارسال</button>
        </form>
        ${renderReportPanel()}
      </article>`;

    scrollToEnd();
  }

  function scrollToEnd() {
    const box = root.querySelector("#chatMessages");
    if (box) box.scrollTop = box.scrollHeight;
  }

  function simulateReply(sentChannel, sentPeer) {
    const pool = AUTO_REPLIES[sentChannel] || [];
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const house = store.getHouse();
    const payload = { ...pick };
    if (sentChannel === "house") {
      payload.author = HOUSE_SPOKESPERSON[house];
      payload.house = house;
    } else if (sentChannel === "private") {
      const p = PEERS.find((x) => x.id === sentPeer) || PEERS[0];
      payload.author = p.name;
      payload.house = p.house;
      payload.peer = sentPeer;
    }
    window.setTimeout(() => store.addChatMessage(sentChannel, payload), 1400 + Math.random() * 1200);
  }

  root.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-channel]");
    if (tab) {
      channel = tab.dataset.channel;
      reportTarget = null;
      render();
      root.querySelector("#chatInput")?.focus({ preventScroll: true });
      return;
    }
    const contact = event.target.closest("[data-peer]");
    if (contact) {
      peer = contact.dataset.peer;
      reportTarget = null;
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
  });

  root.addEventListener("change", (event) => {
    if (event.target.id === "reportReason") reportReason = event.target.value;
  });

  root.addEventListener("submit", (event) => {
    if (event.target.id === "chatReportForm") {
      event.preventDefault();
      if (!reportTarget) return;
      const identity = getCurrentIdentity();
      const result = addReport({
        messageId: reportTarget.id,
        channel: reportTarget.channel,
        author: reportTarget.author,
        house: reportTarget.house,
        reporter: identity.name || identity.username || "کاربر",
        reason: root.querySelector("#reportReason")?.value || reportReason,
        details: root.querySelector("#reportDetails")?.value ?? reportDetails,
      });
      if (!result.ok) {
        ui.toast(result.message || "گزارش ثبت نشد.", "⚠️");
        return;
      }
      reportTarget = null;
      reportDetails = "";
      ui.toast("گزارش برای ناظران ثبت شد؛ ممنون از همراهی‌ات 🦉", "✅");
      render();
      return;
    }

    if (event.target.id !== "chatComposer") return;
    event.preventDefault();
    const input = root.querySelector("#chatInput");
    const text = (input?.value || "").trim();
    if (!text) return;

    const sentChannel = channel;
    const sentPeer = peer;
    const sent = store.addChatMessage(sentChannel, { text, mine: true, peer: sentPeer });
    if (!sent) {
      const ban = typeof store.getBanStatus === "function" ? store.getBanStatus("chat") : null;
      ui.toast(ban ? "بن چت فعال است؛ نمی‌توانی پیام بفرستی." : "پیام ارسال نشد؛ دوباره تلاش کن.", "🚫");
      render();
      return;
    }
    draft = "";
    simulateReply(sentChannel, sentPeer);
    render();
    root.querySelector("#chatInput")?.focus({ preventScroll: true });
  });

  window.addEventListener("hub:open-chat", (event) => {
    const next = event.detail && event.detail.channel;
    if (!CHANNELS.some((item) => item.id === next)) return;
    channel = next;
    reportTarget = null;
    render();
    root.querySelector("#chatInput")?.focus({ preventScroll: true });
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
    } else if (["house", "storageSync", "remoteSync", "adminSync"].includes(type)) {
      if (reportTarget && !currentMessages().some((item) => item.id === reportTarget.id)) reportTarget = null;
      render();
    }
  });

  render();
  return { getChannel: () => channel };
}
