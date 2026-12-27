/**
 * Refuse cross-site POST/DELETE to our route handlers (Server Actions already check this).
 * The session cookie is SameSite=Lax, so other sites cannot act as a signed-in rider anyway;
 * this also stops them spending someone's Ask allowance from their browser.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // same-origin fetches from older browsers, curl, server-to-server
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
