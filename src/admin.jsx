// Admin Mode — inline text editor + section drag-to-reorder
// Unlock: 5 clicks on logo within 3s + password prompt
// Persistence: localStorage["cuts_admin_v1"]

const ADMIN_STORAGE_KEY = "cuts_admin_v1";
const PUBLISH_SETTINGS_KEY = "cuts_publish_settings_v1";
// Editor-only preference: edit mode — "both" (shared), "desktop", or "mobile".
// It picks BOTH the preview width and which layer edits write to. Kept in its
// own key so it never leaks into published content.
const EDIT_MODE_KEY = "cuts_edit_mode_v1";
const ADMIN_PASSWORD_HASH = "6ea411c181381f6143fd531421dd81a1828e716096f0ec32a607e1e1e385907d";
const LOGO_CLICK_WINDOW_MS = 10000;
const LOGO_CLICK_THRESHOLD = 5;
const DEFAULT_PUBLISH_SETTINGS = {
  owner: "ronen16",
  repo: "cuts-landing-v2",
  branch: "main",
  path: "live-overrides.json",
  token: "",
};

// ---------- image url helpers ----------

// Google Drive "view" sharing URLs (https://drive.google.com/file/d/ID/view…)
// render an HTML page, not the image — so an <img> tag pointed at them shows
// black. Convert any Drive sharing URL to the thumbnail endpoint, which serves
// the actual JPEG and works in <img src>. File must be shared as
// "Anyone with the link can view" for this to work without auth.
function driveUrlToImage(url) {
  if (typeof url !== "string" || !url) return url;
  // Already a direct image endpoint — leave it alone.
  if (/drive\.google\.com\/(?:uc|thumbnail)\?/.test(url)) return url;
  if (/lh3\.googleusercontent\.com\//.test(url)) return url;
  const m =
    url.match(/\/file\/d\/([a-zA-Z0-9_-]{20,})/) ||
    url.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1600`;
  return url;
}
if (typeof window !== "undefined") window.__cutsDriveUrlToImage = driveUrlToImage;

// ---------- crypto helper ----------

async function sha256Hex(input) {
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ---------- storage helpers ----------

const MAX_VERSIONS = 10;

const EDIT_MODES = ["both", "desktop", "mobile"];
function loadEditMode() {
  try {
    const v = localStorage.getItem(EDIT_MODE_KEY);
    return EDIT_MODES.includes(v) ? v : "both";
  } catch (_) {
    return "both";
  }
}
function saveEditMode(mode) {
  try { localStorage.setItem(EDIT_MODE_KEY, EDIT_MODES.includes(mode) ? mode : "both"); } catch (_) {}
}

function loadAdminState() {
  try {
    const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
    if (!raw) return { unlocked: false, overrides: {}, overridesDesktop: {}, overridesMobile: {}, sectionOrder: null, elementOffsets: {}, elementOffsetsDesktop: {}, elementOffsetsMobile: {}, hiddenSections: [], videoOrder: null, hiddenVideos: [], videoItems: null, podcastOrder: null, hiddenPodcasts: [], podcastItems: null, logoItems: null, hiddenLogos: [], guestsRow1Items: null, hiddenGuestsRow1: [], guestsRow2Items: null, hiddenGuestsRow2: [], layerDesktop: {}, layerMobile: {}, publishedVersions: [] };
    const parsed = JSON.parse(raw);
    return {
      unlocked: !!parsed.unlocked,
      overrides: parsed.overrides || {},
      overridesDesktop: parsed.overridesDesktop || {},
      overridesMobile: parsed.overridesMobile || {},
      sectionOrder: Array.isArray(parsed.sectionOrder) ? parsed.sectionOrder : null,
      elementOffsets: parsed.elementOffsets || {},
      elementOffsetsDesktop: parsed.elementOffsetsDesktop || {},
      elementOffsetsMobile: parsed.elementOffsetsMobile || {},
      hiddenSections: Array.isArray(parsed.hiddenSections) ? parsed.hiddenSections : [],
      videoOrder: Array.isArray(parsed.videoOrder) ? parsed.videoOrder : null,
      hiddenVideos: Array.isArray(parsed.hiddenVideos) ? parsed.hiddenVideos : [],
      videoItems: Array.isArray(parsed.videoItems) ? parsed.videoItems : null,
      podcastOrder: Array.isArray(parsed.podcastOrder) ? parsed.podcastOrder : null,
      hiddenPodcasts: Array.isArray(parsed.hiddenPodcasts) ? parsed.hiddenPodcasts : [],
      podcastItems: Array.isArray(parsed.podcastItems) ? parsed.podcastItems : null,
      logoItems: Array.isArray(parsed.logoItems) ? parsed.logoItems : null,
      hiddenLogos: Array.isArray(parsed.hiddenLogos) ? parsed.hiddenLogos : [],
      guestsRow1Items: Array.isArray(parsed.guestsRow1Items) ? parsed.guestsRow1Items : null,
      hiddenGuestsRow1: Array.isArray(parsed.hiddenGuestsRow1) ? parsed.hiddenGuestsRow1 : [],
      guestsRow2Items: Array.isArray(parsed.guestsRow2Items) ? parsed.guestsRow2Items : null,
      hiddenGuestsRow2: Array.isArray(parsed.hiddenGuestsRow2) ? parsed.hiddenGuestsRow2 : [],
      layerDesktop: (parsed.layerDesktop && typeof parsed.layerDesktop === "object") ? parsed.layerDesktop : {},
      layerMobile: (parsed.layerMobile && typeof parsed.layerMobile === "object") ? parsed.layerMobile : {},
      publishedVersions: Array.isArray(parsed.publishedVersions) ? parsed.publishedVersions : [],
    };
  } catch (e) {
    return { unlocked: false, overrides: {}, overridesDesktop: {}, overridesMobile: {}, sectionOrder: null, elementOffsets: {}, elementOffsetsDesktop: {}, elementOffsetsMobile: {}, hiddenSections: [], videoOrder: null, hiddenVideos: [], videoItems: null, podcastOrder: null, hiddenPodcasts: [], podcastItems: null, logoItems: null, hiddenLogos: [], guestsRow1Items: null, hiddenGuestsRow1: [], guestsRow2Items: null, hiddenGuestsRow2: [], layerDesktop: {}, layerMobile: {}, publishedVersions: [] };
  }
}

function loadPublishSettings() {
  // The publish/read path always follows the variant in the URL, so editing on
  // /b reads and writes live-overrides-b.json. It overrides any stored path so a
  // stale localStorage value can never point a variant at the wrong file.
  const variantPath =
    typeof window !== "undefined" && window.__cutsGetVariant && window.__cutsVariantPath
      ? window.__cutsVariantPath(window.__cutsGetVariant())
      : DEFAULT_PUBLISH_SETTINGS.path;
  try {
    const raw = localStorage.getItem(PUBLISH_SETTINGS_KEY);
    const stored = raw ? JSON.parse(raw) : {};
    return { ...DEFAULT_PUBLISH_SETTINGS, ...stored, path: variantPath };
  } catch (e) {
    return { ...DEFAULT_PUBLISH_SETTINGS, path: variantPath };
  }
}

function savePublishSettings(settings) {
  try {
    localStorage.setItem(PUBLISH_SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn("admin: failed to save publish settings", e);
  }
}

// GitHub Contents API — commit JSON to {owner}/{repo}/{path} on {branch}.
async function pushToGitHub(settings, payload) {
  if (!settings.token) throw new Error("missing-token");
  const apiBase = `https://api.github.com/repos/${settings.owner}/${settings.repo}/contents/${encodeURIComponent(settings.path)}`;
  const headers = {
    Authorization: `Bearer ${settings.token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  // GET current sha (if file exists) — bypass any HTTP cache so we always
  // see the latest committed sha, otherwise PUT will fail with a 409 mismatch.
  let sha = undefined;
  try {
    const getRes = await fetch(
      `${apiBase}?ref=${encodeURIComponent(settings.branch)}&_=${Date.now()}`,
      { headers, cache: "no-store" }
    );
    if (getRes.ok) {
      const cur = await getRes.json();
      sha = cur.sha;
    } else if (getRes.status === 401 || getRes.status === 403) {
      throw new Error(`auth-${getRes.status}`);
    }
  } catch (e) {
    if (String(e.message).startsWith("auth-")) throw e;
    // 404 is fine — file just doesn't exist yet
  }

  const contentB64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload, null, 2))));
  const body = {
    message: `chore: publish overrides ${new Date().toISOString()}`,
    content: contentB64,
    branch: settings.branch,
  };
  if (sha) body.sha = sha;

  const putRes = await fetch(apiBase, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!putRes.ok) {
    const text = await putRes.text();
    throw new Error(`put-${putRes.status}: ${text.slice(0, 200)}`);
  }
  return await putRes.json();
}

// Fetch live overrides on page boot.
// Uses api.github.com (no CDN cache) instead of raw.githubusercontent.com
// (which has ~5 min Fastly cache and delays publishes from showing up).
// Falls back to raw.githubusercontent.com on rate-limit / network error.
async function fetchLiveOverrides(settings) {
  if (!settings || !settings.owner || !settings.repo) return null;
  const apiUrl = `https://api.github.com/repos/${settings.owner}/${settings.repo}/contents/${encodeURIComponent(settings.path)}?ref=${encodeURIComponent(settings.branch)}&_=${Date.now()}`;
  try {
    const res = await fetch(apiUrl, {
      headers: { Accept: "application/vnd.github.raw" },
      cache: "no-store",
    });
    if (res.ok) return await res.json();
    if (res.status !== 404) {
      // Fallback to raw.githubusercontent.com (may be stale up to ~5 min)
      const rawUrl = `https://raw.githubusercontent.com/${settings.owner}/${settings.repo}/${settings.branch}/${encodeURI(settings.path)}?_=${Date.now()}`;
      const raw = await fetch(rawUrl, { cache: "no-store" });
      if (raw.ok) return await raw.json();
    }
    return null;
  } catch (e) {
    return null;
  }
}

window.__cutsFetchLiveOverrides = fetchLiveOverrides;
window.__cutsLoadPublishSettings = loadPublishSettings;

function saveAdminState(state) {
  try {
    localStorage.setItem(
      ADMIN_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        updated: new Date().toISOString(),
        unlocked: state.unlocked,
        overrides: state.overrides,
        overridesDesktop: state.overridesDesktop || {},
        overridesMobile: state.overridesMobile || {},
        sectionOrder: state.sectionOrder,
        elementOffsets: state.elementOffsets || {},
        elementOffsetsDesktop: state.elementOffsetsDesktop || {},
        elementOffsetsMobile: state.elementOffsetsMobile || {},
        hiddenSections: state.hiddenSections || [],
        videoOrder: state.videoOrder || null,
        hiddenVideos: state.hiddenVideos || [],
        videoItems: state.videoItems || null,
        podcastOrder: state.podcastOrder || null,
        hiddenPodcasts: state.hiddenPodcasts || [],
        podcastItems: state.podcastItems || null,
        logoItems: state.logoItems || null,
        hiddenLogos: state.hiddenLogos || [],
        guestsRow1Items: state.guestsRow1Items || null,
        hiddenGuestsRow1: state.hiddenGuestsRow1 || [],
        guestsRow2Items: state.guestsRow2Items || null,
        hiddenGuestsRow2: state.hiddenGuestsRow2 || [],
        layerDesktop: state.layerDesktop || {},
        layerMobile: state.layerMobile || {},
        publishedVersions: state.publishedVersions || [],
      })
    );
  } catch (e) {
    console.warn("admin: failed to save state", e);
  }
}

// ---------- logo click counter ----------

let clickTimestamps = [];
let lastHandlerAt = 0;
function handleLogoClick() {
  const now = Date.now();
  // Dedupe: pointerdown + click + React onClick all fire on a single tap.
  // Ignore extra triggers within 120ms of the previous count.
  if (now - lastHandlerAt < 120) return;
  lastHandlerAt = now;
  clickTimestamps = clickTimestamps.filter((t) => now - t < LOGO_CLICK_WINDOW_MS);
  clickTimestamps.push(now);
  const count = clickTimestamps.length;
  console.info(`[cuts-admin] logo click ${count}/${LOGO_CLICK_THRESHOLD}`);
  if (count < LOGO_CLICK_THRESHOLD) return;
  clickTimestamps = [];
  window.dispatchEvent(new CustomEvent("cuts-admin-prompt"));
}

window.__cutsLogoClick = handleLogoClick;

async function verifyPasswordAndUnlock(entered) {
  if (entered == null) return { ok: false, reason: "cancel" };
  let hash;
  try {
    hash = await sha256Hex(entered);
  } catch (e) {
    console.error("[cuts-admin] hashing failed (need HTTPS/localhost for crypto.subtle):", e);
    return { ok: false, reason: "crypto" };
  }
  if (hash !== ADMIN_PASSWORD_HASH) return { ok: false, reason: "wrong" };
  const state = loadAdminState();
  state.unlocked = true;
  saveAdminState(state);
  window.dispatchEvent(new CustomEvent("cuts-admin-unlock"));
  return { ok: true };
}

// keyboard shortcut: Ctrl/Cmd + Shift + A → open admin prompt directly
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "A" || e.key === "a")) {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent("cuts-admin-prompt"));
  }
});

// Native delegated pointer listener — fires even if React's onClick is swallowed.
// Triggers on the logo <img> or its parent anchor.
function isLogoTarget(target) {
  if (!target) return false;
  const img = target.closest("nav img[alt='Cuts']");
  if (img) return true;
  const anchor = target.closest("nav a[href='#']");
  if (anchor && anchor.querySelector("img[alt='Cuts']")) return true;
  return false;
}

let lastNativeClickAt = 0;
function nativeLogoTap(e) {
  if (!isLogoTarget(e.target)) return;
  // Debounce duplicate events for the same tap (pointerdown + click on same gesture)
  const now = Date.now();
  if (now - lastNativeClickAt < 80) return;
  lastNativeClickAt = now;
  handleLogoClick();
  // Prevent navigation only if the user is actively counting
  if (clickTimestamps.length > 0) {
    e.preventDefault();
    e.stopPropagation();
  }
}
document.addEventListener("pointerdown", nativeLogoTap, true);
document.addEventListener("click", nativeLogoTap, true);

// ---------- useAdminMode hook ----------

