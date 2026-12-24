// Vercel Serverless Function — POST /api/lead
// Creates a lead in the portal CRM (through its API) for every lead submitted from the
// landing page form. Since 13/12/2026 there is no direct Monday path: without
// CRM_API_TOKEN the lead stays in landing_leads and the form gets a 500.

import { createHash, timingSafeEqual } from "node:crypto";
import { ADDRESSES } from "../lib/addresses.js";
import {
  buildPortalCreate,
  createPortalLead,
  leadPlace,
  portalEnabled,
  portalToken,
} from "../lib/portal-lead.js";

// ── Meta Conversions API ───────────────────────────────────────────────────────
// The browser pixel misses whatever an ad blocker or ITP eats, and it can only offer
// Meta a cookie. This server has the things that actually match a conversion back to
// the click: the fbclid the visitor arrived with, their IP and user agent, and the
// phone they just typed. Sent alongside the pixel and deduplicated by event_id, so
// Meta counts one lead, matched far better.
//
// Two switches, both off by default — deploying this file sends nothing:
//   META_CAPI_ENABLED=1  turns sending on
//   META_CAPI_TEST_CODE  routes events to Events Manager's Test Events tool
const GRAPH_URL = "https://graph.facebook.com/v23.0";

const sha256 = (value) => {
  const text = String(value || "").trim().toLowerCase();
  return text ? createHash("sha256").update(text).digest("hex") : "";
};

function metaEnabled() {
  return ["1", "true", "yes"].includes(String(process.env.META_CAPI_ENABLED || "").trim());
}

// Meta's click id cookie format. The visitor never had the cookie set for us (we
// never wrote one), so it is rebuilt from the fbclid we stored on the first landing.
function buildFbc(attribution) {
  const fbclid = (attribution && attribution.fbclid) || "";
  if (!fbclid) return "";
  const landed = Date.parse((attribution && attribution.landed_at) || "") || Date.now();
  return `fb.1.${landed}.${fbclid}`;
}

// Leads from the Cuts website arrive server-to-server through its own /api/lead,
// so the connecting IP and user agent are Vercel's. The website passes the
// visitor's real ones in x-cuts-* headers, trusted only with the shared key.
export function resolveClientContext(req, forwardKey = process.env.LEAD_FORWARD_KEY || "") {
  const h = req.headers || {};
  // Byte lengths, not string lengths: timingSafeEqual throws on a mismatch.
  const given = Buffer.from(String(h["x-cuts-forward-key"] || ""));
  const expected = Buffer.from(forwardKey);
  if (forwardKey && given.length === expected.length && timingSafeEqual(given, expected)) {
    return { ip: String(h["x-cuts-client-ip"] || ""), ua: String(h["x-cuts-client-ua"] || "") };
  }
  return { ip: String(h["x-forwarded-for"] || "").split(",")[0].trim(), ua: String(h["user-agent"] || "") };
}

// Source ("מקור הגעה"): a Meta-campaign click (fbclid / a facebook|instagram
// utm_source) reads "מטא"; a lead forwarded from the Cuts website reads "אתר";
// everything else is organic and reads "דף נחיתה".
export function resolveSource(body) {
  const attr = (body && body.attribution) || {};
  const utmSource = String(attr.utm_source || "").toLowerCase();
  const isMeta = !!(attr.fbclid || /facebook|fb|instagram|ig|meta/.test(utmSource));
  if (isMeta) return "מטא";
  if (body && body.site === "website") return "אתר";
  return "דף נחיתה";
}

// For a form that does not name its page: the address the browser says it sent from.
function sendingPage(req) {
  const { origin } = req.headers || {};
  return `${origin === ADDRESSES.ads ? origin : ADDRESSES.site}/`;
}

