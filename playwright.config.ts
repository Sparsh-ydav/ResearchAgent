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

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // The flows walk many pages while the dev server compiles them and Supabase answers over the network.
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      // Locally, drive the installed Google Chrome (no browser download). CI uses Playwright's Chromium.
      use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : "chrome") },
    },
  ],
  webServer: {
    command: process.env.CI ? `npm run build && npm run start -- -p ${PORT}` : `npm run dev -- -p ${PORT}`,
    url: `${baseURL}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // Test users have fake addresses: never email them (protects a hosted project's sender reputation).
    env: { NEXT_PUBLIC_SITE_URL: baseURL, DISABLE_INVITE_EMAILS: "1" },
  },
});