function useAdminMode() {
  const initial = React.useMemo(loadAdminState, []);
  const [unlocked, setUnlocked] = React.useState(initial.unlocked);
  const [editingText, setEditingText] = React.useState(false);
  const [draggingSections, setDraggingSections] = React.useState(false);
  const [movingElements, setMovingElements] = React.useState(false);
  const [overrides, setOverrides] = React.useState(initial.overrides);
  // Per-device override layers (text + element positions). `overrides` is the
  // shared base (mode "both"). The desktop/mobile layers are applied ON TOP of
  // the base for that device only. Edits route to a layer based on edit mode:
  //   both → base (+ device layers for that id cleared) → shows on both
  //   desktop → overridesDesktop only · mobile → overridesMobile only
  const [overridesDesktop, setOverridesDesktop] = React.useState(initial.overridesDesktop || {});
  const [overridesMobile, setOverridesMobile] = React.useState(initial.overridesMobile || {});
  const [sectionOrder, setSectionOrder] = React.useState(initial.sectionOrder);
  const [elementOffsets, setElementOffsets] = React.useState(initial.elementOffsets);
  const [elementOffsetsDesktop, setElementOffsetsDesktop] = React.useState(initial.elementOffsetsDesktop || {});
  const [elementOffsetsMobile, setElementOffsetsMobile] = React.useState(initial.elementOffsetsMobile || {});
  const [hiddenSections, setHiddenSections] = React.useState(initial.hiddenSections);
  const [videoOrder, setVideoOrder] = React.useState(initial.videoOrder);
  const [hiddenVideos, setHiddenVideos] = React.useState(initial.hiddenVideos);
  const [videoItems, setVideoItems] = React.useState(initial.videoItems);
  const [podcastOrder, setPodcastOrder] = React.useState(initial.podcastOrder);
  const [hiddenPodcasts, setHiddenPodcasts] = React.useState(initial.hiddenPodcasts);
  const [podcastItems, setPodcastItems] = React.useState(initial.podcastItems);
  const [logoItems, setLogoItems] = React.useState(initial.logoItems);
  const [hiddenLogos, setHiddenLogos] = React.useState(initial.hiddenLogos);
  const [guestsRow1Items, setGuestsRow1Items] = React.useState(initial.guestsRow1Items);
  const [hiddenGuestsRow1, setHiddenGuestsRow1] = React.useState(initial.hiddenGuestsRow1);
  const [guestsRow2Items, setGuestsRow2Items] = React.useState(initial.guestsRow2Items);
  const [hiddenGuestsRow2, setHiddenGuestsRow2] = React.useState(initial.hiddenGuestsRow2);
  const [publishedVersions, setPublishedVersions] = React.useState(initial.publishedVersions);
  // Editor-only: edit mode — "both" | "desktop" | "mobile". Picks the preview
  // width AND which layer edits write to. Persisted separately so it never
  // enters a publish payload.
  const [editMode, setEditModeState] = React.useState(loadEditMode);
  // Mobile preview width is shown for the "mobile" mode only.
  const previewDevice = editMode === "mobile" ? "mobile" : "desktop";

  const setEditMode = React.useCallback((mode) => {
    const next = EDIT_MODES.includes(mode) ? mode : "both";
    setEditModeState(next);
    saveEditMode(next);
  }, []);

  // Mode kept in a ref (so updateOverride / updateElementOffset stay stable)
  // plus a window flag (so the direct localStorage writer in attachInlineEditing
  // can route too).
  const editModeRef = React.useRef(editMode);
  React.useEffect(() => {
    editModeRef.current = editMode;
    window.__cutsEditMode = editMode;
  }, [editMode]);

  // ----- Per-device content layers (lists + sections) -----
  // Each layer object holds, per device, a full independent value for any of
  // the LAYERED_FIELDS. "both" mode writes the shared base (and clears that
  // field from both layers); "desktop"/"mobile" write their own layer. A field
  // resolves as layer[field] ?? base (replace semantics).
  const [layerDesktop, setLayerDesktop] = React.useState(initial.layerDesktop || {});
  const [layerMobile, setLayerMobile] = React.useState(initial.layerMobile || {});

  // Base values mirrored to refs so toggle/update callbacks read fresh without
  // re-creating (keeps them stable; avoids stale closures).
  const baseRef = React.useRef({});
  baseRef.current = {
    videoItems, videoOrder, hiddenVideos,
    podcastItems, podcastOrder, hiddenPodcasts,
    logoItems, hiddenLogos,
    guestsRow1Items, hiddenGuestsRow1,
    guestsRow2Items, hiddenGuestsRow2,
    sectionOrder, hiddenSections,
  };
  const layerDesktopRef = React.useRef(layerDesktop); layerDesktopRef.current = layerDesktop;
  const layerMobileRef = React.useRef(layerMobile); layerMobileRef.current = layerMobile;

  const baseSetters = React.useRef(null);
  baseSetters.current = {
    videoItems: setVideoItems, videoOrder: setVideoOrder, hiddenVideos: setHiddenVideos,
    podcastItems: setPodcastItems, podcastOrder: setPodcastOrder, hiddenPodcasts: setHiddenPodcasts,
    logoItems: setLogoItems, hiddenLogos: setHiddenLogos,
    guestsRow1Items: setGuestsRow1Items, hiddenGuestsRow1: setHiddenGuestsRow1,
    guestsRow2Items: setGuestsRow2Items, hiddenGuestsRow2: setHiddenGuestsRow2,
    sectionOrder: setSectionOrder, hiddenSections: setHiddenSections,
  };

  // Write a layered field, routing by the active edit mode.
  const setLayeredField = React.useCallback((field, value) => {
    const mode = editModeRef.current;
    if (mode === "mobile") {
      setLayerMobile((p) => ({ ...p, [field]: value }));
    } else if (mode === "desktop") {
      setLayerDesktop((p) => ({ ...p, [field]: value }));
    } else {
      // both → shared base; clear any device-specific copy so it inherits base
      baseSetters.current[field](value);
      setLayerDesktop((p) => { if (!(field in p)) return p; const n = { ...p }; delete n[field]; return n; });
      setLayerMobile((p) => { if (!(field in p)) return p; const n = { ...p }; delete n[field]; return n; });
    }
  }, []);

  // Current effective value of a layered field for the ACTIVE edit layer.
  const resolveLayeredForEdit = React.useCallback((field) => {
    const mode = editModeRef.current;
    const layer = mode === "mobile" ? layerMobileRef.current : mode === "desktop" ? layerDesktopRef.current : null;
    if (layer && field in layer) return layer[field];
    return baseRef.current[field];
  }, []);

  const toggleLayeredHidden = React.useCallback((field, id) => {
    const cur = resolveLayeredForEdit(field) || [];
    const set = new Set(cur);
    if (set.has(id)) set.delete(id); else set.add(id);
    setLayeredField(field, Array.from(set));
  }, [resolveLayeredForEdit, setLayeredField]);

  React.useEffect(() => {
    const onUnlock = () => setUnlocked(true);
    window.addEventListener("cuts-admin-unlock", onUnlock);
    return () => window.removeEventListener("cuts-admin-unlock", onUnlock);
  }, []);

  // Auto-sync from live on entering admin. Whatever browser/URL you unlock
  // from, you always start editing from the current live state — so a stale
  // localStorage can never become the base of a publish. Zero buttons.
  // Safety: if this browser happens to hold MORE edits than live (genuine
  // unpublished work), keep the local copy instead of clobbering it.
  const liveSyncedRef = React.useRef(false);
  React.useEffect(() => {
    if (!unlocked || liveSyncedRef.current) return;
    liveSyncedRef.current = true;
    // Snapshot local state now. The fetch below is async (can take seconds when
    // GitHub rate-limits and we fall back to the raw CDN); if the user starts
    // editing before it resolves, we must NOT overwrite their in-progress work
    // with the older live copy — that silently reverted just-typed text.
    const snap = (s) => JSON.stringify([s.overrides || {}, s.overridesDesktop || {}, s.overridesMobile || {}]);
    const startSnapshot = snap(loadAdminState());
    (async () => {
      try {
        const live = await fetchLiveOverrides(loadPublishSettings());
        if (!live || typeof live !== "object") return;
        // Bail if anything was edited while the fetch was in flight.
        if (snap(loadAdminState()) !== startSnapshot) return;
        const liveCount = Object.keys(live.overrides || {}).length;
        const localCount = Object.keys(overrides || {}).length;
        if (liveCount < localCount) return; // keep local unpublished work
        setOverrides(live.overrides || {});
        setOverridesDesktop(live.overridesDesktop || {});
        setOverridesMobile(live.overridesMobile || {});
        setSectionOrder(live.sectionOrder || null);
        setElementOffsets(live.elementOffsets || {});
        setElementOffsetsDesktop(live.elementOffsetsDesktop || {});
        setElementOffsetsMobile(live.elementOffsetsMobile || {});
        setHiddenSections(Array.isArray(live.hiddenSections) ? live.hiddenSections : []);
        setVideoOrder(Array.isArray(live.videoOrder) ? live.videoOrder : null);
        setHiddenVideos(Array.isArray(live.hiddenVideos) ? live.hiddenVideos : []);
        setVideoItems(Array.isArray(live.videoItems) ? live.videoItems : null);
        setPodcastOrder(Array.isArray(live.podcastOrder) ? live.podcastOrder : null);
        setHiddenPodcasts(Array.isArray(live.hiddenPodcasts) ? live.hiddenPodcasts : []);
        setPodcastItems(Array.isArray(live.podcastItems) ? live.podcastItems : null);
        setLogoItems(Array.isArray(live.logoItems) ? live.logoItems : null);
        setHiddenLogos(Array.isArray(live.hiddenLogos) ? live.hiddenLogos : []);
        setGuestsRow1Items(Array.isArray(live.guestsRow1Items) ? live.guestsRow1Items : null);
        setHiddenGuestsRow1(Array.isArray(live.hiddenGuestsRow1) ? live.hiddenGuestsRow1 : []);
        setGuestsRow2Items(Array.isArray(live.guestsRow2Items) ? live.guestsRow2Items : null);
        setHiddenGuestsRow2(Array.isArray(live.hiddenGuestsRow2) ? live.hiddenGuestsRow2 : []);
        setLayerDesktop(live.layerDesktop && typeof live.layerDesktop === "object" ? live.layerDesktop : {});
        setLayerMobile(live.layerMobile && typeof live.layerMobile === "object" ? live.layerMobile : {});
      } catch (_) {
        // offline / rate-limited — keep local; publish guard still protects
      }
    })();
  }, [unlocked, overrides]);

  React.useEffect(() => {
    saveAdminState({ unlocked, overrides, overridesDesktop, overridesMobile, sectionOrder, elementOffsets, elementOffsetsDesktop, elementOffsetsMobile, hiddenSections, videoOrder, hiddenVideos, videoItems, podcastOrder, hiddenPodcasts, podcastItems, logoItems, hiddenLogos, guestsRow1Items, hiddenGuestsRow1, guestsRow2Items, hiddenGuestsRow2, layerDesktop, layerMobile, publishedVersions });
  }, [unlocked, overrides, overridesDesktop, overridesMobile, sectionOrder, elementOffsets, elementOffsetsDesktop, elementOffsetsMobile, hiddenSections, videoOrder, hiddenVideos, videoItems, podcastOrder, hiddenPodcasts, podcastItems, logoItems, hiddenLogos, guestsRow1Items, hiddenGuestsRow1, guestsRow2Items, hiddenGuestsRow2, layerDesktop, layerMobile, publishedVersions]);

  // mutual exclusion
  const setEditingTextSafe = React.useCallback((v) => {
    setEditingText(v);
    if (v) { setDraggingSections(false); setMovingElements(false); }
  }, []);
  const setDraggingSectionsSafe = React.useCallback((v) => {
    setDraggingSections(v);
    if (v) { setEditingText(false); setMovingElements(false); }
  }, []);
  const setMovingElementsSafe = React.useCallback((v) => {
    setMovingElements(v);
    if (v) { setEditingText(false); setDraggingSections(false); }
  }, []);

  const updateOverride = React.useCallback((id, text) => {
    const mode = editModeRef.current;
    if (mode === "mobile") {
      setOverridesMobile((prev) => ({ ...prev, [id]: text }));
    } else if (mode === "desktop") {
      setOverridesDesktop((prev) => ({ ...prev, [id]: text }));
    } else {
      // both → shared base, and clear any device-specific shadow for this id
      setOverrides((prev) => ({ ...prev, [id]: text }));
      setOverridesDesktop((prev) => { if (!(id in prev)) return prev; const n = { ...prev }; delete n[id]; return n; });
      setOverridesMobile((prev) => { if (!(id in prev)) return prev; const n = { ...prev }; delete n[id]; return n; });
    }
  }, []);

  const updateSectionOrder = React.useCallback((order) => {
    setLayeredField("sectionOrder", order);
  }, [setLayeredField]);

  // Merge a partial patch ({x,y} for a move, {s} for a scale) into an element's
  // offset entry in the layer that matches the current edit mode, preserving the
  // fields the patch doesn't touch (so moving keeps the scale and vice-versa).
  const patchElementEntry = React.useCallback((id, patch) => {
    const mode = editModeRef.current;
    const merge = (prev) => {
      const cur = prev[id] || { x: 0, y: 0 };
      return { ...prev, [id]: { ...cur, ...patch } };
    };
    if (mode === "mobile") {
      setElementOffsetsMobile(merge);
    } else if (mode === "desktop") {
      setElementOffsetsDesktop(merge);
    } else {
      setElementOffsets(merge);
      setElementOffsetsDesktop((prev) => { if (!(id in prev)) return prev; const n = { ...prev }; delete n[id]; return n; });
      setElementOffsetsMobile((prev) => { if (!(id in prev)) return prev; const n = { ...prev }; delete n[id]; return n; });
    }
  }, []);
  const updateElementOffset = React.useCallback((id, x, y) => patchElementEntry(id, { x, y }), [patchElementEntry]);
  const updateElementScale = React.useCallback((id, s) => patchElementEntry(id, { s }), [patchElementEntry]);
  // Full reset: force position + scale back to default. Writes an explicit
  // {x:0,y:0,s:1} override so it also cancels a value published in live-overrides
  // (deleting the local entry would let the live value show through again).
  const updateElementEntry = React.useCallback((id, patch) => patchElementEntry(id, patch), [patchElementEntry]);
  const resetElementOffset = React.useCallback((id) => patchElementEntry(id, { x: 0, y: 0, s: 1, lh: null, ls: null }), [patchElementEntry]);

  const toggleSectionHidden = React.useCallback((id) => toggleLayeredHidden("hiddenSections", id), [toggleLayeredHidden]);

  const updateVideoOrder = React.useCallback((order) => setLayeredField("videoOrder", order), [setLayeredField]);
  const toggleVideoHidden = React.useCallback((id) => toggleLayeredHidden("hiddenVideos", id), [toggleLayeredHidden]);
  const updateVideoItems = React.useCallback((items) => setLayeredField("videoItems", items), [setLayeredField]);

  const updatePodcastOrder = React.useCallback((order) => setLayeredField("podcastOrder", order), [setLayeredField]);
  const togglePodcastHidden = React.useCallback((id) => toggleLayeredHidden("hiddenPodcasts", id), [toggleLayeredHidden]);
  const updatePodcastItems = React.useCallback((items) => setLayeredField("podcastItems", items), [setLayeredField]);

  const updateLogoItems = React.useCallback((items) => setLayeredField("logoItems", items), [setLayeredField]);
  const toggleLogoHidden = React.useCallback((src) => toggleLayeredHidden("hiddenLogos", src), [toggleLayeredHidden]);

  const updateGuestsRow1Items = React.useCallback((items) => setLayeredField("guestsRow1Items", items), [setLayeredField]);
  const toggleGuestsRow1Hidden = React.useCallback((src) => toggleLayeredHidden("hiddenGuestsRow1", src), [toggleLayeredHidden]);

  const updateGuestsRow2Items = React.useCallback((items) => setLayeredField("guestsRow2Items", items), [setLayeredField]);
  const toggleGuestsRow2Hidden = React.useCallback((src) => toggleLayeredHidden("hiddenGuestsRow2", src), [toggleLayeredHidden]);

  // Snapshot current state into the versions list (cap at MAX_VERSIONS).
  // Reads fresh from localStorage to avoid stale React closure bugs (edits
  // made just before clicking Publish need to be included).
  const publishToLive = React.useCallback(async () => {
    const current = loadAdminState();
    // Sanitize at the publish boundary: even if a save path let editing junk
    // into localStorage, it must never reach the published file.
    const liveOverrides = deepStripEditingAttrs(current.overrides || {});
    const liveOverridesDesktop = deepStripEditingAttrs(current.overridesDesktop || {});
    const liveOverridesMobile = deepStripEditingAttrs(current.overridesMobile || {});
    const liveSectionOrder = current.sectionOrder;
    const liveElementOffsets = current.elementOffsets || {};
    const liveElementOffsetsDesktop = current.elementOffsetsDesktop || {};
    const liveElementOffsetsMobile = current.elementOffsetsMobile || {};
    const liveHiddenSections = current.hiddenSections || [];
    const liveVideoOrder = current.videoOrder || null;
    const liveHiddenVideos = current.hiddenVideos || [];
    const liveVideoItems = current.videoItems || null;
    const livePodcastOrder = current.podcastOrder || null;
    const liveHiddenPodcasts = current.hiddenPodcasts || [];
    const livePodcastItems = current.podcastItems || null;
    const liveLogoItems = current.logoItems || null;
    const liveHiddenLogos = current.hiddenLogos || [];
    const liveGuestsRow1Items = current.guestsRow1Items || null;
    const liveHiddenGuestsRow1 = current.hiddenGuestsRow1 || [];
    const liveGuestsRow2Items = current.guestsRow2Items || null;
    const liveHiddenGuestsRow2 = current.hiddenGuestsRow2 || [];
    const liveLayerDesktop = current.layerDesktop || {};
    const liveLayerMobile = current.layerMobile || {};

    const snapshot = {
      id: "v-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
      timestamp: new Date().toISOString(),
      label: new Date().toLocaleString("he-IL"),
      overrides: liveOverrides,
      overridesDesktop: liveOverridesDesktop,
      overridesMobile: liveOverridesMobile,
      sectionOrder: liveSectionOrder,
      elementOffsets: liveElementOffsets,
      elementOffsetsDesktop: liveElementOffsetsDesktop,
      elementOffsetsMobile: liveElementOffsetsMobile,
      hiddenSections: liveHiddenSections,
      videoOrder: liveVideoOrder,
      hiddenVideos: liveHiddenVideos,
      videoItems: liveVideoItems,
      podcastOrder: livePodcastOrder,
      hiddenPodcasts: liveHiddenPodcasts,
      podcastItems: livePodcastItems,
      logoItems: liveLogoItems,
      hiddenLogos: liveHiddenLogos,
      guestsRow1Items: liveGuestsRow1Items,
      hiddenGuestsRow1: liveHiddenGuestsRow1,
      guestsRow2Items: liveGuestsRow2Items,
      hiddenGuestsRow2: liveHiddenGuestsRow2,
      layerDesktop: liveLayerDesktop,
      layerMobile: liveLayerMobile,
    };
    setPublishedVersions((prev) => [snapshot, ...prev].slice(0, MAX_VERSIONS));

    // Try to actually push to GitHub
    const settings = loadPublishSettings();
    if (!settings.token) {
      window.dispatchEvent(new CustomEvent("cuts-publish-need-settings"));
      return { snapshot, published: false, reason: "missing-token" };
    }

    // Stale-publish guard: never silently overwrite live edits with an older
    // snapshot. If what's already live has more content than what we're about
    // to push (typical when publishing from a different browser/URL whose
    // localStorage is out of date), stop and require explicit confirmation.
    try {
      const live = await fetchLiveOverrides(settings);
      if (live && typeof live === "object") {
        const liveCount = Object.keys(live.overrides || {}).length;
        const newCount = Object.keys(liveOverrides || {}).length;
        if (liveCount > newCount) {
          const ok = window.confirm(
            `⚠️ עצור — סכנת מחיקת עריכות\n\n` +
            `בלייב כרגע יש ${liveCount} עריכות.\n` +
            `אתה עומד לפרסם ${newCount} בלבד.\n\n` +
            `פרסום עכשיו ימחק ${liveCount - newCount} עריכות שכבר חיות באתר.\n\n` +
            `זה קורה כשמפרסמים מדפדפן/כתובת אחרת מזו שבה ערכת ` +
            `(למשל localhost מול האתר האמיתי).\n\n` +
            `להמשיך ולדרוס בכל זאת?`
          );
          if (!ok) return { snapshot, published: false, reason: "stale-aborted" };
        }
      }
    } catch (_) {
      // Couldn't read live state (offline / rate-limit) — fall through and
      // publish; the GitHub sha check still prevents a blind clobber.
    }

    try {
      const payload = {
        version: 1,
        publishedAt: snapshot.timestamp,
        overrides: liveOverrides,
        overridesDesktop: liveOverridesDesktop,
        overridesMobile: liveOverridesMobile,
        sectionOrder: liveSectionOrder,
        elementOffsets: liveElementOffsets,
        elementOffsetsDesktop: liveElementOffsetsDesktop,
        elementOffsetsMobile: liveElementOffsetsMobile,
        hiddenSections: liveHiddenSections,
        videoOrder: liveVideoOrder,
        hiddenVideos: liveHiddenVideos,
        videoItems: liveVideoItems,
        podcastOrder: livePodcastOrder,
        hiddenPodcasts: liveHiddenPodcasts,
        podcastItems: livePodcastItems,
        logoItems: liveLogoItems,
        hiddenLogos: liveHiddenLogos,
        guestsRow1Items: liveGuestsRow1Items,
        hiddenGuestsRow1: liveHiddenGuestsRow1,
        guestsRow2Items: liveGuestsRow2Items,
        hiddenGuestsRow2: liveHiddenGuestsRow2,
        layerDesktop: liveLayerDesktop,
        layerMobile: liveLayerMobile,
      };
      // "Save to all variants" mode: push the same payload to every variant's
      // overrides file so shared content edits land on all 4 pages at once.
      // (Per-variant headlines live in code, not overrides, so they're safe.)
      let editAll = false;
      try { editAll = localStorage.getItem("cuts_edit_all_v1") === "1"; } catch (_) {}
      if (editAll) {
        const paths = ["live-overrides.json", "live-overrides-b.json", "live-overrides-c.json", "live-overrides-d.json"];
        let firstCommit = null;
        for (const p of paths) {
          const c = await pushToGitHub({ ...settings, path: p }, payload);
          if (!firstCommit) firstCommit = c;
        }
        return { snapshot, published: true, all: true, commitUrl: firstCommit && firstCommit.commit && firstCommit.commit.html_url };
      }
      const commit = await pushToGitHub(settings, payload);
      return { snapshot, published: true, commitUrl: commit.commit && commit.commit.html_url };
    } catch (err) {
      const msg = String(err.message || err);
      if (msg.startsWith("auth-")) {
        window.dispatchEvent(new CustomEvent("cuts-publish-need-settings", {
          detail: { reason: "auth", status: msg.replace("auth-", "") }
        }));
        return { snapshot, published: false, reason: "auth" };
      }
      console.error("[cuts-admin] publish failed:", err);
      return { snapshot, published: false, reason: msg };
    }
  }, []);

  const restoreVersion = React.useCallback((id) => {
    const v = publishedVersions.find((x) => x.id === id);
    if (!v) return;
    setOverrides(v.overrides || {});
    setOverridesDesktop(v.overridesDesktop || {});
    setOverridesMobile(v.overridesMobile || {});
    setSectionOrder(v.sectionOrder || null);
    setElementOffsets(v.elementOffsets || {});
    setElementOffsetsDesktop(v.elementOffsetsDesktop || {});
    setElementOffsetsMobile(v.elementOffsetsMobile || {});
    setHiddenSections(v.hiddenSections || []);
    setVideoOrder(v.videoOrder || null);
    setHiddenVideos(v.hiddenVideos || []);
    setVideoItems(v.videoItems || null);
    setPodcastOrder(v.podcastOrder || null);
    setHiddenPodcasts(v.hiddenPodcasts || []);
    setPodcastItems(v.podcastItems || null);
    setLogoItems(v.logoItems || null);
    setHiddenLogos(v.hiddenLogos || []);
    setGuestsRow1Items(v.guestsRow1Items || null);
    setHiddenGuestsRow1(v.hiddenGuestsRow1 || []);
    setGuestsRow2Items(v.guestsRow2Items || null);
    setHiddenGuestsRow2(v.hiddenGuestsRow2 || []);
    setLayerDesktop(v.layerDesktop || {});
    setLayerMobile(v.layerMobile || {});
  }, [publishedVersions]);

  const deleteVersion = React.useCallback((id) => {
    setPublishedVersions((prev) => prev.filter((v) => v.id !== id));
  }, []);

  const resetAll = React.useCallback(() => {
    setOverrides({});
    setOverridesDesktop({});
    setOverridesMobile({});
    setSectionOrder(null);
    setElementOffsets({});
    setElementOffsetsDesktop({});
    setElementOffsetsMobile({});
    setHiddenSections([]);
    setVideoOrder(null);
    setHiddenVideos([]);
    setVideoItems(null);
    setPodcastOrder(null);
    setHiddenPodcasts([]);
    setPodcastItems(null);
    setLogoItems(null);
    setHiddenLogos([]);
    setGuestsRow1Items(null);
    setHiddenGuestsRow1([]);
    setGuestsRow2Items(null);
    setHiddenGuestsRow2([]);
    setLayerDesktop({});
    setLayerMobile({});
    if (window.__cutsRestoreOriginals) window.__cutsRestoreOriginals();
    if (window.__cutsClearAllTransforms) window.__cutsClearAllTransforms();
  }, []);

  const exitAdmin = React.useCallback(() => {
    setUnlocked(false);
    setEditingText(false);
    setDraggingSections(false);
    setMovingElements(false);
  }, []);

  // Resolve a layered field for the editor's current view (which equals the
  // active edit mode's device). Modals + in-page admin UI read these so they
  // always show/edit the layer matching the chosen mode.
  const editViewLayer = previewDevice === "mobile" ? layerMobile : layerDesktop;
  const pick = (field, baseVal) => (field in editViewLayer ? editViewLayer[field] : baseVal);
  // Raw base values (for app.jsx to resolve by the live viewport, not editMode).
  const contentBase = {
    sectionOrder, hiddenSections,
    videoOrder, hiddenVideos, videoItems,
    podcastOrder, hiddenPodcasts, podcastItems,
    logoItems, hiddenLogos,
    guestsRow1Items, hiddenGuestsRow1,
    guestsRow2Items, hiddenGuestsRow2,
  };

  return {
    unlocked,
    editingText,
    draggingSections,
    movingElements,
    overrides,
    overridesDesktop,
    overridesMobile,
    elementOffsets,
    elementOffsetsDesktop,
    elementOffsetsMobile,
    // Layered list/section fields — exposed resolved for the active edit view.
    sectionOrder: pick("sectionOrder", sectionOrder),
    hiddenSections: pick("hiddenSections", hiddenSections),
    videoOrder: pick("videoOrder", videoOrder),
    hiddenVideos: pick("hiddenVideos", hiddenVideos),
    videoItems: pick("videoItems", videoItems),
    podcastOrder: pick("podcastOrder", podcastOrder),
    hiddenPodcasts: pick("hiddenPodcasts", hiddenPodcasts),
    podcastItems: pick("podcastItems", podcastItems),
    logoItems: pick("logoItems", logoItems),
    hiddenLogos: pick("hiddenLogos", hiddenLogos),
    guestsRow1Items: pick("guestsRow1Items", guestsRow1Items),
    hiddenGuestsRow1: pick("hiddenGuestsRow1", hiddenGuestsRow1),
    guestsRow2Items: pick("guestsRow2Items", guestsRow2Items),
    hiddenGuestsRow2: pick("hiddenGuestsRow2", hiddenGuestsRow2),
    // Raw layers + base for viewport-based resolution on the live site.
    contentBase,
    layerDesktop,
    layerMobile,
    publishedVersions,
    previewDevice,
    editMode,
    setEditMode,
    setEditingText: setEditingTextSafe,
    setDraggingSections: setDraggingSectionsSafe,
    setMovingElements: setMovingElementsSafe,
    updateOverride,
    updateSectionOrder,
    updateElementOffset,
    updateElementScale,
    updateElementEntry,
    resetElementOffset,
    toggleSectionHidden,
    updateVideoOrder,
    toggleVideoHidden,
    updateVideoItems,
    updatePodcastOrder,
    togglePodcastHidden,
    updatePodcastItems,
    updateLogoItems,
    toggleLogoHidden,
    updateGuestsRow1Items,
    toggleGuestsRow1Hidden,
    updateGuestsRow2Items,
    toggleGuestsRow2Hidden,
    publishToLive,
    restoreVersion,
    deleteVersion,
    resetAll,
    exitAdmin,
  };
}

