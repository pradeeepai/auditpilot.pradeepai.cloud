import { supabase } from "./supabase";
import {
  type ChecklistItem, type InsertChecklistItem,
  type Scan, type InsertScan,
  type CheckResult, type InsertCheckResult,
  type BasicCheckRun, type InsertBasicCheckRun,
  type BasicCheckResult, type InsertBasicCheckResult,
} from "@shared/schema";
import { defaultChecklist } from "./defaultChecklist";

// ─── Seed helper ─────────────────────────────────────────────────────────────
export async function seedDefaultChecklistIfEmpty() {
  const { count } = await supabase
    .from("checklist_items")
    .select("*", { count: "exact", head: true });

  if ((count ?? 0) === 0) {
    await supabase.from("checklist_items").insert(
      defaultChecklist.map((item) => ({
        category: item.category,
        title: item.title,
        description: item.description,
        severity: item.severity,
        check_key: item.checkKey,
        enabled: item.enabled,
        remediation_url: item.remediationUrl ?? null,
        sort_order: item.sortOrder,
      }))
    );
    console.log("✓ Seeded default checklist into Supabase");
  }
}

// ─── Storage interface ────────────────────────────────────────────────────────
export interface IStorage {
  // Checklist
  getChecklistItems(): Promise<ChecklistItem[]>;
  getChecklistItem(id: number): Promise<ChecklistItem | undefined>;
  createChecklistItem(item: InsertChecklistItem): Promise<ChecklistItem>;
  updateChecklistItem(id: number, item: Partial<InsertChecklistItem>): Promise<ChecklistItem | undefined>;
  deleteChecklistItem(id: number): Promise<boolean>;
  toggleChecklistItem(id: number, enabled: boolean): Promise<ChecklistItem | undefined>;

  // Scans
  getScans(): Promise<Scan[]>;
  getScan(id: number): Promise<Scan | undefined>;
  createScan(scan: InsertScan): Promise<Scan>;
  updateScan(id: number, data: Partial<InsertScan>): Promise<Scan | undefined>;

  // Check Results
  getCheckResults(scanId: number): Promise<CheckResult[]>;
  createCheckResult(result: InsertCheckResult): Promise<CheckResult>;
  bulkCreateCheckResults(results: InsertCheckResult[]): Promise<void>;

  // Basic Check Runs
  getBasicCheckRuns(): Promise<BasicCheckRun[]>;
  getBasicCheckRun(id: number): Promise<BasicCheckRun | undefined>;
  createBasicCheckRun(run: InsertBasicCheckRun): Promise<BasicCheckRun>;
  updateBasicCheckRun(id: number, data: Partial<InsertBasicCheckRun>): Promise<BasicCheckRun | undefined>;

  // Basic Check Results
  getBasicCheckResults(runId: number): Promise<BasicCheckResult[]>;
  bulkCreateBasicCheckResults(results: InsertBasicCheckResult[]): Promise<void>;
}

