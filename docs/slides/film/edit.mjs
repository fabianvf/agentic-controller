// node edit.mjs <in.webm> <out.mp4> <timings.json>
//
// Cuts the waits out of the raw take and speeds up the agent's working time,
// reading what to do from the overlay's corner squares rather than from the
// test's clock, which Playwright's video timeline drifts from. Adapted from
// ccc-site's speedup.mjs.
//
// bottom-right magenta: cut. bottom-right cyan: keep at FAST x. A page load
// blanks the frame mid-wait, so a gap of up to BRIDGE seconds between two
// marked runs of the same kind counts as one wait.
//
// The bottom-left square holds the caption index; timings.json records where
// each caption first appears in the output, for notes.mjs.
import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const [input, output, timingsOut] = process.argv.slice(2);
const FAST = 8;
const BRIDGE = 2;

const [width, height] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", input]).toString().trim().split(",").map(Number);
const duration = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input]).toString().trim());

// One averaged pixel per corner per frame, with the frame's pts from showinfo.
function corner(crop) {
  const p = spawnSync("ffmpeg", ["-hide_banner", "-i", input, "-vf", `${crop},scale=1:1,showinfo`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
  const times = [...p.stderr.toString().matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
  return times.map((t, i) => [t, p.stdout[i * 3], p.stdout[i * 3 + 1], p.stdout[i * 3 + 2]]);
}
const right = corner("crop=6:6:iw-11:ih-11");
const left = corner("crop=6:6:5:ih-11");

// VP8's realtime encoding is noisy, so the colour tests are loose.
const kind = ([, r, g, b]) => (r > 200 && g < 90 && b > 200 ? "cut" : r < 90 && g > 200 && b > 200 ? "fast" : null);
const level = (v) => Math.round(v / 85);
const index = ([, r, g, b]) => (level(r) << 4) | (level(g) << 2) | level(b);

// Runs of cut / fast frames, bridged.
const runs = [];
for (const f of right) {
  const k = kind(f);
  if (!k) continue;
  const last = runs.at(-1);
  if (last && last.kind === k && f[0] - last.end <= BRIDGE) last.end = f[0];
  else runs.push({ kind: k, start: f[0], end: f[0] });
}

// Segments over the whole take: [start, end, speed], speed 0 meaning cut.
const segments = [];
let at = 0;
for (const r of runs) {
  if (r.start > at) segments.push([at, r.start, 1]);
  segments.push([r.start, r.end + 0.08, r.kind === "cut" ? 0 : FAST]);
  at = r.end + 0.08;
}
if (at < duration) segments.push([at, duration, 1]);

// Source time -> output time, through the same segments the filter uses.
function outTime(t) {
  let out = 0;
  for (const [s, e, speed] of segments) {
    if (t < s) break;
    if (speed) out += (Math.min(t, e) - s) / speed;
    if (t < e) break;
  }
  return out;
}

const timings = {};
for (const f of left) {
  const i = index(f);
  if (i && !(i in timings)) timings[i] = Number(outTime(f[0]).toFixed(2));
}

// The data squares have done their job; blur them out of the film.
// The film ends on its last caption; hold the final frame so it can be read.
const HOLD = 4;
const hide = [2, width - 14].map((x) => `delogo=x=${x}:y=${height - 14}:w=12:h=12`).join(",");
const kept = segments.filter(([, , speed]) => speed);
const filters = kept.map(([s, e, speed], i) => `[0:v]trim=start=${s.toFixed(3)}:end=${e.toFixed(3)},setpts=(PTS-STARTPTS)/${speed}[v${i}]`);
const graph = `${filters.join(";")};${kept.map((_, i) => `[v${i}]`).join("")}concat=n=${kept.length}:v=1:a=0,fps=30,${hide},tpad=stop_mode=clone:stop_duration=${HOLD}[out]`;
execFileSync("ffmpeg", ["-y", "-v", "error", "-i", input, "-filter_complex", graph, "-map", "[out]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-movflags", "+faststart", output], { stdio: "inherit" });

writeFileSync(timingsOut, JSON.stringify({ duration: Number((outTime(duration) + HOLD).toFixed(2)), captions: timings }, null, 2) + "\n");
const cut = runs.filter((r) => r.kind === "cut").reduce((t, r) => t + r.end - r.start, 0);
console.log(`${duration.toFixed(0)}s take -> ${outTime(duration).toFixed(0)}s film, ${cut.toFixed(0)}s cut, ${runs.filter((r) => r.kind === "fast").length} stretches at ${FAST}x`);
