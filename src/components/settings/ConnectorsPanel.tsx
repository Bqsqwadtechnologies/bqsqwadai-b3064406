import { ExternalLink, Plug, ShieldCheck } from "lucide-react";

type Connector = {
  name: string;
  category: string;
  slug: string;
  color: string;
  description: string;
};

const CONNECTORS: Connector[] = [
  { name: "Google Drive", category: "Files & knowledge", slug: "googledrive", color: "4285F4", description: "Search and read files you authorize." },
  { name: "Google Calendar", category: "Productivity", slug: "googlecalendar", color: "4285F4", description: "Review events and prepare schedules." },
  { name: "Gmail", category: "Productivity", slug: "gmail", color: "EA4335", description: "Search mail and prepare drafts." },
  { name: "GitHub", category: "Development", slug: "github", color: "FFFFFF", description: "Review repositories, issues and pull requests." },
  { name: "Microsoft OneDrive", category: "Files & knowledge", slug: "microsoftonedrive", color: "0078D4", description: "Find and summarize authorized cloud files." },
  { name: "Microsoft Outlook", category: "Productivity", slug: "microsoftoutlook", color: "0078D4", description: "Search mail and prepare drafts." },
  { name: "Dropbox", category: "Files & knowledge", slug: "dropbox", color: "0061FF", description: "Find and organize approved documents." },
  { name: "Notion", category: "Knowledge", slug: "notion", color: "FFFFFF", description: "Search authorized pages and notes." },
  { name: "Slack", category: "Team collaboration", slug: "slack", color: "E01E5A", description: "Search channels and summarize discussions." },
  { name: "Trello", category: "Project management", slug: "trello", color: "0052CC", description: "Review boards and organize tasks." },
  { name: "Linear", category: "Project management", slug: "linear", color: "5E6AD2", description: "Review issues and project status." },
  { name: "Google Docs", category: "Documents", slug: "googledocs", color: "4285F4", description: "Create and summarize documents after authorization." },
  { name: "Google Sheets", category: "Data", slug: "googlesheets", color: "34A853", description: "Analyze authorized spreadsheet data." },
  { name: "Google Meet", category: "Meetings", slug: "googlemeet", color: "00897B", description: "Prepare meeting notes from supported source material." },
  { name: "Figma", category: "Design", slug: "figma", color: "F24E1E", description: "Work with design references and handoff notes." },
  { name: "Jira", category: "Project management", slug: "jira", color: "0052CC", description: "Review issues and project status." },
  { name: "Airtable", category: "Data", slug: "airtable", color: "18BFFF", description: "Work with approved records and tables." },
  { name: "Zapier", category: "Automation", slug: "zapier", color: "FF4A00", description: "Potentially trigger approved workflows after setup." },
];

function ConnectorLogo({ connector }: { connector: Connector }) {
  return (
    <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border/70 bg-background p-2">
      <span aria-hidden="true" className="font-black tracking-tight text-primary">
        {connector.name.split(/\\s+/).map((part) => part[0]).join("").slice(0, 2)}
      </span>
      <img
        src={`https://cdn.simpleicons.org/${connector.slug}/${connector.color}`}
        alt={`${connector.name} logo`}
        loading="lazy"
        className="absolute inset-0 m-auto size-8 object-contain"
        onError={(event) => { event.currentTarget.style.display = "none"; }}
      />
    </div>
  );
}

export function ConnectorsPanel() {
  return (
    <section id="connectors" className="scroll-mt-6 space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-sm sm:p-7">
      <div className="flex items-start gap-3">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Plug className="size-6" />
        </div>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Connectors</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Bring approved services into your BQ Sqwad AI conversations. These are planned connector targets; provider authorization and server-side actions must be enabled before an account can be connected.
          </p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {CONNECTORS.map((connector) => (
          <article key={connector.slug} className="flex min-w-0 items-start gap-3 rounded-2xl border border-border/70 bg-background/70 p-4">
            <ConnectorLogo connector={connector} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-foreground">{connector.name}</div>
              <div className="mt-0.5 text-xs font-medium text-primary">{connector.category}</div>
              <p className="mt-2 text-sm leading-5 text-muted-foreground">{connector.description}</p>
              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <ExternalLink className="size-3" /> Setup required
              </span>
            </div>
          </article>
        ))}
      </div>
      <div className="flex items-start gap-2 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
        <p>For security, BQ Sqwad AI must request scoped authorization before accessing external accounts. Actions such as sending messages, deleting files or publishing content should require confirmation. Listing a service here does not mean it is connected.</p>
      </div>
    </section>
  );
}
