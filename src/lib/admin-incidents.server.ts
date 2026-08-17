import { z } from "zod";
import { adminSetDoc, adminQuery } from "@/lib/firebase-admin.server";
import { recordIncident, recordSecurityEvent } from "@/lib/monitoring.server";

export type AdminIncident = {
  id: string;
  source: string;
  severity: "critical" | "error" | "warning";
  message: string;
  context: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  resolved: boolean;
};

/**
 * Summarizes security and operational incidents for the admin console.
 */
export async function getAdminIncidentSummary(options: {
  limit?: number;
  source?: string;
  severity?: string;
} = {}) {
  const limit = options.limit ?? 100;
  
  const query: any = {
    from: [{ collectionId: "incidents" }],
    orderBy: [{ field: { fieldPath: "lastSeen" }, direction: "DESCENDING" }],
    limit,
  };

  if (options.source || options.severity) {
    const filters: any[] = [];
    if (options.source) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: "source" },
          op: "EQUAL",
          value: { stringValue: options.source }
        }
      });
    }
    if (options.severity) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: "severity" },
          op: "EQUAL",
          value: { stringValue: options.severity }
        }
      });
    }
    
    if (filters.length > 1) {
      query.where = { compositeFilter: { op: "AND", filters } };
    } else if (filters.length === 1) {
      query.where = filters[0];
    }
  }

  const rows = await adminQuery(query);
  return rows.map(r => ({
    id: String(r.id || ""),
    source: String(r.source || "unknown"),
    severity: String(r.severity || "error"),
    message: String(r.message || ""),
    context: String(r.context || ""),
    count: Number(r.count || 0),
    firstSeen: String(r.firstSeen || ""),
    lastSeen: String(r.lastSeen || ""),
    resolved: r.resolved === true
  })) as AdminIncident[];
}
