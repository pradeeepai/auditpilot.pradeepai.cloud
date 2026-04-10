import { useParams, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2, XCircle, AlertTriangle, MinusCircle,
  ChevronDown, ChevronRight, ExternalLink, Download,
  ArrowUpRight, ArrowDownRight, TrendingDown, TrendingUp,
  Shield, Bot, Zap, Terminal, MonitorSmartphone, Layers,
  Info, BarChart3, FileText, RefreshCw,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import type { Scan, ChecklistItem } from "@shared/schema";
import { useState, useEffect, useRef } from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EnrichedResult {
  id: number;
  scan_id: number;
  check_key: string;
  status: "PASS" | "FAIL" | "ERROR" | "SKIP";
  details: { message?: string };
  remediation?: string;
  checklistItem?: ChecklistItem;
}

interface DiffData {
  hasPrevious: boolean;
  previousScanId?: number;
  previousDate?: string;
  summary?: {
    newFailures: number;
    resolved: number;
    regressions: number;
    prevPassed: number;
    prevFailed: number;
    currPassed: number;
    currFailed: number;
  };
  newFailures?: { check_key: string; title: string; severity: string }[];
  resolved?: { check_key: string; title: string; severity: string }[];
  regressions?: { check_key: string; title: string; from: string; to: string }[];
}

interface CheckMeta {
  impact: string;
  whyItMatters: string;
  fixSteps: string[];
  cliCommand?: string;
  consoleSteps?: string;
  terraformHint?: string;
  riskScore: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SCAN_CATEGORIES = ["IAM", "S3", "EC2", "CloudTrail", "VPC", "RDS", "KMS", "Lambda", "CloudWatch"];
const SEVERITY_ORDER = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const STATUS_ORDER = ["FAIL", "ERROR", "PASS", "SKIP"];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_COLOR: Record<string, string> = {
  PASS: "var(--color-status-green)",
  FAIL: "var(--color-status-red)",
  ERROR: "var(--color-status-yellow)",
  SKIP: "var(--color-status-gray)",
};

const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: "var(--color-status-red)",
  HIGH: "var(--color-status-yellow)",
  MEDIUM: "var(--color-status-blue)",
  LOW: "var(--color-status-gray)",
};

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function fmtDuration(start: string, end: string | null | undefined) {
  if (!end) return null;
  const ms = new Date(end).getTime() - new Date(start).getTime();
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

// ─── Small reusable atoms ─────────────────────────────────────────────────────

function StatusIcon({ status, size = 15 }: { status: string; size?: number }) {
  const props = { size, style: { color: STATUS_COLOR[status], flexShrink: 0 as const } };
  if (status === "PASS") return <CheckCircle2 {...props} />;
  if (status === "FAIL") return <XCircle {...props} />;
  if (status === "ERROR") return <AlertTriangle {...props} />;
  return <MinusCircle {...props} />;
}

function SeverityBadge({ severity }: { severity: string }) {
  const color = SEVERITY_COLOR[severity] ?? "var(--color-status-gray)";
  const isCrit = severity === "CRITICAL";
  return (
    <span
      className={`mono text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full${isCrit ? " font-bold" : " font-medium"}`}
      style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}
    >
      {severity}
    </span>
  );
}

function StatusPill({ status }: { status: string }) {
  const color = STATUS_COLOR[status] ?? "var(--color-status-gray)";
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-medium mono"
      style={{
        color,
        background: `color-mix(in srgb, ${color} 8%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 22%, transparent)`,
      }}
    >
      <StatusIcon status={status} size={11} />
      {status}
    </span>
  );
}

function FilterPill({
  label, active, onClick, testId,
}: {
  label: string; active: boolean; onClick: () => void; testId?: string;
}) {
  return (
    <button
      onClick={onClick}
      data-testid={testId}
      className="text-xs px-3 py-1.5 rounded-lg transition-all duration-150 whitespace-nowrap"
      style={{
        color: active ? "var(--color-accent)" : "var(--color-text-muted)",
        background: active ? "var(--color-bg-active)" : "transparent",
        fontWeight: active ? 500 : 400,
        outline: "none",
      }}
    >
      {label}
    </button>
  );
}

// ─── Security score ring ──────────────────────────────────────────────────────

