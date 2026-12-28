// Shared primitives — rewritten per landing page brief (podcast production for B2B).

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
{ label: "שאלות", href: "#faq" }];


// SECTION 03 — three pillars
const PILLARS = [
{
  n: "01",
  title: "קשר אישי עמוק",
  body: "30–60 דקות שבהן הלקוח הפוטנציאלי שומע אותך מדבר, חושב, מתלבט, צוחק. הוא מתחיל להרגיש שהוא מכיר אותך. לא כספק, כבן אדם."
},
{
  n: "02",
  title: "ביסוס סמכות מקצועית",
  body: "כל פרק אתה מנתח, משתף ידע, מראיין.\nהלקוח כבר לא מחפש ״מי יעשה לי את זה״.\nהוא מחפש דווקא אותך."
},
{
  n: "03",
  title: "אמון שנבנה לאורך זמן",
  body: "עד שהלקוח מגיע לשיחת מכירה — הוא כבר ״מכיר אותך מהפודקאסט״, 90% מעבודת השכנוע כבר קרתה.\nהוא לא בא להתמקח — הוא בא להצטרף."
}];


// SECTION 04 — full stack services
const SERVICES = [
{
  n: "01",
  title: "אסטרטגיה ופורמט",
  body: "סט עם תאורה, סאונד מקצועי ומספר מצלמות, ואפילו מתאימים את התאורה לצבעי מותג שלך.\nאתה נכנס לאולפן — ויוצא עם תוכן שנראה כמו תוכנית טלוויזיה,",
  highlight: false
},
{
  n: "02",
  title: "עריכת פרקים מלאים",
  body: "סט עם תאורה, סאונד מקצועי ומספר מצלמות, ואפילו מתאימים את התאורה לצבעי מותג שלך.\nאתה נכנס לאולפן — ויוצא עם תוכן שנראה כמו תוכנית טלוויזיה,",
  highlight: false
},
{
  n: "03",
  title: "רילסים וסרטונים קצרים",
  body: "כל פרק הופך ל־10–15 רילסים לאינסטגרם, טיקטוק ולינקדאין.",
  highlight: false
},
{
  n: "04",
  title: "Thumbnails ליוטיוב",
  body: "Thumbnail טוב זה ההבדל בין פרק של 200 צפיות לפרק של 20,000. אנחנו מעצבים thumbnails שמזמינים הקלקה — בלי clickbait זול, עם סטייל ששומר על הרמה של המותג שלך.",
  highlight: false
}];


// SECTION 05 — process
const STEPS = [
{
  n: "01",
  title: "אסטרטגיה ופורמט",
  desc: "פגישה של שעתיים בה אנחנו יורדים לעומק של העסק שלך: מי הלקוח, מה הכאבים שלו, מה השאלות שהוא שואל בראש לפני שהוא מחליט לקנות, מה המיצוב שלך. מתוך זה בונים פורמט פודקאסט שעושה שני דברים יחד — מעניין לצפייה, ומייצר לידים."
},
{
  n: "02",
  title: "יום צילום מרוכז",
  desc: "יום אחד של צילום = 4–6 פרקים. שעות ספורות בחודש, ואתה עם תוכן לחצי שנה קדימה. בלי להקדיש את החיים, בלי לשבש את היומן."
},
{
  n: "03",
  title: "אסטרטגיה ופורמט",
  desc: "אנחנו לוקחים את החומר הגולמי ומחזירים לך פרקים מלאים, רילסים, thumbnails, קופי, לוח הפצה. אתה מאשר — אנחנו מעלים לכל המקומות. אתה ממשיך לעשות את מה שאתה טוב בו."
}];


