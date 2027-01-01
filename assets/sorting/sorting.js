/**
 * sorting.js — منطق صفحهٔ آزمون کلاه گروه‌بندی (test.html)
 */

import { QUESTIONS, HOUSES, TRAIT_INSIGHTS } from "./questions.js";
import { SORTING_CONFIG } from "./config.js";
import { getStatus, refreshStatus, redeemCode, submitQuiz } from "./access.js";

const HOUSE_KEYS = ["G", "S", "R", "H"];
const KEY_DECISION_IDS = new Set([3, 7, 15, 20, 25]);
const HATSTALL_MARGIN = 2.2;
const THINKING_MS = 4200;

const WHISPERS = [
  "«هوم... جالب است. بسیار جالب...»",
  "«چه ذهن پیچیده‌ای... شجاعت می‌بینم، اما چیز دیگری هم هست...»",
  "«کجا باید تو را بگذارم؟ این انتخاب ساده‌ای نیست...»",
  "«هوشی سرشار... و وفاداری عمیق... و اشتیاقی برای اثبات خود...»",
  "«بله... حالا می‌دانم. تصمیم خود را گرفته‌ام.»",
];

const $ = (id) => document.getElementById(id);
const faNum = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
const faPrice = (n) => faNum(Number(n).toLocaleString("en-US")).replace(/,/g, "٬");

const crestSrc = (slug) => `./assets/${slug}/house-${slug}-crest.webp`;

const screens = {
  welcome: $("screen-welcome"),
  pay: $("screen-pay"),
  quiz: $("screen-quiz"),
  thinking: $("screen-thinking"),
  result: $("screen-result"),
};

const state = {
  index: 0,
  answers: Array(QUESTIONS.length).fill(null),
  result: null,
  thinkingTimer: null,
  whisperTimer: null,
};

/* ------------------------------ تم ------------------------------ */

function applyTheme(slug) {
  if (slug) document.documentElement.dataset.house = slug;
  else delete document.documentElement.dataset.house;
}

(function initTheme() {
  const status = getStatus();
  if (status.hasHouse) applyTheme(localStorage.getItem("hogwartsMyHouse"));
})();

/* ------------------------------ ناوبری صفحه‌ها ------------------------------ */

