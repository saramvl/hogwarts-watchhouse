/*
 * house-reset.js — پاک‌سازی یک‌بارهٔ اطلاعات گروه‌بندی کاربران
 * با هر تغییر RESET_GEN، در اولین بازدید هر کاربر انتخاب گروه (و داده‌های وابسته) پاک می‌شود
 * تا دوباره گروه خود را انتخاب کند. این اسکریپت باید پیش از خواندن تم گروه در <head> اجرا شود.
 */
(function () {
  var RESET_GEN = "2026-12-31-1";
  var GEN_KEY = "hogwartsHouseResetGen";
  var HOUSE_KEYS = ["hogwartsMyHouse", "hogwartsMyHouseChangesLeft"];
  var HUB_STATE_KEY = "hogwartsHubState_v1";

  try {
    var storage = window.localStorage;
    if (storage.getItem(GEN_KEY) === RESET_GEN) return;

    HOUSE_KEYS.forEach(function (key) {
      storage.removeItem(key);
    });

    /* وضعیت داشبورد چالش‌ها: گروه و امتیاز گروهیِ کسب‌شده صفر می‌شود؛ گالیون، استریک، چت و طومارها می‌مانند */
    var raw = storage.getItem(HUB_STATE_KEY);
    if (raw) {
      try {
        var hub = JSON.parse(raw);
        if (hub && typeof hub === "object") {
          delete hub.house;
          if (hub.user && typeof hub.user === "object") hub.user.earnedPoints = 0;
          storage.setItem(HUB_STATE_KEY, JSON.stringify(hub));
        }
      } catch (error) {
        storage.removeItem(HUB_STATE_KEY);
      }
    }

    storage.setItem(GEN_KEY, RESET_GEN);
    try { window.sessionStorage.setItem("hogwartsHouseJustReset", "1"); } catch (error) { /* نادیده */ }
  } catch (error) {
    /* ذخیرهٔ محلی در دسترس نیست */
  }
})();