// SECTION 06 — audience
const AUDIENCE = [
{
  bold: "יועצים, מאמנים ומומחי תוכן",
  rest: "שמוכרים שירותים יקרים ורוצים לבסס סמכות בלי להישמע כמו כל השאר."
},
{
  bold: "יועצים, מאמנים ומומחי תוכן",
  // was: עסקי B2B
  rest: "עם מחזור מכירות ארוך, שבו הלקוח חייב לסמוך עליך לפני שהוא חותם."
},
{
  bold: "יועצים, מאמנים ומומחי תוכן",
  // was: מנכ״לים ובעלי עסקים
  rest: "שרוצים לבנות מותג אישי שמושך אליהם לקוחות, עובדים ושותפים איכותיים."
},
{
  bold: "יועצים, מאמנים ומומחי תוכן",
  // was: מקצועות טכניים וחופשיים
  rest: "(רואי חשבון, עורכי דין, אדריכלים, אנשי טכנולוגיה) שמתקשים להסביר את הערך במודעה של 30 שניות."
}];


// SECTION 07 — why us
const WHY_US = [
{
  n: "01",
  title: "AI בכל שלב",
  body: "אנחנו אחת הסוכנויות הבודדות בארץ שמשלבת AI ברצינות בתהליך. Descript לתמלול, GPT ו־Claude לניתוח הפרקים, זיהוי רגעים ויראליים, ואופטימיזציה של כל יחידת תוכן. התוצאה: אנחנו מוציאים מכל פרק פי 3 ערך מסוכנות רגילה — באותו תקציב.",
  highlight: true
},
{
  n: "02",
  title: "חושבים כמו בעלי עסקים",
  body: "אנחנו לא מפיקים פרקים כדי שיהיו מגניבים. אנחנו מפיקים פרקים כדי שיביאו לך פגישות. ההבדל קריטי — הוא משפיע על איך בוחרים אורחים, איך בונים פורמט, איזה משפטים מנ״תחים לרילסים, ואיזה CTA חבוי בכל פרק.",
  highlight: false
},
{
  n: "03",
  title: "עובדים עם מעט לקוחות",
  body: "אנחנו לא ״מפעל תוכן״. אנחנו עובדים עם מספר מצומצם של עסקים בכל רגע נתון — כי פודקאסט טוב דורש שהמפיק באמת יכיר את העסק. זה אומר שיש מקום לפעמים, ולפעמים יש רשימת המתנה.",
  highlight: false
}];


// SECTION 09 — FAQ
const FAQ = [
{
  q: "איפה האולפן נמצא?",
  a: "בפתח תקווה, שחם 8 - צמוד למגדלי בסר CITY - נגיש מאוד בתחבורה ציבורית עם רכבת קלה ויש חניה סמוכה לשעתיים חינם."
},
{
  q: "מה קורה אם לא אהבתי את הפרק הראשון?",
  a: "ניפרד בחיוך :) חשוב לנו לוודא שאנחנו עובדים רק עם מי שהתחבר לתהליך ולתוצרים, אנחנו כאן לטווח ארוך עם הלקוחות שלנו."
},
{
  q: "כמה זמן זה ידרוש ממני בכל חודש?",
  a: "תלוי לגמרי בך, ברגע שהתחלנו תהליך המימוש תלוי בזמינות האולפן ובזמינות שלך, זה יכול להיות בין שעתיים לארבע שעות בחודש."
},
{
  q: "מה אם אין לי אורחים?",
  a: "יש כמה דרכים לפתור את זה, זה בעיקר תלוי באופן שבו אתה ניגש לזה ובאיך אתה מתקשר את זה לאורחים פוטנציאליים, יש לנו גם קהילה משלנו שאפשר לעשות חיבורים רלוונטיים ולמצוא אנשים לארח, נוכל לדבר על זה בפגישת האסטרטגיה אחרי פרק ההיכרות."
},
{
  q: "הפודקאסט הוא שלי או שלכם?",
  a: "שלך. במאה אחוז. הערוץ, השם, הקבצים הגולמיים והזכויות — הכל רשום עליך ונשאר אצלך גם אם נפסיק לעבוד יחד. אנחנו השותף שמפיק, לא הבעלים. אתה בונה נכס שלך — לא תלות בנו."
},
{
  q: "האם זה מתאים גם לעסק קטן / עצמאי?",
  a: "השאלה הנכונה היא לא גודל העסק אלא האסטרטגיה והחיבור שלך לפורמט של פודקאסט, אם האסטרטגיה טובה ומתאימה ויהיה לך חיבור לפורמט - זה בהחלט מתאים ושוב גם את זה נוכל לוודא בפגישת האסטרטגיה, אפשר גם להשאיר פרטים כדי לדבר טלפונית ולבחון את זה יחד."
},
{
  q: "האם זה מתאים אם יש לי כבר אולפן בבית/במשרד?",
  a: "כן לגמרי, אנחנו יכולים לעבוד גם מרחוק ללא צילומים ולתת מעטפת מלאה של עריכות גם אם כבר יש לכם אולפן משלכם."
}];