async function sendLeadToMeta({ body, phoneNorm, email, fullName, clientId, req }) {
  if (!metaEnabled()) return { sent: false, reason: "disabled" };
  const token = process.env.META_CAPI_TOKEN;
  const pixel = process.env.META_PIXEL_ID;
  if (!token || !pixel) return { sent: false, reason: "not-configured" };

  const attribution = body.attribution || {};
  const nameParts = String(fullName || "").split(/\s+/).filter(Boolean);
  const visitor = resolveClientContext(req);
  const userData = {
    ph: [sha256(phoneNorm)],
    country: [sha256("il")],
    client_ip_address: visitor.ip,
    client_user_agent: visitor.ua,
  };
  if (email) userData.em = [sha256(email)];
  if (nameParts.length) userData.fn = [sha256(nameParts[0])];
  if (nameParts.length > 1) userData.ln = [sha256(nameParts[nameParts.length - 1])];
  const fbc = buildFbc(attribution);
  if (fbc) userData.fbc = fbc;

  const event = {
    event_name: "Lead",
    event_time: Math.floor(Date.now() / 1000),
    action_source: "website",
    // The same id the browser pixel reports, so Meta collapses the pair into one.
    event_id: clientId,
    event_source_url: body.page_url || sendingPage(req),
    user_data: userData,
  };

  const payload = new URLSearchParams({
    data: JSON.stringify([event]),
    access_token: token,
  });
  const testCode = String(process.env.META_CAPI_TEST_CODE || "").trim();
  if (testCode) payload.set("test_event_code", testCode);

  try {
    const res = await fetch(`${GRAPH_URL}/${pixel}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: payload,
    });
    const out = await res.json();
    if (!res.ok) {
      // Never log the URL or token — only Meta's own message.
      console.error(`[lead] capi rejected: ${res.status} ${(out.error || {}).message || ""}`);
      return { sent: false, reason: `http-${res.status}` };
    }
    console.log(`[lead] capi accepted ${out.events_received} event(s)` +
      (testCode ? ` (test ${testCode})` : "") + (fbc ? " with fbc" : " without fbc"));
    return { sent: true, fbc: !!fbc };
  } catch (err) {
    console.error("[lead] capi exception:", (err && err.message) || err);
    return { sent: false, reason: "exception" };
  }
}

export function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D+/g, "");
  if (!digits) return "";
  if (digits.startsWith("972")) return digits;
  if (digits.startsWith("0")) return "972" + digits.slice(1);
  return digits;
}

// After the CRM lead is created, forward the lead to a Make scenario that
// handles WhatsApp greeting + Tavily search + Claude research.
// Make is better for that pipeline because (a) it's already wired with all the
// required service connections and (b) the message/research prompts are easy
// to edit in Make's UI without redeploying code.
//
// Best-effort — failures here don't change the 200 we return to the frontend,
// since the lead is already in the CRM and the Make scenario can be replayed
// from its DLQ if anything downstream errors.
const MAKE_WEBHOOK_URL = "https://hook.eu2.make.com/nljeo1gq5n7hk8q9vkgqamjjt12urc21";

async function forwardToMake(payload) {
  try {
    const res = await fetch(MAKE_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.error(`[lead] Make webhook failed: ${res.status}`);
      return { forwarded: false, status: res.status };
    }
    return { forwarded: true };
  } catch (err) {
    console.error("[lead] Make webhook exception:", err && err.message || err);
    return { forwarded: false, error: String(err && err.message || err) };
  }
}

// ── Durable lead store (Supabase) ──────────────────────────────────────────
// Every submission is upserted to Supabase BEFORE the CRM, so a CRM/Make
// failure can never lose it. Uses the REST API (no SDK — matches the raw-fetch
// pattern used for the CRM/Make). The service-role key is server-only and never
// reaches the client. If the env vars aren't set, all of this is skipped
// gracefully and the existing flow is unchanged.
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const LEADS_TABLE = "landing_leads";

function supabaseConfigured() {
  return !!(SUPABASE_URL && SUPABASE_KEY);
}
function supabaseHeaders(extra) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

// A failure in the log is its code: the words of one can quote the whole row, name and phone.
export const failureCode = (e) => e?.cause?.code || e?.name;

// One request on the leads table: its rows, or null when the store cannot answer.
export async function leadRows(query, init = {}) {
  if (!supabaseConfigured()) {
    console.error("[lead] store is not configured");
    return null;
  }
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${LEADS_TABLE}?${query}`, {
      ...init,
      headers: supabaseHeaders(init.headers),
    });
    if (!r.ok) {
      const refusal = await r.json().catch(() => null);
      console.error(`[lead] store refused: ${r.status} ${refusal?.code ?? ""}`);
      return null;
    }
    const rows = await r.json();
    return Array.isArray(rows) ? rows : [rows];
  } catch (e) {
    console.error("[lead] store exception:", failureCode(e));
    return null;
  }
}