function show(name) {
  Object.entries(screens).forEach(([key, el]) => {
    el.hidden = key !== name;
    if (key === name) {
      el.style.animation = "none";
      void el.offsetWidth; /* بازنشانی انیمیشن */
      el.style.animation = "";
    }
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ------------------------------ سهمیه و خوش‌آمد ------------------------------ */

function renderQuota() {
  const s = getStatus();
  const quota = $("sortQuota");
  if (s.isFree) {
    quota.innerHTML = `<span>🎩</span><span>آزمون رایگان باقی‌مانده: ${faNum(s.freeLeft)}</span>`;
    quota.classList.remove("is-paid");
  } else if (s.paidCredits > 0) {
    quota.innerHTML = `<span>✨</span><span>اعتبار آزمون: ${faNum(s.paidCredits)}</span>`;
    quota.classList.add("is-paid");
  } else {
    quota.innerHTML = `<span>🔒</span><span>آزمون بعدی: ${faPrice(s.price)} تومان</span>`;
    quota.classList.add("is-paid");
  }
}

function getAuthEntry() {
  const fallback = { href: "./my-house.html", label: "ورود به تالار گروه من" };
  if (!window.HogwartsAuth) return fallback;
  const state = window.HogwartsAuth.getState();
  if (state.isAuthenticated) return fallback;
  const mode = state.hasAccounts ? "login" : "register";
  return {
    href: `./account.html?mode=${mode}&next=${encodeURIComponent("./my-house.html")}`,
    label: mode === "login" ? "ورود به حساب و ادامه" : "تکمیل ثبت‌نام و ادامه",
  };
}

function syncResultEntry() {
  const entry = getAuthEntry();
  const link = $("resultEnter");
  if (!link) return;
  link.href = entry.href;
  const hall = $("resultHall");
  if (hall && state.result) hall.textContent = HOUSES[state.result.letter].english;
}

function renderWelcome() {
  const s = getStatus();
  const status = $("welcomeStatus");
  const actions = $("welcomeActions");
  status.innerHTML = "";
  actions.innerHTML = "";

  if (s.hasHouse) {
    const slug = localStorage.getItem("hogwartsMyHouse");
    const house = Object.values(HOUSES).find((h) => h.id === slug);
    if (house) {
      status.insertAdjacentHTML(
        "beforeend",
        `<span class="sort-chip"><img src="${crestSrc(slug)}" alt="" />گروه فعلی تو: ${house.name}</span>`
      );
    }
  }
  status.insertAdjacentHTML(
    "beforeend",
    `<span class="sort-chip sort-chip--muted">آزمون‌های انجام‌شده: ${faNum(s.attempts)}</span>`
  );

  const start = document.createElement("button");
  start.type = "button";
  start.className = "btn btn--primary";
  if (s.canStart) {
    start.textContent = s.attempts === 0 ? "کلاه را بر سر بگذار" : "آزمون مجدد";
    start.addEventListener("click", startQuiz);
  } else {
    start.textContent = `آزمون مجدد (${faPrice(s.price)} تومان)`;
    start.addEventListener("click", () => openPay());
  }
  actions.appendChild(start);

  if (s.hasHouse) {
    const enter = document.createElement("a");
    enter.className = "btn btn--ghost";
    const entry = getAuthEntry();
    enter.href = entry.href;
    enter.textContent = entry.label;
    actions.appendChild(enter);
  }
}

/* ------------------------------ پرداخت ------------------------------ */

function openPay() {
  const s = getStatus();
  $("payPrice").textContent = faPrice(s.price);
  $("payRef").textContent = s.paymentRef;
  $("payBotLink").href = s.telegramBot;
  $("payCode").value = "";
  setPayMsg("", "");
  show("pay");
}

function setPayMsg(text, kind) {
  const el = $("payMsg");
  el.textContent = text;
  el.className = `pay__msg${kind ? ` is-${kind}` : ""}`;
}

$("payCopy").addEventListener("click", async () => {
  const ref = $("payRef").textContent;
  try {
    await navigator.clipboard.writeText(ref);
    $("payCopy").textContent = "کپی شد ✓";
  } catch {
    $("payCopy").textContent = ref;
  }
  setTimeout(() => { $("payCopy").textContent = "کپی"; }, 1800);
});

$("payForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const res = await redeemCode($("payCode").value);
  if (!res.ok) {
    setPayMsg(res.reason, "bad");
    $("payCode").focus();
    return;
  }
  setPayMsg("کد پذیرفته شد؛ کلاه آماده است...", "ok");
  renderQuota();
  setTimeout(startQuiz, 700);
});

document.querySelectorAll("[data-go]").forEach((btn) => {
  btn.addEventListener("click", () => {
    renderWelcome();
    show(btn.dataset.go);
  });
});

/* ------------------------------ آزمون ------------------------------ */

function startQuiz() {
  const s = getStatus();
  if (!s.canStart) {
    openPay();
    return;
  }
  state.index = 0;
  state.answers = Array(QUESTIONS.length).fill(null);
  state.result = null;
  show("quiz");
  renderQuestion();
}

function renderQuestion() {
  const q = QUESTIONS[state.index];
  const total = QUESTIONS.length;

  $("quizCounter").textContent = `سوال ${faNum(state.index + 1)} از ${faNum(total)}`;
  $("quizBadge").textContent = q.badge || "";
  $("quizFill").style.width = `${((state.index + 1) / total) * 100}%`;
  $("quizQuestion").textContent = q.text;
  $("quizPrev").style.visibility = state.index === 0 ? "hidden" : "visible";

  const body = $("quizBody");
  body.style.animation = "none";
  void body.offsetWidth;
  body.style.animation = "";

  const wrap = $("quizOptions");
  wrap.innerHTML = "";
  wrap.classList.toggle("is-pair", q.options.length === 2);

  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quiz__option";
    if (state.answers[state.index] === i) btn.classList.add("is-selected");
    btn.innerHTML = `<span class="quiz__num">${faNum(i + 1)}</span><span>${opt.text}</span>`;
    btn.addEventListener("click", () => choose(i));
    wrap.appendChild(btn);
  });
}

