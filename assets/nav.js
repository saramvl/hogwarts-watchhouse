/*
 * nav.js — Shared glass navbar behavior (mobile menu toggle, scroll hide/show,
 * Escape/resize handling, and randomized crescent light animation).
 */
(function () {
  "use strict";

  function initNav() {
    var navGlass = document.querySelector("#nav-glass");
    var siteHeader = document.querySelector(".site-header");
    var menuToggle = document.querySelector(".menu-toggle");
    var menuLinks = document.querySelectorAll("#primary-nav a");
    if (!navGlass || !menuToggle) return;
    if (navGlass.dataset.navInitialized === "1") return;
    navGlass.dataset.navInitialized = "1";

    function closeMenu() {
      navGlass.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");
    }

    menuToggle.addEventListener("click", function () {
      var isOpen = navGlass.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
      if (isOpen && siteHeader) siteHeader.classList.remove("nav-hidden");
    });

    menuLinks.forEach(function (link) {
      link.addEventListener("click", closeMenu);
    });

    if (siteHeader) {
      var lastScrollY = window.scrollY;
      var scrollTicking = false;

      var updateNavbarVisibility = function () {
        var currentScrollY = window.scrollY;
        if (navGlass.classList.contains("is-open")) {
          siteHeader.classList.remove("nav-hidden");
        } else if (currentScrollY > lastScrollY + 5 && currentScrollY > 140) {
          siteHeader.classList.add("nav-hidden");
        } else if (currentScrollY < lastScrollY - 5 || currentScrollY <= 140) {
          siteHeader.classList.remove("nav-hidden");
        }
        lastScrollY = currentScrollY;
        scrollTicking = false;
      };

      window.addEventListener("scroll", function () {
        if (!scrollTicking) {
          window.requestAnimationFrame(updateNavbarVisibility);
          scrollTicking = true;
        }
      }, { passive: true });
    }

    var crescentLinks = document.querySelectorAll(".nav-links a.has-crescent");
    var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function playCrescentLight(link, force) {
      if (reducedMotion) return;
      if (link.classList.contains("crescent-go") && !force) return;
      link.classList.remove("crescent-go", "crescent-reverse");
      void link.offsetWidth;
      link.classList.toggle("crescent-reverse", Math.random() < 0.5);
      link.classList.add("crescent-go");
    }

    crescentLinks.forEach(function (link) {
      var lightPath = link.querySelector(".nav-crescent__light");
      if (lightPath) {
        lightPath.addEventListener("animationend", function () {
          link.classList.remove("crescent-go", "crescent-reverse");
        });
      }
      link.addEventListener("click", function () {
        playCrescentLight(link, true);
        crescentLinks.forEach(function (item) {
          item.classList.toggle("is-active", item === link);
        });
      });
      link.addEventListener("focus", function () { playCrescentLight(link, false); });
      if (finePointer) {
        link.addEventListener("mouseenter", function () { playCrescentLight(link, false); });
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMenu();
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 920) closeMenu();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initNav);
  else initNav();
})();