// ── One send owns a lead ───────────────────────────────────────────────────
// The browser sends a lead again when its first answer is slow, so two sends of one lead can
// run at the same moment (12/12 and 21/12/2026: two opening videos to one person). The first
// send to store the row owns the lead; the database's unique client_id decides, whatever the
// timing. A later send may take a lead over only when the one before it failed, or died
// without a word, and again only one of them can.
const LANDED = new Set(["monday_ok", "make_ok", "dup_phone"]);
const CLAIM_DEAD_MS = 60000;
const CLAIMED_AT = encodeURIComponent("raw->>claimed_at");

// Stores the lead and says whose it is: "first" and "again" (after a failure) go on and make
// it, "landed" and "busy" (another send is at it) stop. "unknown" is a store that cannot
// answer: the lead goes on, and the portal's own key keeps it single.
export async function claimLead(row) {
  if (!supabaseConfigured()) return { state: "unknown", row: null };
  const claim = { ...row, raw: { ...row.raw, claimed_at: new Date().toISOString() } };
  const stored = await leadRows("on_conflict=client_id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify(claim),
  });
  if (!stored) return { state: "unknown", row: null };
  if (stored.length) return { state: "first", row: stored[0] };
  return takeOverLead(claim);
}

async function takeOverLead(claim) {
  const own = `client_id=eq.${encodeURIComponent(claim.client_id)}`;
  const [held] = (await leadRows(`${own}&limit=1`)) || [];
  if (!held) return { state: "unknown", row: null };
  if (held.monday_item_id || LANDED.has(held.status)) return { state: "landed", row: held };
  const claimedAt = (held.raw || {}).claimed_at;
  const heldForMs = Date.now() - Date.parse(claimedAt || held.created_at);
  if (held.status === "received" && heldForMs < CLAIM_DEAD_MS) return { state: "busy", row: held };
  // Only while the row is still as it was read: of two sends that both saw the failure, one wins.
  const same = claimedAt ? `eq.${encodeURIComponent(claimedAt)}` : "is.null";
  const taken = await leadRows(`${own}&status=eq.${encodeURIComponent(held.status)}&${CLAIMED_AT}=${same}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(claim),
  });
  if (!taken) return { state: "unknown", row: held };
  return taken.length ? { state: "again", row: taken[0] } : { state: "busy", row: held };
}

// Defense in depth against the customer being spammed. A correct submit creates
// exactly one lead, but if several still slip through (double-tap that survives
// across a reload, two devices, a client regression) we must not create a CRM
// item + fire a WhatsApp for each. Returns true when this phone already produced
// a CRM lead within the last `windowMs`, or reached Make from the interview page
// (api/interview-lead.js: Make makes that CRM lead, so its row says make_ok).
// Note: this can't catch a same-instant burst of different client ids (none of the
// racing rows has a monday_item_id yet) — the client-side re-entry guard handles that;
// this covers duplicates that arrive seconds apart. One lead sent twice is claimLead's.
export async function phoneRecentlyLanded(phoneNorm, clientId, windowMs = 120000) {
  if (!supabaseConfigured() || !phoneNorm) return false;
  const since = new Date(Date.now() - windowMs).toISOString();
  return (await recentLeadWhere(phoneNorm, clientId, since, "monday_item_id=not.is.null")) ||
    (await recentLeadWhere(phoneNorm, clientId, since, "status=eq.make_ok"));
}

async function recentLeadWhere(phoneNorm, clientId, since, condition) {
  try {
    const q = `${SUPABASE_URL}/rest/v1/${LEADS_TABLE}` +
      `?select=client_id&phone_normalized=eq.${encodeURIComponent(phoneNorm)}` +
      `&${condition}&created_at=gte.${encodeURIComponent(since)}` +
      `&client_id=neq.${encodeURIComponent(clientId)}&limit=1`;
    const r = await fetch(q, { headers: supabaseHeaders() });
    if (!r.ok) return false;
    const rows = await r.json();
    return Array.isArray(rows) && rows.length > 0;
  } catch (e) {
    console.error("[lead] phone-dedup exception:", (e && e.message) || e);
    return false;
  }
}

// Best-effort patch of a stored lead after the CRM responds.
export async function patchLead(clientId, patch) {
  if (!supabaseConfigured() || !clientId) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/${LEADS_TABLE}?client_id=eq.${encodeURIComponent(clientId)}`, {
      method: "PATCH",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify(patch),
    });
  } catch (e) {
    console.error("[lead] supabase patch exception:", (e && e.message) || e);
  }
}

