// What the whole page shares: where the visitor came from, the lead form's state, the main button,
// the bar and the footer.

const LOGO_SRC = (typeof window !== "undefined" && window.__resources && window.__resources.cutsLogo) || "assets/cuts-logo.png";

// Marketing attribution capture — runs on every load that carries params.
// Meta's URL templates expand {{campaign.name}}, {{ad.name}}, {{adset.name}}
// and {{site_source_name}} into the visitor's URL. We keep them in
// localStorage for a week, the same window Meta itself attributes a click in,
// so someone who clicks the ad on Sunday and leaves details on Tuesday still
// arrives carrying the ad that sent them. sessionStorage keeps a per-visit
// copy because the heatmap collector reports on the visit, not on the ad.
const ATTR_STORE_KEY = "cuts_attribution";
const ATTR_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ATTR_KEYS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
  "fbclid", "gclid", "ttclid",
];

// Accessing localStorage throws outright in some privacy modes, so even the
// lookup has to be guarded — not just the read.
function attributionStore(kind) {
  if (typeof window === "undefined") return null;
  try { return window[kind] || null; } catch (_) { return null; }
}

function readAttribution(store) {
  try {
    const raw = store && store.getItem(ATTR_STORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

function attributionAgeMs(data) {
  const t = data && data.landed_at ? Date.parse(data.landed_at) : NaN;
  return Number.isNaN(t) ? Infinity : Date.now() - t;
}

(function captureAttribution() {
  if (typeof window === "undefined") return;
  try {
    const params = new URLSearchParams(window.location.search);
    if (!ATTR_KEYS.some((k) => params.has(k))) return;
    const incoming = {};
    for (const k of ATTR_KEYS) {
      const v = params.get(k);
      if (v) incoming[k] = v;
    }
    incoming.landed_at = new Date().toISOString();
    incoming.referrer = document.referrer || "";

    // Last campaign click wins. A later visit that names no campaign — an
    // organic Facebook post carries fbclid and nothing else — must not erase
    // an ad that is still inside the attribution window.
    const stored = readAttribution(attributionStore("localStorage"));
    const keepStored = !!(stored && stored.utm_campaign && !incoming.utm_campaign &&
      attributionAgeMs(stored) < ATTR_MAX_AGE_MS);

    if (!keepStored) {
      const ls = attributionStore("localStorage");
      try { if (ls) ls.setItem(ATTR_STORE_KEY, JSON.stringify(incoming)); } catch (_) {}
    }
    // The collector describes this visit, so it always takes the fresh params.
    const ss = attributionStore("sessionStorage");
    try { if (ss) ss.setItem(ATTR_STORE_KEY, JSON.stringify(incoming)); } catch (_) {}
  } catch (_) {}
})();

// A/B variant is decided by the URL path: /a /b /c /d (root "/" = the "a"
// control). Each variant loads its own live-overrides file so the same deploy
// serves four independently-edited pages. No randomness — the URL is the truth.
const AB_VARIANTS = ["a", "b", "c", "d"];
// The main domain (root "/" and any non-variant path) renders this variant.
const DEFAULT_VARIANT = "c";

function getVariant() {
  if (typeof window === "undefined") return DEFAULT_VARIANT;
  const m = window.location.pathname.match(/^\/([abcd])(?:\/|$)/);
  return m ? m[1] : DEFAULT_VARIANT;
}

function variantOverridePath(v) {
  return v === "a" ? "live-overrides.json" : `live-overrides-${v}.json`;
}

if (typeof window !== "undefined") {
  window.__cutsGetVariant = getVariant;
  window.__cutsVariantPath = variantOverridePath;
}

// Read whatever we captured. localStorage carries the ad across visits within
// the attribution window; sessionStorage is the fallback when persistent
// storage is blocked, and covers this visit only.
function getAttribution() {
  if (typeof window === "undefined") return null;
  const stored = readAttribution(attributionStore("localStorage"));
  if (stored && attributionAgeMs(stored) < ATTR_MAX_AGE_MS) return stored;
  return readAttribution(attributionStore("sessionStorage"));
}

// ── Never-lose-a-lead safety net ────────────────────────────────────────────
// A lead can fail to reach the server (network drop / crash). We stamp each
// submission with a client_id, and if the send fails we stash the payload in
// localStorage and re-post it on the next page load. The server lets one send of a
// client_id make the lead, so a replay never makes a second one.
const PENDING_LEADS_KEY = "cuts_pending_leads";

function newClientId() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (_) {}
  return "c-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
}
function readPendingLeads() {
  try { return JSON.parse(localStorage.getItem(PENDING_LEADS_KEY) || "[]"); } catch (_) { return []; }
}
function writePendingLeads(arr) {
  try { localStorage.setItem(PENDING_LEADS_KEY, JSON.stringify(arr)); } catch (_) {}
}
function savePendingLead(payload) {
  const arr = readPendingLeads();
  if (!arr.some((p) => p && p.client_id === payload.client_id)) {
    arr.push(payload);
    writePendingLeads(arr.slice(-20));
  }
}
async function drainPendingLeads() {
  for (const lead of readPendingLeads()) {
    try {
      const r = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lead),
      });
      // Only a confirmed lead leaves the queue: the form may have added to it meanwhile.
      if (r.ok) writePendingLeads(readPendingLeads().filter((p) => p.client_id !== lead.client_id));
    } catch (_) {
      // Offline: it stays for the next page load.
    }
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("load", () => { drainPendingLeads(); });
}

