/**
 * quests.js — مأموریت‌های روزانه (کتابخانه/تماشاخانه/جغد) و وضعیت شکار اسنیچ طلایی
 */

import { hashString, todayKey, SITE_BASE } from "../store.js";

const SNITCH_SPOTS = [
  { id: "library", label: "کتابخانه", icon: "📚", href: `${SITE_BASE}my-house.html` },
  { id: "watchhouse", label: "تماشاخانه", icon: "🎬", href: `${SITE_BASE}watchhouse.html` },
];

/** محل اسنیچ امروز به‌صورت قطعی از روی تاریخ انتخاب می‌شود */
export function dailySnitchSpot(date = todayKey()) {
  return SNITCH_SPOTS[hashString(`snitch:${date}`) % SNITCH_SPOTS.length];
}

const faNum = (n) => Number(n).toLocaleString("fa-IR");

/* ───────── مأموریت‌های روزانه ───────── */
function renderQuests(root, store) {
  const quests = store.getQuests();
  const doneCount = quests.filter((q) => q.done).length;

  root.innerHTML = `
    <article class="hub-card" aria-labelledby="questsTitle">
      <div class="hub-card__head">
        <div class="hub-card__title-group">
          <span class="hub-card__icon" aria-hidden="true">✨</span>
          <div>
            <h3 class="hub-card__title" id="questsTitle">مأموریت‌های روزانه</h3>
            <p class="hub-card__sub">هر مأموریت امتیاز و گالیون به همراه دارد</p>
          </div>
        </div>
        <span class="hub-chip">${faNum(doneCount)}/${faNum(quests.length)} انجام شد</span>
      </div>
      <ul class="quests__list">
        ${quests.map((q) => {
          const pct = Math.round((q.progress / q.target) * 100);
          return `
            <li class="quest ${q.done ? "is-done" : ""}" data-quest="${q.id}">
              <div class="quest__top">
                <span class="quest__title"><span aria-hidden="true">${q.icon}</span> ${q.title}</span>
                <span class="quest__reward">+${faNum(q.reward)} امتیاز · ${faNum(q.galleons)} گالیون</span>
              </div>
              <div class="quest__track" role="progressbar" aria-valuemin="0" aria-valuemax="${q.target}" aria-valuenow="${q.progress}" aria-label="${q.title}">
                <span class="quest__fill" style="width:${pct}%"></span>
              </div>
              <div class="quest__bottom">
                <span>پیشرفت: ${faNum(q.progress)}/${faNum(q.target)} ${q.unit}</span>
                ${q.done
                  ? `<span class="quest__reward">تکمیل شد ✅</span>`
                  : `<button type="button" class="hub-btn hub-btn--ghost hub-btn--sm" data-advance="${q.id}" data-step="${q.step}">ثبت ${faNum(q.step)} ${q.unit}</button>`}
              </div>
            </li>`;
        }).join("")}
      </ul>
    </article>`;
}

