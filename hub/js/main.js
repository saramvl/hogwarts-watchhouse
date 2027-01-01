/**
 * main.js — نقطه ورود داشبورد چالش‌ها و تعاملات
 * مسئولیت‌ها: همگام‌سازی تم دانشکده، نوبار (بازگشت/شمارنده امتیاز)، نوار وضعیت و جام گروه‌ها،
 * مسیریابی نماها (داشبورد ↔ صفحهٔ اختصاصی هر بخش با hash)، کارت‌های لانچر با خلاصهٔ زنده،
 * و بارگذاری پویای ماژول‌ها فقط هنگام اولین ورود به هر صفحه.
 */

import { createStore, HOUSES, SITE_BASE } from "./store.js";

const store = createStore();
const faNum = (n) => Math.round(Number(n) || 0).toLocaleString("fa-IR");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isMobile = () => window.matchMedia("(max-width: 900px)").matches;

/* ───────────────────────── اعلان‌ها ───────────────────────── */
const toastStack = document.getElementById("hubToast");
const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

function toast(message, icon = "✨", duration = 3200) {
  if (!toastStack) return;
  const el = document.createElement("div");
  el.className = "hub-toast";
  el.setAttribute("role", "status");
  el.innerHTML = `<span class="hub-toast__icon" aria-hidden="true">${escapeHtml(icon)}</span><span>${escapeHtml(message)}</span>`;
  toastStack.appendChild(el);
  while (toastStack.children.length > 3) toastStack.firstElementChild.remove();
  window.setTimeout(() => {
    el.classList.add("is-leaving");
    window.setTimeout(() => el.remove(), 260);
  }, duration);
}

