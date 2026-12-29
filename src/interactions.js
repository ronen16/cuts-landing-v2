// Two things that must not depend on React: a press on a main button always reaches the form, and
// ?diag=1 prints on the page what a phone does with every press.

(function () {
  // --- Delegated CTA tap handler (iOS backup) ---
  // React's synthetic onClick may not fire reliably on iOS WKWebView when
  // the override system rewrites innerHTML of parent elements (disconnects
  // React fibers). This native delegated handler catches clicks on CTA
  // buttons that live OUTSIDE forms and scrolls to #cta directly.
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest(".btn-primary");
    if (!btn) return;
    // Form submit buttons are handled by native <form> submission — skip them.
    if (btn.closest("form")) return;
    var target = document.querySelector("#cta");
    if (target) target.scrollIntoView();
  }, false);

  // --- On-screen tap diagnostic (only with ?diag=1) ---
  // Captures the real iOS touch->click sequence and prints it on the page so we
  // can see WHY a tap doesn't register, without a desktop console.
  if (/[?&]diag=1/.test(location.search)) {
    var panel = document.createElement("div");
    Object.assign(panel.style, {
      position: "fixed", top: "0", left: "0", right: "0",
      maxHeight: "42vh", overflow: "auto", zIndex: "2147483647",
      background: "rgba(0,0,0,0.88)", color: "#fff", pointerEvents: "none",
      font: "11px/1.35 monospace", padding: "8px 10px", direction: "ltr",
      whiteSpace: "pre-wrap", borderBottom: "2px solid #FFDE1F",
    });
    document.body.appendChild(panel);
    var lines = [];
    function log(s, color) {
      lines.unshift("<div style='color:" + (color || "#9fe") + "'>" + s + "</div>");
      if (lines.length > 14) lines.pop();
      panel.innerHTML = lines.join("");
    }
    function desc(el) {
      if (!el) return "null";
      var c = (el.className && el.className.baseVal != null) ? el.className.baseVal : (el.className || "");
      return el.tagName.toLowerCase() + (c ? "." + String(c).trim().split(/\s+/).slice(0, 2).join(".") : "");
    }
    function nearestBtn(el) { return el && el.closest ? el.closest(".btn, .btn-primary, button") : null; }
    log("DIAG ready — tap a yellow button", "#FFDE1F");

    var pending = null;
    document.addEventListener("touchstart", function (e) {
      var t = e.touches[0]; if (!t) return;
      var startTarget = e.target;
      var atPoint = document.elementFromPoint(t.clientX, t.clientY);
      var btn = nearestBtn(startTarget) || nearestBtn(atPoint);
      if (!btn) return; // only care about taps on/near buttons
      var topEl = document.elementFromPoint(t.clientX, t.clientY);
      var overlay = topEl && !btn.contains(topEl) && topEl !== btn && !(btn.contains(topEl));
      pending = { t0: Date.now(), btn: btn, startY: window.scrollY, clicked: false,
        startHref: location.href,
        startDesc: desc(startTarget), topDesc: desc(topEl), overlay: overlay };
      log("TOUCH on " + desc(btn) + " | topEl=" + desc(topEl) +
          (overlay ? "  ⚠OVERLAY-INTERCEPT" : ""), overlay ? "#ff6" : "#9fe");
    }, { passive: true, capture: true });

    document.addEventListener("click", function (e) {
      var btn = nearestBtn(e.target);
      if (!btn) return;
      if (pending && pending.btn === btn) pending.clicked = true;
      var moved = window.scrollY - (pending ? pending.startY : window.scrollY);
      log("CLICK ✓ fired on " + desc(btn) + " (dt=" +
          (pending ? Date.now() - pending.t0 : "?") + "ms, scroll∆=" + moved + ")", "#7f7");
    }, true);

    // After each tap, report whether the ACTION happened. The app now acts on
    // touchend (React onTouchEnd) and preventDefault()s the click, so "no click"
    // is EXPECTED on success — judge by real effect (scroll moved / form submitted
    // / url changed), not by whether a click fired.
    document.addEventListener("touchend", function () {
      var p = pending; if (!p) return;
      var sameNode = p.btn.isConnected; // false => DOM was torn down mid-tap
      setTimeout(function () {
        var moved = window.scrollY - p.startY;
        var errs = document.querySelectorAll('[class*="err"]').length;
        var acted = p.clicked || Math.abs(moved) > 4 || errs > 0 ||
                    location.href !== p.startHref;
        log((acted ? "ACTED ✓" : "NO-OP ✗") + " on " + desc(p.btn) +
            " | btnStillInDOM=" + sameNode +
            " | scroll∆=" + moved +
            " | errs=" + errs +
            (p.overlay ? " | ⚠hadOverlay" : ""),
            acted ? "#7f7" : "#f88");
        if (pending === p) pending = null;
      }, 500);
    }, { passive: true, capture: true });

    // Universal tap tracker for NON-button controls (inputs, checkbox label,
    // links). These rely on native focus/click — which iOS cancels if the DOM
    // near the control is torn down mid-tap. A transient MutationObserver over
    // the tap window records exactly that, and we report whether focus landed.
    document.addEventListener("touchstart", function (e) {
      var t = e.touches[0]; if (!t) return;
      var el = document.elementFromPoint(t.clientX, t.clientY) || e.target;
      var ctl = el && el.closest ? el.closest("input, textarea, select, label, a[href]") : null;
      if (!ctl) return;
      if (ctl.closest(".btn, .btn-primary, button")) return; // buttons covered above
      var watch = ctl.closest("form, section, .wrap") || document.body;
      var muts = 0, tally = {}, ceDetail = "";
      var mo = new MutationObserver(function (recs) {
        for (var i = 0; i < recs.length; i++) {
          var r = recs[i];
          if (!watch.contains(r.target)) continue;
          muts++;
          var key = r.type === "attributes"
            ? ("attr:" + r.attributeName + " @" + desc(r.target))
            : r.type === "characterData"
              ? ("text @" + desc(r.target.parentNode))
              : ("child -" + r.removedNodes.length + "+" + r.addedNodes.length + " @" + desc(r.target));
          tally[key] = (tally[key] || 0) + 1;
          if (!ceDetail && r.type === "attributes" && r.attributeName === "contenteditable") {
            var now = r.target.getAttribute("contenteditable");
            ceDetail = "old=" + JSON.stringify(r.oldValue) + " new=" + JSON.stringify(now) +
              " id=" + (r.target.getAttribute("data-edit-id") || "?").slice(0, 8);
          }
        }
      });
      mo.observe(watch, { childList: true, subtree: true, characterData: true,
        attributes: true, attributeOldValue: true });
      var startActive = document.activeElement;
      var editMode = !!document.querySelector("#root [contenteditable='true']") ||
        document.body.classList.contains("admin-editing-text");
      log("TAP-CTL " + desc(ctl) + (editMode ? " [EDIT-MODE ON]" : ""), "#9cf");
      setTimeout(function () {
        mo.disconnect();
        var ae = document.activeElement;
        var focused = ae && ae !== document.body && ae !== startActive;
        var top = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; })[0];
        log((focused ? "FOCUS ✓" : "NO-FOCUS ✗") + " " + desc(ctl) +
            " | muts=" + muts + (top ? " TOP[" + tally[top] + "x " + top + "]" : "") +
            (ceDetail ? " | CE:" + ceDetail : ""),
            focused ? "#7f7" : "#f88");
      }, 700);
    }, { passive: true, capture: true });
  }
})();
