// The first screen's promise: the headline, and the line under it. Written here and nowhere else:
// React and the first screen painted before it (tools/inject-hero.mjs) both read this file, so a
// new headline is these two lines and a build. An ad for one profession replaces the headline
// alone (src/audience.js). A "\n" in the title starts a new row. Inlined in <head> by the build.
window.__cutsHeadline = {
  title: "אולפן פודקאסטים לבעלי עסקים",
  line: "מצלמים אצלנו, והלקוחות הבאים כבר מכירים אתכם.",
};