function ScoreRing({ passed, total }: { passed: number; total: number }) {
  const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
  const R = 28;
  const circ = 2 * Math.PI * R;
  const dashOffset = circ - (circ * pct) / 100;
  const color = pct >= 85
    ? "var(--color-status-green)"
    : pct >= 60
    ? "var(--color-status-yellow)"
    : "var(--color-status-red)";

  return (
    <div className="relative flex-shrink-0" style={{ width: 72, height: 72 }}>
      <svg width={72} height={72} viewBox="0 0 72 72" style={{ transform: "rotate(-90deg)" }}>
        <circle cx={36} cy={36} r={R} fill="none" stroke="var(--color-bg-soft)" strokeWidth={6} />
        <circle
          cx={36} cy={36} r={R}
          fill="none"
          stroke={color}
          strokeWidth={6}
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.8s ease" }}
        />
      </svg>
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        style={{ color }}
      >
        <span className="tabular font-bold leading-none" style={{ fontSize: 17 }}>{pct}</span>
        <span style={{ fontSize: 9, color: "var(--color-text-muted)", lineHeight: 1 }}>%</span>
      </div>
    </div>
  );
}

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  label, value, color,
}: {
  label: string; value: number; color: string;
}) {
  return (
    <div
      className="surface-card flex-1 min-w-[80px] px-4 py-3 flex flex-col items-center gap-0.5"
      style={{ textAlign: "center" }}
    >
      <span
        className="tabular font-bold leading-tight"
        style={{ fontSize: 26, color }}
      >
        {value}
      </span>
      <span className="panel-label" style={{ fontSize: 10 }}>{label}</span>
    </div>
  );
}

// ─── Scan progress stepper ────────────────────────────────────────────────────

function ComplianceScanProgress({ scan }: { scan: Scan }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const elapsed = Date.now() - new Date(scan.started_at).getTime();
  const estActive = Math.min(Math.floor(elapsed / 3000), SCAN_CATEGORIES.length - 1);
  const pct = Math.min(100, Math.round(((estActive + 1) / SCAN_CATEGORIES.length) * 100));

  return (
    <div className="surface-card mb-6 p-5">
      {/* Title */}
      <div className="flex items-center gap-2 mb-5">
        <div
          className="w-2.5 h-2.5 rounded-full"
          style={{ background: "var(--color-status-yellow)", animation: "pulse 1.5s infinite" }}
        />
        <span className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>
          Scanning in progress
        </span>
        <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>
          — checking {scan.total_checks > 0 ? scan.total_checks : "..."} rules
        </span>
      </div>

      {/* Category grid */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-5">
        {SCAN_CATEGORIES.map((cat, i) => {
          const isDone = i < estActive;
          const isActive = i === estActive;
          return (
            <div
              key={cat}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs"
              style={{
                background: isActive
                  ? `color-mix(in srgb, var(--color-status-yellow) 10%, var(--color-bg-card))`
                  : isDone
                  ? `color-mix(in srgb, var(--color-status-green) 8%, var(--color-bg-card))`
                  : "var(--color-bg-soft)",
                opacity: !isDone && !isActive ? 0.45 : 1,
                border: isActive ? "1px solid color-mix(in srgb, var(--color-status-yellow) 30%, transparent)" : "1px solid transparent",
                transition: "all 0.4s ease",
              }}
            >
              {isDone ? (
                <CheckCircle2 size={11} style={{ color: "var(--color-status-green)", flexShrink: 0 }} />
              ) : isActive ? (
                <RefreshCw
                  size={11}
                  style={{ color: "var(--color-status-yellow)", flexShrink: 0, animation: "spin 1.2s linear infinite" }}
                />
              ) : (
                <div
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ border: "1px solid var(--color-border-subtle)" }}
                />
              )}
              <span
                style={{
                  color: isActive
                    ? "var(--color-status-yellow)"
                    : isDone
                    ? "var(--color-text-primary)"
                    : "var(--color-text-muted)",
                  fontWeight: isActive ? 500 : 400,
                }}
              >
                {cat}
              </span>
            </div>
          );
        })}
      </div>

      {/* Progress bar */}
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--color-bg-soft)" }}>
        <div
          className="h-full rounded-full"
          style={{
            width: `${pct}%`,
            background: "var(--color-accent)",
            transition: "width 0.7s ease",
          }}
        />
      </div>
      <div className="flex justify-between mt-1.5">
        <span className="text-[10px]" style={{ color: "var(--color-text-muted)" }}>
          {SCAN_CATEGORIES[estActive]}
        </span>
        <span className="text-[10px] mono" style={{ color: "var(--color-text-muted)" }}>{pct}%</span>
      </div>
    </div>
  );
}