window.useAdminMode = useAdminMode;

// ---------- edit-id computation ----------

// Where an edited element's id starts from. Ids saved before December 2026 start with "sec:" and
// "root". They were counted on the page as it was then, and would land here on other elements, so
// they no longer find any: the words they held now stand in the code.
const SECTION_ANCHOR = "part:";
const PAGE_ANCHOR = "page";

// An edit belongs to the words it replaced: new words in the code win over it.
function textHash(text) {
  let h = 0;
  for (const letter of text.trim().slice(0, 60)) h = (h * 31 + letter.charCodeAt(0)) | 0;
  return (h >>> 0).toString(16).padStart(8, "0");
}

function computeEditId(el) {
  if (!el || el.nodeType !== 1) return null;
  const root = document.getElementById("root");
  if (!root) return null;
  // Walk up to the nearest [data-section-id] ancestor — that's our anchor.
  // The path BELOW the section is stable across hidden/reordered sections,
  // unlike the path from #root which shifts every time the layout changes.
  const sectionAncestor = el.closest("[data-section-id]");
  const anchor = sectionAncestor || root;
  const anchorTag = sectionAncestor
    ? `${SECTION_ANCHOR}${sectionAncestor.getAttribute("data-section-id")}`
    : PAGE_ANCHOR;
  const parts = [];
  let cur = el;
  while (cur && cur !== anchor && cur.parentElement) {
    const parent = cur.parentElement;
    const siblings = Array.from(parent.children).filter(
      (c) => c.tagName === cur.tagName
    );
    const idx = siblings.indexOf(cur);
    parts.unshift(`${cur.tagName.toLowerCase()}[${idx}]`);
    cur = parent;
  }
  const path = parts.join(">");
  const text = el.getAttribute("data-edit-original") || el.textContent || "";
  return `${anchorTag}>${path}#h:${textHash(text)}`;
}

window.__cutsComputeEditId = computeEditId;

// ---------- editable element identification ----------

// Tags we never tag as editable (decorative / structural / media)
const NON_EDITABLE_TAGS = new Set([
  "SCRIPT", "STYLE", "BR", "HR", "META", "LINK",
  "INPUT", "TEXTAREA", "SELECT", "OPTION", "PROGRESS", "METER",
  "IMG", "VIDEO", "AUDIO", "PICTURE", "SOURCE", "TRACK", "CANVAS",
  "SVG", "PATH", "CIRCLE", "RECT", "ELLIPSE", "LINE", "POLYGON",
  "POLYLINE", "USE", "DEFS", "G", "TEXT", "TSPAN", "FOREIGNOBJECT",
  "MASK", "CLIPPATH", "PATTERN", "FILTER", "STOP", "LINEARGRADIENT",
  "RADIALGRADIENT", "SYMBOL", "MARKER", "TITLE", "DESC",
]);

