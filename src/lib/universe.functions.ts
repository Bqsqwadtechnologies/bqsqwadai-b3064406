import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenInput = z.object({ idToken: z.string().min(20) });

export const getUniverseConfig = createServerFn({ method: "GET" })
  .handler(async () => {
    return {
      world: "LANTLY",
      characters: [
        { id: "star", name: "STAR", role: "Leader", description: "Bright, energetic, and courageous lead character." },
        { id: "ella", name: "ELLA", role: "Technical", description: "Brilliant engineer and problem solver." },
        { id: "ep", name: "EP", role: "Creative", description: "Artistic and expressive visionary." },
        { id: "goodshina", name: "GOODSHINA", role: "Support", description: "Empathetic and kind-hearted teammate." },
        { id: "ziking", name: "ZIKING", role: "Mentor", description: "Wise and experienced guide to the squad." },
      ]
    };
  });
