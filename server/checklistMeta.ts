export interface CheckMeta {
  impact: string;
  whyItMatters: string;
  fixSteps: string[];
  cliCommand?: string;
  consoleSteps?: string;
  terraformHint?: string;
  riskScore: number;
}

export const checklistMeta: Record<string, CheckMeta> = {

  // ─── IAM ──────────────────────────────────────────────────────────────────

  iam_root_mfa: {
    impact:
      "Without MFA, a compromised root password gives an attacker full control over your entire AWS account — including billing, all services, and the ability to delete everything.",
    whyItMatters:
      "The root account has unrestricted access to every AWS service and cannot be restricted by IAM policies. It is the single most powerful credential in your environment and the #1 target for credential-stuffing and phishing attacks.",
    fixSteps: [
      "Sign in to the AWS Console as the root user.",
      "Click your account name (top-right) → My Security Credentials.",
      "Expand Multi-factor authentication (MFA) and click Activate MFA.",
      "Choose Virtual MFA device and scan the QR code with an authenticator app (Google Authenticator, Authy, etc.).",
      "Enter two consecutive TOTP codes to confirm activation.",
    ],
    cliCommand:
      "aws iam get-account-summary --query 'SummaryMap.AccountMFAEnabled'",
    consoleSteps:
      "Console → My Security Credentials → Multi-factor authentication → Activate MFA",
    terraformHint:
      "Not applicable — root MFA must be configured manually via the AWS Console.",
    riskScore: 10,
  },

  iam_root_no_access_keys: {
    impact:
      "Root access keys embedded in code, CI pipelines, or leaked via a breach give attackers programmatic, unrestricted access to your entire account with no way to scope or revoke them short of deleting them.",
    whyItMatters:
      "Unlike IAM user keys, root access keys cannot be restricted by policies or SCPs. AWS explicitly recommends that root access keys should never exist; use IAM roles or least-privilege IAM users for all programmatic access.",
    fixSteps: [
      "Sign in to the AWS Console as the root user.",
      "Go to My Security Credentials → Access keys for CLI, SDK, & API access.",
      "If any active keys exist, click Delete for each one.",
      "Create an IAM user or role with the minimum permissions needed for the use case that was using the root key.",
      "Update all scripts, CI jobs, and SDKs to use the new IAM credentials.",
    ],
    cliCommand:
      "aws iam get-account-summary --query 'SummaryMap.AccountAccessKeysPresent'",
    consoleSteps:
      "Console → My Security Credentials → Access keys → Delete all keys",
    terraformHint:
      "Not applicable — root access keys cannot be managed via Terraform and must not exist.",
    riskScore: 10,
  },

  iam_password_min_length: {
    impact:
      "Short passwords are trivially brute-forced or guessed, especially when combined with credential-stuffing lists from other breaches. A weak password policy exposes every IAM console user to account takeover.",
    whyItMatters:
      "CIS AWS Foundations Benchmark and NIST 800-63B both require a minimum of 14 characters. Most compliance frameworks (SOC 2, PCI-DSS, ISO 27001) mandate a strong password policy as a baseline control.",
    fixSteps: [
      "Open the IAM console and navigate to Account Settings → Password policy.",
      "Click Edit password policy.",
      "Set Minimum password length to 14 or higher.",
      "Click Save changes.",
      "Notify users that their current password may need to be changed on next sign-in if it does not meet the new policy.",
    ],
    cliCommand:
      "aws iam get-account-password-policy --query 'PasswordPolicy.MinimumPasswordLength'",
    consoleSteps:
      "IAM Console → Account Settings → Password policy → Edit → Minimum length ≥ 14",
    terraformHint:
      "aws_iam_account_password_policy resource → minimum_password_length = 14",
    riskScore: 6,
  },

  iam_password_uppercase: {
    impact:
      "Passwords without character complexity requirements are easier to crack with dictionary and hybrid attacks, reducing effective password entropy and increasing the chance of a successful brute-force.",
    whyItMatters:
      "Requiring uppercase characters is a basic password complexity requirement mandated by PCI-DSS 8.3.6 and referenced in CIS AWS Benchmark control 1.9. It is one of several layered controls that together make brute-force attacks computationally expensive.",
    fixSteps: [
      "Open the IAM console and navigate to Account Settings → Password policy.",
      "Click Edit password policy.",
      "Check the box for Require at least one uppercase letter.",
      "Click Save changes.",
      "Optionally set a password expiry to force users to adopt the new policy.",
    ],
    cliCommand:
      "aws iam get-account-password-policy --query 'PasswordPolicy.RequireUppercaseCharacters'",
    consoleSteps:
      "IAM Console → Account Settings → Password policy → Edit → Require uppercase",
    terraformHint:
      "aws_iam_account_password_policy resource → require_uppercase_characters = true",
    riskScore: 4,
  },

  iam_password_symbols: {
    impact:
      "Without symbols, passwords have a smaller character set, making brute-force and dictionary attacks faster and cheaper to execute at scale.",
    whyItMatters:
      "Symbol requirements increase password entropy and are explicitly required by PCI-DSS 8.3.6. Combined with minimum length and other complexity rules, they form the baseline of any credible access control policy.",
    fixSteps: [
      "Open the IAM console and navigate to Account Settings → Password policy.",
      "Click Edit password policy.",
      "Check the box for Require at least one non-alphanumeric character.",
      "Click Save changes.",
      "Review existing users and optionally force a password reset via the console.",
    ],
    cliCommand:
      "aws iam get-account-password-policy --query 'PasswordPolicy.RequireSymbols'",
    consoleSteps:
      "IAM Console → Account Settings → Password policy → Edit → Require symbols",
    terraformHint:
      "aws_iam_account_password_policy resource → require_symbols = true",
    riskScore: 4,
  },

  iam_users_mfa_console: {
    impact:
      "Any IAM user with console access and no MFA can be fully compromised with a stolen or guessed password alone, potentially exposing all resources that user has permission to access.",
    whyItMatters:
      "MFA is the single most effective control against credential theft, phishing, and password spray attacks. CIS AWS Benchmark 1.10 and virtually every compliance framework require MFA for all interactive (console) users.",
    fixSteps: [
      "Run `aws iam generate-credential-report` then download and review the CSV for users where `mfa_active=false` and `password_enabled=true`.",
      "For each non-compliant user, open IAM Console → Users → select user → Security credentials tab.",
      "Under Multi-factor authentication, click Assign MFA device.",
      "Have the user scan the QR code with their authenticator app and enter two consecutive codes.",
      "Consider using an IAM policy condition `aws:MultiFactorAuthPresent: 'true'` to deny console access until MFA is enrolled.",
    ],
    cliCommand:
      "aws iam generate-credential-report && aws iam get-credential-report --query 'Content' --output text | base64 -d | grep -v ',true,' | awk -F',' '$4==\"true\" && $8==\"false\"'",
    consoleSteps:
      "IAM Console → Users → [select user] → Security credentials → Assign MFA device",
    terraformHint:
      "Enforce via aws_iam_policy with Condition: { BoolIfExists: { 'aws:MultiFactorAuthPresent': 'true' } }",
    riskScore: 9,
  },

  iam_unused_credentials_90d: {
    impact:
      "Dormant credentials are high-value targets — they typically belong to former employees or forgotten service accounts, and their compromise may go unnoticed for months because no one is watching for unexpected activity.",
    whyItMatters:
      "CIS AWS Benchmark 1.12 and 1.13 require disabling credentials unused for 90+ days. Minimising the number of active credentials reduces your attack surface and limits the blast radius if a credential is silently exfiltrated.",
    fixSteps: [
      "Run `aws iam generate-credential-report` and download the CSV.",
      "Identify rows where `password_last_used` or `access_key_1_last_used_date` is more than 90 days ago.",
      "For unused console passwords: `aws iam delete-login-profile --user-name <user>`.",
      "For unused access keys: `aws iam update-access-key --user-name <user> --access-key-id <key-id> --status Inactive`, then delete after a confirmation window.",
      "Schedule a recurring audit using AWS Config rule `iam-user-unused-credentials-check`.",
    ],
    cliCommand:
      "aws iam generate-credential-report && aws iam get-credential-report --query 'Content' --output text | base64 -d",
    consoleSteps:
      "IAM Console → Credential Report → Download → filter by last_used > 90 days",
    terraformHint:
      "Use aws_config_config_rule with managed rule iam-user-unused-credentials-check and maxCredentialUsageAge = 90",
    riskScore: 7,
  },

  iam_no_inline_user_policies: {
    impact:
      "Inline policies are invisible in standard policy searches and audits; a developer can silently grant broad permissions to a specific user that bypass your normal review process.",
    whyItMatters:
      "Managed policies are versioned, auditable, and reusable. Inline policies bypass those controls, making least-privilege enforcement harder and increasing the risk of privilege escalation going undetected. CIS AWS Benchmark 1.16 explicitly prohibits them.",
    fixSteps: [
      "List all users with inline policies: `aws iam list-users --query 'Users[*].UserName' --output text | xargs -I{} aws iam list-user-policies --user-name {}`.",
      "For each inline policy, retrieve its content: `aws iam get-user-policy --user-name <user> --policy-name <policy>`.",
      "Convert the inline policy to a managed policy: `aws iam create-policy --policy-name <name> --policy-document file://policy.json`.",
      "Attach the managed policy: `aws iam attach-user-policy --user-name <user> --policy-arn <arn>`.",
      "Remove the inline policy: `aws iam delete-user-policy --user-name <user> --policy-name <policy>`.",
    ],
    cliCommand:
      "aws iam list-users --query 'Users[*].UserName' --output text | xargs -I{} sh -c 'echo User: {}; aws iam list-user-policies --user-name {}'",
    consoleSteps:
      "IAM Console → Users → [select user] → Permissions tab → review Inline policies section",
    terraformHint:
      "Replace aws_iam_user_policy (inline) with aws_iam_policy + aws_iam_user_policy_attachment",
    riskScore: 5,
  },

  iam_access_key_rotation: {
    impact:
      "Long-lived access keys that are never rotated become increasingly dangerous over time — a key leaked months ago in a commit or log file may still be valid and exploitable today.",
    whyItMatters:
      "Regular key rotation limits the window of opportunity after a silent key compromise. CIS AWS Benchmark 1.14 requires rotation every 90 days. Many compliance auditors flag any key older than 90 days as an automatic finding.",
    fixSteps: [
      "Generate a new access key: `aws iam create-access-key --user-name <user>`.",
      "Update all applications, scripts, and CI/CD pipelines to use the new key.",
      "After verifying the new key works, deactivate the old key: `aws iam update-access-key --user-name <user> --access-key-id <old-key-id> --status Inactive`.",
      "Monitor for errors for 24–48 hours, then delete the old key: `aws iam delete-access-key --user-name <user> --access-key-id <old-key-id>`.",
      "Automate future rotation with AWS Secrets Manager or a Lambda function triggered by EventBridge on a 90-day schedule.",
    ],
    cliCommand:
      "aws iam get-credential-report --query 'Content' --output text | base64 -d | awk -F',' 'NR>1 {print $1, $11, $14}'",
    consoleSteps:
      "IAM Console → Users → [select user] → Security credentials → Access keys → check Created date",
    terraformHint:
      "Use aws_iam_access_key; manage rotation externally via AWS Secrets Manager rotation Lambda.",
    riskScore: 7,
  },

  iam_no_admin_wildcard: {
    impact:
      "Any identity (user, role, or service) with `Action: '*' / Resource: '*'` can do anything in your account — read all secrets, delete all data, create new admin users, and exfiltrate everything — with a single credential compromise.",
    whyItMatters:
      "Least-privilege is the foundational IAM principle. Wildcard admin policies negate all other access controls. CIS AWS Benchmark 1.16 and AWS Well-Architected Security Pillar both explicitly prohibit them. A single compromised identity with this policy can result in full account takeover.",
    fixSteps: [
      "Find all policies with wildcard admin: `aws iam list-policies --scope Local --query 'Policies[*].Arn' --output text | xargs -I{} aws iam get-policy-version --policy-arn {} --version-id v1 --query 'PolicyVersion.Document'`.",
      "Identify what the identity actually needs — review CloudTrail logs for the past 90 days to see which actions it actually called.",
      "Rewrite the policy to allow only the specific actions and resources required.",
      "For the AWS-managed `AdministratorAccess` policy, restrict its attachment to only break-glass emergency roles, not day-to-day users.",
      "Enable IAM Access Analyzer to continuously flag any new policies that grant broad access.",
    ],
    cliCommand:
      "aws iam list-policies --scope Local --only-attached | jq '.Policies[].Arn' | xargs -I{} aws iam get-policy --policy-arn {}",
    consoleSteps:
      "IAM Console → Policies → filter by Type: Customer managed → review each policy document for Action: * / Resource: *",
    terraformHint:
      "Audit all aws_iam_policy_document data sources for statement with actions = [\"*\"] and resources = [\"*\"]",
    riskScore: 10,
  },

  // ─── S3 ───────────────────────────────────────────────────────────────────

  s3_block_public_access: {
    impact:
      "A single misconfigured bucket policy or ACL can expose gigabytes of sensitive data — customer PII, database backups, source code — to the public internet with no authentication required.",
    whyItMatters:
      "AWS S3 Block Public Access is a guardrail that overrides any bucket-level or object-level setting that would otherwise make data public. Enabling it at the account level is the most reliable way to prevent accidental public exposure, regardless of what individual developers configure.",
    fixSteps: [
      "Enable at account level: `aws s3control put-public-access-block --account-id <account-id> --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true`.",
      "Also enable per bucket for defence-in-depth: `aws s3api put-public-access-block --bucket <bucket-name> --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true`.",
      "Verify: `aws s3api get-public-access-block --bucket <bucket-name>`.",
      "For buckets that legitimately host public content (e.g. a static website), use CloudFront as the origin with an OAI/OAC instead of making the bucket public.",
      "Enable AWS Config rule `s3-bucket-level-public-access-prohibited` to catch future violations.",
    ],
    cliCommand:
      "aws s3api get-public-access-block --bucket <bucket-name>",
    consoleSteps:
      "S3 Console → [bucket] → Permissions → Block public access → Edit → enable all four options",
    terraformHint:
      "aws_s3_bucket_public_access_block resource → block_public_acls = true, ignore_public_acls = true, block_public_policy = true, restrict_public_buckets = true",
    riskScore: 10,
  },

  s3_versioning_enabled: {
    impact:
      "Without versioning, a ransomware attack, accidental `aws s3 rm`, or a buggy deployment pipeline that overwrites objects can result in permanent, unrecoverable data loss.",
    whyItMatters:
      "S3 versioning retains all versions of every object, enabling recovery from accidental deletion or overwrite. It is also required by many compliance frameworks (PCI-DSS, HIPAA) to maintain data integrity and audit trails.",
    fixSteps: [
      "Enable versioning: `aws s3api put-bucket-versioning --bucket <bucket-name> --versioning-configuration Status=Enabled`.",
      "Verify: `aws s3api get-bucket-versioning --bucket <bucket-name>`.",
      "Configure an S3 Lifecycle rule to expire old versions after a retention period to manage storage costs.",
      "Enable MFA Delete on buckets containing critical data to require a second factor before permanently deleting versions.",
      "Add an S3 Object Lock policy for compliance buckets where immutability is required.",
    ],
    cliCommand:
      "aws s3api get-bucket-versioning --bucket <bucket-name>",
    consoleSteps:
      "S3 Console → [bucket] → Properties → Bucket Versioning → Edit → Enable",
    terraformHint:
      "aws_s3_bucket_versioning resource → versioning_configuration { status = \"Enabled\" }",
    riskScore: 6,
  },

  s3_encryption_enabled: {
    impact:
      "Unencrypted data at rest in S3 means anyone who gains access to the underlying storage — through an AWS-side breach, a misconfigured bucket, or a malicious insider — can read the data in plaintext.",
    whyItMatters:
      "Encryption at rest is required by HIPAA, PCI-DSS, FedRAMP, and SOC 2 Type II. SSE-KMS provides an additional audit trail through CloudTrail (every decrypt is logged), while SSE-S3 is the minimum baseline.",
    fixSteps: [
      "Set a default encryption policy on the bucket: `aws s3api put-bucket-encryption --bucket <bucket-name> --server-side-encryption-configuration '{\"Rules\":[{\"ApplyServerSideEncryptionByDefault\":{\"SSEAlgorithm\":\"aws:kms\",\"KMSMasterKeyID\":\"<key-arn>\"}}]}'`.",
      "Verify: `aws s3api get-bucket-encryption --bucket <bucket-name>`.",
      "Enforce encryption in transit by adding a bucket policy that denies requests where `aws:SecureTransport = false`.",
      "For SSE-KMS, ensure the KMS key policy grants access to the correct IAM principals only.",
      "Enable AWS Config rule `s3-bucket-server-side-encryption-enabled` to monitor compliance continuously.",
    ],
    cliCommand:
      "aws s3api get-bucket-encryption --bucket <bucket-name>",
    consoleSteps:
      "S3 Console → [bucket] → Properties → Default encryption → Edit → SSE-S3 or SSE-KMS",
    terraformHint:
      "aws_s3_bucket_server_side_encryption_configuration resource → rule → apply_server_side_encryption_by_default { sse_algorithm = \"aws:kms\" }",
    riskScore: 7,
  },

  s3_logging_enabled: {
    impact:
      "Without access logs, you have no way to determine who accessed your bucket, when they accessed it, what they downloaded, or whether a data exfiltration event occurred — making incident response and forensic investigation impossible.",
    whyItMatters:
      "S3 server access logging is a foundational audit control required by PCI-DSS 10.x, HIPAA, and SOC 2. It provides a record of all requests including the requester IP, action, and response code, enabling detection of suspicious access patterns.",
    fixSteps: [
      "Create a dedicated logging bucket (e.g. `my-bucket-access-logs`) in the same region.",
      "Enable logging on the source bucket: `aws s3api put-bucket-logging --bucket <source-bucket> --bucket-logging-status '{\"LoggingEnabled\":{\"TargetBucket\":\"<log-bucket>\",\"TargetPrefix\":\"<source-bucket>/\"}}'`.",
      "Verify: `aws s3api get-bucket-logging --bucket <source-bucket>`.",
      "Set a Lifecycle policy on the logging bucket to transition logs to S3 Glacier after 90 days and expire after your compliance retention period.",
      "Consider enabling AWS CloudTrail data events for S3 instead, as they provide more granular detail and integrate with CloudWatch Logs.",
    ],
    cliCommand:
      "aws s3api get-bucket-logging --bucket <bucket-name>",
    consoleSteps:
      "S3 Console → [bucket] → Properties → Server access logging → Edit → Enable, specify target bucket",
    terraformHint:
      "aws_s3_bucket_logging resource → target_bucket and target_prefix attributes",
    riskScore: 5,
  },

  s3_no_public_acl: {
    impact:
      "A bucket or object ACL that grants `READ` or `WRITE` to `AllUsers` or `AuthenticatedUsers` exposes data to the entire internet or every AWS account globally, regardless of bucket policies or Block Public Access settings.",
    whyItMatters:
      "Public ACLs have been the root cause of many high-profile data breaches. Even if Block Public Access is enabled, auditors treat any existing public ACL as a control failure. CIS AWS Benchmark 2.1.5 requires that no buckets have public ACLs.",
    fixSteps: [
      "Check bucket ACL: `aws s3api get-bucket-acl --bucket <bucket-name>`.",
      "Remove any grants to `http://acs.amazonaws.com/groups/global/AllUsers` or `AuthenticatedUsers` by re-setting the ACL to private: `aws s3api put-bucket-acl --bucket <bucket-name> --acl private`.",
      "Check and fix object-level ACLs: `aws s3api list-objects-v2 --bucket <bucket-name> | jq -r '.Contents[].Key' | xargs -I{} aws s3api put-object-acl --bucket <bucket-name> --key {} --acl private`.",
      "Enable Block Public Access at the account level to prevent future public ACL assignments.",
      "Enable AWS Config rule `s3-bucket-public-read-prohibited` and `s3-bucket-public-write-prohibited`.",
    ],
    cliCommand:
      "aws s3api get-bucket-acl --bucket <bucket-name>",
    consoleSteps:
      "S3 Console → [bucket] → Permissions → Access control list (ACL) → Edit → remove public grants",
    terraformHint:
      "aws_s3_bucket_acl resource → acl = \"private\"; also set aws_s3_bucket_public_access_block",
    riskScore: 10,
  },

  // ─── CloudTrail ───────────────────────────────────────────────────────────

  cloudtrail_all_regions: {
    impact:
      "If CloudTrail is only enabled in some regions, an attacker can conduct reconnaissance, create IAM users, or exfiltrate data from an unmonitored region with no audit trail — a blind spot that makes breach detection and forensics impossible.",
    whyItMatters:
      "CIS AWS Benchmark 3.1 and AWS Foundational Security Best Practices both require a multi-region trail. Without complete coverage, you cannot meet the audit logging requirements of SOC 2, PCI-DSS 10, or HIPAA.",
    fixSteps: [
      "Create a new trail with multi-region enabled: `aws cloudtrail create-trail --name my-org-trail --s3-bucket-name <log-bucket> --is-multi-region-trail --include-global-service-events`.",
      "Start logging: `aws cloudtrail start-logging --name my-org-trail`.",
      "For multi-account environments, create an organisation trail in the management account: add `--is-organization-trail` to the create command.",
      "Verify: `aws cloudtrail describe-trails --include-shadow-trails false --query 'trailList[*].{Name:Name,MultiRegion:IsMultiRegionTrail}'`.",
      "Enable CloudTrail Insights on the trail to detect unusual activity patterns automatically.",
    ],
    cliCommand:
      "aws cloudtrail describe-trails --include-shadow-trails false --query 'trailList[*].{Name:Name,MultiRegion:IsMultiRegionTrail,Logging:HasCustomEventSelectors}'",
    consoleSteps:
      "CloudTrail Console → Trails → Create trail → enable Apply trail to all regions",
    terraformHint:
      "aws_cloudtrail resource → is_multi_region_trail = true, include_global_service_events = true",
    riskScore: 9,
  },

  cloudtrail_log_validation: {
    impact:
      "Without log file validation, an attacker with write access to the S3 log bucket can delete or modify log files to cover their tracks, making forensic investigation unreliable or impossible.",
    whyItMatters:
      "CloudTrail log file integrity validation uses SHA-256 hashing and RSA digital signatures to detect any tampering, deletion, or modification of log files after delivery. This is required by PCI-DSS 10.5 and is a key control for maintaining a tamper-evident audit trail.",
    fixSteps: [
      "Enable validation on an existing trail: `aws cloudtrail update-trail --name <trail-name> --enable-log-file-validation`.",
      "Verify the setting: `aws cloudtrail describe-trails --query 'trailList[*].{Name:Name,Validation:LogFileValidationEnabled}'`.",
      "To validate existing log files: `aws cloudtrail validate-logs --trail-arn <trail-arn> --start-time <ISO-8601-timestamp>`.",
      "Ensure the S3 bucket has a bucket policy that denies `s3:DeleteObject` except from authorised principals.",
      "Enable S3 Object Lock on the log bucket in Compliance mode for immutable retention.",
    ],
    cliCommand:
      "aws cloudtrail describe-trails --query 'trailList[*].{Name:Name,LogFileValidation:LogFileValidationEnabled}'",
    consoleSteps:
      "CloudTrail Console → Trails → [select trail] → Edit → Log file validation → Enabled",
    terraformHint:
      "aws_cloudtrail resource → enable_log_file_validation = true",
    riskScore: 7,
  },

  cloudtrail_cloudwatch_integration: {
    impact:
      "Without CloudWatch Logs integration, CloudTrail events are write-only to S3 — you can query them after the fact but cannot trigger real-time alerts on suspicious activity like root login, IAM changes, or failed API calls.",
    whyItMatters:
      "CloudWatch integration enables metric filters and alarms on specific CloudTrail event patterns, which is the foundation of the CIS AWS Benchmark alarm controls (3.1–3.14). It transforms passive logging into active threat detection.",
    fixSteps: [
      "Create a CloudWatch Logs log group: `aws logs create-log-group --log-group-name CloudTrail/DefaultLogGroup`.",
      "Create an IAM role that allows CloudTrail to write to CloudWatch Logs (use the trust policy for cloudtrail.amazonaws.com).",
      "Update the trail: `aws cloudtrail update-trail --name <trail-name> --cloud-watch-logs-log-group-arn <log-group-arn> --cloud-watch-logs-role-arn <role-arn>`.",
      "Verify: `aws cloudtrail describe-trails --query 'trailList[*].CloudWatchLogsLogGroupArn'`.",
      "Set the log group retention: `aws logs put-retention-policy --log-group-name CloudTrail/DefaultLogGroup --retention-in-days 365`.",
    ],
    cliCommand:
      "aws cloudtrail describe-trails --query 'trailList[*].{Name:Name,CWLogGroup:CloudWatchLogsLogGroupArn}'",
    consoleSteps:
      "CloudTrail Console → Trails → [select trail] → Edit → CloudWatch Logs → configure log group and IAM role",
    terraformHint:
      "aws_cloudtrail resource → cloud_watch_logs_group_arn and cloud_watch_logs_role_arn attributes",
    riskScore: 6,
  },

  cloudtrail_s3_not_public: {
    impact:
      "A publicly accessible CloudTrail log bucket exposes your entire API call history — including IAM role ARNs, resource names, IP addresses, and account structure — giving attackers a detailed map of your environment to plan targeted attacks.",
    whyItMatters:
      "CloudTrail logs are some of the most sensitive metadata in your account. CIS AWS Benchmark 3.3 explicitly requires that the S3 bucket used for CloudTrail storage is not publicly accessible. Exposure of these logs also constitutes a data breach in regulated environments.",
    fixSteps: [
      "Identify the CloudTrail S3 bucket: `aws cloudtrail describe-trails --query 'trailList[*].S3BucketName'`.",
      "Enable Block Public Access on the bucket: `aws s3api put-public-access-block --bucket <log-bucket> --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true`.",
      "Check the bucket policy for any `Principal: '*'` statements and remove them.",
      "Set the bucket ACL to private: `aws s3api put-bucket-acl --bucket <log-bucket> --acl private`.",
      "Enable access logging on the log bucket itself and set up a CloudWatch alarm for any GetObject calls originating outside your account.",
    ],
    cliCommand:
      "aws cloudtrail describe-trails --query 'trailList[*].S3BucketName' --output text | xargs -I{} aws s3api get-public-access-block --bucket {}",
    consoleSteps:
      "S3 Console → [cloudtrail log bucket] → Permissions → Block public access → enable all; review bucket policy",
    terraformHint:
      "aws_s3_bucket_public_access_block on the CloudTrail bucket; audit aws_s3_bucket_policy for Principal: *",
    riskScore: 9,
  },

  // ─── EC2 ──────────────────────────────────────────────────────────────────

  ec2_no_unrestricted_ssh: {
    impact:
      "An SSH port open to 0.0.0.0/0 will be continuously probed by automated bots within minutes of being exposed. A weak password, default credential, or unpatched SSH daemon vulnerability can result in full server compromise.",
    whyItMatters:
      "Unrestricted SSH is one of the most exploited attack vectors in cloud environments. CIS AWS Benchmark 5.2 requires this to be remediated. Restricting SSH to specific CIDR blocks, a VPN, or AWS Systems Manager Session Manager eliminates this exposure entirely.",
    fixSteps: [
      "Identify offending security groups: `aws ec2 describe-security-groups --filters Name=ip-permission.from-port,Values=22 Name=ip-permission.cidr,Values=0.0.0.0/0 --query 'SecurityGroups[*].GroupId'`.",
      "Revoke the open rule: `aws ec2 revoke-security-group-ingress --group-id <sg-id> --protocol tcp --port 22 --cidr 0.0.0.0/0`.",
      "Replace with a specific CIDR for your corporate NAT/VPN: `aws ec2 authorize-security-group-ingress --group-id <sg-id> --protocol tcp --port 22 --cidr <your-vpn-cidr>`.",
      "Prefer AWS Systems Manager Session Manager over SSH entirely — it requires no open inbound port.",
      "Enable AWS Config rule `restricted-ssh` to automatically detect future violations.",
    ],
    cliCommand:
      "aws ec2 describe-security-groups --filters Name=ip-permission.from-port,Values=22 Name=ip-permission.cidr,Values=0.0.0.0/0 --query 'SecurityGroups[*].{ID:GroupId,Name:GroupName}'",
    consoleSteps:
      "EC2 Console → Security Groups → filter for port 22 from 0.0.0.0/0 → Edit inbound rules → restrict CIDR",
    terraformHint:
      "In aws_security_group ingress block, replace cidr_blocks = [\"0.0.0.0/0\"] with your specific IP range for port 22",
    riskScore: 9,
  },

  ec2_no_unrestricted_rdp: {
    impact:
      "RDP exposed to the internet is the primary entry point for ransomware gangs. Automated scanners find open port 3389 within seconds, and credential brute-force, BlueKeep-style vulnerabilities, and stolen credentials can all lead to immediate full host compromise.",
    whyItMatters:
      "RDP brute-force is consistently the #1 or #2 initial access vector in ransomware incidents according to CISA advisories. CIS AWS Benchmark 5.3 explicitly prohibits unrestricted RDP. Restricting access to VPN CIDRs or using AWS Systems Manager Fleet Manager eliminates this attack surface.",
    fixSteps: [
      "Find offending security groups: `aws ec2 describe-security-groups --filters Name=ip-permission.from-port,Values=3389 Name=ip-permission.cidr,Values=0.0.0.0/0 --query 'SecurityGroups[*].GroupId'`.",
      "Revoke the open rule: `aws ec2 revoke-security-group-ingress --group-id <sg-id> --protocol tcp --port 3389 --cidr 0.0.0.0/0`.",
      "Add a restricted rule for your corporate IP range: `aws ec2 authorize-security-group-ingress --group-id <sg-id> --protocol tcp --port 3389 --cidr <your-corp-cidr>`.",
      "Evaluate replacing direct RDP with AWS Systems Manager Fleet Manager, which provides RDP over SSM without requiring port 3389.",
      "Enable AWS Config rule `restricted-common-ports` to alert on future violations.",
    ],
    cliCommand:
      "aws ec2 describe-security-groups --filters Name=ip-permission.from-port,Values=3389 Name=ip-permission.cidr,Values=0.0.0.0/0 --query 'SecurityGroups[*].{ID:GroupId,Name:GroupName}'",
    consoleSteps:
      "EC2 Console → Security Groups → filter for port 3389 from 0.0.0.0/0 → Edit inbound rules → restrict CIDR",
    terraformHint:
      "In aws_security_group ingress block, replace cidr_blocks = [\"0.0.0.0/0\"] with your corporate CIDR for port 3389",
    riskScore: 10,
  },

  ec2_default_sg_restricted: {
    impact:
      "Any EC2 instance, Lambda function, or RDS database accidentally launched without an explicitly assigned security group will inherit the default security group's rules. If that group allows all traffic, those resources are immediately exposed.",
    whyItMatters:
      "The default security group is often misconfigured by accident or forgotten. CIS AWS Benchmark 5.4 requires it to have no inbound or outbound rules. Restricting it ensures that accidental launches with the default SG fail-secure rather than fail-open.",
    fixSteps: [
      "List default SGs across all VPCs: `aws ec2 describe-security-groups --filters Name=group-name,Values=default --query 'SecurityGroups[*].{VPC:VpcId,ID:GroupId}'`.",
      "Remove all inbound rules: `aws ec2 revoke-security-group-ingress --group-id <sg-id> --ip-permissions <$(aws ec2 describe-security-groups --group-ids <sg-id> --query 'SecurityGroups[0].IpPermissions')>`.",
      "Remove all outbound rules (except default allow-all which must be explicitly deleted): `aws ec2 revoke-security-group-egress --group-id <sg-id> --ip-permissions '[{\"IpProtocol\":\"-1\",\"IpRanges\":[{\"CidrIp\":\"0.0.0.0/0\"}]}]'`.",
      "Verify no EC2 instances are using the default SG as their only SG before removing rules.",
      "Enable AWS Config rule `vpc-default-security-group-closed` for ongoing enforcement.",
    ],
    cliCommand:
      "aws ec2 describe-security-groups --filters Name=group-name,Values=default --query 'SecurityGroups[*].{VPC:VpcId,ID:GroupId,InboundRules:IpPermissions}'",
    consoleSteps:
      "EC2 Console → Security Groups → filter Name = default → Edit inbound rules and outbound rules → delete all rules",
    terraformHint:
      "aws_default_security_group resource with no ingress or egress blocks (explicitly removes all rules)",
    riskScore: 7,
  },

  ec2_ebs_encrypted: {
    impact:
      "Unencrypted EBS volumes can be detached from an instance and mounted to a rogue instance by anyone with sufficient EC2 permissions — exposing all data on the disk, including OS credentials, application secrets, and customer data.",
    whyItMatters:
      "EBS encryption is required by HIPAA, PCI-DSS, FedRAMP, and SOC 2. It is also a foundational control that protects data when snapshots are shared accidentally or volumes are not properly deleted. AWS KMS integration gives you a full audit trail of every decrypt operation.",
    fixSteps: [
      "Enable default EBS encryption for new volumes at the account level: `aws ec2 enable-ebs-encryption-by-default --region <region>`.",
      "Verify the setting: `aws ec2 get-ebs-encryption-by-default`.",
      "For existing unencrypted volumes, create a snapshot: `aws ec2 create-snapshot --volume-id <vol-id> --description 'pre-encryption snapshot'`.",
      "Copy the snapshot with encryption enabled: `aws ec2 copy-snapshot --source-region <region> --source-snapshot-id <snap-id> --encrypted --kms-key-id <key-arn>`.",
      "Create a new volume from the encrypted snapshot, stop the instance, detach the old volume, attach the new one, and delete the old volume.",
    ],
    cliCommand:
      "aws ec2 describe-volumes --query 'Volumes[?Encrypted==`false`].{ID:VolumeId,State:State,Instance:Attachments[0].InstanceId}'",
    consoleSteps:
      "EC2 Console → Volumes → filter Encrypted = Not encrypted → for each volume, create encrypted snapshot copy",
    terraformHint:
      "aws_ebs_volume resource → encrypted = true, kms_key_id = <kms-key-arn>; aws_ebs_default_kms_key_id for account default",
    riskScore: 7,
  },

  ec2_public_ip_review: {
    impact:
      "Every EC2 instance with a public IP is directly reachable from the internet. A single unpatched service, misconfigured firewall, or exposed debug endpoint on any of these instances can serve as the entry point for a breach.",
    whyItMatters:
      "Unnecessary public IPs expand your internet-facing attack surface. Best practice (AWS Well-Architected, NIST 800-53 SC-7) is to place all instances in private subnets and route internet traffic through load balancers and NAT gateways. Each public IP should have an explicit business justification.",
    fixSteps: [
      "List all instances with public IPs: `aws ec2 describe-instances --filters Name=instance-state-name,Values=running --query 'Reservations[*].Instances[?PublicIpAddress!=null].{ID:InstanceId,IP:PublicIpAddress,Name:Tags[?Key==Name]|[0].Value}'`.",
      "For each instance, determine if the public IP is intentional (e.g. bastion host, NAT instance, public web server behind an ALB).",
      "Move unnecessary public instances to private subnets: stop the instance, create a new ENI in a private subnet, and re-launch.",
      "For instances that need internet-facing access, put them behind an Application Load Balancer in a public subnet and move the instances to private subnets.",
      "Disable auto-assign public IP on subnets that should only contain private instances: `aws ec2 modify-subnet-attribute --subnet-id <subnet-id> --no-map-public-ip-on-launch`.",
    ],
    cliCommand:
      "aws ec2 describe-instances --filters Name=instance-state-name,Values=running --query 'Reservations[*].Instances[?PublicIpAddress!=null].{ID:InstanceId,PublicIP:PublicIpAddress}'",
    consoleSteps:
      "EC2 Console → Instances → add column Public IPv4 address → review each instance with a public IP",
    terraformHint:
      "aws_instance resource → associate_public_ip_address = false; aws_subnet → map_public_ip_on_launch = false",
    riskScore: 6,
  },

  // ─── VPC ──────────────────────────────────────────────────────────────────

  vpc_flow_logs_enabled: {
    impact:
      "Without VPC Flow Logs, you have no visibility into network traffic patterns, cannot detect lateral movement between instances, and cannot determine the source or scope of a network-level incident after the fact.",
    whyItMatters:
      "VPC Flow Logs capture metadata for all accepted and rejected traffic in your VPC, which is essential for network forensics, intrusion detection, and anomaly analysis. They are required by CIS AWS Benchmark 2.9, PCI-DSS 10.2, and NIST 800-53 AU-2.",
    fixSteps: [
      "Create a CloudWatch Logs group: `aws logs create-log-group --log-group-name /vpc/flowlogs`.",
      "Create an IAM role allowing the VPC Flow Logs service to publish logs.",
      "Enable flow logs for a VPC: `aws ec2 create-flow-logs --resource-type VPC --resource-ids <vpc-id> --traffic-type ALL --log-destination-type cloud-watch-logs --log-group-name /vpc/flowlogs --deliver-logs-permission-arn <role-arn>`.",
      "Verify: `aws ec2 describe-flow-logs --filter Name=resource-id,Values=<vpc-id>`.",
      "Consider sending flow logs to S3 as well for long-term retention and Athena querying.",
    ],
    cliCommand:
      "aws ec2 describe-flow-logs --query 'FlowLogs[*].{VPC:ResourceId,Status:FlowLogStatus,Destination:LogDestination}'",
    consoleSteps:
      "VPC Console → Your VPCs → [select VPC] → Flow logs tab → Create flow log",
    terraformHint:
      "aws_flow_log resource → vpc_id, traffic_type = \"ALL\", log_destination_type, log_destination",
    riskScore: 7,
  },

  vpc_default_not_in_use: {
    impact:
      "Resources deployed to the default VPC often lack proper network segmentation, private subnets, and VPC endpoint configurations — they are typically more permissive than purpose-built VPCs and increase your blast radius in the event of a compromise.",
    whyItMatters:
      "The default VPC is created automatically in every region and its subnets auto-assign public IPs by default. CIS AWS Benchmark 5.1 recommends not using the default VPC for production workloads. Using purpose-built VPCs enforces deliberate network design.",
    fixSteps: [
      "List resources in the default VPC: `aws ec2 describe-instances --filters Name=vpc-id,Values=<default-vpc-id> --query 'Reservations[*].Instances[*].InstanceId'`.",
      "Migrate all found resources to a purpose-built VPC with proper subnet segmentation.",
      "Once empty, remove all subnets, internet gateway, and route table associations from the default VPC.",
      "Optionally delete the default VPC: `aws ec2 delete-vpc --vpc-id <default-vpc-id>` (note: this cannot be undone and AWS Support is required to recreate it).",
      "Consider using an AWS Service Control Policy (SCP) to deny `ec2:RunInstances` when the target VPC is the default VPC.",
    ],
    cliCommand:
      "aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[*].{VpcId:VpcId,CIDR:CidrBlock,Default:IsDefault}'",
    consoleSteps:
      "VPC Console → Your VPCs → filter Default VPC = Yes → check for associated resources",
    terraformHint:
      "aws_default_vpc resource → manage explicitly; avoid deploying aws_instance or RDS into default VPC by omitting vpc_security_group_ids defaults",
    riskScore: 5,
  },

  vpc_nacl_outbound: {
    impact:
      "Unrestricted NACL outbound rules allow compromised instances to exfiltrate data, communicate with command-and-control servers, or perform lateral attacks against external targets without any network-layer control.",
    whyItMatters:
      "Network ACLs are stateless and provide subnet-level defence-in-depth beyond security groups. Unrestricted outbound rules (all traffic on all ports) eliminate the value of the NACL as a security control. Egress filtering is required by NIST 800-53 SC-7(5) and PCI-DSS 1.3.",
    fixSteps: [
      "List all NACLs with unrestricted outbound: `aws ec2 describe-network-acls --query 'NetworkAcls[*].{ID:NetworkAclId,Egress:Entries[?Egress==`true`]}'`.",
      "Identify which ports and protocols are legitimately needed by the subnet (e.g. 443 to internet, 5432 to RDS subnet).",
      "Replace the allow-all rule with specific allow rules per destination and protocol.",
      "Add an explicit deny-all rule at the end (rule number 32767 or the last rule) for any traffic not matching the allow rules.",
      "Test application connectivity thoroughly after applying changes, as NACLs are stateless and require both inbound and outbound rules for TCP connections.",
    ],
    cliCommand:
      "aws ec2 describe-network-acls --query 'NetworkAcls[*].{ID:NetworkAclId,VPC:VpcId,EgressRules:Entries[?Egress==`true`]}'",
    consoleSteps:
      "VPC Console → Network ACLs → [select NACL] → Outbound rules tab → review and restrict allow-all rules",
    terraformHint:
      "aws_network_acl_rule resources with egress = true; avoid protocol = \"-1\" (all traffic) with cidr_block = \"0.0.0.0/0\"",
    riskScore: 5,
  },

  // ─── RDS ──────────────────────────────────────────────────────────────────

  rds_not_public: {
    impact:
      "A publicly accessible RDS instance can be directly attacked from the internet — credential brute-force, SQL injection via exposed endpoints, and exploitation of database engine vulnerabilities are all possible without traversing any other network control.",
    whyItMatters:
      "Database instances should never be directly internet-facing. All database access should flow through application tiers within the same VPC. Public RDS instances violate CIS AWS Benchmark 6.2 and are an automatic finding in PCI-DSS, HIPAA, and SOC 2 audits.",
    fixSteps: [
      "Check which instances are public: `aws rds describe-db-instances --query 'DBInstances[?PubliclyAccessible==`true`].{ID:DBInstanceIdentifier,Endpoint:Endpoint.Address}'`.",
      "Modify the instance: `aws rds modify-db-instance --db-instance-identifier <identifier> --no-publicly-accessible --apply-immediately`.",
      "Ensure the instance's security group only allows inbound traffic from the application-tier security group, not from 0.0.0.0/0.",
      "Move the instance to a private subnet group if it is currently in a public subnet.",
      "Use AWS RDS Proxy or an application load balancer to expose database access to the application tier without making the RDS endpoint public.",
    ],
    cliCommand:
      "aws rds describe-db-instances --query 'DBInstances[*].{ID:DBInstanceIdentifier,Public:PubliclyAccessible,Status:DBInstanceStatus}'",
    consoleSteps:
      "RDS Console → Databases → [select instance] → Modify → Connectivity → Public access → No → Apply immediately",
    terraformHint:
      "aws_db_instance resource → publicly_accessible = false",
    riskScore: 10,
  },

  rds_encrypted: {
    impact:
      "Unencrypted RDS instances expose database files, automated backups, and snapshots in plaintext. A snapshot inadvertently shared with the wrong account or an AWS storage-level incident would result in full data exposure.",
    whyItMatters:
      "RDS encryption at rest protects database files, backups, read replicas, and snapshots. It is required by HIPAA, PCI-DSS, FedRAMP, and SOC 2 Type II. Encryption cannot be enabled on a running RDS instance — it must be done via snapshot copy.",
    fixSteps: [
      "Check encryption status: `aws rds describe-db-instances --query 'DBInstances[*].{ID:DBInstanceIdentifier,Encrypted:StorageEncrypted}'`.",
      "Take a snapshot of the unencrypted instance: `aws rds create-db-snapshot --db-instance-identifier <id> --db-snapshot-identifier <id>-unencrypted-snap`.",
      "Copy the snapshot with encryption: `aws rds copy-db-snapshot --source-db-snapshot-identifier <snap-arn> --target-db-snapshot-identifier <id>-encrypted-snap --kms-key-id <key-arn>`.",
      "Restore a new instance from the encrypted snapshot: `aws rds restore-db-instance-from-db-snapshot --db-instance-identifier <new-id> --db-snapshot-identifier <id>-encrypted-snap`.",
      "Update your connection strings to point to the new instance, then decommission the unencrypted one.",
    ],
    cliCommand:
      "aws rds describe-db-instances --query 'DBInstances[*].{ID:DBInstanceIdentifier,Encrypted:StorageEncrypted,Engine:Engine}'",
    consoleSteps:
      "RDS Console → Databases → [select instance] → Configuration tab → check Encryption (must be done at creation or via snapshot restore)",
    terraformHint:
      "aws_db_instance resource → storage_encrypted = true, kms_key_id = <kms-key-arn>",
    riskScore: 8,
  },

  rds_auto_backup: {
    impact:
      "Without automated backups, any data corruption, accidental deletion, ransomware attack, or database engine failure could result in permanent, irrecoverable data loss with no point-in-time restore capability.",
    whyItMatters:
      "Automated backups enable point-in-time recovery (PITR) for RDS, allowing restoration to any second within the retention window. A retention period of at least 7 days is required by most compliance frameworks and AWS CIS Benchmark 6.1.",
    fixSteps: [
      "Enable backups with a 7-day retention: `aws rds modify-db-instance --db-instance-identifier <id> --backup-retention-period 7 --preferred-backup-window 02:00-03:00 --apply-immediately`.",
      "Verify: `aws rds describe-db-instances --db-instance-identifier <id> --query 'DBInstances[0].BackupRetentionPeriod'`.",
      "For critical databases, increase retention to 14–35 days.",
      "Test your restore process by creating a new instance from a snapshot in a non-production environment.",
      "Enable AWS Backup to centralise backup management and apply retention policies consistently across all RDS instances.",
    ],
    cliCommand:
      "aws rds describe-db-instances --query 'DBInstances[*].{ID:DBInstanceIdentifier,BackupRetention:BackupRetentionPeriod,BackupWindow:PreferredBackupWindow}'",
    consoleSteps:
      "RDS Console → Databases → [select instance] → Modify → Backup → Backup retention period → 7+ days",
    terraformHint:
      "aws_db_instance resource → backup_retention_period = 7, backup_window = \"02:00-03:00\"",
    riskScore: 7,
  },

  rds_multi_az: {
    impact:
      "A single-AZ RDS instance has no automatic failover. An AZ outage, hardware failure, or maintenance event will result in downtime while the instance is recovered — typically 2–10 minutes but potentially much longer for large databases.",
    whyItMatters:
      "Multi-AZ creates a synchronous standby replica in a second AZ and automatically fails over in 60–120 seconds with no manual intervention. It is the primary high-availability mechanism for RDS and is required for any production workload with an SLA.",
    fixSteps: [
      "Enable Multi-AZ: `aws rds modify-db-instance --db-instance-identifier <id> --multi-az --apply-immediately`.",
      "Note: applying immediately triggers a brief outage while the standby is created. Schedule this during a maintenance window if possible.",
      "Verify: `aws rds describe-db-instances --db-instance-identifier <id> --query 'DBInstances[0].MultiAZ'`.",
      "Test failover in a staging environment: `aws rds reboot-db-instance --db-instance-identifier <id> --force-failover`.",
      "Monitor the failover via CloudWatch metric `FailedSQLServerAgentJobsCount` or by observing the endpoint DNS change.",
    ],
    cliCommand:
      "aws rds describe-db-instances --query 'DBInstances[*].{ID:DBInstanceIdentifier,MultiAZ:MultiAZ,Engine:Engine}'",
    consoleSteps:
      "RDS Console → Databases → [select instance] → Modify → Availability & durability → Multi-AZ deployment → Yes",
    terraformHint:
      "aws_db_instance resource → multi_az = true",
    riskScore: 5,
  },

  // ─── KMS ──────────────────────────────────────────────────────────────────

  kms_key_rotation: {
    impact:
      "If a KMS key is compromised and rotation is not enabled, all data encrypted with that key — including S3 objects, EBS volumes, RDS databases, and Secrets Manager secrets — remains vulnerable indefinitely until you manually re-encrypt everything.",
    whyItMatters:
      "Annual key rotation is required by NIST 800-57 and PCI-DSS 3.6.4. AWS KMS automatic rotation generates a new key material version each year while keeping old versions available for decryption of previously encrypted data — making rotation transparent to applications.",
    fixSteps: [
      "List CMKs without rotation: `aws kms list-keys --query 'Keys[*].KeyId' --output text | xargs -I{} sh -c 'echo KeyId: {}; aws kms get-key-rotation-status --key-id {}'`.",
      "Enable rotation: `aws kms enable-key-rotation --key-id <key-id>`.",
      "Verify: `aws kms get-key-rotation-status --key-id <key-id>`.",
      "Note: automatic rotation is only available for symmetric customer-managed keys. AWS-managed keys rotate automatically every 3 years. Asymmetric keys must be rotated manually.",
      "For manual rotation of asymmetric keys, create a new key, update all key aliases to point to the new key, and re-encrypt sensitive data.",
    ],
    cliCommand:
      "aws kms list-keys --query 'Keys[*].KeyId' --output text | xargs -I{} aws kms get-key-rotation-status --key-id {}",
    consoleSteps:
      "KMS Console → Customer managed keys → [select key] → Key rotation tab → Automatically rotate this KMS key every year → Save",
    terraformHint:
      "aws_kms_key resource → enable_key_rotation = true",
    riskScore: 6,
  },

  kms_no_public_access: {
    impact:
      "A KMS key policy that grants `Principal: '*'` allows any AWS account or anonymous user to perform key operations — including decrypting your most sensitive data — without authentication.",
    whyItMatters:
      "KMS key policies are the primary access control for encryption keys. A publicly accessible key completely undermines the security of all data encrypted with it. CIS AWS Benchmark 3.8 and AWS Security Hub both flag this as a critical finding.",
    fixSteps: [
      "Audit key policies: `aws kms list-keys --query 'Keys[*].KeyId' --output text | xargs -I{} aws kms get-key-policy --key-id {} --policy-name default`.",
      "Look for any statement with `\"Principal\": \"*\"` or `\"Principal\": {\"AWS\": \"*\"}`.",
      "Update the key policy to replace the wildcard principal with specific account ARNs or IAM role ARNs.",
      "Example fix: `aws kms put-key-policy --key-id <key-id> --policy-name default --policy file://restricted-policy.json`.",
      "Enable IAM Access Analyzer for KMS to continuously monitor for public or cross-account access.",
    ],
    cliCommand:
      "aws kms get-key-policy --key-id <key-id> --policy-name default --output text | python3 -c \"import sys,json; p=json.load(sys.stdin); [print(s) for s in p['Statement'] if s.get('Principal')=='*']\"",
    consoleSteps:
      "KMS Console → Customer managed keys → [select key] → Key policy tab → review for Principal: * → Edit",
    terraformHint:
      "aws_kms_key_policy or key_policy in aws_kms_key: ensure no Statement has Principal = \"*\"",
    riskScore: 10,
  },

  // ─── Lambda ───────────────────────────────────────────────────────────────

  lambda_supported_runtime: {
    impact:
      "Deprecated Lambda runtimes no longer receive security patches from AWS. Any CVE in the runtime itself (Node.js, Python, Java, etc.) will be unpatched and permanently exploitable in your function's execution environment.",
    whyItMatters:
      "AWS deprecates runtimes on a published schedule, after which functions continue to execute but no longer receive security updates. AWS Security Hub control Lambda.2 flags deprecated runtimes. Running deprecated runtimes violates CIS AWS Benchmark and most compliance frameworks.",
    fixSteps: [
      "List functions with their runtimes: `aws lambda list-functions --query 'Functions[*].{Name:FunctionName,Runtime:Runtime}'`.",
      "Check the current list of deprecated runtimes at https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html.",
      "Update the function runtime: `aws lambda update-function-configuration --function-name <name> --runtime <new-runtime>` (e.g. nodejs20.x, python3.12).",
      "Test the function thoroughly after the runtime update — newer major versions often have breaking changes.",
      "Set up an EventBridge rule or AWS Health event to alert you when AWS announces upcoming runtime deprecations.",
    ],
    cliCommand:
      "aws lambda list-functions --query 'Functions[*].{Name:FunctionName,Runtime:Runtime,LastModified:LastModified}' --output table",
    consoleSteps:
      "Lambda Console → Functions → [select function] → Code tab → Runtime settings → Edit → select supported runtime",
    terraformHint:
      "aws_lambda_function resource → runtime attribute; update to a current value (e.g. \"python3.12\", \"nodejs20.x\")",
    riskScore: 7,
  },

  lambda_least_privilege_role: {
    impact:
      "A Lambda execution role with excessive permissions means that any code injection vulnerability, malicious dependency, or compromised function can use those permissions to attack other AWS services — read secrets, exfiltrate S3 data, or create IAM users.",
    whyItMatters:
      "Lambda functions often process untrusted input (web requests, S3 events, SQS messages). If the execution role has broad permissions, a single vulnerability in the function code can lead to full account compromise. AWS Well-Architected and CIS Lambda controls require least-privilege roles.",
    fixSteps: [
      "Review the current execution role: `aws lambda get-function-configuration --function-name <name> --query 'Role'` then inspect the role's attached policies.",
      "Use IAM Access Analyzer to generate a least-privilege policy based on actual CloudTrail usage: IAM Console → Access Analyzer → Policy generation.",
      "Replace any `*` actions or resources with the specific services and ARNs the function actually needs.",
      "Ensure the role uses the `AWSLambdaBasicExecutionRole` managed policy (or equivalent) as the base, and adds only specific additional permissions.",
      "Use separate execution roles for each Lambda function — never share a role across functions with different access needs.",
    ],
    cliCommand:
      "aws lambda get-function-configuration --function-name <name> --query '{Role:Role,Name:FunctionName}'",
    consoleSteps:
      "Lambda Console → [function] → Configuration tab → Permissions → Execution role → view policy → identify overly broad permissions",
    terraformHint:
      "aws_iam_role + aws_iam_role_policy for each function; avoid attaching AdministratorAccess or * actions",
    riskScore: 7,
  },

  lambda_not_public: {
    impact:
      "A Lambda function with a resource-based policy that allows `Principal: '*'` can be invoked by anyone on the internet — enabling direct exploitation of your function's logic, data access, or side effects without any authentication.",
    whyItMatters:
      "Lambda resource-based policies control who can invoke a function. A public invocation policy bypasses all IAM authentication. AWS Security Hub control Lambda.1 flags this as critical. Public invocation should only be used via API Gateway with proper authentication, not directly on the Lambda ARN.",
    fixSteps: [
      "Check the resource-based policy: `aws lambda get-policy --function-name <name> --query 'Policy' --output text | python3 -m json.tool`.",
      "Look for any statement with `\"Principal\": \"*\"` or `\"Principal\": {\"AWS\": \"*\"}`.",
      "Remove the offending statement: `aws lambda remove-permission --function-name <name> --statement-id <statement-id>`.",
      "If the function needs to be invoked by API Gateway, restrict the principal to `apigateway.amazonaws.com` with a specific SourceArn condition.",
      "If public access is truly required, front the function with an API Gateway endpoint that enforces authentication (IAM, Cognito, or API key).",
    ],
    cliCommand:
      "aws lambda get-policy --function-name <name> --query 'Policy' --output text",
    consoleSteps:
      "Lambda Console → [function] → Configuration tab → Resource-based policy → review for Principal: * statements",
    terraformHint:
      "aws_lambda_permission resource → principal should be a specific service (e.g. \"apigateway.amazonaws.com\"), never \"*\"",
    riskScore: 9,
  },

  // ─── CloudWatch ───────────────────────────────────────────────────────────

  cloudwatch_root_alarm: {
    impact:
      "Root account usage should be rare and deliberate. Without an alarm, a compromised root account could be used for hours or days before anyone notices — during which time an attacker could create new IAM users, modify billing settings, or delete resources.",
    whyItMatters:
      "CIS AWS Benchmark 3.3 requires a CloudWatch alarm for root account usage. Any programmatic or console sign-in by the root account should be treated as a high-priority security event and trigger immediate investigation.",
    fixSteps: [
      "Create a metric filter on your CloudTrail CloudWatch Logs group: `aws logs put-metric-filter --log-group-name <cloudtrail-log-group> --filter-name RootAccountUsage --filter-pattern '{ $.userIdentity.type = \"Root\" && $.userIdentity.invokedBy NOT EXISTS && $.eventType != \"AwsServiceEvent\" }' --metric-transformations metricName=RootAccountUsageCount,metricNamespace=CISBenchmark,metricValue=1`.",
      "Create an SNS topic for security alerts: `aws sns create-topic --name SecurityAlerts`.",
      "Subscribe your security email to the topic: `aws sns subscribe --topic-arn <topic-arn> --protocol email --notification-endpoint security@yourcompany.com`.",
      "Create the alarm: `aws cloudwatch put-metric-alarm --alarm-name RootAccountUsage --metric-name RootAccountUsageCount --namespace CISBenchmark --statistic Sum --period 300 --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold --evaluation-periods 1 --alarm-actions <topic-arn>`.",
      "Test by checking the filter pattern against a test log event using `aws logs filter-log-events`.",
    ],
    cliCommand:
      "aws cloudwatch describe-alarms --query 'MetricAlarms[*].{Name:AlarmName,Metric:MetricName,State:StateValue}'",
    consoleSteps:
      "CloudWatch Console → Alarms → Create alarm → select metric → Logs → filter for root account events → set threshold ≥ 1",
    terraformHint:
      "aws_cloudwatch_log_metric_filter + aws_cloudwatch_metric_alarm; filter_pattern for root userIdentity type",
    riskScore: 8,
  },

  cloudwatch_unauthorized_api_alarm: {
    impact:
      "Repeated unauthorized API calls indicate active reconnaissance or a misconfigured application — early detection allows you to block the source and investigate before the attacker finds a viable attack path.",
    whyItMatters:
      "CIS AWS Benchmark 3.1 requires an alarm for unauthorized API calls. These events (`AccessDenied`, `UnauthorizedOperation`) are leading indicators of credential misuse, privilege escalation attempts, and lateral movement.",
    fixSteps: [
      "Create a metric filter: `aws logs put-metric-filter --log-group-name <cloudtrail-log-group> --filter-name UnauthorizedAPICalls --filter-pattern '{ ($.errorCode = \"*UnauthorizedAccess*\") || ($.errorCode = \"AccessDenied\") }' --metric-transformations metricName=UnauthorizedAPICallCount,metricNamespace=CISBenchmark,metricValue=1`.",
      "Create the alarm: `aws cloudwatch put-metric-alarm --alarm-name UnauthorizedAPICalls --metric-name UnauthorizedAPICallCount --namespace CISBenchmark --statistic Sum --period 300 --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold --evaluation-periods 1 --alarm-actions <sns-topic-arn>`.",
      "Tune the threshold to avoid alert fatigue — consider raising it to 5 or 10 events per 5 minutes for environments with many automated processes.",
      "Feed CloudTrail into AWS GuardDuty for ML-based anomaly detection that can contextualise unauthorized calls.",
      "Create a runbook that responders follow when this alarm triggers.",
    ],
    cliCommand:
      "aws logs describe-metric-filters --log-group-name <cloudtrail-log-group> --query 'metricFilters[*].{Name:filterName,Pattern:filterPattern}'",
    consoleSteps:
      "CloudWatch Console → Log groups → [cloudtrail group] → Metric filters → Create metric filter → pattern for AccessDenied",
    terraformHint:
      "aws_cloudwatch_log_metric_filter with filter_pattern for errorCode = AccessDenied or UnauthorizedAccess",
    riskScore: 7,
  },

  cloudwatch_iam_policy_changes_alarm: {
    impact:
      "Silent IAM policy changes — adding new permissions, creating admin users, or attaching overly permissive policies — are a common persistence technique used by attackers after gaining initial access. Without an alarm, these changes can go unnoticed for weeks.",
    whyItMatters:
      "CIS AWS Benchmark 3.4 requires monitoring IAM policy changes. Any modification to IAM policies, roles, groups, or users should be reviewed immediately, as they can indicate privilege escalation or the introduction of a backdoor identity.",
    fixSteps: [
      "Create a metric filter covering all IAM mutation events: `aws logs put-metric-filter --log-group-name <cloudtrail-log-group> --filter-name IAMPolicyChanges --filter-pattern '{($.eventName=DeleteGroupPolicy)||($.eventName=DeleteRolePolicy)||($.eventName=DeleteUserPolicy)||($.eventName=PutGroupPolicy)||($.eventName=PutRolePolicy)||($.eventName=PutUserPolicy)||($.eventName=CreatePolicy)||($.eventName=DeletePolicy)||($.eventName=CreatePolicyVersion)||($.eventName=DeletePolicyVersion)||($.eventName=SetDefaultPolicyVersion)||($.eventName=AttachRolePolicy)||($.eventName=DetachRolePolicy)||($.eventName=AttachUserPolicy)||($.eventName=DetachUserPolicy)||($.eventName=AttachGroupPolicy)||($.eventName=DetachGroupPolicy)}' --metric-transformations metricName=IAMPolicyChanges,metricNamespace=CISBenchmark,metricValue=1`.",
      "Create the alarm: `aws cloudwatch put-metric-alarm --alarm-name IAMPolicyChanges --metric-name IAMPolicyChanges --namespace CISBenchmark --statistic Sum --period 300 --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold --evaluation-periods 1 --alarm-actions <sns-topic-arn>`.",
      "Ensure the alarm routes to a security-focused SNS topic that pages on-call.",
      "Integrate with AWS Config to record policy change history and use AWS Config Rules to detect non-compliant policy states.",
      "Consider using AWS IAM Access Analyzer to automatically validate new policies for overly permissive statements.",
    ],
    cliCommand:
      "aws logs describe-metric-filters --log-group-name <cloudtrail-log-group> --filter-name-prefix IAMPolicy",
    consoleSteps:
      "CloudWatch Console → Log groups → [cloudtrail group] → Metric filters → Create filter for IAM policy event names",
    terraformHint:
      "aws_cloudwatch_log_metric_filter with filter_pattern covering PutRolePolicy, AttachRolePolicy, CreatePolicy etc.",
    riskScore: 7,
  },

  cloudwatch_sg_changes_alarm: {
    impact:
      "Unauthorized security group changes can silently open inbound ports — including SSH and RDP — or remove outbound restrictions, undoing firewall controls and creating immediate network exposure without triggering any other alert.",
    whyItMatters:
      "CIS AWS Benchmark 3.10 requires monitoring security group changes. An unexpected security group modification is a strong indicator that an attacker has gained EC2 or VPC write permissions and is attempting to open a backdoor access path.",
    fixSteps: [
      "Create a metric filter: `aws logs put-metric-filter --log-group-name <cloudtrail-log-group> --filter-name SecurityGroupChanges --filter-pattern '{ ($.eventName = AuthorizeSecurityGroupIngress) || ($.eventName = AuthorizeSecurityGroupEgress) || ($.eventName = RevokeSecurityGroupIngress) || ($.eventName = RevokeSecurityGroupEgress) || ($.eventName = CreateSecurityGroup) || ($.eventName = DeleteSecurityGroup) }' --metric-transformations metricName=SecurityGroupChanges,metricNamespace=CISBenchmark,metricValue=1`.",
      "Create the alarm: `aws cloudwatch put-metric-alarm --alarm-name SecurityGroupChanges --metric-name SecurityGroupChanges --namespace CISBenchmark --statistic Sum --period 300 --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold --evaluation-periods 1 --alarm-actions <sns-topic-arn>`.",
      "Route alerts to both the security team and the network/infrastructure team.",
      "Enable AWS Config rule `restricted-ssh` and `restricted-common-ports` for rule-based enforcement alongside the alarm.",
      "Use AWS Security Hub to correlate this alarm with other findings for faster triage.",
    ],
    cliCommand:
      "aws logs describe-metric-filters --log-group-name <cloudtrail-log-group> --filter-name-prefix SecurityGroup",
    consoleSteps:
      "CloudWatch Console → Log groups → [cloudtrail group] → Metric filters → Create filter for AuthorizeSecurityGroup* and CreateSecurityGroup events",
    terraformHint:
      "aws_cloudwatch_log_metric_filter with filter_pattern covering AuthorizeSecurityGroupIngress, CreateSecurityGroup, DeleteSecurityGroup etc.",
    riskScore: 7,
  },
};
