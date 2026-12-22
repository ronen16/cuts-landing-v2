// Every address of ours the endpoints need, in one place. What a browser runs (src/, the html
// pages) cannot import it: tests/addresses.test.mjs holds those to this list.
export const ADDRESSES = Object.freeze({
  // The main site. This page was there until December 2026.
  site: "https://www.cuts.co.il",
  // This page.
  ads: "https://lp.cuts.co.il",
  interview: "https://interview.cuts.co.il",
  portal: "https://portal.cuts.co.il",
});

// The interview page answers at its vercel.app addresses too: old ads and open tabs send from there.
export const INTERVIEW_ORIGINS = new Set([
  ADDRESSES.interview,
  "https://cuts-interview.vercel.app",
  "https://cuts-interview-cuts-projects1.vercel.app",
]);