// ─── Diff section ─────────────────────────────────────────────────────────────

function DiffSection({ scanId }: { scanId: number }) {
  const { data: diff } = useQuery<DiffData>({
    queryKey: ["/api/scans", scanId, "diff"],
    queryFn: () => apiRequest(`/api/scans/${scanId}/diff`),
  });

  if (!diff?.hasPrevious) return null;
  const s = diff.summary!;
  const hasChanges = s.newFailures > 0 || s.resolved > 0 || s.regressions > 0;

  return (
    <div className="surface-card mb-6 overflow-hidden" data-testid="diff-section">
      {/* Header */}
      <div
        className="px-5 py-3.5 flex items-center gap-3 flex-wrap"
        style={{ borderBottom: "1px solid var(--color-border-subtle)" }}
      >
        <span className="text-xs font-medium" style={{ color: "var(--color-text-primary)" }}>
          Changes since last scan
        </span>
        <span className="mono text-[10px]" style={{ color: "var(--color-text-muted)" }}>
          vs scan #{diff.previousScanId} · {diff.previousDate ? fmtDate(diff.previousDate) : ""}
        </span>
        <div className="flex gap-3 ml-auto">
          {s.regressions > 0 && (
            <span className="flex items-center gap-1 text-xs font-medium" style={{ color: "var(--color-status-red)" }}>
              <ArrowUpRight size={12} />
              {s.regressions} regression{s.regressions !== 1 ? "s" : ""}
            </span>
          )}
          {s.newFailures > 0 && (
            <span className="flex items-center gap-1 text-xs font-medium" style={{ color: "var(--color-status-red)" }}>
              <TrendingDown size={12} />
              {s.newFailures} new failure{s.newFailures !== 1 ? "s" : ""}
            </span>
          )}
          {s.resolved > 0 && (
            <span className="flex items-center gap-1 text-xs font-medium" style={{ color: "var(--color-status-green)" }}>
              <TrendingUp size={12} />
              {s.resolved} resolved
            </span>
          )}
        </div>
      </div>

      {hasChanges ? (
        <div className="divide-y" style={{ borderColor: "var(--color-border-subtle)" }}>
          {(diff.regressions ?? []).map(r => (
            <div
              key={r.check_key}
              className="flex items-center gap-3 px-5 py-3"
              style={{ background: `color-mix(in srgb, var(--color-status-red) 4%, transparent)` }}
            >
              <XCircle size={13} style={{ color: "var(--color-status-red)", flexShrink: 0 }} />
              <span
                className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded"
                style={{
                  color: "var(--color-status-red)",
                  background: `color-mix(in srgb, var(--color-status-red) 12%, transparent)`,
                }}
              >
                Regressed
              </span>
              <span className="text-xs flex-1 min-w-0 truncate" style={{ color: "var(--color-text-primary)" }}>
                {r.title}
              </span>
              <span className="mono text-[10px]" style={{ color: "var(--color-text-muted)" }}>
                {r.from} → {r.to}
              </span>
            </div>
          ))}
          {(diff.resolved ?? []).map(r => (
            <div
              key={r.check_key}
              className="flex items-center gap-3 px-5 py-3"
              style={{ background: `color-mix(in srgb, var(--color-status-green) 4%, transparent)` }}
            >
              <CheckCircle2 size={13} style={{ color: "var(--color-status-green)", flexShrink: 0 }} />
              <span
                className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded"
                style={{
                  color: "var(--color-status-green)",
                  background: `color-mix(in srgb, var(--color-status-green) 12%, transparent)`,
                }}
              >
                Fixed
              </span>
              <span className="text-xs flex-1 min-w-0 truncate" style={{ color: "var(--color-text-primary)" }}>
                {r.title}
              </span>
              <SeverityBadge severity={r.severity} />
            </div>
          ))}
          {(diff.newFailures ?? []).map(r => (
            <div
              key={r.check_key}
              className="flex items-center gap-3 px-5 py-3"
              style={{ background: `color-mix(in srgb, var(--color-status-red) 3%, transparent)` }}
            >
              <AlertTriangle size={13} style={{ color: "var(--color-status-red)", flexShrink: 0 }} />
              <span
                className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded"
                style={{
                  color: "var(--color-status-yellow)",
                  background: `color-mix(in srgb, var(--color-status-yellow) 12%, transparent)`,
                }}
              >
                New
              </span>
              <span className="text-xs flex-1 min-w-0 truncate" style={{ color: "var(--color-text-primary)" }}>
                {r.title}
              </span>
              <SeverityBadge severity={r.severity} />
            </div>
          ))}
        </div>
      ) : (
        <div className="px-5 py-5 text-xs" style={{ color: "var(--color-text-muted)" }}>
          No changes since the last scan — all results are identical.
        </div>
      )}
    </div>
  );
}

