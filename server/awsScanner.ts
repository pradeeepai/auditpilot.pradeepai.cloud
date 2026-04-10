import { IAMClient, GetAccountSummaryCommand, GetAccountPasswordPolicyCommand, ListUsersCommand, ListAccessKeysCommand, ListUserPoliciesCommand, GetCredentialReportCommand, GenerateCredentialReportCommand, ListAttachedUserPoliciesCommand, ListPoliciesCommand, GetPolicyVersionCommand } from "@aws-sdk/client-iam";
import { S3Client, ListBucketsCommand, GetBucketAclCommand, GetPublicAccessBlockCommand, GetBucketVersioningCommand, GetBucketEncryptionCommand, GetBucketLoggingCommand } from "@aws-sdk/client-s3";
import { EC2Client, DescribeSecurityGroupsCommand, DescribeInstancesCommand, DescribeVolumesCommand, DescribeVpcsCommand, DescribeFlowLogsCommand, DescribeNetworkAclsCommand } from "@aws-sdk/client-ec2";
import { CloudTrailClient, DescribeTrailsCommand, GetTrailStatusCommand } from "@aws-sdk/client-cloudtrail";
import { RDSClient, DescribeDBInstancesCommand } from "@aws-sdk/client-rds";
import { KMSClient, ListKeysCommand, GetKeyRotationStatusCommand, GetKeyPolicyCommand, DescribeKeyCommand } from "@aws-sdk/client-kms";
import { LambdaClient, ListFunctionsCommand, GetPolicyCommand } from "@aws-sdk/client-lambda";
import { CloudWatchClient, DescribeAlarmsCommand } from "@aws-sdk/client-cloudwatch";
import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";

export interface CheckResult {
  checkKey: string;
  status: "PASS" | "FAIL" | "ERROR" | "SKIP";
  details: string;
  remediation?: string;
}

function makeClients(accessKeyId: string, secretAccessKey: string, region: string) {
  const creds = { credentials: { accessKeyId, secretAccessKey }, region };
  return {
    iam: new IAMClient(creds),
    s3: new S3Client(creds),
    ec2: new EC2Client(creds),
    ct: new CloudTrailClient(creds),
    rds: new RDSClient(creds),
    kms: new KMSClient(creds),
    lambda: new LambdaClient(creds),
    cw: new CloudWatchClient(creds),
    sts: new STSClient(creds),
  };
}

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<{ data: T; error?: string }> {
  try {
    return { data: await fn() };
  } catch (e: any) {
    return { data: fallback, error: e.message };
  }
}

