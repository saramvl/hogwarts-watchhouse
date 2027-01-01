/*
 * fat-lady.js — Shared Fat Lady wavy transition overlay helper.
 * Preserves exact timings and optional tap-to-skip across index.html and my-house.html.
 */
(function () {
  "use strict";

  function createController(options) {
    options = options || {};
    var overlay = document.getElementById(options.overlayId || "fatLady");
    var img = document.getElementById(options.imgId || "fatLadyImg");
    var displace = document.getElementById(options.displaceId || "fatLadyDisplace");
    if (!overlay || !img) return null;

    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var ENTER = Number(options.enterMs) || 3000;
    var HOLD = Number(options.holdMs) || 1000;
    var EXIT = Number(options.exitMs) || 2000;
    var TOTAL = ENTER + HOLD + EXIT;
    var playing = false;
    var rafId = null;
    var doneCallback = null;

    function easeInOut(t) {
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    }

    function applyFrame(elapsed) {
      var opacity, scale, blur, disp, wobble;
      if (elapsed < ENTER) {
        var p = easeInOut(elapsed / ENTER);
        opacity = p;
        scale = 1.08 - 0.08 * p;
        blur = 16 * (1 - p);
        disp = 26 - 21 * p;
        wobble = 1 - 0.6 * p;
      } else if (elapsed < ENTER + HOLD) {
        var holdP = (elapsed - ENTER) / HOLD;
        opacity = 1;
        scale = 1 + 0.015 * holdP;
        blur = 0;
        disp = 5 - 2 * holdP;
        wobble = 0.25;
      } else {
        var exitP = easeInOut((elapsed - ENTER - HOLD) / EXIT);
        opacity = 1 - exitP;
        scale = 1.015 + 0.06 * exitP;
        blur = 18 * exitP;
        disp = 3 + 27 * exitP;
        wobble = 0.4 + 0.6 * exitP;
      }
      var sway = Math.sin(elapsed / 420) * wobble;
      var tilt = Math.cos(elapsed / 560) * wobble;
      img.style.opacity = opacity.toFixed(3);
      img.style.transform =
        "scale(" + scale.toFixed(4) + ") rotate(" + (sway * 0.6).toFixed(3) + "deg) skewY(" + (tilt * 0.8).toFixed(3) + "deg)";
      img.style.filter = "blur(" + blur.toFixed(2) + "px) url(#fatLadyWaveFilter)";
      if (displace) displace.setAttribute("scale", disp.toFixed(1));
    }

    function cleanup() {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      img.style.opacity = "";
      img.style.transform = "";
      img.style.filter = "";
      if (displace) displace.setAttribute("scale", "0");
      overlay.classList.remove("is-playing");
      playing = false;
    }

    function skip() {
      if (!playing) return;
      var cb = doneCallback;
      doneCallback = null;
      cleanup();
      if (cb) cb();
    }

    function play(onDone) {
      if (reduced) {
        if (onDone) onDone();
        return false;
      }
      if (playing) return false;
      playing = true;
      doneCallback = onDone || null;
      overlay.classList.add("is-playing");
      if (img.decode) img.decode().catch(function () {});
      var start = performance.now();
      function frame(now) {
        var elapsed = now - start;
        if (elapsed >= TOTAL) {
          var cb = doneCallback;
          doneCallback = null;
          cleanup();
          if (cb) cb();
          return;
        }
        applyFrame(elapsed);
        rafId = requestAnimationFrame(frame);
      }
      rafId = requestAnimationFrame(frame);
      return true;
    }

    if (options.skippable) {
      overlay.addEventListener("pointerdown", skip);
    }

    return {
      play: play,
      skip: skip,
      isPlaying: function () { return playing; },
    };
  }

  window.HogwartsFatLady = { create: createController };
})();
