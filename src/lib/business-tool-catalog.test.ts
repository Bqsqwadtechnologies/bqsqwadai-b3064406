import { describe, expect, it } from "vitest";
import { BUSINESS_TOOL_CATALOG, groupCatalog, toolsForPlanOrAll } from "./business-tool-catalog";

describe("broad business tool catalog", () => {
  it("offers many categories and keeps KYC optional", () => {
    expect(BUSINESS_TOOL_CATALOG.length).toBeGreaterThan(20);
    const kyc = BUSINESS_TOOL_CATALOG.filter((t) => t.category === "identity");
    expect(kyc.length).toBeGreaterThan(0);
    expect(kyc.every((t) => t.optional)).toBe(true);
  });

  it("returns the full catalog when a plan lists nothing", () => {
    expect(toolsForPlanOrAll(null).length).toBe(BUSINESS_TOOL_CATALOG.length);
    expect(toolsForPlanOrAll([]).length).toBe(BUSINESS_TOOL_CATALOG.length);
  });

  it("filters to the plan when the plan names tools", () => {
    const only = toolsForPlanOrAll(["gmail", "slack"]);
    expect(only.map((t) => t.id).sort()).toEqual(["gmail", "slack"]);
  });

  it("groups without empty sections", () => {
    const groups = groupCatalog(BUSINESS_TOOL_CATALOG);
    expect(groups.every((g) => g.tools.length > 0)).toBe(true);
    expect(groups.some((g) => g.category === "identity")).toBe(true);
  });
});
