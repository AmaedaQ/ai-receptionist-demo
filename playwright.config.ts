import { defineConfig } from "@playwright/test";

// Test-only owner credentials for the dashboard login. The password hash is
// for "owner-test-pass" and is used ONLY by these tests — never a real
// credential. Real deployments set OWNER_EMAIL / OWNER_PASSWORD_HASH in env.
const TEST_OWNER_HASH =
  "scrypt$16f763fe189347113f24f98177d5f238$aeda512833a9a75378c6e92f04800a97cd6669cce6173dbe90e8865ac9c0b0212f7055ed239be3c8237e92c687bee748f9acf96463ce0c8a53e650a4d3707239";

export default defineConfig({
  testDir: "./tests",
  timeout: 60000,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3000" },
  webServer: {
    command: "npm run dev -- -p 3000 -H 127.0.0.1",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: false, // must start fresh so the test owner env vars apply
    timeout: 120000,
    env: {
      CLINIC_PRESET: "all-smiles", // test 8 checks the verified clinic data
      OWNER_EMAIL: "owner@allsmiles.test",
      OWNER_PASSWORD_HASH: TEST_OWNER_HASH,
      OWNER_SESSION_SECRET: "test-only-session-secret",
    },
  },
});
