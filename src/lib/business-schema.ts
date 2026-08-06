/** Validation for admin-editable Business Plan pricing (shared client/server). */
import { z } from "zod";

const limits = z.object({
  assistants: z.number().int().min(-1).max(100_000),
  teamMembers: z.number().int().min(-1).max(1_000_000),
  messages: z.number().int().min(-1).max(1_000_000_000),
  storageGb: z.number().int().min(-1).max(1_000_000),
});

export const businessTierSchema = z.object({
  id: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(120),
  tagline: z.string().trim().max(300),
  monthly: z.number().min(0).max(1_000_000),
  yearly: z.number().min(0).max(10_000_000),
  custom: z.boolean().optional(),
  startingAt: z.boolean().optional(),
  badge: z.string().trim().max(60).optional(),
  popular: z.boolean().optional(),
  enabled: z.boolean(),
  limits,
  highlights: z.array(z.string().trim().max(160)).max(20),
  features: z.array(z.string().trim().max(200)).max(60),
});

export const businessAddonSchema = z.object({
  id: z.string().trim().min(2).max(60),
  group: z.enum(["usage", "storage", "team", "assistants", "integrations", "ai", "support"]),
  name: z.string().trim().min(2).max(160),
  price: z.number().min(0).max(1_000_000),
  unit: z.enum(["mo", "once", "custom"]),
  note: z.string().trim().max(120).optional(),
  enabled: z.boolean(),
});

export const businessPricingSchema = z.object({
  currency: z.string().trim().min(3).max(5),
  trialDays: z.number().int().min(0).max(90),
  trialDaysYearly: z.number().int().min(0).max(90).optional(),
  tiersVersion: z.number().int().min(0).max(1000).optional(),
  tiers: z.array(businessTierSchema).min(1).max(20),
  addons: z.array(businessAddonSchema).max(200),
  updatedAt: z.string().optional(),
});
