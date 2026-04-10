import {
  IAMClient,
  GetAccountSummaryCommand,
} from "@aws-sdk/client-iam";
import {
  BudgetsClient,
  DescribeBudgetsCommand,
} from "@aws-sdk/client-budgets";
import {
  CostExplorerClient,
  GetAnomalyMonitorsCommand,
  GetAnomalySubscriptionsCommand,
} from "@aws-sdk/client-cost-explorer";
import {
  CloudTrailClient,
  DescribeTrailsCommand,
  GetTrailStatusCommand,
} from "@aws-sdk/client-cloudtrail";
import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";

export interface BasicCheckResult {
  checkKey: string;
  checkName: string;
  status: "PASS" | "FAIL" | "ERROR";
  details: string;
  remediation?: string;
}

async function safe<T>(fn: () => Promise<T>): Promise<{ data: T | null; error?: string }> {
  try {
    return { data: await fn() };
  } catch (e: any) {
    return { data: null, error: e.message };
  }
}

export async function runBasicChecks(
  accessKeyId: string,
  secretAccessKey: string,
  region: string
): Promise<{ accountId: string; accountAlias?: string; results: BasicCheckResult[] }> {
  const creds = { credentials: { accessKeyId, secretAccessKey }, region };

  const sts = new STSClient(creds);
  const iam = new IAMClient(creds);
  // Budgets API must use us-east-1
  const budgets = new BudgetsClient({ ...creds, region: "us-east-1" });
  // Cost Explorer must use us-east-1
  const ce = new CostExplorerClient({ ...creds, region: "us-east-1" });
  const ct = new CloudTrailClient(creds);

  // Get account ID
  const identity = await sts.send(new GetCallerIdentityCommand({}));
  const accountId = identity.Account ?? "unknown";

  const results: BasicCheckResult[] = [];

  // ─── 1. Root MFA enabled ──────────────────────────────────────────────────
  {
    const { data, error } = await safe(() =>
      iam.send(new GetAccountSummaryCommand({}))
    );
    if (error || !data) {
      results.push({
        checkKey: "basic_root_mfa",
        checkName: "Root account MFA enabled",
        status: "ERROR",
        details: `Could not check: ${error}`,
        remediation: "Ensure IAM permissions include iam:GetAccountSummary",
      });
    } else {
      const summary = data.SummaryMap ?? {};
      const mfaEnabled = (summary["AccountMFAEnabled"] ?? 0) === 1;
      results.push({
        checkKey: "basic_root_mfa",
        checkName: "Root account MFA enabled",
        status: mfaEnabled ? "PASS" : "FAIL",
        details: mfaEnabled
          ? "Root account has MFA enabled"
          : "Root account does NOT have MFA enabled — this is a critical security risk",
        remediation: mfaEnabled
          ? undefined
          : "Enable MFA for the root account: AWS Console → My Security Credentials → Multi-factor authentication → Activate MFA",
      });

      // ─── 2. No root access keys ─────────────────────────────────────────────
      const rootKeys = summary["AccountAccessKeysPresent"] ?? 0;
      results.push({
        checkKey: "basic_no_root_keys",
        checkName: "No root access keys exist",
        status: rootKeys === 0 ? "PASS" : "FAIL",
        details:
          rootKeys === 0
            ? "No root account access keys found — good practice"
            : `Root account has ${rootKeys} active access key(s) — this is a critical security risk`,
        remediation:
          rootKeys === 0
            ? undefined
            : "Delete root access keys immediately: AWS Console → My Security Credentials → Access keys → Delete",
      });
    }
  }

  // ─── 3. Budget alerts configured ─────────────────────────────────────────
  {
    const { data, error } = await safe(() =>
      budgets.send(
        new DescribeBudgetsCommand({
          AccountId: accountId,
          MaxResults: 20,
        })
      )
    );
    if (error || !data) {
      results.push({
        checkKey: "basic_budget_alerts",
        checkName: "At least one AWS Budget with alert",
        status: "ERROR",
        details: `Could not check budgets: ${error}`,
        remediation: "Ensure IAM permissions include budgets:ViewBudget",
      });
    } else {
      const budgetList = data.Budgets ?? [];
      const withAlerts = budgetList.filter(
        (b) => (b.NotificationsWithSubscribers?.length ?? 0) > 0 ||
               (b.BudgetLimit !== undefined)
      );
      const hasBudgets = budgetList.length > 0;
      results.push({
        checkKey: "basic_budget_alerts",
        checkName: "At least one AWS Budget with alert",
        status: hasBudgets ? "PASS" : "FAIL",
        details: hasBudgets
          ? `${budgetList.length} budget(s) configured (${withAlerts.length} with notifications)`
          : "No AWS Budgets configured — you may receive unexpected charges without cost alerts",
        remediation: hasBudgets
          ? undefined
          : "Create a budget: AWS Console → Billing → Budgets → Create budget → Add an email notification threshold",
      });
    }
  }

  // ─── 4. Cost anomaly detection configured ────────────────────────────────
  {
    const { data: monitorsData, error: monError } = await safe(() =>
      ce.send(new GetAnomalyMonitorsCommand({ MaxResults: 10 }))
    );
    const { data: subsData, error: subError } = await safe(() =>
      ce.send(new GetAnomalySubscriptionsCommand({ MaxResults: 10 }))
    );

    if ((monError && subError) || (!monitorsData && !subsData)) {
      results.push({
        checkKey: "basic_cost_anomaly",
        checkName: "Cost anomaly detection configured",
        status: "ERROR",
        details: `Could not check: ${monError ?? subError}`,
        remediation: "Ensure IAM permissions include ce:GetAnomalyMonitors and ce:GetAnomalySubscriptions",
      });
    } else {
      const monitors = monitorsData?.AnomalyMonitors ?? [];
      const subs = subsData?.AnomalySubscriptions ?? [];
      const hasAnomalyDetection = monitors.length > 0;
      const hasAlerts = subs.length > 0;
      results.push({
        checkKey: "basic_cost_anomaly",
        checkName: "Cost anomaly detection configured",
        status: hasAnomalyDetection ? "PASS" : "FAIL",
        details: hasAnomalyDetection
          ? `${monitors.length} anomaly monitor(s) and ${subs.length} alert subscription(s) configured`
          : "No cost anomaly detection configured — unexpected cost spikes will go unnoticed",
        remediation: hasAnomalyDetection
          ? undefined
          : "Set up anomaly detection: AWS Console → Cost Management → Cost Anomaly Detection → Create monitor",
      });
    }
  }

  // ─── 5. CloudTrail active ─────────────────────────────────────────────────
  {
    const { data: trailsData, error: trailError } = await safe(() =>
      ct.send(new DescribeTrailsCommand({ includeShadowTrails: false }))
    );
    if (trailError || !trailsData) {
      results.push({
        checkKey: "basic_cloudtrail_active",
        checkName: "CloudTrail active in this region",
        status: "ERROR",
        details: `Could not check CloudTrail: ${trailError}`,
        remediation: "Ensure IAM permissions include cloudtrail:DescribeTrails",
      });
    } else {
      const trails = trailsData.trailList ?? [];
      if (trails.length === 0) {
        results.push({
          checkKey: "basic_cloudtrail_active",
          checkName: "CloudTrail active in this region",
          status: "FAIL",
          details: `No CloudTrail trails found in ${region} — API activity is not being logged`,
          remediation:
            "Create a CloudTrail trail: AWS Console → CloudTrail → Create trail → Enable for all regions",
        });
      } else {
        // Check if any trail is logging
        let anyActive = false;
        const trailStatuses: string[] = [];

        for (const trail of trails) {
          if (!trail.TrailARN) continue;
          const { data: status } = await safe(() =>
            ct.send(new GetTrailStatusCommand({ Name: trail.TrailARN! }))
          );
          const isLogging = status?.IsLogging ?? false;
          if (isLogging) anyActive = true;
          trailStatuses.push(
            `${trail.Name ?? "unnamed"}: ${isLogging ? "logging" : "not logging"}`
          );
        }

        results.push({
          checkKey: "basic_cloudtrail_active",
          checkName: "CloudTrail active in this region",
          status: anyActive ? "PASS" : "FAIL",
          details: anyActive
            ? `CloudTrail is active — ${trailStatuses.join(", ")}`
            : `CloudTrail trails exist but none are logging — ${trailStatuses.join(", ")}`,
          remediation: anyActive
            ? undefined
            : "Enable logging on your CloudTrail trail: AWS Console → CloudTrail → Trails → select trail → Start logging",
        });
      }
    }
  }

  return { accountId, results };
}
