import { describe, expect, it } from "vitest";
import { guessTemplate, looksLikeProjectRequest, suggestName } from "./codron-handoff";

describe("BQ-Codron chat hand-off", () => {
  it("offers a workspace for build requests", () => {
    expect(looksLikeProjectRequest("Build me a todo app with React")).toBe(true);
    expect(looksLikeProjectRequest("Create a 2D platformer game")).toBe(true);
    expect(looksLikeProjectRequest("make a python script that renames my files")).toBe(true);
  });
  it("does not offer a workspace for ordinary chat", () => {
    expect(looksLikeProjectRequest("hello")).toBe(false);
    expect(looksLikeProjectRequest("What is a REST API?")).toBe(false);
    expect(looksLikeProjectRequest("Explain how React hooks work")).toBe(false);
    expect(looksLikeProjectRequest("thanks, that was helpful")).toBe(false);
  });
  it("picks a sensible template", () => {
    expect(guessTemplate("Create a 2D platformer game")).toBe("phaser-game");
    expect(guessTemplate("make a 3D game in three.js")).toBe("three-game");
    expect(guessTemplate("Build a Godot game")).toBe("godot");
    expect(guessTemplate("train a neural network on my dataset")).toBe("ml-training");
    expect(guessTemplate("Build an Express API backend")).toBe("node-api");
    expect(guessTemplate("Build me a landing page website")).toBe("react-vite");
    expect(guessTemplate("Build a Vue dashboard")).toBe("vue-vite");
    expect(guessTemplate("Make a mobile app for tracking water")).toBe("mobile-pwa");
    expect(guessTemplate("Create a simple static site in plain HTML")).toBe("static-site");
  });
  it("suggests a short name", () => {
    expect(suggestName("Build me a todo app with React")).toBe("Todo app React");
  });
});