function choose(optionIndex) {
  state.answers[state.index] = optionIndex;
  const buttons = $("quizOptions").querySelectorAll(".quiz__option");
  buttons.forEach((b, i) => {
    b.disabled = true;
    b.classList.toggle("is-selected", i === optionIndex);
  });

  setTimeout(() => {
    if (state.index < QUESTIONS.length - 1) {
      state.index += 1;
      renderQuestion();
    } else {
      finishQuiz();
    }
  }, 280);
}

$("quizPrev").addEventListener("click", () => {
  if (state.index === 0) return;
  state.index -= 1;
  renderQuestion();
});

/* ------------------------------ محاسبهٔ نتیجه ------------------------------ */

function calculateResult(answers) {
  const scores = { G: 0, S: 0, R: 0, H: 0 };
  const keyScores = { G: 0, S: 0, R: 0, H: 0 };
  const traitCount = {};

  QUESTIONS.forEach((q, qi) => {
    const ai = answers[qi];
    if (ai === null || ai === undefined) return;
    const opt = q.options[ai];
    if (!opt) return;
    HOUSE_KEYS.forEach((k) => {
      const w = Number(opt.weights?.[k] || 0);
      scores[k] += w;
      if (KEY_DECISION_IDS.has(q.id)) keyScores[k] += w;
    });
    (opt.traits || []).forEach((t) => { traitCount[t] = (traitCount[t] || 0) + 1; });
  });

  const ranked = HOUSE_KEYS.slice().sort((a, b) => scores[b] - scores[a]);
  let winner = ranked[0];
  const runnerUp = ranked[1];
  const margin = scores[winner] - scores[runnerUp];
  let isHatstall = false;

  if (margin <= HATSTALL_MARGIN) {
    isHatstall = true;
    /* در تعلیق، انتخاب‌های کلیدی (سوالات سرنوشت‌ساز) تصمیم می‌گیرند */
    if (keyScores[runnerUp] > keyScores[winner]) winner = runnerUp;
  }

  const topTraits = Object.entries(traitCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => t);

  return {
    letter: winner,
    houseId: HOUSES[winner].id,
    runnerUp,
    scores,
    keyScores,
    isHatstall,
    topTraits,
  };
}

/* ------------------------------ تعلیق و نتیجه ------------------------------ */

function finishQuiz() {
  state.result = null;
  state.submitError = "";
  state.attempt = 0;
  show("thinking");

  const submitPromise = submitQuiz(state.answers)
    .then((data) => {
      state.result = data.result;
      state.attempt = data.attempt;
      return data;
    })
    .catch((err) => {
      state.submitError = err.message || "ثبت نتیجه انجام نشد.";
      return null;
    });

  const whisper = $("hatWhisper");
  let i = 0;
  whisper.textContent = WHISPERS[0];
  clearInterval(state.whisperTimer);
  state.whisperTimer = setInterval(() => {
    i = Math.min(i + 1, WHISPERS.length - 1);
    whisper.style.opacity = "0";
    setTimeout(() => {
      whisper.textContent = WHISPERS[i];
      whisper.style.opacity = "1";
    }, 380);
    if (i >= WHISPERS.length - 1) clearInterval(state.whisperTimer);
  }, 1000);

  clearTimeout(state.thinkingTimer);
  const wait = new Promise((resolve) => {
    state.thinkingTimer = setTimeout(resolve, THINKING_MS);
  });
  Promise.all([wait, submitPromise]).then(() => {
    if (state.submitError || !state.result) {
      clearInterval(state.whisperTimer);
      renderQuota();
      renderWelcome();
      show("pay");
      setPayMsg(state.submitError || "ثبت نتیجه انجام نشد؛ دوباره تلاش کن.", "bad");
      return;
    }
    revealResult();
  });
}

