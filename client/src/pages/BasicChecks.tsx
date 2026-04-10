import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Shield, CheckCircle2, XCircle, AlertTriangle, ScanLine,
  Eye, EyeOff, ChevronRight, Download, ClipboardCheck,
} from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────
interface BasicCheckRun {
  id: number;
  account_id: string;
  account_alias: string | null;
  region: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  total_checks: number;
  passed_checks: number;
  failed_checks: number;
  error_checks: number;
  error_message: string | null;
}

interface BasicCheckResult {
  id: number;
  run_id: number;
  check_key: string;
  check_name: string;
  status: "PASS" | "FAIL" | "ERROR";
  details: string | null;
  remediation: string | null;
}

const formSchema = z.object({
  accessKeyId: z.string().min(16, "Access Key ID must be at least 16 characters"),
  secretAccessKey: z.string().min(30, "Secret Access Key must be at least 30 characters"),
  region: z.string().min(1),
});
type FormData = z.infer<typeof formSchema>;

const AWS_REGIONS = [
  "us-east-1", "us-east-2", "us-west-1", "us-west-2",
  "ap-south-1", "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "ap-northeast-2",
  "ca-central-1", "eu-central-1", "eu-west-1", "eu-west-2", "eu-west-3", "eu-north-1",
  "sa-east-1", "me-south-1",
];

const BASIC_CHECKS = [
  { key: "basic_root_mfa", name: "Root account MFA enabled", icon: "🔒" },
  { key: "basic_no_root_keys", name: "No root access keys exist", icon: "🗝️" },
  { key: "basic_budget_alerts", name: "At least one budget with alert", icon: "💰" },
  { key: "basic_cost_anomaly", name: "Cost anomaly detection configured", icon: "📊" },
  { key: "basic_cloudtrail_active", name: "CloudTrail active in this region", icon: "📋" },
];

