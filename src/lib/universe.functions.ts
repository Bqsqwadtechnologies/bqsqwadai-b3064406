import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { 
  OFFICIAL_CHARACTERS, 
  LANDLY_LOCATIONS, 
  VEHICLES,
  BQ_ANIMATION_STYLE 
} from "./animation-catalog";

export const getUniverseConfig = createServerFn({ method: "GET" })
  .handler(async () => {
    return {
      world: "LANTLY",
      style: BQ_ANIMATION_STYLE,
      characters: OFFICIAL_CHARACTERS.map(c => ({
        id: c.id,
        name: c.name,
        role: c.role,
        team: c.team,
        description: c.summary
      })),
      locations: LANDLY_LOCATIONS.map(l => ({
        id: l.id,
        name: l.name,
        category: l.category,
        description: l.description
      })),
      vehicles: VEHICLES.map(v => ({
        id: v.id,
        name: v.name,
        ownerId: v.owner,
        description: v.description
      }))
    };
  });
