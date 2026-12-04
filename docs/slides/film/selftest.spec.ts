// Exercises overlay.js, helpers.ts, edit.mjs and notes' input without a
// cluster: every caption in captions.mjs in order, around a cut wait and a
// fast wait of known length. selftest-check.mjs then checks what edit.mjs
// read back out of the video. Run with: record.sh selftest
import { test } from "@playwright/test";
import { captions } from "./captions.mjs";
import { caption, card, click, installOverlay, waiting } from "./helpers";

test("film pipeline selftest", async ({ page, context }) => {
  await installOverlay(context);
  // Navigate inside a cut wait and go straight into the first card, like the
  // film: a late overlay restore must not leave the wait on and cut the card.
  await waiting(page, "cut", () => page.goto(new URL("./selftest.html", import.meta.url).href));
  await click(page, "#button");
  for (const [i, c] of captions.entries()) {
    if (c.card) await card(page, c.id);
    else await caption(page, c.id, i % 2 ? "#target" : "#button", 1500);
    // One of each wait, with a page load in the middle of the cut one, which
    // blanks the frame the way a real navigation does.
    if (i === 2) await waiting(page, "cut", async () => { await page.waitForTimeout(6000); await page.reload(); await page.waitForTimeout(6000); });
    if (i === 5) await waiting(page, "fast", () => page.waitForTimeout(16000));
  }
});
