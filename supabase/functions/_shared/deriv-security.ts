export const DERIV_APP_ID = "34TEm2Gavyti0dcVDw73V";

const DEFAULT_ORIGINS = [
  "https://mendtrader-v6-integration-test.onrender.com",
  "https://mendtrader-v6-reconciled-test.onrender.com",
  "https://mendtrader-market-stream-j9w5.onrender.com",
];

export function parseAllowedOrigins(raw?: string): Set<string> {
  const candidates = raw?.trim()
    ? raw.split(",").map((item) => item.trim()).filter(Boolean)
    : DEFAULT_ORIGINS;

  const origins = new Set<string>();
  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" || parsed.origin !== candidate) continue;
      origins.add(parsed.origin);
    } catch {
      // Ignore malformed configuration rather than broadening browser access.
    }
  }
  return origins;
}

export function isAllowedOrigin(
  origin: string,
  allowedOrigins: Set<string>,
): boolean {
  return Boolean(origin) && allowedOrigins.has(origin);
}

export function corsHeadersFor(
  origin: string,
  allowedOrigins: Set<string>,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };

  if (isAllowedOrigin(origin, allowedOrigins)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}