/* ───────────────────────── تم دانشکده ───────────────────────── */
function applyHouseTheme() {
  const house = store.getHouseInfo();
  document.documentElement.dataset.house = house.id;
  const crest = document.getElementById("hubPointsCrest");
  if (crest) {
    crest.src = house.crest;
    crest.alt = `نشان ${house.fa}`;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", house.main);
}

/* ───────────────────────── تعریف نماها ───────────────────────── */
const LOCKED_VIEWS = new Set(["spelldle", "snitch"]);

const VIEWS = {
  spelldle: { module: "./challenges/spelldle.js", roots: { root: "spelldle-root" } },
  riddle: { module: "./challenges/riddle.js", roots: { root: "riddle-root" } },
  snitch: { module: "./challenges/quests.js", roots: { root: "quests-root", snitchRoot: "snitch-root" } },
  quests: { module: "./challenges/quests.js", roots: { root: "quests-root" } },
  chat: { module: "./social/chatroom.js", roots: { root: "chatroom-root" } },
  scrolls: { module: "./social/scrolls.js", roots: { root: "scrolls-root" } },
};

/* کارت‌های داشبورد؛ summary از وضعیت زندهٔ store ساخته می‌شود */
const LAUNCHERS = [
  {
    view: "spelldle", icon: "🪄", title: "حدس طلسم روز", locked: true,
    summary() { return { text: "به زودی", done: false, pct: null }; },
  },
  {
    view: "riddle", icon: "🦁", title: "کشف معما", desc: "معمای متنی روزانه؛ پاسخ درست ۳۰ امتیاز شخصی برایت می‌آورد.",
    summary() {
      const r = store.getDaily().riddle || {};
      return r.solved ? { text: "حل شد ✓", done: true, pct: 100 } : { text: "منتظر پاسخ · +۳۰ امتیاز شخصی", done: false, pct: 0 };
    },
  },
  {
    view: "snitch", icon: "🏆", title: "شکار اسنیچ طلایی", locked: true,
    summary() { return { text: "به زودی", done: false, pct: null }; },
  },
  {
    view: "quests", icon: "✨", title: "مأموریت‌های روزانه", desc: "توییت، کتاب و تالار بزرگ؛ هر مأموریت امتیاز شخصی و گالیون دارد.",
    summary() {
      const q = store.getQuests();
      const done = q.filter((x) => x.done).length;
      const pct = Math.round((q.reduce((a, x) => a + x.progress / x.target, 0) / q.length) * 100);
      return { text: `${faNum(done)} از ${faNum(q.length)} مأموریت`, done: done === q.length, pct };
    },
  },
  {
    view: "chat", icon: "🦉", title: "پیام‌رسان جغد", desc: "تالار بزرگ، هم‌گروهی‌ها و گفت‌وگوی خصوصی با دوستانت.",
    summary() {
      const n = Number(store.getCounts().chat || 0);
      return { text: `${faNum(n)} پیام فعال`, done: false, pct: null };
    },
  },
  {
    view: "scrolls", icon: "📜", title: "طومار جادویی", desc: "توییت کوتاه بنویس، لوموس بزن، با جغد بازنشر کن.",
    summary() {
      const n = Number(store.getCounts().scrolls || store.getScrolls().length);
      return { text: `${faNum(n)} طومار در فید`, done: false, pct: null };
    },
  },
];

/* ───────────────────────── نوبار ───────────────────────── */
function goHomeSite() {
  window.location.href = `${SITE_BASE}index.html`;
}

function setupBackButton() {
  const back = document.getElementById("hubBack");
  if (!back) return;
  back.addEventListener("click", () => {
    if (currentView !== "home") {
      navigate("home");
      return;
    }
    const sameOrigin = (() => {
      try { return document.referrer && new URL(document.referrer).origin === window.location.origin; } catch { return false; }
    })();
    if (window.history.length > 1 && sameOrigin) {
      const fallback = window.setTimeout(goHomeSite, 900);
      window.addEventListener("pagehide", () => window.clearTimeout(fallback), { once: true });
      window.history.back();
    } else {
      goHomeSite();
    }
  });
}

/* شمارنده انیمیشنی امتیاز گروه */
const pointsValueEl = document.getElementById("housePointsValue");
const pointsBoxEl = document.getElementById("hubPointsBox");
let displayedPoints = 0;
let countRaf = 0;

function animatePoints(target, { instant = false } = {}) {
  if (!pointsValueEl) return;
  cancelAnimationFrame(countRaf);
  if (instant || reduceMotion) {
    displayedPoints = target;
    pointsValueEl.textContent = faNum(target);
    return;
  }
  const from = displayedPoints;
  const diff = target - from;
  const duration = Math.min(1400, 500 + Math.abs(diff) * 6);
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    displayedPoints = Math.round(from + diff * eased);
    pointsValueEl.textContent = faNum(displayedPoints);
    if (t < 1) countRaf = requestAnimationFrame(step);
  };
  countRaf = requestAnimationFrame(step);
  if (pointsBoxEl && diff !== 0) {
    pointsBoxEl.classList.remove("is-bumping");
    void pointsBoxEl.offsetWidth; /* ریست انیمیشن */
    pointsBoxEl.classList.add("is-bumping");
  }
}

/* ───────────────────────── نوار وضعیت + جام گروه‌ها ───────────────────────── */
const statusEl = document.getElementById("hubStatus");

