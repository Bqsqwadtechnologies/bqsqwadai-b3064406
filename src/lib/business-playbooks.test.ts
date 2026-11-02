import { describe, expect, it } from "vitest";
import { PLAYBOOKS } from "./business-playbooks.server";

describe("Business AI playbooks", () => {
  it("defines the three required playbooks", () => {
    const ids = PLAYBOOKS.map((p) => p.id).sort();
    expect(ids).toEqual(["bvn_confirmation", "change_date_of_birth", "open_account"].sort());
  });

  it("keeps secret fields off the chat surface", () => {
    for (const p of PLAYBOOKS) {
      expect(p.secretFields.length).toBeGreaterThan(0);
      expect(p.summary.toLowerCase()).toMatch(/never|off-chat|secure|only/);
      for (const field of p.secretFields) {
        expect(["otp", "bvn", "nin", "dateOfBirth"]).toContain(field);
      }
    }
  });
});
