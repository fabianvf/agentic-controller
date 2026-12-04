// Checks edit.mjs's reading of the selftest take: every caption found, in
// order, and the 12s cut wait gone and the 16s fast wait down to ~2s.
import { readFileSync } from "node:fs";
import { captions } from "./captions.mjs";

const t = JSON.parse(readFileSync(process.argv[2], "utf8"));
const times = captions.map((_, i) => t.captions[i + 1]);
if (times[0] > 3) throw new Error(`the opening card first appears at ${times[0]}s, it was cut`);
const missing = captions.filter((_, i) => times[i] === undefined).map((c) => c.id);
if (missing.length) throw new Error(`captions not found in the video: ${missing.join(", ")}`);
for (let i = 1; i < times.length; i++) {
  if (times[i] <= times[i - 1]) throw new Error(`caption ${captions[i].id} at ${times[i]}s is not after ${captions[i - 1].id} at ${times[i - 1]}s`);
}
// Gap between the captions either side of each wait, in the film.
const gap = (i) => times[i + 1] - times[i];
const cutGap = gap(2), fastGap = gap(5);
console.log(`cut wait gap ${cutGap.toFixed(1)}s, fast wait gap ${fastGap.toFixed(1)}s, film ${t.duration}s`);
// Caption 3 holds ~1.5s plus cursor moves; the wait should add almost nothing.
if (cutGap > 5) throw new Error(`cut wait was not cut: ${cutGap}s`);
if (fastGap > 7) throw new Error(`fast wait was not sped up: ${fastGap}s`);
console.log("selftest ok");
