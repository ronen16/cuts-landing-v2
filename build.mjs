// Production build — pre-compiles JSX once (no in-browser Babel),
// uses React production, ships only used assets. Output: dist/
import { build } from "esbuild";
import { promises as fs } from "fs";
import path from "path";

const ROOT = path.resolve(".");
const DIST = path.join(ROOT, "dist");

// JSX modules loaded by the app, in order (mirrors index.html).
const JSX = [
  "primitives", "sections-bold", "sections-editorial", "sections-cinematic",
  "tweaks", "admin", "accessibility", "legal", "app",
];

const STANDALONE_HTML = [
  "404.html", "terms.html", "privacy.html", "accessibility.html", "thank-you.html",
  "heatmap-viewer.html",
];

async function copy(src, dest) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(src, dest);
}

// ---------------------------------------------------------------------------
// REGRESSION GUARD — do not remove. See HANDOFF-iOS-button-bug.md (RESOLVED).
//
// The iOS "tap 3× to focus a field" bug was caused by inline-editing attributes
// (contenteditable / data-edit-* / spellcheck) leaking into the published
// content and re-injecting ~300×/sec next to the lead form, which made WebKit
// cancel the tap. Two things keep it fixed, and BOTH must stay true or the
// storm comes back. This guard fails the build (→ blocks the Vercel deploy) if
// either is broken — so no future change can silently re-break the form taps.
// ---------------------------------------------------------------------------
const EDIT_ATTR_RE = /\b(?:contenteditable|spellcheck|data-edit-id|data-edit-original|data-edit-original-html|data-move-id)=/i;

