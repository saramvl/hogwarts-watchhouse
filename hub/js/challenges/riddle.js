/**
 * riddle.js — معمای روزانه ابوالهول (+۳۰ امتیاز)
 */

import { hashString, normalizeFa, todayKey } from "../store.js";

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
  return RIDDLES[hashString(`riddle:${date}`) % RIDDLES.length];
}

function isCorrect(answer, riddle) {
  const normalized = cleanAnswer(answer);
  if (!normalized) return false;
  return riddle.answers.some((accepted) => {
    const a = cleanAnswer(accepted);
    return normalized === a || normalized.includes(a);
  });
}

export function init({ root, store, ui }) {
  const riddle = dailyRiddle();
  let showHint = false;
  let feedback = "";
  let feedbackOk = false;

  function render() {
    const daily = store.getDaily();
    const solved = Boolean(daily.riddle && daily.riddle.solved);
    const savedAnswer = daily.riddle && daily.riddle.answer ? daily.riddle.answer : "";

    root.innerHTML = `
      <article class="hub-card" aria-labelledby="riddleTitle">
        <div class="hub-card__head">
          <div class="hub-card__title-group">
            <span class="hub-card__icon" aria-hidden="true">🦁</span>
            <div>
              <h3 class="hub-card__title" id="riddleTitle">معمای ابوالهول</h3>
              <p class="hub-card__sub">معمای روزانه · پاسخ درست: +۳۰ امتیاز و +۳ گالیون</p>
            </div>
          </div>
          <span class="hub-chip">${solved ? "حل شد ✨" : "+۳۰ امتیاز"}</span>
        </div>

        <p class="riddle__text">${riddle.q}</p>

        ${solved ? `
          <div class="spell__result">
            <strong>ابوالهول لبخند زد! 🦁</strong> پاسخ درست «${riddle.answers[0]}» بود و ۳۰ امتیاز به جام گروهت اضافه شد.
          </div>
        ` : `
          <form class="riddle__form" id="riddleForm" autocomplete="off">
            <input class="hub-input" id="riddleInput" type="text" placeholder="پاسخ معما را بنویس…" value="${savedAnswer.replace(/"/g, "&quot;")}" aria-label="پاسخ معما" ${solved ? "disabled" : ""} />
            <button class="hub-btn" type="submit">ثبت پاسخ</button>
          </form>
          ${feedback ? `<p class="riddle__feedback ${feedbackOk ? "is-ok" : "is-bad"}">${feedback}</p>` : ""}
          <button type="button" class="hub-btn hub-btn--ghost hub-btn--sm" id="riddleHintBtn" style="margin-top:9px">
            ${showHint ? "پنهان کردن راهنمایی" : "راهنمایی ابوالهول"}
          </button>
          ${showHint ? `<p class="riddle__hint">💡 ${riddle.hint}</p>` : ""}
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
      feedback = "ابوالهول هنوز منتظر است؛ پاسخی بنویس.";
      feedbackOk = false;
      render();
      return;
    }

    if (isCorrect(answer, riddle)) {
      store.updateDaily("riddle", { solved: true, answer });
      store.addPoints(30, "معمای ابوالهول");
      store.addGalleons(3, "معمای ابوالهول");
      ui.toast("پاسخ درست! +۳۰ امتیاز و +۳ گالیون 🦁", "✨");
      feedback = "";
      render();
    } else {
      store.updateDaily("riddle", { answer });
      feedback = "ابوالهول سر تکان داد… دوباره تلاش کن.";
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
    if (type === "daily" || type === "storageSync" || type === "remoteSync") render();
  });

  render();
  return { riddle };
}
