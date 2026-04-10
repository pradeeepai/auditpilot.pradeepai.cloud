import { useState } from "react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Shield,
  Eye,
  EyeOff,
  ScanLine,
  Copy,
  Check,
  Key,
  Database,
  Server,
  FileText,
  Network,
  Zap,
  Activity,
  Lock,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Info,
  ArrowRight,
} from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

// ─── Constants ──────────────────────────────────────────────────────────────

const scanSchema = z.object({
  accessKeyId: z.string().min(16, "Access Key ID must be at least 16 characters").max(128),
  secretAccessKey: z.string().min(30, "Secret Access Key must be at least 30 characters"),
  region: z.string().min(1, "Select a region"),
});

type ScanFormData = z.infer<typeof scanSchema>;

const AWS_REGIONS = [
  "us-east-1", "us-east-2", "us-west-1", "us-west-2",
  "ap-south-1", "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "ap-northeast-2",
  "ca-central-1", "eu-central-1", "eu-west-1", "eu-west-2", "eu-west-3", "eu-north-1",
  "sa-east-1", "me-south-1", "af-south-1",
];

const IAM_PERMISSIONS = [
  "iam:GetAccountSummary",
  "iam:GetAccountPasswordPolicy",
  "iam:ListUsers",
  "iam:GenerateCredentialReport",
  "iam:GetCredentialReport",
  "s3:ListAllMyBuckets",
  "s3:GetBucketAcl",
  "s3:GetBucketPublicAccessBlock",
  "ec2:DescribeSecurityGroups",
  "ec2:DescribeInstances",
  "cloudtrail:DescribeTrails",
  "cloudtrail:GetTrailStatus",
  "rds:DescribeDBInstances",
  "kms:ListKeys",
  "kms:DescribeKey",
  "kms:GetKeyRotationStatus",
  "lambda:ListFunctions",
  "lambda:GetFunctionConfiguration",
  "cloudwatch:DescribeAlarms",
  "budgets:ViewBudget",
  "ce:GetAnomalyMonitors",
  "ce:GetAnomalySubscriptions",
  "sts:GetCallerIdentity",
];

const IAM_POLICY_JSON = JSON.stringify(
  {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "AuditPilotReadOnly",
        Effect: "Allow",
        Action: IAM_PERMISSIONS,
        Resource: "*",
      },
    ],
  },
  null,
  2
);

const TERRAFORM_SNIPPET = `resource "aws_iam_policy" "auditpilot_readonly" {
  name        = "AuditPilotReadOnly"
  description = "Read-only policy for AuditPilot compliance scanning"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "AuditPilotReadOnly"
        Effect   = "Allow"
        Action   = [
${IAM_PERMISSIONS.map(p => `          "${p}",`).join("\n")}
        ]
        Resource = "*"
      }
    ]
  })
}`;

const CLOUDFORMATION_SNIPPET = `AWSTemplateFormatVersion: '2010-09-09'
Resources:
  AuditPilotPolicy:
    Type: AWS::IAM::ManagedPolicy
    Properties:
      ManagedPolicyName: AuditPilotReadOnly
      PolicyDocument:
        Version: '2012-10-17'
        Statement:
          - Sid: AuditPilotReadOnly
            Effect: Allow
            Action:
${IAM_PERMISSIONS.map(p => `              - "${p}"`).join("\n")}
            Resource: '*'`;

const SERVICE_CHECKS = [
  { label: "IAM", icon: Shield, checks: 5, color: "var(--color-status-blue)" },
  { label: "S3", icon: Database, checks: 3, color: "var(--color-status-green)" },
  { label: "EC2", icon: Server, checks: 3, color: "var(--color-status-yellow)" },
  { label: "CloudTrail", icon: FileText, checks: 2, color: "var(--color-accent)" },
  { label: "VPC", icon: Network, checks: 2, color: "var(--color-status-blue)" },
  { label: "RDS", icon: Database, checks: 1, color: "var(--color-status-green)" },
  { label: "KMS", icon: Lock, checks: 3, color: "var(--color-status-red)" },
  { label: "Lambda", icon: Zap, checks: 2, color: "var(--color-status-yellow)" },
  { label: "CloudWatch", icon: Activity, checks: 2, color: "var(--color-accent)" },
];

const TRUST_POINTS = [
  "AuditPilot never stores your credentials",
  "Read-only API calls only — Describe, Get, List",
  "Credentials are used for the duration of this scan and immediately discarded",
  "All checks run server-side, never in your browser",
];

type CredentialTab = "access-key" | "iam-role";
type PolicyTab = "json" | "terraform" | "cloudformation";