function revealResult() {
  const r = state.result;
  const house = HOUSES[r.letter];
  const runner = HOUSES[r.runnerUp];

  const attempt = state.attempt || getStatus().attempts;
  applyTheme(house.id);
  renderQuota();

  $("resultCrest").src = crestSrc(house.id);
  $("resultCrest").alt = `نشان ${house.name}`;
  $("resultEnglish").textContent = house.english;
  $("resultName").textContent = house.name;
  $("resultFounder").textContent = house.founder;
  $("resultHall").textContent = house.english;

  $("resultTraits").innerHTML = house.traits.map((t) => `<span class="sort-chip">${t}</span>`).join("");

  const insights = r.topTraits.map((t) => TRAIT_INSIGHTS[t]).filter(Boolean);
  const parts = [
    `<p class="is-voice">${house.openingVoice}</p>`,
    `<p>${house.coreNarrative}</p>`,
    ...insights.map((t) => `<p>${t}</p>`),
  ];
  if (r.isHatstall) {
    parts.push(
      `<p class="is-hatstall">کلاه مدتی طولانی مردد ماند؛ میان ${house.name} و ${runner.name} فاصلهٔ اندکی بود. در این «تعلیق»، انتخاب‌های سرنوشت‌ساز تو تعیین‌کننده شدند.</p>`
    );
  }
  $("resultAnalysis").innerHTML = parts.join("");

  const s = getStatus();
  const note = s.isFree
    ? `این آزمون شمارهٔ ${faNum(attempt)} تو بود و ${faNum(s.freeLeft)} آزمون رایگان دیگر داری.`
    : `این آزمون شمارهٔ ${faNum(attempt)} تو بود؛ آزمون بعدی ${faPrice(s.price)} تومان هزینه دارد.`;
  $("resultNote").textContent = `${note} گروه تو به‌صورت خودکار ثبت شد.`;
  const authState = window.HogwartsAuth ? window.HogwartsAuth.getState() : null;
  if (authState && !authState.isAuthenticated) {
    $("resultNote").textContent += authState.hasAccounts
      ? " برای باز شدن کامل سایت، وارد حساب خودت شو."
      : " برای باز شدن کامل سایت، نام کاربری، رمز عبور و ایمیل بازیابی را ثبت کن.";
  }
  syncResultEntry();

  show("result");
}

$("resultRetake").addEventListener("click", () => {
  const s = getStatus();
  if (s.canStart) startQuiz();
  else openPay();
});

/* ورود به تالار گروه: my-house.html خودش قاب «بانوی چاق» را با قابلیت «لمس برای رد شدن» پخش می‌کند */
$("resultEnter").addEventListener("click", () => {
  try { sessionStorage.removeItem("hogwartsFatLadyPlayed"); } catch { /* نادیده */ }
});

/* ------------------------------ ستاره‌های پس‌زمینه ------------------------------ */

