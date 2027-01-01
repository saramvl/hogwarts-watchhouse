/*
 * auth.js — shared, dependency-free access control for the static site.
 *
 * The repository is deployed as static files, so this module provides a local
 * account/session prototype. It never stores a plaintext password. A real
 * multi-device deployment still needs server-side authentication and a real
 * password store; client-side guards are not a substitute for that backend.
 */
(function () {
  "use strict";

  if (window.HogwartsAuth) return;

  var script = document.currentScript;
  var BASE = script && script.src ? new URL("../", script.src).href : new URL("./", window.location.href).href;
  var HOUSE_KEY = "hogwartsMyHouse";
  var PROFILE_KEY = "hogwartsUserProfile";
  var TAKEN_KEY = "hogwartsTakenUsernames";
  var HUB_STATE_KEY = "hogwartsHubState_v1";
  var ACCOUNTS_KEY = "hogwartsAuthAccounts_v1";
  var SESSION_KEY = "hogwartsAuthSession_v1";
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
  var STAFF_ACCOUNT_VERSION = 2;

  /* Staff accounts are seeded with one-way password hashes, never plaintext
     passwords. The hashes use the same PBKDF2/legacy verifiers below. */
  var ADMIN_ACCOUNT_SEEDS = [
    {
      username: "SeverusSnape",
      email: "severus.snape@watchhouse.local",
      passwordSalt: "da4b1800b219e3e5d3d0f17f1ee5e927",
      passwordHash: "pbkdf2$d5482d2b19e3e25b146c29978fa35d172d2979e458c96e80d70d0c3f9f8fc4d1",
      passwordFallback: "legacy$dff0bc8a:52",
      house: "slytherin",
      role: "house",
      adminHouse: "slytherin",
    },
    {
      username: "AlbusPercivalWulfricBrianDumbledore",
      email: "albus.dumbledore@watchhouse.local",
      passwordSalt: "eb16a35ffe68fa23345df3326e9fec6d",
      passwordHash: "pbkdf2$f860c75ce497613b90d2298f92a7c5d0bb2e5b642a38da7ff59aa2ca89dd9c89",
      passwordFallback: "legacy$6a4892ba:52",
      house: "gryffindor",
      role: "full",
      adminHouse: "gryffindor",
    },
    {
      username: "MinervaMcGonagall",
      email: "minerva.mcgonagall@watchhouse.local",
      passwordSalt: "afbd1db9058450bd620a992d124e69b7",
      passwordHash: "pbkdf2$072abfa464590e95dd1198fd3b969722818e6785339b4f623051e0205bbf578b",
      passwordFallback: "legacy$4faab5d7:49",
      house: "gryffindor",
      role: "house",
      adminHouse: "gryffindor",
    },
    {
      username: "FiliusFlitwick",
      email: "filius.flitwick@watchhouse.local",
      passwordSalt: "6eb743e416186f237e5606bdce1e0948",
      passwordHash: "pbkdf2$bdfa8ad90fee324d32664cfba5c273e278373cb7c9a0b45f8aad0029defdd8e6",
      passwordFallback: "legacy$5ba7fd8d:55",
      house: "ravenclaw",
      role: "house",
      adminHouse: "ravenclaw",
    },
    {
      username: "PomonaSprout",
      email: "pomona.sprout@watchhouse.local",
      passwordSalt: "6864aa1d20c45d28bb1d62a186cc70a5",
      passwordHash: "pbkdf2$6b0b45224d21969f25104c8714ce4cf5925e3f1a64d7b39a056cfb6951c2cbbe",
      passwordFallback: "legacy$53da46de:48",
      house: "hufflepuff",
      role: "house",
      adminHouse: "hufflepuff",
    },
  ];

  function readJSON(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      var value = JSON.parse(raw);
      return value === null || value === undefined ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function removeKey(key) {
    try { window.localStorage.removeItem(key); } catch (error) { /* نادیده */ }
  }

  function readString(key) {
    try { return window.localStorage.getItem(key) || ""; } catch (error) { return ""; }
  }

  function writeString(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function isHouse(value) {
    return HOUSE_IDS.indexOf(value) !== -1;
  }

  function getHouse() {
    var house = readString(HOUSE_KEY);
    return isHouse(house) ? house : "";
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

  function validAccount(account) {
    var staffAccount = account && (account.adminSeed || account.role === "full" || account.role === "house");
    return Boolean(
      account &&
      typeof account === "object" &&
      !validateUsername(account.username, staffAccount) &&
      !validateEmail(account.email) &&
      typeof account.passwordHash === "string" &&
      account.passwordHash &&
      typeof account.passwordSalt === "string" &&
      account.passwordSalt
    );
  }

  function ensureAdminAccounts() {
    var list = readJSON(ACCOUNTS_KEY, []);
    if (!Array.isArray(list)) list = [];
    var changed = false;
    ADMIN_ACCOUNT_SEEDS.forEach(function (seed) {
      var index = list.findIndex(function (account) {
        return account && String(account.username || "").toLowerCase() === seed.username.toLowerCase();
      });
      if (index === -1) {
        list.push(Object.assign({}, seed, {
          profile: Object.assign({ username: seed.username, email: seed.email, name: seed.username }, seed.profile || {}),
          createdAt: "2026-01-01T00:00:00.000Z",
          adminSeed: true,
          staffVersion: STAFF_ACCOUNT_VERSION,
        }));
        changed = true;
        return;
      }
      var account = list[index];
      var repaired = Object.assign({}, account, {
        house: seed.house,
        role: seed.role,
        adminHouse: seed.adminHouse,
        staffVersion: STAFF_ACCOUNT_VERSION,
      });
      /* Keep the saved credentials, session and profile, but make staff
         permissions canonical on every load (including older saved records). */
      if (JSON.stringify(repaired) !== JSON.stringify(account)) {
        list[index] = repaired;
        changed = true;
      }
    });
    if (changed) writeJSON(ACCOUNTS_KEY, list);
  }

  /* One-time purge of the old local user database.
     Bump USER_DB_GEN to wipe every ordinary account, session, house choice and
     profile on each browser's next visit, so everyone signs up/tests again.
     Staff accounts keep only their username, e-mail and password credentials. */
  var USER_DB_GEN = "2027-01-01-purge-1";
  var USER_DB_GEN_KEY = "hogwartsUserDbGen";
  var STAFF_KEEP_FIELDS = [
    "username", "email", "passwordHash", "passwordSalt", "passwordFallback",
    "role", "house", "adminHouse", "adminSeed", "staffVersion", "createdAt",
  ];
  var USER_DATA_KEYS = [
    SESSION_KEY, PROFILE_KEY, TAKEN_KEY, HUB_STATE_KEY, HOUSE_KEY,
    "hogwartsMyHouseChangesLeft", "hogwartsMyHousePhoto", "hogwartsNotebookPages",
    "hogwartsFatLadyPlayed", "hogwartsSortingAttempts", "hogwartsSortingUnlocks",
    "hogwartsSortingResult",
  ];

  function purgeUserDatabase() {
    try {
      if (readString(USER_DB_GEN_KEY) === USER_DB_GEN) return;
      var list = readJSON(ACCOUNTS_KEY, []);
      var staffKept = (Array.isArray(list) ? list : []).filter(function (account) {
        return account && ADMIN_ACCOUNT_SEEDS.some(function (seed) {
          return seed.username.toLowerCase() === String(account.username || "").toLowerCase();
        });
      }).map(function (account) {
        var kept = {};
        STAFF_KEEP_FIELDS.forEach(function (field) {
          if (account[field] !== undefined) kept[field] = account[field];
        });
        return kept;
      });
      /* Staff records are re-created from the seeds by ensureAdminAccounts() if missing. */
      writeJSON(ACCOUNTS_KEY, staffKept);
      USER_DATA_KEYS.forEach(removeKey);
      writeString(USER_DB_GEN_KEY, USER_DB_GEN);
    } catch (error) { /* ذخیره‌سازی محلی در دسترس نیست */ }
  }

  purgeUserDatabase();

  /* Migrate staff records before the first getState/readAccounts call. */
  ensureAdminAccounts();

  function readAccounts() {
    var list = readJSON(ACCOUNTS_KEY, []);
    if (!Array.isArray(list)) return [];
    return list.filter(validAccount);
  }

  function writeAccounts(list) {
    return writeJSON(ACCOUNTS_KEY, list);
  }

  function findAccount(username) {
    var target = String(username || "").trim().replace(/^@/, "").toLowerCase();
    if (!target) return null;
    return readAccounts().find(function (account) {
      return String(account.username).toLowerCase() === target;
    }) || null;
  }

  function publicAccount(account) {
    if (!account) return null;
    return {
      username: account.username,
      email: account.email,
      house: isHouse(account.house) ? account.house : "",
      role: account.role === "full" || account.role === "house" ? account.role : "",
      adminHouse: isHouse(account.adminHouse) ? account.adminHouse : "",
      profile: cleanProfile(account.profile && typeof account.profile === "object" ? account.profile : {}),
      createdAt: account.createdAt || "",
    };
  }

  function readProfile() {
    var profile = readJSON(PROFILE_KEY, {});
    return profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
  }

  function cleanProfile(profile) {
    var clean = Object.assign({}, profile || {});
    /* Never carry credentials into the general profile object. */
    delete clean.password;
    delete clean.passwordHash;
    delete clean.passwordSalt;
    delete clean.passwordFallback;
    delete clean.sessionToken;
    delete clean.token;
    return clean;
  }

  function writeProfile(profile) {
    return writeJSON(PROFILE_KEY, cleanProfile(profile));
  }

  function readSession() {
    var session = readJSON(SESSION_KEY, null);
    if (!session || typeof session !== "object" || !session.username) return null;
    return session;
  }

  function getSessionAccount() {
    var session = readSession();
    if (!session) return null;
    var account = findAccount(session.username);
    if (!account || !session.token || !account.sessionToken || session.token !== account.sessionToken) {
      removeKey(SESSION_KEY);
      return null;
    }
    return account;
  }

  function setSession(account) {
    var token = account.sessionToken;
    if (!token) {
      token = randomToken();
      account.sessionToken = token;
      var list = readAccounts();
      var index = list.findIndex(function (item) {
        return item.username.toLowerCase() === account.username.toLowerCase();
      });
      if (index === -1) list.push(account);
      else list[index] = account;
      if (!writeAccounts(list)) return false;
    }
    return writeJSON(SESSION_KEY, {
      username: account.username,
      token: token,
      signedInAt: new Date().toISOString(),
    });
  }

  function getState() {
    var house = getHouse();
    var accounts = readAccounts();
    var account = getSessionAccount();
    if (account && (account.role === "full" || account.role === "house")) {
      var staffHouse = isHouse(account.adminHouse) ? account.adminHouse : (isHouse(account.house) ? account.house : "");
      if (staffHouse && staffHouse !== house) {
        setHouse(staffHouse);
        house = staffHouse;
      }
    }
    var hasHouse = isHouse(house);
    var hasAccounts = accounts.length > 0;
    var isLoggedIn = Boolean(account);
    var isAuthenticated = Boolean(account && hasHouse);
    var status = "authenticated";
    if (!hasHouse) status = "sorting";
    else if (!hasAccounts) status = "register";
    else if (!isLoggedIn) status = "login";
    return {
      status: status,
      house: house,
      hasHouse: hasHouse,
      hasAccounts: hasAccounts,
      account: publicAccount(account),
      isLoggedIn: isLoggedIn,
      isAuthenticated: isAuthenticated,
      needsSorting: !hasHouse,
      needsRegistration: hasHouse && !hasAccounts,
      needsLogin: hasHouse && hasAccounts && !isLoggedIn,
    };
  }

  function canAccessProtected() {
    return getState().isAuthenticated;
  }

  function safeNext(value) {
    if (!value || typeof value !== "string") return "";
    /* Absolute same-origin links are valid `next` targets. The URL/origin
       checks below reject external origins and unsupported schemes. */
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
    /* Staff accounts use the normal member site too; the admin panel is one nav link away. */
    return next || siteUrl("my-house.html");
  }

  function randomBytes(length) {
    var bytes = new Uint8Array(length);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return bytes;
  }

  function bytesToHex(bytes) {
    return Array.prototype.map.call(bytes, function (byte) {
      return byte.toString(16).padStart(2, "0");
    }).join("");
  }

  function randomSalt() {
    return bytesToHex(randomBytes(16));
  }

  function randomToken() {
    return bytesToHex(randomBytes(24));
  }

  /* A deterministic fallback keeps the prototype usable on non-secure static
     previews. PBKDF2 is used whenever Web Crypto is available. */
  function fallbackHash(value) {
    var text = String(value);
    var hash = 2166136261;
    for (var i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0") + ":" + text.length;
  }

  function hashPassword(password, salt) {
    var encoder = window.TextEncoder ? new window.TextEncoder() : null;
    if (encoder && window.crypto && window.crypto.subtle) {
      return window.crypto.subtle.importKey(
        "raw",
        encoder.encode(String(password)),
        "PBKDF2",
        false,
        ["deriveBits"]
      ).then(function (key) {
        return window.crypto.subtle.deriveBits({
          name: "PBKDF2",
          salt: encoder.encode(String(salt)),
          iterations: 100000,
          hash: "SHA-256",
        }, key, 256);
      }).then(function (bits) {
        return "pbkdf2$" + bytesToHex(new Uint8Array(bits));
      }).catch(function () {
        return "legacy$" + fallbackHash(String(salt) + ":" + String(password));
      });
    }
    return Promise.resolve("legacy$" + fallbackHash(String(salt) + ":" + String(password)));
  }

  function verifyPassword(account, password) {
    var legacyHash = "legacy$" + fallbackHash(String(account.passwordSalt) + ":" + String(password));
    var canUseCrypto = Boolean(window.TextEncoder && window.crypto && window.crypto.subtle);
    if (!canUseCrypto) {
      /* A secure-context PBKDF2 account can still be opened on an insecure
         static preview through its one-way fallback verifier. */
      return Promise.resolve(account.passwordFallback === legacyHash || account.passwordHash === legacyHash);
    }
    return hashPassword(password, account.passwordSalt).then(function (actual) {
      if (actual === account.passwordHash) return true;
      /* Some static previews expose Web Crypto but reject PBKDF2. In that
         case hashPassword returns the legacy verifier; accept the matching
         stored fallback instead of rejecting an otherwise valid password. */
      if (account.passwordFallback && account.passwordFallback === legacyHash) return true;
      /* An account created without Web Crypto remains usable after moving to
         a secure context. */
      return account.passwordHash.indexOf("legacy$") === 0 && account.passwordHash === legacyHash;
    });
  }

  function readTakenUsernames() {
    var list = readJSON(TAKEN_KEY, []);
    return Array.isArray(list) ? list.filter(function (item) {
      return typeof item === "string" && !validateUsername(item, true);
    }) : [];
  }

  function rememberUsername(username) {
    var list = readTakenUsernames();
    var exists = list.some(function (item) {
      return item.toLowerCase() === username.toLowerCase();
    });
    if (!exists) list.push(username);
    writeJSON(TAKEN_KEY, list);
  }

  function isUsernameUnavailable(username, ownUsername, allowOwnAccount) {
    var target = username.toLowerCase();
    var own = String(ownUsername || "").toLowerCase();
    var targetAccount = findAccount(username);
    if (targetAccount) {
      /* Registration must never treat an old profile as permission to take
         an already registered username. Profile editing may keep its own. */
      return !(allowOwnAccount && own && targetAccount.username.toLowerCase() === own);
    }
    /* A legacy profile can claim its own username when no account exists yet. */
    if (own && target === own) return false;
    return readTakenUsernames().some(function (item) {
      return item.toLowerCase() === target;
    });
  }

  function isEmailUnavailable(email, ownEmail, allowOwnAccount) {
    var target = email.trim().toLowerCase();
    var own = String(ownEmail || "").trim().toLowerCase();
    var targetAccount = readAccounts().find(function (account) {
      return account.email.trim().toLowerCase() === target;
    });
    if (!targetAccount) return false;
    if (!allowOwnAccount || !own) return true;
    var ownAccount = readAccounts().find(function (account) {
      return account.email.trim().toLowerCase() === own;
    });
    return !ownAccount || targetAccount.username.toLowerCase() !== ownAccount.username.toLowerCase();
  }

  function syncHubHouse(house) {
    if (!isHouse(house)) return;
    var hub = readJSON(HUB_STATE_KEY, null);
    if (!hub || typeof hub !== "object") return;
    if (hub.house !== house) {
      hub.house = house;
      if (hub.user && typeof hub.user === "object") hub.user.earnedPoints = 0;
      writeJSON(HUB_STATE_KEY, hub);
    }
  }

  function setHouse(house) {
    if (!isHouse(house)) return false;
    var saved = writeString(HOUSE_KEY, house);
    if (saved) syncHubHouse(house);
    return saved;
  }

  function notify() {
    try {
      window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: getState() }));
    } catch (error) { /* Older browsers can still use the storage event. */ }
    try { refresh(); } catch (error) { /* Storage/session changes still succeed. */ }
  }

  function register(details) {
    details = details || {};
    var username = String(details.username || "").trim();
    var password = String(details.password || "");
    var email = String(details.email || "").trim();
    var error = validateUsername(username) || validatePassword(password) || validateEmail(email);
    if (error) {
      return Promise.resolve({ ok: false, message: error });
    }
    if (isUsernameUnavailable(username, readProfile().username)) {
      return Promise.resolve({ ok: false, field: "username", message: "این نام کاربری قبلاً گرفته شده است." });
    }
    if (isEmailUnavailable(email)) {
      return Promise.resolve({ ok: false, field: "email", message: "این ایمیل قبلاً برای یک حساب استفاده شده است." });
    }

    var salt = randomSalt();
    return hashPassword(password, salt).then(function (passwordHash) {
      var list = readAccounts();
      /* Re-check after the async hash so two quick submissions cannot create
         duplicate usernames in the same browser. */
      if (isUsernameUnavailable(username, readProfile().username) || isEmailUnavailable(email)) {
        return { ok: false, message: "این اطلاعات قبلاً ثبت شده است؛ دوباره بررسی کن." };
      }
      var oldProfile = readProfile();
      var profile = cleanProfile(Object.assign({}, oldProfile, details.profile || {}, {
        username: username,
        email: email,
      }));
      var account = {
        username: username,
        email: email,
        passwordSalt: salt,
        passwordHash: passwordHash,
        passwordFallback: "legacy$" + fallbackHash(salt + ":" + password),
        house: getHouse(),
        profile: profile,
        createdAt: new Date().toISOString(),
      };
      list.push(account);
      if (!writeAccounts(list)) return { ok: false, message: "ذخیره‌سازی مرورگر در دسترس نیست؛ دوباره تلاش کن." };
      rememberUsername(username);
      writeProfile(profile);
      if (!setSession(account)) return { ok: false, message: "جلسهٔ ورود ذخیره نشد؛ تنظیمات مرورگر را بررسی کن." };
      notify();
      return { ok: true, account: publicAccount(account) };
    }).catch(function () {
      return { ok: false, message: "ثبت حساب انجام نشد؛ دوباره تلاش کن." };
    });
  }

  function login(details) {
    details = details || {};
    var username = String(details.username || "").trim();
    var password = String(details.password || "");
    if (!username || !password) {
      return Promise.resolve({ ok: false, message: "نام کاربری و رمز عبور را وارد کن." });
    }
    var account = findAccount(username);
    if (!account) {
      return Promise.resolve({ ok: false, message: "نام کاربری یا رمز عبور درست نیست." });
    }
    return verifyPassword(account, password).then(function (valid) {
      if (!valid) return { ok: false, message: "نام کاربری یا رمز عبور درست نیست." };
      var staffHouse = isHouse(account.adminHouse) ? account.adminHouse : (isHouse(account.house) ? account.house : "");
      var house = (account.role === "house" || account.role === "full") && staffHouse
        ? staffHouse
        : getHouse() || (isHouse(account.house) ? account.house : "");
      if (house) {
        setHouse(house);
        account.house = house;
      }
      var list = readAccounts();
      var index = list.findIndex(function (item) {
        return item.username.toLowerCase() === account.username.toLowerCase();
      });
      if (index !== -1) list[index] = account;
      if (!writeAccounts(list) || !setSession(account)) {
        return { ok: false, message: "ورود ذخیره نشد؛ ذخیره‌سازی مرورگر را بررسی کن." };
      }
      var profile = cleanProfile(Object.assign({}, readProfile(), account.profile || {}, {
        username: account.username,
        email: account.email,
      }));
      writeProfile(profile);
      notify();
      return { ok: true, account: publicAccount(account) };
    }).catch(function () {
      return { ok: false, message: "ورود انجام نشد؛ دوباره تلاش کن." };
    });
  }

  function logout() {
    removeKey(SESSION_KEY);
    notify();
    if (!isProtectedPage()) {
      var gate = document.getElementById ? document.getElementById("authGate") : null;
      if (gate && !gate.hidden) hideGate();
    }
  }

  function updateAccountDetails(details) {
    details = details || {};
    var sessionAccount = getSessionAccount();
    if (!sessionAccount) return { ok: false, message: "ابتدا وارد حساب خودت شو." };
    var username = String(details.username == null ? sessionAccount.username : details.username).trim();
    var email = String(details.email == null ? sessionAccount.email : details.email).trim();
    var error = validateUsername(username) || validateEmail(email);
    if (error) return { ok: false, message: error };
    if (isUsernameUnavailable(username, sessionAccount.username, true)) {
      return { ok: false, field: "username", message: "این نام کاربری قبلاً گرفته شده است." };
    }
    if (isEmailUnavailable(email, sessionAccount.email, true)) {
      return { ok: false, field: "email", message: "این ایمیل قبلاً استفاده شده است." };
    }
    var list = readAccounts();
    var account = list.find(function (item) {
      return item.username.toLowerCase() === sessionAccount.username.toLowerCase();
    });
    if (!account) return { ok: false, message: "حساب پیدا نشد." };
    var oldUsername = account.username;
    account.username = username;
    account.email = email;
    account.profile = cleanProfile(Object.assign({}, account.profile || {}, details.profile || {}, {
      username: username,
      email: email,
    }));
    if (!writeAccounts(list)) return { ok: false, message: "تغییرات ذخیره نشد." };
    writeProfile(Object.assign({}, readProfile(), account.profile, { username: username, email: email }));
    rememberUsername(username);
    if (oldUsername !== username) {
      /* The session stores the canonical username; updating it also keeps
         other open tabs synchronized through the storage event. */
      setSession(account);
    }
    notify();
    return { ok: true, profile: account.profile };
  }

  function updateProfile(patch) {
    var account = getSessionAccount();
    if (!account) return false;
    var profile = cleanProfile(Object.assign({}, readProfile(), patch || {}));
    /* Credential fields are changed only through updateAccountDetails. */
    profile.username = account.username;
    profile.email = account.email;
    account.profile = cleanProfile(Object.assign({}, account.profile || {}, profile, {
      username: account.username,
      email: account.email,
    }));
    var list = readAccounts();
    var index = list.findIndex(function (item) {
      return item.username.toLowerCase() === account.username.toLowerCase();
    });
    if (index === -1) return false;
    list[index] = account;
    if (!writeAccounts(list)) return false;
    writeProfile(profile);
    notify();
    return true;
  }

  function onHouseChanged() {
    var house = getHouse();
    if (!isHouse(house)) return;
    var account = getSessionAccount();
    if (account && (account.role === "full" || account.role === "house")) {
      var staffHouse = isHouse(account.adminHouse) ? account.adminHouse : (isHouse(account.house) ? account.house : "");
      if (staffHouse) {
        if (house !== staffHouse) setHouse(staffHouse);
        syncHubHouse(staffHouse);
        notify();
        return;
      }
    }
    var list = readAccounts();
    /* With one local account, a logged-out retake still updates that account;
       with several accounts the explicit login step chooses the account. */
    if (!account && list.length === 1) account = list[0];
    if (account) {
      account.house = house;
      var index = list.findIndex(function (item) {
        return item.username.toLowerCase() === account.username.toLowerCase();
      });
      if (index !== -1) list[index] = account;
      writeAccounts(list);
    }
    syncHubHouse(house);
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
    if (!state.hasHouse) {
      title = "برای ادامه، ابتدا گروهت را بشناس";
      text = state.hasAccounts
        ? "این بخش با گروه‌بندی و ورود هماهنگ است. ابتدا در آزمون کلاه گروه‌بندی شرکت کن؛ سپس با نام کاربری و رمز عبور خودت وارد شو."
        : "این بخش با گروه‌بندی و ورود هماهنگ است. ابتدا در آزمون کلاه گروه‌بندی شرکت کن؛ سپس نام کاربری، رمز عبور و ایمیل بازیابی را ثبت کن.";
    } else if (!state.hasAccounts) {
      title = "حساب تو هنوز کامل نشده است";
      text = "گروهت ثبت شده است. برای باز شدن کامل سایت، نام کاربری، رمز عبور و ایمیل بازیابی را در صفحهٔ ثبت‌نام کامل کن.";
    } else {
      title = "این بخش برای اعضای هاگوارتز است";
      text = "برای باز شدن این بخش با نام کاربری و رمز عبور خودت وارد شو؛ در صورت نیاز می‌توانی گروهت را با آزمون گروه‌بندی تغییر بدهی.";
    }
    var actions = [];
    if (!state.hasHouse) {
      actions.push(gateAction("رفتن به آزمون گروه‌بندی", testUrl(next)));
      actions.push(gateAction("ورود به حساب", accountUrl("login", next), true));
      actions.push(gateAction("ساختن حساب", accountUrl("register", next), true));
    } else if (!state.hasAccounts) {
      actions.push(gateAction("تکمیل ثبت‌نام", accountUrl("register", next)));
      actions.push(gateAction("آزمون مجدد گروه‌بندی", testUrl(next), true));
      actions.push(gateAction("ورود به حساب", accountUrl("login", next), true));
    } else {
      actions.push(gateAction("ورود به حساب", accountUrl("login", next)));
      actions.push(gateAction("ساختن حساب جدید", accountUrl("register", next), true));
      actions.push(gateAction("آزمون گروه‌بندی", testUrl(next), true));
    }
    var close = options.dismissible
      ? '<button type="button" class="auth-gate__close" data-auth-close aria-label="بستن پیام">×</button>'
      : "";
    var logout = state.isLoggedIn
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
        '<div class="auth-gate__actions">' + actions.join("") + logout + "</div>" +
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
    /* The staff panel header carries its own account controls. */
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
      /* Hub and sorting headers are three-column grids. Keep their original
         right-hand control and the auth controls in one grid cell. */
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
    } catch (error) { /* نادیده */ }
    return false;
  }

  function handleDocumentClick(event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var logoutButton = target.closest("[data-auth-logout]");
    if (logoutButton) {
      event.preventDefault();
      event.stopPropagation();
      logout();
      if (isProtectedPage() || /account\.html$/.test(window.location.pathname)) {
        window.location.href = siteUrl("index.html");
      } else {
        refresh();
      }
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
    if (!isProtectedPage() && !canAccessProtected() && isRestrictedHref(window.location.href)) {
      showGate({ dismissible: true, next: window.location.href });
    }
  }

  /* Theme rule: until the group is determined everything stays yellow (no data-house).
     Once the hat has assigned a house, that house colour is applied everywhere, and
     other scripts that try to change it are pulled back to the stored house. */
  function syncTheme() {
    var root = document.documentElement;
    if (!root) return;
    var state = getState();
    /* The group is known after the sorting hat; from then on the site uses that colour. */
    var want = state.hasHouse ? state.house : "";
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
    document.documentElement.classList.remove("auth-boot");
    syncTheme();
    injectNav();
    refresh();
    checkPublicLocation();
  }

  /* Install the capture listener before any page-specific click handlers. */
  document.addEventListener("click", handleDocumentClick, true);
  window.addEventListener("storage", function (event) {
    if (!event.key || [ACCOUNTS_KEY, SESSION_KEY, HOUSE_KEY, PROFILE_KEY].indexOf(event.key) !== -1) {
      refresh();
      try {
        window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: getState() }));
      } catch (error) { /* نادیده */ }
    }
  });
  window.addEventListener("pageshow", function () {
    refresh();
    checkPublicLocation();
  });
  window.addEventListener("hashchange", checkPublicLocation);
  var initialState = getState();
  var initialLockedPage = isProtectedPage() || isRestrictedHref(window.location.href);
  if (initialLockedPage && !initialState.isAuthenticated) {
    document.documentElement.classList.add("auth-boot");
  }
  window.__hogwartsAuthActive = true;
  syncTheme();
  watchTheme();

  window.HogwartsAuth = {
    KEYS: {
      accounts: ACCOUNTS_KEY,
      session: SESSION_KEY,
      house: HOUSE_KEY,
      profile: PROFILE_KEY,
      takenUsernames: TAKEN_KEY,
    },
    getState: getState,
    getCurrentAccount: function () { return publicAccount(getSessionAccount()); },
    isLoggedIn: function () { return Boolean(getSessionAccount()); },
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
