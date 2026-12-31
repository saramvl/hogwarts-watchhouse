/**
 * spelldle.js — حدس طلسم روز (Wordle فارسی ۵ حرفی با تم هاگوارتز)
 */

import { hashString, normalizeFa, todayKey } from "../store.js";

/** واژه‌های پنج‌حرفی فارسی از دنیای هری پاتر */
export const WORDS = [
  "اسنیچ", "لوموس", "دراکو", "طومار", "افسون", "نفرین", "تعویذ",
  "شجاعت", "ساحره", "اشباح", "پلکان", "فانوس", "ریموس", "اسنیپ",
  "منتور", "معجزه", "اسرار", "حقیقت", "پنهان", "آشکار", "سوگند",
  "راستی", "شاگرد", "استاد", "نوشتن", "تماشا", "نمایش", "گفتگو",
  "ستاره", "آسمان", "طوفان", "باران", "پاییز", "امروز", "دیروز",
  "همیشه", "مرداب", "دهکده", "شمشیر", "اژدها", "پستچی", "گلدان",
  "شاپرک", "دیوار", "پنجره", "درگاه", "راهرو", "زندگی", "دوستی",
  "برنده", "خاطره", "تاریخ", "مراسم", "ضیافت", "ناهار", "شکلات",
  "بستنی", "ادویه", "بادام", "آینده", "دیدار", "مبارز", "دلاور",
];

const MAX_TRIES = 6;
const WORD_LEN = 5;

const KEY_ROWS = [
  ["ض", "ص", "ث", "ق", "ف", "غ", "ع", "ه", "خ", "ح", "ج", "چ"],
  ["ش", "س", "ی", "ب", "ل", "ا", "ت", "ن", "م", "ک", "گ"],
  ["ظ", "ط", "ز", "ر", "ذ", "د", "پ", "و", "ژ"],
];

/* نگاشت کیبورد لاتین به چیدمان استاندارد فارسی، برای راحتی کاربر */
const LATIN_TO_FA = {
  KeyQ: "ض", KeyW: "ص", KeyE: "ث", KeyR: "ق", KeyT: "ف", KeyY: "غ",
  KeyU: "ع", KeyI: "ه", KeyO: "خ", KeyP: "ح", BracketLeft: "ج", BracketRight: "چ",
  KeyA: "ش", KeyS: "س", KeyD: "ی", KeyF: "ب", KeyG: "ل", KeyH: "ا",
  KeyJ: "ت", KeyK: "ن", KeyL: "م", Semicolon: "ک", Quote: "گ",
  KeyZ: "ظ", KeyX: "ط", KeyC: "ز", KeyV: "ر", KeyB: "ذ", KeyN: "د",
  KeyM: "پ", Comma: "و", Period: "ژ",
};

export function dailyWord(date = todayKey()) {
  return WORDS[hashString(`spelldle:${date}`) % WORDS.length];
}

/** ارزیابی Wordle با پشتیبانی از حروف تکراری */
export function evaluateGuess(guess, answer) {
  const g = normalizeFa(guess).split("");
  const a = normalizeFa(answer).split("");
  const result = Array(g.length).fill("absent");
  const remaining = {};

  for (let i = 0; i < a.length; i += 1) {
    if (g[i] === a[i]) result[i] = "correct";
    else remaining[a[i]] = (remaining[a[i]] || 0) + 1;
  }

  for (let i = 0; i < g.length; i += 1) {
    if (result[i] === "correct") continue;
    if (remaining[g[i]] > 0) {
      result[i] = "present";
      remaining[g[i]] -= 1;
    }
  }
  return result;
}

