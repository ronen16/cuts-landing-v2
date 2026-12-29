// Builds the first screen that a phone can show before React exists.
//
// The snapshot in prerendered-hero.html holds its SHAPE. Its headline comes from src/headline.js
// and any words changed in the page's editor from live-overrides-*.json, so both are baked into the
// next build by themselves. The snapshot is taken again only when the first screen's code changes.
//
// Everything here is best-effort: any missing file or unexpected shape returns
// null and the page is built exactly as it was before.
import fs from "node:fs/promises";
import vm from "node:vm";
import { parse } from "node-html-parser";
import { textHash } from "./edits.mjs";

const SNAPSHOT = "prerendered-hero.html";
// The bare domain renders variant c; /a /b /d are rewrites of the same file,
// so the placeholder is removed for those at runtime rather than baked wrong.
const DEFAULT_VARIANT = "c";
const OVERRIDES = `live-overrides-${DEFAULT_VARIANT}.json`;

async function readJson(file) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return null; }
}

async function readHeadline() {
  const window = {};
  vm.runInNewContext(await fs.readFile("src/headline.js", "utf8"), { window });
  return window.__cutsHeadline;
}

const asHtml = (words) => words.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// An edit made in the editor is kept under the words it replaced, so the slot's name follows them.
function write(slot, words) {
  slot.set_content(asHtml(words));
  const id = slot.getAttribute("data-edit-id");
  if (id) slot.setAttribute("data-edit-id", id.replace(/#h:.*$/, `#h:${textHash(words)}`));
}

export async function buildPreheroBlock() {
  let snapshot;
  try { snapshot = await fs.readFile(SNAPSHOT, "utf8"); } catch { return null; }

  const root = parse(snapshot, { comment: false });
  const [title, line] = [".hero__title", ".hero__line"].map((slot) => root.querySelector(slot));
  if (!title || !line) return null;
  const headline = await readHeadline();
  write(title, headline.title);
  write(line, headline.line);

  // Pour in the published text, exactly as applyOverridesToDOM does at runtime:
  // match on data-edit-id, ignore blanks (an empty override is an accident, not
  // an instruction to erase the line).
  // No readable overrides means no way to know the current wording. Baking the
  // snapshot's older copy would show a visitor the wrong headline for four
  // seconds and then swap it — worse than the blank screen this replaces, so
  // in that case there is simply no placeholder.
  const data = await readJson(OVERRIDES);
  if (!data || typeof data !== "object") return null;
  const overrides = { ...(data.overrides || {}), ...(data.overridesMobile || {}) };
  let applied = 0;
  for (const el of root.querySelectorAll("[data-edit-id]")) {
    const id = el.getAttribute("data-edit-id");
    // The stamp was only needed to find the slot; React adds its own again.
    el.removeAttribute("data-edit-id");
    if (!Object.prototype.hasOwnProperty.call(overrides, id)) continue;
    const desired = String(overrides[id] ?? "");
    if (!desired.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, "").trim()) continue;
    el.set_content(desired);
    applied++;
  }

  // While this is on screen the rest of the page does not exist yet, so a tap
  // has nothing to scroll to. The tap is remembered instead and carried out
  // the moment React is up.
  for (const btn of root.querySelectorAll(".btn-primary")) {
    btn.setAttribute("onclick", "window.__cutsWantsCTA=1");
  }

  return { html: root.toString(), applied };
}

export function preheroMarkup(html) {
  // Desktop already paints in under a second, and the snapshot is taken at
  // phone width — so this is a mobile-only stand-in, and never a second hero
  // for assistive tech.
  // Laid over the page rather than inside it. Sitting in normal flow, removing
  // it nudged everything below by a few pixels as React's hero replaced it —
  // small, but a layout shift I would have introduced. Out of flow, the swap
  // moves nothing at all.
  return `<style>#prehero{display:none}
@media(max-width:600px){
#prehero{display:block;position:absolute;top:0;left:0;right:0;z-index:5}}</style>
<div id="prehero" aria-hidden="true"><div class="site-canvas">${html}</div></div>
<script>(function(){var p=document.getElementById("prehero");if(!p)return;
// /a /b /d are other variants of this same file; words changed in their editor are not in this one.
if(!/^\\/(c)?$/.test(location.pathname)){p.remove();return}
// An ad for one profession: the same headline React is about to draw.
var a=window.__cutsAudienceHeadline,h=a&&p.querySelector("h1");
if(h)h.textContent=a.greeting+"\\n"+a.accent;
function honour(sel,act,tries){var el=document.querySelector(sel);
if(el){act(el);return}if(tries>0)setTimeout(function(){honour(sel,act,tries-1)},120)}
function swap(){var r=document.getElementById("root");
if(!r||!r.children.length)return;p.remove();o.disconnect();
if(window.__cutsWantsCTA)honour(".lead",function(e){e.closest("section").scrollIntoView()},25);
}
var o=new MutationObserver(swap);
// React's scripts are deferred, so it may have drawn the page before this event. Look once, not
// only at later changes: a stand-in left on top swallows every tap on the main button.
document.addEventListener("DOMContentLoaded",function(){var r=document.getElementById("root");
if(r){o.observe(r,{childList:true});swap()}})})();</script>`;
}