const PRIMITIVES_CLIENT_LOGOS = [
"יועץ עסקי", "יועץ עסקי", "משרד עו״ד", "חברת ייעוץ",
"Startup Nation", "פיננסים", "אדריכלות", "מנכ״ל Tech", "רואי חשבון"];


// The approval beside every form (Communications Law, section 30A: an ad in a message needs a
// written yes before it). The box starts empty and a lead is sent with or without it.
// A lead carries the words its visitor saw, so new words never change what was approved before.
const OFFERS_CONSENT =
  "אני רוצה לקבל מ-CUTS עדכונים, הצעות ופרסומות בוואטסאפ, ב-SMS ובמייל. אפשר להפסיק בכל רגע.";

// Simple form
function validateForm(values) {
  const errors = {};
  if (!values.name || values.name.trim().length < 2) errors.name = "צריך שם מלא";
  // Israeli mobile: exactly 10 digits starting with 05 (e.g. 050-123-4567).
  const phoneDigits = (values.phone || "").replace(/\D/g, "");
  if (!phoneDigits) errors.phone = "צריך מספר טלפון";
  else if (!phoneDigits.startsWith("05")) errors.phone = "המספר חייב להתחיל ב-05";
  else if (phoneDigits.length !== 10) errors.phone = "מספר טלפון חייב להיות 10 ספרות";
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
          // The site sends the same shape, so one key answers for both: raw.consent on the lead's row.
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
    values, setField, errors, touched, blur, submit, submitted, consent, setConsent, offers, setOffers,
  };
}

function scrollToId(id) {
  const el = document.querySelector(id);
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: "smooth" });
}

