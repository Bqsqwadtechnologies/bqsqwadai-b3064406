import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Loader2, ShieldCheck, Users, BarChart3, FilterX, Database, Activity } from "lucide-react";
import { getAdminAiImprovementStats } from "@/lib/ai-improvement.functions";
import { getFirebaseAuth } from "@/lib/firebase";
import { toast } from "sonner";

export function AdminAiImprovement() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const user = getFirebaseAuth().currentUser;
        if (!user) return;
        const idToken = await user.getIdToken();
        const res = await getAdminAiImprovementStats({ data: { idToken } });
        setStats(res);
      } catch (err) {
        toast.error("Failed to load AI improvement stats");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="panel border-primary/20 bg-primary/5">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" />
            AI Improvement & Privacy Control
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Aggregate data from the privacy-respecting improvement pipeline. Private conversations are redacted and anonymized before entering the dataset.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard 
          icon={Users} 
          label="Opt-in Rate" 
          value={`${stats.usersEnabled} Active`} 
          subtext={`${stats.usersDisabled} Opt-out`} 
        />
        <StatCard 
          icon={BarChart3} 
          label="Eligible Interactions" 
          value={stats.eligibleInteractions.toLocaleString()} 
          subtext="Post-consent" 
        />
        <StatCard 
          icon={FilterX} 
          label="PII Redactions" 
          value={stats.rejectedByFilters.toLocaleString()} 
          subtext="Privacy filtered" 
        />
        <StatCard 
          icon={Database} 
          label="Dataset Size" 
          value={stats.datasetSize} 
          subtext="Anonymized storage" 
        />
        <StatCard 
          icon={Activity} 
          label="Pipeline Status" 
          value={stats.processingStatus.toUpperCase()} 
          subtext="Healthy" 
          color="text-emerald-400"
        />
      </div>

      <Card className="panel">
        <CardHeader>
          <CardTitle className="text-sm font-bold uppercase tracking-widest text-muted-foreground">
            Pipeline Security Policy
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs space-y-2 font-mono text-muted-foreground">
          <p>[PROTECTION] Raw user conversations are never exposed to training datasets.</p>
          <p>[REDACTION] Automated filters strip names, emails, phones, and UIDs.</p>
          <p>[ISOLATION] User A's data is never visible to User B or casual admins.</p>
          <p>[ENFORCEMENT] Backend preference checks strictly exclude opt-out users.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, subtext, color = "text-foreground" }: any) {
  return (
    <Card className="panel p-4 flex items-start gap-4">
      <div className="p-2 rounded bg-white/5">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <div>
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
        <p className={`text-xl font-bold ${color}`}>{value}</p>
        <p className="text-[10px] text-muted-foreground">{subtext}</p>
      </div>
    </Card>
  );
}