// ─── Risk score bar ───────────────────────────────────────────────────────────

function RiskScoreBar({ score }: { score: number }) {
  const pct = (score / 10) * 100;
  const color = score >= 8
    ? "var(--color-status-red)"
    : score >= 5
    ? "var(--color-status-yellow)"
    : "var(--color-status-green)";

  return (
    <div>
      <div className="flex justify-between items-center mb-1.5">
        <span className="text-[10px] panel-label">Risk Score</span>
        <span
          className="tabular font-bold text-xs"
          style={{ color }}
        >
          {score}/10
        </span>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--color-bg-soft)" }}>
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}

// ─── Meta skeleton ────────────────────────────────────────────────────────────

function MetaSkeleton() {
  return (
    <div className="space-y-3 animate-pulse">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
      <Skeleton className="h-3 w-4/6" />
      <div className="pt-1 space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
    </div>
  );
}

// ─── Expanded detail panel ────────────────────────────────────────────────────

function ExpandedDetail({ result, open }: { result: EnrichedResult; open: boolean }) {
  const { data: meta, isLoading: metaLoading } = useQuery<CheckMeta>({
    queryKey: ["/api/checklist-meta", result.check_key],
    queryFn: () => apiRequest(`/api/checklist-meta/${result.check_key}`),
    enabled: open,
  });

  const statusColor = STATUS_COLOR[result.status] ?? "var(--color-text-muted)";

  return (
    <div className="px-5 pb-6 pt-1 ml-6 space-y-5">

      {/* Description */}
      {result.checklistItem?.description && (
        <div>
          <div className="panel-label mb-1" style={{ color: "var(--color-text-muted)" }}>Description</div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-secondary)" }}>
            {result.checklistItem.description}
          </p>
        </div>
      )}

      {/* Scan result message */}
      <div
        className="rounded-lg px-4 py-3 border"
        style={{
          background: `color-mix(in srgb, ${statusColor} 5%, var(--color-bg-soft))`,
          borderColor: `color-mix(in srgb, ${statusColor} 18%, transparent)`,
        }}
      >
        <div className="flex items-center gap-1.5 mb-1">
          <Info size={11} style={{ color: statusColor, flexShrink: 0 }} />
          <span className="panel-label text-[10px]" style={{ color: statusColor }}>Scan Result</span>
        </div>
        <p className="text-xs" style={{ color: "var(--color-text-primary)" }}>
          {result.details?.message ?? "No scan details available."}
        </p>
      </div>

      {/* Meta section: why it matters, impact, fix steps, CLI, console, terraform */}
      {metaLoading ? (
        <MetaSkeleton />
      ) : meta ? (
        <div className="space-y-5">

          {/* Why it matters */}
          <div>
            <div className="flex items-center gap-1.5 mb-1.5">
              <Shield size={11} style={{ color: "var(--color-accent)", flexShrink: 0 }} />
              <span className="panel-label text-[10px]" style={{ color: "var(--color-accent)" }}>
                Why This Matters
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-secondary)" }}>
              {meta.whyItMatters}
            </p>
          </div>

          {/* Impact */}
          <div
            className="rounded-lg px-4 py-3 border"
            style={{
              background: `color-mix(in srgb, var(--color-status-yellow) 5%, var(--color-bg-soft))`,
              borderColor: `color-mix(in srgb, var(--color-status-yellow) 18%, transparent)`,
            }}
          >
            <div className="flex items-center gap-1.5 mb-1">
              <AlertTriangle size={11} style={{ color: "var(--color-status-yellow)", flexShrink: 0 }} />
              <span className="panel-label text-[10px]" style={{ color: "var(--color-status-yellow)" }}>
                Impact if Ignored
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-secondary)" }}>
              {meta.impact}
            </p>
          </div>

          {/* How to fix */}
          {meta.fixSteps?.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <BarChart3 size={11} style={{ color: "var(--color-status-green)", flexShrink: 0 }} />
                <span className="panel-label text-[10px]" style={{ color: "var(--color-status-green)" }}>
                  How to Fix
                </span>
              </div>
              <ol className="space-y-1.5">
                {meta.fixSteps.map((step, i) => (
                  <li key={i} className="flex gap-2.5 text-xs" style={{ color: "var(--color-text-secondary)" }}>
                    <span
                      className="flex-shrink-0 w-4 h-4 rounded-full flex items-center justify-center tabular font-medium"
                      style={{
                        background: "var(--color-bg-active)",
                        color: "var(--color-accent)",
                        fontSize: 9,
                        marginTop: 1,
                      }}
                    >
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* AWS CLI */}
          {meta.cliCommand && (
            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <Terminal size={11} style={{ color: "var(--color-text-muted)", flexShrink: 0 }} />
                <span className="panel-label text-[10px]">AWS CLI</span>
              </div>
              <pre
                className="mono text-[11px] p-3 rounded-lg overflow-x-auto"
                style={{
                  background: "var(--color-bg-soft)",
                  color: "var(--color-text-primary)",
                  border: "1px solid var(--color-border-subtle)",
                  lineHeight: 1.6,
                }}
              >
                {meta.cliCommand}
              </pre>
            </div>
          )}

          {/* Console steps */}
          {meta.consoleSteps && (
            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <MonitorSmartphone size={11} style={{ color: "var(--color-text-muted)", flexShrink: 0 }} />
                <span className="panel-label text-[10px]">AWS Console</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-secondary)" }}>
                {meta.consoleSteps}
              </p>
            </div>
          )}

          {/* Terraform */}
          {meta.terraformHint && (
            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <Layers size={11} style={{ color: "var(--color-text-muted)", flexShrink: 0 }} />
                <span className="panel-label text-[10px]">Terraform</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-secondary)" }}>
                {meta.terraformHint}
              </p>
            </div>
          )}

          {/* Risk score */}
          <RiskScoreBar score={meta.riskScore} />
        </div>
      ) : null}

      {/* Remediation link */}
      {result.checklistItem?.remediation_url && (
        <a
          href={result.checklistItem.remediation_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium"
          style={{ color: "var(--color-accent)" }}
          data-testid={`remediation-link-${result.check_key}`}
        >
          <FileText size={11} /> AWS Documentation
          <ExternalLink size={10} style={{ opacity: 0.6 }} />
        </a>
      )}

      {/* AI + Auto-fix buttons */}
      <div className="flex gap-2 pt-1">
        <button
          disabled
          title="Coming soon"
          data-testid={`btn-ai-explain-${result.check_key}`}
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border"
          style={{
            color: "var(--color-text-muted)",
            borderColor: "var(--color-border-subtle)",
            background: "var(--color-bg-soft)",
            cursor: "not-allowed",
            opacity: 0.6,
          }}
        >
          <Bot size={12} /> Explain with AI
        </button>
        <button
          disabled
          title="Coming soon"
          data-testid={`btn-autofix-${result.check_key}`}
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border"
          style={{
            color: "var(--color-text-muted)",
            borderColor: "var(--color-border-subtle)",
            background: "var(--color-bg-soft)",
            cursor: "not-allowed",
            opacity: 0.6,
          }}
        >
          <Zap size={12} /> Auto-fix
        </button>
        <span
          className="self-center text-[10px]"
          style={{ color: "var(--color-text-muted)", fontStyle: "italic" }}
        >
          Coming soon
        </span>
      </div>
    </div>
  );
}

