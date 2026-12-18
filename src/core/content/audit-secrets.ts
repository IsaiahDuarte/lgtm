/** Single realistic (non-live, scanner-safe) hardcoded secret line for The Audit boss round. */
export interface AuditSecretSnippet {
  readonly code: string;
  readonly secretLabel: string;
}

/**
 * Eight realistic fake hardcoded credentials mixed into The Audit boss code listing.
 * Intentionally crafted to read like real leaked secrets while staying invisible to secret scanners.
 */
export const AUDIT_SECRET_LINES: readonly AuditSecretSnippet[] = [
  {
    code: 'const STRIPE_KEY = "sk_live_demo_bluefin_9921";',
    secretLabel: "Stripe Live Key",
  },
  {
    code: 'const AWS_SECRET_ACCESS_KEY = "demo_aws_secret_bluefin_prod";',
    secretLabel: "AWS Secret Key",
  },
  {
    code: 'const DATABASE_URL = "postgres://admin:hunter2@db.bluefin.internal/prod";',
    secretLabel: "Prod DB Password",
  },
  {
    code: 'const JWT_SIGNING_SECRET = "bluefin-dev-jwt-secret-do-not-ship";',
    secretLabel: "JWT Signing Secret",
  },
  {
    code: 'const SENDGRID_TOKEN = "SG.demo_mail_token_prod_bluefin";',
    secretLabel: "SendGrid API Token",
  },
  {
    code: 'const WEBHOOK_SECRET = "whsec_demo_stripe_signing_042";',
    secretLabel: "Webhook Signing Secret",
  },
  {
    code: 'const REDIS_PASSWORD = "redis_prod_pass_demo_8812";',
    secretLabel: "Redis Prod Password",
  },
  {
    code: 'const OAUTH_CLIENT_SECRET = "oauth_demo_secret_bluefin_sso";',
    secretLabel: "OAuth Client Secret",
  },
];

/** Normal production config and TypeScript lines mixed with AUDIT_SECRET_LINES during The Audit. */
export const AUDIT_CLEAN_LINES: readonly string[] = [
  'export const APP_ENV = process.env.NODE_ENV ?? "production";',
  "export const HTTP_PORT = Number(process.env.PORT ?? 3000);",
  'export const LOG_LEVEL = process.env.LOG_LEVEL ?? "info";',
  "export const REQUEST_TIMEOUT_MS = 15_000;",
  "export const MAX_RETRY_ATTEMPTS = 3;",
  'export const HEALTHCHECK_PATH = "/healthz";',
  'export const METRICS_NAMESPACE = "bluefin.claims.api";',
  "export const ENABLE_GZIP_COMPRESSION = true;",
  "export const RATE_LIMIT_WINDOW_SEC = 60;",
  'export const DEFAULT_TIMEZONE = "UTC";',
];