// ─── Supabase implementation ──────────────────────────────────────────────────
export const storage: IStorage = {
  // ── Checklist ──────────────────────────────────────────────────────────────
  async getChecklistItems() {
    const { data, error } = await supabase
      .from("checklist_items")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("category", { ascending: true });
    if (error) throw new Error(error.message);
    return data as ChecklistItem[];
  },

  async getChecklistItem(id) {
    const { data, error } = await supabase
      .from("checklist_items")
      .select("*")
      .eq("id", id)
      .single();
    if (error) return undefined;
    return data as ChecklistItem;
  },

  async createChecklistItem(item) {
    const { data, error } = await supabase
      .from("checklist_items")
      .insert({
        category: item.category,
        title: item.title,
        description: item.description,
        severity: item.severity,
        check_key: item.check_key,
        enabled: item.enabled ?? true,
        remediation_url: item.remediation_url ?? null,
        sort_order: item.sort_order ?? 0,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ChecklistItem;
  },

  async updateChecklistItem(id, item) {
    const updateData: Record<string, any> = {};
    if (item.category !== undefined) updateData.category = item.category;
    if (item.title !== undefined) updateData.title = item.title;
    if (item.description !== undefined) updateData.description = item.description;
    if (item.severity !== undefined) updateData.severity = item.severity;
    if (item.check_key !== undefined) updateData.check_key = item.check_key;
    if (item.enabled !== undefined) updateData.enabled = item.enabled;
    if (item.remediation_url !== undefined) updateData.remediation_url = item.remediation_url;
    if (item.sort_order !== undefined) updateData.sort_order = item.sort_order;

    const { data, error } = await supabase
      .from("checklist_items")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();
    if (error) return undefined;
    return data as ChecklistItem;
  },

  async deleteChecklistItem(id) {
    const { error } = await supabase
      .from("checklist_items")
      .delete()
      .eq("id", id);
    return !error;
  },

  async toggleChecklistItem(id, enabled) {
    const { data, error } = await supabase
      .from("checklist_items")
      .update({ enabled })
      .eq("id", id)
      .select()
      .single();
    if (error) return undefined;
    return data as ChecklistItem;
  },

  // ── Scans ──────────────────────────────────────────────────────────────────
  async getScans() {
    const { data, error } = await supabase
      .from("scans")
      .select("*")
      .order("started_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data as Scan[];
  },

  async getScan(id) {
    const { data, error } = await supabase
      .from("scans")
      .select("*")
      .eq("id", id)
      .single();
    if (error) return undefined;
    return data as Scan;
  },

  async createScan(scan) {
    const { data, error } = await supabase
      .from("scans")
      .insert({
        account_id: scan.account_id,
        account_alias: scan.account_alias ?? null,
        region: scan.region ?? "us-east-1",
        status: scan.status ?? "running",
        started_at: scan.started_at ?? new Date().toISOString(),
        completed_at: scan.completed_at ?? null,
        total_checks: scan.total_checks ?? 0,
        passed_checks: scan.passed_checks ?? 0,
        failed_checks: scan.failed_checks ?? 0,
        error_checks: scan.error_checks ?? 0,
        error_message: scan.error_message ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Scan;
  },

  async updateScan(id, data) {
    const updateData: Record<string, any> = {};
    if (data.account_id !== undefined) updateData.account_id = data.account_id;
    if (data.account_alias !== undefined) updateData.account_alias = data.account_alias;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.completed_at !== undefined) updateData.completed_at = data.completed_at;
    if (data.total_checks !== undefined) updateData.total_checks = data.total_checks;
    if (data.passed_checks !== undefined) updateData.passed_checks = data.passed_checks;
    if (data.failed_checks !== undefined) updateData.failed_checks = data.failed_checks;
    if (data.error_checks !== undefined) updateData.error_checks = data.error_checks;
    if (data.error_message !== undefined) updateData.error_message = data.error_message;

    const { data: updated, error } = await supabase
      .from("scans")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();
    if (error) return undefined;
    return updated as Scan;
  },

  // ── Check Results ──────────────────────────────────────────────────────────
  async getCheckResults(scanId) {
    const { data, error } = await supabase
      .from("check_results")
      .select("*")
      .eq("scan_id", scanId);
    if (error) throw new Error(error.message);
    return data as CheckResult[];
  },

  async createCheckResult(result) {
    const { data, error } = await supabase
      .from("check_results")
      .insert({
        scan_id: result.scan_id,
        check_key: result.check_key,
        status: result.status,
        details: result.details ?? null,
        remediation: result.remediation ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as CheckResult;
  },

  async bulkCreateCheckResults(results) {
    if (results.length === 0) return;
    const { error } = await supabase.from("check_results").insert(
      results.map((r) => ({
        scan_id: r.scan_id,
        check_key: r.check_key,
        status: r.status,
        details: r.details ?? null,
        remediation: r.remediation ?? null,
      }))
    );
    if (error) throw new Error(error.message);
  },

  // ── Basic Check Runs ───────────────────────────────────────────────────────
  async getBasicCheckRuns() {
    const { data, error } = await supabase
      .from("basic_check_runs")
      .select("*")
      .order("started_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data as BasicCheckRun[];
  },

  async getBasicCheckRun(id) {
    const { data, error } = await supabase
      .from("basic_check_runs")
      .select("*")
      .eq("id", id)
      .single();
    if (error) return undefined;
    return data as BasicCheckRun;
  },

  async createBasicCheckRun(run) {
    const { data, error } = await supabase
      .from("basic_check_runs")
      .insert({
        account_id: run.account_id,
        account_alias: run.account_alias ?? null,
        region: run.region ?? "us-east-1",
        status: run.status ?? "running",
        started_at: run.started_at ?? new Date().toISOString(),
        completed_at: run.completed_at ?? null,
        total_checks: run.total_checks ?? 0,
        passed_checks: run.passed_checks ?? 0,
        failed_checks: run.failed_checks ?? 0,
        error_checks: run.error_checks ?? 0,
        error_message: run.error_message ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as BasicCheckRun;
  },

  async updateBasicCheckRun(id, data) {
    const updateData: Record<string, any> = {};
    if (data.account_id !== undefined) updateData.account_id = data.account_id;
    if (data.account_alias !== undefined) updateData.account_alias = data.account_alias;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.completed_at !== undefined) updateData.completed_at = data.completed_at;
    if (data.total_checks !== undefined) updateData.total_checks = data.total_checks;
    if (data.passed_checks !== undefined) updateData.passed_checks = data.passed_checks;
    if (data.failed_checks !== undefined) updateData.failed_checks = data.failed_checks;
    if (data.error_checks !== undefined) updateData.error_checks = data.error_checks;
    if (data.error_message !== undefined) updateData.error_message = data.error_message;

    const { data: updated, error } = await supabase
      .from("basic_check_runs")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();
    if (error) return undefined;
    return updated as BasicCheckRun;
  },

  // ── Basic Check Results ────────────────────────────────────────────────────
  async getBasicCheckResults(runId) {
    const { data, error } = await supabase
      .from("basic_check_results")
      .select("*")
      .eq("run_id", runId);
    if (error) throw new Error(error.message);
    return data as BasicCheckResult[];
  },

  async bulkCreateBasicCheckResults(results) {
    if (results.length === 0) return;
    const { error } = await supabase.from("basic_check_results").insert(
      results.map((r) => ({
        run_id: r.run_id,
        check_key: r.check_key,
        check_name: r.check_name,
        status: r.status,
        details: r.details ?? null,
        remediation: r.remediation ?? null,
      }))
    );
    if (error) throw new Error(error.message);
  },
};