export function buildShareText({ guesses, answer, won, date = todayKey() }) {
  const score = `${won ? guesses.length : "X"}/${MAX_TRIES}`;
  const grid = guesses.map((g) => evaluateGuess(g, answer).map((s) =>
    s === "correct" ? "🟩" : s === "present" ? "🟨" : "⬛"
  ).join("")).join("\n");
  return {
    text: `اسپلدل هاگوارتز · ${date}\n${score}\n${grid}\n#اسپلدل #چالش_روز`,
    grid: guesses.map((g) => evaluateGuess(g, answer).map((s) =>
      s === "correct" ? "🟩" : s === "present" ? "🟨" : "⬛"
    ).join("")).join(" "),
  };
}

function keyRank(status) {
  return status === "correct" ? 3 : status === "present" ? 2 : status === "absent" ? 1 : 0;
}

export function init({ root, store, ui }) {
  /* The game is locked for now. Keep this guard here as well as in the router
     so a direct module call can never start a guess or award points. */
  if (root) root.innerHTML = '<div class="hub-locked" role="status"><span>به زودی</span></div>';
  return { locked: true };

  const answer = dailyWord();
  let current = "";
  let busy = false;

  function getProgress() {
    return store.getDaily().spell || { guesses: [], finished: false, won: false };
  }

  function tileClass(status, filled) {
    if (status) return `is-${status}`;
    return filled ? "is-filled" : "";
  }

  function render() {
    const progress = getProgress();
    const guesses = progress.guesses || [];
    const keyStates = {};
    guesses.forEach((guess) => {
      evaluateGuess(guess, answer).forEach((status, i) => {
        const letter = normalizeFa(guess).split("")[i];
        if (keyStates[letter] === undefined || keyRank(status) > keyRank(keyStates[letter])) {
          keyStates[letter] = status;
        }
      });
    });

    const rows = Array.from({ length: MAX_TRIES }, (_, rowIndex) => {
      const guess = guesses[rowIndex] || (rowIndex === guesses.length && !progress.finished ? current : "");
      const statuses = guesses[rowIndex] ? evaluateGuess(guess, answer) : null;
      const tiles = Array.from({ length: WORD_LEN }, (_, col) => {
        const letter = normalizeFa(guess).split("")[col] || "";
        const delay = guesses[rowIndex] && rowIndex === guesses.length - 1 ? ` style="animation-delay:${col * 130}ms"` : "";
        return `<span class="spell__tile ${tileClass(statuses && statuses[col], Boolean(letter))}"${delay}>${letter}</span>`;
      }).join("");
      return `<div class="spell__row" aria-rowindex="${rowIndex + 1}">${tiles}</div>`;
    }).join("");

    const keyboard = KEY_ROWS.map((row) =>
      `<div class="spell__keyrow">${row.map((letter) =>
        `<button type="button" class="spell__key ${keyStates[letter] ? `is-${keyStates[letter]}` : ""}" data-key="${letter}" aria-label="حرف ${letter}">${letter}</button>`
      ).join("")}</div>`
    ).join("") +
      `<div class="spell__keyrow">
        <button type="button" class="spell__key spell__key--wide" data-action="enter">ارسال</button>
        <button type="button" class="spell__key spell__key--wide" data-action="back" aria-label="پاک‌کردن حرف آخر">⌫</button>
      </div>`;

    let resultBlock = "";
    if (progress.finished) {
      const share = buildShareText({ guesses, answer, won: progress.won });
      resultBlock = `
        <div class="spell__result">
          ${progress.won
            ? `<strong>طلسم درست بود! 🎉</strong> در ${guesses.length} شانس «${answer}» را یافتی (+۲۵ امتیاز، +۳ گالیون)`
            : `<strong>شانس‌ها تمام شد ⏳</strong> طلسم امروز «${answer}» بود (+۵ امتیاز مشارکت)`}
          <div class="spell__actions">
            <button type="button" class="hub-btn hub-btn--sm" data-action="share">📜 اشتراک‌گذاری نتیجه در طومار</button>
          </div>
          <div class="spell__share-preview" hidden>${share.text}</div>
        </div>`;
    }

    root.innerHTML = `
      <article class="hub-card" aria-labelledby="spellTitle">
        <div class="hub-card__head">
          <div class="hub-card__title-group">
            <span class="hub-card__icon" aria-hidden="true">🪄</span>
            <div>
              <h3 class="hub-card__title" id="spellTitle">حدس طلسم روز</h3>
              <p class="hub-card__sub">۵ حرف · ۶ شانس · واژه‌ای از دنیای هاگوارتز</p>
            </div>
          </div>
          <span class="hub-chip">${progress.finished ? (progress.won ? "حل شد ✨" : "پایان یافت") : `${guesses.length}/۶ شانس`}</span>
        </div>
        <div class="spell__meta">
          <span>حروف سبز: در جای درست</span>
          <span>زرد: حرف موجود</span>
        </div>
        <div class="spell__board" role="grid" aria-label="جدول حدس طلسم">${rows}</div>
        <div class="spell__keyboard" aria-label="صفحه‌کلید فارسی">${keyboard}</div>
        ${resultBlock}
      </article>`;
  }

  function submitGuess() {
    if (busy) return;
    const progress = getProgress();
    if (progress.finished) return;
    if (normalizeFa(current).length !== WORD_LEN) {
      ui.toast("طلسم باید دقیقاً ۵ حرف باشد", "🪄");
      return;
    }

    const guess = normalizeFa(current);
    const guesses = [...(progress.guesses || []), guess];
    const won = guess === answer;
    const finished = won || guesses.length >= MAX_TRIES;

    busy = true;
    current = "";
    store.updateDaily("spell", { guesses, finished, won });
    render();
    window.setTimeout(() => { busy = false; }, 480);

    if (finished) {
      if (won) {
        store.addPoints(25, "حدس طلسم روز");
        store.addGalleons(3, "حدس طلسم روز");
        ui.toast("طلسم امروز را حل کردی! +۲۵ امتیاز و +۳ گالیون", "✨");
      } else {
        store.addPoints(5, "مشارکت در حدس طلسم");
        ui.toast(`طلسم امروز «${answer}» بود. +۵ امتیاز مشارکت`, "🪄");
      }
    }
  }

  function pressKey(key) {
    const progress = getProgress();
    if (progress.finished || busy) return;
    const letter = normalizeFa(key);
    if (letter.length === 1 && /[\u0600-\u06FF]/.test(letter)) {
      if (current.length < WORD_LEN) {
        current += letter;
        render();
      }
    }
  }

  function backspace() {
    const progress = getProgress();
    if (progress.finished || busy) return;
    current = current.slice(0, -1);
    render();
  }

  function shareResult() {
    const progress = getProgress();
    const share = buildShareText({ guesses: progress.guesses || [], answer, won: progress.won });
    store.addScroll({ text: share.text, grid: share.grid });
    ui.toast("نتیجه در طومار جادویی منتشر شد 📜", "🦉");
    ui.openSocial("scrolls");
  }

  root.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-key], [data-action]");
    if (!btn || !root.contains(btn)) return;
    if (btn.dataset.key) pressKey(btn.dataset.key);
    else if (btn.dataset.action === "enter") submitGuess();
    else if (btn.dataset.action === "back") backspace();
    else if (btn.dataset.action === "share") shareResult();
  });

  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    /* فقط وقتی صفحهٔ حدس طلسم باز است به کیبورد فیزیکی واکنش بده */
    const section = root.closest("[data-view]");
    if (section && (section.hidden || !section.classList.contains("is-active"))) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;

    if (event.key === "Enter") {
      submitGuess();
      return;
    }
    if (event.key === "Backspace") {
      backspace();
      return;
    }
    const persian = normalizeFa(event.key);
    if (persian.length === 1 && /[\u0600-\u06FF]/.test(persian)) {
      pressKey(persian);
      return;
    }
    if (LATIN_TO_FA[event.code]) {
      pressKey(LATIN_TO_FA[event.code]);
    }
  });

  store.subscribe(({ type }) => {
    if (type === "daily" || type === "storageSync" || type === "remoteSync") render();
  });

  render();
  return { dailyWord: answer };
}
