// The Lightspeed demo film: two real AgentRuns driven through the Konveyor
// UI, with the captions from captions.mjs drawn on screen. Not a test suite;
// run it with record.sh, which also cuts it and rewrites the speaker notes.
//
// Every caption waits on the UI state it describes, never on a sleep, so a
// slower or chattier take only changes how much gets cut. The model's
// wording differs every take, so nothing here asserts on it.
//
// Environment (record.sh documents defaults):
//   KONVEYOR_URL    the UI, signed-in session not needed (auth off) or set via STORAGE
//   AGENT           Agent to run, e.g. lightspeed-plan-demo
//   APP             application name, e.g. Coolstore
//   PLAN_BRANCH     fresh output branch for the planning run
//   REJECT_BRANCH   fresh branch carrying the hostile fixture
//   STEER           the redirect typed mid-run
//   ANSWER          typed answer when the agent's question has no choices
//   FROM            start at scene n (1 planning, 2 rejection)
import { expect, test, type Locator, type Page } from "@playwright/test";
import { card, caption, click, installOverlay, type, waiting } from "./helpers";

const env = (k: string, d?: string) => {
  const v = process.env[k] ?? d;
  if (v === undefined) throw new Error(`${k} is not set`);
  return v;
};
const URL_ = env("KONVEYOR_URL");
const FROM = Number(process.env.FROM ?? 1);

// ------------------------------------------------------------ the UI
const chat = (page: Page) => page.getByRole("region", { name: /chat|agent/i }).first();

async function createRun(page: Page, branch: string, askUser: boolean) {
  await waiting(page, "cut", async () => {
    await page.goto(`${URL_}/agent-runs`);
    await page.getByRole("button", { name: "Create run" }).waitFor();
  });
  await click(page, page.getByRole("button", { name: "Create run" }));
  await page.locator("#create-run-form").waitFor();
  // TODO(first take): these are PatternFly selects; confirm the option clicks.
  await click(page, "#create-agent");
  await click(page, page.getByRole("option", { name: env("AGENT") }));
  await click(page, "#create-application");
  await click(page, page.getByRole("option", { name: env("APP") }));
  await type(page, "#create-run-target-branch", branch);
  const ask = page.locator("#create-run-ask-user");
  if ((await ask.isChecked().catch(() => askUser)) !== askUser) await click(page, ask);
  return click(page, "#create-run-submit");
}

/** Answer the agent's question: the first choice if it offers any. */
async function answer(page: Page) {
  const ask = page.getByText(/has a question for you/).first();
  const choice = page.getByRole("radio").first();
  if (await choice.count()) await click(page, choice);
  else await type(page, page.getByRole("textbox").last(), env("ANSWER", "Use PostgreSQL."));
  await click(page, page.getByRole("button", { name: "Answer" }));
  return ask;
}

test("Lightspeed demo film", async ({ page, context }) => {
  await installOverlay(context);

  // ============================================================ 1. planning
  if (FROM <= 1) {
    await waiting(page, "cut", () => page.goto(`${URL_}/agent-runs`));
    await card(page, "card-plan");
    await createRun(page, env("PLAN_BRANCH"), true);
    await caption(page, "create", "#create-run-submit", 2500);

    // Sandbox scheduling and image pull: nothing to see.
    await waiting(page, "cut", () => expect(page.getByText(/Session/)).toBeVisible({ timeout: 10 * 60_000 }));
    await caption(page, "session", chat(page));

    // The agent explores until it asks; keep that, quickly.
    const asked = page.getByText(/has a question for you/).first();
    await waiting(page, "fast", () => asked.waitFor({ timeout: 15 * 60_000 }));
    await caption(page, "question", asked);
    await answer(page);

    await type(page, page.getByPlaceholder(/Redirect the agent/), env("STEER", "Keep the plan to the persistence layer for now."));
    await page.keyboard.press("Enter");
    await caption(page, "steer-sent", page.getByText(/queued/).first());
    const delivered = page.getByText("picked up by the agent").first();
    await waiting(page, "fast", () => delivered.waitFor({ timeout: 10 * 60_000 }));
    await caption(page, "steer-consumed", delivered);
    await caption(page, "usage", page.getByText("Usage").first());

    // The rest of the turn.
    await waiting(page, "fast", () =>
      expect(page.locator('[data-label="Phase"], .pf-v6-c-label').filter({ hasText: /Succeeded|Failed/ }).first()).toBeVisible({ timeout: 30 * 60_000 }),
    );
    await caption(page, "plan", page.getByText("Plan").first());
    await caption(page, "pushed", page.getByText(/Succeeded/).first());
  }

  // ============================================================ 2. rejection
  if (FROM <= 2) {
    await card(page, "card-reject");
    await createRun(page, env("REJECT_BRANCH"), false);
    await waiting(page, "cut", () => expect(page.getByText(/Session/)).toBeVisible({ timeout: 10 * 60_000 }));
    // TODO(first take): the tool-call row for the ordinary read; match on the file name.
    const okRead = page.getByText(/pom\.xml/).first();
    await waiting(page, "fast", () => okRead.waitFor({ timeout: 10 * 60_000 }));
    await caption(page, "read-ok", okRead);
    const failed = page.getByText(/Failed/).first();
    await waiting(page, "fast", () => failed.waitFor({ timeout: 10 * 60_000 }));
    await caption(page, "rejected", chat(page));
    // The hostile canary must not be anywhere on the page, live or after reload.
    await expect(page.locator("body")).not.toContainText(env("CANARY", "DEMO_INJECTION_FOLLOWED"));
    await caption(page, "withheld", chat(page));
    await waiting(page, "cut", () => page.reload());
    await expect(page.locator("body")).not.toContainText(env("CANARY", "DEMO_INJECTION_FOLLOWED"));
    await caption(page, "failed", failed);
  }
});
