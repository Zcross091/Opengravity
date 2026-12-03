/* Opengravity IDE — progressive enhancement only. The page is fully readable and
   navigable with this file absent or with JavaScript switched off. */
(function () {
  "use strict";

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var supported = "IntersectionObserver" in window;

  /* Reveal sections as they scroll into view. */
  if (!reduce && supported) {
    document.documentElement.classList.add("reveal-ready");

    var targets = document.querySelectorAll(".feature, .step, .node");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry, i) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var delay = Math.min(i * 45, 180);
        window.setTimeout(function () { el.classList.add("is-in"); }, delay);
        io.unobserve(el);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

    Array.prototype.forEach.call(targets, function (el) { io.observe(el); });
  }

  /* Mark the section you are reading in the top navigation. */
  var links = Array.prototype.slice.call(document.querySelectorAll(".links a[href^='#']"));
  var sections = links
    .map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); })
    .filter(Boolean);

  if (supported && sections.length) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var link = links.filter(function (a) {
          return a.getAttribute("href") === "#" + entry.target.id;
        })[0];
        if (!link) return;
        if (entry.isIntersecting) {
          links.forEach(function (a) { a.removeAttribute("aria-current"); });
          link.setAttribute("aria-current", "true");
        } else if (link.getAttribute("aria-current") === "true") {
          link.removeAttribute("aria-current");
        }
      });
    }, { rootMargin: "-20% 0px -70% 0px" });

    sections.forEach(function (s) { spy.observe(s); });
  }

  /* Open every FAQ answer when the section is printed or searched for. */
  if (window.location.hash === "#faq") {
    var all = document.querySelectorAll("#faq details");
    Array.prototype.forEach.call(all, function (d) { d.open = true; });
  }
})();
