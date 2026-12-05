export interface CookieOptions {
  httpOnly?: boolean;
  sameSite?: "Lax" | "Strict" | "None";
  secure?: boolean;
  path?: string;
  maxAge?: number;
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

export function redirectResponse(
  location: string,
  cookies: string[] = [],
): Response {
  const headers = new Headers({
    Location: location,
    ...SECURITY_HEADERS,
  });
  for (const cookie of cookies) {
    headers.append("Set-Cookie", cookie);
  }
  return new Response(null, { status: 302, headers });
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

export function serializeCookie(
  name: string,
  value: string,
  options: CookieOptions = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? "/"}`);
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  }
  if (options.httpOnly !== false) {
    parts.push("HttpOnly");
  }
  parts.push(`SameSite=${options.sameSite ?? "Lax"}`);
  if (options.secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes = 262_144,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number.parseInt(contentLength, 10) > maxBytes) {
    return { ok: false, response: jsonResponse({ error: "Request body too large." }, 413) };
  }

  try {
    const data = (await request.json()) as T;
    if (!data || typeof data !== "object") {
      return { ok: false, response: jsonResponse({ error: "Invalid JSON request body." }, 400) };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, response: jsonResponse({ error: "Invalid JSON request body." }, 400) };
  }
}

export function getBaseUrl(request: Request, configuredBaseUrl?: string): string {
  const trimmed = configuredBaseUrl?.trim();
  if (trimmed) {
    return trimmed.replace(/\/+$/, "");
  }
  return new URL(request.url).origin;
}

export function isHttpsRequest(request: Request): boolean {
  const url = new URL(request.url);
  if (url.protocol === "https:") return true;
  return request.headers.get("x-forwarded-proto") === "https";
}