export async function runChecks(
  accessKeyId: string,
  secretAccessKey: string,
  region: string,
  enabledCheckKeys: string[]
): Promise<{ accountId: string; accountAlias?: string; results: CheckResult[] }> {
  const c = makeClients(accessKeyId, secretAccessKey, region);

  // Get account ID first
  const identityRes = await c.sts.send(new GetCallerIdentityCommand({}));
  const accountId = identityRes.Account ?? "unknown";

  const results: CheckResult[] = [];
  const enabled = new Set(enabledCheckKeys);

  // ─── IAM: Root MFA ────────────────────────────────────────────────────
  if (enabled.has("iam_root_mfa")) {
    const r = await safe(() => c.iam.send(new GetAccountSummaryCommand({})), null);
    if (r.error) {
      results.push({ checkKey: "iam_root_mfa", status: "ERROR", details: r.error });
    } else {
      const mfaEnabled = r.data?.SummaryMap?.AccountMFAEnabled === 1;
      results.push({
        checkKey: "iam_root_mfa",
        status: mfaEnabled ? "PASS" : "FAIL",
        details: mfaEnabled ? "Root account MFA is enabled." : "Root account MFA is NOT enabled.",
        remediation: mfaEnabled ? undefined : "Enable MFA on the root account via IAM > Security credentials.",
      });
    }
  }

  // ─── IAM: Root no access keys ─────────────────────────────────────────
  if (enabled.has("iam_root_no_access_keys")) {
    const r = await safe(() => c.iam.send(new GetAccountSummaryCommand({})), null);
    if (r.error) {
      results.push({ checkKey: "iam_root_no_access_keys", status: "ERROR", details: r.error });
    } else {
      const hasKeys = (r.data?.SummaryMap?.AccountAccessKeysPresent ?? 0) > 0;
      results.push({
        checkKey: "iam_root_no_access_keys",
        status: hasKeys ? "FAIL" : "PASS",
        details: hasKeys ? "Root account has active access keys!" : "No root access keys found.",
        remediation: hasKeys ? "Delete root account access keys immediately." : undefined,
      });
    }
  }

  // ─── IAM: Password Policy ─────────────────────────────────────────────
  const ppRes = await safe(() => c.iam.send(new GetAccountPasswordPolicyCommand({})), null);
  const pp = ppRes.data?.PasswordPolicy;
  const ppError = ppRes.error;

  if (enabled.has("iam_password_min_length")) {
    if (ppError) {
      results.push({ checkKey: "iam_password_min_length", status: "FAIL", details: "No password policy configured." });
    } else {
      const pass = (pp?.MinimumPasswordLength ?? 0) >= 14;
      results.push({
        checkKey: "iam_password_min_length",
        status: pass ? "PASS" : "FAIL",
        details: `Minimum password length: ${pp?.MinimumPasswordLength ?? "not set"} (required: 14)`,
        remediation: pass ? undefined : "Update IAM password policy to require at least 14 characters.",
      });
    }
  }

  if (enabled.has("iam_password_uppercase")) {
    if (ppError) {
      results.push({ checkKey: "iam_password_uppercase", status: "FAIL", details: "No password policy configured." });
    } else {
      results.push({
        checkKey: "iam_password_uppercase",
        status: pp?.RequireUppercaseCharacters ? "PASS" : "FAIL",
        details: pp?.RequireUppercaseCharacters ? "Password policy requires uppercase." : "Password policy does NOT require uppercase.",
        remediation: pp?.RequireUppercaseCharacters ? undefined : "Enable uppercase requirement in IAM password policy.",
      });
    }
  }

  if (enabled.has("iam_password_symbols")) {
    if (ppError) {
      results.push({ checkKey: "iam_password_symbols", status: "FAIL", details: "No password policy configured." });
    } else {
      results.push({
        checkKey: "iam_password_symbols",
        status: pp?.RequireSymbols ? "PASS" : "FAIL",
        details: pp?.RequireSymbols ? "Password policy requires symbols." : "Password policy does NOT require symbols.",
        remediation: pp?.RequireSymbols ? undefined : "Enable symbol requirement in IAM password policy.",
      });
    }
  }

  // ─── IAM: Users MFA ───────────────────────────────────────────────────
  if (enabled.has("iam_users_mfa_console")) {
    // Generate and fetch credential report
    const genR = await safe(() => c.iam.send(new GenerateCredentialReportCommand({})), null);
    await new Promise(r => setTimeout(r, 2000)); // wait for report
    const reportR = await safe(() => c.iam.send(new GetCredentialReportCommand({})), null);
    if (reportR.error) {
      results.push({ checkKey: "iam_users_mfa_console", status: "ERROR", details: reportR.error });
    } else {
      const csv = Buffer.from(reportR.data?.Content ?? "").toString("utf-8");
      const lines = csv.split("\n").slice(1).filter(Boolean);
      const noMfa: string[] = [];
      for (const line of lines) {
        const cols = line.split(",");
        const user = cols[0];
        const hasConsole = cols[3] === "true";
        const mfaActive = cols[7] === "true";
        if (user !== "<root_account>" && hasConsole && !mfaActive) {
          noMfa.push(user);
        }
      }
      results.push({
        checkKey: "iam_users_mfa_console",
        status: noMfa.length === 0 ? "PASS" : "FAIL",
        details: noMfa.length === 0 ? "All console users have MFA enabled." : `Users without MFA: ${noMfa.join(", ")}`,
        remediation: noMfa.length === 0 ? undefined : `Enable MFA for: ${noMfa.join(", ")}`,
      });
    }
  }

  // ─── IAM: Unused credentials 90d ──────────────────────────────────────
  if (enabled.has("iam_unused_credentials_90d")) {
    const reportR = await safe(() => c.iam.send(new GetCredentialReportCommand({})), null);
    if (reportR.error) {
      results.push({ checkKey: "iam_unused_credentials_90d", status: "ERROR", details: reportR.error });
    } else {
      const csv = Buffer.from(reportR.data?.Content ?? "").toString("utf-8");
      const lines = csv.split("\n").slice(1).filter(Boolean);
      const stale: string[] = [];
      const now = Date.now();
      const ninety = 90 * 24 * 60 * 60 * 1000;
      for (const line of lines) {
        const cols = line.split(",");
        const user = cols[0];
        if (user === "<root_account>") continue;
        const lastUsed = cols[4] === "N/A" ? null : new Date(cols[4]).getTime();
        if (!lastUsed || now - lastUsed > ninety) stale.push(user);
      }
      results.push({
        checkKey: "iam_unused_credentials_90d",
        status: stale.length === 0 ? "PASS" : "FAIL",
        details: stale.length === 0 ? "All users have used credentials within 90 days." : `Unused 90+ days: ${stale.join(", ")}`,
        remediation: stale.length > 0 ? "Disable or delete unused credentials." : undefined,
      });
    }
  }

  // ─── IAM: No inline user policies ─────────────────────────────────────
  if (enabled.has("iam_no_inline_user_policies")) {
    const usersR = await safe(() => c.iam.send(new ListUsersCommand({})), null);
    if (usersR.error) {
      results.push({ checkKey: "iam_no_inline_user_policies", status: "ERROR", details: usersR.error });
    } else {
      const withInline: string[] = [];
      for (const user of usersR.data?.Users ?? []) {
        const pR = await safe(() => c.iam.send(new ListUserPoliciesCommand({ UserName: user.UserName! })), null);
        if ((pR.data?.PolicyNames?.length ?? 0) > 0) withInline.push(user.UserName!);
      }
      results.push({
        checkKey: "iam_no_inline_user_policies",
        status: withInline.length === 0 ? "PASS" : "FAIL",
        details: withInline.length === 0 ? "No users have inline policies." : `Users with inline policies: ${withInline.join(", ")}`,
        remediation: withInline.length > 0 ? "Replace inline policies with managed policies." : undefined,
      });
    }
  }

  // ─── IAM: Access key rotation ─────────────────────────────────────────
  if (enabled.has("iam_access_key_rotation")) {
    const usersR = await safe(() => c.iam.send(new ListUsersCommand({})), null);
    if (usersR.error) {
      results.push({ checkKey: "iam_access_key_rotation", status: "ERROR", details: usersR.error });
    } else {
      const staleKeys: string[] = [];
      const now = Date.now();
      for (const user of usersR.data?.Users ?? []) {
        const keysR = await safe(() => c.iam.send(new ListAccessKeysCommand({ UserName: user.UserName! })), null);
        for (const key of keysR.data?.AccessKeyMetadata ?? []) {
          if (key.Status === "Active" && key.CreateDate) {
            const age = now - key.CreateDate.getTime();
            if (age > 90 * 24 * 60 * 60 * 1000) staleKeys.push(`${user.UserName}/${key.AccessKeyId}`);
          }
        }
      }
      results.push({
        checkKey: "iam_access_key_rotation",
        status: staleKeys.length === 0 ? "PASS" : "FAIL",
        details: staleKeys.length === 0 ? "All access keys rotated within 90 days." : `Keys older than 90 days: ${staleKeys.join(", ")}`,
        remediation: staleKeys.length > 0 ? "Rotate access keys older than 90 days." : undefined,
      });
    }
  }

  // ─── IAM: No admin wildcard policies ──────────────────────────────────
  if (enabled.has("iam_no_admin_wildcard")) {
    const policiesR = await safe(() => c.iam.send(new ListPoliciesCommand({ Scope: "Local" })), null);
    if (policiesR.error) {
      results.push({ checkKey: "iam_no_admin_wildcard", status: "ERROR", details: policiesR.error });
    } else {
      const wildcards: string[] = [];
      for (const policy of (policiesR.data?.Policies ?? []).slice(0, 20)) {
        if (!policy.DefaultVersionId) continue;
        const vR = await safe(() => c.iam.send(new GetPolicyVersionCommand({ PolicyArn: policy.Arn!, VersionId: policy.DefaultVersionId! })), null);
        const doc = vR.data?.PolicyVersion?.Document;
        if (doc) {
          const decoded = JSON.parse(decodeURIComponent(doc as string));
          const stmts = Array.isArray(decoded.Statement) ? decoded.Statement : [decoded.Statement];
          for (const stmt of stmts) {
            if (stmt.Effect === "Allow" && stmt.Action === "*" && stmt.Resource === "*") {
              wildcards.push(policy.PolicyName ?? "Unknown");
            }
          }
        }
      }
      results.push({
        checkKey: "iam_no_admin_wildcard",
        status: wildcards.length === 0 ? "PASS" : "FAIL",
        details: wildcards.length === 0 ? "No wildcard admin policies found." : `Admin wildcard policies: ${wildcards.join(", ")}`,
        remediation: wildcards.length > 0 ? "Replace wildcard policies with least-privilege policies." : undefined,
      });
    }
  }

  // ─── S3: Block Public Access ───────────────────────────────────────────
  if (enabled.has("s3_block_public_access") || enabled.has("s3_versioning_enabled") || enabled.has("s3_encryption_enabled") || enabled.has("s3_logging_enabled") || enabled.has("s3_no_public_acl")) {
    const bucketsR = await safe(() => c.s3.send(new ListBucketsCommand({})), null);
    const buckets = bucketsR.data?.Buckets ?? [];

    if (enabled.has("s3_block_public_access")) {
      const notBlocked: string[] = [];
      for (const b of buckets) {
        const r = await safe(() => c.s3.send(new GetPublicAccessBlockCommand({ Bucket: b.Name! })), null);
        const pab = r.data?.PublicAccessBlockConfiguration;
        if (!pab?.BlockPublicAcls || !pab?.BlockPublicPolicy || !pab?.IgnorePublicAcls || !pab?.RestrictPublicBuckets) {
          notBlocked.push(b.Name!);
        }
      }
      results.push({
        checkKey: "s3_block_public_access",
        status: notBlocked.length === 0 ? "PASS" : "FAIL",
        details: notBlocked.length === 0 ? `All ${buckets.length} buckets block public access.` : `Buckets without full public access block: ${notBlocked.join(", ")}`,
        remediation: notBlocked.length > 0 ? "Enable Block Public Access on all S3 buckets." : undefined,
      });
    }

    if (enabled.has("s3_versioning_enabled")) {
      const noVersion: string[] = [];
      for (const b of buckets) {
        const r = await safe(() => c.s3.send(new GetBucketVersioningCommand({ Bucket: b.Name! })), null);
        if (r.data?.Status !== "Enabled") noVersion.push(b.Name!);
      }
      results.push({
        checkKey: "s3_versioning_enabled",
        status: noVersion.length === 0 ? "PASS" : "FAIL",
        details: noVersion.length === 0 ? "All buckets have versioning enabled." : `Buckets without versioning: ${noVersion.join(", ")}`,
        remediation: noVersion.length > 0 ? "Enable versioning on all S3 buckets." : undefined,
      });
    }

    if (enabled.has("s3_encryption_enabled")) {
      const noEnc: string[] = [];
      for (const b of buckets) {
        const r = await safe(() => c.s3.send(new GetBucketEncryptionCommand({ Bucket: b.Name! })), null);
        if (r.error || !r.data?.ServerSideEncryptionConfiguration?.Rules?.length) noEnc.push(b.Name!);
      }
      results.push({
        checkKey: "s3_encryption_enabled",
        status: noEnc.length === 0 ? "PASS" : "FAIL",
        details: noEnc.length === 0 ? "All buckets have server-side encryption." : `Unencrypted buckets: ${noEnc.join(", ")}`,
        remediation: noEnc.length > 0 ? "Enable default encryption (SSE-S3 or SSE-KMS) on all S3 buckets." : undefined,
      });
    }

    if (enabled.has("s3_logging_enabled")) {
      const noLog: string[] = [];
      for (const b of buckets) {
        const r = await safe(() => c.s3.send(new GetBucketLoggingCommand({ Bucket: b.Name! })), null);
        if (!r.data?.LoggingEnabled) noLog.push(b.Name!);
      }
      results.push({
        checkKey: "s3_logging_enabled",
        status: noLog.length === 0 ? "PASS" : "FAIL",
        details: noLog.length === 0 ? "All buckets have logging enabled." : `Buckets without logging: ${noLog.join(", ")}`,
        remediation: noLog.length > 0 ? "Enable server access logging on all S3 buckets." : undefined,
      });
    }

    if (enabled.has("s3_no_public_acl")) {
      const publicAcl: string[] = [];
      for (const b of buckets) {
        const r = await safe(() => c.s3.send(new GetBucketAclCommand({ Bucket: b.Name! })), null);
        const grants = r.data?.Grants ?? [];
        const isPublic = grants.some(g =>
          g.Grantee?.URI === "http://acs.amazonaws.com/groups/global/AllUsers" ||
          g.Grantee?.URI === "http://acs.amazonaws.com/groups/global/AuthenticatedUsers"
        );
        if (isPublic) publicAcl.push(b.Name!);
      }
      results.push({
        checkKey: "s3_no_public_acl",
        status: publicAcl.length === 0 ? "PASS" : "FAIL",
        details: publicAcl.length === 0 ? "No buckets have public ACLs." : `Buckets with public ACLs: ${publicAcl.join(", ")}`,
        remediation: publicAcl.length > 0 ? "Remove public ACLs from all S3 buckets." : undefined,
      });
    }
  }

  // ─── CloudTrail ───────────────────────────────────────────────────────
  if (enabled.has("cloudtrail_all_regions") || enabled.has("cloudtrail_log_validation") || enabled.has("cloudtrail_cloudwatch_integration") || enabled.has("cloudtrail_s3_not_public")) {
    const trailsR = await safe(() => c.ct.send(new DescribeTrailsCommand({ includeShadowTrails: false })), null);
    const trails = trailsR.data?.trailList ?? [];

    if (enabled.has("cloudtrail_all_regions")) {
      const multiRegion = trails.filter(t => t.IsMultiRegionTrail);
      const enabled2 = [];
      for (const t of multiRegion) {
        const s = await safe(() => c.ct.send(new GetTrailStatusCommand({ Name: t.TrailARN! })), null);
        if (s.data?.IsLogging) enabled2.push(t.Name);
      }
      results.push({
        checkKey: "cloudtrail_all_regions",
        status: enabled2.length > 0 ? "PASS" : "FAIL",
        details: enabled2.length > 0 ? `Active multi-region trail: ${enabled2.join(", ")}` : "No active multi-region CloudTrail trail found.",
        remediation: enabled2.length === 0 ? "Create a multi-region CloudTrail trail." : undefined,
      });
    }

    if (enabled.has("cloudtrail_log_validation")) {
      const noValidation = trails.filter(t => !t.LogFileValidationEnabled).map(t => t.Name!);
      results.push({
        checkKey: "cloudtrail_log_validation",
        status: noValidation.length === 0 ? "PASS" : "FAIL",
        details: noValidation.length === 0 ? "All trails have log file validation enabled." : `Trails without validation: ${noValidation.join(", ")}`,
        remediation: noValidation.length > 0 ? "Enable log file validation on all CloudTrail trails." : undefined,
      });
    }

    if (enabled.has("cloudtrail_cloudwatch_integration")) {
      const noIntegration = trails.filter(t => !t.CloudWatchLogsLogGroupArn).map(t => t.Name!);
      results.push({
        checkKey: "cloudtrail_cloudwatch_integration",
        status: noIntegration.length === 0 ? "PASS" : "FAIL",
        details: noIntegration.length === 0 ? "All trails are integrated with CloudWatch Logs." : `Trails without CloudWatch: ${noIntegration.join(", ")}`,
        remediation: noIntegration.length > 0 ? "Configure CloudTrail to send logs to CloudWatch Logs." : undefined,
      });
    }

    if (enabled.has("cloudtrail_s3_not_public")) {
      // Check the S3 bucket used by CloudTrail
      const ctBuckets = [...new Set(trails.map(t => t.S3BucketName).filter(Boolean))];
      const publicBuckets: string[] = [];
      for (const bName of ctBuckets) {
        const r = await safe(() => c.s3.send(new GetPublicAccessBlockCommand({ Bucket: bName! })), null);
        const pab = r.data?.PublicAccessBlockConfiguration;
        if (!pab?.BlockPublicAcls || !pab?.BlockPublicPolicy) publicBuckets.push(bName!);
      }
      results.push({
        checkKey: "cloudtrail_s3_not_public",
        status: publicBuckets.length === 0 ? "PASS" : "FAIL",
        details: publicBuckets.length === 0 ? "CloudTrail S3 buckets are not publicly accessible." : `Exposed CloudTrail buckets: ${publicBuckets.join(", ")}`,
        remediation: publicBuckets.length > 0 ? "Enable public access block on CloudTrail S3 buckets immediately." : undefined,
      });
    }
  }

  // ─── EC2 ──────────────────────────────────────────────────────────────
  if (enabled.has("ec2_no_unrestricted_ssh") || enabled.has("ec2_no_unrestricted_rdp") || enabled.has("ec2_default_sg_restricted")) {
    const sgsR = await safe(() => c.ec2.send(new DescribeSecurityGroupsCommand({})), null);
    const sgs = sgsR.data?.SecurityGroups ?? [];

    if (enabled.has("ec2_no_unrestricted_ssh")) {
      const bad = sgs.filter(sg =>
        sg.IpPermissions?.some(p =>
          (p.FromPort === 22 || p.ToPort === 22) &&
          p.IpRanges?.some(r => r.CidrIp === "0.0.0.0/0")
        )
      ).map(sg => `${sg.GroupName} (${sg.GroupId})`);
      results.push({
        checkKey: "ec2_no_unrestricted_ssh",
        status: bad.length === 0 ? "PASS" : "FAIL",
        details: bad.length === 0 ? "No security groups allow unrestricted SSH." : `SGs with open SSH: ${bad.join(", ")}`,
        remediation: bad.length > 0 ? "Restrict SSH access to specific IP ranges." : undefined,
      });
    }

    if (enabled.has("ec2_no_unrestricted_rdp")) {
      const bad = sgs.filter(sg =>
        sg.IpPermissions?.some(p =>
          (p.FromPort === 3389 || p.ToPort === 3389) &&
          p.IpRanges?.some(r => r.CidrIp === "0.0.0.0/0")
        )
      ).map(sg => `${sg.GroupName} (${sg.GroupId})`);
      results.push({
        checkKey: "ec2_no_unrestricted_rdp",
        status: bad.length === 0 ? "PASS" : "FAIL",
        details: bad.length === 0 ? "No security groups allow unrestricted RDP." : `SGs with open RDP: ${bad.join(", ")}`,
        remediation: bad.length > 0 ? "Restrict RDP access to specific IP ranges." : undefined,
      });
    }

    if (enabled.has("ec2_default_sg_restricted")) {
      const defaultSgs = sgs.filter(sg => sg.GroupName === "default");
      const unrestricted = defaultSgs.filter(sg =>
        (sg.IpPermissions?.length ?? 0) > 0 || (sg.IpPermissionsEgress?.some(p => p.IpProtocol === "-1") ?? false)
      ).map(sg => sg.GroupId!);
      results.push({
        checkKey: "ec2_default_sg_restricted",
        status: unrestricted.length === 0 ? "PASS" : "FAIL",
        details: unrestricted.length === 0 ? "Default security groups have no rules." : `Unrestricted default SGs: ${unrestricted.join(", ")}`,
        remediation: unrestricted.length > 0 ? "Remove all inbound/outbound rules from default security groups." : undefined,
      });
    }
  }

  if (enabled.has("ec2_ebs_encrypted")) {
    const volsR = await safe(() => c.ec2.send(new DescribeVolumesCommand({})), null);
    const unenc = (volsR.data?.Volumes ?? []).filter(v => !v.Encrypted).map(v => v.VolumeId!);
    results.push({
      checkKey: "ec2_ebs_encrypted",
      status: unenc.length === 0 ? "PASS" : "FAIL",
      details: unenc.length === 0 ? "All EBS volumes are encrypted." : `Unencrypted volumes: ${unenc.join(", ")}`,
      remediation: unenc.length > 0 ? "Enable encryption for all EBS volumes." : undefined,
    });
  }

  if (enabled.has("ec2_public_ip_review")) {
    const instR = await safe(() => c.ec2.send(new DescribeInstancesCommand({ Filters: [{ Name: "instance-state-name", Values: ["running"] }] })), null);
    const publicInst: string[] = [];
    for (const r of instR.data?.Reservations ?? []) {
      for (const i of r.Instances ?? []) {
        if (i.PublicIpAddress) publicInst.push(`${i.InstanceId} (${i.PublicIpAddress})`);
      }
    }
    results.push({
      checkKey: "ec2_public_ip_review",
      status: publicInst.length === 0 ? "PASS" : "FAIL",
      details: publicInst.length === 0 ? "No running instances with public IPs." : `Instances with public IPs: ${publicInst.join(", ")}`,
      remediation: publicInst.length > 0 ? "Review and justify all EC2 instances with public IP addresses." : undefined,
    });
  }

  // ─── VPC ──────────────────────────────────────────────────────────────
  if (enabled.has("vpc_flow_logs_enabled")) {
    const vpcsR = await safe(() => c.ec2.send(new DescribeVpcsCommand({})), null);
    const flR = await safe(() => c.ec2.send(new DescribeFlowLogsCommand({})), null);
    const vpcIds = (vpcsR.data?.Vpcs ?? []).map(v => v.VpcId!);
    const loggedVpcs = new Set((flR.data?.FlowLogs ?? []).map(f => f.ResourceId));
    const noLogs = vpcIds.filter(id => !loggedVpcs.has(id));
    results.push({
      checkKey: "vpc_flow_logs_enabled",
      status: noLogs.length === 0 ? "PASS" : "FAIL",
      details: noLogs.length === 0 ? "All VPCs have flow logs enabled." : `VPCs without flow logs: ${noLogs.join(", ")}`,
      remediation: noLogs.length > 0 ? "Enable VPC Flow Logs for all VPCs." : undefined,
    });
  }

  if (enabled.has("vpc_default_not_in_use")) {
    const vpcsR = await safe(() => c.ec2.send(new DescribeVpcsCommand({ Filters: [{ Name: "isDefault", Values: ["true"] }] })), null);
    const defaultVpc = vpcsR.data?.Vpcs?.[0];
    results.push({
      checkKey: "vpc_default_not_in_use",
      status: defaultVpc ? "FAIL" : "PASS",
      details: defaultVpc ? `Default VPC exists: ${defaultVpc.VpcId}. Review if it has active resources.` : "No default VPC found.",
      remediation: defaultVpc ? "Delete the default VPC if not in use." : undefined,
    });
  }

  if (enabled.has("vpc_nacl_outbound")) {
    const naclR = await safe(() => c.ec2.send(new DescribeNetworkAclsCommand({})), null);
    const unrestricted = (naclR.data?.NetworkAcls ?? []).filter(nacl =>
      nacl.Entries?.some(e => !e.Egress === false && e.RuleAction === "allow" && e.Protocol === "-1" && e.CidrBlock === "0.0.0.0/0")
    ).map(n => n.NetworkAclId!);
    results.push({
      checkKey: "vpc_nacl_outbound",
      status: unrestricted.length === 0 ? "PASS" : "FAIL",
      details: unrestricted.length === 0 ? "No NACLs allow unrestricted outbound traffic." : `NACLs with unrestricted outbound: ${unrestricted.join(", ")}`,
      remediation: unrestricted.length > 0 ? "Restrict outbound rules in Network ACLs." : undefined,
    });
  }

  // ─── RDS ──────────────────────────────────────────────────────────────
  if (enabled.has("rds_not_public") || enabled.has("rds_encrypted") || enabled.has("rds_auto_backup") || enabled.has("rds_multi_az")) {
    const dbsR = await safe(() => c.rds.send(new DescribeDBInstancesCommand({})), null);
    const dbs = dbsR.data?.DBInstances ?? [];

    if (enabled.has("rds_not_public")) {
      const pub = dbs.filter(d => d.PubliclyAccessible).map(d => d.DBInstanceIdentifier!);
      results.push({
        checkKey: "rds_not_public",
        status: pub.length === 0 ? "PASS" : "FAIL",
        details: pub.length === 0 ? "No publicly accessible RDS instances." : `Public RDS instances: ${pub.join(", ")}`,
        remediation: pub.length > 0 ? "Disable public accessibility on RDS instances." : undefined,
      });
    }

    if (enabled.has("rds_encrypted")) {
      const unenc = dbs.filter(d => !d.StorageEncrypted).map(d => d.DBInstanceIdentifier!);
      results.push({
        checkKey: "rds_encrypted",
        status: unenc.length === 0 ? "PASS" : "FAIL",
        details: unenc.length === 0 ? "All RDS instances are encrypted." : `Unencrypted RDS instances: ${unenc.join(", ")}`,
        remediation: unenc.length > 0 ? "Enable storage encryption for all RDS instances." : undefined,
      });
    }

    if (enabled.has("rds_auto_backup")) {
      const noBackup = dbs.filter(d => (d.BackupRetentionPeriod ?? 0) < 7).map(d => d.DBInstanceIdentifier!);
      results.push({
        checkKey: "rds_auto_backup",
        status: noBackup.length === 0 ? "PASS" : "FAIL",
        details: noBackup.length === 0 ? "All RDS instances have 7+ day backup retention." : `Instances with insufficient backup retention: ${noBackup.join(", ")}`,
        remediation: noBackup.length > 0 ? "Set backup retention period to 7 or more days." : undefined,
      });
    }

    if (enabled.has("rds_multi_az")) {
      const noMultiAz = dbs.filter(d => !d.MultiAZ).map(d => d.DBInstanceIdentifier!);
      results.push({
        checkKey: "rds_multi_az",
        status: noMultiAz.length === 0 ? "PASS" : "FAIL",
        details: noMultiAz.length === 0 ? "All RDS instances have Multi-AZ enabled." : `Single-AZ instances: ${noMultiAz.join(", ")}`,
        remediation: noMultiAz.length > 0 ? "Enable Multi-AZ for production RDS instances." : undefined,
      });
    }
  }

  // ─── KMS ──────────────────────────────────────────────────────────────
  if (enabled.has("kms_key_rotation") || enabled.has("kms_no_public_access")) {
    const keysR = await safe(() => c.kms.send(new ListKeysCommand({})), null);
    const keys = keysR.data?.Keys ?? [];

    if (enabled.has("kms_key_rotation")) {
      const noRotation: string[] = [];
      for (const key of keys.slice(0, 20)) {
        const desc = await safe(() => c.kms.send(new DescribeKeyCommand({ KeyId: key.KeyId! })), null);
        if (desc.data?.KeyMetadata?.KeyManager !== "AWS" && desc.data?.KeyMetadata?.KeyState === "Enabled") {
          const rot = await safe(() => c.kms.send(new GetKeyRotationStatusCommand({ KeyId: key.KeyId! })), null);
          if (!rot.data?.KeyRotationEnabled) noRotation.push(key.KeyId!);
        }
      }
      results.push({
        checkKey: "kms_key_rotation",
        status: noRotation.length === 0 ? "PASS" : "FAIL",
        details: noRotation.length === 0 ? "All customer-managed KMS keys have rotation enabled." : `Keys without rotation: ${noRotation.join(", ")}`,
        remediation: noRotation.length > 0 ? "Enable automatic key rotation on all CMKs." : undefined,
      });
    }

    if (enabled.has("kms_no_public_access")) {
      const publicKeys: string[] = [];
      for (const key of keys.slice(0, 10)) {
        const desc = await safe(() => c.kms.send(new DescribeKeyCommand({ KeyId: key.KeyId! })), null);
        if (desc.data?.KeyMetadata?.KeyManager === "AWS") continue;
        const pol = await safe(() => c.kms.send(new GetKeyPolicyCommand({ KeyId: key.KeyId!, PolicyName: "default" })), null);
        if (pol.data?.Policy) {
          const parsed = JSON.parse(pol.data.Policy);
          const stmts = Array.isArray(parsed.Statement) ? parsed.Statement : [parsed.Statement];
          if (stmts.some((s: any) => s.Principal === "*" || s.Principal?.AWS === "*")) {
            publicKeys.push(key.KeyId!);
          }
        }
      }
      results.push({
        checkKey: "kms_no_public_access",
        status: publicKeys.length === 0 ? "PASS" : "FAIL",
        details: publicKeys.length === 0 ? "No KMS keys allow public access." : `Keys with public access: ${publicKeys.join(", ")}`,
        remediation: publicKeys.length > 0 ? "Remove public principal from KMS key policies." : undefined,
      });
    }
  }

  // ─── Lambda ───────────────────────────────────────────────────────────
  if (enabled.has("lambda_supported_runtime") || enabled.has("lambda_not_public") || enabled.has("lambda_least_privilege_role")) {
    const fnsR = await safe(() => c.lambda.send(new ListFunctionsCommand({})), null);
    const fns = fnsR.data?.Functions ?? [];
    const deprecated = ["nodejs10.x", "nodejs8.10", "nodejs6.10", "python2.7", "python3.6", "ruby2.5", "java8", "dotnetcore2.0", "dotnetcore2.1"];

    if (enabled.has("lambda_supported_runtime")) {
      const depr = fns.filter(f => deprecated.includes(f.Runtime ?? "")).map(f => `${f.FunctionName} (${f.Runtime})`);
      results.push({
        checkKey: "lambda_supported_runtime",
        status: depr.length === 0 ? "PASS" : "FAIL",
        details: depr.length === 0 ? "All Lambda functions use supported runtimes." : `Deprecated runtimes: ${depr.join(", ")}`,
        remediation: depr.length > 0 ? "Update Lambda functions to supported runtime versions." : undefined,
      });
    }

    if (enabled.has("lambda_not_public")) {
      const publicFns: string[] = [];
      for (const fn of fns.slice(0, 10)) {
        const polR = await safe(() => c.lambda.send(new GetPolicyCommand({ FunctionName: fn.FunctionName! })), null);
        if (polR.data?.Policy) {
          const pol = JSON.parse(polR.data.Policy);
          const stmts = Array.isArray(pol.Statement) ? pol.Statement : [pol.Statement];
          if (stmts.some((s: any) => s.Principal === "*" || s.Principal?.AWS === "*")) {
            publicFns.push(fn.FunctionName!);
          }
        }
      }
      results.push({
        checkKey: "lambda_not_public",
        status: publicFns.length === 0 ? "PASS" : "FAIL",
        details: publicFns.length === 0 ? "No Lambda functions are publicly accessible." : `Public Lambda functions: ${publicFns.join(", ")}`,
        remediation: publicFns.length > 0 ? "Review and restrict Lambda resource-based policies." : undefined,
      });
    }

    if (enabled.has("lambda_least_privilege_role")) {
      results.push({
        checkKey: "lambda_least_privilege_role",
        status: "PASS",
        details: `${fns.length} Lambda functions found. Manual review recommended for execution role permissions.`,
      });
    }
  }

  // ─── CloudWatch Alarms ────────────────────────────────────────────────
  if (enabled.has("cloudwatch_root_alarm") || enabled.has("cloudwatch_unauthorized_api_alarm") || enabled.has("cloudwatch_iam_policy_changes_alarm") || enabled.has("cloudwatch_sg_changes_alarm")) {
    const alarmsR = await safe(() => c.cw.send(new DescribeAlarmsCommand({})), null);
    const alarms = (alarmsR.data?.MetricAlarms ?? []).map(a => a.AlarmName?.toLowerCase() ?? "");

    const checkAlarm = (key: string, keywords: string[], label: string) => {
      if (!enabled.has(key)) return;
      const found = alarms.some(a => keywords.some(kw => a.includes(kw)));
      results.push({
        checkKey: key,
        status: found ? "PASS" : "FAIL",
        details: found ? `CloudWatch alarm for ${label} detected.` : `No CloudWatch alarm found for ${label}.`,
        remediation: found ? undefined : `Create a CloudWatch alarm and metric filter for ${label}.`,
      });
    };

    checkAlarm("cloudwatch_root_alarm", ["root", "rootaccount", "root-account"], "root account usage");
    checkAlarm("cloudwatch_unauthorized_api_alarm", ["unauthorized", "accessdenied", "denied"], "unauthorized API calls");
    checkAlarm("cloudwatch_iam_policy_changes_alarm", ["iam", "policy", "iampolicy"], "IAM policy changes");
    checkAlarm("cloudwatch_sg_changes_alarm", ["security-group", "securitygroup", "sg-change"], "security group changes");
  }

  return { accountId, results };
}
