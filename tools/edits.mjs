// What the page's editor calls an element whose words were changed, for the tools that read the
// published changes without a browser. src/admin.jsx names them; tests/edits.test.mjs holds the two
// together.

const NAMED_NOW = /^(part:|page>)/;
const EDITS = [
  "overrides", "overridesDesktop", "overridesMobile",
  "elementOffsets", "elementOffsetsDesktop", "elementOffsetsMobile",
];

export function textHash(text) {
  let h = 0;
  for (const letter of text.trim().slice(0, 60)) h = (h * 31 + letter.charCodeAt(0)) | 0;
  return (h >>> 0).toString(16).padStart(8, "0");
}

// Changes published before the page was rebuilt find nothing on it, so a visitor need not carry
// them.
export function withoutOldEdits(published) {
  const current = { ...published };
  for (const kind of EDITS) {
    const edits = Object.entries(published[kind] || {});
    current[kind] = Object.fromEntries(edits.filter(([id]) => NAMED_NOW.test(id)));
  }
  return current;
}
