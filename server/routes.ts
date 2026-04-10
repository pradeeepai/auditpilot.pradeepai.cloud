import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { runChecks } from "./awsScanner";
import { runBasicChecks } from "./basicChecksScanner";
import { z } from "zod";
import { insertChecklistItemSchema } from "@shared/schema";

// Lazy-load checklist meta to avoid circular deps
let _checklistMeta: Record<string, any> | null = null;
async function getChecklistMeta() {
  if (!_checklistMeta) {
    const mod = await import("./checklistMeta");
    _checklistMeta = mod.checklistMeta;
  }
  return _checklistMeta!;
}

export async function registerRoutes(httpServer: Server, app: Express) {
  // ─── Checklist ────────────────────────────────────────────────────────────
  app.get("/api/checklist", async (_req, res) => {
    try {
      res.json(await storage.getChecklistItems());
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/checklist", async (req, res) => {
    const parsed = insertChecklistItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    }
    try {
      const item = await storage.createChecklistItem(parsed.data);
      res.status(201).json(item);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  app.patch("/api/checklist/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const parsed = insertChecklistItemSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    }
    try {
      const item = await storage.updateChecklistItem(id, parsed.data);
      if (!item) return res.status(404).json({ error: "Not found" });
      res.json(item);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/checklist/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const ok = await storage.deleteChecklistItem(id);
      if (!ok) return res.status(404).json({ error: "Not found" });
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch("/api/checklist/:id/toggle", async (req, res) => {
    const id = parseInt(req.params.id);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    try {
      const item = await storage.toggleChecklistItem(id, enabled);
      if (!item) return res.status(404).json({ error: "Not found" });
      res.json(item);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Scans ────────────────────────────────────────────────────────────────
  app.get("/api/scans", async (_req, res) => {
    try {
      res.json(await storage.getScans());
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/scans/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const scan = await storage.getScan(id);
      if (!scan) return res.status(404).json({ error: "Not found" });
      res.json(scan);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/scans/:id/results", async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const scan = await storage.getScan(id);
      if (!scan) return res.status(404).json({ error: "Not found" });
      const results = await storage.getCheckResults(id);
      const checklist = await storage.getChecklistItems();
      const enriched = results.map((r) => ({
        ...r,
        details: r.details ? JSON.parse(r.details) : {},
        checklistItem: checklist.find((c) => c.check_key === r.check_key),
      }));
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Checklist meta (enriched data) ────────────────────────────────────
  app.get("/api/checklist-meta/:checkKey", async (req, res) => {
    try {
      const meta = await getChecklistMeta();
      const item = meta[req.params.checkKey];
      if (!item) return res.status(404).json({ error: "No metadata for this check" });
      res.json(item);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/checklist-meta", async (_req, res) => {
    try {
      const meta = await getChecklistMeta();
      res.json(meta);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Export scan results (CSV/JSON) ────────────────────────────────────────
  app.get("/api/scans/:id/export", async (req, res) => {
    const id = parseInt(req.params.id);
    const format = (req.query.format as string) ?? "csv";
    try {
      const scan = await storage.getScan(id);
      if (!scan) return res.status(404).json({ error: "Not found" });
      const results = await storage.getCheckResults(id);
      const checklist = await storage.getChecklistItems();
      const enriched = results.map((r) => {
        const item = checklist.find((c) => c.check_key === r.check_key);
        return {
          check_key: r.check_key,
          title: item?.title ?? r.check_key,
          category: item?.category ?? "Unknown",
          severity: item?.severity ?? "MEDIUM",
          status: r.status,
          details: r.details ? JSON.parse(r.details)?.message ?? "" : "",
          remediation: r.remediation ?? "",
        };
      });

      if (format === "json") {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Content-Disposition", `attachment; filename="auditpilot-scan-${id}.json"`);
        return res.json({ scan, results: enriched });
      }

      // CSV
      const header = "Check Key,Title,Category,Severity,Status,Details,Remediation";
      const rows = enriched.map(r =>
        [r.check_key, r.title, r.category, r.severity, r.status, r.details, r.remediation]
          .map(v => `"${String(v).replace(/"/g, '""')}"`) .join(",")
      );
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="auditpilot-scan-${id}.csv"`);
      res.send([header, ...rows].join("\n"));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Export basic check results ────────────────────────────────────────────
  app.get("/api/basic-checks/:id/export", async (req, res) => {
    const id = parseInt(req.params.id);
    const format = (req.query.format as string) ?? "csv";
    try {
      const run = await storage.getBasicCheckRun(id);
      if (!run) return res.status(404).json({ error: "Not found" });
      const results = await storage.getBasicCheckResults(id);

      if (format === "json") {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Content-Disposition", `attachment; filename="auditpilot-basic-${id}.json"`);
        return res.json({ run, results });
      }

      const header = "Check Key,Check Name,Status,Details,Remediation";
      const rows = results.map(r =>
        [r.check_key, r.check_name, r.status, r.details ?? "", r.remediation ?? ""]
          .map(v => `"${String(v).replace(/"/g, '""')}"`) .join(",")
      );
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="auditpilot-basic-${id}.csv"`);
      res.send([header, ...rows].join("\n"));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Scan diff endpoint ────────────────────────────────────────────────────
  app.get("/api/scans/:id/diff", async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const scan = await storage.getScan(id);
      if (!scan) return res.status(404).json({ error: "Not found" });

      // Find the previous completed scan for the same account
      const allScans = await storage.getScans();
      const prevScan = allScans.find(
        (s) => s.id < id && s.account_id === scan.account_id && s.status === "completed"
      );
      if (!prevScan) {
        return res.json({ hasPrevious: false, message: "No previous scan found for comparison" });
      }

      const currentResults = await storage.getCheckResults(id);
      const prevResults = await storage.getCheckResults(prevScan.id);
      const checklist = await storage.getChecklistItems();

      const prevMap = new Map(prevResults.map((r) => [r.check_key, r.status]));
      const currMap = new Map(currentResults.map((r) => [r.check_key, r.status]));

      const newFailures: { check_key: string; title: string; severity: string }[] = [];
      const resolved: { check_key: string; title: string; severity: string }[] = [];
      const regressions: { check_key: string; title: string; from: string; to: string }[] = [];

      for (const [key, status] of currMap) {
        const prev = prevMap.get(key);
        const item = checklist.find((c) => c.check_key === key);
        if (!prev && status === "FAIL") {
          newFailures.push({ check_key: key, title: item?.title ?? key, severity: item?.severity ?? "MEDIUM" });
        } else if (prev === "PASS" && status === "FAIL") {
          regressions.push({ check_key: key, title: item?.title ?? key, from: prev, to: status });
        } else if (prev === "FAIL" && status === "PASS") {
          resolved.push({ check_key: key, title: item?.title ?? key, severity: item?.severity ?? "MEDIUM" });
        }
      }

      res.json({
        hasPrevious: true,
        previousScanId: prevScan.id,
        previousDate: prevScan.completed_at,
        summary: {
          newFailures: newFailures.length,
          resolved: resolved.length,
          regressions: regressions.length,
          prevPassed: prevScan.passed_checks,
          prevFailed: prevScan.failed_checks,
          currPassed: scan.passed_checks,
          currFailed: scan.failed_checks,
        },
        newFailures,
        resolved,
        regressions,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Scan trends endpoint ──────────────────────────────────────────────────
  app.get("/api/trends", async (_req, res) => {
    try {
      const scans = await storage.getScans();
      const completed = scans
        .filter((s) => s.status === "completed")
        .slice(0, 20)
        .reverse();
      const trends = completed.map((s) => ({
        scanId: s.id,
        accountId: s.account_id,
        date: s.completed_at,
        passed: s.passed_checks,
        failed: s.failed_checks,
        errors: s.error_checks,
        total: s.total_checks,
        score: s.total_checks > 0 ? Math.round((s.passed_checks / s.total_checks) * 100) : 0,
      }));
      res.json(trends);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Run Compliance Scan ──────────────────────────────────────────────────
  app.post("/api/scans/run", async (req, res) => {
    const schema = z.object({
      accessKeyId: z.string().min(1),
      secretAccessKey: z.string().min(1),
      region: z.string().default("us-east-1"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid credentials" });

    const { accessKeyId, secretAccessKey, region } = parsed.data;

    try {
      const checklist = await storage.getChecklistItems();
      const enabledKeys = checklist.filter((c) => c.enabled).map((c) => c.check_key);

      const scan = await storage.createScan({
        account_id: "pending",
        region,
        status: "running",
        started_at: new Date().toISOString(),
        total_checks: enabledKeys.length,
      });

      res.json({ scanId: scan.id, status: "running" });

      // Run checks in background
      (async () => {
        try {
          const { accountId, accountAlias, results } = await runChecks(
            accessKeyId,
            secretAccessKey,
            region,
            enabledKeys
          );

          const passed = results.filter((r) => r.status === "PASS").length;
          const failed = results.filter((r) => r.status === "FAIL").length;
          const errored = results.filter((r) => r.status === "ERROR").length;

          await storage.bulkCreateCheckResults(
            results.map((r) => ({
              scan_id: scan.id,
              check_key: r.checkKey,
              status: r.status,
              details: JSON.stringify({ message: r.details }),
              remediation: r.remediation ?? null,
            }))
          );

          await storage.updateScan(scan.id, {
            account_id: accountId,
            account_alias: accountAlias ?? null,
            status: "completed",
            completed_at: new Date().toISOString(),
            total_checks: results.length,
            passed_checks: passed,
            failed_checks: failed,
            error_checks: errored,
          });
        } catch (err: any) {
          await storage.updateScan(scan.id, {
            status: "failed",
            completed_at: new Date().toISOString(),
            error_message: err.message,
          });
        }
      })();
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Basic Check Runs ─────────────────────────────────────────────────────
  app.get("/api/basic-checks", async (_req, res) => {
    try {
      res.json(await storage.getBasicCheckRuns());
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/basic-checks/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const run = await storage.getBasicCheckRun(id);
      if (!run) return res.status(404).json({ error: "Not found" });
      res.json(run);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/basic-checks/:id/results", async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const run = await storage.getBasicCheckRun(id);
      if (!run) return res.status(404).json({ error: "Not found" });
      const results = await storage.getBasicCheckResults(id);
      res.json(results);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Run Basic Checks ─────────────────────────────────────────────────────
  app.post("/api/basic-checks/run", async (req, res) => {
    const schema = z.object({
      accessKeyId: z.string().min(1),
      secretAccessKey: z.string().min(1),
      region: z.string().default("us-east-1"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid credentials" });

    const { accessKeyId, secretAccessKey, region } = parsed.data;

    try {
      const run = await storage.createBasicCheckRun({
        account_id: "pending",
        region,
        status: "running",
        started_at: new Date().toISOString(),
        total_checks: 5,
      });

      res.json({ runId: run.id, status: "running" });

      // Run basic checks in background
      (async () => {
        try {
          const { accountId, results } = await runBasicChecks(
            accessKeyId,
            secretAccessKey,
            region
          );

          const passed = results.filter((r) => r.status === "PASS").length;
          const failed = results.filter((r) => r.status === "FAIL").length;
          const errored = results.filter((r) => r.status === "ERROR").length;

          await storage.bulkCreateBasicCheckResults(
            results.map((r) => ({
              run_id: run.id,
              check_key: r.checkKey,
              check_name: r.checkName,
              status: r.status,
              details: r.details,
              remediation: r.remediation ?? null,
            }))
          );

          await storage.updateBasicCheckRun(run.id, {
            account_id: accountId,
            status: "completed",
            completed_at: new Date().toISOString(),
            total_checks: results.length,
            passed_checks: passed,
            failed_checks: failed,
            error_checks: errored,
          });
        } catch (err: any) {
          await storage.updateBasicCheckRun(run.id, {
            status: "failed",
            completed_at: new Date().toISOString(),
            error_message: err.message,
          });
        }
      })();
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });
}
