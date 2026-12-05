import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

const nodeEnv =
  (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env ?? {};
const customDomain = nodeEnv.CUSTOM_DOMAIN?.trim() || "cordnotes.fireinakage.com";

export default defineConfig(({ isPreview }) => ({
  worker: {
    name: "cordnotes",
    compatibilityDate: "2026-12-04",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "none",
      runWorkerFirst: ["/api/*", "/auth/*", "/health"],
    },
    ...(customDomain && !isPreview ? { domains: [customDomain] } : {}),
    observability: {
      enabled: true,
      logs: { enabled: true, headSamplingRate: 1 },
      traces: { enabled: true, headSamplingRate: 0.1 },
    },
    env: {
      DB: bindings.d1({
        name: "cordnotes-db",
        id: nodeEnv.D1_DATABASE_ID || "6e02cca3-7275-4714-96c6-44ce1a73b301",
      }),
      FILES: bindings.r2({
        name: "cordnotes-files",
      }),
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      DISCORD_BOT_TOKEN: bindings.secret(),
      DISCORD_CLIENT_ID: bindings.secret(),
      DISCORD_CLIENT_SECRET: bindings.secret(),
      ENABLE_DEMO_LOGIN: bindings.text(nodeEnv.ENABLE_DEMO_LOGIN === "true" ? "true" : "false"),
      ADMIN_GITHUB_USERS: bindings.text(nodeEnv.ADMIN_GITHUB_USERS?.trim() || "fireinakage"),
      ...(nodeEnv.BASE_URL ? { BASE_URL: bindings.text(nodeEnv.BASE_URL) } : {}),
    },
  },
}));
