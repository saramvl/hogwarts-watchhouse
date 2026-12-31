/**
 * riddle.js — کشف معما (+۳۰ امتیاز شخصی)
 */

import { hashString, normalizeFa, todayKey } from "../store.js";
import { getConfiguredRiddle } from "../admin-store.js";

export const RIDDLES = [
  {
    q: "بال دارم ولی پرنده نیستم، پیام می‌برم ولی زبان ندارم. هر صبحگاه از برج‌های قلعه پرواز می‌کنم و نامه‌ها را به دست می‌سپارم. کیستم؟",
    hint: "نام پرنده‌ای است که اهل هاگوارتز برای نامه‌نگاری از آن استفاده می‌کنند.",
    answers: ["جغد", "جغد پیام‌رسان", "جغد نامه‌بر"],
  },
  {
    q: "توپی کوچک بال‌دارم؛ هر کس مرا بگیرد، تیمش پیروز می‌شود و بازی پایان می‌یابد. در مسابقهٔ کوئیدیچ تنها یک بار در هر بازی ظاهر می‌شوم. کیستم؟",
    hint: "نامش با «اس» شروع می‌شود و با «چ» تمام می‌شود.",
    answers: ["اسنیچ", "اسنیچ طلایی", "snitch", "گلدن اسنیچ"],
  },
  {
    q: "کلاهی مرا انتخاب می‌کند، نه من آن را. نه تاجی دارم نه گنجی، اما بزرگی من در شجاعت قلبم است و نامم بر سپر تالار بزرگ می‌درخشد. کیستم؟",
    hint: "یکی از چهار دانشکدهٔ هاگوارتز با نماد شیر.",
    answers: ["گریفیندور", "gryffindor", "کلاه گریفیندور"],
  },
  {
    q: "دو بال دارم ولی پرواز نمی‌کنم، سخن می‌گویم ولی صدایی ندارم. وقتی مرا می‌بینی، چهرهٔ امروزت را در من می‌بینی و رازهای زیادی از من پنهان است. کیستم؟",
    hint: "در اتاقی متروک از قلعه پنهان است و نامش با «آ» شروع می‌شود.",
    answers: ["آینه", "آینه اریز", "آیینه", "آیینه اریز"],
  },
  {
    q: "چوبی هستم ولی درخت نیستم، درونم رگه‌هایی از نیروی جادو خوابیده است. بدون من حتی لوموس هم روشن نخواهد شد. کیستم؟",
    hint: "هر جادوگر آن را با خود حمل می‌کند و در فارسی به آن «چوب…» می‌گویند.",
    answers: ["عصا", "عصای جادویی", "چوبدست", "چوبدستی", "عصای جادو"],
  },
];

function cleanAnswer(value) {
  return normalizeFa(value).replace(/[«»"'_]/g, "").trim();
}

export function dailyRiddle(date = todayKey()) {
  const configured = getConfiguredRiddle(date);
  if (configured) return configured;
  return RIDDLES[hashString(`riddle:${date}`) % RIDDLES.length];
}

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const faNum = (value) => Number(value || 0).toLocaleString("fa-IR");

function isCorrect(answer, riddle) {
  const normalized = cleanAnswer(answer);
  if (!normalized) return false;
  return riddle.answers.some((accepted) => {
    const a = cleanAnswer(accepted);
    return normalized === a || normalized.includes(a);
  });
}

export function init({ root, store, ui }) {
  let riddle = dailyRiddle();
  let showHint = false;
  let feedback = "";
  let feedbackOk = false;

  function render() {
    const daily = store.getDaily();
    const solved = Boolean(daily.riddle && daily.riddle.solved);
    const savedAnswer = daily.riddle && daily.riddle.answer ? daily.riddle.answer : "";
    const reward = Number(riddle.reward ?? 30);
    const galleons = Number(riddle.galleons ?? 3);

    root.innerHTML = `
      <article class="hub-card" aria-labelledby="riddleTitle">
        <div class="hub-card__head">
          <div class="hub-card__title-group">
            <span class="hub-card__icon" aria-hidden="true">🦁</span>
            <div>
              <h3 class="hub-card__title" id="riddleTitle">کشف معما</h3>
              <p class="hub-card__sub">معمای روزانه · پاسخ درست: +${faNum(reward)} امتیاز شخصی و +${faNum(galleons)} گالیون</p>
            </div>
          </div>
          <span class="hub-chip">${solved ? "حل شد ✨" : `+${faNum(reward)} امتیاز شخصی`}</span>
        </div>

        <p class="riddle__text">${escapeHtml(riddle.q)}</p>

        ${solved ? `
          <div class="spell__result">
            <strong>معما حل شد! 🦁</strong> پاسخ درست «${escapeHtml(riddle.answers[0] || "")}» بود و ${faNum(reward)} امتیاز شخصی اضافه شد.
          </div>
        ` : `
          <form class="riddle__form" id="riddleForm" autocomplete="off">
            <input class="hub-input" id="riddleInput" type="text" placeholder="پاسخ معما را بنویس…" value="${escapeHtml(savedAnswer)}" aria-label="پاسخ معما" />
            <button class="hub-btn" type="submit">ثبت پاسخ</button>
          </form>
          ${feedback ? `<p class="riddle__feedback ${feedbackOk ? "is-ok" : "is-bad"}">${escapeHtml(feedback)}</p>` : ""}
          <button type="button" class="hub-btn hub-btn--ghost hub-btn--sm" id="riddleHintBtn" style="margin-top:9px">
            ${showHint ? "پنهان کردن راهنمایی" : "راهنمایی معما"}
          </button>
          ${showHint ? `<p class="riddle__hint">💡 ${escapeHtml(riddle.hint)}</p>` : ""}
        `}
      </article>`;
  }

  root.addEventListener("submit", (event) => {
    if (event.target.id !== "riddleForm") return;
    event.preventDefault();
    const input = root.querySelector("#riddleInput");
    if (!input) return;
    const answer = input.value.trim();
    if (!answer) {
      feedback = "هنوز منتظر پاسخ هستی؛ پاسخی بنویس.";
      feedbackOk = false;
      render();
      return;
    }

    if (isCorrect(answer, riddle)) {
      const reward = Number(riddle.reward ?? 30);
      const galleons = Number(riddle.galleons ?? 3);
      store.updateDaily("riddle", { solved: true, answer });
      store.addPoints(reward, "کشف معما");
      store.addGalleons(galleons, "کشف معما");
      ui.toast(`پاسخ درست! +${faNum(reward)} امتیاز شخصی و +${faNum(galleons)} گالیون 🦁`, "✨");
      feedback = "";
      render();
    } else {
      store.updateDaily("riddle", { answer });
      feedback = "پاسخ هنوز درست نیست؛ دوباره تلاش کن.";
      feedbackOk = false;
      render();
    }
  });

  root.addEventListener("click", (event) => {
    if (event.target.closest("#riddleHintBtn")) {
      showHint = !showHint;
      render();
    }
  });

  store.subscribe(({ type }) => {
    if (type === "adminSync") riddle = dailyRiddle();
    if (["daily", "storageSync", "remoteSync", "adminSync"].includes(type)) render();
  });

  render();
  return { get riddle() { return riddle; } };
}
