import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const coords = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

export const lookupAddress = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => coords.parse(input))
  .handler(async ({ data }) => {
    const { reverseGeocode } = await import("@/lib/places.server");
    return { address: await reverseGeocode(data.lat, data.lon) };
  });

export const findPlace = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        query: z.string().trim().min(2).max(160),
        near: coords.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { geocode } = await import("@/lib/places.server");
    try {
      return { place: await geocode(data.query, data.near), error: null as string | null };
    } catch (error) {
      return { place: null, error: error instanceof Error ? error.message : "Lookup failed." };
    }
  });

export const findNearby = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
        category: z.string().trim().min(2).max(40),
        radius: z.number().min(500).max(25000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { nearbyPlaces } = await import("@/lib/places.server");
    try {
      const places = await nearbyPlaces(data.lat, data.lon, data.category, data.radius ?? 5000);
      return { places, error: null as string | null };
    } catch (error) {
      return {
        places: [],
        error: error instanceof Error ? error.message : "Nearby search is unavailable right now.",
      };
    }
  });

export const planRoute = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ from: coords, to: coords }).parse(input))
  .handler(async ({ data }) => {
    const { routeBetween } = await import("@/lib/places.server");
    return { route: await routeBetween(data.from, data.to) };
  });