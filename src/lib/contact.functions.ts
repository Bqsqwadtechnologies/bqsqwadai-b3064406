import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Persists a contact enquiry so the team can act on it. */
export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(120),
        email: z.string().trim().email().max(200),
        subject: z.string().trim().max(200).optional().default(""),
        message: z.string().trim().min(1).max(5000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { adminSetDoc } = await import("./firebase-admin.server");
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    await adminSetDoc(`contactMessages/${id}`, {
      name: data.name,
      email: data.email,
      subject: data.subject || "(no subject)",
      message: data.message,
      status: "new",
      createdAt: new Date().toISOString(),
    });
    return { ok: true as const, id };
  });
