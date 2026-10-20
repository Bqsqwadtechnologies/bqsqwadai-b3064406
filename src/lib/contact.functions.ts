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
    const { getRequestIP } = await import("@tanstack/react-start/server");
    const { enforceRateLimit } = await import("./guard.server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    await enforceRateLimit("contact-message", ip, 8, 60 * 60 * 1000);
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

const employeeBands = ["1-50", "51-200", "201-1000", "1001-5000", "5000+"] as const;
const aiUserBands = ["1-25", "26-100", "101-500", "501-2000", "2000+"] as const;

/** Validates, rate-limits, persists and (best-effort) emails an enterprise quote request. */
export const submitEnterpriseQuoteRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        fullName: z.string().trim().min(2).max(120),
        companyName: z.string().trim().min(2).max(160),
        position: z.string().trim().min(2).max(120),
        businessEmail: z.string().trim().email().max(200),
        phoneNumber: z
          .string()
          .trim()
          .min(6)
          .max(30)
          .regex(/^[+()0-9 .-]+$/, "Enter a valid phone number"),
        country: z.string().trim().min(2).max(80),
        companyWebsite: z
          .string()
          .trim()
          .max(200)
          .optional()
          .default("")
          .refine((v) => v === "" || /^https?:\/\/.+\..+/.test(v), "Enter a valid URL"),
        numberOfEmployees: z.enum(employeeBands),
        expectedAiUsers: z.enum(aiUserBands),
        message: z.string().trim().min(10).max(3000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    const { enforceRateLimit } = await import("./guard.server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    await enforceRateLimit("enterprise-quote", ip, 5, 60 * 60 * 1000);

    const { recordEnterpriseLead } = await import("./enterprise-leads.server");
    const { id, emailed } = await recordEnterpriseLead({
      fullName: data.fullName,
      companyName: data.companyName,
      position: data.position,
      businessEmail: data.businessEmail,
      phoneNumber: data.phoneNumber,
      country: data.country,
      companyWebsite: data.companyWebsite,
      numberOfEmployees: data.numberOfEmployees,
      expectedAiUsers: data.expectedAiUsers,
      message: data.message,
    });
    return { ok: true as const, id, emailed };
  });
