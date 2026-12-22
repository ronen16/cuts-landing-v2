// Creates a site lead through the portal's CRM API, the landing's only way in since
// 13/12/2026 (CRM roadmap phase 10: the landing as an API caller). The portal owns the
// sales board; the Make greeting runs as before.
// docs/crm-api.md in the portal repo is the API's reference.

import { ADDRESSES } from "./addresses.js";

export const PORTAL_API_URL = `${ADDRESSES.portal}/crm/api/v1`;
const SALES_BOARD = 5091244482;
const LEADS_GROUP = "group_mkyptfa0";
// Label indexes of "מקור הגעה" (color_mm28myj7) on the sales board: the API takes an index,
// never a label text.
const SOURCE_INDEX = { "מטא": 1, "דף נחיתה": 3, "אתר": 9 };
const PAGE_NAME_MAX = 60;
const TIMEOUT_MS = 20000;
const KEY_MAX = 100;

export function portalEnabled(env = process.env) {
  return Boolean(String(env.CRM_API_TOKEN || "").trim());
}

// "מיקום" on the lead's card: the network it came through and the page it was sent from. A lead
// whose source is the ads page has its page said there already.
export function leadPlace({ platform, page_name: page }, source) {
  const network = String(platform || "אורגני");
  const name = String(page || "").replace(/\s+/g, " ").trim().slice(0, PAGE_NAME_MAX);
  return name && source !== "דף נחיתה" ? `${network} · ${name}` : network;
}

// The API's sales phone at create is the local form, 05XXXXXXXX.
export function localPhone(phoneNorm) {
  return phoneNorm.startsWith("972") ? `0${phoneNorm.slice(3)}` : phoneNorm;
}

// One key per submission: the landing_leads client id, so a replay never makes a second lead.
export function idempotencyKey(clientId) {
  return `landing-${String(clientId).replace(/[^\x21-\x7e]/g, "-")}`.slice(0, KEY_MAX);
}

export function buildPortalCreate({ fullName, phoneNorm, platform, source, adName, adsetName, campaignName, now }) {
  const values = {
    text_mm28pjva: platform,
    phone_mkyatssw: localPhone(phoneNorm),
    date_mkya6rts: { date: now.date, time: now.time.slice(0, 5) },
    color_mm28myj7: { index: SOURCE_INDEX[source] ?? SOURCE_INDEX["דף נחיתה"] },
  };
  if (adName) values.text_mkyajcp2 = adName;
  if (adsetName) values.text_mm28cbs2 = adsetName;
  if (campaignName) values.text_mm28ekf2 = campaignName;
  return { group_id: LEADS_GROUP, name: fullName, values };
}

// 201 made it (`replayed` when an earlier send with the key had); 202 means the portal may
// already hold it and the same key settles it later, so the lead counts as received. Anything
// else is a refusal the caller reports as a failure.
export async function createPortalLead(payload, clientId, { token, fetchImpl = fetch, baseUrl = PORTAL_API_URL }) {
  const res = await fetchImpl(`${baseUrl}/boards/${SALES_BOARD}/items`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
      "Idempotency-Key": idempotencyKey(clientId),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let out = {};
  try {
    out = await res.json();
  } catch {
    out = {};
  }
  const itemId = out?.item?.id ?? out?.item_id ?? null;
  const replayed = res.headers.get("Idempotent-Replay") === "true";
  if (res.status === 200 || res.status === 201) return { ok: true, pending: false, itemId, replayed };
  if (res.status === 202) return { ok: true, pending: true, itemId, replayed };
  return { ok: false, status: res.status, error: out?.error || `http-${res.status}` };
}
