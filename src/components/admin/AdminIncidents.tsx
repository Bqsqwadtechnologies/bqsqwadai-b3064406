import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Filter, 
  RefreshCcw, 
  ShieldAlert, 
  Zap,
  ChevronDown,
  ExternalLink,
  Search
} from "lucide-react";
import { format } from "date-fns";
import { useServerFn } from "@tanstack/react-start";
import { getIncidents as getAdminIncidents } from "@/lib/admin-incidents.functions";
import { getFirebaseAuth } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function AdminIncidents() {
  const fetchIncidents = useServerFn(getAdminIncidents);
  const [filter, setFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["admin-incidents"],
    queryFn: async () => {
      const u = getFirebaseAuth().currentUser;
      if (!u) throw new Error("Please sign in again.");
      return fetchIncidents({ data: { idToken: await u.getIdToken() } });
    },
    refetchInterval: 30000, // Refresh every 30s
  });

  const incidents = (data as any) ?? [];

  const filteredIncidents = useMemo(() => {
    return incidents.filter((incident: any) => {
      const matchesFilter = filter === "all" || incident.severity === filter || incident.source === filter;
      const matchesSearch = !search || 
        incident.message.toLowerCase().includes(search.toLowerCase()) ||
        incident.source.toLowerCase().includes(search.toLowerCase());
      return matchesFilter && matchesSearch;
    });
  }, [incidents, filter, search]);

  const stats = useMemo(() => {
    return {
      total: incidents.length,
      critical: incidents.filter((i: any) => i.severity === "critical").length,
      warning: incidents.filter((i: any) => i.severity === "warning").length,
      info: incidents.filter((i: any) => i.severity === "info").length,
    };
  }, [incidents]);

  if (isLoading) {
    return (
      <Card className="border-border/60 bg-black/40 backdrop-blur-md">
        <CardContent className="flex h-64 items-center justify-center">
          <RefreshCcw className="size-8 animate-spin text-neon" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard 
          label="Total Events" 
          value={stats.total} 
          icon={<Clock className="size-4" />} 
          color="text-silver" 
        />
        <StatCard 
          label="Critical" 
          value={stats.critical} 
          icon={<ShieldAlert className="size-4" />} 
          color="text-destructive" 
        />
        <StatCard 
          label="Warnings" 
          value={stats.warning} 
          icon={<AlertTriangle className="size-4" />} 
          color="text-yellow-500" 
        />
        <StatCard 
          label="Information" 
          value={stats.info} 
          icon={<CheckCircle2 className="size-4" />} 
          color="text-blue-500" 
        />
      </div>

      <Card className="border-border/60 bg-black/40 backdrop-blur-md">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-xl font-bold tracking-tight text-silver">
              Incident Console
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Summarized security events and provider failures.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                placeholder="Search logs..."
                className="h-9 pl-9 text-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-2 text-xs">
                  <Filter className="size-3.5" />
                  {filter === "all" ? "All Severities" : filter.toUpperCase()}
                  <ChevronDown className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40 border-border/60 bg-black/90">
                <DropdownMenuItem onClick={() => setFilter("all")}>All Severities</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setFilter("critical")} className="text-destructive">Critical</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setFilter("warning")} className="text-yellow-500">Warning</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setFilter("info")} className="text-blue-500">Info</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setFilter("ai")}>AI Provider</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setFilter("webhook")}>Webhooks</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button 
              variant="ghost" 
              size="icon" 
              className="h-9 w-9 text-muted-foreground hover:text-neon"
              onClick={() => {
                refetch();
                toast.info("Refreshing logs...");
              }}
              disabled={isFetching}
            >
              <RefreshCcw className={cn("size-4", isFetching && "animate-spin")} />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border border-border/60">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-muted-foreground uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Source</th>
                    <th className="px-4 py-3 font-medium">Severity</th>
                    <th className="px-4 py-3 font-medium">Event</th>
                    <th className="px-4 py-3 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredIncidents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                        No incidents found matching criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredIncidents.map((incident: any) => (
                      <tr key={incident.id} className="group hover:bg-muted/30 transition-colors">
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                          {format(new Date(incident.createdAt), "MMM d, HH:mm:ss")}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="font-mono text-[10px] uppercase">
                            {incident.source}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <SeverityBadge severity={incident.severity} />
                        </td>
                        <td className="px-4 py-3 text-silver">
                          <div className="max-w-md truncate" title={incident.message}>
                            {incident.message}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="size-7 text-muted-foreground opacity-0 group-hover:opacity-100"
                            onClick={() => {
                              console.log("Incident context:", incident.context);
                              toast.info("Details logged to console");
                            }}
                          >
                            <ExternalLink className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value, icon, color }: { label: string; value: number; icon: React.ReactNode; color: string }) {
  return (
    <Card className="border-border/60 bg-black/40 backdrop-blur-md">
      <CardContent className="p-4">
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-[10px] uppercase tracking-wider">{label}</span>
          {icon}
        </div>
        <div className={cn("mt-2 text-2xl font-bold tracking-tight", color)}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  switch (severity) {
    case "critical":
      return <Badge className="bg-destructive/20 text-destructive border-destructive/30 uppercase text-[10px]">Critical</Badge>;
    case "warning":
      return <Badge className="bg-yellow-500/20 text-yellow-500 border-yellow-500/30 uppercase text-[10px]">Warning</Badge>;
    case "info":
      return <Badge className="bg-blue-500/20 text-blue-500 border-blue-500/30 uppercase text-[10px]">Info</Badge>;
    default:
      return <Badge variant="outline" className="uppercase text-[10px]">{severity}</Badge>;
  }
}
