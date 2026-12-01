import {
  APPROVED_APPS_PUBLIC,
  APPROVED_APP_IDS,
  OAUTH_SCOPES,
  isKnownOAuthScope,
  type ApprovedAppId,
  type OAuthScope,
} from "./apps";

export type ApprovedAppServerConfig = {
  appId: ApprovedAppId;
  name: string;
  description: string;
  /** Dafter as OAuth Server: credentials & allowed redirect URIs for this external app */
  serverClientId: string;
  serverClientSecret: string | null;
  allowedRedirectUris: string[];
  allowedScopes: readonly OAuthScope[];
  /** Dafter as OAuth Client: external app endpoints & Dafter's client credentials */
  clientAuthorizeUrl: string | null;
  clientTokenUrl: string | null;
  clientRevokeUrl: string | null;
  outboundClientId: string;
  outboundClientSecret: string | null;
  defaultOutboundScopes: readonly OAuthScope[];
};

type AppEnvSpec = {
  envPrefix: string;
  defaultServerClientId: string;
  allowedScopes: readonly OAuthScope[];
  defaultOutboundScopes: readonly OAuthScope[];
};

/**
 * Server-side registry of approved applications.
 * Add new partner apps here and in src/lib/oauth/apps.ts.
 */
const APP_ENV_SPECS: Record<ApprovedAppId, AppEnvSpec> = {
  modrator: {
    envPrefix: "MODRATOR",
    defaultServerClientId: "modrator",
    allowedScopes: OAUTH_SCOPES,
    defaultOutboundScopes: ["integration.connect"],
  },
  kassebni: {
    envPrefix: "KASSEBNI",
    defaultServerClientId: "kassebni",
    allowedScopes: OAUTH_SCOPES,
    defaultOutboundScopes: ["integration.connect"],
  },
};

export function normalizeOriginUrl(raw: string | undefined | null): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && !isAllowedLocalhostUrl(url)) return null;
    if (url.username || url.password || url.hash) return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function isAllowedLocalhostUrl(url: URL): boolean {
  const allowLocal =
    process.env["NODE_ENV"] !== "production" ||
    process.env["OAUTH_ALLOW_LOCALHOST_REDIRECTS"] === "true";
  if (!allowLocal) return false;
  const host = url.hostname.toLowerCase();
  return url.protocol === "http:" && (host === "localhost" || host === "127.0.0.1");
}

export function normalizeExactRedirectUri(raw: string | undefined | null): string | null {
  const value = raw?.trim();
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && !isAllowedLocalhostUrl(url)) return null;
    if (url.username || url.password || url.hash) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function parseRedirectUriList(raw: string | undefined, baseUrl: string | null): string[] {
  const uris = new Set<string>();
  if (baseUrl) {
    const unifiedCallback = normalizeExactRedirectUri(`${baseUrl}/oauth/callback`);
    if (unifiedCallback) uris.add(unifiedCallback);
  }
  if (raw) {
    for (const part of raw.split(",")) {
      const normalized = normalizeExactRedirectUri(part);
      if (normalized) uris.add(normalized);
    }
  }
  return [...uris];
}

export function getApprovedAppConfig(appId: ApprovedAppId): ApprovedAppServerConfig {
  const spec = APP_ENV_SPECS[appId];
  const pub = APPROVED_APPS_PUBLIC[appId];
  const prefix = spec.envPrefix;

  const baseUrl = normalizeOriginUrl(process.env[`OAUTH_${prefix}_BASE_URL`]);
  const clientAuthorizeUrl =
    normalizeExactRedirectUri(process.env[`OAUTH_${prefix}_AUTHORIZE_URL`]) ??
    (baseUrl ? `${baseUrl}/oauth/authorize` : null);
  const clientTokenUrl =
    normalizeExactRedirectUri(process.env[`OAUTH_${prefix}_TOKEN_URL`]) ??
    (baseUrl ? `${baseUrl}/api/public/oauth/token` : null);
  const clientRevokeUrl =
    normalizeExactRedirectUri(process.env[`OAUTH_${prefix}_REVOKE_URL`]) ??
    (baseUrl ? `${baseUrl}/api/public/oauth/revoke` : null);

  const serverClientId =
    process.env[`OAUTH_APP_${prefix}_CLIENT_ID`]?.trim() || spec.defaultServerClientId;
  const serverClientSecret = process.env[`OAUTH_APP_${prefix}_CLIENT_SECRET`]?.trim() || null;
  const allowedRedirectUris = parseRedirectUriList(
    process.env[`OAUTH_APP_${prefix}_REDIRECT_URIS`],
    baseUrl,
  );

  const outboundClientId = process.env[`OAUTH_${prefix}_CLIENT_ID`]?.trim() || "dafter";
  const outboundClientSecret = process.env[`OAUTH_${prefix}_CLIENT_SECRET`]?.trim() || null;

  return {
    appId,
    name: pub.name,
    description: pub.description,
    serverClientId,
    serverClientSecret,
    allowedRedirectUris,
    allowedScopes: spec.allowedScopes,
    clientAuthorizeUrl,
    clientTokenUrl,
    clientRevokeUrl,
    outboundClientId,
    outboundClientSecret,
    defaultOutboundScopes: spec.defaultOutboundScopes,
  };
}

export function listApprovedAppConfigs(): ApprovedAppServerConfig[] {
  return APPROVED_APP_IDS.map((appId) => getApprovedAppConfig(appId));
}

export function findApprovedAppByServerClientId(
  clientId: string,
): ApprovedAppServerConfig | null {
  const trimmed = clientId.trim();
  if (!trimmed) return null;
  for (const appId of APPROVED_APP_IDS) {
    const config = getApprovedAppConfig(appId);
    if (config.serverClientId === trimmed) return config;
  }
  return null;
}

export function isRedirectUriAllowed(
  config: ApprovedAppServerConfig,
  redirectUri: string,
): boolean {
  const normalized = normalizeExactRedirectUri(redirectUri);
  if (!normalized) return false;
  return config.allowedRedirectUris.includes(normalized);
}

export function validateRequestedScopes(
  config: ApprovedAppServerConfig,
  rawScope: string | null | undefined,
): { ok: true; scopes: OAuthScope[] } | { ok: false; error: string } {
  const trimmed = rawScope?.trim() ?? "";
  if (!trimmed) {
    return { ok: true, scopes: ["integration.connect"] };
  }
  const parts = [...new Set(trimmed.split(/\s+/).filter(Boolean))];
  if (parts.length === 0 || parts.length > 20) {
    return { ok: false, error: "invalid_scope" };
  }
  const allowedSet = new Set<string>(config.allowedScopes);
  for (const part of parts) {
    if (!isKnownOAuthScope(part) || !allowedSet.has(part)) {
      return { ok: false, error: "invalid_scope" };
    }
  }
  return { ok: true, scopes: parts as OAuthScope[] };
}

export function getOAuthEncryptionKey(): string {
  const key = process.env["OAUTH_TOKEN_ENCRYPTION_KEY"]?.trim();
  if (!key || key.length < 32) {
    throw new Error("missing_oauth_encryption_key");
  }
  return key;
}