function renderStatus() {
  if (!statusEl) return;
  const house = store.getHouseInfo();
  const user = store.getUser();
  const all = store.getAllHousePoints().sort((a, b) => b.points - a.points);
  const max = Math.max(...all.map((h) => h.points), 1);
  const leader = all[0];
  const personalPoints = store.getPersonalPoints();
  const allZero = all.every((h) => h.points === 0);

  statusEl.innerHTML = `
    <div class="hub-status__panel">
      <div class="hub-identity">
        <img class="hub-identity__crest" src="${house.crest}" alt="نشان ${house.fa}" />
        <div class="hub-identity__text">
          <div class="hub-identity__hello">خوش آمدی، ${user.name}</div>
          <p class="hub-identity__house">گروه ${house.fa}</p>
          <div class="hub-identity__hello">${house.trait}</div>
        </div>
        <div class="hub-identity__stats">
          <span class="hub-stat hub-stat--personal" title="امتیاز شخصی برای رقابت درون ${house.fa}">
            <span class="hub-stat__icon" aria-hidden="true">⭐</span>
            <span class="hub-stat__value" id="personalPointsValue">${faNum(personalPoints)}</span>
            <span class="hub-stat__label">امتیاز شخصی</span>
          </span>
          <span class="hub-stat" title="رگه روزانه">
            <span class="hub-stat__icon" aria-hidden="true">🔥</span>
            <span class="hub-stat__value">${faNum(user.streak)}</span>
            <span class="hub-stat__label">روز استریک</span>
          </span>
          <span class="hub-stat" title="موجودی گالیون">
            <span class="hub-stat__icon" aria-hidden="true">🪙</span>
            <span class="hub-stat__value" id="galleonValue">${faNum(user.galleons)}</span>
            <span class="hub-stat__label">گالیون</span>
          </span>
        </div>
      </div>
    </div>

    <div class="hub-status__panel hub-cup" aria-label="جام گروه‌های هاگوارتز">
      <div class="hub-cup__head">
        <h2 class="hub-cup__title">🏆 جام گروه‌های هاگوارتز</h2>
        <span class="hub-chip hub-chip--muted">${allZero ? "شروع از صفر" : `صدرنشین: ${leader.fa}`}</span>
      </div>
      <div class="hub-cup__rows">
        ${all.map((h) => `
          <div class="hub-cup__row ${h.id === house.id ? "is-mine" : ""}" style="--cup-color:${h.main}">
            <span class="hub-cup__dot" aria-hidden="true"></span>
            <span class="hub-cup__name">${h.fa}${h.id === house.id ? " (شما)" : ""}</span>
            <span class="hub-cup__score">${faNum(h.points)}</span>
            <div class="hub-cup__track" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${h.points}" aria-label="امتیاز ${h.fa}">
              <span class="hub-cup__fill" style="width:${Math.round((h.points / max) * 100)}%"></span>
            </div>
          </div>`).join("")}
      </div>
    </div>`;
}

/* ───────────────────────── کارت‌های داشبورد ───────────────────────── */
const launcherEl = document.getElementById("hubLauncher");