(function stars() {
  const canvas = $("starCanvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let w = 0;
  let h = 0;
  let pts = [];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(140, Math.floor((w * h) / 9000));
    pts = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.3 + 0.3,
      a: Math.random() * Math.PI * 2,
      s: Math.random() * 0.012 + 0.004,
    }));
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    pts.forEach((p) => {
      p.a += p.s;
      const alpha = 0.25 + Math.abs(Math.sin(p.a)) * 0.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(232, 202, 130, ${alpha})`;
      ctx.fill();
    });
    if (!reduce) requestAnimationFrame(draw);
  }

  resize();
  draw();
  window.addEventListener("resize", resize, { passive: true });
})();

/* ------------------------------ موسیقی ------------------------------ */

/* موسیقی از لحظهٔ اولین لمس/کلیک کاربر شروع می‌شود (قانون مرورگرها برای پخش صدا)،
   با حجم ۳۵٪ و ورود ملایم، و تا پایان آزمون و نمایش نتیجه ادامه می‌یابد.
   روی iPhone خاصیت volume نادیده گرفته می‌شود، پس حجم با Web Audio (GainNode) اعمال می‌شود. */
const MUSIC_VOLUME = 0.35;
const MUSIC_FADE_IN_S = 4;
const music = $("sortMusic");
const soundHint = $("soundHint");
const GESTURE_EVENTS = ["pointerup", "click", "touchend", "keydown"];
let audioCtx = null;
let gainNode = null;

function setupAudioGraph() {
  if (audioCtx || gainNode || !music) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) { music.volume = MUSIC_VOLUME; return; }
  try {
    audioCtx = new Ctx();
    const source = audioCtx.createMediaElementSource(music);
    gainNode = audioCtx.createGain();
    gainNode.gain.value = 0;
    source.connect(gainNode).connect(audioCtx.destination);
  } catch {
    audioCtx = null;
    gainNode = null;
    music.volume = MUSIC_VOLUME;
  }
}

function fadeInMusic() {
  if (!gainNode) return;
  const now = audioCtx.currentTime;
  gainNode.gain.cancelScheduledValues(now);
  gainNode.gain.setValueAtTime(gainNode.gain.value, now);
  gainNode.gain.linearRampToValueAtTime(MUSIC_VOLUME, now + MUSIC_FADE_IN_S);
}

function playMusic() {
  if (!music || !music.paused) return;
  setupAudioGraph();
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => { /* نادیده */ });
  const attempt = music.play();
  if (attempt && typeof attempt.catch === "function") {
    attempt.catch(() => { if (soundHint) soundHint.hidden = false; });
  }
}

if (music) {
  music.addEventListener("playing", () => {
    fadeInMusic();
    if (soundHint) soundHint.hidden = true;
  });
  music.addEventListener("pause", () => {
    if (soundHint && document.visibilityState === "visible") soundHint.hidden = false;
  });
  /* هر لمس/کلیک (و بازگشت به تب) تا وقتی موسیقی پخش نشده، دوباره تلاش می‌کند */
  GESTURE_EVENTS.forEach((type) => document.addEventListener(type, playMusic, true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") playMusic();
  });
  if (soundHint) soundHint.addEventListener("click", playMusic);
  /* تلاش اولیه (در مرورگرهایی که اجازهٔ خودکار می‌دهند پخش می‌شود) */
  playMusic();
  setTimeout(() => { if (soundHint && music.paused) soundHint.hidden = false; }, 1200);
}

/* ------------------------------ شروع ------------------------------ */

renderQuota();
renderWelcome();
show("welcome");

refreshStatus().then(() => {
  const s = getStatus();
  if (s.hasHouse && s.house) applyTheme(s.house);
  renderQuota();
  if (!screens.welcome.hidden) renderWelcome();
  if (new URLSearchParams(location.search).get("start") === "1" && screens.welcome && !screens.welcome.hidden) {
    if (s.canStart) startQuiz();
    else openPay();
  }
});

window.addEventListener("hogwarts:auth-changed", () => {
  refreshStatus().then(() => {
    syncResultEntry();
    renderQuota();
    if (!screens.welcome.hidden) renderWelcome();
  });
});

/* برای ابزارهای دیباگ/بات */
window.__sorting = { calculateResult, SORTING_CONFIG, music: () => ({ paused: music.paused, gain: gainNode ? gainNode.gain.value : null, ctx: audioCtx ? audioCtx.state : null }) };
