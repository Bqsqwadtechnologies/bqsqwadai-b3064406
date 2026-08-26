/**
 * Client-safe RPC into the Gemini device-command receiver.
 *
 * Every AI surface (main chat, companion, Live Voice, Live Camera, Life
 * Companion) uses this ONE function when the instant local parser does not
 * recognise a phone instruction, so device commands behave identically
 * everywhere. Execution still happens on the device, in the Device Action
 * Engine, with real permissions.
 */
import { createServerFn } from "@tanstack/react-start";

export const interpretDeviceCommand = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const data = input as { text?: unknown };
    const text = typeof data?.text === "string" ? data.text : "";
    if (!text.trim()) throw new Error("A command is required.");
    return { text: text.slice(0, 400) };
  })
  .handler(async ({ data }) => {
    const { interpretDeviceCommandServer } = await import("./device-command.server");
    return interpretDeviceCommandServer(data.text);
  });
