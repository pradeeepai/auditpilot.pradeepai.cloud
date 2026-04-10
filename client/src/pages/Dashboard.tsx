import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  ScanLine, CheckCircle2, XCircle, AlertTriangle, ChevronRight,
  ShieldCheck, TrendingUp, TrendingDown, ArrowUpRight, Flame,
  Activity, Shield, BarChart2, Clock, Bell, Link2, CircleDot,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import type { Scan, ChecklistItem } from "@shared/schema";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid,
} from "recharts";

// ─── Types ────────────────────────────────────────────────────────────────────

interface TrendPoint {
  scanId: number;
  accountId: string;
  date: string;
  passed: number;
  failed: number;
  errors: number;
  total: number;
  score: number;
}

interface EnrichedResult {
  id: number;
  scan_id: number;
  check_key: string;
  status: "PASS" | "FAIL" | "ERROR";
  details: { message?: string };
  remediation?: string;
  checklistItem?: ChecklistItem;
}

interface CategorySummary {
  category: string;
  total: number;
  passed: number;
  failed: number;
  errors: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function formatDateShort(d: string) {
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatRelativeTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  const ms = Date.now() - new Date(d).getTime();
  const mins = Math.round(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

const SEVERITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: "var(--color-status-red)",
  HIGH: "var(--color-status-yellow)",
  MEDIUM: "var(--color-status-blue)",
  LOW: "var(--color-status-gray)",
};

function scoreColor(pct: number): string {
  if (pct >= 80) return "var(--color-status-green)";
  if (pct >= 60) return "var(--color-status-yellow)";
  return "var(--color-status-red)";
}

function estimateFixMinutes(result: EnrichedResult): number {
  const sev = result.checklistItem?.severity ?? "LOW";
  if (sev === "CRITICAL") return 15;
  if (sev === "HIGH") return 10;
  if (sev === "MEDIUM") return 7;
  return 5;
}

function buildCategorySummary(checklist: ChecklistItem[], results?: EnrichedResult[]): CategorySummary[] {
  const categories = Array.from(new Set(checklist.map(c => c.category))).sort();
  return categories.map((category) => {
    const checks = checklist.filter(c => c.category === category && c.enabled);
    const checkKeys = new Set(checks.map(c => c.check_key));
    const scopedResults = (results ?? []).filter(r => checkKeys.has(r.check_key));
    const passed = scopedResults.filter(r => r.status === "PASS").length;
    const failed = scopedResults.filter(r => r.status === "FAIL").length;
    const errors = scopedResults.filter(r => r.status === "ERROR").length;
    return {
      category,
      total: checks.length,
      passed,
      failed,
      errors,
    };
  }).filter(c => c.total > 0);
}

// ─── Animated Score Ring ──────────────────────────────────────────────────────

function ScoreRing({ pct }: { pct: number }) {
  const r = 52, cx = 64, cy = 64;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  const color = scoreColor(pct);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: 128, height: 128 }}>
      {/* Track glow */}
      <svg
        width="128" height="128" viewBox="0 0 128 128"
        className="-rotate-90 absolute inset-0"
        style={{ filter: `drop-shadow(0 0 8px color-mix(in srgb, ${color} 35%, transparent))` }}
      >
        <circle cx={cx} cy={cy} r={r} fill="none"
          stroke="var(--color-border-subtle)" strokeWidth="8" />
        <circle cx={cx} cy={cy} r={r} fill="none"
          stroke={color}
          strokeWidth="8"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          style={{ transition: "stroke-dasharray 0.8s cubic-bezier(0.34, 1.56, 0.64, 1), stroke 0.4s ease" }}
        />
      </svg>
      {/* Inner label */}
      <div className="relative flex flex-col items-center justify-center">
        <span
          className="tabular font-display leading-none"
          style={{ fontSize: 28, color, letterSpacing: "-0.03em" }}
        >
          {pct}
        </span>
        <span className="panel-label mt-0.5" style={{ fontSize: 9 }}>SCORE</span>
      </div>
    </div>
  );
}

// ─── Trend Delta Badge ─────────────────────────────────────────────────────────

