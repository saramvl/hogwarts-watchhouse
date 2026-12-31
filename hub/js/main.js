/**
 * main.js — نقطه ورود داشبورد چالش‌ها و تعاملات
 * مسئولیت‌ها: همگام‌سازی تم دانشکده، نوبار (بازگشت/شمارنده امتیاز)، نوار وضعیت و جام گروه‌ها،
 * تب‌های موبایل و تعاملات، و بارگذاری پویای ماژول‌ها (dynamic import).
 */

import { createStore, HOUSES, SITE_BASE } from "./store.js";

const store = createStore();
const faNum = (n) => Math.round(Number(n) || 0).toLocaleString("fa-IR");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ───────────────────────── اعلان‌ها ───────────────────────── */
const toastStack = document.getElementById("hubToast");

function toast(message, icon = "✨", duration = 3200) {
  if (!toastStack) return;
  const el = document.createElement("div");
  el.className = "hub-toast";
  el.setAttribute("role", "status");
  el.innerHTML = `<span class="hub-toast__icon" aria-hidden="true">${icon}</span><span>${message}</span>`;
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

/* ───────────────────────── نوبار ───────────────────────── */
function setupBackButton() {
  const back = document.getElementById("hubBack");
  if (!back) return;
  back.addEventListener("click", () => {
    const sameOrigin = document.referrer && (() => {
      try { return new URL(document.referrer).origin === window.location.origin; } catch { return false; }
    })();
    if (window.history.length > 1 && sameOrigin) {
      /* اگر مرورگر صفحه‌ای برای بازگشت نداشت، به خانه برو */
      const fallback = window.setTimeout(() => { window.location.href = `${SITE_BASE}index.html`; }, 900);
      window.addEventListener("pagehide", () => window.clearTimeout(fallback), { once: true });
      window.history.back();
    } else {
      window.location.href = `${SITE_BASE}index.html`;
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
        <span class="hub-chip hub-chip--muted">صدرنشین: ${leader.fa}</span>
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

/* ───────────────────────── تب‌ها ───────────────────────── */
const MOBILE_KEY = "hogwartsHubMobileTab";
const columns = Array.from(document.querySelectorAll(".hub-column[data-panel]"));
const mobileButtons = Array.from(document.querySelectorAll("[data-mobile-tab]"));

function setMobileTab(name, { scroll = true } = {}) {
  columns.forEach((col) => col.classList.toggle("is-mobile-active", col.dataset.panel === name));
  mobileButtons.forEach((btn) => {
    const active = btn.dataset.mobileTab === name;
    btn.classList.toggle("is-active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
  try { window.sessionStorage.setItem(MOBILE_KEY, name); } catch { /* نادیده */ }
  if (scroll && window.matchMedia("(max-width: 900px)").matches) {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }
}

function setupMobileTabs() {
  let initial = "challenges";
  try { initial = window.sessionStorage.getItem(MOBILE_KEY) || initial; } catch { /* نادیده */ }
  if (!columns.some((c) => c.dataset.panel === initial)) initial = "challenges";
  setMobileTab(initial, { scroll: false });
  mobileButtons.forEach((btn) => btn.addEventListener("click", () => setMobileTab(btn.dataset.mobileTab)));
}

const socialTabs = Array.from(document.querySelectorAll("[data-social]"));
const socialPanes = { chat: document.getElementById("socialChatPane"), scrolls: document.getElementById("socialScrollsPane") };

function setSocialTab(name) {
  socialTabs.forEach((btn) => {
    const active = btn.dataset.social === name;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  Object.entries(socialPanes).forEach(([key, pane]) => {
    if (pane) pane.hidden = key !== name;
  });
}

function setupSocialTabs() {
  socialTabs.forEach((btn) => btn.addEventListener("click", () => setSocialTab(btn.dataset.social)));
}

/** رابط مشترک برای ماژول‌ها */
const ui = {
  toast,
  openSocial(tab = "scrolls") {
    setSocialTab(tab);
    setMobileTab("social");
  },
};

/* ───────────────────────── بارگذاری پویای ماژول‌ها ───────────────────────── */
const MODULES = [
  { path: "./challenges/spelldle.js", roots: { root: "spelldle-root" } },
  { path: "./challenges/riddle.js", roots: { root: "riddle-root" } },
  { path: "./challenges/quests.js", roots: { root: "quests-root", snitchRoot: "snitch-root" } },
  { path: "./social/chatroom.js", roots: { root: "chatroom-root" } },
  { path: "./social/scrolls.js", roots: { root: "scrolls-root" } },
];

async function loadModule(def) {
  const roots = Object.fromEntries(Object.entries(def.roots).map(([key, id]) => [key, document.getElementById(id)]));
  if (!roots.root) return;
  try {
    const mod = await import(def.path);
    mod.init({ ...roots, store, ui });
  } catch (error) {
    console.error(`[hub] بارگذاری ${def.path} ناموفق بود`, error);
    roots.root.innerHTML = `<div class="hub-loading">این بخش بارگذاری نشد؛ صفحه را دوباره باز کنید.</div>`;
  }
}

/* ───────────────────────── راه‌اندازی ───────────────────────── */
function boot() {
  applyHouseTheme();
  setupBackButton();
  setupMobileTabs();
  setupSocialTabs();
  renderStatus();
  animatePoints(store.getHousePoints(), { instant: true });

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
        applyHouseTheme();
        renderStatus();
        animatePoints(store.getHousePoints());
        break;
      default:
        break;
    }
  });

  MODULES.forEach(loadModule);
}

boot();

/* دسترسی برای اشکال‌زدایی و اتصال بک‌اند: window.HogwartsHub.store.setAdapter({...}) */
window.HogwartsHub = { store, ui, HOUSES };