// Map utm_source to a human-readable platform name (Hebrew where it makes sense).
function platformFromAttribution(attr) {
  const s = String((attr && attr.utm_source) || "").toLowerCase();
  if (!s) return attr && attr.fbclid ? "Facebook" : "אורגני";
  if (s.includes("ig") || s.includes("instagram")) return "Instagram";
  if (s.includes("fb") || s.includes("facebook")) return "Facebook";
  if (s.includes("tiktok") || s === "tt") return "TikTok";
  if (s.includes("youtube") || s === "yt") return "YouTube";
  if (s.includes("google")) return "Google";
  if (s.includes("linkedin")) return "LinkedIn";
  return s;
}

const NAV = [
  { label: "איך זה עובד", href: "#how" },
  { label: "למה אנחנו", href: "#why" },
  { label: "תוצאות", href: "#results" },
  { label: "שאלות", href: "#faq" },
];

// The approval beside every form (Communications Law, section 30A: an ad in a message needs a
// written yes before it). The box starts empty and a lead is sent with or without it.
// A lead carries the words its visitor saw, so new words never change what was approved before.
const OFFERS_CONSENT =
  "אני רוצה לקבל מ-CUTS עדכונים, הצעות ופרסומות בוואטסאפ, ב-SMS ובמייל. אפשר להפסיק בכל רגע.";

// A phone fills in its own number as +972, and the check below asks for one that starts with 05.
function phoneDigits(typed) {
  return typed.replace(/\D/g, "").replace(/^(00)?9720?/, "0").slice(0, 10);
}

function validateForm(values) {
  const errors = {};
  if (!values.name || values.name.trim().length < 2) errors.name = "צריך שם מלא";
  // Israeli mobile: exactly 10 digits starting with 05 (e.g. 050-123-4567).
  const digits = phoneDigits(values.phone || "");
  if (!digits) errors.phone = "צריך מספר טלפון";
  else if (!digits.startsWith("05")) errors.phone = "המספר חייב להתחיל ב-05";
  else if (digits.length !== 10) errors.phone = "מספר טלפון חייב להיות 10 ספרות";
  if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = "אימייל לא תקין";
  return errors;
}

