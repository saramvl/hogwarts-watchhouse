/*
 * api.js — Shared HTTP/WebSocket client for Hogwarts Watchhouse backend.
 * Works both when the frontend is served by Express (same-origin) and when
 * served separately during local development (e.g. Live Server on :5500).
 */
(function () {
  "use strict";

  if (window.HogwartsAPI) return;

  var DEVICE_KEY = "hogwartsSortingDevice";
  var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  function detectBase() {
    if (window.HOGWARTS_API_BASE) {
      return String(window.HOGWARTS_API_BASE).replace(/\/+$/, "");
    }
    try {
      var meta = document.querySelector('meta[name="hogwarts-api-base"]');
      if (meta && meta.content) return meta.content.trim().replace(/\/+$/, "");
    } catch (error) { /* ignore */ }
    var loc = window.location;
    if (loc.protocol === "file:") return "http://127.0.0.1:4000";
    if (loc.port === "4000") return loc.origin;
    if (loc.hostname === "localhost" || loc.hostname === "127.0.0.1") {
      return loc.protocol + "//" + loc.hostname + ":4000";
    }
    return loc.origin;
  }

  var API_ORIGIN = detectBase();
  var API_BASE = API_ORIGIN + "/api/v1";

  function getDeviceId() {
    try {
      var id = window.localStorage.getItem(DEVICE_KEY) || "";
      if (id && /^[A-Z0-9]{4,24}$/.test(id)) return id;
      var bytes = new Uint8Array(8);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(bytes);
      } else {
        for (var i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
      }
      id = Array.prototype.map.call(bytes, function (b) {
        return ALPHABET[b % ALPHABET.length];
      }).join("");
      window.localStorage.setItem(DEVICE_KEY, id);
      return id;
    } catch (error) {
      return "WEBDEV01";
    }
  }

  function showOfflineBanner(visible) {
    if (!document.body) return;
    var el = document.getElementById("hwOfflineBanner");
    if (!visible) {
      if (el) el.hidden = true;
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.id = "hwOfflineBanner";
      el.setAttribute("role", "status");
      el.style.cssText = [
        "position:fixed",
        "inset-inline:12px",
        "bottom:12px",
        "z-index:9999",
        "max-width:460px",
        "margin-inline:auto",
        "padding:10px 14px",
        "border-radius:12px",
        "border:1px solid rgba(255,140,120,0.45)",
        "background:rgba(16,20,34,0.95)",
        "color:#f4e6d2",
        "font:500 13px/1.6 Vazirmatn,system-ui,sans-serif",
        "display:flex",
        "align-items:center",
        "justify-content:space-between",
        "gap:10px",
        "box-shadow:0 12px 32px rgba(0,0,0,0.45)",
      ].join(";");
      el.innerHTML =
        '<span>ارتباط با سرور برقرار نشد. مطمئن شو بک‌اند روشن است.</span>' +
        '<button type="button" style="border:1px solid rgba(232,202,130,0.4);background:rgba(232,202,130,0.12);color:#fff0b5;border-radius:8px;padding:4px 10px;cursor:pointer;font:inherit">تلاش مجدد</button>';
      el.querySelector("button").addEventListener("click", function () {
        el.hidden = true;
        window.location.reload();
      });
      document.body.appendChild(el);
    }
    el.hidden = false;
  }

  function request(path, options) {
    options = options || {};
    var method = (options.method || "GET").toUpperCase();
    var headers = Object.assign(
      { "X-Device-Id": getDeviceId() },
      options.headers || {}
    );
    var body = options.body;
    if (body !== undefined && body !== null && typeof body !== "string") {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    var url = /^https?:\/\//i.test(path) ? path : API_BASE + (path.charAt(0) === "/" ? path : "/" + path);

    return fetch(url, {
      method: method,
      credentials: "include",
      headers: headers,
      body: method === "GET" || method === "HEAD" ? undefined : body,
      signal: options.signal,
    }).then(function (res) {
      showOfflineBanner(false);
      return res.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (error) { data = null; }
        }
        if (!res.ok) {
          var err = new Error((data && data.message) || "خطا در ارتباط با سرور.");
          err.status = res.status;
          err.data = data;
          err.field = data && data.field;
          err.code = data && data.code;
          throw err;
        }
        return data || { ok: true };
      });
    }).catch(function (err) {
      if (err && typeof err.status === "number") throw err;
      showOfflineBanner(true);
      var netErr = new Error("ارتباط با سرور برقرار نشد.");
      netErr.status = 0;
      netErr.offline = true;
      throw netErr;
    });
  }

  function wsUrl() {
    var origin = API_ORIGIN.replace(/^http/i, "ws");
    return origin + "/ws";
  }

  window.HogwartsAPI = {
    origin: API_ORIGIN,
    baseUrl: API_BASE,
    getDeviceId: getDeviceId,
    request: request,
    get: function (path, opts) { return request(path, Object.assign({}, opts, { method: "GET" })); },
    post: function (path, body, opts) { return request(path, Object.assign({}, opts, { method: "POST", body: body })); },
    put: function (path, body, opts) { return request(path, Object.assign({}, opts, { method: "PUT", body: body })); },
    patch: function (path, body, opts) { return request(path, Object.assign({}, opts, { method: "PATCH", body: body })); },
    del: function (path, opts) { return request(path, Object.assign({}, opts, { method: "DELETE" })); },
    wsUrl: wsUrl,
    showOfflineBanner: showOfflineBanner,
  };
})();
