/* password-toggle.js — accessible show/hide controls for password inputs. */
(function () {
  "use strict";

  var EYE_ICON = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">' +
    '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7"/>' +
    "</svg>";
  var EYE_OFF_ICON = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">' +
    '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="m4 4 16 16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
    "</svg>";

  function getInput(button) {
    var id = button.getAttribute("data-password-toggle");
    return id ? document.getElementById(id) : null;
  }

  function render(button) {
    var input = getInput(button);
    if (!input) return;
    var visible = input.type === "text";
    var label = visible ? "پنهان کردن رمز عبور" : "نمایش رمز عبور";
    button.innerHTML = visible ? EYE_OFF_ICON : EYE_ICON;
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.setAttribute("aria-pressed", visible ? "true" : "false");
    button.setAttribute("aria-controls", input.id);
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-password-toggle]"), render);
  }

  document.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var button = target.closest("[data-password-toggle]");
    if (!button) return;
    var input = getInput(button);
    if (!input) return;
    event.preventDefault();
    input.type = input.type === "password" ? "text" : "password";
    render(button);
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