function useForm() {
  const [values, setValues] = React.useState({ name: "", phone: "", email: "" });
  const [errors, setErrors] = React.useState({});
  const [submitted, setSubmitted] = React.useState(false);
  const [touched, setTouched] = React.useState({});
  const [consent, setConsentState] = React.useState(false);
  const [offers, setOffers] = React.useState(false);
  // Synchronous re-entry guard. The submit button is type="submit" AND carries
  // tapHandlers(submit), so a single tap can fire submit several times in the
  // same tick — and nothing here throttled it, so each fire created its own
  // lead + WhatsApp. A ref (not state) blocks repeats synchronously, before any
  // re-render. Never reset: a successful submit redirects to the thank-you page.
  const sendingRef = React.useRef(false);

  const setField = (k, v) => {
    setValues((prev) => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors((prev) => {const n = { ...prev };delete n[k];return n;});
  };
  const blur = (k) => setTouched((prev) => ({ ...prev, [k]: true }));

  const setConsent = (v) => {
    setConsentState(v);
    if (v && errors.consent) setErrors((prev) => {const n = { ...prev };delete n.consent;return n;});
  };

  const submit = (e) => {
    e.preventDefault();
    if (sendingRef.current) return; // a send is already in flight — ignore repeat fires
    const errs = validateForm(values);
    if (!consent) errs.consent = "יש לאשר את תקנון האתר כדי להמשיך";
    setErrors(errs);
    setTouched({ name: true, phone: true, email: true, consent: true });
    if (Object.keys(errs).length === 0) {
      sendingRef.current = true;
      setSubmitted(true);
      // No inline confirmation — redirect straight to the thank-you page below.
      // Fire-and-forget POST to our own Vercel Function — creates the Monday
      // item directly via the Monday GraphQL API. Replaced the Make webhook
      // (Make's column encoder kept rejecting the payload). `keepalive: true`
      // ensures the request completes after the redirect fires.
      const name = (values.name || "").trim();
      // The submission's own id travels to the thank-you page so the browser pixel
      // can fire the Lead event under the SAME id the server sends to the Conversions
      // API. Without a shared id Meta counts the lead twice.
      const clientId = newClientId();
      const goThankYou = () => {
        const query = "?cid=" + encodeURIComponent(clientId);
        try {
          window.location.assign("thank-you.html" + query);
        } catch (_) {
          window.location.href = "thank-you.html" + query;
        }
      };
      let payload = null;
      try {
        const attr = getAttribution();
        payload = {
          data: {
            full_name: name,
            phone_number: (values.phone || "").trim(),
            email: (values.email || "").trim(),
          },
          // Map captured Meta/UTM params to the Monday columns. Organic
          // visitors (no attribution) leave ad/adset/campaign empty — only
          // the platform column gets "אורגני" so the source is still clear.
          adName:       (attr && attr.utm_content)  || "",
          adsetName:    (attr && attr.utm_term)     || "",
          campaignName: (attr && attr.utm_campaign) || "",
          platform:     platformFromAttribution(attr),
          dateCreated:  new Date().toISOString(),
          source:       "cuts.co.il-landing",
          page_name:    "דף הנחיתה",
          page_url:     window.location.origin + window.location.pathname,
          ab_variant:   getVariant(),
          client_id:    clientId,
          // Full attribution snapshot for traceability / future analytics.
          attribution:  attr || null,
          // The studio site sends the same shape, so one key answers for both: raw.consent on the
          // lead's row.
          consent:      { offers, text: OFFERS_CONSENT, at: new Date().toISOString() },
        };
      } catch (_) {}

      // Tell the heatmap collector a lead happened — funnel's last stage.
      // Fire-and-forget: analytics must never affect the submit path.
      try { document.dispatchEvent(new CustomEvent("cuts:lead")); } catch (_) {}

      // Send, THEN redirect. Awaiting (with a short timeout so a slow network
      // can't block the redirect) avoids the double-send race and lets us stash
      // the lead for retry if it failed — so no lead is ever lost.
      (async () => {
        if (!payload) return goThankYou();
        try {
          const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 4000));
          const req = fetch("/api/lead", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            keepalive: true,
          }).catch(() => null);
          const r = await Promise.race([req, timeout]);
          if (!r || !r.ok) savePendingLead(payload);
        } catch (_) {
          savePendingLead(payload);
        }
        goThankYou();
      })();
    }
  };
  return {
    values, setField, errors, touched, blur, submit, submitted,
    consent, setConsent, offers, setOffers,
  };
}

