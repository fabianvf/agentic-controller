// The demo film, recorded at the size it is shown: 1600x900 is 16:9 like the
// slide, and video size must equal the viewport or Playwright scales it and
// the text blurs. Run with record.sh, not on its own.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  timeout: 90 * 60_000,
  workers: 1,
  reporter: [["list"]],
  outputDir: "out/raw",
  use: {
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1,
    video: { mode: "on", size: { width: 1600, height: 900 } },
    launchOptions: { slowMo: 80 },
    ignoreHTTPSErrors: true,
    actionTimeout: 60_000,
  },
});
