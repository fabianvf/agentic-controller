// The spec side of overlay.js: cursor, clicks, captions, cards and wait
// marks. Shared by film.spec.ts and selftest.spec.ts.
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { byId } from "./captions.mjs";

type Rect = { x: number; y: number; width: number; height: number };
const state = { cursor: { x: 800, y: 500 }, waiting: "", index: 0 };

// A call can land mid-navigation and fail; the restore in overlay.js covers
// that. Say so, though, or a caption that never drew is invisible here.
const ov = (page: Page, call: string, ...args: unknown[]) =>
  page
    .evaluate(([c, a]) => {
      const o = (window as any).__ov;
      if (!o) return "no overlay on this page";
      o[c as string](...(a as unknown[]));
      return "";
    }, [call, args] as const)
    .then((r) => r && console.warn(`overlay ${call}: ${r}`))
    .catch((e) => console.warn(`overlay ${call}: ${String(e).split("\n")[0]}`));

export const loc = (page: Page, t: string | Locator) => (typeof t === "string" ? page.locator(t) : t).first();

export async function pointAt(page: Page, target: string | Locator) {
  const b = await loc(page, target).boundingBox();
  if (!b) return;
  state.cursor = { x: b.x + Math.min(b.width / 2, 60), y: b.y + b.height / 2 };
  await ov(page, "cursor", state.cursor.x, state.cursor.y, false);
  await page.waitForTimeout(550);
}

export async function click(page: Page, target: string | Locator) {
  await loc(page, target).scrollIntoViewIfNeeded();
  await pointAt(page, target);
  await ov(page, "cursor", state.cursor.x, state.cursor.y, true);
  await page.waitForTimeout(200);
  await loc(page, target).click();
}

export async function type(page: Page, target: string | Locator, text: string) {
  await click(page, target);
  // Some fields come pre-filled (the target branch has a generated default).
  await loc(page, target).fill("");
  await loc(page, target).pressSequentially(text, { delay: 30 });
}

/** Mark a wait: "cut" removes it from the film, "fast" plays it at 8x. */
export async function waiting<T>(page: Page, mode: "cut" | "fast", body: () => Promise<T>) {
  state.waiting = mode;
  await ov(page, "waiting", mode);
  try {
    return await body();
  } finally {
    state.waiting = "";
    await ov(page, "waiting", "");
  }
}

/** Draw caption `id` beside `target` and hold it long enough to read. */
export async function caption(page: Page, id: string, target?: string | Locator, hold?: number) {
  const c = byId[id];
  if (!c) throw new Error(`no caption ${id} in captions.mjs`);
  let rect: Rect | null = null;
  if (target) {
    // A caption is a claim about what is on screen, so its anchor must be
    // there: a missing one fails the take rather than floating the caption
    // over something else. Short timeouts so a broken take fails quickly.
    await loc(page, target).scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    // Let any smooth scroll settle, or the caption lands where the target was.
    await page.waitForTimeout(800);
    rect = await loc(page, target).boundingBox({ timeout: 3000 }).catch(() => null);
    if (!rect) throw new Error(`caption ${id}: its anchor is not on screen`);
  }
  rect ??= { x: state.cursor.x - 10, y: state.cursor.y - 10, width: 20, height: 20 };
  state.index = c.index;
  await ov(page, "note", c.text, rect, !!c.ours, c.index, !!c.fresh);
  // Roughly reading speed, with a floor.
  await page.waitForTimeout(hold ?? Math.max(2500, c.text.length * 55));
  state.index = 0;
  await ov(page, "note", "", null, false, 0);
}

export async function card(page: Page, id: string) {
  const c = byId[id];
  state.index = c.index;
  await ov(page, "card", c.card, c.text, c.index);
  await page.waitForTimeout(Math.max(3500, c.text.length * 60));
  state.index = 0;
  await ov(page, "card", "", "", 0);
}

export async function installOverlay(context: BrowserContext) {
  await context.exposeBinding("__overlayState", () => state);
  await context.addInitScript({ path: new URL("./overlay.js", import.meta.url).pathname });
}
