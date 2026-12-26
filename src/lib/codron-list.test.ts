import { describe, expect, it } from "vitest";
import { cleanFolder, filterWorkspaces, foldersOf } from "./codron-list";

const ws = [
  {
    name: "Shop 2",
    template: "web",
    folder: "Clients",
    lastActiveAt: "2026-01-03",
    createdAt: "2026-01-01",
  },
  {
    name: "shop 10",
    template: "web",
    folder: "clients ",
    lastActiveAt: "2026-01-01",
    createdAt: "2026-01-05",
  },
  {
    name: "Game",
    template: "godot",
    folder: "",
    lastActiveAt: "2026-01-02",
    createdAt: "2026-01-02",
  },
];

describe("codron list", () => {
  it("cleans folder names", () => {
    expect(cleanFolder("  My \n  Apps ")).toBe("My Apps");
    expect(cleanFolder(undefined)).toBe("");
    expect(cleanFolder("x".repeat(60))).toHaveLength(40);
  });
  it("lists unique folders", () => {
    expect(foldersOf(ws)).toEqual(["Clients"]);
  });
  it("filters by folder and words, sorts", () => {
    expect(filterWorkspaces(ws, {}).map((w) => w.name)).toEqual(["Shop 2", "Game", "shop 10"]);
    expect(filterWorkspaces(ws, { sort: "name" }).map((w) => w.name)).toEqual([
      "Game",
      "Shop 2",
      "shop 10",
    ]);
    expect(filterWorkspaces(ws, { sort: "created" })[0]!.name).toBe("shop 10");
    expect(filterWorkspaces(ws, { folder: "CLIENTS" })).toHaveLength(2);
    expect(filterWorkspaces(ws, { folder: "" }).map((w) => w.name)).toEqual(["Game"]);
    expect(
      filterWorkspaces(ws, {
        query: "3d game",
        label: (t) => (t === "godot" ? "Godot 3D game" : t),
      }),
    ).toHaveLength(1);
    expect(filterWorkspaces(ws, { query: "shop clients" })).toHaveLength(2);
  });
});