/* ───────── شکار اسنیچ طلایی ───────── */
function renderSnitch(root, store, spot) {
  const snitch = store.getDaily().snitch || { found: false, location: "", attempts: 0 };
  const attempts = Number(snitch.attempts || 0);
  const searching = Boolean(snitch.searching);

  root.innerHTML = `
    <article class="hub-card snitch ${snitch.found ? "is-found" : ""}" aria-labelledby="snitchTitle">
      <div class="hub-card__head">
        <div class="hub-card__title-group">
          <span class="hub-card__icon" aria-hidden="true">🏆</span>
          <div>
            <h3 class="hub-card__title" id="snitchTitle">شکار اسنیچ طلایی</h3>
            <p class="hub-card__sub">هر روز یک اسنیچ در قلعه پنهان می‌شود</p>
          </div>
        </div>
        <span class="hub-chip">${snitch.found ? "پیدا شد ✨" : "+۵۰ امتیاز"}</span>
      </div>

      <div class="snitch__status">
        <span class="snitch__orb ${searching ? "is-hunting" : ""} ${snitch.found ? "is-caught" : ""}" aria-hidden="true">🪙</span>
        <div class="snitch__info">
          <span class="snitch__label">وضعیت امروز</span>
          <strong class="snitch__state">${snitch.found ? `اسنیچ در ${spot.label} شکار شد!` : searching ? "در حال جستجو…" : "اسنیچ هنوز پنهان است"}</strong>
          <span class="snitch__note">${snitch.found
            ? "فردا اسنیچ تازه‌ای در قلعه آزاد می‌شود."
            : attempts > 0 ? `${faNum(attempts)} بار جستجو کرده‌ای؛ رد بال‌ها نزدیک است.` : "در کتابخانه یا تماشاخانه دنبال رد بال‌های طلایی بگرد."}</span>
        </div>
      </div>

      <div class="snitch__spots" role="list">
        ${SNITCH_SPOTS.map((s) => {
          const foundHere = snitch.found && snitch.location === s.id;
          const cleared = !snitch.found && Array.isArray(snitch.checked) && snitch.checked.includes(s.id);
          return `
            <div class="snitch__spot ${foundHere ? "is-found" : ""} ${cleared ? "is-cleared" : ""}" role="listitem">
              <span class="snitch__where"><span aria-hidden="true">${s.icon}</span> ${s.label}</span>
              <span class="snitch__label">${foundHere ? "پیدا شد ✅" : cleared ? "جستجو شد · خالی" : "پیدا نشده"}</span>
            </div>`;
        }).join("")}
      </div>

      <div class="snitch__hunt">
        ${snitch.found
          ? `<a class="hub-btn hub-btn--ghost snitch__cta" href="${spot.href}">بازدید از ${spot.label}</a>`
          : SNITCH_SPOTS.map((s) =>
              `<button type="button" class="hub-btn ${s.id === "library" ? "" : "hub-btn--ghost"} snitch__cta" data-hunt="${s.id}" ${searching ? "disabled" : ""}>شروع جستجو در ${s.label}</button>`
            ).join("")}
      </div>
    </article>`;
}

export function init({ root, store, ui, snitchRoot }) {
  const spot = dailySnitchSpot();

  const paint = () => {
    renderQuests(root, store);
    if (snitchRoot) renderSnitch(snitchRoot, store, spot);
  };

  root.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-advance]");
    if (!btn) return;
    const id = btn.dataset.advance;
    const step = Number(btn.dataset.step) || 1;
    const result = store.advanceQuest(id, step);
    if (result && result.done) {
      const def = store.getQuests().find((q) => q.id === id);
      ui.toast(`مأموریت «${def.title}» کامل شد! +${faNum(def.reward)} امتیاز`, "🏅");
    }
  });

  if (snitchRoot) {
    snitchRoot.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-hunt]");
      if (!btn) return;
      const where = btn.dataset.hunt;
      const snitch = store.getDaily().snitch || {};
      if (snitch.found || snitch.searching) return;

      store.updateDaily("snitch", { searching: true });
      ui.toast("جارو را بردار… جستجو آغاز شد 🧹", "🪶");

      window.setTimeout(() => {
        const current = store.getDaily().snitch || {};
        const attempts = Number(current.attempts || 0) + 1;
        const checked = Array.from(new Set([...(current.checked || []), where]));
        if (where === spot.id) {
          store.updateDaily("snitch", { found: true, location: where, attempts, searching: false, checked });
          store.addPoints(50, "شکار اسنیچ طلایی");
          store.addGalleons(10, "شکار اسنیچ طلایی");
          ui.toast(`اسنیچ طلایی در ${spot.label} شکار شد! +۵۰ امتیاز و +۱۰ گالیون`, "🏆");
        } else {
          store.updateDaily("snitch", { attempts, searching: false, checked });
          ui.toast(`در ${SNITCH_SPOTS.find((s) => s.id === where).label} خبری نبود… جای دیگر را بگرد`, "🪶");
        }
      }, 1400);
    });
  }

  store.subscribe(({ type }) => {
    if (["quest", "daily", "storageSync", "remoteSync", "house"].includes(type)) paint();
  });

  paint();
  return { spot };
}