// ─── Progress stepper ─────────────────────────────────────────────────────────
function ScanProgress({ completedCount }: { completedCount: number }) {
  return (
    <div className="surface-card p-6 mb-6">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-3 h-3 rounded-full animate-pulse" style={{ background: "var(--color-status-yellow)" }} />
        <span className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>
          Running health checks…
        </span>
      </div>
      <div className="space-y-2">
        {BASIC_CHECKS.map((check, i) => {
          const isDone = i < completedCount;
          const isActive = i === completedCount;
          return (
            <div
              key={check.key}
              className="flex items-center gap-3 px-3 py-2 rounded-lg transition-all"
              style={{
                background: isActive ? "var(--color-bg-soft)" : "transparent",
                opacity: isDone ? 1 : isActive ? 1 : 0.4,
              }}
            >
              {isDone ? (
                <CheckCircle2 size={14} style={{ color: "var(--color-status-green)", flexShrink: 0 }} />
              ) : isActive ? (
                <div className="w-3.5 h-3.5 rounded-full border-2 animate-spin flex-shrink-0"
                  style={{ borderColor: "var(--color-accent)", borderTopColor: "transparent" }}
                />
              ) : (
                <div className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                  style={{ border: "1.5px solid var(--color-border-subtle)" }}
                />
              )}
              <span className="text-xs" style={{
                color: isDone ? "var(--color-status-green)" : isActive ? "var(--color-text-primary)" : "var(--color-text-muted)",
                fontWeight: isActive ? 500 : 400,
              }}>
                {check.name}
              </span>
            </div>
          );
        })}
      </div>
      {/* Progress bar */}
      <div className="mt-4 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--color-bg-soft)" }}>
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${(completedCount / 5) * 100}%`,
            background: "var(--color-accent)",
          }}
        />
      </div>
    </div>
  );
}

// ─── Result card ──────────────────────────────────────────────────────────────
function ResultCard({ result }: { result: BasicCheckResult }) {
  const [open, setOpen] = useState(result.status === "FAIL" || result.status === "ERROR");

  const statusColor = {
    PASS: "var(--color-status-green)",
    FAIL: "var(--color-status-red)",
    ERROR: "var(--color-status-yellow)",
  }[result.status];

  const statusIcon = {
    PASS: <CheckCircle2 size={16} style={{ color: statusColor, flexShrink: 0 }} />,
    FAIL: <XCircle size={16} style={{ color: statusColor, flexShrink: 0 }} />,
    ERROR: <AlertTriangle size={16} style={{ color: statusColor, flexShrink: 0 }} />,
  }[result.status];

  return (
    <div className="surface-card overflow-hidden" data-testid={`basic-check-${result.check_key}`}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-5 py-4 text-left transition-colors"
        style={{ background: open ? "var(--color-bg-card-hover)" : "transparent" }}
      >
        {statusIcon}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>{result.check_name}</div>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <span
            className="mono text-[10px] px-2.5 py-1 rounded-full border font-medium"
            style={{
              color: statusColor,
              background: `color-mix(in srgb, ${statusColor} 8%, transparent)`,
              borderColor: `color-mix(in srgb, ${statusColor} 20%, transparent)`,
            }}
          >
            {result.status}
          </span>
          <ChevronRight size={13} className={open ? "rotate-90" : ""} style={{ color: "var(--color-text-muted)", transition: "transform 0.15s" }} />
        </div>
      </button>
      {open && (
        <div className="px-5 pb-5 pt-1 space-y-3" style={{ borderTop: "1px solid var(--color-border-subtle)" }}>
          <div className="text-xs px-3.5 py-2.5 rounded-lg border" style={{
            background: `color-mix(in srgb, ${statusColor} 5%, var(--color-bg-card))`,
            borderColor: `color-mix(in srgb, ${statusColor} 15%, transparent)`,
            color: statusColor,
          }}>
            {result.details ?? "No details available."}
          </div>
          {result.status === "FAIL" && result.remediation && (
            <div className="rounded-lg px-3.5 py-2.5 border" style={{
              background: "var(--color-accent-dim)",
              borderColor: `color-mix(in srgb, var(--color-accent) 20%, transparent)`,
            }}>
              <div className="panel-label mb-1" style={{ color: "var(--color-accent)", fontSize: "10px" }}>How to fix</div>
              <p className="text-xs" style={{ color: "var(--color-text-secondary)" }}>{result.remediation}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Run results view ─────────────────────────────────────────────────────────
function RunResults({ runId, onBack }: { runId: number; onBack: () => void }) {
  const [progressCount, setProgressCount] = useState(0);

  const { data: run } = useQuery<BasicCheckRun>({
    queryKey: ["/api/basic-checks", runId],
    queryFn: () => apiRequest(`/api/basic-checks/${runId}`),
    refetchInterval: (query) => {
      const d = query.state.data as BasicCheckRun | undefined;
      return d?.status === "running" ? 1500 : false;
    },
  });

  const { data: results } = useQuery<BasicCheckResult[]>({
    queryKey: ["/api/basic-checks", runId, "results"],
    queryFn: () => apiRequest(`/api/basic-checks/${runId}/results`),
    enabled: run?.status === "completed" || run?.status === "failed",
  });

  // Simulate progress steps while running
  useState(() => {
    if (!run || run.status !== "running") return;
    const interval = setInterval(() => {
      setProgressCount(c => (c < 4 ? c + 1 : c));
    }, 2200);
    return () => clearInterval(interval);
  });

  // Reset progress when results arrive
  if (run?.status === "completed" && progressCount < 5) {
    setProgressCount(5);
  }

  if (!run) return <div className="p-8"><Skeleton className="h-48 rounded-xl" /></div>;

  const handleExport = (format: "csv" | "json") => {
    window.open(`/api/basic-checks/${runId}/export?format=${format}`, "_blank");
  };

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto overflow-y-auto">
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={onBack}
          className="text-xs px-3 py-1.5 rounded-lg border transition-colors"
          style={{ color: "var(--color-text-muted)", borderColor: "var(--color-border-subtle)" }}
          data-testid="btn-back-to-basic-checks"
        >
          ← Back
        </button>
        <div className="flex-1">
          <h2 className="font-display text-xl" style={{ color: "var(--color-text-primary)" }}>Basic Checks Results</h2>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className="mono text-xs" style={{ color: "var(--color-text-muted)" }}>{run.account_id}</span>
            <span style={{ color: "var(--color-text-muted)" }}>·</span>
            <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>{run.region}</span>
          </div>
        </div>
        {run.status === "completed" && (
          <div className="flex items-center gap-3">
            <div className="flex gap-4 text-right mr-2">
              <div>
                <div className="text-xl font-semibold tabular" style={{ color: "var(--color-status-green)" }}>{run.passed_checks}</div>
                <div className="panel-label">Pass</div>
              </div>
              <div>
                <div className="text-xl font-semibold tabular" style={{ color: "var(--color-status-red)" }}>{run.failed_checks}</div>
                <div className="panel-label">Fail</div>
              </div>
            </div>
            <button
              onClick={() => handleExport("csv")}
              className="text-xs px-2.5 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5"
              style={{ color: "var(--color-text-muted)", borderColor: "var(--color-border-subtle)" }}
              data-testid="btn-export-basic-csv"
            >
              <Download size={12} /> CSV
            </button>
          </div>
        )}
      </div>

      {/* Progress stepper while running */}
      {run.status === "running" && <ScanProgress completedCount={progressCount} />}

      {/* Failed */}
      {run.status === "failed" && (
        <div className="surface-card mb-6 p-5" style={{ borderColor: "color-mix(in srgb, var(--color-status-red) 30%, var(--color-border-subtle))" }}>
          <p className="text-sm font-medium" style={{ color: "var(--color-status-red)" }}>Run failed</p>
          <p className="text-xs mt-1" style={{ color: "var(--color-text-muted)" }}>{run.error_message}</p>
        </div>
      )}

      {/* Results */}
      {results && results.length > 0 && (
        <div className="space-y-3">
          {results.map(r => <ResultCard key={r.id} result={r} />)}
        </div>
      )}
    </div>
  );
}

// ─── History list ─────────────────────────────────────────────────────────────
function HistoryList({ runs, onSelect }: { runs: BasicCheckRun[]; onSelect: (id: number) => void }) {
  if (runs.length === 0) {
    return (
      <div className="mt-8">
        <div className="eyebrow mb-4">Previous Runs</div>
        <div
          className="surface-card p-8 flex flex-col items-center text-center"
          style={{ borderStyle: "dashed" }}
        >
          <ClipboardCheck size={28} style={{ color: "var(--color-text-muted)", marginBottom: 8 }} />
          <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>No runs yet</p>
          <p className="text-xs mt-1" style={{ color: "var(--color-text-muted)", opacity: 0.7 }}>
            Enter your AWS credentials above and run your first basic health check
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8">
      <div className="eyebrow mb-4">Previous Runs</div>
      <div className="surface-card overflow-hidden" style={{ borderRadius: "14px" }}>
        {runs.map((run, i) => (
          <button
            key={run.id}
            onClick={() => onSelect(run.id)}
            className="w-full flex items-center justify-between px-5 py-3.5 transition-colors text-left"
            style={{ borderBottom: i < runs.length - 1 ? "1px solid var(--color-border-subtle)" : "none" }}
            data-testid={`basic-run-${run.id}`}
          >
            <div className="flex items-center gap-3">
              <div
                className={cn("w-2 h-2 rounded-full flex-shrink-0", run.status === "running" && "animate-pulse")}
                style={{
                  background:
                    run.status === "completed" ? "var(--color-status-green)" :
                    run.status === "failed" ? "var(--color-status-red)" : "var(--color-status-yellow)",
                }}
              />
              <div>
                <div className="text-sm mono" style={{ color: "var(--color-text-primary)" }}>
                  {run.account_id === "pending" ? "..." : run.account_id}
                </div>
                <div className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                  {new Date(run.started_at).toLocaleString()} · {run.region}
                </div>
              </div>
            </div>
            {run.status === "completed" && (
              <div className="flex items-center gap-4 text-xs">
                <span style={{ color: "var(--color-status-green)" }}>{run.passed_checks} pass</span>
                <span style={{ color: "var(--color-status-red)" }}>{run.failed_checks} fail</span>
                <ChevronRight size={14} style={{ color: "var(--color-text-muted)" }} />
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function BasicChecks() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showSecret, setShowSecret] = useState(false);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);

  const { data: runs } = useQuery<BasicCheckRun[]>({
    queryKey: ["/api/basic-checks"],
    queryFn: () => apiRequest("/api/basic-checks"),
    refetchInterval: 5000,
  });

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: { accessKeyId: "", secretAccessKey: "", region: "us-east-1" },
  });

  const mutation = useMutation({
    mutationFn: (data: FormData) =>
      apiRequest("/api/basic-checks/run", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["/api/basic-checks"] });
      toast({ title: "Basic checks started", description: "Running 5 health checks on your account…" });
      setActiveRunId(data.runId);
    },
    onError: (e: any) => {
      toast({ title: "Failed to start", description: e.message, variant: "destructive" });
    },
  });

  if (activeRunId !== null) {
    return <RunResults runId={activeRunId} onBack={() => setActiveRunId(null)} />;
  }

  return (
    <main className="p-6 md:p-8 max-w-2xl mx-auto overflow-y-auto">
      <div className="mb-8">
        <h1 className="font-display text-2xl md:text-3xl" style={{ color: "var(--color-text-primary)" }}>Basic Checks</h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-text-muted)" }}>
          5 essential health checks for any AWS account — security, budget, and audit
        </p>
      </div>

      <div className="mb-7">
        <div className="eyebrow mb-3">What gets checked</div>
        <div className="grid grid-cols-1 gap-2">
          {[
            { icon: "🔒", name: "Root account MFA enabled", perm: "iam:GetAccountSummary" },
            { icon: "🗝️", name: "No root access keys exist", perm: "iam:GetAccountSummary" },
            { icon: "💰", name: "At least one budget with alert", perm: "budgets:ViewBudget" },
            { icon: "📊", name: "Cost anomaly detection configured", perm: "ce:GetAnomalyMonitors" },
            { icon: "📋", name: "CloudTrail active in this region", perm: "cloudtrail:DescribeTrails" },
          ].map(({ icon, name, perm }) => (
            <div
              key={name}
              className="flex items-center justify-between px-4 py-3 rounded-xl"
              style={{ background: "var(--color-bg-soft)", border: "1px solid var(--color-border-subtle)" }}
            >
              <div className="flex items-center gap-3">
                <span className="text-base">{icon}</span>
                <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{name}</span>
              </div>
              <code className="mono text-[10px] px-2 py-1 rounded-md hidden sm:inline-block"
                style={{ background: "var(--color-bg-card)", color: "var(--color-text-muted)", border: "1px solid var(--color-border-subtle)" }}>
                {perm}
              </code>
            </div>
          ))}
        </div>
      </div>

      <div className="mb-6 p-4 rounded-xl flex items-start gap-3" style={{
        background: "var(--color-accent-dim)",
        border: "1px solid color-mix(in srgb, var(--color-accent) 20%, transparent)",
      }}>
        <Shield size={16} style={{ color: "var(--color-accent)", marginTop: 2, flexShrink: 0 }} />
        <p className="text-xs" style={{ color: "var(--color-text-secondary)" }}>
          <strong>Read-only only.</strong> These checks use Describe/Get/List APIs only. No changes are made to your account.
        </p>
      </div>

      <div className="surface-card p-5 md:p-7">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(d => mutation.mutate(d))} className="space-y-5">
            <FormField control={form.control} name="accessKeyId" render={({ field }) => (
              <FormItem>
                <FormLabel style={{ color: "var(--color-text-secondary)" }}>AWS Access Key ID</FormLabel>
                <FormControl>
                  <input {...field} placeholder="AKIAIOSFODNN7EXAMPLE" className="surface-input mono" data-testid="input-basic-access-key" autoComplete="off" spellCheck={false} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="secretAccessKey" render={({ field }) => (
              <FormItem>
                <FormLabel style={{ color: "var(--color-text-secondary)" }}>AWS Secret Access Key</FormLabel>
                <FormControl>
                  <div className="relative">
                    <input {...field} type={showSecret ? "text" : "password"} placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" className="surface-input mono pr-10" data-testid="input-basic-secret-key" autoComplete="off" spellCheck={false} />
                    <button type="button" onClick={() => setShowSecret(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors" style={{ color: "var(--color-text-muted)" }}>
                      {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="region" render={({ field }) => (
              <FormItem>
                <FormLabel style={{ color: "var(--color-text-secondary)" }}>Primary Region</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger data-testid="select-basic-region"><SelectValue placeholder="Select region" /></SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {AWS_REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <div className="pt-1">
              <button
                type="submit" disabled={mutation.isPending}
                className="w-full flex items-center justify-center gap-2 min-h-[44px] rounded-xl text-sm font-medium transition-all duration-160 disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: "var(--color-accent)", color: "var(--color-accent-fg)", border: "1px solid var(--color-accent)" }}
                data-testid="btn-run-basic-checks"
              >
                <ScanLine size={15} />
                {mutation.isPending ? "Starting…" : "Run Basic Checks"}
              </button>
            </div>
          </form>
        </Form>
      </div>

      <HistoryList runs={runs ?? []} onSelect={setActiveRunId} />
    </main>
  );
}
