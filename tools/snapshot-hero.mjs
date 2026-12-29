// Captures the rendered markup of the first screen, the bar and the hero under it, so the page can
// paint it before React exists. Run locally after any change to their STRUCTURE:
//
//     npm run build && node tools/snapshot-hero.mjs
//
// The snapshot keeps its data-edit-id attributes on purpose: the build uses
// them to pour the headline (src/headline.js) and the published text into it, so a new
// headline is baked in without this ever being re-run. Only a code change to
// the first screen's shape needs a new snapshot.
// Playwright is a local-only tool: it never runs on Vercel, so it stays out of
// package.json. Resolve it from wherever it happens to live on this machine.
const { chromium } = await (async () => {
  for (const spec of ["playwright", ...(process.env.PW_PATH ? [process.env.PW_PATH] : []),
    ...await findNpxPlaywright()]) {
    try { return await import(spec); } catch { /* try the next one */ }
  }
  console.error("✗ playwright not found. Run:  npx playwright install chromium");
  process.exit(1);
})();

async function findNpxPlaywright() {
  const { globSync } = await import("node:fs");
  try {
    return globSync(`${process.env.HOME}/.npm/_npx/*/node_modules/playwright/index.mjs`);
  } catch { return []; }
}
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { createReadStream, statSync } from "node:fs";

const DIST = "dist";
const OUT = "prerendered-hero.html";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png",
  ".mp4": "video/mp4", ".woff2": "font/woff2", ".otf": "font/otf", ".svg": "image/svg+xml" };

const server = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split("?")[0]));
  try { if (statSync(p).isDirectory()) p = path.join(p, "index.html"); } catch { }
  try {
    statSync(p);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream" });
    createReadStream(p).pipe(res);
  } catch { res.writeHead(404).end("nope"); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

// Prefer whatever browser this machine already has rather than downloading one.
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}
);
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
// Nothing leaves this machine: a visit of ours must not be counted by the ads' pixel.
await context.route((url) => url.hostname !== "localhost", (route) => route.abort());
const page = await context.newPage();
await page.goto(`http://localhost:${port}/`, { waitUntil: "load" });
// Wait for the hero to actually be rendered rather than trusting a timer.
await page.waitForSelector('[data-section-id="hero"] h1', { timeout: 30000 });
await page.waitForTimeout(3000);

const html = await page.evaluate(() => {
  const parts = ["nav.bar", '[data-section-id="hero"] > .hero'];
  const firstScreen = parts.map((part) => document.querySelector(part));
  if (firstScreen.includes(null)) return null;
  // data-edit-id is not here: the build needs it to place the headline and the published text.
  const EDITOR_MARKS = [
    "contenteditable", "spellcheck", "data-edit-original", "data-edit-original-html",
    "data-move-id",
  ];
  return firstScreen.map((part) => {
    const copy = part.cloneNode(true);
    for (const el of [copy, ...copy.querySelectorAll("*")]) {
      for (const mark of EDITOR_MARKS) el.removeAttribute(mark);
    }
    return copy.outerHTML;
  }).join("");
});

await browser.close();
server.close();
if (!html) {
  console.error("✗ the first screen was not found, snapshot NOT written");
  process.exit(1);
}
await fs.writeFile(OUT, html);
console.log(`✓ ${OUT} (${(html.length / 1024).toFixed(1)}KB, ${(html.match(/data-edit-id/g) || []).length} editable slots)`);
