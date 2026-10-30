import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

export default defineTool({
  name: "get_public_catalog",
  title: "Get public plans and prices",
  description: "Return BQ Sqwad AI's public plans, prices, credit pricing and channel availability.",
  inputSchema: {
    section: z.enum(["all", "pricing", "business", "organizationPlans", "paymentPlans", "integrations"]).default("all").describe("Which part of the catalog to return."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ section }) => {
    const { Route } = await import("@/routes/api/public/catalog");
    const handlers = (Route.options as any).server.handlers;
    const res: Response = await handlers.GET({ request: new Request("https://bqsqwadai.com/api/public/catalog") });
    const data = await res.json();
    if (!res.ok) return { isError: true, content: [{ type: "text", text: "The catalog is temporarily unavailable." }] };
    const out = section === "all" ? data : { [section]: data[section] };
    return { content: [{ type: "text", text: JSON.stringify(out) }] };
  },
});
