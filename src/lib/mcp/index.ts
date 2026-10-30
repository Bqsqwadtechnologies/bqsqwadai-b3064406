import { defineMcp } from "@lovable.dev/mcp-js";
import catalogTool from "./tools/catalog";

export default defineMcp({
  name: "bq-sqwad-ai",
  title: "BQ Sqwad AI",
  version: "0.1.0",
  instructions: "Public information about BQ Sqwad AI. Use get_public_catalog for plans, prices and available channels. No account data is available.",
  tools: [catalogTool],
});