async function guard() {
  const fail = (msg) => {
    throw new Error(
      "\n🛑 BUILD BLOCKED — input/checkbox tap-storm safeguard tripped.\n" +
      msg +
      "\n   See HANDOFF-iOS-button-bug.md (✅ RESOLVED block) before changing anything.\n"
    );
  };

  // 1. The sanitizer must exist and be wired into BOTH the apply path and the
  //    save paths. stripEditingAttrs strips editing junk from override HTML.
  const admin = await fs.readFile("src/admin.jsx", "utf8");
  if (!/function\s+stripEditingAttrs\s*\(/.test(admin)) {
    fail("   • stripEditingAttrs() is gone from src/admin.jsx.");
  }
  if (!/desired\s*=\s*stripEditingAttrs\(desired\)/.test(admin)) {
    fail("   • applyOverrideContent no longer sanitizes on apply (the line\n" +
         "     `desired = stripEditingAttrs(desired)` was removed).");
  }
  const wiredCalls = (admin.match(/stripEditingAttrs\(/g) || []).length;
  if (wiredCalls < 3) {
    fail("   • stripEditingAttrs is called only " + wiredCalls + "× — expected ≥3\n" +
         "     (apply + persistEditToStorage + onBlur). A save path lost its sanitize.");
  }

  // 2. The published overrides must contain NO inline-editing attributes.
  //    If they do, an edit was saved/published without sanitizing.
  try {
    const live = await fs.readFile("live-overrides.json", "utf8");
    if (EDIT_ATTR_RE.test(live)) {
      const hit = (live.match(EDIT_ATTR_RE) || [""])[0];
      fail("   • live-overrides.json contains editing junk (" + hit + "). Re-clean it:\n" +
           "     strip the six edit attributes from every string value, then republish.");
    }
  } catch (e) {
    if (e.code !== "ENOENT") throw e; // missing file is fine; poisoned file is not
  }

  console.log("✓ tap-storm safeguard OK (sanitizer wired, published data clean)");
}

async function run() {
  await guard();
  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(path.join(DIST, "src"), { recursive: true });
  await fs.mkdir(path.join(DIST, "assets", "fonts"), { recursive: true });

  // 1. Transpile + minify each JSX file (classic runtime → global React).
  await build({
    entryPoints: JSX.map((n) => `src/${n}.jsx`),
    outdir: path.join(DIST, "src"),
    outExtension: { ".js": ".js" },
    bundle: false,           // keep global-script semantics intact
    // NOTE: these files share one global script scope (classic, no
    // modules) and reference each other's top-level names directly.
    // minifyIdentifiers would rename them per-file and break cross-file
    // references — only minify whitespace + syntax.
    minifyWhitespace: true,
    minifySyntax: true,
    minifyIdentifiers: false,
    target: "es2018",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
    loader: { ".jsx": "jsx" },
    legalComments: "none",
  });

  // 2. Static files.
  await copy("styles.css", path.join(DIST, "styles.css"));
  await copy("src/interactions.js", path.join(DIST, "src", "interactions.js"));
  await copy("src/heatmap.js", path.join(DIST, "src", "heatmap.js"));
  for (const f of STANDALONE_HTML) {
    try { await copy(f, path.join(DIST, f)); } catch (_) {}
  }
  try { await copy("live-overrides.json", path.join(DIST, "live-overrides.json")); } catch (_) {}

  // 3. Only the assets actually used (skip ~4.8MB of unused PNGs).
  await copy("assets/cuts-logo.png", path.join(DIST, "assets", "cuts-logo.png"));
  await copy("favicon.ico", path.join(DIST, "favicon.ico"));
  await copy("assets/favicon-32.png", path.join(DIST, "assets", "favicon-32.png"));
  await copy("assets/apple-touch-icon.png", path.join(DIST, "assets", "apple-touch-icon.png"));
  await copy("vendor/react.production.min.js", path.join(DIST, "vendor", "react.production.min.js"));
  await copy("vendor/react-dom.production.min.js", path.join(DIST, "vendor", "react-dom.production.min.js"));
  for (const w of ["Light", "Regular", "Bold", "Black"]) {
    for (const ext of ["woff2", "otf"]) {
      try {
        await copy(
          `assets/fonts/FbTypograph2-${w}.${ext}`,
          path.join(DIST, "assets", "fonts", `FbTypograph2-${w}.${ext}`)
        );
      } catch (_) { /* otf is the fallback; woff2 is the one that matters */ }
    }
  }
  for (const w of ["Regular", "Bold"]) {
    const font = `assets/fonts/Reisinger-Michal-${w}.woff2`;
    await copy(font, path.join(DIST, font));
  }
  // logos folder (svg client logos for the marquee)
  try {
    const logos = await fs.readdir("assets/logos");
    await fs.mkdir(path.join(DIST, "assets", "logos"), { recursive: true });
    for (const l of logos) {
      await copy(path.join("assets/logos", l), path.join(DIST, "assets", "logos", l));
    }
  } catch (_) {}
  // guests folder (podcast guest stills for the marquee)
  try {
    const guests = await fs.readdir("assets/guests");
    await fs.mkdir(path.join(DIST, "assets", "guests"), { recursive: true });
    for (const g of guests) {
      await copy(path.join("assets/guests", g), path.join(DIST, "assets", "guests", g));
    }
  } catch (_) {}

  // 4. Production index.html — React prod CDN, no Babel, compiled .js.
  // Cache-bust every local asset with a per-build version so browsers can
  // never serve a stale compiled bundle (the static host caches src/*.js).
  const V = Date.now();
  let html = await fs.readFile("index.html", "utf8");
  html = html
    .replace(
      /<script src="https:\/\/unpkg\.com\/react@[^"]+"[^>]*><\/script>\s*/,
      `<script defer src="vendor/react.production.min.js?v=${V}"></script>\n  `
    )
    .replace(
      /<script src="https:\/\/unpkg\.com\/react-dom@[^"]+"[^>]*><\/script>\s*/,
      `<script defer src="vendor/react-dom.production.min.js?v=${V}"></script>\n  `
    )
    .replace(/<script src="https:\/\/unpkg\.com\/@babel\/standalone[^"]+"[^>]*><\/script>\s*/, "")
    // Everything the first render needs stays in the document. The three below
    // do not: the accessibility widget, the legal modal and the nav
    // interactions all attach themselves to window and are read again once
    // they land (app.jsx listens for cuts:late-ready). Moving their bytes out
    // of the pre-mount download is worth ~340ms to first paint on a phone.
    // heatmap.js deliberately stays early — deferring it stopped sub-2s
    // bounces from being recorded at all.
    .replace(/<script type="text\/babel" src="src\/(legal|accessibility)\.jsx"><\/script>\s*/g, "")
    .replace(/<script type="text\/babel" src="src\/([a-z-]+)\.jsx"><\/script>/g,
      `<script defer src="src/$1.js?v=${V}"></script>`)
    .replace(/(<link[^>]+href=")styles\.css(?:\?v=[0-9]+)?(")/g, `$1styles.css?v=${V}$2`)
    .replace(/<script src="src\/interactions\.js"><\/script>\s*/g, "")
    .replace(/(<script[^>]+src=")src\/heatmap\.js("[^>]*><\/script>)/g,
      `$1src/heatmap.js?v=${V}$2`);
  const audience = await fs.readFile("src/audience.js", "utf8");
  html = html.replace('<script src="src/audience.js"></script>', () => `<script>${audience}</script>`);
  const LATE = ["accessibility", "legal", "interactions"];
  const loader =
    `<script>addEventListener("load",function(){var n=${LATE.length};` +
    LATE.map((n, i) =>
      `var s${i}=document.createElement("script");s${i}.src="src/${n}.js?v=${V}";` +
      `s${i}.onload=d;s${i}.onerror=d;document.head.appendChild(s${i});`
    ).join("") +
    `function d(){if(--n===0){window.__cutsLateReady=true;` +
    `dispatchEvent(new Event("cuts:late-ready"))}}});</script>`;
  html = html.replace("</body>", `${loader}\n</body>`);

  // The published wording, inlined so React's first render already has it.
  // Without this the page renders its source text and then reflows when the
  // fetch lands. Variant c only: /a /b /d rewrite to this same file and fetch
  // their own, and a wrong seed would be worse than none.
  try {
    const raw = await fs.readFile("live-overrides-c.json", "utf8");
    const parsed = JSON.parse(raw);
    html = html.replace(
      "</head>",
      `<script>window.__CUTS_LIVE_OVERRIDES=${JSON.stringify(parsed)}</script>\n</head>`
    );
    console.log("  live overrides inlined for the first render");
  } catch {
    console.warn("  live overrides not inlined — first render will reflow once");
  }

  // A hero the browser can paint before React exists. On a phone this is the
  // difference between a blank screen for five seconds and a finished-looking
  // page in one. Entirely optional: if the snapshot is missing or anything
  // below throws, the page is written exactly as it was.
  try {
    const { buildPreheroBlock, preheroMarkup } = await import("./tools/inject-hero.mjs");
    const prehero = await buildPreheroBlock();
    if (prehero) {
      html = html.replace(
        '<main id="root"></main>',
        `${preheroMarkup(prehero.html)}\n  <main id="root"></main>`
      );
      console.log(`  pre-painted hero: ${prehero.applied} published texts baked in`);
    } else {
      console.warn("  pre-painted hero: no snapshot — building without it");
    }
  } catch (e) {
    console.warn(`  pre-painted hero skipped (${e.message}) — building without it`);
  }

  await fs.writeFile(path.join(DIST, "index.html"), html);

  console.log("✓ build complete → dist/");
}

run().catch((e) => { console.error(e); process.exit(1); });
