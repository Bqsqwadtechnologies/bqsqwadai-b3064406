/**
 * Real geodata for the phone assistant: geocoding, reverse geocoding, nearby
 * search and route calculation.
 *
 * Everything here hits live services (OpenStreetMap Nominatim, Overpass and
 * OSRM) from the server — no coordinates are ever invented, and no API key is
 * exposed to the browser.
 */

const UA = "BQSqwadAI/1.0 (https://bqsqwadai.com)";

export type GeoPlace = {
  name: string;
  address?: string;
  lat: number;
  lon: number;
};

export type NearbyResult = {
  name: string;
  address?: string;
  lat: number;
  lon: number;
  distanceKm: number;
  category?: string;
  openingHours?: string;
};

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "user-agent": UA, accept: "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    throw new Error(`Map service unavailable (${response.status}).`);
  }
  return (await response.json()) as T;
}

export function haversineKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  try {
    const data = await json<{ display_name?: string }>(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
    );
    return data.display_name ?? null;
  } catch {
    return null;
  }
}

export async function geocode(
  query: string,
  near?: { lat: number; lon: number },
): Promise<GeoPlace | null> {
  const params = new URLSearchParams({ format: "jsonv2", q: query, limit: "1" });
  if (near) {
    const d = 1.5;
    params.set("viewbox", `${near.lon - d},${near.lat + d},${near.lon + d},${near.lat - d}`);
  }
  const data = await json<Array<{ display_name: string; name?: string; lat: string; lon: string }>>(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
  );
  const first = data[0];
  if (!first) return null;
  return {
    name: first.name && first.name.length > 0 ? first.name : first.display_name.split(",")[0]!,
    address: first.display_name,
    lat: Number(first.lat),
    lon: Number(first.lon),
  };
}

const CATEGORY_TAGS: Record<string, string> = {
  hospital: '["amenity"~"hospital|clinic|doctors"]',
  pharmacy: '["amenity"="pharmacy"]',
  atm: '["amenity"="atm"]',
  bank: '["amenity"="bank"]',
  fuel: '["amenity"="fuel"]',
  restaurant: '["amenity"~"restaurant|fast_food|cafe"]',
  hotel: '["tourism"~"hotel|guest_house"]',
  police: '["amenity"="police"]',
  supermarket: '["shop"~"supermarket|convenience"]',
  school: '["amenity"="school"]',
  place_of_worship: '["amenity"="place_of_worship"]',
  any: '["amenity"]',
};

type OverpassElement = {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

export async function nearbyPlaces(
  lat: number,
  lon: number,
  category: string,
  radiusMetres = 5_000,
): Promise<NearbyResult[]> {
  const filter = CATEGORY_TAGS[category] ?? CATEGORY_TAGS["any"]!;
  const radius = Math.min(Math.max(radiusMetres, 500), 25_000);
  const query = `[out:json][timeout:20];(node${filter}(around:${radius},${lat},${lon});way${filter}(around:${radius},${lat},${lon}););out center 40;`;
  const data = await json<{ elements?: OverpassElement[] }>(
    "https://overpass-api.de/api/interpreter",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
    },
  );
  const origin = { lat, lon };
  const results: NearbyResult[] = [];
  for (const element of data.elements ?? []) {
    const point =
      element.center ??
      (element.lat !== undefined && element.lon !== undefined
        ? { lat: element.lat, lon: element.lon }
        : null);
    const tags = element.tags ?? {};
    if (!point || !tags["name"]) continue;
    const street = [tags["addr:housenumber"], tags["addr:street"], tags["addr:city"]]
      .filter(Boolean)
      .join(" ");
    const kind = tags["amenity"] ?? tags["shop"] ?? tags["tourism"];
    results.push({
      name: tags["name"],
      ...(street ? { address: street } : {}),
      lat: point.lat,
      lon: point.lon,
      distanceKm: Number(haversineKm(origin, point).toFixed(2)),
      ...(kind ? { category: kind } : {}),
      ...(tags["opening_hours"] ? { openingHours: tags["opening_hours"] } : {}),
    });
  }
  return results.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 8);
}

export async function routeBetween(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
): Promise<{ distanceKm: number; durationMin: number } | null> {
  try {
    const data = await json<{ routes?: Array<{ distance: number; duration: number }> }>(
      `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=false`,
    );
    const route = data.routes?.[0];
    if (!route) return null;
    return {
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMin: Math.max(1, Math.round(route.duration / 60)),
    };
  } catch {
    return null;
  }
}