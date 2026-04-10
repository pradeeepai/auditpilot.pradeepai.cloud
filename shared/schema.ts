import { z } from "zod";

// ─── Checklist Items ──────────────────────────────────────────────────────────
export interface ChecklistItem {
  id: number;
  category: string;
  title: string;
  description: string;
  severity: string;
  check_key: string;
  enabled: boolean;
  remediation_url: string | null;
  sort_order: number;
}

export const insertChecklistItemSchema = z.object({
  category: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  severity: z.string().min(1),
  check_key: z.string().min(1),
  enabled: z.boolean().default(true),
  remediation_url: z.string().nullable().optional(),
  sort_order: z.number().default(0),
});
export type InsertChecklistItem = z.infer<typeof insertChecklistItemSchema>;

// ─── Scans ────────────────────────────────────────────────────────────────────
export interface Scan {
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

export const insertScanSchema = z.object({
  account_id: z.string().min(1),
  account_alias: z.string().nullable().optional(),
  region: z.string().default("us-east-1"),
  status: z.string().default("running"),
  started_at: z.string().optional(),
  completed_at: z.string().nullable().optional(),
  total_checks: z.number().default(0),
  passed_checks: z.number().default(0),
  failed_checks: z.number().default(0),
  error_checks: z.number().default(0),
  error_message: z.string().nullable().optional(),
});
export type InsertScan = z.infer<typeof insertScanSchema>;

// ─── Check Results ────────────────────────────────────────────────────────────
export interface CheckResult {
  id: number;
  scan_id: number;
  check_key: string;
  status: string;
  details: string | null;
  remediation: string | null;
}

export const insertCheckResultSchema = z.object({
  scan_id: z.number(),
  check_key: z.string().min(1),
  status: z.string().min(1),
  details: z.string().nullable().optional(),
  remediation: z.string().nullable().optional(),
});
export type InsertCheckResult = z.infer<typeof insertCheckResultSchema>;

// ─── Basic Check Runs ─────────────────────────────────────────────────────────
export interface BasicCheckRun {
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

export const insertBasicCheckRunSchema = z.object({
  account_id: z.string().min(1),
  account_alias: z.string().nullable().optional(),
  region: z.string().default("us-east-1"),
  status: z.string().default("running"),
  started_at: z.string().optional(),
  completed_at: z.string().nullable().optional(),
  total_checks: z.number().default(0),
  passed_checks: z.number().default(0),
  failed_checks: z.number().default(0),
  error_checks: z.number().default(0),
  error_message: z.string().nullable().optional(),
});
export type InsertBasicCheckRun = z.infer<typeof insertBasicCheckRunSchema>;

// ─── Basic Check Results ──────────────────────────────────────────────────────
export interface BasicCheckResult {
  id: number;
  run_id: number;
  check_key: string;
  check_name: string;
  status: string;
  details: string | null;
  remediation: string | null;
}

export const insertBasicCheckResultSchema = z.object({
  run_id: z.number(),
  check_key: z.string().min(1),
  check_name: z.string().min(1),
  status: z.string().min(1),
  details: z.string().nullable().optional(),
  remediation: z.string().nullable().optional(),
});
export type InsertBasicCheckResult = z.infer<typeof insertBasicCheckResultSchema>;