function isLeafTextElement(el) {
  if (!el || el.nodeType !== 1) return false;
  // tagName for HTML is uppercase, for SVG it's lowercase — normalize.
  if (NON_EDITABLE_TAGS.has(el.tagName.toUpperCase())) return false;
  // Anything inside an <svg> is decorative graphics, not editable text.
  if (el.closest("svg")) return false;
  if (el.closest(".admin-button, .admin-toolbar, .admin-modal-backdrop, .admin-modal")) return false;
  // Legal docs (terms / privacy / accessibility) are the single source of truth
  // in legal.jsx. Never let them be captured as editable or overridden — a stale
  // override would otherwise shadow the canonical text on every publish.
  if (el.closest(".legal-backdrop, .legal-modal")) return false;
  // The words beside the offers box are stored with every lead as they stand in the code.
  if (el.closest("[data-fixed-text]")) return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (el.getAttribute("contenteditable") === "false") return false;
  // Must have at least one DIRECT text-node child with non-whitespace content.
  // (children may also include element children — we still allow it; the user
  // gets to pick the edit target by clicking the right spot.)
  const hasDirectText = Array.from(el.childNodes).some(
    (n) => n.nodeType === 3 && (n.textContent || "").trim().length > 0
  );
  if (!hasDirectText) return false;
  return true;
}

function getAllEditableElements() {
  const root = document.getElementById("root");
  if (!root) return [];
  return Array.from(root.querySelectorAll("*")).filter(isLeafTextElement);
}

window.__cutsGetEditableElements = getAllEditableElements;

// ---------- apply overrides to DOM ----------

// Apply an override to an element WITHOUT tearing down its DOM subtree when the
// value is plain text. iOS WebKit cancels the synthesized click after touchend
// if the tapped element's nodes are destroyed in the meantime — and `innerHTML =`
// always destroys + recreates children. Because React re-renders revert the text
// back to the JSX value, the old code rewrote innerHTML on every observer tick,
// racing every tap (the "tap 3x fast to make the button work" bug).
//
// Here we instead edit the existing text node in place (nodeValue), which keeps
// every node alive, and short-circuit when the text is already correct so a
// settled page never mutates again. innerHTML is only used as a fallback for
// genuine HTML overrides on non-interactive elements.
// Strip inline-editing artifacts from a saved override HTML string. While the
// admin edits text, child spans carry contenteditable/spellcheck/data-edit-*
// attributes; persistEditToStorage captured el.innerHTML verbatim, so these
// leaked into the published overrides. On the live site, applyOverrideContent
// re-injects them via innerHTML (bypassing setAttribute), then refresh() rips
// contenteditable back off ~300x/sec — a toggle storm that cancels native input
// focus on iOS (the "tap 3x to focus a field" bug). Removing them on both save
// and apply ends the storm even for already-poisoned published data.
function stripEditingAttrs(html) {
  if (typeof html !== "string" || html.indexOf("=") === -1) return html;
  return html.replace(
    /\s+(?:contenteditable|spellcheck|data-edit-id|data-edit-original|data-edit-original-html|data-move-id)="[^"]*"/gi,
    ""
  );
}
window.__cutsStripEditingAttrs = stripEditingAttrs;

// Deep-sanitize every string in a nested structure (override maps hold HTML
// keyed by selector). Used as a last line of defense at the publish boundary so
// a poisoned value in localStorage can never reach live-overrides.json — which
// would trip the build guard and block the deploy.
function deepStripEditingAttrs(value) {
  if (typeof value === "string") return stripEditingAttrs(value);
  if (Array.isArray(value)) return value.map(deepStripEditingAttrs);
  if (value && typeof value === "object") {
    const out = {};
    for (const k in value) out[k] = deepStripEditingAttrs(value[k]);
    return out;
  }
  return value;
}

function applyOverrideContent(el, desired) {
  desired = stripEditingAttrs(desired);
  const isPlainText = !/[<&]/.test(String(desired));
  if (isPlainText) {
    const elementChildren = el.children.length; // element nodes only (not text)
    // Buttons must NEVER be torn down by innerHTML — iOS WebKit cancels the tap's
    // synthesized click if the button's nodes are destroyed between touchstart and
    // touchend. Even when a button has element children (e.g. a decorative arrow
    // <span>), edit only its direct text node in place and leave the children alone.
    const isInteractive = el.tagName === "BUTTON" || el.tagName === "A" || el.closest("button, a");
    if (elementChildren === 0 || isInteractive) {
      if (el.textContent === desired) return; // already correct → no DOM mutation
      const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === 3);
      if (textNodes.length === 0) {
        el.appendChild(document.createTextNode(desired));
      } else {
        textNodes[0].nodeValue = desired; // edit in place — node survives the tap
        for (let i = 1; i < textNodes.length; i++) textNodes[i].nodeValue = "";
      }
      el.__ovDesired = desired;
      return;
    }
  }
  // Fallback: real HTML or mixed text+element content. Keep the cached guard so
  // we don't rewrite on every tick, accepting that interactive children here are
  // rare (e.g. the accessibility widget rows, not the page's CTA / form buttons).
  //
  // The guard has to compare against the element's HTML WITHOUT the editing
  // attributes. The same sweep that writes this innerHTML then stamps
  // data-edit-id / data-edit-original onto the child spans inside it, which
  // changes el.innerHTML; comparing the raw read-back therefore failed on every
  // pass, the override was rewritten, the stamps were wiped, the write fired
  // the MutationObserver, and the sweep ran again — a closed loop at ~17Hz on
  // 16 elements, for as long as the page was open. Stripping the stamps before
  // comparing is what breaks it: the content is then equal when it is equal.
  const current = stripEditingAttrs(el.innerHTML);
  if (el.__ovDesired !== desired || el.__ovApplied !== current) {
    el.innerHTML = desired;
    el.__ovDesired = desired;
    el.__ovApplied = stripEditingAttrs(el.innerHTML); // normalized, stamp-free
  }
}

function applyOverridesToDOM(overrides) {
  if (!overrides) overrides = {};
  const elements = getAllEditableElements();
  for (const el of elements) {
    // Skip the element currently being edited — never overwrite the user's cursor
    if (document.activeElement === el) continue;
    // Capture original text + html the first time we see this element.
    if (!el.hasAttribute("data-edit-original")) {
      el.setAttribute("data-edit-original", el.textContent || "");
    }
    if (el.dataset.editOriginalHtml == null) {
      el.dataset.editOriginalHtml = el.innerHTML;
    }
    const id = computeEditId(el);
    if (!id) continue;
    // Only write when the value actually changes. setAttribute always emits a
    // MutationObserver record even when the value is identical — and because this
    // runs ~20x/sec (the observer re-fires on the Hero waveform's ticks), an
    // unconditional write floods the page with attribute mutations. On iOS that
    // storm cancels the native focus on form inputs/checkbox mid-tap (the "tap
    // 3x to focus a field" bug). The text overrides below are already guarded;
    // this is the last unconditional writer.
    if (el.getAttribute("data-edit-id") !== id) el.setAttribute("data-edit-id", id);
    if (Object.prototype.hasOwnProperty.call(overrides, id)) {
      const desired = overrides[id];
      // Ignore blank overrides — they'd wipe the element's real content, which
      // is almost always an accident from an empty edit. Leave the original.
      const visible = String(desired == null ? "" : desired)
        .replace(/<[^>]*>/g, "").replace(/&nbsp;/g, "").trim();
      if (visible !== "") {
        applyOverrideContent(el, desired);
      }
    }
    // Do NOT auto-restore non-overridden elements during normal renders —
    // that would clobber in-progress edits. Reset is handled separately via
    // restoreOriginals() in admin.resetAll.
  }
}

function restoreOriginals() {
  const elements = getAllEditableElements();
  for (const el of elements) {
    if (document.activeElement === el) continue; // never wipe an in-progress edit
    const originalHtml = el.dataset.editOriginalHtml;
    if (originalHtml != null && el.innerHTML !== originalHtml) {
      el.innerHTML = originalHtml;
    }
  }
}

window.__cutsRestoreOriginals = restoreOriginals;

window.__cutsApplyOverrides = applyOverridesToDOM;

// ---------- Password Modal ----------

function AdminPasswordModal() {
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState("");
  const inputRef = React.useRef(null);

  React.useEffect(() => {
    const onPrompt = () => {
      setValue("");
      setError("");
      setOpen(true);
      setTimeout(() => inputRef.current && inputRef.current.focus(), 50);
    };
    window.addEventListener("cuts-admin-prompt", onPrompt);
    return () => window.removeEventListener("cuts-admin-prompt", onPrompt);
  }, []);

  if (!open) return null;

  const submit = async () => {
    const result = await verifyPasswordAndUnlock(value);
    if (result.ok) {
      setOpen(false);
      return;
    }
    if (result.reason === "wrong") setError("סיסמה שגויה");
    else if (result.reason === "crypto") setError("Crypto API לא זמין. השתמש ב־http://localhost");
    else setError("");
  };

  const onKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); submit(); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  };

  return React.createElement("div", {
    className: "admin-modal-backdrop",
    onClick: () => setOpen(false)
  },
    React.createElement("div", {
      className: "admin-modal",
      onClick: (e) => e.stopPropagation(),
      dir: "rtl"
    },
      React.createElement("h3", { className: "admin-modal__title" }, "כניסת מנהל"),
      React.createElement("input", {
        ref: inputRef,
        type: "password",
        className: "admin-modal__input",
        placeholder: "סיסמה",
        value: value,
        onChange: (e) => setValue(e.target.value),
        onKeyDown: onKey,
        autoComplete: "off"
      }),
      error && React.createElement("div", { className: "admin-modal__error" }, error),
      React.createElement("div", { className: "admin-modal__actions" },
        React.createElement("button", { type: "button", className: "admin-modal__btn admin-modal__btn--ghost", onClick: () => setOpen(false) }, "ביטול"),
        React.createElement("button", { type: "button", className: "admin-modal__btn admin-modal__btn--primary", onClick: submit }, "כניסה")
      )
    )
  );
}

window.AdminPasswordModal = AdminPasswordModal;

// ---------- Versions Modal ----------

function AdminVersionsModal({ admin }) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("cuts-admin-versions", onOpen);
    return () => window.removeEventListener("cuts-admin-versions", onOpen);
  }, []);

  if (!open) return null;

  const versions = admin.publishedVersions || [];

  return React.createElement("div", {
    className: "admin-modal-backdrop",
    onClick: () => setOpen(false)
  },
    React.createElement("div", {
      className: "admin-modal admin-modal--wide",
      onClick: (e) => e.stopPropagation(),
      dir: "rtl"
    },
      React.createElement("h3", { className: "admin-modal__title" }, "ניהול גרסאות"),
      React.createElement("p", { className: "admin-modal__hint" },
        versions.length === 0
          ? "עוד לא העלית גרסה ללייב. לחץ על \"העלאה ללייב\" כדי לשמור snapshot."
          : `${versions.length} גרסאות אחרונות. שחזור מחיל את ה־snapshot על המצב הנוכחי.`
      ),
      versions.length > 0 && React.createElement("ul", { className: "admin-versions" },
        versions.map((v) =>
          React.createElement("li", { key: v.id, className: "admin-versions__row" },
            React.createElement("div", { className: "admin-versions__info" },
              React.createElement("div", { className: "admin-versions__label" }, v.label),
              React.createElement("div", { className: "admin-versions__meta" },
                `${Object.keys(v.overrides || {}).length} עריכות · ` +
                `${Object.keys(v.elementOffsets || {}).length} הזזות · ` +
                `${(v.hiddenSections || []).length} מוסתרים`
              )
            ),
            React.createElement("div", { className: "admin-versions__actions" },
              React.createElement("button", {
                type: "button",
                className: "admin-versions__btn",
                onClick: () => {
                  if (window.confirm("לשחזר את הגרסה הזאת? המצב הנוכחי יוחלף.")) {
                    admin.restoreVersion(v.id);
                    setOpen(false);
                  }
                }
              }, "שחזר"),
              React.createElement("button", {
                type: "button",
                className: "admin-versions__btn admin-versions__btn--danger",
                onClick: () => {
                  if (window.confirm("למחוק את הגרסה הזאת?")) admin.deleteVersion(v.id);
                }
              }, "מחק")
            )
          )
        )
      ),
      React.createElement("div", { className: "admin-modal__actions" },
        React.createElement("button", {
          type: "button",
          className: "admin-modal__btn admin-modal__btn--primary",
          onClick: () => setOpen(false)
        }, "סגור")
      )
    )
  );
}

window.AdminVersionsModal = AdminVersionsModal;

// ---------- Media link parsers ----------

