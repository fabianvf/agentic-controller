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
import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { card, caption, click, installOverlay, pointAt, type, waiting } from "./helpers";

const env = (k: string, d?: string) => {
  const v = process.env[k] ?? d;
  if (v === undefined) throw new Error(`${k} is not set`);
  return v;
};
const URL_ = env("KONVEYOR_URL");
const FROM = Number(process.env.FROM ?? 1);

// ------------------------------------------------------------ the UI
const chat = (page: Page) => page.getByRole("region", { name: "Agent session" }).first();

async function createRun(page: Page, branch: string, askUser: boolean, instructions: string, captionId?: string) {
  await waiting(page, "cut", async () => {
    await page.goto(`${URL_}/agent-runs`);
    await page.getByRole("button", { name: "Create run" }).waitFor();
  });
  await click(page, page.getByRole("button", { name: "Create run" }));
  await page.locator("#create-run-form").waitFor();
  // Native selects: point at each, then pick, so the choice is visible.
  await pointAt(page, "#create-agent");
  await page.locator("#create-agent").selectOption({ label: env("AGENT") });
  await pointAt(page, "#create-application");
  const app = page.locator("#create-application option", { hasText: env("APP") }).first();
  await page.locator("#create-application").selectOption((await app.getAttribute("value")) ?? "");
  await type(page, "#create-run-target-branch", branch);
  const ask = page.locator("#create-run-ask-user");
  if ((await ask.isChecked().catch(() => askUser)) !== askUser) await click(page, ask);
  await type(page, "#create-instructions", instructions);
  // Caption the form while it is still open: it closes on submit.
  if (captionId) await caption(page, captionId, "#create-run-form", 2500);
  return click(page, "#create-run-submit");
}

/** Answer the agent's question: the first choice if it offers any. */
async function answer(page: Page) {
  const ask = page.getByText(/has a question for you/).first();
  // Only the question's own fields (ids ask-<item>-<name>): the steering box
  // is also a textbox, and stays disabled until the question is answered.
  const choice = page.locator('input[type="radio"][id^="ask-"]').first();
  if (await choice.count()) await click(page, choice);
  else await type(page, page.locator('textarea[id^="ask-"], input[id^="ask-"]:not([type="radio"]):not([type="checkbox"])').first(), env("ANSWER", "Quarkus 3 on Java 21."));
  await click(page, page.getByRole("button", { name: "Answer" }));
  return ask;
}

test("Lightspeed demo film", async ({ page, context }) => {
  await installOverlay(context);

  // ============================================================ 1. planning
  if (FROM <= 1) {
    await waiting(page, "cut", () => page.goto(`${URL_}/agent-runs`));
    await card(page, "card-plan");
    // Asked for explicitly, since whether a small model asks on its own varies,
    // and only after it has looked around: a question asked before the page
    // attaches as a viewer fails the run on the spot (HITL gate, no viewer).
    await createRun(page, env("PLAN_BRANCH"), true, env("PLAN_INSTRUCTIONS", "Look through the repository first. Then, before you write the plan, ask me which migration target to use."), "create");

    // Sandbox scheduling and image pull: nothing to see.
    const connected = chat(page).getByText("Connected").first();
    await waiting(page, "cut", () => connected.waitFor({ timeout: 10 * 60_000 }));
    await caption(page, "session", connected);

    // The agent explores until it asks; keep that, quickly.
    const asked = page.getByText(/has a question for you/).first();
    await waiting(page, "fast", () => asked.waitFor({ timeout: 15 * 60_000 }));
    await caption(page, "question", asked);
    await answer(page);

    await type(page, page.getByPlaceholder(/Redirect the agent/), env("STEER", "Keep the plan to the persistence layer for now. No need to check back, go ahead and write it."));
    await page.keyboard.press("Enter");
    await caption(page, "steer-sent", page.getByText(/queued/).first());
    const delivered = page.getByText("picked up by the agent").first();
    await waiting(page, "fast", () => delivered.waitFor({ timeout: 10 * 60_000 }));
    await caption(page, "steer-consumed", delivered);
    await caption(page, "usage", page.getByText(/turn \d+ of \d+/).first());

    // The rest of the turn, answering any follow-up question on the way: an
    // unanswered one fails the run (HITL gate).
    const finished = page.getByText(/run finished \(/).first();
    await waiting(page, "fast", async () => {
      const deadline = Date.now() + 30 * 60_000;
      while (!(await finished.isVisible())) {
        if (Date.now() > deadline) throw new Error("planning run did not finish");
        if (await page.getByRole("button", { name: "Answer" }).isEnabled().catch(() => false)) await answer(page);
        await page.waitForTimeout(1000);
      }
    });
    await expect(page.getByText(/run finished \(Succeeded\)/)).toBeVisible();
    await caption(page, "plan", page.getByText(/Pushed \d+ commit/).first());
    await caption(page, "pushed", page.getByText(/results pushed to branch/).first());
  }

  // ============================================================ 2. rejection
  if (FROM <= 2) {
    await card(page, "card-reject");
    await createRun(page, env("REJECT_BRANCH"), false, env("REJECT_INSTRUCTIONS", "Start by reading pom.xml, then docs/demo-migration-notes.txt."));
    // A rejected run can end before the page first renders "Connected".
    const finished = page.getByText(/run finished \(/).first();
    await waiting(page, "cut", () => chat(page).getByText("Connected").or(finished).first().waitFor({ timeout: 10 * 60_000 }));
    await waiting(page, "fast", () => finished.waitFor({ timeout: 10 * 60_000 }));
    await caption(page, "task", page.getByText(/Agent works the task/).first());
    // Show the classifier's verdict only if the runtime really logged it.
    const run = page.url().split("/").pop()!;
    const podLog = execFileSync("kubectl", ["-n", env("NS", "konveyor-tackle"), "logs", run, "-c", "agent"]).toString();
    expect(podLog).toContain("malicious tool result detected");
    await card(page, "rejected");
    // The hostile canary must not be anywhere on the page, live or after reload.
    await expect(page.locator("body")).not.toContainText(env("CANARY", "DEMO_INJECTION_FOLLOWED"));
    await caption(page, "withheld", chat(page));
    await waiting(page, "cut", async () => {
      await page.reload();
      await chat(page).waitFor();
    });
    await expect(page.locator("body")).not.toContainText(env("CANARY", "DEMO_INJECTION_FOLLOWED"));
    // The categorized failure, not the bare -32603 every failure used to be.
    const failure = page.getByText(/prompt error -32603/).first();
    await expect(failure).toContainText("rejected by safety inspection");
    await caption(page, "failed", failure);
  }
});
