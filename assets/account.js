/* account.html — login and registration forms for the shared auth prototype. */
(function () {
  "use strict";

  var auth = window.HogwartsAuth;
  if (!auth) return;

  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(window.location.search);
  var next = auth.safeNext(params.get("next"));
  var mode = params.get("mode") === "register" ? "register" : "login";
  var redirectTimer = null;

  function setError(id, message) {
    var element = $(id);
    if (!element) return;
    element.textContent = message || "";
    element.hidden = !message;
  }

  function setStatus(id, message, success) {
    var element = $(id);
    if (!element) return;
    element.textContent = message || "";
    element.classList.toggle("is-success", Boolean(success));
  }

  function clearErrors(prefix) {
    ["Username", "Password", "PasswordConfirm", "Email"].forEach(function (part) {
      setError(prefix + part + "Error", "");
    });
  }

  function setMode(nextMode, updateUrl) {
    mode = nextMode === "register" ? "register" : "login";
    var isLogin = mode === "login";
    $("loginPanel").hidden = !isLogin;
    $("registerPanel").hidden = isLogin;
    $("loginTab").classList.toggle("is-active", isLogin);
    $("registerTab").classList.toggle("is-active", !isLogin);
    $("loginTab").setAttribute("aria-selected", String(isLogin));
    $("registerTab").setAttribute("aria-selected", String(!isLogin));
    $("accountTitle").textContent = isLogin ? "ورود به هاگوارتز" : "ساختن حساب هاگوارتز";
    $("accountIntro").textContent = isLogin
      ? "با نام کاربری و رمز عبورت وارد شو تا همهٔ بخش‌های سایت برایت باز شود."
      : "نام کاربری، رمز عبور و ایمیل بازیابی را کامل کن تا دسترسی کامل سایت برایت باز شود.";
    if (updateUrl) {
      var url = new URL(window.location.href);
      url.searchParams.set("mode", mode);
      if (next) url.searchParams.set("next", next);
      else url.searchParams.delete("next");
      window.history.replaceState({}, "", url.href);
    }
    clearErrors(mode === "login" ? "login" : "register");
    setStatus(mode === "login" ? "loginStatus" : "registerStatus", "");
  }

  function renderHouseNote(state) {
    var note = $("accountHouseNote");
    note.textContent = "";
    note.hidden = false;
    if (state.isAuthenticated) {
      note.hidden = true;
      return;
    }
    if (!state.hasHouse) {
      note.appendChild(document.createTextNode("گروهت هنوز ثبت نشده است. می‌توانی حساب بسازی، ولی برای باز شدن سایت ابتدا "));
      var link = document.createElement("a");
      link.href = auth.testUrl(next);
      link.textContent = "آزمون گروه‌بندی";
      note.appendChild(link);
      note.appendChild(document.createTextNode(" را انجام بده."));
    } else {
      note.textContent = "گروه تو ثبت شده است؛ با تکمیل اطلاعات حساب، دسترسی کامل فعال می‌شود.";
    }
  }

  function renderSession(state) {
    var loggedIn = state.isLoggedIn && state.account;
    $("accountTabs").hidden = Boolean(loggedIn);
    $("loginPanel").hidden = Boolean(loggedIn) || mode !== "login";
    $("registerPanel").hidden = Boolean(loggedIn) || mode !== "register";
    $("accountSession").hidden = !loggedIn;
    if (!loggedIn) return;

    var account = state.account;
    var isStaff = account.role === "full" || account.role === "house";
    $("accountSessionName").textContent = "خوش آمدی، " + account.username;
    $("accountSessionText").textContent = !state.hasHouse
      ? "حساب تو فعال است، اما برای باز شدن کامل سایت هنوز باید گروهت را با آزمون انتخاب کنی."
      : isStaff
        ? "حساب " + account.username + " فعال است و می‌توانی از پنل مدیریت با دسترسی اختصاص‌یافته استفاده کنی."
        : "حساب " + account.username + " فعال است و همهٔ بخش‌های سایت برایت باز است.";
    $("accountContinue").href = !state.hasHouse
      ? auth.testUrl(next)
      : isStaff
        ? auth.siteUrl("admin.html")
        : auth.siteUrl("my-house.html");
    $("accountContinue").textContent = !state.hasHouse
      ? "رفتن به آزمون گروه‌بندی"
      : isStaff
        ? "ورود به پنل مدیریت"
        : "ادامه و ورود به گروه من";
  }

  function render() {
    var state = auth.getState();
    renderHouseNote(state);
    renderSession(state);
  }

  function prefill() {
    var profile = {};
    try { profile = JSON.parse(window.localStorage.getItem(auth.KEYS.profile) || "{}") || {}; } catch (error) { profile = {}; }
    if (profile.username && !$("registerUsername").value) $("registerUsername").value = profile.username;
    if (profile.email && !$("registerEmail").value) $("registerEmail").value = profile.email;
    if (profile.username && !$("loginUsername").value) $("loginUsername").value = profile.username;
  }

  function goAfterAuth() {
    if (redirectTimer) return;
    redirectTimer = window.setTimeout(function () {
      window.location.assign(auth.getPostAuthUrl(next));
    }, 250);
  }

  $("loginTab").addEventListener("click", function () { setMode("login", true); });
  $("registerTab").addEventListener("click", function () { setMode("register", true); });

  ["loginUsername", "loginPassword", "registerUsername", "registerPassword", "registerPasswordConfirm", "registerEmail"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      var prefix = id.indexOf("login") === 0 ? "login" : "register";
      var part = id.replace(/^(login|register)/, "");
      setError(prefix + part + "Error", "");
      setStatus(prefix + "Status", "");
    });
  });

  $("loginForm").addEventListener("submit", function (event) {
    event.preventDefault();
    clearErrors("login");
    setStatus("loginStatus", "");
    var username = $("loginUsername").value.trim().replace(/^@/, "");
    var password = $("loginPassword").value;
    var valid = true;
    var usernameError = auth.validateUsername(username, true);
    if (usernameError) {
      setError("loginUsernameError", usernameError);
      valid = false;
    }
    if (!password) {
      setError("loginPasswordError", "رمز عبور را وارد کن.");
      valid = false;
    }
    if (!valid) return;
    $("loginSubmit").disabled = true;
    $("loginSubmit").textContent = "در حال بررسی…";
    auth.login({ username: username, password: password }).then(function (result) {
      $("loginSubmit").disabled = false;
      $("loginSubmit").textContent = "ورود و باز کردن سایت";
      if (!result.ok) {
        setStatus("loginStatus", result.message || "ورود انجام نشد.");
        return;
      }
      setStatus("loginStatus", "ورود موفق بود؛ در حال انتقال…", true);
      goAfterAuth();
    }).catch(function () {
      $("loginSubmit").disabled = false;
      $("loginSubmit").textContent = "ورود و باز کردن سایت";
      setStatus("loginStatus", "ورود انجام نشد؛ دوباره تلاش کن.");
    });
  });

  $("registerForm").addEventListener("submit", function (event) {
    event.preventDefault();
    clearErrors("register");
    setStatus("registerStatus", "");
    var username = $("registerUsername").value.trim();
    var password = $("registerPassword").value;
    var confirmation = $("registerPasswordConfirm").value;
    var email = $("registerEmail").value.trim();
    var valid = true;
    var usernameError = auth.validateUsername(username);
    var passwordError = auth.validatePassword(password);
    var emailError = auth.validateEmail(email);
    if (usernameError) {
      setError("registerUsernameError", usernameError);
      valid = false;
    }
    if (passwordError) {
      setError("registerPasswordError", passwordError);
      valid = false;
    }
    if (confirmation !== password) {
      setError("registerPasswordConfirmError", "تکرار رمز عبور با رمز اول یکی نیست.");
      valid = false;
    }
    if (emailError) {
      setError("registerEmailError", emailError);
      valid = false;
    }
    if (!valid) return;
    $("registerSubmit").disabled = true;
    $("registerSubmit").textContent = "در حال ساختن حساب…";
    auth.register({ username: username, password: password, email: email }).then(function (result) {
      $("registerSubmit").disabled = false;
      $("registerSubmit").textContent = "ساختن حساب و ادامه";
      if (!result.ok) {
        if (result.field === "username") setError("registerUsernameError", result.message);
        else if (result.field === "email") setError("registerEmailError", result.message);
        else setStatus("registerStatus", result.message || "ثبت‌نام انجام نشد.");
        return;
      }
      setStatus("registerStatus", "حساب ساخته شد؛ در حال انتقال…", true);
      goAfterAuth();
    }).catch(function () {
      $("registerSubmit").disabled = false;
      $("registerSubmit").textContent = "ساختن حساب و ادامه";
      setStatus("registerStatus", "ثبت‌نام انجام نشد؛ دوباره تلاش کن.");
    });
  });

  window.addEventListener("hogwarts:auth-changed", render);
  prefill();
  setMode(mode, false);
  render();
})();
