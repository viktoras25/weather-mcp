import { buildUrl, getJson, GEOCODING_URL } from "./open-meteo";

export interface Place {
  name: string;
  country: string | null;
  region: string | null;
  latitude: number;
  longitude: number;
  timezone: string | null;
}

interface GeocodingResult {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export async function searchPlaces(query: string, count: number): Promise<Place[]> {
  const url = buildUrl(GEOCODING_URL, { name: query, count: String(count), language: "en", format: "json" });
  const data = await getJson(url, 86400);
  const results: GeocodingResult[] = data.results ?? [];
  const places: Place[] = [];
  for (const r of results) {
    places.push({
      name: r.name,
      country: r.country ?? null,
      region: r.admin1 ?? null,
      latitude: r.latitude,
      longitude: r.longitude,
      timezone: r.timezone ?? null,
    });
  }
  return places;
}

export interface LocationInput {
  location?: string;
  latitude?: number;
  longitude?: number;
}

// Turns either a place name or coordinates into a Place. Coordinates win when both are given.
export async function resolveLocation(input: LocationInput): Promise<Place> {
  if (input.latitude !== undefined && input.longitude !== undefined) {
    return {
      name: input.location ?? input.latitude + ", " + input.longitude,
      country: null,
      region: null,
      latitude: input.latitude,
      longitude: input.longitude,
      timezone: null,
    };
  }
  if (input.latitude !== undefined || input.longitude !== undefined) {
    throw new Error("Give both latitude and longitude, or a location name.");
  }
  if (input.location === undefined || input.location.trim() === "") {
    throw new Error("Give a location name, or latitude and longitude.");
  }
  const places = await searchPlaces(input.location, 1);
  if (places.length === 0) {
    throw new Error('No place found for "' + input.location + '". Try search_location or coordinates.');
  }
  return places[0];
}

export function placeLabel(place: Place): string {
  const parts: string[] = [place.name];
  if (place.region !== null && place.region !== place.name) {
    parts.push(place.region);
  }
  if (place.country !== null) {
    parts.push(place.country);
  }
  return parts.join(", ");
}
