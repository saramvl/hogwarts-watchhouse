/**
 * quests.js — مأموریت‌های روزانه + رد کردن مأموریت با ۳۵ گالیون
 */

import { hashString, todayKey } from "../store.js";

const SNITCH_SPOTS = [
  { id: "library", label: "کتابخانه", icon: "📚" },
  { id: "watchhouse", label: "تماشاخانه", icon: "🎬" },
];

/** @deprecated Snitch hunting is locked; this helper no longer starts a hunt. */
export function dailySnitchSpot(date = todayKey()) {
  return SNITCH_SPOTS[hashString(`snitch:${date}`) % SNITCH_SPOTS.length];
}

const faNum = (n) => Number(n).toLocaleString("fa-IR");
const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

function renderQuests(root, store) {
  const quests = store.getQuests();
  const doneCount = quests.filter((q) => q.done).length;
  const daily = store.getDaily();
  const user = store.getUser();
  const challenge = typeof store.getChallenge === "function" ? store.getChallenge() : null;
  const readings = Array.isArray(daily.bookReadings) ? daily.bookReadings : [];
  const latestReading = readings[readings.length - 1];

  root.innerHTML = `
    <article class="hub-card" aria-labelledby="questsTitle">
      <div class="hub-card__head">
        <div class="hub-card__title-group">
          <span class="hub-card__icon" aria-hidden="true">✨</span>
          <div>
            <h3 class="hub-card__title" id="questsTitle">مأموریت‌های روزانه</h3>
          </div>
        </div>
        <span class="hub-chip">${faNum(doneCount)}/${faNum(quests.length)} · 🪙 ${faNum(user.galleons)}</span>
      </div>
      ${challenge ? `<div class="quests__challenge"><strong>${escapeHtml(challenge.title)}</strong>${challenge.description ? `<p>${escapeHtml(challenge.description)}</p>` : ""}</div>` : ""}
      <ul class="quests__list">
        ${quests.map((q) => {
          const pct = Math.round((q.progress / q.target) * 100);
          const skipCost = Number(q.skipCost ?? 35);
          const isBook = q.id === "book";
          const openView = q.id === "tweet" ? "scrolls" : "chat";
          const action = q.done
            ? `<span class="quest__reward">${q.skipped ? "رد شد" : "تکمیل شد ✅"}</span>`
            : `<div class="quest__actions">
                ${isBook ? "" : `<button type="button" class="hub-btn hub-btn--ghost hub-btn--sm" data-open="${openView}">${q.id === "tweet" ? "نوشتن توییت" : "رفتن به تالار بزرگ"}</button>`}
                <button type="button" class="hub-btn hub-btn--ghost hub-btn--sm quest__skip-btn" data-skip="${escapeHtml(q.id)}" data-cost="${skipCost}">رد کردن (${faNum(skipCost)} گالیون)</button>
              </div>`;
          const bookForm = isBook && !q.done ? `
            <form class="quest__book-form" data-book-form autocomplete="off">
              <label class="quest__book-field">اسم کتاب
                <input class="hub-input" name="bookTitle" type="text" maxlength="120" required />
              </label>
              <label class="quest__book-field">یک جمله از کتاب
                <textarea class="hub-input" name="bookSentence" maxlength="240" required></textarea>
              </label>
              <button class="hub-btn hub-btn--sm" type="submit">ثبت خواندن ۵ صفحه</button>
            </form>` : "";
          const readingNote = isBook && latestReading ? `
            <p class="quest__reading-note">آخرین ثبت: ${escapeHtml(latestReading.title)} — ${escapeHtml(latestReading.sentence)}</p>` : "";
          return `
            <li class="quest ${q.done ? "is-done" : ""}" data-quest="${q.id}">
              <div class="quest__top">
                <span class="quest__title"><span aria-hidden="true">${escapeHtml(q.icon)}</span> ${escapeHtml(q.title)}</span>
                <span class="quest__reward">+${faNum(q.reward)} امتیاز شخصی</span>
              </div>
              <div class="quest__track" role="progressbar" aria-valuemin="0" aria-valuemax="${q.target}" aria-valuenow="${q.progress}" aria-label="${escapeHtml(q.title)}">
                <span class="quest__fill" style="width:${pct}%"></span>
              </div>
              <div class="quest__bottom">
                <span>${faNum(q.progress)}/${faNum(q.target)} ${escapeHtml(q.unit)}</span>
                ${action}
              </div>
              ${bookForm}
              ${readingNote}
            </li>`;
        }).join("")}
      </ul>
      <p class="quest__note">گالیون فقط برای رد کردن مأموریت‌های روزانه (${faNum(35)} گالیون برای هر مأموریت) استفاده می‌شود و از طریق بات تلگرام یا هدایای مناسبتی دامبلدور قابل دریافت است.</p>
    </article>`;
}

function renderSnitch(root) {
  root.innerHTML = '<div class="hub-locked" role="status"><span>به زودی</span></div>';
}

export function init({ root, store, ui, snitchRoot }) {
  const paint = () => {
    if (root) renderQuests(root, store);
    if (snitchRoot) renderSnitch(snitchRoot);
  };

  if (root) {
    root.addEventListener("click", async (event) => {
      const open = event.target.closest("[data-open]");
      if (open) {
        ui.openSocial(open.dataset.open, open.dataset.open === "chat" ? "global" : "");
        return;
      }
      const skip = event.target.closest("[data-skip]");
      if (skip) {
        const cost = Number(skip.dataset.cost || 35);
        if (!window.confirm(`این مأموریت با ${faNum(cost)} گالیون رد شود؟`)) return;
        skip.disabled = true;
        const result = await store.skipQuest(skip.dataset.skip);
        skip.disabled = false;
        if (!result.ok) {
          ui.toast(result.message || "رد کردن مأموریت انجام نشد.", "🪙");
          return;
        }
        ui.toast(`مأموریت با ${faNum(cost)} گالیون رد شد.`, "🪙");
        paint();
      }
    });

    root.addEventListener("submit", async (event) => {
      const form = event.target.closest("[data-book-form]");
      if (!form) return;
      event.preventDefault();
      const title = form.elements.bookTitle.value.trim();
      const sentence = form.elements.bookSentence.value.trim();
      if (!title || !sentence) {
        ui.toast("اسم کتاب و یک جمله از آن را بنویس.", "📖");
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      const result = await store.recordBookReading({ title, sentence });
      if (btn) btn.disabled = false;
      if (!result || result.error) {
        ui.toast(result?.error || "ثبت کتاب انجام نشد.", "📖");
        return;
      }
      if (result.done) {
        const def = store.getQuests().find((q) => q.id === "book");
        ui.toast(`مأموریت کامل شد! +${faNum(def.reward)} امتیاز شخصی`, "🏅");
      }
    });
  }

  store.subscribe(({ type }) => {
    if (["quest", "daily", "remoteSync", "house", "galleons"].includes(type)) paint();
  });

  paint();
  return { lockedSnitch: true };
}