function TrendBadge({ trends }: { trends: TrendPoint[] }) {
  if (trends.length < 2) return null;
  const prev = trends[trends.length - 2].score;
  const curr = trends[trends.length - 1].score;
  const delta = Math.round(curr - prev);
  if (delta === 0) return null;
  const up = delta > 0;
  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium tabular"
      style={{
        background: `color-mix(in srgb, ${up ? "var(--color-status-green)" : "var(--color-status-red)"} 10%, transparent)`,
        color: up ? "var(--color-status-green)" : "var(--color-status-red)",
        border: `1px solid color-mix(in srgb, ${up ? "var(--color-status-green)" : "var(--color-status-red)"} 20%, transparent)`,
      }}
      data-testid="trend-badge"
    >
      {up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
      {up ? "+" : ""}{delta}% vs prev
    </span>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({
  icon: Icon, label, value, color, sublabel,
}: {
  icon: React.ElementType; label: string; value: number | string;
  color: string; sublabel?: string;
}) {
  return (
    <div className="surface-card p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="panel-label">{label}</span>
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center"
          style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}
        >
          <Icon size={13} style={{ color }} />
        </div>
      </div>
      <div>
        <div className="tabular font-display" style={{ fontSize: 26, color, letterSpacing: "-0.04em" }}>
          {value}
        </div>
        {sublabel && (
          <div className="text-xs mt-0.5" style={{ color: "var(--color-text-muted)" }}>{sublabel}</div>
        )}
      </div>
    </div>
  );
}

// ─── Top Critical Issues ──────────────────────────────────────────────────────

function CriticalIssues({ results }: { results: EnrichedResult[] }) {
  const failures = results
    .filter(r => r.status === "FAIL")
    .sort((a, b) => {
      const sa = SEVERITY_ORDER[a.checklistItem?.severity ?? "LOW"] ?? 3;
      const sb = SEVERITY_ORDER[b.checklistItem?.severity ?? "LOW"] ?? 3;
      return sa - sb;
    })
    .slice(0, 3);

  if (failures.length === 0) {
    return (
      <div
        className="surface-card p-6 flex items-center gap-4"
        style={{ background: "color-mix(in srgb, var(--color-status-green) 4%, var(--color-bg-card))" }}
      >
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: "color-mix(in srgb, var(--color-status-green) 12%, transparent)" }}
        >
          <Shield size={18} style={{ color: "var(--color-status-green)" }} />
        </div>
        <div>
          <p className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>No critical failures</p>
          <p className="text-xs mt-0.5" style={{ color: "var(--color-text-muted)" }}>All enabled checks passed in the latest scan.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="surface-card overflow-hidden">
      {failures.map((r, i) => {
        const sev = r.checklistItem?.severity ?? "LOW";
        const color = SEVERITY_COLOR[sev] ?? "var(--color-status-gray)";
        return (
          <div
            key={r.id}
            className="flex items-start gap-4 px-5 py-4"
            style={{
              borderBottom: i < failures.length - 1 ? "1px solid var(--color-border-subtle)" : "none",
            }}
            data-testid={`critical-issue-${i}`}
          >
            {/* Severity pill */}
            <div className="flex-shrink-0 mt-0.5">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium mono"
                style={{
                  background: `color-mix(in srgb, ${color} 12%, transparent)`,
                  color,
                  border: `1px solid color-mix(in srgb, ${color} 25%, transparent)`,
                }}
              >
                {sev}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium leading-snug" style={{ color: "var(--color-text-primary)" }}>
                {r.checklistItem?.title ?? r.check_key}
              </p>
              <p className="text-xs mt-0.5 truncate" style={{ color: "var(--color-text-muted)" }}>
                {r.checklistItem?.category ?? "—"}
                {r.details?.message ? ` · ${r.details.message}` : ""}
              </p>
            </div>
            <div className="flex-shrink-0 flex flex-col items-end gap-2">
              <span className="text-[10px] mono" style={{ color: "var(--color-text-muted)" }}>
                ~{estimateFixMinutes(r)} min fix
              </span>
              <Link href={`/scans/${r.scan_id}?focus=${encodeURIComponent(r.check_key)}`}>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  data-testid={`fix-link-${i}`}
                >
                  Fix now <ArrowUpRight size={11} />
                </Button>
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CategoryDonut({ categories }: { categories: CategorySummary[] }) {
  const totalChecks = categories.reduce((sum, c) => sum + c.total, 0);
  if (totalChecks === 0) {
    return (
      <div className="surface-card p-5">
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>No category data available.</p>
      </div>
    );
  }

  const palette = [
    "var(--color-accent)",
    "var(--color-status-green)",
    "var(--color-status-blue)",
    "var(--color-status-yellow)",
    "var(--color-status-red)",
    "var(--color-status-gray)",
  ];
  const slices = categories.map((cat, i) => ({
    ...cat,
    color: palette[i % palette.length],
  }));
  let offset = 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="surface-card p-5">
      <div className="flex items-center gap-6 flex-wrap">
        <div className="relative w-[140px] h-[140px] flex-shrink-0">
          <svg width="140" height="140" viewBox="0 0 140 140" className="-rotate-90">
            <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--color-border-subtle)" strokeWidth="16" />
            {slices.map((slice) => {
              const pct = slice.total / totalChecks;
              const dash = pct * circumference;
              const el = (
                <circle
                  key={slice.category}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth="16"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += dash;
              return el;
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="tabular font-display" style={{ fontSize: 24, color: "var(--color-text-primary)" }}>
              {totalChecks}
            </span>
            <span className="panel-label" style={{ fontSize: 9 }}>TOTAL CHECKS</span>
          </div>
        </div>
        <div className="flex-1 min-w-[240px] space-y-2">
          {slices.map((slice) => (
            <div key={slice.category} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: slice.color }} />
                <span className="truncate" style={{ color: "var(--color-text-secondary)" }}>{slice.category}</span>
              </div>
              <span className="mono tabular" style={{ color: "var(--color-text-primary)" }}>
                {slice.passed}/{slice.total}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ComplianceFrameworks({
  passedChecks,
  totalChecks,
}: {
  passedChecks: number;
  totalChecks: number;
}) {
  const coverage = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;
  const soc2Total = 40;
  const soc2Mapped = Math.round((coverage / 100) * soc2Total);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="surface-card p-5">
        <p className="panel-label mb-2">CIS Benchmark</p>
        <p className="text-sm" style={{ color: "var(--color-text-primary)" }}>
          {coverage}% covered
        </p>
      </div>
      <div className="surface-card p-5">
        <p className="panel-label mb-2">SOC 2 Mapping</p>
        <p className="text-sm" style={{ color: "var(--color-text-primary)" }}>
          {soc2Mapped}/{soc2Total} checks
        </p>
      </div>
    </div>
  );
}

function CategoryGrid({ categories }: { categories: CategorySummary[] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 w-full">
      {categories.map((c) => (
        <div key={c.category} className="surface-card p-3">
          <p className="text-xs font-medium" style={{ color: "var(--color-text-primary)" }}>{c.category}</p>
          <p className="text-xs mt-1 tabular" style={{ color: "var(--color-text-muted)" }}>
            {c.total > 0 ? `${c.passed}/${c.total}` : `0/${c.total}`}
          </p>
        </div>
      ))}
    </div>
  );
}

// ─── Risk by Service ──────────────────────────────────────────────────────────

function RiskByService({ results, checklist }: { results: EnrichedResult[]; checklist: ChecklistItem[] }) {
  // Count failures by category
  const cats = Array.from(new Set(checklist.map(c => c.category)));
  const data = cats
    .map(cat => {
      const catChecks = checklist.filter(c => c.category === cat).map(c => c.check_key);
      const failures = results.filter(r => r.status === "FAIL" && catChecks.includes(r.check_key));
      const critical = failures.filter(r => r.checklistItem?.severity === "CRITICAL").length;
      const high = failures.filter(r => r.checklistItem?.severity === "HIGH").length;
      const other = failures.filter(r => !["CRITICAL", "HIGH"].includes(r.checklistItem?.severity ?? "")).length;
      return { cat, total: failures.length, critical, high, other };
    })
    .filter(d => d.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  if (data.length === 0) {
    return (
      <div className="surface-card p-5 flex items-center justify-center" style={{ minHeight: 100 }}>
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>No failures to display by service.</p>
      </div>
    );
  }

  const max = Math.max(...data.map(d => d.total), 1);

  return (
    <div className="surface-card overflow-hidden">
      {data.map((d, i) => (
        <div
          key={d.cat}
          className="px-5 py-3.5 flex items-center gap-4"
          style={{ borderBottom: i < data.length - 1 ? "1px solid var(--color-border-subtle)" : "none" }}
        >
          <div className="w-24 flex-shrink-0">
            <p className="text-xs font-medium truncate" style={{ color: "var(--color-text-secondary)" }}>{d.cat}</p>
          </div>
          {/* Bar track */}
          <div className="flex-1 flex items-center gap-2">
            <div className="relative flex-1 h-2 rounded-full overflow-hidden" style={{ background: "var(--color-bg-soft)" }}>
              {/* Stacked bar segments */}
              <div className="absolute inset-y-0 left-0 flex rounded-full overflow-hidden"
                style={{ width: `${(d.total / max) * 100}%`, transition: "width 0.6s ease" }}>
                {d.critical > 0 && (
                  <div style={{ flex: d.critical, background: "var(--color-status-red)" }} />
                )}
                {d.high > 0 && (
                  <div style={{ flex: d.high, background: "var(--color-status-yellow)" }} />
                )}
                {d.other > 0 && (
                  <div style={{ flex: d.other, background: "var(--color-status-blue)" }} />
                )}
              </div>
            </div>
            <span className="tabular text-xs font-medium w-6 text-right flex-shrink-0"
              style={{ color: "var(--color-text-secondary)" }}>
              {d.total}
            </span>
          </div>
          {/* Breakdown pills */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {d.critical > 0 && (
              <span className="text-[10px] tabular px-1.5 py-0.5 rounded"
                style={{ background: "color-mix(in srgb, var(--color-status-red) 12%, transparent)", color: "var(--color-status-red)" }}>
                {d.critical}C
              </span>
            )}
            {d.high > 0 && (
              <span className="text-[10px] tabular px-1.5 py-0.5 rounded"
                style={{ background: "color-mix(in srgb, var(--color-status-yellow) 12%, transparent)", color: "var(--color-status-yellow)" }}>
                {d.high}H
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Compliance Trend Chart ───────────────────────────────────────────────────

function TrendChart({ trends }: { trends: TrendPoint[] }) {
  const chartData = trends.map(t => ({
    ...t,
    label: formatDateShort(t.date),
  }));

  return (
    <div className="surface-card p-5">
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.15} />
              <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "var(--color-text-muted)", fontFamily: "var(--font-mono)" }}
            tickLine={false}
            axisLine={{ stroke: "var(--color-border-subtle)" }}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fontSize: 10, fill: "var(--color-text-muted)", fontFamily: "var(--font-mono)" }}
            tickLine={false}
            axisLine={false}
            width={32}
            tickFormatter={(v) => `${v}%`}
          />
          <Tooltip
            contentStyle={{
              background: "var(--color-bg-card)",
              border: "1px solid var(--color-border-subtle)",
              borderRadius: "10px",
              fontSize: "11px",
              color: "var(--color-text-primary)",
              padding: "8px 12px",
            }}
            labelStyle={{ color: "var(--color-text-muted)", marginBottom: 4 }}
            formatter={(value: number, name: string) => {
              const map: Record<string, string> = { score: "Score %", passed: "Passed", failed: "Failed" };
              return [name === "score" ? `${value}%` : value, map[name] ?? name];
            }}
          />
          <Line
            type="monotone" dataKey="score"
            stroke="var(--color-accent)" strokeWidth={2.5}
            dot={{ r: 3.5, fill: "var(--color-accent)", strokeWidth: 0 }}
            activeDot={{ r: 5, strokeWidth: 0 }}
          />
          <Line
            type="monotone" dataKey="passed"
            stroke="var(--color-status-green)" strokeWidth={1.5}
            dot={false} strokeDasharray="5 3"
          />
          <Line
            type="monotone" dataKey="failed"
            stroke="var(--color-status-red)" strokeWidth={1.5}
            dot={false} strokeDasharray="5 3"
          />
        </LineChart>
      </ResponsiveContainer>
      {/* Legend */}
      <div className="flex justify-center gap-6 mt-3 pt-3" style={{ borderTop: "1px solid var(--color-border-subtle)" }}>
        {[
          { label: "Score %", color: "var(--color-accent)", solid: true },
          { label: "Passed", color: "var(--color-status-green)", solid: false },
          { label: "Failed", color: "var(--color-status-red)", solid: false },
        ].map(({ label, color, solid }) => (
          <div key={label} className="flex items-center gap-1.5" style={{ color }}>
            <svg width="20" height="8">
              {solid
                ? <line x1="0" y1="4" x2="20" y2="4" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
                : <line x1="0" y1="4" x2="20" y2="4" stroke={color} strokeWidth="1.5" strokeDasharray="5 3" />
              }
            </svg>
            <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Scan History Row ─────────────────────────────────────────────────────────

function ScanRow({ scan, isLast }: { scan: Scan; isLast: boolean }) {
  const pct = scan.total_checks > 0
    ? Math.round((scan.passed_checks / scan.total_checks) * 100) : 0;
  const dotColor = scan.status === "completed"
    ? "var(--color-status-green)"
    : scan.status === "failed"
    ? "var(--color-status-red)"
    : "var(--color-status-yellow)";

  return (
    <Link href={`/scans/${scan.id}`}>
      <div
        className="flex items-center gap-4 px-5 py-3.5 cursor-pointer transition-colors"
        style={{
          borderBottom: !isLast ? "1px solid var(--color-border-subtle)" : "none",
          background: "transparent",
        }}
        onMouseEnter={e => (e.currentTarget.style.background = "var(--color-bg-card-hover)")}
        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
        data-testid={`scan-row-${scan.id}`}
      >
        {/* Status dot */}
        <div
          className={`w-2 h-2 rounded-full flex-shrink-0 ${scan.status === "running" ? "animate-pulse" : ""}`}
          style={{ background: dotColor }}
        />

        {/* Account info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-medium mono" style={{ color: "var(--color-text-primary)" }}>
              {scan.account_alias ?? scan.account_id}
            </span>
            {scan.account_alias && (
              <span className="text-xs mono" style={{ color: "var(--color-text-muted)" }}>{scan.account_id}</span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <Clock size={10} style={{ color: "var(--color-text-muted)" }} />
            <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>
              {formatDate(scan.started_at)}
            </span>
            <span className="tag-badge" style={{ fontSize: 9 }}>{scan.region}</span>
          </div>
        </div>

        {/* Stats */}
        {scan.status === "completed" && (
          <div className="flex items-center gap-4 text-xs flex-shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="tabular font-medium" style={{ color: "var(--color-status-green)" }}>
                {scan.passed_checks}
              </span>
              <span style={{ color: "var(--color-text-muted)" }}>pass</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="tabular font-medium" style={{ color: "var(--color-status-red)" }}>
                {scan.failed_checks}
              </span>
              <span style={{ color: "var(--color-text-muted)" }}>fail</span>
            </div>
            {/* Mini score pill */}
            <span
              className="tabular px-2.5 py-1 rounded-full text-xs font-medium"
              style={{
                background: `color-mix(in srgb, ${scoreColor(pct)} 12%, transparent)`,
                color: scoreColor(pct),
              }}
            >
              {pct}%
            </span>
          </div>
        )}
        {scan.status === "running" && (
          <span className="tag-badge" style={{ color: "var(--color-status-yellow)", borderColor: "color-mix(in srgb, var(--color-status-yellow) 25%, transparent)" }}>
            Running…
          </span>
        )}
        {scan.status === "failed" && (
          <span className="tag-badge" style={{ color: "var(--color-status-red)", borderColor: "color-mix(in srgb, var(--color-status-red) 25%, transparent)" }}>
            Failed
          </span>
        )}

        <ChevronRight size={14} style={{ color: "var(--color-text-muted)", flexShrink: 0 }} />
      </div>
    </Link>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState({ checklist }: { checklist: ChecklistItem[] }) {
  const categories = buildCategorySummary(checklist).map(c => ({ ...c, passed: c.total }));
  return (
    <div className="py-8 px-6 max-w-5xl mx-auto w-full space-y-6">
      <div
        className="surface-card p-8 w-full flex flex-col items-start gap-6"
        style={{ borderStyle: "dashed" }}
        data-testid="empty-state"
      >
        {/* Icon cluster */}
        <div className="relative">
          <div
            className="w-20 h-20 rounded-2xl flex items-center justify-center"
            style={{ background: "var(--color-accent-dim)" }}
          >
            <ShieldCheck size={36} style={{ color: "var(--color-accent)" }} />
          </div>
          <div
            className="absolute -top-2 -right-2 w-7 h-7 rounded-lg flex items-center justify-center"
            style={{ background: "color-mix(in srgb, var(--color-status-green) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--color-status-green) 20%, transparent)" }}
          >
            <Activity size={13} style={{ color: "var(--color-status-green)" }} />
          </div>
        </div>

        <div className="text-left">
          <h2 className="font-display text-xl" style={{ color: "var(--color-text-primary)" }}>
            Welcome to AuditPilot
          </h2>
          <p className="text-sm mt-2 leading-relaxed" style={{ color: "var(--color-text-muted)", maxWidth: 700 }}>
            Continuously monitor your AWS environment for security misconfigurations, compliance violations,
            and infrastructure risks — across IAM, S3, CloudTrail, and more.
          </p>
        </div>

        <div className="w-full surface-card p-4" style={{ background: "var(--color-bg-soft)" }}>
          <p className="panel-label mb-3">Quick Start</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <a
              href="https://docs.aws.amazon.com/IAM/latest/UserGuide/id_users_create.html"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
              style={{ background: "var(--color-bg-card)", color: "var(--color-text-secondary)" }}
            >
              <CircleDot size={12} /> 1. Create IAM read-only user
            </a>
            <a
              href="#/checklist"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
              style={{ background: "var(--color-bg-card)", color: "var(--color-text-secondary)" }}
            >
              <Link2 size={12} /> 2. Copy policy/checklist
            </a>
            <a
              href="#/scan"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
              style={{ background: "var(--color-bg-card)", color: "var(--color-text-secondary)" }}
            >
              <ScanLine size={12} /> 3. Run your first scan
            </a>
          </div>
        </div>

        <div className="w-full">
          <p className="panel-label mb-3">What gets scanned</p>
          <CategoryGrid categories={categories} />
        </div>

        <div className="w-full">
          <p className="panel-label mb-3">How it works</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { icon: Link2, title: "Connect", desc: "Add your AWS credentials safely." },
              { icon: ScanLine, title: "Scan", desc: "Run 9-category checks in under a minute." },
              { icon: Shield, title: "Fix", desc: "Follow guided remediations by severity." },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="surface-card p-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "var(--color-accent-dim)" }}>
                  <Icon size={14} style={{ color: "var(--color-accent)" }} />
                </div>
                <div>
                  <p className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>{title}</p>
                  <p className="text-xs mt-1" style={{ color: "var(--color-text-muted)" }}>{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="w-full flex justify-start">
          <Link href="/scan">
            <Button size="lg" className="gap-2 mt-1" data-testid="btn-first-scan">
              <ScanLine size={16} /> Run First Scan
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

// ─── Skeleton Loaders ─────────────────────────────────────────────────────────

function DashboardSkeleton() {
  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-8">
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48 rounded-lg" />
          <Skeleton className="h-4 w-64 rounded-lg" />
        </div>
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
      <Skeleton className="h-52 rounded-2xl" />
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export default function Dashboard() {
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const { data: scans, isLoading: scansLoading } = useQuery<Scan[]>({
    queryKey: ["/api/scans"],
    queryFn: () => apiRequest("/api/scans"),
    refetchInterval: 5000,
  });

  const { data: checklist } = useQuery<ChecklistItem[]>({
    queryKey: ["/api/checklist"],
    queryFn: () => apiRequest("/api/checklist"),
  });

  const { data: trends } = useQuery<TrendPoint[]>({
    queryKey: ["/api/trends"],
    queryFn: () => apiRequest("/api/trends"),
  });

  const completedScans = useMemo(
    () => (scans ?? []).filter(s => s.status === "completed"),
    [scans]
  );
  const accountOptions = useMemo(
    () => Array.from(new Set(completedScans.map(s => s.account_id))),
    [completedScans]
  );

  useEffect(() => {
    if (!selectedAccountId && accountOptions.length > 0) {
      setSelectedAccountId(accountOptions[0]);
    }
  }, [accountOptions, selectedAccountId]);

  const selectedAccountCompletedScans = completedScans.filter(s => s.account_id === selectedAccountId);
  const latestCompletedScan = selectedAccountCompletedScans[0] ?? completedScans[0];

  const { data: latestResults } = useQuery<EnrichedResult[]>({
    queryKey: ["/api/scans", latestCompletedScan?.id, "results"],
    queryFn: () => apiRequest(`/api/scans/${latestCompletedScan!.id}/results`),
    enabled: !!latestCompletedScan,
  });

  // ── Derived values ──────────────────────────────────────────────────────────
  const lastScan = scans?.[0];
  const hasScans = (scans?.length ?? 0) > 0;
  const pct = latestCompletedScan
    ? latestCompletedScan.total_checks > 0
      ? Math.round((latestCompletedScan.passed_checks / latestCompletedScan.total_checks) * 100)
      : 0
    : 0;
  const categories = Array.from(new Set(checklist?.map(c => c.category) ?? [])).sort();
  const enabledChecks = checklist?.filter(c => c.enabled).length ?? 0;
  const selectedTrends = (trends ?? []).filter(t => !selectedAccountId || t.accountId === selectedAccountId);
  const categorySummary = buildCategorySummary(checklist ?? [], latestResults);
  const selectedAccountAlias = latestCompletedScan?.account_alias ?? selectedAccountId;
  const unreadNotifications =
    (latestResults?.filter(r => r.status === "FAIL" && (r.checklistItem?.severity === "CRITICAL" || r.checklistItem?.severity === "HIGH")).length ?? 0);

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (scansLoading) return <DashboardSkeleton />;

  // ── Empty state ─────────────────────────────────────────────────────────────
  if (!hasScans) return <EmptyState checklist={checklist ?? []} />;

  // ── Running scan notice ─────────────────────────────────────────────────────
  const isRunning = lastScan?.status === "running";

  return (
    <main className="p-6 md:p-8 max-w-5xl mx-auto overflow-y-auto animate-fade-in">

      {/* ── Page Header ────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between mb-8 gap-4">
        <div>
          <h1
            className="font-display text-xl"
            style={{ color: "var(--color-text-primary)" }}
          >
            Compliance Dashboard
          </h1>
          <p className="text-xs mt-1.5" style={{ color: "var(--color-text-muted)" }}>
            {enabledChecks} active checks · {categories.length} service categories
            {latestCompletedScan && (
              <> · Last scan {formatDate(latestCompletedScan.completed_at)}</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="relative w-9 h-9 rounded-lg border flex items-center justify-center"
            style={{ borderColor: "var(--color-border-subtle)", color: "var(--color-text-secondary)" }}
            aria-label="Notifications"
            data-testid="btn-notifications"
          >
            <Bell size={14} />
            {unreadNotifications > 0 && (
              <span
                className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[9px] flex items-center justify-center mono"
                style={{ background: "var(--color-status-red)", color: "white" }}
              >
                {Math.min(unreadNotifications, 9)}
              </span>
            )}
          </button>
          <Link href="/scan">
            <Button size="sm" className="gap-2" data-testid="btn-new-scan">
              <ScanLine size={14} /> Scan again
            </Button>
          </Link>
        </div>
      </div>

      {accountOptions.length > 1 && (
        <div className="surface-card p-4 mb-6 flex items-center gap-3 flex-wrap">
          <span className="panel-label">Account</span>
          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="surface-input max-w-[280px] h-9 py-1.5 text-xs"
            data-testid="account-switcher"
          >
            {accountOptions.map((accountId) => {
              const scan = completedScans.find(s => s.account_id === accountId);
              return (
                <option key={accountId} value={accountId}>
                  {(scan?.account_alias ?? accountId)} ({accountId})
                </option>
              );
            })}
          </select>
        </div>
      )}

      {latestCompletedScan && (
        <div className="surface-card p-4 mb-6 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <p className="panel-label">Latest scan</p>
            <p className="text-sm mt-1" style={{ color: "var(--color-text-primary)" }}>
              {selectedAccountAlias} · {formatRelativeTime(latestCompletedScan.completed_at)}
            </p>
          </div>
          <Link href="/scan">
            <Button size="sm" className="gap-2" data-testid="btn-scan-again-inline">
              <ScanLine size={14} /> Scan again
            </Button>
          </Link>
        </div>
      )}

      {/* ── Running scan banner ─────────────────────────────────────────────── */}
      {isRunning && (
        <div
          className="surface-card mb-6 px-5 py-4 flex items-center gap-3"
          style={{ borderColor: "color-mix(in srgb, var(--color-status-yellow) 30%, var(--color-border-subtle))" }}
        >
          <div
            className="w-2.5 h-2.5 rounded-full animate-pulse flex-shrink-0"
            style={{ background: "var(--color-status-yellow)" }}
          />
          <span className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
            Scan in progress for{" "}
            <span className="mono" style={{ color: "var(--color-text-primary)" }}>
              {lastScan?.account_alias ?? lastScan?.account_id}
            </span>
            …
          </span>
          <div
            className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs"
            style={{
              background: "color-mix(in srgb, var(--color-status-yellow) 10%, transparent)",
              color: "var(--color-status-yellow)",
            }}
          >
            <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "var(--color-status-yellow)" }} />
            Live
          </div>
        </div>
      )}

      {/* ── Score + Stat Cards ──────────────────────────────────────────────── */}
      {latestCompletedScan && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          {/* Score Ring Card */}
          <div
            className="surface-card p-5 flex flex-col items-center justify-center gap-3 md:col-span-1"
            data-testid="score-ring-card"
          >
            <ScoreRing pct={pct} />
            <div className="flex items-center gap-2 flex-wrap justify-center">
              {selectedTrends && selectedTrends.length >= 2
                ? <TrendBadge trends={selectedTrends} />
                : <span className="panel-label">Security Score</span>
              }
            </div>
          </div>

          {/* Stat cards */}
          <StatCard
            icon={CheckCircle2}
            label="Passed"
            value={latestCompletedScan.passed_checks}
            color="var(--color-status-green)"
            sublabel={`of ${latestCompletedScan.total_checks} total`}
          />
          <StatCard
            icon={XCircle}
            label="Failed"
            value={latestCompletedScan.failed_checks}
            color="var(--color-status-red)"
            sublabel="need remediation"
          />
          <StatCard
            icon={AlertTriangle}
            label="Errors"
            value={latestCompletedScan.error_checks}
            color="var(--color-status-yellow)"
            sublabel="check connectivity"
          />
        </div>
      )}

      {/* View results shortcut */}
      {latestCompletedScan && (
        <div className="flex items-center justify-between mb-8">
          <div className="eyebrow">
            Latest scan · <span className="mono normal-case" style={{ letterSpacing: 0 }}>{latestCompletedScan.account_alias ?? latestCompletedScan.account_id}</span>
          </div>
          <Link href={`/scans/${latestCompletedScan.id}`}>
            <Button variant="outline" size="sm" className="gap-1 text-xs h-7" data-testid="btn-view-results">
              Full Results <ChevronRight size={12} />
            </Button>
          </Link>
        </div>
      )}

      {latestCompletedScan && (
        <div className="mb-8">
          <div className="eyebrow mb-4">
            <BarChart2 size={11} /> Score Breakdown by Category
          </div>
          <CategoryDonut categories={categorySummary} />
        </div>
      )}

      {/* ── Two-column: Critical Issues + Risk by Service ───────────────────── */}
      {latestCompletedScan && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          {/* Critical Issues */}
          <div>
            <div className="eyebrow mb-4" style={{ color: "var(--color-text-secondary)" }}>
              <Flame size={11} style={{ color: "var(--color-status-red)" }} /> Fix these 3 things first
            </div>
            {latestResults ? (
              <CriticalIssues results={latestResults} />
            ) : (
              <div className="surface-card p-5 space-y-3">
                <Skeleton className="h-14 rounded-lg" />
                <Skeleton className="h-14 rounded-lg" />
                <Skeleton className="h-14 rounded-lg" />
              </div>
            )}
          </div>

          {/* Risk by Service */}
          <div>
            <div className="eyebrow mb-4">
              <BarChart2 size={11} /> Risk by Service
            </div>
            {latestResults && checklist ? (
              <RiskByService results={latestResults} checklist={checklist} />
            ) : (
              <Skeleton className="h-48 rounded-2xl" />
            )}
          </div>
        </div>
      )}

      {latestCompletedScan && (
        <div className="mb-8">
          <div className="eyebrow mb-4">
            <Shield size={11} /> Compliance Frameworks
          </div>
          <ComplianceFrameworks
            passedChecks={latestCompletedScan.passed_checks}
            totalChecks={latestCompletedScan.total_checks}
          />
        </div>
      )}

      {/* ── Compliance Trend Chart ──────────────────────────────────────────── */}
      {selectedTrends && selectedTrends.length >= 2 && (
        <div className="mb-8">
          <div className="eyebrow mb-4">
            <TrendingUp size={11} /> Compliance Trend
          </div>
          <TrendChart trends={selectedTrends} />
        </div>
      )}

      {/* ── Scan History ────────────────────────────────────────────────────── */}
      {hasScans && (
        <div>
          <div className="eyebrow mb-4">
            <Clock size={11} /> Scan History
          </div>
          <div className="surface-card overflow-hidden">
            {scans!.map((scan, i) => (
              <ScanRow key={scan.id} scan={scan} isLast={i === scans!.length - 1} />
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