// How it moves is said once, by scroll-behavior in styles.css, which listens to reduced motion.
function scrollToId(id) {
  const el = document.querySelector(id);
  if (el) el.scrollIntoView();
}

// The first form after the pressed button, and the page's last one when none follows. It goes by
// the button's place and not by the scroll, so a press that is answered twice lands once.
function scrollToNextForm(button) {
  const forms = [...document.querySelectorAll(".lead")];
  const next = forms.find((form) =>
    button.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING) || forms.pop();
  if (next) next.closest("section").scrollIntoView();
}
window.__cutsNextForm = scrollToNextForm;

// iOS Safari cancels the synthesized click when the tapped button's DOM is
// replaced (by our content-override script / React) between touchstart and
// touchend — the "tap 3x fast" bug. touchend fires BEFORE that cancellation,
// so we run the action there and preventDefault to stop the (now redundant)
// ghost click. The move-guard skips taps that were actually scrolls, so a
// finger that lifts off a button after scrolling never fires it.
function tapHandlers(fn) {
  // Store the touch start point on the DOM node — NOT in a closure. A component
  // drawn again mid-tap would recreate the closure and reset the start point,
  // making the move-guard misfire. The DOM node survives re-renders, so the
  // start point stays correct.
  return {
    onTouchStart: (e) => {
      const t = e.touches && e.touches[0];
      if (t) e.currentTarget.__tapStart = { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e) => {
      const start = e.currentTarget.__tapStart;
      const t = e.changedTouches && e.changedTouches[0];
      if (start && t && (Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10)) return;
      if (e.cancelable) e.preventDefault();
      fn(e);
    },
  };
}

// Outside a form it leads to the next one. interactions.js does the same for a press React missed.
function MainButton({ onPress, className, children }) {
  return (
    <button
      type="button"
      className={className ? `btn btn-primary ${className}` : "btn btn-primary"}
      onClick={onPress}
      {...tapHandlers(onPress)}>
      {children}
    </button>
  );
}

function TopNav({ onCTAClick }) {
  // Pressed five times the logo opens the editor's door (admin.jsx).
  const onLogo = (e) => {
    if (!window.__cutsLogoClick) return;
    e.preventDefault();
    window.__cutsLogoClick();
  };
  return (
    <nav className="bar" aria-label="ראשי">
      <div className="wrap bar__row">
        <a className="bar__logo" href="#" onClick={onLogo}>
          <img src={LOGO_SRC} alt="Cuts" width="132" height="34" />
        </a>
        <ul className="bar__links">
          {NAV.map(({ href, label }) =>
            <li key={href}>
              <a href={href} onClick={(e) => { e.preventDefault(); scrollToId(href); }}>{label}</a>
            </li>
          )}
        </ul>
        <MainButton className="bar__cta" onPress={onCTAClick}>בואו נדבר</MainButton>
      </div>
    </nav>
  );
}

// A link marked data-legal-open opens the text in a window over the page (legal.jsx).
function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <ul className="foot__links">
          <li><a href="privacy.html" data-legal-open="privacy">מדיניות פרטיות</a></li>
          <li><a href="terms.html" data-legal-open="terms">תקנון האתר</a></li>
          <li><a href="https://portal.cuts.co.il/login">כניסה ללקוחות</a></li>
        </ul>
        <p>© 2026 CUTS. כל הזכויות שמורות.</p>
        <p className="dotted">
          <span>CUTS, עוסק מורשה 206158586</span>
          <span>שחם 8, פתח תקווה</span>
          <span>054-5511310</span>
          <span>office@cuts.co.il</span>
        </p>
      </div>
    </footer>
  );
}
