import { createFileRoute } from "@tanstack/react-router";
import { generateApiKey, normalizeApiScopes, sha256Hex } from "@/lib/api-security";
import type { ApiEnvironment } from "@/lib/api-security";
/* eslint-disable @typescript-eslint/no-explicit-any */

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function authenticated(request: Request) {
  const { requireApiSettingsUser } = await import("@/lib/api-user-auth.server");
  const auth = await requireApiSettingsUser(request);
  if (!auth)
    return {
      response: json({ error: { code: "unauthorized", message: "يجب تسجيل الدخول" } }, 401),
    };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Auth was verified above. All service-role queries below include owner/workspace filters.
  return { userId: auth.userId, db: supabaseAdmin as any };
}

async function ensureWorkspace(db: any, userId: string) {
  const { data: inserted, error: insertError } = await db
    .from("api_workspaces")
    .upsert({ owner_user_id: userId }, { onConflict: "owner_user_id", ignoreDuplicates: true })
    .select("id, owner_user_id, api_enabled")
    .maybeSingle();
  if (inserted) return inserted;
  if (insertError && insertError.code !== "PGRST116") throw insertError;
  const result = await db
    .from("api_workspaces")
    .select("id, owner_user_id, api_enabled")
    .eq("owner_user_id", userId)
    .single();
  if (result.error) throw result.error;
  return result.data;
}

async function audit(
  workspaceId: string,
  ownerId: string,
  action: string,
  resourceId: string | null,
  metadata: Record<string, unknown>,
) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any).from("api_audit_logs").insert({
      workspace_id: workspaceId,
      owner_user_id: ownerId,
      actor_user_id: ownerId,
      action,
      resource_type: "api",
      resource_id: resourceId,
      metadata,
    });
  } catch (error) {
    console.error(
      "[api-access] audit write failed",
      error instanceof Error ? error.message : "unknown",
    );
  }
}

async function getAccess(request: Request) {
  const auth = await authenticated(request);
  if ("response" in auth) return auth.response;
  try {
    const workspace = await ensureWorkspace(auth.db, auth.userId);
    const { data: keys, error } = await auth.db
      .from("api_keys")
      .select("id,name,environment,scopes,last_four,created_at,last_used_at,expires_at,revoked_at")
      .eq("workspace_id", workspace.id)
      .eq("owner_user_id", auth.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    const { data: logs, error: logsError } = await auth.db
      .from("api_request_logs")
      .select("id,request_id,method,path,status_code,duration_ms,error_code,created_at")
      .eq("workspace_id", workspace.id)
      .eq("owner_user_id", auth.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (logsError) throw logsError;
    return json({
      data: {
        workspace_id: workspace.id,
        api_enabled: workspace.api_enabled,
        keys: keys ?? [],
        logs: logs ?? [],
      },
    });
  } catch (error) {
    console.error(
      "[api-access] settings read failed",
      error instanceof Error ? error.message : "unknown",
    );
    return json(
      { error: { code: "settings_unavailable", message: "تعذر تحميل إعدادات API" } },
      503,
    );
  }
}

async function setApiEnabled(request: Request) {
  const auth = await authenticated(request);
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body.api_enabled !== "boolean")
      return json({ error: { code: "invalid_request", message: "قيمة التشغيل غير صالحة" } }, 400);
    const workspace = await ensureWorkspace(auth.db, auth.userId);
    const { data, error } = await auth.db
      .from("api_workspaces")
      .update({ api_enabled: body.api_enabled })
      .eq("id", workspace.id)
      .eq("owner_user_id", auth.userId)
      .select("id,api_enabled")
      .single();
    if (error) throw error;
    await audit(
      workspace.id,
      auth.userId,
      body.api_enabled ? "api.enabled" : "api.disabled",
      workspace.id,
      {},
    );
    return json({ data: { workspace_id: data.id, api_enabled: data.api_enabled } });
  } catch (error) {
    console.error(
      "[api-access] settings update failed",
      error instanceof Error ? error.message : "unknown",
    );
    return json({ error: { code: "settings_update_failed", message: "تعذر حفظ حالة API" } }, 503);
  }
}

async function createKey(request: Request) {
  const auth = await authenticated(request);
  if ("response" in auth) return auth.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const environment = body?.environment;
  if (!name || name.length > 80 || (environment !== "test" && environment !== "live")) {
    return json(
      { error: { code: "invalid_request", message: "أدخل اسمًا وبيئة صالحة للمفتاح" } },
      400,
    );
  }
  let scopes;
  try {
    scopes = normalizeApiScopes(body?.scopes);
    const supported = new Set([
      "orders.read",
      "orders.write",
      "products.read",
      "customers.read",
      "shipments.read",
      "inventory.read",
      "accounting.read",
    ]);
    if (scopes.some((scope) => !supported.has(scope))) throw new Error("unsupported_scope");
    if (scopes.length === 0) throw new Error("empty_scopes");
  } catch {
    return json(
      {
        error: {
          code: "invalid_scopes",
          message: "اختر صلاحية واحدة على الأقل، ولا تستخدم صلاحية غير معروفة",
        },
      },
      400,
    );
  }
  try {
    const workspace = await ensureWorkspace(auth.db, auth.userId);
    const key = await generateApiKey(environment as ApiEnvironment);
    const keyPrefix = key.slice(0, 16);
    const keyHash = await sha256Hex(key);
    const { data, error } = await auth.db
      .from("api_keys")
      .insert({
        workspace_id: workspace.id,
        owner_user_id: auth.userId,
        name,
        environment,
        key_prefix: keyPrefix,
        key_hash: keyHash,
        last_four: key.slice(-4),
        scopes,
      })
      .select("id,name,environment,scopes,last_four,created_at,expires_at")
      .single();
    if (error) throw error;
    await audit(workspace.id, auth.userId, "api_key.created", data.id, {
      name,
      environment,
      scopes,
    });
    // The secret is intentionally returned only in this create response.
    return json({ data: { key, metadata: data } }, 201);
  } catch (error) {
    console.error(
      "[api-access] key creation failed",
      error instanceof Error ? error.message : "unknown",
    );
    return json({ error: { code: "key_creation_failed", message: "تعذر إنشاء المفتاح" } }, 503);
  }
}

async function revokeKey(request: Request) {
  const auth = await authenticated(request);
  if ("response" in auth) return auth.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id)
    return json({ error: { code: "invalid_request", message: "معرّف المفتاح غير صالح" } }, 400);
  try {
    const workspace = await ensureWorkspace(auth.db, auth.userId);
    const { data, error } = await auth.db
      .from("api_keys")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("workspace_id", workspace.id)
      .eq("owner_user_id", auth.userId)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data)
      return json({ error: { code: "not_found", message: "المفتاح غير موجود أو تم إبطاله" } }, 404);
    await audit(workspace.id, auth.userId, "api_key.revoked", id, {});
    return json({ data: { id, revoked: true } });
  } catch (error) {
    console.error(
      "[api-access] key revoke failed",
      error instanceof Error ? error.message : "unknown",
    );
    return json({ error: { code: "revoke_failed", message: "تعذر إبطال المفتاح" } }, 503);
  }
}

export const Route = createFileRoute("/api/internal/api-access")({
  server: {
    handlers: {
      GET: ({ request }) => getAccess(request),
      PATCH: ({ request }) => setApiEnabled(request),
      POST: ({ request }) => createKey(request),
      DELETE: ({ request }) => revokeKey(request),
    },
  },
});
