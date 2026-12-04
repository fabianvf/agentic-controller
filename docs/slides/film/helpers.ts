// The spec side of overlay.js: cursor, clicks, captions, cards and wait
// marks. Shared by film.spec.ts and selftest.spec.ts.
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { byId } from "./captions.mjs";

type Rect = { x: number; y: number; width: number; height: number };
const state = { cursor: { x: 800, y: 500 }, waiting: "", index: 0 };

const ov = (page: Page, call: string, ...args: unknown[]) =>
  page
    .evaluate(([c, a]) => (window as any).__ov?.[c as string](...(a as unknown[])), [call, args] as const)
    .catch(() => {});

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
    await loc(page, target).scrollIntoViewIfNeeded().catch(() => {});
    rect = await loc(page, target).boundingBox().catch(() => null);
  }
  rect ??= { x: state.cursor.x - 10, y: state.cursor.y - 10, width: 20, height: 20 };
  state.index = c.index;
  await ov(page, "note", c.text, rect, !!c.ours, c.index);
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