function inJerusalem(moment) {
  // The CRM's date column (Monday's format) expects { date: "YYYY-MM-DD", time: "HH:MM:SS" }.
  // Vercel functions run in UTC; format explicitly in Asia/Jerusalem.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  }).formatToParts(moment);
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}:${g("second")}` };
}

// ── GET: recent leads with their delivery status, for triage ───────────────
// Answers "Ads Manager says N leads — did they all reach the CRM?" without
// Supabase credentials. Gated by the same view key as the heatmap dashboard;
// the data is Ronen's own leads.
const VIEW_KEY = process.env.HEATMAP_VIEW_KEY;
const VIEW_KEY_SHA256 = "67db196eab780f203604bc0f0c925d8117ef16bf29619850d2f1a0643638a348";

function viewKeyValid(key) {
  if (typeof key !== "string" || !key) return false;
  if (VIEW_KEY) return key === VIEW_KEY;
  return createHash("sha256").update(key).digest("hex") === VIEW_KEY_SHA256;
}

async function listRecentLeads(req, res) {
  if (!viewKeyValid((req.query || {}).key)) return res.status(403).json({ error: "forbidden" });
  if (!supabaseConfigured()) return res.status(503).json({ error: "storage not configured" });
  const days = Math.min(30, Math.max(1, parseInt((req.query || {}).days, 10) || 3));
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const q = `${SUPABASE_URL}/rest/v1/${LEADS_TABLE}` +
    `?select=created_at,full_name,phone_normalized,status,monday_item_id,ad_name,campaign_name,source` +
    `&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=100`;
  const r = await fetch(q, { headers: supabaseHeaders() });
  if (!r.ok) return res.status(502).json({ error: `query failed: ${r.status}` });
  return res.status(200).json({ since, leads: await r.json() });
}

export default async function handler(req, res) {
  if (req.method === "GET") return listRecentLeads(req, res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }

  const body = req.body || {};
  const data = body.data || {};
  const fullName = String(data.full_name || "").trim();
  const phoneRaw = String(data.phone_number || "").trim();

  if (!fullName || !phoneRaw) {
    return res.status(400).json({ error: "missing-required-fields" });
  }

  // Shared fields used by both the durable store and the CRM.
  const source = resolveSource(body);
  // Kept on the row as the portal gets it: it enters a lead that got stuck from its row, and the
  // same key with other words is refused.
  const platform = leadPlace(body, source);
  const phoneNorm = normalizePhone(phoneRaw);
  const adName       = String(body.adName       || "").trim();
  const adsetName    = String(body.adsetName    || "").trim();
  const campaignName = String(body.campaignName || "").trim();
  const clientId = String(body.client_id || "").trim() ||
    `srv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  // ── Durable save FIRST — before the CRM, so nothing downstream can lose it.
  const claim = await claimLead({
    client_id: clientId,
    full_name: fullName,
    phone: phoneRaw,
    phone_normalized: phoneNorm,
    email: String(data.email || "").trim() || null,
    platform,
    source,
    ad_name: adName || null,
    adset_name: adsetName || null,
    campaign_name: campaignName || null,
    ab_variant: String(body.ab_variant || "").trim() || null,
    attribution: body.attribution || null,
    raw: body,
    status: "received",
  });
  if (claim.state === "landed") {
    // (monday_item_id and "monday_ok" are kept names: the CRM item id, same numbering.)
    const itemId = claim.row.monday_item_id;
    return res.status(200).json({ ok: true, ...(itemId ? { item_id: itemId } : {}), deduped: true });
  }
  if (claim.state === "busy") {
    // Not an ok: the browser keeps its copy until the send that owns the lead has ended.
    res.setHeader("Retry-After", "30");
    return res.status(409).json({ error: "in-progress", saved: true });
  }
  const stored = claim.row;

  // Phone-window dedup: same number already landed a CRM lead moments ago —
  // this is a duplicate submission, not a new lead. Skip the CRM + Make so the
  // customer isn't added repeatedly and messaged repeatedly.
  if (await phoneRecentlyLanded(phoneNorm, clientId)) {
    console.log(`[lead] skipping duplicate ${clientId} (recent CRM lead exists)`);
    await patchLead(clientId, { status: "dup_phone" });
    return res.status(200).json({ ok: true, deduped: true, reason: "recent-phone" });
  }

  const lead = { body, data, fullName, phoneNorm, platform, source, adName, adsetName, campaignName, clientId, claim };
  if (!portalEnabled()) {
    console.error("[lead] CRM_API_TOKEN env var is not set");
    await patchLead(clientId, { status: "portal_not_configured" });
    return res.status(500).json({ error: "server-misconfigured", saved: !!stored });
  }
  return createThroughPortal(req, res, lead);
}


