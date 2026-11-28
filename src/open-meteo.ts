// Small fetch helpers for the Open-Meteo APIs. No API key is needed.

export const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
export const AIR_QUALITY_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";

export type Units = "metric" | "imperial";

// Open-Meteo returns this JSON body on errors: { "error": true, "reason": "..." }
interface OpenMeteoError {
  error?: boolean;
  reason?: string;
}

export function buildUrl(base: string, params: Record<string, string>): string {
  const search = new URLSearchParams(params);
  return base + "?" + search.toString();
}

// Extra query parameters that switch the units to imperial. Metric is Open-Meteo's default.
export function unitParams(units: Units): Record<string, string> {
  if (units === "imperial") {
    return {
      temperature_unit: "fahrenheit",
      wind_speed_unit: "mph",
      precipitation_unit: "inch",
    };
  }
  return {};
}

// Fetches JSON and throws a readable error when the request fails.
// cacheSeconds > 0 lets Cloudflare cache the upstream response for that long.
export async function getJson(url: string, cacheSeconds: number): Promise<any> {
  const init: RequestInit<RequestInitCfProperties> = {};
  if (cacheSeconds > 0) {
    init.cf = { cacheTtl: cacheSeconds, cacheEverything: true };
  }
  const response = await fetch(url, init);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Open-Meteo returned an unreadable response (HTTP " + response.status + ")");
  }
  if (!response.ok) {
    const err = body as OpenMeteoError;
    const reason = err.reason ?? "HTTP " + response.status;
    throw new Error("Open-Meteo error: " + reason);
  }
  return body;
}