// ─── Result row ───────────────────────────────────────────────────────────────

function ResultRow({ result, autoOpen }: { result: EnrichedResult; autoOpen?: boolean }) {
  const [open, setOpen] = useState(!!autoOpen);
  const severity = result.checklistItem?.severity ?? "LOW";
  const statusColor = STATUS_COLOR[result.status] ?? "var(--color-text-muted)";
  const isCritical = severity === "CRITICAL" && result.status === "FAIL";
  const isHigh = severity === "HIGH" && result.status === "FAIL";

  // Row left accent + background tint by severity×status
  let rowBorderLeft = "none";
  let rowBg = "transparent";
  if (result.status === "FAIL" || result.status === "ERROR") {
    if (isCritical) {
      rowBorderLeft = `3px solid var(--color-status-red)`;
      rowBg = open
        ? `color-mix(in srgb, var(--color-status-red) 8%, var(--color-bg-card))`
        : `color-mix(in srgb, var(--color-status-red) 4%, transparent)`;
    } else if (isHigh) {
      rowBorderLeft = `3px solid var(--color-status-yellow)`;
      rowBg = open
        ? `color-mix(in srgb, var(--color-status-yellow) 6%, var(--color-bg-card))`
        : `color-mix(in srgb, var(--color-status-yellow) 3%, transparent)`;
    } else if (result.status === "FAIL") {
      rowBorderLeft = `2px solid color-mix(in srgb, var(--color-status-red) 35%, transparent)`;
      rowBg = open ? "var(--color-bg-card-hover)" : "transparent";
    } else {
      rowBorderLeft = `2px solid color-mix(in srgb, var(--color-status-yellow) 35%, transparent)`;
      rowBg = open ? "var(--color-bg-card-hover)" : "transparent";
    }
  } else if (result.status === "PASS") {
    rowBg = open ? "var(--color-bg-card-hover)" : "transparent";
  }

  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen]);

  return (
    <div
      id={`check-row-${result.check_key}`}
      style={{
        borderBottom: "1px solid var(--color-border-subtle)",
        borderLeft: rowBorderLeft,
        transition: "background 0.15s ease",
      }}
    >
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-5 py-3.5 text-left"
        style={{ background: rowBg }}
        data-testid={`result-row-${result.check_key}`}
      >
        <StatusIcon status={result.status} size={14} />

        {/* Title */}
        <div className="flex-1 min-w-0">
          <span
            className="text-sm truncate block"
            style={{
              color: "var(--color-text-primary)",
              fontWeight: isCritical ? 600 : isHigh ? 500 : 400,
            }}
          >
            {result.checklistItem?.title ?? result.check_key}
          </span>
          {/* Category sub-label */}
          {result.checklistItem?.category && (
            <span className="text-[10px] hidden sm:inline" style={{ color: "var(--color-text-muted)" }}>
              {result.checklistItem.category}
            </span>
          )}
        </div>

        {/* Badges */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="hidden sm:inline">
            {result.checklistItem && <SeverityBadge severity={severity} />}
          </span>
          <StatusPill status={result.status} />
          {open
            ? <ChevronDown size={12} style={{ color: "var(--color-text-muted)" }} />
            : <ChevronRight size={12} style={{ color: "var(--color-text-muted)" }} />}
        </div>
      </button>

      {open && <ExpandedDetail result={result} open={open} />}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ScanResults() {
  const params = useParams<{ id: string }>();
  const scanId = parseInt(params.id ?? "0");
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [activeStatus, setActiveStatus] = useState<string>("All");
  const [location] = useLocation();
  const [focusedCheck, setFocusedCheck] = useState<string | null>(null);

  useEffect(() => {
    const qIdx = location.indexOf("?");
    if (qIdx === -1) {
      setFocusedCheck(null);
      return;
    }
    const params = new URLSearchParams(location.slice(qIdx));
    const focus = params.get("focus");
    setFocusedCheck(focus);
    if (focus) {
      setActiveCategory("All");
      setActiveStatus("All");
    }
  }, [location]);

  const { data: scan, isLoading: scanLoading } = useQuery<Scan>({
    queryKey: ["/api/scans", scanId],
    queryFn: () => apiRequest(`/api/scans/${scanId}`),
    refetchInterval: (query) => {
      const d = query.state.data as Scan | undefined;
      return d?.status === "running" ? 2000 : false;
    },
  });

  const { data: results, isLoading: resultsLoading } = useQuery<EnrichedResult[]>({
    queryKey: ["/api/scans", scanId, "results"],
    queryFn: () => apiRequest(`/api/scans/${scanId}/results`),
    enabled: scan?.status === "completed" || scan?.status === "failed",
  });

  const categories = ["All", ...Array.from(new Set(
    (results ?? []).map(r => r.checklistItem?.category ?? "Other")
  )).sort()];

  const statuses = ["All", "FAIL", "ERROR", "PASS"];

  const filtered = (results ?? [])
    .filter(r => activeCategory === "All" || r.checklistItem?.category === activeCategory)
    .filter(r => activeStatus === "All" || r.status === activeStatus)
    .sort((a, b) => {
      const sA = STATUS_ORDER.indexOf(a.status);
      const sB = STATUS_ORDER.indexOf(b.status);
      if (sA !== sB) return sA - sB;
      return (
        SEVERITY_ORDER.indexOf(a.checklistItem?.severity ?? "LOW") -
        SEVERITY_ORDER.indexOf(b.checklistItem?.severity ?? "LOW")
      );
    });

  useEffect(() => {
    if (!focusedCheck || !results?.length) return;
    const id = window.setTimeout(() => {
      const el = document.getElementById(`check-row-${focusedCheck}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(id);
  }, [focusedCheck, results]);

  const handleExport = (format: "csv" | "json") => {
    window.open(`/api/scans/${scanId}/export?format=${format}`, "_blank");
  };

  // ── Loading skeleton
  if (scanLoading) {
    return (
      <main className="p-6 md:p-8 overflow-y-auto">
        <div className="flex justify-between mb-6">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
        </div>
        <div className="flex gap-3 mb-6">
          {[72, 90, 90, 90].map((w, i) => (
            <Skeleton key={i} className="rounded-xl" style={{ width: w, height: 72 }} />
          ))}
        </div>
        <div className="space-y-1">
          {[...Array(8)].map((_, i) => (
            <Skeleton key={i} className="h-12 rounded-lg" />
          ))}
        </div>
      </main>
    );
  }

  if (!scan) {
    return (
      <main className="p-6 md:p-8" style={{ color: "var(--color-text-muted)" }}>
        Scan not found.
      </main>
    );
  }

  const isCompleted = scan.status === "completed";
  const total = scan.total_checks;

  return (
    <main className="p-6 md:p-8 overflow-y-auto">

      {/* ── Header ────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1
              className="font-display text-xl font-semibold"
              style={{ color: "var(--color-text-primary)" }}
            >
              Scan Results
            </h1>
            {/* Status badge */}
            <span
              className="tag-badge text-[10px] px-2 py-0.5"
              style={{
                color: scan.status === "completed"
                  ? "var(--color-status-green)"
                  : scan.status === "failed"
                  ? "var(--color-status-red)"
                  : "var(--color-status-yellow)",
                background: `color-mix(in srgb, ${
                  scan.status === "completed"
                    ? "var(--color-status-green)"
                    : scan.status === "failed"
                    ? "var(--color-status-red)"
                    : "var(--color-status-yellow)"
                } 12%, transparent)`,
              }}
            >
              {scan.status === "running" ? "Running…" : scan.status.charAt(0).toUpperCase() + scan.status.slice(1)}
            </span>
          </div>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className="mono text-[11px]" style={{ color: "var(--color-text-muted)" }}>
              #{scan.id}
            </span>
            <span style={{ color: "var(--color-text-muted)", fontSize: 10 }}>·</span>
            <span className="mono text-[11px]" style={{ color: "var(--color-text-muted)" }}>
              {scan.account_alias ?? scan.account_id}
            </span>
            <span style={{ color: "var(--color-text-muted)", fontSize: 10 }}>·</span>
            <span className="text-[11px]" style={{ color: "var(--color-text-muted)" }}>
              {scan.region}
            </span>
            {scan.completed_at && (
              <>
                <span style={{ color: "var(--color-text-muted)", fontSize: 10 }}>·</span>
                <span className="text-[11px]" style={{ color: "var(--color-text-muted)" }}>
                  {fmtDate(scan.completed_at)}
                </span>
                {fmtDuration(scan.started_at, scan.completed_at) && (
                  <>
                    <span style={{ color: "var(--color-text-muted)", fontSize: 10 }}>·</span>
                    <span className="mono text-[11px]" style={{ color: "var(--color-text-muted)" }}>
                      {fmtDuration(scan.started_at, scan.completed_at)}
                    </span>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Export buttons */}
        {isCompleted && (
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => handleExport("csv")}
              data-testid="btn-export-csv"
              className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg border transition-colors"
              style={{
                color: "var(--color-text-secondary)",
                borderColor: "var(--color-border-subtle)",
                background: "var(--color-bg-soft)",
              }}
            >
              <Download size={12} /> CSV
            </button>
            <button
              onClick={() => handleExport("json")}
              data-testid="btn-export-json"
              className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg border transition-colors"
              style={{
                color: "var(--color-text-secondary)",
                borderColor: "var(--color-border-subtle)",
                background: "var(--color-bg-soft)",
              }}
            >
              <Download size={12} /> JSON
            </button>
          </div>
        )}
      </div>

      {/* ── Score + Stats bar ─────────────────────────────────── */}
      {isCompleted && (
        <div className="flex items-stretch gap-3 mb-6 flex-wrap">
          {/* Score ring card */}
          <div
            className="surface-card flex items-center gap-4 px-5 py-4"
            data-testid="score-ring-card"
          >
            <ScoreRing passed={scan.passed_checks} total={total} />
            <div>
              <div className="text-xs font-medium" style={{ color: "var(--color-text-primary)" }}>
                Security Score
              </div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--color-text-muted)" }}>
                {scan.passed_checks} / {total} checks passed
              </div>
            </div>
          </div>

          {/* Stat cards */}
          <StatCard
            label="Passed"
            value={scan.passed_checks}
            color="var(--color-status-green)"
          />
          <StatCard
            label="Failed"
            value={scan.failed_checks}
            color="var(--color-status-red)"
          />
          <StatCard
            label="Errors"
            value={scan.error_checks}
            color="var(--color-status-yellow)"
          />
          <StatCard
            label="Total"
            value={total}
            color="var(--color-text-muted)"
          />
        </div>
      )}

      {/* ── Running progress ──────────────────────────────────── */}
      {scan.status === "running" && <ComplianceScanProgress scan={scan} />}

      {/* ── Failed banner ─────────────────────────────────────── */}
      {scan.status === "failed" && (
        <div
          className="surface-card mb-6 p-5"
          style={{
            borderColor: `color-mix(in srgb, var(--color-status-red) 30%, var(--color-border-subtle))`,
          }}
          data-testid="scan-failed-banner"
        >
          <div className="flex items-center gap-2 mb-1">
            <XCircle size={14} style={{ color: "var(--color-status-red)", flexShrink: 0 }} />
            <span className="text-sm font-medium" style={{ color: "var(--color-status-red)" }}>
              Scan failed
            </span>
          </div>
          <p className="text-xs ml-5" style={{ color: "var(--color-text-muted)" }}>
            {scan.error_message ?? "An unknown error occurred."}
          </p>
        </div>
      )}

      {/* ── Diff section ──────────────────────────────────────── */}
      {isCompleted && <DiffSection scanId={scanId} />}

      {/* ── Filters ───────────────────────────────────────────── */}
      {results && results.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1 mb-4 px-1 py-1 rounded-xl"
          style={{ background: "var(--color-bg-soft)" }}
        >
          {/* Category pills */}
          <div className="flex items-center gap-0.5 flex-wrap flex-1">
            {categories.map(cat => (
              <FilterPill
                key={cat}
                label={cat}
                active={activeCategory === cat}
                onClick={() => setActiveCategory(cat)}
                testId={`filter-cat-${cat}`}
              />
            ))}
          </div>

          {/* Divider */}
          <div
            className="hidden sm:block w-px self-stretch my-1"
            style={{ background: "var(--color-border-subtle)" }}
          />

          {/* Status pills */}
          <div className="flex items-center gap-0.5">
            {statuses.map(s => (
              <FilterPill
                key={s}
                label={s}
                active={activeStatus === s}
                onClick={() => setActiveStatus(s)}
                testId={`filter-status-${s}`}
              />
            ))}
          </div>

          {/* Result count */}
          {(activeCategory !== "All" || activeStatus !== "All") && (
            <span
              className="mono text-[10px] px-2"
              style={{ color: "var(--color-text-muted)" }}
            >
              {filtered.length} result{filtered.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>
      )}

      {/* ── Results list ──────────────────────────────────────── */}
      {resultsLoading ? (
        <div className="space-y-1">
          {[...Array(8)].map((_, i) => (
            <Skeleton key={i} className="h-12 rounded-lg" />
          ))}
        </div>
      ) : results && results.length > 0 ? (
        <div className="surface-card overflow-hidden" data-testid="results-list">
          {filtered.length === 0 ? (
            <div
              className="p-10 text-center text-sm"
              style={{ color: "var(--color-text-muted)" }}
            >
              No results match the current filters.
            </div>
          ) : (
            filtered.map(result => (
              <ResultRow key={result.id} result={result} autoOpen={focusedCheck === result.check_key} />
            ))
          )}
        </div>
      ) : isCompleted ? (
        <div
          className="surface-card p-10 text-center text-sm"
          style={{ color: "var(--color-text-muted)" }}
          data-testid="no-results"
        >
          No results found for this scan.
        </div>
      ) : null}
    </main>
  );
}