// ─── Sub-components ──────────────────────────────────────────────────────────

function TrustCard() {
  return (
    <div
      className="surface-card p-5 mb-6"
      style={{ borderColor: "color-mix(in srgb, var(--color-accent) 18%, var(--color-border-subtle))" }}
    >
      <div className="flex items-center gap-2.5 mb-4">
        <div
          className="flex items-center justify-center w-8 h-8 rounded-lg flex-shrink-0"
          style={{ background: "var(--color-accent-dim)" }}
        >
          <Shield size={15} style={{ color: "var(--color-accent)" }} />
        </div>
        <span
          className="text-sm font-medium"
          style={{ color: "var(--color-text-primary)" }}
        >
          Enterprise-grade security
        </span>
      </div>
      <ul className="space-y-2.5">
        {TRUST_POINTS.map((point) => (
          <li key={point} className="flex items-start gap-2.5">
            <CircleCheck
              size={14}
              className="flex-shrink-0 mt-0.5"
              style={{ color: "var(--color-status-green)" }}
            />
            <span className="text-xs leading-relaxed" style={{ color: "var(--color-text-secondary)" }}>
              {point}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ServiceGrid() {
  return (
    <div className="mt-8">
      <div className="eyebrow mb-4">What gets scanned</div>
      <div className="grid grid-cols-3 gap-2">
        {SERVICE_CHECKS.map(({ label, icon: Icon, checks, color }) => (
          <div
            key={label}
            className="flex flex-col items-start gap-2 p-3 rounded-xl"
            style={{
              background: "var(--color-bg-soft)",
              border: "1px solid var(--color-border-subtle)",
            }}
          >
            <Icon size={15} style={{ color }} />
            <div>
              <div className="text-xs font-medium" style={{ color: "var(--color-text-primary)" }}>
                {label}
              </div>
              <div className="text-[10px] mt-0.5" style={{ color: "var(--color-text-muted)" }}>
                {checks} check{checks !== 1 ? "s" : ""}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  size = "sm",
  testId,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  size?: "sm" | "xs";
  testId?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const iconSize = size === "xs" ? 10 : 12;
  const textClass = size === "xs" ? "text-[10px]" : "text-[11px]";

  return (
    <button
      onClick={handleCopy}
      className={`flex items-center gap-1.5 ${textClass} px-2.5 py-1.5 rounded-lg border transition-all`}
      style={{
        color: copied ? "var(--color-status-green)" : "var(--color-accent)",
        borderColor: copied
          ? "color-mix(in srgb, var(--color-status-green) 30%, var(--color-border-subtle))"
          : "color-mix(in srgb, var(--color-accent) 30%, var(--color-border-subtle))",
        background: copied
          ? "color-mix(in srgb, var(--color-status-green) 8%, transparent)"
          : "transparent",
      }}
      data-testid={testId}
    >
      {copied ? <Check size={iconSize} /> : <Copy size={iconSize} />}
      {copied ? copiedLabel : label}
    </button>
  );
}

function IAMPolicySection() {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<PolicyTab>("json");

  const snippets: Record<PolicyTab, string> = {
    json: IAM_POLICY_JSON,
    terraform: TERRAFORM_SNIPPET,
    cloudformation: CLOUDFORMATION_SNIPPET,
  };

  const tabLabels: { id: PolicyTab; label: string }[] = [
    { id: "json", label: "JSON" },
    { id: "terraform", label: "Terraform" },
    { id: "cloudformation", label: "CloudFormation" },
  ];

  return (
    <div className="mt-8">
      {/* Header row */}
      <div className="flex items-center justify-between mb-4">
        <div className="eyebrow">Required IAM Permissions</div>
        <div className="flex items-center gap-2">
          <CopyButton
            text={IAM_POLICY_JSON}
            label="Copy IAM Policy"
            testId="btn-copy-policy"
          />
          <button
            onClick={() => setExpanded((s) => !s)}
            className="flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-lg border transition-colors"
            style={{
              color: "var(--color-text-muted)",
              borderColor: "var(--color-border-subtle)",
            }}
            data-testid="btn-toggle-policy"
          >
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {expanded ? "Hide" : "View Policy"}
          </button>
        </div>
      </div>

      {/* Permission pills */}
      <div className="grid grid-cols-2 gap-2">
        {IAM_PERMISSIONS.map((perm) => (
          <code
            key={perm}
            className="mono text-[11px] px-2.5 py-1.5 rounded-md"
            style={{
              background: "var(--color-bg-soft)",
              color: "var(--color-text-secondary)",
              border: "1px solid var(--color-border-subtle)",
            }}
          >
            {perm}
          </code>
        ))}
      </div>

      {/* Expanded policy viewer */}
      {expanded && (
        <div className="mt-4">
          {/* Tab bar */}
          <div
            className="flex items-center gap-1 p-1 rounded-xl mb-3 w-fit"
            style={{ background: "var(--color-bg-soft)", border: "1px solid var(--color-border-subtle)" }}
          >
            {tabLabels.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className="text-[11px] px-3 py-1 rounded-lg transition-all"
                style={{
                  background: activeTab === id ? "var(--color-bg-card)" : "transparent",
                  color: activeTab === id ? "var(--color-text-primary)" : "var(--color-text-muted)",
                  boxShadow: activeTab === id ? "0 1px 4px rgba(0,0,0,0.06)" : "none",
                  border: activeTab === id ? "1px solid var(--color-border-subtle)" : "1px solid transparent",
                  fontWeight: activeTab === id ? 500 : 400,
                }}
                data-testid={`btn-tab-${id}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Code block */}
          <div className="relative">
            <pre
              className="mono text-[11px] p-4 rounded-xl overflow-x-auto"
              style={{
                background: "var(--color-bg-soft)",
                color: "var(--color-text-secondary)",
                border: "1px solid var(--color-border-subtle)",
                lineHeight: 1.65,
                maxHeight: "320px",
                overflowY: "auto",
              }}
            >
              {snippets[activeTab]}
            </pre>
            <div className="absolute top-3 right-3">
              <CopyButton
                text={snippets[activeTab]}
                label="Copy"
                copiedLabel="Copied"
                size="xs"
                testId={`btn-copy-${activeTab}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function IAMRoleTab() {
  return (
    <div className="py-2">
      {/* Coming soon notice */}
      <div
        className="flex items-start gap-3 p-4 rounded-xl mb-5"
        style={{
          background: "var(--color-bg-soft)",
          border: "1px solid var(--color-border-subtle)",
        }}
      >
        <Info size={15} style={{ color: "var(--color-text-muted)", flexShrink: 0, marginTop: 1 }} />
        <div>
          <p className="text-xs font-medium mb-1" style={{ color: "var(--color-text-primary)" }}>
            Cross-account IAM Role — Coming soon
          </p>
          <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
            The recommended enterprise approach. Instead of access keys, you delegate a read-only IAM role to AuditPilot's service account. No long-term credentials leave your account.
          </p>
        </div>
      </div>

      {/* Steps */}
      <ol className="space-y-4">
        {[
          {
            step: "1",
            title: "Create an IAM role in your AWS account",
            desc: 'Use the CloudFormation or Terraform snippet below. Set the trust policy to allow AuditPilot\'s AWS account ID to assume the role.',
          },
          {
            step: "2",
            title: "Attach the AuditPilotReadOnly policy",
            desc: "Use the same 23-permission read-only policy shown in the Access Key setup.",
          },
          {
            step: "3",
            title: "Paste the Role ARN here",
            desc: "AuditPilot will call sts:AssumeRole and perform the scan. Credentials are never persisted.",
          },
        ].map(({ step, title, desc }) => (
          <li key={step} className="flex gap-3">
            <div
              className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold"
              style={{
                background: "var(--color-bg-active)",
                color: "var(--color-accent)",
                border: "1px solid color-mix(in srgb, var(--color-accent) 25%, var(--color-border-subtle))",
              }}
            >
              {step}
            </div>
            <div>
              <p className="text-xs font-medium mb-0.5" style={{ color: "var(--color-text-primary)" }}>
                {title}
              </p>
              <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
                {desc}
              </p>
            </div>
          </li>
        ))}
      </ol>

      {/* Disabled button */}
      <button
        disabled
        className="mt-6 w-full flex items-center justify-center gap-2 min-h-[44px] rounded-xl text-sm font-medium opacity-40 cursor-not-allowed"
        style={{
          background: "var(--color-bg-soft)",
          color: "var(--color-text-muted)",
          border: "1px solid var(--color-border-subtle)",
        }}
        data-testid="btn-iam-role-coming-soon"
      >
        <ArrowRight size={15} />
        Configure IAM Role — Coming soon
      </button>
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function ScanPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [showSecret, setShowSecret] = useState(false);
  const [credTab, setCredTab] = useState<CredentialTab>("access-key");

  const form = useForm<ScanFormData>({
    resolver: zodResolver(scanSchema),
    defaultValues: { accessKeyId: "", secretAccessKey: "", region: "us-east-1" },
  });

  const mutation = useMutation({
    mutationFn: (data: ScanFormData) =>
      apiRequest("/api/scans/run", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["/api/scans"] });
      toast({ title: "Scan started", description: "Running compliance checks on your account…" });
      navigate(`/scans/${data.scanId}`);
    },
    onError: (e: any) => {
      toast({ title: "Scan failed", description: e.message, variant: "destructive" });
    },
  });

  const CRED_TABS: { id: CredentialTab; label: string; badge?: string }[] = [
    { id: "access-key", label: "Access Key" },
    { id: "iam-role", label: "IAM Role", badge: "Recommended" },
  ];

  return (
    <main className="p-6 md:p-8 max-w-2xl mx-auto overflow-y-auto">
      {/* Page header */}
      <div className="mb-7">
        <h1
          className="font-display text-xl font-semibold"
          style={{ color: "var(--color-text-primary)" }}
        >
          New Compliance Scan
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-text-muted)" }}>
          Connect your AWS account to run automated security and compliance checks.
        </p>
      </div>

      {/* Trust card */}
      <TrustCard />

      {/* Credential method tabs */}
      <div className="surface-card p-6 mb-6">
        {/* Tab switcher */}
        <div className="flex items-center gap-2 mb-6">
          {CRED_TABS.map(({ id, label, badge }) => (
            <button
              key={id}
              onClick={() => setCredTab(id)}
              className="flex items-center gap-2 text-sm px-4 py-2 rounded-xl transition-all"
              style={{
                background: credTab === id ? "var(--color-bg-active)" : "transparent",
                color: credTab === id ? "var(--color-text-primary)" : "var(--color-text-muted)",
                border: credTab === id
                  ? "1px solid color-mix(in srgb, var(--color-accent) 22%, var(--color-border-subtle))"
                  : "1px solid var(--color-border-subtle)",
                fontWeight: credTab === id ? 500 : 400,
              }}
              data-testid={`tab-${id}`}
            >
              {id === "access-key" ? <Key size={13} /> : <Shield size={13} />}
              {label}
              {badge && (
                <span
                  className="tag-badge"
                  style={{
                    background: "var(--color-accent-dim)",
                    color: "var(--color-accent)",
                    border: "1px solid color-mix(in srgb, var(--color-accent) 20%, transparent)",
                  }}
                >
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Access Key form */}
        {credTab === "access-key" && (
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((d) => mutation.mutate(d))}
              className="space-y-5"
            >
              <FormField
                control={form.control}
                name="accessKeyId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel style={{ color: "var(--color-text-secondary)" }}>
                      AWS Access Key ID
                    </FormLabel>
                    <FormControl>
                      <input
                        {...field}
                        placeholder="AKIAIOSFODNN7EXAMPLE"
                        className="surface-input mono"
                        data-testid="input-access-key-id"
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="secretAccessKey"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel style={{ color: "var(--color-text-secondary)" }}>
                      AWS Secret Access Key
                    </FormLabel>
                    <FormControl>
                      <div className="relative">
                        <input
                          {...field}
                          type={showSecret ? "text" : "password"}
                          placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
                          className="surface-input mono pr-10"
                          data-testid="input-secret-key"
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <button
                          type="button"
                          onClick={() => setShowSecret((s) => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
                          style={{ color: "var(--color-text-muted)" }}
                          data-testid="btn-toggle-secret"
                          aria-label={showSecret ? "Hide secret key" : "Show secret key"}
                        >
                          {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="region"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel style={{ color: "var(--color-text-secondary)" }}>
                      Primary Region
                    </FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger data-testid="select-region">
                          <SelectValue placeholder="Select region" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {AWS_REGIONS.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={mutation.isPending}
                  className="w-full flex items-center justify-center gap-2 min-h-[44px] rounded-xl text-sm font-medium transition-all duration-160 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    background: "var(--color-accent)",
                    color: "var(--color-accent-fg)",
                    border: "1px solid var(--color-accent)",
                  }}
                  data-testid="btn-run-scan"
                >
                  <ScanLine size={15} />
                  {mutation.isPending ? "Starting scan…" : "Run Compliance Scan"}
                </button>
                <p className="text-center text-[11px] mt-2.5" style={{ color: "var(--color-text-muted)" }}>
                  Credentials are discarded immediately after the scan completes.
                </p>
              </div>
            </form>
          </Form>
        )}

        {/* IAM Role placeholder */}
        {credTab === "iam-role" && <IAMRoleTab />}
      </div>

      {/* Service grid */}
      <ServiceGrid />

      {/* IAM Permissions + Policy */}
      <IAMPolicySection />

      {/* Bottom spacer */}
      <div className="h-12" />
    </main>
  );
}
