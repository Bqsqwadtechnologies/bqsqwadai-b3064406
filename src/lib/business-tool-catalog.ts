/**
 * Broad Business AI tool catalog.
 * The business connects what they want. Nothing is forced — including KYC.
 * Plan catalogs can filter this list; if a plan lists no tools, the full catalog is offered.
 */
export type ToolCategory =
  | "communication"
  | "productivity"
  | "crm"
  | "payments"
  | "identity"
  | "storage"
  | "developer"
  | "support"
  | "social"
  | "data";

export type CatalogTool = {
  id: string;
  name: string;
  category: ToolCategory;
  composioApp: string;
  summary: string;
  /** Optional. User enables these themselves. Never required by default. */
  optional: true;
};

export const CATEGORY_LABEL: Record<ToolCategory, string> = {
  communication: "Communication",
  productivity: "Productivity",
  crm: "CRM & customers",
  payments: "Payments",
  identity: "Identity & KYC (optional)",
  storage: "Files & storage",
  developer: "Developer",
  support: "Support",
  social: "Social",
  data: "Data & sheets",
};

export const BUSINESS_TOOL_CATALOG: CatalogTool[] = [
  { id: "gmail", name: "Gmail", category: "communication", composioApp: "gmail", summary: "Read and send customer email.", optional: true },
  { id: "outlook", name: "Outlook", category: "communication", composioApp: "outlook", summary: "Microsoft mail and calendar.", optional: true },
  { id: "slack", name: "Slack", category: "communication", composioApp: "slack", summary: "Team and customer channels.", optional: true },
  { id: "whatsapp", name: "WhatsApp Business", category: "communication", composioApp: "whatsapp", summary: "Message customers on WhatsApp.", optional: true },
  { id: "telegram", name: "Telegram", category: "communication", composioApp: "telegram", summary: "Telegram bot or inbox.", optional: true },
  { id: "google_calendar", name: "Google Calendar", category: "productivity", composioApp: "googlecalendar", summary: "Book and update appointments.", optional: true },
  { id: "notion", name: "Notion", category: "productivity", composioApp: "notion", summary: "Notes, wikis, and tickets.", optional: true },
  { id: "linear", name: "Linear", category: "productivity", composioApp: "linear", summary: "Issues and project tracking.", optional: true },
  { id: "hubspot", name: "HubSpot", category: "crm", composioApp: "hubspot", summary: "Contacts, deals, and tickets.", optional: true },
  { id: "salesforce", name: "Salesforce", category: "crm", composioApp: "salesforce", summary: "CRM records and cases.", optional: true },
  { id: "servicenow", name: "ServiceNow", category: "support", composioApp: "servicenow", summary: "IT service records and workflows.", optional: true },
  { id: "servicenow", name: "ServiceNow", category: "support", composioApp: "servicenow", summary: "IT service records and workflows.", optional: true },
  { id: "zoho", name: "Zoho CRM", category: "crm", composioApp: "zoho", summary: "Leads and accounts.", optional: true },
  { id: "stripe", name: "Stripe", category: "payments", composioApp: "stripe", summary: "Payments, invoices, refunds.", optional: true },
  { id: "paystack", name: "Paystack", category: "payments", composioApp: "paystack", summary: "Local payments and customers.", optional: true },
  { id: "shopify", name: "Shopify", category: "payments", composioApp: "shopify", summary: "Orders and store customers.", optional: true },
  { id: "google_drive", name: "Google Drive", category: "storage", composioApp: "googledrive", summary: "Customer files the business already stores.", optional: true },
  { id: "dropbox", name: "Dropbox", category: "storage", composioApp: "dropbox", summary: "Shared folders and documents.", optional: true },
  { id: "github", name: "GitHub", category: "developer", composioApp: "github", summary: "Repos, issues, and pull requests.", optional: true },
  { id: "jira", name: "Jira", category: "developer", composioApp: "jira", summary: "Tickets and workflows.", optional: true },
  { id: "zendesk", name: "Zendesk", category: "support", composioApp: "zendesk", summary: "Support tickets and macros.", optional: true },
  { id: "intercom", name: "Intercom", category: "support", composioApp: "intercom", summary: "Inbox and customer conversations.", optional: true },
  { id: "freshdesk", name: "Freshdesk", category: "support", composioApp: "freshdesk", summary: "Helpdesk tickets.", optional: true },
  { id: "sheets", name: "Google Sheets", category: "data", composioApp: "googlesheets", summary: "Look up and update rows.", optional: true },
  { id: "airtable", name: "Airtable", category: "data", composioApp: "airtable", summary: "Bases the business already uses.", optional: true },
  { id: "twitter", name: "X", category: "social", composioApp: "twitter", summary: "Mentions and replies.", optional: true },
  { id: "instagram", name: "Instagram", category: "social", composioApp: "instagram", summary: "Messages and comments.", optional: true },
  // Identity is optional. The business connects it only if they want KYC.
  { id: "kyc_generic", name: "KYC provider", category: "identity", composioApp: "custom", summary: "Connect your own identity provider. The agent never asks for secrets in chat.", optional: true },
  { id: "bvn_lookup", name: "BVN lookup", category: "identity", composioApp: "custom", summary: "Optional. You connect it. Customers confirm on a secure page, not in chat.", optional: true },
  { id: "nin_lookup", name: "NIN lookup", category: "identity", composioApp: "custom", summary: "Optional. You connect it. Secrets stay off the chat transcript.", optional: true },
  { id: "custom_api", name: "Your own API", category: "developer", composioApp: "custom", summary: "Any HTTPS API you already run — bank, school, hospital, shop.", optional: true },
];

export function toolsForPlanOrAll(planToolIds: string[] | null | undefined): CatalogTool[] {
  if (!planToolIds || planToolIds.length === 0) return BUSINESS_TOOL_CATALOG;
  const allow = new Set(planToolIds);
  const filtered = BUSINESS_TOOL_CATALOG.filter((t) => allow.has(t.id));
  return filtered.length ? filtered : BUSINESS_TOOL_CATALOG;
}

export function groupCatalog(tools: CatalogTool[]): { category: ToolCategory; label: string; tools: CatalogTool[] }[] {
  const order = Object.keys(CATEGORY_LABEL) as ToolCategory[];
  return order
    .map((category) => ({
      category,
      label: CATEGORY_LABEL[category],
      tools: tools.filter((t) => t.category === category),
    }))
    .filter((g) => g.tools.length > 0);
}