function renderLauncher() {
  if (!launcherEl) return;
  launcherEl.innerHTML = LAUNCHERS.map((item) => {
    const s = item.summary();
    if (item.locked) {
      return `
        <a class="hub-launch hub-launch--locked" href="#${item.view}" data-go="${item.view}" role="listitem" aria-label="${item.title} — ${s.text}">
          <div class="hub-launch__top">
            <span class="hub-launch__icon" aria-hidden="true">${item.icon}</span>
            <span class="hub-launch__state">${s.text}</span>
          </div>
          <div class="hub-launch__text">
            <h3 class="hub-launch__title">${item.title}</h3>
          </div>
        </a>`;
    }
    return `
      <a class="hub-launch" href="#${item.view}" data-go="${item.view}" role="listitem" aria-label="${item.title}">
        <div class="hub-launch__top">
          <span class="hub-launch__icon" aria-hidden="true">${item.icon}</span>
          <span class="hub-launch__state ${s.done ? "is-done" : ""}">${s.text}</span>
        </div>
        <div class="hub-launch__text">
          <h3 class="hub-launch__title">${item.title}</h3>
          <p class="hub-launch__desc">${item.desc}</p>
        </div>
        <div class="hub-launch__foot">
          <span class="hub-launch__state ${s.done ? "is-done" : ""}">${s.text}</span>
          <span class="hub-launch__go">ورود <span aria-hidden="true">←</span></span>
        </div>
        ${s.pct === null ? "" : `<div class="hub-launch__bar" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, s.pct))}%"></span></div>`}
      </a>`;
  }).join("");
}

/* ───────────────────────── مسیریابی نماها ───────────────────────── */
const viewEls = Array.from(document.querySelectorAll(".hub-view[data-view]"));
const navLinks = Array.from(document.querySelectorAll("[data-nav]"));
const loadedModules = new Map();
let currentView = "home";

function viewFromHash() {
  const name = (window.location.hash || "").replace(/^#\/?/, "");
  return viewEls.some((v) => v.dataset.view === name) ? name : "home";
}

function renderLockedView(name) {
  const section = viewEls.find((v) => v.dataset.view === name);
  if (!section) return;
  ensureViewShell(section);
  const body = section.querySelector(".hub-view__body");
  if (body) body.innerHTML = '<div class="hub-locked" role="status"><span>به زودی</span></div>';
}

function ensureViewShell(section) {
  if (section.dataset.ready) return;
  const { view, title, icon, sub, width } = section.dataset;
  const def = VIEWS[view];
  const slots = def ? Object.values(def.roots) : [];
  /* Each view gets only its own slots; locked views still get a lightweight shell. */
  const ownSlots = view === "snitch" ? ["snitch-root"] : view === "quests" ? ["quests-root"] : slots;
  section.innerHTML = `
    <header class="hub-view__head">
      <button type="button" class="hub-view__back" data-go="home" aria-label="بازگشت به داشبورد" title="بازگشت به داشبورد">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
          <path d="M9.5 5.5 4 11l5.5 5.5M4.5 11H20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <span class="hub-view__icon" aria-hidden="true">${icon || ""}</span>
      <div class="hub-view__titles">
        <h2 class="hub-view__title">${title || ""}</h2>
        <p class="hub-view__sub">${sub || ""}</p>
      </div>
    </header>
    <div class="hub-view__body hub-view__body--${width || "narrow"}">
      ${ownSlots.map((id) => `<div class="hub-card-slot" id="${id}"><div class="hub-loading">در حال آماده‌سازی…</div></div>`).join("")}
    </div>`;
  section.dataset.ready = "1";
}

async function loadModuleFor(view) {
  if (LOCKED_VIEWS.has(view)) {
    renderLockedView(view);
    return;
  }
  const def = VIEWS[view];
  if (!def) return;
  if (loadedModules.has(def.module)) return loadedModules.get(def.module);

  /* Build lightweight shells for the views before initializing this module. */
  viewEls.filter((v) => v.dataset.view !== "home").forEach(ensureViewShell);

  const roots = Object.fromEntries(Object.entries(def.roots).map(([key, id]) => [key, document.getElementById(id)]));
  const promise = import(def.module)
    .then((mod) => mod.init({ ...roots, store, ui }))
    .catch((error) => {
      console.error(`[hub] بارگذاری ${def.module} ناموفق بود`, error);
      Object.values(roots).forEach((el) => {
        if (el) el.innerHTML = `<div class="hub-loading">این بخش بارگذاری نشد؛ صفحه را دوباره باز کنید.</div>`;
      });
    });
  loadedModules.set(def.module, promise);
  return promise;
}

function applyView(name, { scroll = true } = {}) {
  currentView = name;
  viewEls.forEach((section) => {
    const active = section.dataset.view === name;
    if (active && name !== "home") ensureViewShell(section);
    section.hidden = !active;
    section.classList.toggle("is-active", active);
  });
  if (statusEl) statusEl.hidden = name !== "home";
  navLinks.forEach((link) => {
    const active = link.dataset.nav === name;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.title = name === "home"
    ? "چالش هاگوارتز | تماشاخانه‌ی هاگوارتز"
    : `${viewEls.find((v) => v.dataset.view === name)?.dataset.title || ""} | چالش هاگوارتز`;

  const back = document.getElementById("hubBack");
  if (back) back.setAttribute("aria-label", name === "home" ? "بازگشت به صفحه قبلی" : "بازگشت به داشبورد");

  if (name === "home") renderLauncher();
  else if (LOCKED_VIEWS.has(name)) renderLockedView(name);
  else loadModuleFor(name);

  if (scroll) window.scrollTo({ top: 0, behavior: reduceMotion || isMobile() ? "auto" : "smooth" });
}

function navigate(name) {
  const target = name === "home" ? "" : `#${name}`;
  if (window.location.hash === target || (name === "home" && !window.location.hash)) {
    applyView(name);
    return;
  }
  if (name === "home" && window.history.state && window.history.state.hubFrom === "home") {
    window.history.back(); /* hashchange نما را اعمال می‌کند */
    return;
  }
  window.history.pushState({ hubFrom: currentView }, "", target || window.location.pathname + window.location.search);
  applyView(name);
}

