import { handleApiRoute } from "./api.ts";
import { handleAuthRoute, type RuntimeEnv } from "./auth.ts";
import { jsonResponse } from "./http.ts";

export function createWorkerHandler(fetchImpl: typeof fetch = fetch) {
  return {
    async fetch(
      request: Request,
      env: RuntimeEnv,
      _ctx: ExecutionContext,
    ): Promise<Response> {
      const url = new URL(request.url);

      try {
        if (url.pathname === "/health" && request.method === "GET") {
          return jsonResponse({ ok: true });
        }

        if (url.pathname.startsWith("/auth/")) {
          const authResponse = await handleAuthRoute(request, url, env, fetchImpl);
          if (authResponse) return authResponse;
          return jsonResponse({ error: "Auth endpoint not found." }, 404);
        }

        if (url.pathname.startsWith("/api/")) {
          const apiResponse = await handleApiRoute(request, url, env, fetchImpl);
          if (apiResponse) return apiResponse;
        }

        return jsonResponse({ error: "Not found." }, 404);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          JSON.stringify({
            message: "Unhandled Worker error",
            method: request.method,
            path: url.pathname,
            error: message,
          }),
        );
        return jsonResponse({ error: "Internal server error." }, 500);
      }
    },
  };
}

export default createWorkerHandler();