function parseYouTubeId(input) {
  const s = String(input || "").trim();
  if (!s) return "";
  let m;
  if ((m = s.match(/[?&]v=([^&#]+)/))) return m[1];
  if ((m = s.match(/youtu\.be\/([^?&#/]+)/))) return m[1];
  if ((m = s.match(/\/embed\/([^?&#/]+)/))) return m[1];
  if ((m = s.match(/\/shorts\/([^?&#/]+)/))) return m[1];
  if ((m = s.match(/\/live\/([^?&#/]+)/))) return m[1];
  return s; // assume raw id
}

function parseVimeoId(input) {
  const s = String(input || "").trim();
  if (!s) return "";
  let m;
  if ((m = s.match(/vimeo\.com\/(?:video\/)?(\d+)/))) return m[1];
  if ((m = s.match(/player\.vimeo\.com\/video\/(\d+)/))) return m[1];
  if ((m = s.match(/(\d{6,})/))) return m[1];
  return s;
}

// ---------- Videos Manager Modal (testimonials · Vimeo) ----------

function AdminVideosModal({ admin }) {
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState([]);

  const derive = React.useCallback(() => {
    const all = (window.__cutsTestimonialVideos || []).slice();
    const byId = new Map(all.map((v) => [v.vimeoId, v]));
    const ord = Array.isArray(admin.videoOrder) ? admin.videoOrder : null;
    let list = all;
    if (ord && ord.length) {
      const seen = new Set();
      list = [];
      for (const id of ord) { if (byId.has(id) && !seen.has(id)) { list.push(byId.get(id)); seen.add(id); } }
      for (const v of all) if (!seen.has(v.vimeoId)) list.push(v);
    }
    return list.map((v) => ({ vimeoId: v.vimeoId || "", name: v.name || "", role: v.role || "" }));
  }, [admin.videoOrder]);

  React.useEffect(() => {
    const onOpen = () => {
      const base = Array.isArray(admin.videoItems) && admin.videoItems.length
        ? admin.videoItems.map((v) => ({ vimeoId: v.vimeoId || "", name: v.name || "", role: v.role || "" }))
        : derive();
      setItems(base);
      setOpen(true);
    };
    window.addEventListener("cuts-admin-videos", onOpen);
    return () => window.removeEventListener("cuts-admin-videos", onOpen);
  }, [admin.videoItems, derive]);

  if (!open) return null;

  const hidden = new Set(admin.hiddenVideos || []);
  const sync = (next) => { setItems(next); admin.updateVideoItems(next); };
  const setId = (i, val) => { const n = items.slice(); n[i] = { ...n[i], vimeoId: parseVimeoId(val) }; sync(n); };
  const setName = (i, val) => { const n = items.slice(); n[i] = { ...n[i], name: val }; sync(n); };
  const setRole = (i, val) => { const n = items.slice(); n[i] = { ...n[i], role: val }; sync(n); };
  const move = (i, dir) => {
    const t = i + dir; if (t < 0 || t >= items.length) return;
    const n = items.slice(); const tmp = n[i]; n[i] = n[t]; n[t] = tmp; sync(n);
  };
  const del = (i) => { if (window.confirm("למחוק את הסרטון הזה?")) sync(items.filter((_, x) => x !== i)); };
  const add = () => { sync([...items, { vimeoId: "", name: "", role: "" }]); };

  const inputStyle = {
    width: "100%", padding: "7px 10px", borderRadius: 8,
    border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.04)",
    color: "#fff", font: "600 12px var(--font)", direction: "ltr", textAlign: "left",
  };

  return (
    <div className="admin-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="admin-modal admin-modal--wide" onClick={(e) => e.stopPropagation()} dir="rtl">
        <h3 className="admin-modal__title">ניהול סרטוני עדויות</h3>
        <p className="admin-modal__hint">
          ערוך קישור Vimeo, סדר, הסתר או מחק. "➕ הוסף קישור" מוסיף סרטון חדש. שינויים נשמרים אוטומטית — לחץ "העלאה ללייב" כדי לפרסם.
        </p>
        <ul className="admin-videos">
          {items.map((v, idx) => {
            const isHidden = hidden.has(v.vimeoId);
            return (
              <li key={idx} className={"admin-videos__row" + (isHidden ? " is-hidden" : "")}>
                <span className="admin-videos__idx">{idx + 1}</span>
                <div className="admin-videos__info" style={{ gap: 6 }}>
                  <input
                    style={inputStyle}
                    value={v.vimeoId}
                    placeholder="https://vimeo.com/123456789 או ID"
                    onChange={(e) => setId(idx, e.target.value)} />
                  <input
                    style={{ ...inputStyle, direction: "rtl", textAlign: "right", opacity: 0.85 }}
                    value={v.name}
                    placeholder="שם הלקוח (אופציונלי)"
                    onChange={(e) => setName(idx, e.target.value)} />
                  <input
                    style={{ ...inputStyle, direction: "rtl", textAlign: "right", opacity: 0.85 }}
                    value={v.role || ""}
                    placeholder="תפקיד / שורה שנייה (אופציונלי)"
                    onChange={(e) => setRole(idx, e.target.value)} />
                </div>
                <div className="admin-videos__actions">
                  <button type="button" className="admin-videos__btn" disabled={idx === 0} title="הזז למעלה" onClick={() => move(idx, -1)}>↑</button>
                  <button type="button" className="admin-videos__btn" disabled={idx === items.length - 1} title="הזז למטה" onClick={() => move(idx, 1)}>↓</button>
                  <button type="button" className={"admin-videos__btn" + (isHidden ? " is-on" : "")} title={isHidden ? "הצג" : "הסתר"} onClick={() => { admin.toggleVideoHidden(v.vimeoId); }}>{isHidden ? "מוסתר" : "מוצג"}</button>
                  <button type="button" className="admin-videos__btn is-on" title="מחק" onClick={() => del(idx)}>✕</button>
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" className="admin-modal__btn admin-modal__btn--ghost" style={{ marginBottom: 14 }} onClick={add}>➕ הוסף קישור</button>
        <div className="admin-modal__actions">
          <button
            type="button"
            className="admin-modal__btn admin-modal__btn--ghost"
            onClick={() => {
              if (window.confirm("לאפס את רשימת הסרטונים וההסתרות לברירת מחדל?")) {
                admin.updateVideoItems(null);
                (admin.hiddenVideos || []).slice().forEach((id) => admin.toggleVideoHidden(id));
                setItems(derive());
              }
            }}>איפוס</button>
          <button type="button" className="admin-modal__btn admin-modal__btn--primary" onClick={() => setOpen(false)}>סגור</button>
        </div>
      </div>
    </div>
  );
}

window.AdminVideosModal = AdminVideosModal;

// ---------- Podcasts Manager Modal (Results · YouTube) ----------

function AdminPodcastsModal({ admin }) {
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState([]);

  const derive = React.useCallback(() => {
    const all = (window.__cutsPodcastVideos || []).slice();
    const byId = new Map(all.map((v) => [v.youtubeId, v]));
    const ord = Array.isArray(admin.podcastOrder) ? admin.podcastOrder : null;
    let list = all;
    if (ord && ord.length) {
      const seen = new Set();
      list = [];
      for (const id of ord) { if (byId.has(id) && !seen.has(id)) { list.push(byId.get(id)); seen.add(id); } }
      for (const v of all) if (!seen.has(v.youtubeId)) list.push(v);
    }
    return list.map((v) => ({ youtubeId: v.youtubeId || "", title: v.title || "" }));
  }, [admin.podcastOrder]);

  React.useEffect(() => {
    const onOpen = () => {
      const base = Array.isArray(admin.podcastItems) && admin.podcastItems.length
        ? admin.podcastItems.map((v) => ({ youtubeId: v.youtubeId || "", title: v.title || "" }))
        : derive();
      setItems(base);
      setOpen(true);
    };
    window.addEventListener("cuts-admin-podcasts", onOpen);
    return () => window.removeEventListener("cuts-admin-podcasts", onOpen);
  }, [admin.podcastItems, derive]);

  if (!open) return null;

  const hidden = new Set(admin.hiddenPodcasts || []);
  const sync = (next) => { setItems(next); admin.updatePodcastItems(next); };
  const setId = (i, val) => { const n = items.slice(); n[i] = { ...n[i], youtubeId: parseYouTubeId(val) }; sync(n); };
  const move = (i, dir) => {
    const t = i + dir; if (t < 0 || t >= items.length) return;
    const n = items.slice(); const tmp = n[i]; n[i] = n[t]; n[t] = tmp; sync(n);
  };
  const del = (i) => { if (window.confirm("למחוק את הפרק הזה?")) sync(items.filter((_, x) => x !== i)); };
  const add = () => { sync([...items, { youtubeId: "", title: "" }]); };

  const inputStyle = {
    width: "100%", padding: "7px 10px", borderRadius: 8,
    border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.04)",
    color: "#fff", font: "600 12px var(--font)", direction: "ltr", textAlign: "left",
  };

  return (
    <div className="admin-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="admin-modal admin-modal--wide" onClick={(e) => e.stopPropagation()} dir="rtl">
        <h3 className="admin-modal__title">ניהול פרקי פודקאסט</h3>
        <p className="admin-modal__hint">
          ערוך קישור YouTube, סדר, הסתר או מחק. "➕ הוסף קישור" מוסיף פרק חדש. שינויים נשמרים אוטומטית — לחץ "העלאה ללייב" כדי לפרסם.
        </p>
        <ul className="admin-videos">
          {items.map((v, idx) => {
            const isHidden = hidden.has(v.youtubeId);
            return (
              <li key={idx} className={"admin-videos__row" + (isHidden ? " is-hidden" : "")}>
                <span className="admin-videos__idx">{idx + 1}</span>
                <div className="admin-videos__info">
                  <input
                    style={inputStyle}
                    value={v.youtubeId}
                    placeholder="https://www.youtube.com/watch?v=... או ID"
                    onChange={(e) => setId(idx, e.target.value)} />
                </div>
                <div className="admin-videos__actions">
                  <button type="button" className="admin-videos__btn" disabled={idx === 0} title="הזז למעלה" onClick={() => move(idx, -1)}>↑</button>
                  <button type="button" className="admin-videos__btn" disabled={idx === items.length - 1} title="הזז למטה" onClick={() => move(idx, 1)}>↓</button>
                  <button type="button" className={"admin-videos__btn" + (isHidden ? " is-on" : "")} title={isHidden ? "הצג" : "הסתר"} onClick={() => { admin.togglePodcastHidden(v.youtubeId); }}>{isHidden ? "מוסתר" : "מוצג"}</button>
                  <button type="button" className="admin-videos__btn is-on" title="מחק" onClick={() => del(idx)}>✕</button>
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" className="admin-modal__btn admin-modal__btn--ghost" style={{ marginBottom: 14 }} onClick={add}>➕ הוסף קישור</button>
        <div className="admin-modal__actions">
          <button
            type="button"
            className="admin-modal__btn admin-modal__btn--ghost"
            onClick={() => {
              if (window.confirm("לאפס את רשימת הפרקים וההסתרות לברירת מחדל?")) {
                admin.updatePodcastItems(null);
                (admin.hiddenPodcasts || []).slice().forEach((id) => admin.togglePodcastHidden(id));
                setItems(derive());
              }
            }}>איפוס</button>
          <button type="button" className="admin-modal__btn admin-modal__btn--primary" onClick={() => setOpen(false)}>סגור</button>
        </div>
      </div>
    </div>
  );
}

window.AdminPodcastsModal = AdminPodcastsModal;

// ---------- Logos Manager Modal (Clients · static assets + remote URLs) ----------

function AdminLogosModal({ admin }) {
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState([]);

  // Default = whatever the BoldVariation exposed (built-in client logos).
  // Each item is just { src }. Filename or remote URL — both fine.
  const derive = React.useCallback(() => {
    const all = (window.__cutsClientLogos || []).slice();
    return all.map((l) => ({ src: l.src || l.file || "" }));
  }, []);

  React.useEffect(() => {
    const onOpen = () => {
      const base = Array.isArray(admin.logoItems) && admin.logoItems.length
        ? admin.logoItems.map((v) => ({ src: v.src || "" }))
        : derive();
      setItems(base);
      setOpen(true);
    };
    window.addEventListener("cuts-admin-logos", onOpen);
    return () => window.removeEventListener("cuts-admin-logos", onOpen);
  }, [admin.logoItems, derive]);

  if (!open) return null;

  const hidden = new Set(admin.hiddenLogos || []);
  const sync = (next) => { setItems(next); admin.updateLogoItems(next); };
  const move = (i, dir) => {
    const t = i + dir; if (t < 0 || t >= items.length) return;
    const n = items.slice(); const tmp = n[i]; n[i] = n[t]; n[t] = tmp; sync(n);
  };
  const del = (i) => { if (window.confirm("למחוק את הלוגו הזה?")) sync(items.filter((_, x) => x !== i)); };
  const add = () => {
    const url = window.prompt("הדבק קישור לתמונה (PNG/SVG):");
    if (!url || !url.trim()) return;
    sync([...items, { src: url.trim() }]);
  };

  return (
    <div className="admin-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="admin-modal admin-modal--wide" onClick={(e) => e.stopPropagation()} dir="rtl">
        <h3 className="admin-modal__title">ניהול לוגואים</h3>
        <p className="admin-modal__hint">
          סדר, הסתר או מחק לוגואים. "➕ הוסף לוגו" מאפשר להוסיף לוגו חדש מקישור (PNG/SVG). שינויים נשמרים אוטומטית — לחץ "העלאה ללייב" כדי לפרסם.
        </p>
        <ul className="admin-videos">
          {items.map((v, idx) => {
            const isHidden = hidden.has(v.src);
            return (
              <li key={idx} className={"admin-videos__row" + (isHidden ? " is-hidden" : "")}>
                <span className="admin-videos__idx">{idx + 1}</span>
                <div className="admin-videos__info" style={{ alignItems: "center", justifyContent: "center", minHeight: 56 }}>
                  {v.src ? (
                    <img
                      src={v.src}
                      alt=""
                      style={{
                        maxHeight: 44, maxWidth: 160, objectFit: "contain",
                        opacity: isHidden ? 0.35 : 0.92, filter: "brightness(1.1)",
                      }}
                    />
                  ) : (
                    <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 12 }}>ללא תמונה</span>
                  )}
                </div>
                <div className="admin-videos__actions">
                  <button type="button" className="admin-videos__btn" disabled={idx === 0} title="הזז למעלה" onClick={() => move(idx, -1)}>↑</button>
                  <button type="button" className="admin-videos__btn" disabled={idx === items.length - 1} title="הזז למטה" onClick={() => move(idx, 1)}>↓</button>
                  <button type="button" className={"admin-videos__btn" + (isHidden ? " is-on" : "")} title={isHidden ? "הצג" : "הסתר"} onClick={() => { admin.toggleLogoHidden(v.src); }}>{isHidden ? "מוסתר" : "מוצג"}</button>
                  <button type="button" className="admin-videos__btn is-on" title="מחק" onClick={() => del(idx)}>✕</button>
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" className="admin-modal__btn admin-modal__btn--ghost" style={{ marginBottom: 14 }} onClick={add}>➕ הוסף לוגו</button>
        <div className="admin-modal__actions">
          <button
            type="button"
            className="admin-modal__btn admin-modal__btn--ghost"
            onClick={() => {
              if (window.confirm("לאפס את רשימת הלוגואים וההסתרות לברירת מחדל?")) {
                admin.updateLogoItems(null);
                (admin.hiddenLogos || []).slice().forEach((src) => admin.toggleLogoHidden(src));
                setItems(derive());
              }
            }}>איפוס</button>
          <button type="button" className="admin-modal__btn admin-modal__btn--primary" onClick={() => setOpen(false)}>סגור</button>
        </div>
      </div>
    </div>
  );
}

window.AdminLogosModal = AdminLogosModal;

// ---------- Guests Manager Modal (Row 1 podcast guest images) ----------

function AdminGuestsModal({ admin }) {
  const [open, setOpen] = React.useState(false);
  const [row, setRow] = React.useState(1); // 1 or 2
  const [items, setItems] = React.useState([]);
  const [dragIdx, setDragIdx] = React.useState(null);
  const [dropIdx, setDropIdx] = React.useState(null);

  // Row-specific accessors. Row 1 = portrait 9:16 tiles on the site (source
  // 16:9 → cropped to a 9:16 strip). Row 2 = landscape 16:9 tiles (source
  // and tile share aspect, no cropping needed).
  const adminItems = row === 1 ? admin.guestsRow1Items : admin.guestsRow2Items;
  const adminHidden = row === 1 ? admin.hiddenGuestsRow1 : admin.hiddenGuestsRow2;
  const updateItems = row === 1 ? admin.updateGuestsRow1Items : admin.updateGuestsRow2Items;
  const toggleHidden = row === 1 ? admin.toggleGuestsRow1Hidden : admin.toggleGuestsRow2Hidden;
  const defaultsKey = row === 1 ? "__cutsGuestsRow1" : "__cutsGuestsRow2";

  const derive = React.useCallback(() => {
    const all = (window[defaultsKey] || []).slice();
    return all.map((g) => ({
      src: g.src || "",
      scale: typeof g.scale === "number" ? g.scale : 1,
      offsetX: typeof g.offsetX === "number" ? g.offsetX : 0,
      offsetY: typeof g.offsetY === "number" ? g.offsetY : 0,
    }));
  }, [defaultsKey]);

  // Re-derive items when the modal opens OR when the user switches rows.
  React.useEffect(() => {
    if (!open) return;
    const base = Array.isArray(adminItems) && adminItems.length
      ? adminItems.map((g) => ({
          src: g.src || "",
          scale: typeof g.scale === "number" ? g.scale : 1,
          offsetX: typeof g.offsetX === "number" ? g.offsetX : 0,
          offsetY: typeof g.offsetY === "number" ? g.offsetY : 0,
        }))
      : derive();
    setItems(base);
  }, [open, row, adminItems, derive]);

  React.useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("cuts-admin-guests", onOpen);
    return () => window.removeEventListener("cuts-admin-guests", onOpen);
  }, []);

  if (!open) return null;

  const hidden = new Set(adminHidden || []);
  const sync = (next) => { setItems(next); updateItems(next); };
  const move = (i, dir) => {
    const t = i + dir; if (t < 0 || t >= items.length) return;
    const n = items.slice(); const tmp = n[i]; n[i] = n[t]; n[t] = tmp; sync(n);
  };
  const del = (i) => { if (window.confirm("למחוק את התמונה הזאת?")) sync(items.filter((_, x) => x !== i)); };
  const add = () => {
    const url = window.prompt(
      "הדבק קישור לתמונה (JPG/PNG) או קישור שיתוף של Google Drive.\n" +
      "טיפ: בדרייב — לחץ ימני → שתף → \"כל מי שיש לו את הקישור\"."
    );
    if (!url || !url.trim()) return;
    sync([...items, { src: driveUrlToImage(url.trim()), scale: 1, offsetX: 0, offsetY: 0 }]);
  };
  const setField = (i, key, val) => {
    const n = items.slice();
    let item = { ...n[i], [key]: val };
    // Clamp so the image always covers the tile (no black edges). Pan room is
    // the scale overflow only — the objectFit:cover content is clipped to the
    // element box, so source aspect grants no extra travel.
    if (window.__cutsClampGuestTransform) {
      const ct = window.__cutsClampGuestTransform(item.scale, item.offsetX, item.offsetY);
      item = { ...item, scale: ct.scale, offsetX: ct.offsetX, offsetY: ct.offsetY };
    }
    n[i] = item; sync(n);
  };
  const resetTransform = (i) => {
    const n = items.slice(); n[i] = { ...n[i], scale: 1, offsetX: 0, offsetY: 0 }; sync(n);
  };

  const reorder = (from, to) => {
    if (from == null || to == null || from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return;
    const n = items.slice();
    const [moved] = n.splice(from, 1);
    n.splice(to, 0, moved);
    sync(n);
  };

  const NumField = ({ label, value, min, max, step, suffix, onChange }) => {
    const decimals = step < 1 ? 2 : 0;
    return (
      <div style={{ display: "grid", gridTemplateColumns: "72px 1fr", alignItems: "center", columnGap: 10 }}>
        <span style={{ fontSize: 13, color: "rgba(255,255,255,0.78)", fontWeight: 600 }}>{label}{suffix ? ` ${suffix}` : ""}</span>
        <div style={{ display: "flex", alignItems: "stretch", gap: 6 }}>
          <button
            type="button"
            onClick={() => onChange(Math.max(min, +(value - step).toFixed(decimals)))}
            title="פחות"
            style={{
              width: 32, padding: 0, lineHeight: 1, flexShrink: 0,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: 6, color: "rgba(255,255,255,0.85)",
              cursor: "pointer", fontWeight: 700, fontSize: 16,
            }}
          >−</button>
          <input
            type="number"
            min={min} max={max} step={step}
            value={value}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "" || raw === "-") return;
              const v = parseFloat(raw);
              if (!Number.isFinite(v)) return;
              const clamped = Math.max(min, Math.min(max, v));
              onChange(+clamped.toFixed(decimals));
            }}
            style={{
              flex: 1, minWidth: 0, padding: "7px 8px",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: 6,
              color: "rgba(255,255,255,0.92)",
              fontFamily: "ui-monospace, monospace",
              fontSize: 14, fontWeight: 700,
              textAlign: "center", direction: "ltr",
            }}
          />
          <button
            type="button"
            onClick={() => onChange(Math.min(max, +(value + step).toFixed(decimals)))}
            title="יותר"
            style={{
              width: 32, padding: 0, lineHeight: 1, flexShrink: 0,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: 6, color: "rgba(255,255,255,0.85)",
              cursor: "pointer", fontWeight: 700, fontSize: 16,
            }}
          >+</button>
        </div>
      </div>
    );
  };

  const rowTabBtn = (n, label) => (
    <button
      type="button"
      onClick={() => setRow(n)}
      style={{
        flex: 1, padding: "10px 14px",
        background: row === n ? "var(--accent)" : "rgba(255,255,255,0.04)",
        color: row === n ? "#0A0A0A" : "rgba(255,255,255,0.78)",
        border: "1px solid " + (row === n ? "var(--accent)" : "rgba(255,255,255,0.12)"),
        borderRadius: 8, cursor: "pointer", fontWeight: 800, fontSize: 14,
        transition: "background 0.15s, color 0.15s",
      }}
    >{label}</button>
  );

  return (
    <div className="admin-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="admin-modal admin-modal--wide" onClick={(e) => e.stopPropagation()} dir="rtl">
        <h3 className="admin-modal__title">ניהול תמונות אורחים</h3>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {rowTabBtn(1, "שורה 1 (9:16)")}
          {rowTabBtn(2, "שורה 2 (16:9)")}
        </div>
        <p className="admin-modal__hint">
          גרור תמונות כדי לסדר אותן מחדש. לכל תמונה: הקלד ישירות את ערכי הגודל וההזזה (X/Y), או השתמש בכפתורי − / +. שינויים נשמרים אוטומטית — "🚀 העלאה ללייב" כדי לפרסם.
        </p>
        <ul style={{
          listStyle: "none", margin: 0, padding: "4px 4px 4px 0",
          display: "flex", flexDirection: "column", gap: 10,
          maxHeight: "60vh", overflowY: "auto",
          // hide native scrollbar in WebKit/Firefox while keeping it usable
          scrollbarWidth: "thin", scrollbarColor: "rgba(255,222,31,0.45) transparent",
        }}>
          {items.map((g, idx) => {
            const isHidden = hidden.has(g.src);
            const isDragging = dragIdx === idx;
            const isDropTarget = dropIdx === idx && dragIdx !== null && dragIdx !== idx;
            return (
              <li
                key={idx}
                className="admin-guest-row"
                draggable
                onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(idx)); setDragIdx(idx); }}
                onDragEnd={() => { setDragIdx(null); setDropIdx(null); }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (dropIdx !== idx) setDropIdx(idx); }}
                onDragLeave={() => { if (dropIdx === idx) setDropIdx(null); }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = Number(e.dataTransfer.getData("text/plain"));
                  reorder(from, idx);
                  setDragIdx(null); setDropIdx(null);
                }}
                style={{
                  padding: "12px 12px",
                  border: "1px solid " + (isDropTarget ? "rgba(255,222,31,0.7)" : "rgba(255,255,255,0.08)"),
                  borderRadius: 10,
                  background: isDropTarget ? "rgba(255,222,31,0.06)" : "rgba(255,255,255,0.02)",
                  opacity: isDragging ? 0.4 : 1,
                  cursor: "grab",
                  transition: "border-color 0.1s ease, background 0.1s ease",
                }}
              >
                {/* idx number — also a visual "drag handle" hint */}
                <span style={{
                  fontFamily: "ui-monospace, monospace", fontSize: 13, fontWeight: 700,
                  color: "rgba(255,255,255,0.55)", textAlign: "center",
                  userSelect: "none",
                }}>
                  ⋮⋮ {idx + 1}
                </span>

                {/* Preview is the EXACT site tile (9:16 for row 1, 16:9 for row 2)
                    with the same object-position + scale — so what you frame here
                    is exactly what appears live, with no black edges ever. */}
                <div className="admin-guest-row__preview" style={{
                  borderRadius: 10, overflow: "hidden",
                  border: "1px solid rgba(255,255,255,0.15)",
                  background: "rgba(0,0,0,0.4)", position: "relative",
                  ...(row === 1 ? { width: 124, aspectRatio: "9 / 16" } : {}),
                }}>
                  {g.src && (
                    <img
                      src={driveUrlToImage(g.src)} alt="" draggable="false"
                      style={{
                        position: "absolute", inset: 0,
                        width: "100%", height: "100%",
                        objectFit: "cover",
                        // Row 1 (portrait): pan via object-position (no edges).
                        // Row 2 (16:9): pan by moving the image (object-position
                        // can't pan a same-aspect source).
                        objectPosition: row === 1
                          ? `${Math.max(0, Math.min(100, 50 + (g.offsetX || 0)))}% ${Math.max(0, Math.min(100, 50 + (g.offsetY || 0)))}%`
                          : "center",
                        transform: row === 1
                          ? `scale(${g.scale || 1})`
                          : `translate(${g.offsetX || 0}%, ${g.offsetY || 0}%) scale(${g.scale || 1})`,
                        transformOrigin: "center",
                        opacity: isHidden ? 0.35 : 1,
                        pointerEvents: "none",
                      }}
                    />
                  )}
                </div>

                {/* editable number fields — type values directly */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <NumField label="גודל"   value={g.scale}   min={1}    max={3}    step={0.05} suffix="x" onChange={(v) => setField(idx, "scale",   v)} />
                  <NumField label="הזזה X" value={g.offsetX} min={-50}  max={50}   step={1}    suffix="%" onChange={(v) => setField(idx, "offsetX", v)} />
                  <NumField label="הזזה Y" value={g.offsetY} min={-50}  max={50}   step={1}    suffix="%" onChange={(v) => setField(idx, "offsetY", v)} />
                </div>

                {/* action buttons — vertical column on the side */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <button type="button" className="admin-videos__btn" disabled={idx === 0} title="הזז למעלה" onClick={() => move(idx, -1)}>↑</button>
                  <button type="button" className="admin-videos__btn" disabled={idx === items.length - 1} title="הזז למטה" onClick={() => move(idx, 1)}>↓</button>
                  <button type="button" className="admin-videos__btn" title="איפוס מיקום/זום" onClick={() => resetTransform(idx)}>⟲</button>
                  <button type="button" className={"admin-videos__btn" + (isHidden ? " is-on" : "")} title={isHidden ? "הצג" : "הסתר"} onClick={() => { toggleHidden(g.src); }}>{isHidden ? "🙈" : "👁"}</button>
                  <button type="button" className="admin-videos__btn is-on" title="מחק" onClick={() => del(idx)}>✕</button>
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" className="admin-modal__btn admin-modal__btn--ghost" style={{ marginBottom: 14 }} onClick={add}>➕ הוסף תמונה</button>
        <div className="admin-modal__actions">
          <button
            type="button"
            className="admin-modal__btn admin-modal__btn--ghost"
            onClick={() => {
              if (window.confirm(`לאפס את רשימת התמונות וההסתרות של שורה ${row} לברירת מחדל?`)) {
                updateItems(null);
                (adminHidden || []).slice().forEach((src) => toggleHidden(src));
                setItems(derive());
              }
            }}>איפוס</button>
          <button type="button" className="admin-modal__btn admin-modal__btn--primary" onClick={() => setOpen(false)}>סגור</button>
        </div>
      </div>
    </div>
  );
}

window.AdminGuestsModal = AdminGuestsModal;

// ---------- Publish Settings Modal ----------

function AdminPublishSettingsModal() {
  const [open, setOpen] = React.useState(false);
  const [settings, setSettings] = React.useState(() => loadPublishSettings());
  const [savedToast, setSavedToast] = React.useState(false);
  const [authError, setAuthError] = React.useState(null);

  React.useEffect(() => {
    const onOpen = (e) => {
      setSettings(loadPublishSettings());
      setAuthError(e && e.detail && e.detail.reason === "auth" ? e.detail.status : null);
      setOpen(true);
    };
    window.addEventListener("cuts-publish-need-settings", onOpen);
    return () => window.removeEventListener("cuts-publish-need-settings", onOpen);
  }, []);

  if (!open) return null;

  const update = (k, v) => {
    if (k === "token") setAuthError(null);
    setSettings((s) => ({ ...s, [k]: v }));
  };

  const save = () => {
    savePublishSettings(settings);
    setSavedToast(true);
    setTimeout(() => { setSavedToast(false); setOpen(false); }, 700);
  };

  const tokenUrl = `https://github.com/settings/personal-access-tokens/new?name=cuts-admin-publish&target_name=${encodeURIComponent(settings.owner)}&description=Publish+overrides+from+admin+UI`;

  return React.createElement("div", {
    className: "admin-modal-backdrop",
    onClick: () => setOpen(false)
  },
    React.createElement("div", {
      className: "admin-modal admin-modal--wide",
      onClick: (e) => e.stopPropagation(),
      dir: "rtl"
    },
      React.createElement("h3", { className: "admin-modal__title" }, "הגדרות פרסום ללייב"),
      React.createElement("p", { className: "admin-modal__hint" },
        "הגדר פעם אחת. הכפתור 'העלאה ללייב' יעשה commit ישיר ל־GitHub והאתר הלייב יעדכן עצמו אוטומטית."
      ),
      authError && React.createElement("div", {
        style: {
          margin: "0 0 14px", padding: "11px 14px", borderRadius: 10,
          background: "rgba(255,90,90,0.12)", border: "1px solid rgba(255,90,90,0.45)",
          color: "#ffb3b3", fontSize: 13, lineHeight: 1.5,
        }
      },
        `הפרסום נדחה (שגיאת ${authError}) — הטוקן פג תוקף או חסר לו הרשאת Contents: Read and write על הריפו. צור טוקן חדש בקישור למעלה, הדבק אותו כאן ושמור.`
      ),
      React.createElement("div", { className: "admin-field" },
        React.createElement("label", { className: "admin-field__label" }, "GitHub User / Org"),
        React.createElement("input", {
          type: "text", className: "admin-modal__input",
          value: settings.owner,
          onChange: (e) => update("owner", e.target.value)
        })
      ),
      React.createElement("div", { className: "admin-field" },
        React.createElement("label", { className: "admin-field__label" }, "שם הריפו"),
        React.createElement("input", {
          type: "text", className: "admin-modal__input",
          value: settings.repo,
          onChange: (e) => update("repo", e.target.value)
        })
      ),
      React.createElement("div", { className: "admin-field" },
        React.createElement("label", { className: "admin-field__label" }, "Branch"),
        React.createElement("input", {
          type: "text", className: "admin-modal__input",
          value: settings.branch,
          onChange: (e) => update("branch", e.target.value)
        })
      ),
      React.createElement("div", { className: "admin-field" },
        React.createElement("label", { className: "admin-field__label" }, "נתיב הקובץ"),
        React.createElement("input", {
          type: "text", className: "admin-modal__input",
          value: settings.path,
          onChange: (e) => update("path", e.target.value)
        })
      ),
      React.createElement("div", { className: "admin-field" },
        React.createElement("label", { className: "admin-field__label" },
          "GitHub Token (PAT)",
          React.createElement("a", {
            href: tokenUrl, target: "_blank", rel: "noopener noreferrer",
            className: "admin-field__link"
          }, "צור Token חדש →")
        ),
        React.createElement("input", {
          type: "password", className: "admin-modal__input",
          placeholder: "github_pat_...",
          value: settings.token || "",
          onChange: (e) => update("token", e.target.value)
        }),
        React.createElement("p", { className: "admin-field__caption" },
          "הרשאה נדרשת: Contents · Read and write עבור הריפו הזה."
        )
      ),
      savedToast && React.createElement("div", { className: "admin-modal__success" }, "נשמר ✓"),
      React.createElement("div", { className: "admin-modal__actions" },
        React.createElement("button", {
          type: "button",
          className: "admin-modal__btn admin-modal__btn--ghost",
          onClick: () => setOpen(false)
        }, "ביטול"),
        React.createElement("button", {
          type: "button",
          className: "admin-modal__btn admin-modal__btn--primary",
          onClick: save
        }, "שמור")
      )
    )
  );
}

window.AdminPublishSettingsModal = AdminPublishSettingsModal;

// ---------- AdminPanel UI ----------

const EDIT_ALL_KEY = "cuts_edit_all_v1";

function AdminPanel({ admin }) {
  const [open, setOpen] = React.useState(false);
  const [editAll, setEditAll] = React.useState(() => {
    try { return localStorage.getItem(EDIT_ALL_KEY) === "1"; } catch (_) { return false; }
  });
  const setEditAllPersist = React.useCallback((on) => {
    try { localStorage.setItem(EDIT_ALL_KEY, on ? "1" : "0"); } catch (_) {}
    setEditAll(on);
  }, []);

  if (!admin.unlocked) return null;

  const button = (
    React.createElement("button", {
      type: "button",
      className: "admin-button",
      "aria-label": "Admin",
      onClick: () => setOpen((v) => !v),
      title: "Admin",
    },
      React.createElement("svg", { viewBox: "0 0 24 24", width: 22, height: 22, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
        React.createElement("path", { d: "M12 20h9" }),
        React.createElement("path", { d: "M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" })
      )
    )
  );

  const activeVariant = (window.__cutsGetVariant && window.__cutsGetVariant()) || "a";
  const toolbar = open && React.createElement("div", { className: "admin-toolbar", dir: "rtl" },
    React.createElement("div", { className: "admin-toolbar__modelabel" },
      editAll ? "עורך: כל הגרסאות" : "עורך גרסה:"),
    React.createElement("div", { style: { display: "flex", gap: 6, padding: "0 6px 2px" } },
      ...["a", "b", "c", "d"].map((v) => {
        const isCurrent = activeVariant === v;
        const filled = !editAll && isCurrent;
        return React.createElement("button", {
          key: `variant-${v}`,
          onClick: () => {
            setEditAllPersist(false);
            if (!isCurrent) window.location.assign("/" + v);
          },
          style: {
            flex: 1, appearance: "none", cursor: "pointer",
            border: (filled || (editAll && isCurrent)) ? "1px solid var(--accent)" : "1px solid rgba(255,255,255,0.15)",
            background: filled ? "var(--accent)" : "transparent",
            color: filled ? "#0A0A0A" : "rgba(255,255,255,0.8)",
            fontWeight: filled ? 800 : 600,
            borderRadius: 8, padding: "6px 0", fontSize: 13, fontFamily: "inherit"
          }
        }, v.toUpperCase());
      })
    ),
    React.createElement("button", {
      onClick: () => setEditAllPersist(!editAll),
      style: {
        margin: "2px 6px 0", appearance: "none", cursor: "pointer",
        border: editAll ? "1px solid var(--accent)" : "1px solid rgba(255,255,255,0.15)",
        background: editAll ? "var(--accent)" : "transparent",
        color: editAll ? "#0A0A0A" : "rgba(255,255,255,0.8)",
        fontWeight: editAll ? 800 : 600,
        borderRadius: 8, padding: "7px 0", fontSize: 13, fontFamily: "inherit"
      }
    }, editAll ? "✓ שומר לכל הגרסאות" : "שמור לכל הגרסאות"),
    React.createElement("div", { className: "admin-toolbar__sep" }),
    React.createElement(ToolbarRow, {
      icon: "✏️",
      label: "עריכת טקסט",
      active: admin.editingText,
      onClick: () => admin.setEditingText(!admin.editingText)
    }),
    React.createElement(ToolbarRow, {
      icon: "↕️",
      label: "גרירת סקשנים",
      active: admin.draggingSections,
      onClick: () => admin.setDraggingSections(!admin.draggingSections)
    }),
    React.createElement(ToolbarRow, {
      icon: "✋",
      label: "הזזה + גודל (קליק=גודל)",
      active: admin.movingElements,
      onClick: () => admin.setMovingElements(!admin.movingElements)
    }),
    React.createElement("div", { className: "admin-toolbar__sep" }),
    React.createElement("div", { className: "admin-toolbar__modelabel" }, "מצב עריכה:"),
    React.createElement(ToolbarRow, {
      icon: "🖥️📱",
      label: "שניהם (דסקטופ + מובייל)",
      active: admin.editMode === "both",
      onClick: () => admin.setEditMode("both")
    }),
    React.createElement(ToolbarRow, {
      icon: "🖥️",
      label: "דסקטופ בלבד",
      active: admin.editMode === "desktop",
      onClick: () => admin.setEditMode("desktop")
    }),
    React.createElement(ToolbarRow, {
      icon: "📱",
      label: "מובייל בלבד",
      active: admin.editMode === "mobile",
      onClick: () => admin.setEditMode("mobile")
    }),
    React.createElement("div", { className: "admin-toolbar__sep" }),
    React.createElement(ToolbarRow, {
      icon: "🎬",
      label: "ניהול סרטונים",
      onClick: () => window.dispatchEvent(new CustomEvent("cuts-admin-videos"))
    }),
    React.createElement(ToolbarRow, {
      icon: "🎧",
      label: "ניהול פרקים",
      onClick: () => window.dispatchEvent(new CustomEvent("cuts-admin-podcasts"))
    }),
    React.createElement(ToolbarRow, {
      icon: "🖼️",
      label: "ניהול לוגואים",
      onClick: () => window.dispatchEvent(new CustomEvent("cuts-admin-logos"))
    }),
    React.createElement(ToolbarRow, {
      icon: "👥",
      label: "תמונות אורחים",
      onClick: () => window.dispatchEvent(new CustomEvent("cuts-admin-guests"))
    }),
    React.createElement("div", { className: "admin-toolbar__sep" }),
    React.createElement(ToolbarRow, {
      icon: "🚀",
      label: "העלאה ללייב",
      onClick: async () => {
        // Force-blur the active editable element so any in-flight edit is
        // captured in localStorage before publishToLive reads it.
        const active = document.activeElement;
        if (active && active.hasAttribute && active.hasAttribute("data-edit-id")) {
          active.blur();
          await new Promise((r) => setTimeout(r, 50));
        }
        if (!window.confirm("אתה בטוח שאתה רוצה להעלות את השינויים האלה ללייב?\nהכל יוצג לכל מבקר באתר.")) return;
        const result = await admin.publishToLive();
        if (result.published) {
          const url = result.commitUrl;
          window.alert("פורסם ללייב בהצלחה ✓" + (url ? "\n\nקישור ל־commit:\n" + url : ""));
        } else if (result.reason === "missing-token" || result.reason === "auth") {
          // Settings modal will open via cuts-publish-need-settings event
        } else if (result.reason === "stale-aborted") {
          window.alert("הפרסום בוטל — לא נדרס כלום ✓\nהעריכות החיות נשארו כפי שהן.");
        } else {
          window.alert("הפרסום נכשל: " + result.reason);
        }
      }
    }),
    React.createElement(ToolbarRow, {
      icon: "🕓",
      label: "ניהול גרסאות",
      onClick: () => window.dispatchEvent(new CustomEvent("cuts-admin-versions"))
    }),
    React.createElement(ToolbarRow, {
      icon: "⚙️",
      label: "הגדרות פרסום",
      onClick: () => window.dispatchEvent(new CustomEvent("cuts-publish-need-settings"))
    }),
    React.createElement("div", { className: "admin-toolbar__sep" }),
    React.createElement(ToolbarRow, {
      icon: "💾",
      label: "Export JSON",
      onClick: () => exportJSON(admin)
    }),
    React.createElement(ToolbarRow, {
      icon: "📥",
      label: "Import JSON",
      onClick: () => importJSON(admin)
    }),
    React.createElement(ToolbarRow, {
      icon: "🔄",
      label: "Reset All",
      onClick: () => {
        if (window.confirm("למחוק את כל השינויים?")) admin.resetAll();
      }
    }),
    React.createElement("div", { className: "admin-toolbar__sep" }),
    React.createElement(ToolbarRow, {
      icon: "🚪",
      label: "Exit Admin",
      onClick: () => {
        admin.exitAdmin();
        setOpen(false);
      }
    })
  );

  return React.createElement(React.Fragment, null, button, toolbar);
}

function ToolbarRow({ icon, label, active, onClick }) {
  return React.createElement("button", {
    type: "button",
    className: "admin-toolbar__row" + (active ? " is-active" : ""),
    onClick
  },
    React.createElement("span", { className: "admin-toolbar__icon" }, icon),
    React.createElement("span", { className: "admin-toolbar__label" }, label)
  );
}

window.AdminPanel = AdminPanel;

// ---------- Export / Import JSON ----------

function exportJSON(admin) {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    overrides: admin.overrides,
    overridesDesktop: admin.overridesDesktop,
    overridesMobile: admin.overridesMobile,
    sectionOrder: admin.sectionOrder,
    elementOffsets: admin.elementOffsets,
    elementOffsetsDesktop: admin.elementOffsetsDesktop,
    elementOffsetsMobile: admin.elementOffsetsMobile,
    hiddenSections: admin.hiddenSections,
    videoOrder: admin.videoOrder,
    hiddenVideos: admin.hiddenVideos,
    videoItems: admin.videoItems,
    podcastOrder: admin.podcastOrder,
    hiddenPodcasts: admin.hiddenPodcasts,
    podcastItems: admin.podcastItems,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const today = new Date().toISOString().slice(0, 10);
  a.download = `cuts-overrides-${today}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function importJSON(admin) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.overrides && typeof parsed.overrides === "object") {
        Object.entries(parsed.overrides).forEach(([id, t]) => admin.updateOverride(id, t));
      }
      if (Array.isArray(parsed.sectionOrder)) {
        admin.updateSectionOrder(parsed.sectionOrder);
      }
      if (parsed.elementOffsets && typeof parsed.elementOffsets === "object") {
        Object.entries(parsed.elementOffsets).forEach(([id, p]) => {
          if (p && typeof p.x === "number" && typeof p.y === "number") admin.updateElementOffset(id, p.x, p.y);
        });
      }
      if (Array.isArray(parsed.hiddenSections)) {
        // Reset current and apply each from import
        const cur = new Set(admin.hiddenSections);
        parsed.hiddenSections.forEach((id) => { if (!cur.has(id)) admin.toggleSectionHidden(id); });
      }
      if (Array.isArray(parsed.videoOrder)) {
        admin.updateVideoOrder(parsed.videoOrder);
      }
      if (Array.isArray(parsed.hiddenVideos)) {
        const cur = new Set(admin.hiddenVideos);
        parsed.hiddenVideos.forEach((id) => { if (!cur.has(id)) admin.toggleVideoHidden(id); });
      }
      if (Array.isArray(parsed.podcastOrder)) {
        admin.updatePodcastOrder(parsed.podcastOrder);
      }
      if (Array.isArray(parsed.hiddenPodcasts)) {
        const cur = new Set(admin.hiddenPodcasts);
        parsed.hiddenPodcasts.forEach((id) => { if (!cur.has(id)) admin.togglePodcastHidden(id); });
      }
      if (Array.isArray(parsed.videoItems)) admin.updateVideoItems(parsed.videoItems);
      if (Array.isArray(parsed.podcastItems)) admin.updatePodcastItems(parsed.podcastItems);
      if (Array.isArray(parsed.logoItems)) admin.updateLogoItems(parsed.logoItems);
      if (Array.isArray(parsed.hiddenLogos)) {
        const cur = new Set(admin.hiddenLogos);
        parsed.hiddenLogos.forEach((id) => { if (!cur.has(id)) admin.toggleLogoHidden(id); });
      }
      if (Array.isArray(parsed.guestsRow1Items)) admin.updateGuestsRow1Items(parsed.guestsRow1Items);
      if (Array.isArray(parsed.hiddenGuestsRow1)) {
        const cur = new Set(admin.hiddenGuestsRow1);
        parsed.hiddenGuestsRow1.forEach((id) => { if (!cur.has(id)) admin.toggleGuestsRow1Hidden(id); });
      }
      if (Array.isArray(parsed.guestsRow2Items)) admin.updateGuestsRow2Items(parsed.guestsRow2Items);
      if (Array.isArray(parsed.hiddenGuestsRow2)) {
        const cur = new Set(admin.hiddenGuestsRow2);
        parsed.hiddenGuestsRow2.forEach((id) => { if (!cur.has(id)) admin.toggleGuestsRow2Hidden(id); });
      }
      window.alert("Imported successfully.");
    } catch (err) {
      window.alert("Failed to import: " + err.message);
    }
  };
  input.click();
}

// ---------- Inline text editing wiring ----------

function attachInlineEditing(rootEl, editing, onChange) {
  if (!rootEl) return () => {};
  let cleanup = [];

  // Persist the in-progress edit to localStorage ONLY (no React setState),
  // so Publish can read fresh from localStorage even mid-typing. Avoiding
  // setOverrides on every keystroke prevents the re-render that would wipe
  // out the contenteditable cursor.
  const persistEditToStorage = (el) => {
    if (!el || !el.hasAttribute || !el.hasAttribute("data-edit-id")) return;
    const id = el.getAttribute("data-edit-id");
    const newHtml = stripEditingAttrs((el.innerHTML || "").replace(/(?:&nbsp;|\s)+$/g, ""));
    try {
      const cur = JSON.parse(localStorage.getItem(ADMIN_STORAGE_KEY) || "{}");
      // Route the in-progress edit to the layer for the active edit mode, so a
      // desktop/shared value is never touched while editing only-mobile, etc.
      const mode = window.__cutsEditMode || "both";
      if (mode === "mobile") {
        cur.overridesMobile = cur.overridesMobile || {};
        cur.overridesMobile[id] = newHtml;
      } else if (mode === "desktop") {
        cur.overridesDesktop = cur.overridesDesktop || {};
        cur.overridesDesktop[id] = newHtml;
      } else {
        cur.overrides = cur.overrides || {};
        cur.overrides[id] = newHtml;
        if (cur.overridesDesktop) delete cur.overridesDesktop[id];
        if (cur.overridesMobile) delete cur.overridesMobile[id];
      }
      cur.updated = new Date().toISOString();
      cur.version = 1;
      localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(cur));
    } catch (_) {}
  };

  // On blur: also sync the value into React state (one re-render at most).
  const onBlur = (e) => {
    const el = e.target;
    if (!el || !el.hasAttribute || !el.hasAttribute("data-edit-id")) return;
    persistEditToStorage(el);
    const id = el.getAttribute("data-edit-id");
    const newHtml = stripEditingAttrs((el.innerHTML || "").replace(/(?:&nbsp;|\s)+$/g, ""));
    onChange(id, newHtml);
  };

  // On every keystroke: just localStorage, no setState — keeps cursor alive.
  const onInput = (e) => { persistEditToStorage(e.target); };

  const onKeydown = (e) => {
    if (!e.target || !e.target.hasAttribute || !e.target.hasAttribute("data-edit-id")) return;
    // Enter → insert newline (use <br> for single-line elements to keep layout clean)
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      document.execCommand("insertLineBreak");
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.target.blur();
    }
  };

  function refresh() {
    const elements = getAllEditableElements();
    for (const el of elements) {
      // Ensure data-edit-original is captured first so id hash uses original text
      if (!el.hasAttribute("data-edit-original")) {
        el.setAttribute("data-edit-original", el.textContent || "");
      }
      const id = computeEditId(el);
      if (!id) continue;
      if (el.getAttribute("data-edit-id") !== id) {
        el.setAttribute("data-edit-id", id);
      }
      // Write only on a real state change. Like data-edit-id above, an
      // unconditional setAttribute re-fires a MutationObserver record every
      // tick (~12x/sec via the Hero waveform) even when the value is identical,
      // which storms iOS into cancelling native focus on the form inputs.
      if (editing) {
        if (el.getAttribute("contenteditable") !== "true") el.setAttribute("contenteditable", "true");
        if (el.getAttribute("spellcheck") !== "false") el.setAttribute("spellcheck", "false");
      } else {
        if (el.hasAttribute("contenteditable")) el.removeAttribute("contenteditable");
        if (el.hasAttribute("spellcheck")) el.removeAttribute("spellcheck");
      }
    }
  }

  refresh();
  rootEl.addEventListener("blur", onBlur, true);
  rootEl.addEventListener("input", onInput, true);
  rootEl.addEventListener("keydown", onKeydown, true);
  cleanup.push(() => rootEl.removeEventListener("blur", onBlur, true));
  cleanup.push(() => rootEl.removeEventListener("input", onInput, true));
  cleanup.push(() => rootEl.removeEventListener("keydown", onKeydown, true));

  // MutationObserver — re-tag and re-apply on React re-renders
  let timer = null;
  const obs = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      refresh();
    }, 50);
  });
  obs.observe(rootEl, { childList: true, subtree: true, characterData: false });
  cleanup.push(() => obs.disconnect());

  return () => cleanup.forEach((fn) => fn());
}

window.__cutsAttachInlineEditing = attachInlineEditing;

// ---------- Per-selection font sizing (words / letters) ----------
// In text-edit mode the user can select any run of text and resize just that
// run. The selection is wrapped in a <span class="cuts-fs" style="font-size">,
// which persists as part of the element's innerHTML override.

function getEditableSelection() {
  const sel = typeof window !== "undefined" && window.getSelection && window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  const anc = range.commonAncestorContainer;
  const host = anc.nodeType === 1 ? anc : anc.parentElement;
  const editable = host && host.closest && host.closest("[data-edit-id]");
  if (!editable || String(range.toString()).trim() === "") return null;
  return { sel, range, editable };
}

// Current size / line-height / letter-spacing at the selection.
function getSelectionStyle() {
  const info = getEditableSelection();
  if (!info) return null;
  const node = info.range.startContainer;
  const el = node.nodeType === 1 ? node : node.parentElement;
  const cs = getComputedStyle(el);
  const fs = parseFloat(cs.fontSize) || 16;
  let lhPx = parseFloat(cs.lineHeight);
  if (isNaN(lhPx)) lhPx = fs * 1.2;
  const ls = cs.letterSpacing === "normal" ? 0 : (parseFloat(cs.letterSpacing) || 0);
  return { px: Math.round(fs), lh: Math.round((lhPx / fs) * 100) / 100, ls: Math.round(ls * 10) / 10 };
}
window.__cutsGetSelectionStyle = getSelectionStyle;

// Apply a style patch ({fontSize|lineHeight|letterSpacing}) to the selected run,
// wrapping it in a cuts-fs span (or adjusting the existing one).
function applyStyleToSelection(styleObj) {
  const info = getEditableSelection();
  if (!info) return;
  const { sel, range, editable } = info;
  const sc = range.startContainer;
  const startEl = sc.nodeType === 1 ? sc : sc.parentElement;
  let target = null;
  let existing = null;
  if (sc.nodeType === 1 && sc.classList && sc.classList.contains("cuts-fs")) {
    existing = sc;
  } else if (startEl && startEl.classList.contains("cuts-fs") &&
             range.toString() === startEl.textContent) {
    existing = startEl;
  }
  if (existing) {
    target = existing;
  } else {
    const span = document.createElement("span");
    span.className = "cuts-fs";
    try {
      range.surroundContents(span);
    } catch (_) {
      const frag = range.extractContents();
      span.appendChild(frag);
      range.insertNode(span);
    }
    target = span;
  }
  Object.keys(styleObj).forEach((k) => {
    if (k === "fontSize") {
      // Store the size relative to the parent (em) instead of a fixed px, so when
      // the whole line/element is later scaled, this run grows with it rather than
      // staying frozen (which looked like "only the line spacing changed").
      const px = parseFloat(styleObj[k]);
      const parentFs = parseFloat(getComputedStyle(target.parentElement).fontSize) || 16;
      target.style.fontSize = Math.round((px / parentFs) * 1000) / 1000 + "em";
    } else {
      target.style[k] = styleObj[k];
    }
  });
  // Keep the same text selected so consecutive +/- keep hitting it.
  const nr = document.createRange();
  nr.selectNodeContents(target);
  sel.removeAllRanges();
  sel.addRange(nr);
  editable.dispatchEvent(new Event("input", { bubbles: true }));
}

// Nudge one property of the selection, measured fresh each call so rapid clicks
// compound correctly. prop: "size" | "line" | "letter".
function nudgeSelectionStyle(prop, delta) {
  const cur = getSelectionStyle();
  if (!cur) return;
  if (prop === "size") applyStyleToSelection({ fontSize: Math.max(6, cur.px + delta) + "px" });
  else if (prop === "line") applyStyleToSelection({ lineHeight: String(Math.max(0.7, Math.round((cur.lh + delta) * 100) / 100)) });
  else if (prop === "letter") applyStyleToSelection({ letterSpacing: (Math.round((cur.ls + delta) * 10) / 10) + "px" });
}
window.__cutsNudgeSelectionStyle = nudgeSelectionStyle;

// ---------- Move-any-element drag ----------

// Original font-size per element, captured before the first scale is applied so
// we can build calc(base * scale) responsively and restore on reset. Kept in a
// WeakMap (not a DOM attribute) so nothing leaks into published overrides.
const baseFontMap = new WeakMap();
const baseStyleMaps = { lineHeight: new WeakMap(), letterSpacing: new WeakMap() };

function restoreBaseFont(el) {
  if (baseFontMap.has(el)) {
    el.style.fontSize = baseFontMap.get(el);
    baseFontMap.delete(el);
  }
}

// Set an inline style prop from an offset value, remembering the element's own
// original value so a reset restores it exactly (not a blanket wipe that would
// also drop the value baked into the JSX).
function applyCapturedStyle(el, prop, value) {
  const map = baseStyleMaps[prop];
  if (value != null && value !== "") {
    if (!map.has(el)) map.set(el, el.style[prop]);
    el.style[prop] = value;
  } else if (map.has(el)) {
    el.style[prop] = map.get(el);
    map.delete(el);
  }
}

function restoreAllCaptured(el) {
  restoreBaseFont(el);
  applyCapturedStyle(el, "lineHeight", null);
  applyCapturedStyle(el, "letterSpacing", null);
}

function applyElementOffsets(offsets) {
  if (!offsets) return;
  const root = document.getElementById("root");
  if (!root) return;
  // First, clear stale styling from elements that no longer have an offset
  root.querySelectorAll("[data-move-id]").forEach((el) => {
    const id = el.getAttribute("data-move-id");
    if (!offsets[id]) {
      el.style.transform = "";
      el.style.transformOrigin = "";
      el.style.willChange = "";
      restoreAllCaptured(el);
    }
  });
  // Then, apply current offsets (position + font scale + line/letter spacing)
  for (const [id, off] of Object.entries(offsets)) {
    const el = findElementByPath(id);
    if (!el) continue;
    const x = (off && off.x) || 0;
    const y = (off && off.y) || 0;
    const s = (off && off.s) || 1;
    el.setAttribute("data-move-id", id);
    // Scale via transform from the center: it enlarges EVERYTHING inside (all
    // text, including individually-sized words) and grows symmetrically from the
    // middle. Being a transform it doesn't reflow, so it never pushes neighbours.
    el.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    el.style.transformOrigin = "center";
    el.style.willChange = "transform";
    applyCapturedStyle(el, "lineHeight", off && off.lh != null ? String(off.lh) : null);
    applyCapturedStyle(el, "letterSpacing", off && off.ls != null ? off.ls + "px" : null);
  }
}

function findElementByPath(id) {
  if (!id) return null;
  const pathPart = id.split("#h:")[0];
  const segments = pathPart.split(">").filter(Boolean);
  if (segments.length === 0) return null;
  const first = segments[0];
  let cur;
  if (first.startsWith(SECTION_ANCHOR)) {
    const sectionId = first.slice(SECTION_ANCHOR.length);
    cur = document.querySelector(`[data-section-id="${CSS.escape(sectionId)}"]`);
  } else if (first === PAGE_ANCHOR) {
    cur = document.getElementById("root");
  } else {
    return null;
  }
  for (let i = 1; i < segments.length; i++) {
    if (!cur) return null;
    const seg = segments[i];
    const m = seg.match(/^([a-z0-9]+)\[(\d+)\]$/i);
    if (!m) return null;
    const tag = m[1].toUpperCase();
    const idx = parseInt(m[2], 10);
    const sameTag = Array.from(cur.children).filter((c) => c.tagName === tag);
    cur = sameTag[idx];
  }
  return cur || null;
}

function clearAllTransforms() {
  const root = document.getElementById("root");
  if (!root) return;
  root.querySelectorAll("[data-move-id]").forEach((el) => {
    el.style.transform = "";
    el.style.willChange = "";
    el.removeAttribute("data-move-id");
  });
}

window.__cutsApplyElementOffsets = applyElementOffsets;
window.__cutsClearAllTransforms = clearAllTransforms;

// Drag state — module-level (single drag at a time)
let moveDragState = null;

function isInsideAdminUI(el) {
  return !!(el && el.closest && el.closest(".admin-button, .admin-toolbar, .admin-modal, .admin-modal-backdrop, .scale-control"));
}

function pickMoveTarget(start) {
  // Walk up from the click target until we find an element inside #root.
  const root = document.getElementById("root");
  if (!root || !root.contains(start)) return null;
  // Inside a heading/paragraph, select the individual LINE (the heading's direct
  // child that was clicked) so multiple lines of one headline can be selected
  // separately. A click straight on the heading itself selects the whole block.
  const block = start.closest && start.closest("h1, h2, h3, h4, p");
  if (block && root.contains(block)) {
    if (start === block) return block;
    let node = start;
    while (node && node.parentElement && node.parentElement !== block) node = node.parentElement;
    if (node && node.parentElement === block) return node;
    return block;
  }
  let el = start;
  // Otherwise, if the target is a leaf text span, step up to its parent.
  if (el.tagName === "SPAN" || el.tagName === "STRONG" || el.tagName === "EM") {
    el = el.parentElement || el;
  }
  return el;
}

function attachMoveListeners(rootEl, moving, onCommit, onSelect) {
  if (!rootEl) return () => {};
  const cleanup = [];

  function onPointerDown(e) {
    if (!moving) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (isInsideAdminUI(e.target)) return;
    const target = pickMoveTarget(e.target);
    if (!target) return;

    // Compute or read move id
    let moveId = target.getAttribute("data-move-id");
    if (!moveId) {
      // Reuse the edit-id scheme so persistence keys are stable
      if (!target.hasAttribute("data-edit-original")) {
        target.setAttribute("data-edit-original", target.textContent || "");
      }
      moveId = computeEditId(target);
      if (!moveId) return;
      target.setAttribute("data-move-id", moveId);
    }

    // Read current offset from inline transform
    const cur = target.style.transform || "";
    const m = cur.match(/translate\(\s*(-?\d+(?:\.\d+)?)px\s*,\s*(-?\d+(?:\.\d+)?)px\s*\)/);
    const startX = m ? parseFloat(m[1]) : 0;
    const startY = m ? parseFloat(m[2]) : 0;
    const sm = cur.match(/scale\(\s*(-?\d+(?:\.\d+)?)\s*\)/);
    const startScale = sm ? parseFloat(sm[1]) : 1;

    // translateX that horizontally centers the element in its container — used
    // to magnetize the element to the middle while Shift is held during a drag.
    const container = (target.closest && target.closest(".wrap, .site-canvas")) || target.parentElement || rootEl;
    const cRect = container.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    const naturalCenterX = (elRect.left + elRect.width / 2) - startX;
    const snapX = Math.round((cRect.left + cRect.width / 2) - naturalCenterX);

    moveDragState = {
      el: target,
      id: moveId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX,
      startY,
      startScale,
      snapX,
    };

    target.classList.add("admin-moving");
    document.body.classList.add("admin-moving-active");

    e.preventDefault();
    e.stopPropagation();
  }

  function onPointerMove(e) {
    if (!moveDragState) return;
    const dx = e.clientX - moveDragState.startClientX;
    const dy = e.clientY - moveDragState.startClientY;
    // Ignore jitter below a small threshold so a tap/click (which always has a
    // little movement, especially on touch) stays a selection, not a drag.
    if (!moveDragState.dragging && Math.hypot(dx, dy) < 5) return;
    moveDragState.dragging = true;
    // Hold Shift to magnetize the element to the horizontal center.
    const x = e.shiftKey ? moveDragState.snapX : moveDragState.startX + dx;
    const y = moveDragState.startY + dy;
    moveDragState.el.style.transform = `translate(${x}px, ${y}px) scale(${moveDragState.startScale})`;
    moveDragState.el.style.transformOrigin = "center";
    moveDragState.el.style.willChange = "transform";
    moveDragState.latestX = x;
    moveDragState.latestY = y;
    e.preventDefault();
  }

  function onPointerUp(e) {
    if (!moveDragState) return;
    const { el, id, latestX, latestY, startX, startY, dragging } = moveDragState;
    const finalX = latestX != null ? latestX : startX;
    const finalY = latestY != null ? latestY : startY;
    el.classList.remove("admin-moving");
    document.body.classList.remove("admin-moving-active");
    moveDragState = null;
    if (dragging) {
      onCommit(id, finalX, finalY);
    } else if (onSelect) {
      // A click/tap without a real drag selects the element for scaling.
      onSelect(id, el);
    }
    e.preventDefault();
  }

  // Suppress click events that follow drags (so buttons inside don't fire)
  function suppressClick(e) {
    if (!moving) return;
    if (isInsideAdminUI(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  rootEl.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointermove", onPointerMove, true);
  window.addEventListener("pointerup", onPointerUp, true);
  rootEl.addEventListener("click", suppressClick, true);

  cleanup.push(() => rootEl.removeEventListener("pointerdown", onPointerDown, true));
  cleanup.push(() => window.removeEventListener("pointermove", onPointerMove, true));
  cleanup.push(() => window.removeEventListener("pointerup", onPointerUp, true));
  cleanup.push(() => rootEl.removeEventListener("click", suppressClick, true));

  return () => cleanup.forEach((fn) => fn());
}

window.__cutsAttachMoveListeners = attachMoveListeners;

