// Vercel Serverless Function — POST /api/waiting-leads
// Hands the portal the leads that were stored and never reached the CRM, for it to enter them. The
// portal could find them itself only with this table's key, and no key moves between services.
// Anyone may call: it does again what should have been done, and its answer and its log are
// counts, never who.

import { failureCode, leadRows } from "./lead.js";
import { handOverLeads, portalEnabled, portalToken } from "../lib/portal-lead.js";

// Seconds, as a plain number: Vercel reads it without running the file. The three waits below (the
// read, the portal, writing down what landed) come one after the other and end before it.
export const config = { maxDuration: 60 };
const STORE_LIMIT_MS = 8000;
const PORTAL_LIMIT_MS = 40000;

// A younger lead may still be on its way in.
const SETTLED_MS = 5 * 60 * 1000;
const LOOK_BACK_MS = 30 * 24 * 60 * 60 * 1000;
const ROWS_MAX = 100;
// What the portal enters a lead from, under the names it reads.
const COLUMNS = "client_id,full_name,phone_normalized,platform,source,ad_name,adset_name," +
  "campaign_name,ab_variant,status,created_at," +
  "site:raw->>site,page_url:raw->>page_url,page:attribution->>page";

function waitingLeads() {
  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  const query = new URLSearchParams([
    ["select", COLUMNS],
    ["monday_item_id", "is.null"],
    // Both ways: to the database a row with no status is not "other than dup_phone".
    ["or", "(status.is.null,status.neq.dup_phone)"],
    ["created_at", `gte.${ago(LOOK_BACK_MS)}`],
    ["created_at", `lte.${ago(SETTLED_MS)}`],
    ["order", "created_at.asc"],
    ["limit", ROWS_MAX],
  ]);
  return leadRows(query, { signal: AbortSignal.timeout(STORE_LIMIT_MS) });
}

// [client id, card id] of each one that is on the board now, or null when the portal said no.
async function enterThroughPortal(rows) {
  if (!portalEnabled()) {
    console.error("[waiting-leads] CRM_API_TOKEN env var is not set");
    return null;
  }
  try {
    const answer = await handOverLeads(rows, { token: portalToken(), timeoutMs: PORTAL_LIMIT_MS });
    if (answer.ok) return answer.landed;
    console.error(`[waiting-leads] the portal refused: ${answer.status}`);
  } catch (err) {
    console.error(`[waiting-leads] the portal did not answer: ${failureCode(err)}`);
  }
  return null;
}

// Only while the row has no card: a send of the form's own may have landed the lead meanwhile.
function writeDown([clientId, cardId]) {
  const row = `client_id=eq.${encodeURIComponent(clientId)}&monday_item_id=is.null`;
  return leadRows(`${row}&select=client_id`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ monday_item_id: cardId, status: "monday_ok" }),
    signal: AbortSignal.timeout(STORE_LIMIT_MS),
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }
  const waiting = await waitingLeads();
  if (!waiting) return res.status(503).json({ error: "store-unread" });
  if (!waiting.length) return res.status(200).json({ ok: true, waiting: 0 });

  const landed = await enterThroughPortal(waiting);
  if (!landed) return res.status(502).json({ error: "portal-refused" });

  const written = await Promise.all(landed.map(writeDown));
  // Not lost: the next call finds the lead on the board and writes it down then.
  const missed = written.filter((rows) => !rows).length;
  console.log(`[waiting-leads] ${waiting.length} waiting, ${landed.length} landed` +
    (missed ? `, ${missed} not written down` : ""));
  return res.status(200).json({ ok: true, waiting: waiting.length, landed: landed.length });
}