function setupRouting() {
  window.addEventListener("hashchange", () => applyView(viewFromHash()));
  document.addEventListener("click", (event) => {
    const go = event.target.closest("[data-go], [data-nav]");
    if (!go) return;
    event.preventDefault();
    navigate(go.dataset.go || go.dataset.nav);
  });
  applyView(viewFromHash(), { scroll: false });
}

/** رابط مشترک برای ماژول‌ها */
const ui = {
  toast,
  navigate,
  openSocial(tab = "scrolls", channel = "") {
    const view = tab === "chat" ? "chat" : "scrolls";
    navigate(view);
    if (view === "chat" && channel) {
      loadModuleFor("chat").then(() => {
        window.dispatchEvent(new CustomEvent("hub:open-chat", { detail: { channel } }));
      });
    }
  },
};

/* ───────────────────────── راه‌اندازی ───────────────────────── */
function boot() {
  applyHouseTheme();
  setupBackButton();
  renderStatus();
  animatePoints(store.getHousePoints(), { instant: true });
  setupRouting();

  /* شمارش اولیه از صفر برای حس زنده‌بودن */
  if (!reduceMotion) {
    displayedPoints = Math.max(0, store.getHousePoints() - 120);
    animatePoints(store.getHousePoints());
  }

  store.subscribe(({ type, detail }) => {
    switch (type) {
      case "points":
        animatePoints(detail.total);
        renderStatus();
        if (detail.streakBumped) toast(`رگه روزانه‌ات به ${faNum(store.getUser().streak)} روز رسید 🔥`, "🔥");
        break;
      case "galleons": {
        const el = document.getElementById("galleonValue");
        if (el) el.textContent = faNum(detail.total);
        else renderStatus();
        break;
      }
      case "house":
        applyHouseTheme();
        renderStatus();
        animatePoints(store.getHousePoints());
        toast(`تم ${store.getHouseInfo().fa} فعال شد`, "🛡️");
        break;
      case "storageSync":
      case "remoteSync":
      case "adminSync":
        applyHouseTheme();
        renderStatus();
        animatePoints(store.getHousePoints());
        break;
      default:
        break;
    }
    if (currentView === "home") renderLauncher();
  });

  const syncHubAfterAuth = () => {
    if (window.HogwartsAuth && !window.HogwartsAuth.canAccessProtected()) return;
    store.refreshSummary().catch(() => { /* offline banner handled by api.js */ });
  };
  if (window.HogwartsAuth && typeof window.HogwartsAuth.ready === "function") {
    window.HogwartsAuth.ready().then(syncHubAfterAuth);
  } else {
    syncHubAfterAuth();
  }
  window.addEventListener("hogwarts:auth-changed", syncHubAfterAuth);

  /* پیش‌بارگذاری آرام ماژول‌ها در زمان بیکاری تا ورود به صفحه‌ها فوری باشد */
  const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 1200));
  idle(() => Object.keys(VIEWS)
    .filter((v) => !LOCKED_VIEWS.has(v))
    .forEach((v) => loadModuleFor(v)));
}

boot();

/* دسترسی برای اشکال‌زدایی و اتصال بک‌اند: window.HogwartsHub.store.setAdapter({...}) */
window.HogwartsHub = { store, ui, HOUSES, navigate };