async function createThroughPortal(req, res, lead) {
  const { fullName, phoneNorm, platform, source, adName, adsetName, campaignName, clientId, claim } = lead;
  const stored = claim.row;
  try {
    const payload = buildPortalCreate({
      fullName,
      phoneNorm,
      platform,
      source,
      adName,
      adsetName,
      campaignName,
      // The moment the row was stored, not now: a retry has to repeat the portal's request word
      // for word, or its key is refused as one used for something else.
      now: inJerusalem(stored?.created_at ? new Date(stored.created_at) : new Date()),
    });
    const made = await createPortalLead(payload, clientId, { token: portalToken() });
    if (!made.ok) {
      console.error(`[lead] portal refused: ${made.status} ${made.error}`);
      await patchLead(clientId, { status: "portal_failed" });
      return res.status(502).json({ error: "portal-failed", detail: made.error, saved: !!stored });
    }
    const itemId = made.itemId ? String(made.itemId) : null;
    console.log(`[lead] portal ${made.pending ? "pending" : "created"} item ${itemId || "?"} for ${clientId}`);
    await patchLead(clientId, {
      ...(itemId ? { monday_item_id: itemId } : {}),
      status: made.pending ? "portal_pending" : "monday_ok",
    });
    // The portal had made it for an earlier send, which greeted it too, unless that send is known
    // to have failed.
    if (made.replayed && claim.state !== "again") {
      return res.status(200).json({ ok: true, item_id: itemId, deduped: true });
    }
    return finishLead(req, res, lead, itemId);
  } catch (err) {
    console.error("[lead] portal exception:", err?.message || err);
    await patchLead(clientId, { status: "portal_error" });
    return res.status(502).json({ error: "portal-failed", saved: !!stored });
  }
}

// After the item exists: the Make greeting needs its id, and the Meta Lead goes either way.
// Both are awaited so they finish before Vercel kills the instance, and both are best-effort:
// the lead is already in the CRM, so neither can change the 200.
async function finishLead(req, res, lead, itemId) {
  const { body, data, fullName, phoneNorm, clientId } = lead;
  const [enrichment, capi] = await Promise.all([
    itemId
      ? forwardToMake({ ...body, item_id: itemId, phone_normalized: phoneNorm })
      : Promise.resolve({ forwarded: false, reason: "no-item-id" }),
    sendLeadToMeta({
      body,
      phoneNorm,
      email: String(data.email || "").trim(),
      fullName,
      clientId,
      req,
    }),
  ]);
  return res.status(200).json({ ok: true, item_id: itemId, enrichment, capi });
}