// iOS Safari cancels the synthesized click when the tapped button's DOM is
// replaced (by our content-override script / React) between touchstart and
// touchend — the "tap 3x fast" bug. touchend fires BEFORE that cancellation,
// so we run the action there and preventDefault to stop the (now redundant)
// ghost click. The move-guard skips taps that were actually scrolls, so a
// finger that lifts off a button after scrolling never fires it.
function tapHandlers(fn) {
  // Store the touch start point on the DOM node — NOT in a closure. Components
  // like Hero re-render on a timer (waveform tick), which would recreate the
  // closure mid-tap and reset the start point, making the move-guard misfire.
  // The DOM node survives re-renders, so the start point stays correct.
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

function Waveform({ count = 28, color }) {
  const bars = Array.from({ length: count });
  return (
    <div className="waveform" style={{ color }}>
      {bars.map((_, i) =>
      <span key={i} style={{
        height: `${20 + Math.abs(Math.sin(i * 0.9)) * 80}%`,
        animationDelay: `${i % 8 * 0.09}s`
      }} />
      )}
    </div>);

}

function LogoMarquee({ color = "currentColor", logos = PRIMITIVES_CLIENT_LOGOS }) {
  const set = [...logos, ...logos];
  return (
    <div className="marquee">
      <div className="marquee-track" style={{ color, gap: 16 }}>
        {set.map((l, i) =>
        <div key={i} style={{
          flexShrink: 0,
          display: "flex", alignItems: "center", justifyContent: "center",
          minWidth: 180, height: 76,
          padding: "0 28px",
          border: "1px dashed rgba(255,255,255,0.18)",
          borderRadius: 12,
          background: "rgba(255,255,255,0.015)",
          position: "relative"
        }}>
            {/* Placeholder corner mark */}
            <span aria-hidden="true" style={{
              position: "absolute", top: 6, right: 8,
              fontSize: 9, letterSpacing: "0.18em", fontWeight: 700,
              fontFamily: "ui-monospace, monospace",
              color: "rgba(255,213,0,0.5)"
            }}>LOGO</span>
            <span style={{
              fontFamily: "var(--font-display)",
              fontWeight: 800, fontSize: 22, opacity: 0.5,
              whiteSpace: "nowrap", letterSpacing: "-0.01em"
            }}>{l}</span>
          </div>
        )}
      </div>
    </div>);

}

// Sticky header
function TopNav({ variant, onCTAClick }) {
  const bg = "rgba(10,10,10,0.78)";
  return (
    <nav className="topnav" style={{
      position: "sticky", top: 0, zIndex: 30,
      backdropFilter: "blur(14px)",
      background: bg,
      borderBottom: "1px solid var(--line2)"
    }}>
      <div className="wrap topnav-row" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 72 }}>
        <a href="#" onClick={(e) => { if (window.__cutsLogoClick) { e.preventDefault(); window.__cutsLogoClick(); } }} style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src={LOGO_SRC} alt="Cuts" style={{ height: 34 }} />
        </a>
        <ul className="topnav-links" style={{ display: "flex", gap: 28, listStyle: "none", margin: 0, padding: 0, fontSize: 15, fontWeight: 500 }}>
          {NAV.map((n) =>
          <li key={n.href}>
              <a href={n.href} onClick={(e) => {e.preventDefault();scrollToId(n.href);}} style={{ opacity: 0.8 }}>
                {n.label}
              </a>
            </li>
          )}
        </ul>
        <button className="btn btn-primary topnav-cta" onClick={onCTAClick} {...tapHandlers(onCTAClick)} style={{ padding: "10px 18px", transform: "scale(1)", fontSize: "16px" }}>
          בוא נדבר ←
        </button>
      </div>
    </nav>);

}

function Footer() {
  return (
    <footer style={{ borderTop: "1px solid var(--line2)", padding: "40px 0 32px", marginTop: 40 }}>
      <div className="wrap" style={{
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        gap: 8, textAlign: "center"
      }}>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, opacity: 0.65, display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
          <a href="privacy.html" onClick={(e) => { e.preventDefault(); if (window.openLegal) window.openLegal("privacy"); }} style={{ color: "inherit", textDecoration: "none", cursor: "pointer" }}>מדיניות פרטיות</a>
          <span style={{ opacity: 0.4 }}>·</span>
          <a href="terms.html" onClick={(e) => { e.preventDefault(); if (window.openLegal) window.openLegal("terms"); }} style={{ color: "inherit", textDecoration: "none", cursor: "pointer" }}>תקנון האתר</a>
          <span style={{ opacity: 0.4 }}>·</span>
          <a href="https://portal.cuts.co.il/login" style={{ color: "inherit", textDecoration: "none" }}>כניסה ללקוחות</a>
        </span>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, opacity: 0.5 }}>
          © 2026 CUTS. כל הזכויות שמורות.
        </span>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, opacity: 0.5 }}>
          CUTS, עוסק מורשה 206158586 · שחם 8, פתח תקווה · 054-5511310 · office@cuts.co.il
        </span>
      </div>
    </footer>);

}

Object.assign(window, {
  LOGO_SRC, NAV, CLIENT_LOGOS: PRIMITIVES_CLIENT_LOGOS, PILLARS, SERVICES, STEPS, AUDIENCE, WHY_US, FAQ,
  validateForm, useForm, scrollToId,
  Waveform, LogoMarquee, TopNav, Footer
});