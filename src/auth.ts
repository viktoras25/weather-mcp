// A single shared secret (the MCP_SECRET worker secret) protects the server,
// so the Worker is not an open proxy to Open-Meteo.

// The Workers runtime adds timingSafeEqual to crypto.subtle. @types/node's SubtleCrypto type
// hides it, so we describe it ourselves.
interface WorkersSubtle {
  timingSafeEqual(a: ArrayBufferView, b: ArrayBufferView): boolean;
}

// Constant-time comparison to avoid leaking the secret through timing.
// Uses the Workers built-in: https://developers.cloudflare.com/workers/examples/basic-auth/
export function safeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const subtle = crypto.subtle as unknown as WorkersSubtle;

  // timingSafeEqual throws on different lengths. Don't return early either (that leaks the length):
  // compare `a` with itself so the time depends only on the caller's input, then negate.
  if (aBytes.byteLength !== bBytes.byteLength) {
    return !subtle.timingSafeEqual(aBytes, aBytes);
  }
  return subtle.timingSafeEqual(aBytes, bBytes);
}

// The token from "/mcp/<token>" or from "Authorization: Bearer <token>" on "/mcp".
// Returns null for any other path, and "" when the path has no token.
export function extractToken(pathname: string, authorization: string | null): string | null {
  if (pathname.startsWith("/mcp/")) {
    try {
      return decodeURIComponent(pathname.slice("/mcp/".length));
    } catch {
      return "";
    }
  }
  if (pathname === "/mcp") {
    const header = authorization ?? "";
    if (header.startsWith("Bearer ")) {
      return header.slice(7);
    }
    return "";
  }
  return null;
}

export function isAuthorized(secret: string | undefined, token: string): boolean {
  if (secret === undefined || secret === "") {
    return false;
  }
  if (token === "") {
    return false;
  }
  return safeEqual(token, secret);
}
