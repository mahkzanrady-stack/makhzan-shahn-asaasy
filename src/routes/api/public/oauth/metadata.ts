import { createFileRoute } from "@tanstack/react-router";
import { OAUTH_SCOPES } from "@/lib/oauth/apps";

export const Route = createFileRoute("/api/public/oauth/metadata")({
  server: {
    handlers: {
      OPTIONS: async () => {
        const { oauthCorsPreflight } = await import("@/lib/oauth/http.server");
        return oauthCorsPreflight();
      },
      GET: async ({ request }) => {
        const { oauthJson } = await import("@/lib/oauth/http.server");
        const origin = new URL(request.url).origin;
        return oauthJson({
          issuer: origin,
          authorization_endpoint: `${origin}/oauth/authorize`,
          token_endpoint: `${origin}/api/public/oauth/token`,
          revocation_endpoint: `${origin}/api/public/oauth/revoke`,
          introspection_endpoint: `${origin}/api/public/oauth/introspect`,
          response_types_supported: ["code"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
          scopes_supported: [...OAUTH_SCOPES],
        });
      },
    },
  },
});