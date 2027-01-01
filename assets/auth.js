/*
 * auth.js — Shared authentication, session, RBAC gate, and house-theme sync.
 * Backed by /api/v1/auth/* via HogwartsAPI (HttpOnly session cookies).
 */
(function () {
  "use strict";

  if (window.HogwartsAuth) return;

  var script = document.currentScript;
  var BASE = script && script.src ? new URL("../", script.src).href : new URL("./", window.location.href).href;
  var api = window.HogwartsAPI;

  var HOUSE_KEY = "hogwartsMyHouse";
  var PROFILE_KEY = "hogwartsUserProfile";
  var TAKEN_KEY = "hogwartsTakenUsernames";
  var HOUSE_IDS = ["gryffindor", "hufflepuff", "ravenclaw", "slytherin"];
  var RESERVED_USERNAMES = [
    "admin", "hogwarts", "support", "teacher", "staff", "root",
    "me", "user", "null", "test", "harry", "potter", "dumbledore",
  ];
  var PROTECTED_FILES = {
    "my-house.html": true,
    "my-house-profile.html": true,
    "history-house.html": true,
    "hogwarts-challenge.html": true,
  };
  var RESTRICTED_HOME_HASHES = { "#library": true, "#world": true, "#houses": true };
  var AUTH_EVENT = "hogwarts:auth-changed";

  var cached = {
    loaded: false,
    isLoggedIn: false,
    isAuthenticated: false,
    account: null,
    house: "",
    hasHouse: false,
    bans: { chat: null, scrolls: null },
    googleEnabled: false,
  };
  var readyPromise = null;

  function readString(key) {
    try { return window.localStorage.getItem(key) || ""; } catch (error) { return ""; }
  }

  function writeString(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (error) { return false; }
  }

  function removeKey(key) {
    try { window.localStorage.removeItem(key); } catch (error) { /* ignore */ }
  }

  function isHouse(value) {
    return HOUSE_IDS.indexOf(value) !== -1;
  }

  // Prime house theme from local cache before /auth/me resolves to minimize flash
  var initialCachedHouse = readString(HOUSE_KEY);
  if (isHouse(initialCachedHouse)) {
    cached.house = initialCachedHouse;
    cached.hasHouse = true;
  }

  function fileFromPath(path) {
    var clean = String(path || "").split(/[?#]/)[0];
    return clean.substring(clean.lastIndexOf("/") + 1) || "index.html";
  }

  function isProtectedPage() {
    var path = window.location.pathname || "";
    if (/(^|\/)hub\//.test(path)) return true;
    return Boolean(PROTECTED_FILES[fileFromPath(path)]);
  }

  function validateUsername(value, allowLong) {
    var username = String(value == null ? "" : value).trim();
    if (!username) return "نام کاربری را وارد کن.";
    var pattern = allowLong ? /^[A-Za-z0-9_]{3,64}$/ : /^[A-Za-z0-9_]{3,24}$/;
    if (!pattern.test(username)) {
      return allowLong
        ? "نام کاربری باید بین ۳ تا ۶۴ نویسه و فقط شامل A–Z، a–z، عدد و آندرلاین (_) باشد."
        : "نام کاربری باید بین ۳ تا ۲۴ نویسه و فقط شامل A–Z، a–z، عدد و آندرلاین (_) باشد.";
    }
    if (RESERVED_USERNAMES.indexOf(username.toLowerCase()) !== -1) {
      return "این نام کاربری رزرو شده است؛ یک نام دیگر انتخاب کن.";
    }
    return "";
  }

  function validatePassword(value) {
    var password = String(value == null ? "" : value);
    if (!password) return "رمز عبور را وارد کن.";
    if (!/^[A-Za-z0-9@$]+$/.test(password)) {
      return "رمز عبور فقط می‌تواند شامل حروف انگلیسی، عدد، @ و $ باشد.";
    }
    if (password.length < 8) return "رمز عبور باید حداقل ۸ نویسه باشد.";
    if (password.length > 64) return "رمز عبور نباید بیشتر از ۶۴ نویسه باشد.";
    return "";
  }

  function validateEmail(value) {
    var email = String(value == null ? "" : value).trim();
    if (!email) return "ایمیل بازیابی را وارد کن.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return "یک ایمیل معتبر برای بازیابی اطلاعات وارد کن.";
    }
    return "";
  }

  function setHouseCache(house) {
    if (isHouse(house)) {
      cached.house = house;
      cached.hasHouse = true;
      writeString(HOUSE_KEY, house);
    } else {
      cached.house = "";
      cached.hasHouse = false;
      removeKey(HOUSE_KEY);
    }
  }

  function applyAuthPayload(data) {
    cached.loaded = true;
    cached.isLoggedIn = Boolean(data && data.isLoggedIn && data.user);
    cached.account = cached.isLoggedIn ? data.user : null;
    cached.bans = (data && data.bans) || { chat: null, scrolls: null };
    cached.googleEnabled = Boolean(data && data.googleEnabled);
    var house = (data && data.house) || (cached.account && cached.account.house) || "";
    setHouseCache(house);
    cached.isAuthenticated = Boolean(cached.isLoggedIn && cached.hasHouse);
    if (cached.account && cached.account.profile) {
      try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(cached.account.profile)); } catch (e) { /* ignore */ }
    }
  }

  function getState() {
    var hasHouse = cached.hasHouse;
    var isLoggedIn = cached.isLoggedIn;
    var isAuthenticated = Boolean(isLoggedIn && hasHouse);
    var status = "authenticated";
    if (!hasHouse) status = "sorting";
    else if (!isLoggedIn) status = "login";
    return {
      loaded: cached.loaded,
      status: status,
      house: cached.house,
      hasHouse: hasHouse,
      hasAccounts: true,
      account: cached.account,
      isLoggedIn: isLoggedIn,
      isAuthenticated: isAuthenticated,
      needsSorting: !hasHouse,
      needsRegistration: false,
      needsLogin: hasHouse && !isLoggedIn,
      bans: cached.bans,
      googleEnabled: cached.googleEnabled,
    };
  }

  function notify() {
    try {
      window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: getState() }));
    } catch (error) { /* ignore */ }
    try { refresh(); } catch (error) { /* ignore */ }
  }

  function syncFromServer() {
    api = api || window.HogwartsAPI;
    if (!api) {
      cached.loaded = true;
      notify();
      return Promise.resolve(getState());
    }
    return api.get("/auth/me").then(function (data) {
      applyAuthPayload(data);
      notify();
      return getState();
    }).catch(function () {
      cached.loaded = true;
      notify();
      return getState();
    });
  }

  function ready() {
    if (!readyPromise) readyPromise = syncFromServer();
    return readyPromise;
  }

  function canAccessProtected() {
    return getState().isAuthenticated;
  }

  function safeNext(value) {
    if (!value || typeof value !== "string") return "";
    try {
      var target = new URL(value, window.location.href);
      if (target.origin !== window.location.origin) return "";
      if (target.protocol !== "http:" && target.protocol !== "https:" && target.protocol !== "file:") return "";
      return target.href;
    } catch (error) {
      return "";
    }
  }

  function siteUrl(path) {
    return new URL(path, BASE).href;
  }

  function accountUrl(mode, next) {
    var target = new URL("account.html", BASE);
    target.searchParams.set("mode", mode === "register" ? "register" : "login");
    if (next) target.searchParams.set("next", next);
    return target.href;
  }

  function testUrl(next) {
    var target = new URL("test.html", BASE);
    if (next) target.searchParams.set("next", next);
    return target.href;
  }

  function getPostAuthUrl(rawNext) {
    var next = safeNext(rawNext);
    var state = getState();
    if (!state.hasHouse) return testUrl(next);
    return next || siteUrl("my-house.html");
  }

  function register(details) {
    details = details || {};
    var username = String(details.username || "").trim();
    var password = String(details.password || "");
    var email = String(details.email || "").trim();
    var error = validateUsername(username) || validatePassword(password) || validateEmail(email);
    if (error) return Promise.resolve({ ok: false, message: error });
    api = api || window.HogwartsAPI;
    if (!api) return Promise.resolve({ ok: false, message: "ارتباط با سرور در دسترس نیست." });

    return api.post("/auth/register", {
      username: username,
      password: password,
      email: email,
      deviceId: api.getDeviceId(),
    }).then(function (data) {
      applyAuthPayload({
        isLoggedIn: true,
        user: data.account,
        house: data.account && data.account.house,
        bans: data.bans,
      });
      notify();
      return { ok: true, account: data.account };
    }).catch(function (err) {
      return { ok: false, field: err.field, message: err.message || "ثبت‌نام انجام نشد." };
    });
  }

  function login(details) {
    details = details || {};
    var username = String(details.username || "").trim();
    var password = String(details.password || "");
    if (!username || !password) {
      return Promise.resolve({ ok: false, message: "نام کاربری و رمز عبور را وارد کن." });
    }
    api = api || window.HogwartsAPI;
    if (!api) return Promise.resolve({ ok: false, message: "ارتباط با سرور در دسترس نیست." });

    return api.post("/auth/login", {
      username: username,
      password: password,
      deviceId: api.getDeviceId(),
    }).then(function (data) {
      applyAuthPayload({
        isLoggedIn: true,
        user: data.account,
        house: data.account && data.account.house,
        bans: data.bans,
      });
      notify();
      return { ok: true, account: data.account };
    }).catch(function (err) {
      return { ok: false, message: err.message || "ورود انجام نشد." };
    });
  }

  function logout() {
    api = api || window.HogwartsAPI;
    var req = api ? api.post("/auth/logout", {}).catch(function () { /* ignore */ }) : Promise.resolve();
    cached.isLoggedIn = false;
    cached.isAuthenticated = false;
    cached.account = null;
    cached.bans = { chat: null, scrolls: null };
    setHouseCache("");
    removeKey(PROFILE_KEY);
    notify();
    if (!isProtectedPage()) {
      var gate = document.getElementById("authGate");
      if (gate && !gate.hidden) hideGate();
    }
    return req;
  }

  function updateAccountDetails(details) {
    details = details || {};
    api = api || window.HogwartsAPI;
    if (!api) return Promise.resolve({ ok: false, message: "ارتباط با سرور در دسترس نیست." });
    var payload = {};
    if (details.username !== undefined) payload.username = String(details.username).trim();
    if (details.email !== undefined) payload.email = String(details.email).trim();
    if (details.profile && typeof details.profile === "object") {
      if (details.profile.name !== undefined) payload.displayName = details.profile.name;
    }
    return api.patch("/me/profile", payload).then(function (data) {
      cached.account = data.account;
      if (data.account && data.account.profile) {
        try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(data.account.profile)); } catch (e) { /* ignore */ }
      }
      notify();
      return { ok: true, account: data.account, profile: data.account.profile };
    }).catch(function (err) {
      return { ok: false, field: err.field, message: err.message || "تغییرات ذخیره نشد." };
    });
  }

  function updateProfile(patch) {
    patch = patch || {};
    api = api || window.HogwartsAPI;
    if (!api) return Promise.resolve({ ok: false, message: "ارتباط با سرور در دسترس نیست." });
    var payload = {};
    if (patch.age !== undefined) payload.age = patch.age;
    if (patch.phone !== undefined) payload.phone = patch.phone;
    if (patch.interests !== undefined) payload.interests = patch.interests;
    if (patch.skills !== undefined) payload.skills = patch.skills;
    if (patch.name !== undefined) payload.displayName = patch.name;
    return api.patch("/me/profile", payload).then(function (data) {
      cached.account = data.account;
      if (data.account && data.account.profile) {
        try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(data.account.profile)); } catch (e) { /* ignore */ }
      }
      notify();
      return { ok: true, account: data.account, profile: data.account.profile };
    }).catch(function (err) {
      return { ok: false, field: err.field, message: err.message || "تغییرات ذخیره نشد." };
    });
  }

  function onHouseChanged(nextHouse) {
    if (isHouse(nextHouse)) setHouseCache(nextHouse);
    else setHouseCache(readString(HOUSE_KEY));
    if (cached.account && cached.account.role !== "full" && cached.account.role !== "house" && cached.house) {
      cached.account.house = cached.house;
    }
    cached.isAuthenticated = Boolean(cached.isLoggedIn && cached.hasHouse);
    notify();
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character];
    });
  }

  function currentNext() {
    return window.location.href;
  }

  function gateAction(label, href, secondary) {
    return '<a class="auth-gate__action' + (secondary ? " auth-gate__action--secondary" : "") + '" href="' + escapeHtml(href) + '">' + escapeHtml(label) + "</a>";
  }

  function ensureGate() {
    var gate = document.getElementById("authGate");
    if (gate) return gate;
    gate = document.createElement("section");
    gate.id = "authGate";
    gate.className = "auth-gate";
    gate.setAttribute("role", "dialog");
    gate.setAttribute("aria-modal", "true");
    gate.setAttribute("aria-labelledby", "authGateTitle");
    gate.hidden = true;
    document.body.appendChild(gate);
    return gate;
  }

  function showGate(options) {
    options = options || {};
    if (!document.body) return;
    var state = getState();
    var next = options.next || (isProtectedPage() ? currentNext() : "");
    var title;
    var text;
    if (!state.hasHouse && !state.isLoggedIn) {
      title = "برای ادامه، ابتدا گروهت را بشناس";
      text = "این بخش با گروه‌بندی و ورود هماهنگ است. ابتدا در آزمون کلاه گروه‌بندی شرکت کن؛ سپس با نام کاربری و رمز عبور خودت وارد شو یا حساب بساز.";
    } else if (!state.hasHouse && state.isLoggedIn) {
      title = "برای ادامه، ابتدا گروهت را بشناس";
      text = "حساب تو فعال است؛ فقط کافی است در آزمون کلاه گروه‌بندی شرکت کنی تا گروهت ثبت شود و بخش‌های اعضا باز شوند.";
    } else {
      title = "این بخش برای اعضای هاگوارتز است";
      text = "برای باز شدن این بخش با نام کاربری و رمز عبور خودت وارد شو؛ در صورت نیاز می‌توانی گروهت را با آزمون گروه‌بندی تغییر بدهی.";
    }
    var actions = [];
    if (!state.hasHouse) {
      actions.push(gateAction("رفتن به آزمون گروه‌بندی", testUrl(next)));
      if (!state.isLoggedIn) {
        actions.push(gateAction("ورود به حساب", accountUrl("login", next), true));
        actions.push(gateAction("ساختن حساب", accountUrl("register", next), true));
      }
    } else {
      actions.push(gateAction("ورود به حساب", accountUrl("login", next)));
      actions.push(gateAction("ساختن حساب جدید", accountUrl("register", next), true));
      actions.push(gateAction("آزمون گروه‌بندی", testUrl(next), true));
    }
    var close = options.dismissible
      ? '<button type="button" class="auth-gate__close" data-auth-close aria-label="بستن پیام">×</button>'
      : "";
    var logoutBtn = state.isLoggedIn
      ? '<button type="button" class="auth-gate__action auth-gate__action--secondary" data-auth-logout>خروج از حساب</button>'
      : "";
    var gate = ensureGate();
    gate.dataset.dismissible = options.dismissible ? "true" : "false";
    gate.dataset.next = next || "";
    gate.innerHTML =
      '<div class="auth-gate__card">' +
        close +
        '<div class="auth-gate__icon" aria-hidden="true">🔒</div>' +
        '<p class="auth-gate__eyebrow">HOGWARTS · MEMBERS ONLY</p>' +
        '<h2 class="auth-gate__title" id="authGateTitle">' + escapeHtml(title) + "</h2>" +
        '<p class="auth-gate__text">' + escapeHtml(text) + "</p>" +
        '<div class="auth-gate__actions">' + actions.join("") + logoutBtn + "</div>" +
        '<div class="auth-gate__public">' +
          '<a href="' + escapeHtml(siteUrl("index.html")) + '">خانه</a>' +
          '<a href="' + escapeHtml(siteUrl("watchhouse.html")) + '">تماشاخانه</a>' +
        "</div>" +
      "</div>";
    gate.hidden = false;
    document.body.classList.add("auth-gate-open");
    document.documentElement.classList.remove("auth-boot");
    if (isProtectedPage() && !state.isAuthenticated) {
      document.documentElement.classList.add("auth-page-locked");
    } else {
      document.documentElement.classList.remove("auth-page-locked");
    }
  }

  function hideGate() {
    var gate = document.getElementById("authGate");
    if (gate) gate.hidden = true;
    document.documentElement.classList.remove("auth-boot", "auth-page-locked");
    if (document.body) document.body.classList.remove("auth-gate-open");
  }

  function makeNavLink(label, href, className) {
    var link = document.createElement("a");
    link.className = className || "auth-nav__link";
    link.href = href;
    link.textContent = label;
    return link;
  }

  function injectNav() {
    if (!document.body) return;
    var header = document.querySelector(".nav-glass, .hub-nav__inner, .sort-nav__inner, .account-nav");
    if (header && header.hasAttribute("data-no-auth-nav")) return;
    if (!header || header.querySelector(".auth-nav")) {
      updateNav();
      return;
    }
    var nav = document.createElement("div");
    nav.className = "auth-nav";
    nav.setAttribute("aria-label", "وضعیت حساب کاربری");
    header.classList.add("has-auth-nav");
    var rightControls = header.querySelector(".hub-points, .sort-quota");
    if (rightControls && rightControls.parentNode === header) {
      var actions = document.createElement("div");
      actions.className = "auth-header-actions";
      header.insertBefore(actions, rightControls);
      actions.appendChild(rightControls);
      actions.appendChild(nav);
    } else {
      header.appendChild(nav);
    }
    updateNav();
  }

  function updateNav() {
    var nav = document.querySelector(".auth-nav");
    if (!nav) return;
    var state = getState();
    var isStaff = state.account && (state.account.role === "full" || state.account.role === "house");
    var menu = document.querySelector(".nav-glass .nav-links, .account-nav__links");
    document.querySelectorAll("[data-staff-admin]").forEach(function (link) { link.remove(); });
    nav.textContent = "";
    if (state.isLoggedIn && state.account) {
      var user = document.createElement("span");
      user.className = "auth-nav__user";
      user.textContent = state.account.username;
      user.title = state.account.email;
      nav.appendChild(user);
      if (isStaff && !menu) {
        var compactAdminLink = makeNavLink("پنل مدیریت", siteUrl("admin.html"), "auth-nav__link auth-nav__link--admin");
        compactAdminLink.setAttribute("data-staff-admin", "");
        nav.appendChild(compactAdminLink);
      }
      var logoutButton = document.createElement("button");
      logoutButton.type = "button";
      logoutButton.className = "auth-nav__button";
      logoutButton.setAttribute("data-auth-logout", "");
      logoutButton.textContent = "خروج";
      nav.appendChild(logoutButton);
    } else {
      nav.appendChild(makeNavLink("ورود", accountUrl("login")));
      nav.appendChild(makeNavLink("ثبت‌نام", accountUrl("register")));
    }
    if (isStaff && menu && !menu.querySelector('a[href$="admin.html"]')) {
      var adminLink = makeNavLink("پنل مدیریت", siteUrl("admin.html"), "auth-nav__admin");
      adminLink.setAttribute("data-staff-admin", "");
      menu.appendChild(adminLink);
    }
  }

  function refresh() {
    syncTheme();
    if (!document.body) return;
    injectNav();
    if (isProtectedPage()) {
      if (!cached.loaded) return; // Wait for /auth/me before showing gate or unlocking
      if (canAccessProtected()) hideGate();
      else showGate({ dismissible: false });
      return;
    }
    var gate = document.getElementById("authGate");
    if (gate && !gate.hidden) {
      if (canAccessProtected()) hideGate();
      else showGate({
        dismissible: gate.dataset.dismissible === "true",
        next: gate.dataset.next || "",
      });
    }
  }

  function isRestrictedHref(href) {
    if (!href) return false;
    try {
      var target = new URL(href, window.location.href);
      if (target.origin !== window.location.origin) return false;
      var file = fileFromPath(target.pathname);
      if (PROTECTED_FILES[file] || /(^|\/)hub\//.test(target.pathname)) return true;
      if ((file === "index.html" || file === "") && RESTRICTED_HOME_HASHES[target.hash]) return true;
    } catch (error) { /* ignore */ }
    return false;
  }

  function handleDocumentClick(event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var logoutButton = target.closest("[data-auth-logout]");
    if (logoutButton) {
      event.preventDefault();
      event.stopPropagation();
      logout().finally(function () {
        if (isProtectedPage() || /account\.html$/.test(window.location.pathname)) {
          window.location.href = siteUrl("index.html");
        } else {
          refresh();
        }
      });
      return;
    }
    var closeButton = target.closest("[data-auth-close]");
    if (closeButton) {
      event.preventDefault();
      event.stopPropagation();
      var restrictedLocation = isRestrictedHref(window.location.href);
      hideGate();
      if (restrictedLocation) window.location.href = siteUrl("index.html");
      return;
    }
    var link = target.closest("a[href]");
    if (!link || canAccessProtected() || !isRestrictedHref(link.href)) return;
    event.preventDefault();
    event.stopPropagation();
    showGate({ dismissible: !isProtectedPage(), next: link.href });
  }

  function checkPublicLocation() {
    if (cached.loaded && !isProtectedPage() && !canAccessProtected() && isRestrictedHref(window.location.href)) {
      showGate({ dismissible: true, next: window.location.href });
    }
  }

  function syncTheme() {
    var root = document.documentElement;
    if (!root) return;
    var want = cached.hasHouse ? cached.house : "";
    var current = root.getAttribute("data-house") || "";
    if (current === want) return;
    if (want) root.setAttribute("data-house", want);
    else root.removeAttribute("data-house");
  }

  function watchTheme() {
    if (typeof MutationObserver === "undefined" || !document.documentElement) return;
    var observer = new MutationObserver(function () { syncTheme(); });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-house"] });
  }

  function init() {
    syncTheme();
    injectNav();
    ready().then(function () {
      document.documentElement.classList.remove("auth-boot");
      refresh();
      checkPublicLocation();
    });
  }

  document.addEventListener("click", handleDocumentClick, true);
  window.addEventListener("pageshow", function () {
    syncFromServer();
  });
  window.addEventListener("hashchange", checkPublicLocation);

  if (isProtectedPage() || isRestrictedHref(window.location.href)) {
    document.documentElement.classList.add("auth-boot");
  }
  window.__hogwartsAuthActive = true;
  syncTheme();
  watchTheme();

  window.HogwartsAuth = {
    KEYS: {
      house: HOUSE_KEY,
      profile: PROFILE_KEY,
      takenUsernames: TAKEN_KEY,
    },
    ready: ready,
    syncFromServer: syncFromServer,
    getState: getState,
    getCurrentAccount: function () { return cached.account; },
    isLoggedIn: function () { return cached.isLoggedIn; },
    canAccessProtected: canAccessProtected,
    isProtectedPage: isProtectedPage,
    validateUsername: validateUsername,
    validatePassword: validatePassword,
    validateEmail: validateEmail,
    register: register,
    login: login,
    logout: logout,
    updateAccountDetails: updateAccountDetails,
    updateProfile: updateProfile,
    onHouseChanged: onHouseChanged,
    getPostAuthUrl: getPostAuthUrl,
    safeNext: safeNext,
    accountUrl: accountUrl,
    testUrl: testUrl,
    siteUrl: siteUrl,
    showGate: showGate,
    refresh: refresh,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
