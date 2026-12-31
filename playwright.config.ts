import { defineConfig, devices } from "@playwright/test";

// Tests talk to Supabase too (to mint sign-in links), so load the same env as the app.
try {
  process.loadEnvFile(".env.local");
} catch {
  // Fall back to the ambient environment (e.g. CI).
}

// Its own port, so it never reuses your dev server (which would lack the test-only env below).
const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;
// The AI model's stand-in (tests/e2e/fake-gemini.mjs). Tests never call the real one.
const AI_PORT = PORT + 1000;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // The flows walk many pages while the dev server compiles them and Supabase answers over the network.
  timeout: 90_000,
  expect: { timeout: 20_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      // Locally, drive the installed Google Chrome (no browser download). CI uses Playwright's Chromium.
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : "chrome"),
        // Headless Chrome draws the figures on the processor, which takes a whole core. Macs can use their graphics chip.
        launchOptions: process.platform === "darwin" ? { args: ["--use-angle=metal", "--ignore-gpu-blocklist"] } : {},
      },
    },
  ],
  webServer: [
    {
      command: "node tests/e2e/fake-gemini.mjs",
      url: `http://127.0.0.1:${AI_PORT}/`,
      reuseExistingServer: !process.env.CI,
      env: { FAKE_GEMINI_PORT: String(AI_PORT) },
    },
    {
      command: process.env.CI ? `npm run build && npm run start -- -p ${PORT}` : `npm run dev -- -p ${PORT}`,
      url: `${baseURL}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_SITE_URL: baseURL,
        // Test users have fake addresses: never email them (protects a hosted project's sender reputation).
        DISABLE_INVITE_EMAILS: "1",
        AI_PROVIDER: "gemini",
        AI_MODEL: "fake-gemini",
        AI_API_KEY: "fake-key-for-tests",
        AI_BASE_URL: `http://127.0.0.1:${AI_PORT}`,
      },
    },
  ],
});
