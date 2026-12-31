/**
 * chatroom.js — پیام‌رسان جغد (چت‌روم سه‌تبه: تالار بزرگ، هم‌گروهی‌ها، خصوصی)
 *
 * لایه نمایش کاملاً از لایه داده (store) جداست؛ برای اتصال به Firebase / WebSocket
 * کافی است با store.setAdapter({ sendChat, load }) پیام‌های ورودی/خروجی را همگام کنید
 * و در رویداد دریافت، store.addChatMessage(channel, payload) را فراخوانی کنید.
 */

import { HOUSES, PEERS } from "../store.js";

const CHANNELS = [
  { id: "global", label: "تالار بزرگ", icon: "🌍", title: "جهانی" },
  { id: "house", label: "هم‌گروهی‌ها", icon: "🛡️", title: "دانشکده" },
  { id: "private", label: "خصوصی", icon: "✉️", title: "PV" },
];

/* پاسخ‌های نمونه برای نمایش زنده‌بودن چت (جایگزین آن پاسخ سرور می‌شود) */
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

const escapeHtml = (value) => String(value)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const initials = (name) => String(name || "?").trim().charAt(0);

function badge(houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  return `<span class="hub-house-badge" style="--badge-main:${house.main};--badge-glow:${house.glow}">${house.fa}</span>`;
}

function avatarStyle(houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  return `style="--badge-main:${house.main};--badge-glow:${house.glow}"`;
}

export function init({ root, store, ui }) {
  let channel = "global";
  let peer = PEERS[0].id;
  let draft = "";

  function renderMessages() {
    const messages = store.getChat(channel, peer);
    if (!messages.length) {
      return `<p class="hub-empty">هنوز پیامی اینجا نیست؛ اولین جغد را تو بفرست 🦉</p>`;
    }
    return messages.map((m) => `
      <div class="chat__msg ${m.mine ? "is-mine" : ""}" ${avatarStyle(m.house)} data-house="${escapeHtml(m.house || "")}">
        <span class="chat__avatar" aria-hidden="true">${initials(m.author)}</span>
        <div class="chat__bubble">
          <div class="chat__meta">
            <span class="chat__name">${escapeHtml(m.author)}</span>
            ${badge(m.house)}
            <time class="chat__time">${escapeHtml(m.time)}</time>
          </div>
          <p class="chat__text">${escapeHtml(m.text)}</p>
        </div>
      </div>`).join("");
  }

  function render() {
    const myHouse = store.getHouseInfo();
    const activePeer = PEERS.find((p) => p.id === peer) || PEERS[0];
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
          <span class="hub-chip hub-chip--muted">آنلاین</span>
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

        <div class="chat__messages" id="chatMessages" role="log" aria-live="polite">
          ${renderMessages()}
        </div>

        <form class="chat__composer" id="chatComposer" autocomplete="off">
          <input class="hub-input" id="chatInput" type="text" maxlength="280" placeholder="${channel === "private" ? `پیام به ${activePeer.name}…` : "پیامی بنویسید…"}" aria-label="متن پیام" value="${escapeHtml(draft)}" />
          <button class="hub-btn" type="submit">ارسال</button>
        </form>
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
      render();
      root.querySelector("#chatInput")?.focus({ preventScroll: true });
      return;
    }
    const contact = event.target.closest("[data-peer]");
    if (contact) {
      peer = contact.dataset.peer;
      render();
    }
  });

  root.addEventListener("input", (event) => {
    if (event.target.id === "chatInput") draft = event.target.value;
  });

  root.addEventListener("submit", (event) => {
    if (event.target.id !== "chatComposer") return;
    event.preventDefault();
    const input = root.querySelector("#chatInput");
    const text = (input?.value || "").trim();
    if (!text) return;

    const sentChannel = channel;
    const sentPeer = peer;
    store.addChatMessage(sentChannel, { text, mine: true, peer: sentPeer });
    draft = "";
    simulateReply(sentChannel, sentPeer);
    render();
    root.querySelector("#chatInput")?.focus({ preventScroll: true });
  });

  window.addEventListener("hub:open-chat", (event) => {
    const next = event.detail && event.detail.channel;
    if (!CHANNELS.some((item) => item.id === next)) return;
    channel = next;
    render();
    root.querySelector("#chatInput")?.focus({ preventScroll: true });
  });

  store.subscribe(({ type, detail }) => {
    if (type === "chat") {
      const sameChannel = detail.channel === channel && (channel !== "private" || detail.peer === peer || !detail.peer);
      if (sameChannel && !detail.message?.mine) {
        const box = root.querySelector("#chatMessages");
        if (box) {
          box.innerHTML = renderMessages();
          scrollToEnd();
        }
        if (detail.channel === "private" && !detail.message?.mine) {
          ui.toast(`پیام جدید از ${detail.message.author}`, "🦉");
        }
      } else if (!detail.message?.mine && detail.channel === "private") {
        ui.toast(`پیام جدید از ${detail.message.author}`, "🦉");
      }
    } else if (type === "house" || type === "storageSync" || type === "remoteSync") {
      render();
    }
  });

  render();
  return { getChannel: () => channel };
}
