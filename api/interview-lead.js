// The interview landing page (interview.cuts.co.il, its own static Vercel project)
// posts its form here instead of straight to Make, so its leads get what this site's
// leads get: a durable row in landing_leads before anything else, and the two-minute
// phone dedup. Make scenario 10095394 still creates the lead (through the portal) and
// sends the WhatsApp; this endpoint forwards the page's form fields to its hook unchanged.
import { INTERVIEW_ORIGINS } from "../lib/addresses.js";
import {
  claimLead,
  normalizePhone,
  patchLead,
  phoneRecentlyLanded,
  resolveSource,
} from "./lead.js";

export const INTERVIEW_MAKE_HOOK = "https://hook.eu2.make.com/ytvpffwlvyon65av1pigm8j83gonhxem";

const ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id", "fbclid"];

function text(value) {
  return String(value ?? "").trim();
}

// The page sends application/x-www-form-urlencoded (a CORS simple request, so no
// preflight); Vercel parses it into an object. Every value is kept as text.
function formFields(req) {
  const body = req.body || {};
  const source = typeof body === "string" ? Object.fromEntries(new URLSearchParams(body)) : body;
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [key, text(value)]));
}

// The offers box beside the page's form comes as three text fields. It is stored the way the site
// and the ads page store theirs, raw.consent, so one key answers for every lead.
function withConsent(fields) {
  const { consent_offers: offers, consent_text: words, consent_at: at, ...lead } = fields;
  if (!["true", "false"].includes(offers) || !words || !at) return fields;
  return { ...lead, consent: { offers: offers === "true", text: words, at } };
}

export function interviewRow(fields, clientId) {
  const attribution = Object.fromEntries(ATTRIBUTION_KEYS.map((key) => [key, fields[key] || ""]));
  return {
    client_id: clientId,
    full_name: fields.full_name,
    phone: fields.phone,
    phone_normalized: normalizePhone(fields.phone),
    email: fields.email || null,
    platform: fields.utm_source || (fields.fbclid ? "fb" : "אורגני"),
    source: resolveSource({ attribution }),
    ad_name: fields.utm_content || null,
    adset_name: fields.utm_term || null,
    campaign_name: fields.utm_campaign || null,
    ab_variant: "interview",
    attribution: { ...attribution, page: fields.page || "", section: fields.source_section || "" },
    raw: withConsent(fields),
    status: "received",
  };
}

function allowOrigin(req, res) {
  const origin = text((req.headers || {}).origin);
  res.setHeader("Vary", "Origin");
  if (INTERVIEW_ORIGINS.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
}

async function forwardToMake(fields) {
  try {
    const answer = await fetch(INTERVIEW_MAKE_HOOK, { method: "POST", body: new URLSearchParams(fields) });
    if (!answer.ok) console.error(`[interview-lead] Make refused: ${answer.status}`);
    return answer.ok;
  } catch (error) {
    console.error("[interview-lead] Make unreachable:", (error && error.message) || error);
    return false;
  }
}

export default async function handler(req, res) {
  allowOrigin(req, res);
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST");
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }

  const fields = formFields(req);
  if (fields.stage === "questionnaire") {
    const forwarded = await forwardToMake(fields);
    return res.status(forwarded ? 200 : 502).json(forwarded ? { ok: true } : { error: "make-failed" });
  }
  if (!fields.full_name || !fields.phone) {
    return res.status(400).json({ error: "missing-required-fields" });
  }

  const clientId = fields.event_id || `srv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const row = interviewRow(fields, clientId);
  const claim = await claimLead(row);
  if (claim.state === "landed" || claim.state === "busy") {
    // Always ok: on any refusal the page posts to Make by itself, which would make a second lead.
    return res.status(200).json({ ok: true, deduped: true });
  }

  if (await phoneRecentlyLanded(row.phone_normalized, clientId)) {
    console.log(`[interview-lead] skipping duplicate ${clientId}`);
    await patchLead(clientId, { status: "dup_phone" });
    return res.status(200).json({ ok: true, deduped: true, reason: "recent-phone" });
  }

  const forwarded = await forwardToMake(fields);
  await patchLead(clientId, { status: forwarded ? "make_ok" : "make_failed" });
  if (!forwarded) return res.status(502).json({ error: "make-failed", saved: true });
  return res.status(200).json({ ok: true });
}
