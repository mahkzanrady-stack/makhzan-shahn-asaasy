import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Activity, Copy, KeyRound, LoaderCircle, Plus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/settings/api")({
  component: ApiSettingsPage,
});

type ApiKey = {
  id: string;
  name: string;
  environment: "test" | "live";
  scopes: string[];
  last_four: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
};
type ApiRequestLog = {
  id: string;
  request_id: string;
  method: string;
  path: string;
  status_code: number;
  duration_ms: number;
  error_code: string | null;
  created_at: string;
};
type AccessData = {
  workspace_id: string;
  api_enabled: boolean;
  keys: ApiKey[];
  logs: ApiRequestLog[];
};
const SCOPES = [
  "orders.read",
  "orders.write",
  "products.read",
  "customers.read",
  "shipments.read",
  "inventory.read",
  "accounting.read",
] as const;
const BASE_URL = `${typeof window !== "undefined" ? window.location.origin : ""}/api/public/v1`;

function ApiSettingsPage() {
  const [access, setAccess] = useState<AccessData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [environment, setEnvironment] = useState<"test" | "live">("test");
  const [scopes, setScopes] = useState<string[]>(["orders.read"]);
  const [shownKey, setShownKey] = useState<string | null>(null);

  const request = useCallback(async (method: string, body?: unknown) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("انتهت جلسة الدخول، سجّل الدخول مجدداً.");
    const response = await fetch("/api/internal/api-access", {
      method,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(result.error?.message || result.message || "تعذر تنفيذ الطلب");
    return result;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await request("GET");
      setAccess(result.data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تحميل إعدادات API");
    } finally {
      setLoading(false);
    }
  }, [request]);
  useEffect(() => {
    void load();
  }, [load]);

  async function toggleApi() {
    if (!access) return;
    setBusy(true);
    try {
      const result = await request("PATCH", { api_enabled: !access.api_enabled });
      setAccess(result.data);
      toast.success("تم تحديث حالة API");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تحديث الحالة");
    } finally {
      setBusy(false);
    }
  }
  async function createKey(event: React.FormEvent) {
    event.preventDefault();
    if (!newName.trim() || !scopes.length) {
      toast.error("أدخل اسم المفتاح واختر صلاحية واحدة على الأقل");
      return;
    }
    setBusy(true);
    try {
      const result = await request("POST", { name: newName.trim(), environment, scopes });
      setShownKey(result.data.key);
      setCreateOpen(false);
      setNewName("");
      setScopes(["orders.read"]);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر إنشاء المفتاح");
    } finally {
      setBusy(false);
    }
  }
  async function revokeKey(id: string) {
    if (!window.confirm("هل تريد إبطال هذا المفتاح؟ لن يمكن استخدامه بعد ذلك.")) return;
    setBusy(true);
    try {
      await request("DELETE", { id });
      await load();
      toast.success("تم إبطال المفتاح");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر إبطال المفتاح");
    } finally {
      setBusy(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("تم النسخ");
    } catch {
      toast.error("تعذر النسخ إلى الحافظة");
    }
  }

  return (
    <div dir="rtl" className="space-y-6" lang="ar">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">الاتصال بالـ API</h1>
            <p className="text-sm text-muted-foreground">
              إدارة وصول التطبيقات والأنظمة إلى بيانات حسابك.
            </p>
          </div>
        </div>
      </header>
      {loading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <LoaderCircle className="h-4 w-4 animate-spin" /> جارٍ تحميل الإعدادات…
        </div>
      ) : (
        <>
          <Card>
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-semibold">حالة واجهة API</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {access?.api_enabled
                      ? "الواجهة مفعّلة ويمكن استخدام المفاتيح النشطة."
                      : "الواجهة متوقفة، ولن تعمل مفاتيح الوصول حتى تفعيلها."}
                  </p>
                </div>
                <Button
                  onClick={toggleApi}
                  disabled={busy || !access}
                  variant={access?.api_enabled ? "outline" : "default"}
                >
                  {access?.api_enabled ? "إيقاف API" : "تفعيل API"}
                </Button>
              </div>
              <div className="rounded-lg bg-muted/60 p-4">
                <p className="mb-2 text-sm font-medium">الرابط الأساسي مشترك بين الحسابات</p>
                <p className="text-sm text-muted-foreground">
                  معرّف الحساب يخصص نقطة النهاية لبيانات مساحة العمل الخاصة بك.
                </p>
                <code
                  dir="ltr"
                  className="mt-3 block break-all rounded-md border bg-background p-3 text-left text-sm"
                >
                  {BASE_URL}/{access?.workspace_id ?? "workspace_id"}
                </code>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="text-lg">مفاتيح الوصول</CardTitle>
              <Button onClick={() => setCreateOpen(true)} disabled={!access?.api_enabled}>
                <Plus className="ml-2 h-4 w-4" />
                إنشاء مفتاح
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {!access?.keys?.length ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  لا توجد مفاتيح وصول حتى الآن.
                </p>
              ) : (
                access.keys.map((key) => (
                  <div
                    key={key.id}
                    className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{key.name}</span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                          {key.environment === "test" ? "اختبار" : "مباشر"}
                        </span>
                        {key.revoked_at && (
                          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">
                            مبطل
                          </span>
                        )}
                      </div>
                      <code dir="ltr" className="mt-1 block text-sm text-muted-foreground">
                        ••••••••{key.last_four}
                      </code>
                      <p className="mt-1 text-xs text-muted-foreground">
                        الصلاحيات: {key.scopes.join("، ")} · آخر استخدام:{" "}
                        {key.last_used_at
                          ? new Date(key.last_used_at).toLocaleDateString("ar")
                          : "لم يُستخدم"}
                      </p>
                    </div>
                    {!key.revoked_at && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void revokeKey(key.id)}
                      >
                        <X className="ml-2 h-4 w-4" />
                        إبطال
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center gap-2">
              <Activity className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-lg">سجل طلبات API</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {!access?.logs?.length ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  لا توجد طلبات مسجلة حتى الآن.
                </p>
              ) : (
                <div className="max-h-[28rem] space-y-2 overflow-y-auto">
                  {access.logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 text-xs">
                            {log.method}
                          </code>
                          <code dir="ltr" className="break-all text-xs">
                            {log.path}
                          </code>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          <time dateTime={log.created_at}>
                            {new Date(log.created_at).toLocaleString("ar-EG")}
                          </time>
                          <span> · {log.duration_ms} مللي ثانية</span>
                          {log.error_code && <span> · {log.error_code}</span>}
                        </p>
                      </div>
                      <span
                        className={`w-fit rounded-full px-2 py-1 text-xs ${
                          log.status_code < 400
                            ? "bg-emerald-500/10 text-emerald-700"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {log.status_code}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">مثال الاستخدام</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="mb-3 text-sm text-muted-foreground">
                أرسل مفتاح API في ترويسة Bearer، ومعرّف الحساب في مسار الطلب.
              </p>
              <pre
                dir="ltr"
                className="overflow-x-auto rounded-lg bg-slate-950 p-4 text-left text-xs leading-6 text-slate-100"
              >{`curl -H "Authorization: Bearer YOUR_API_KEY" \\\n  "${BASE_URL}/${access?.workspace_id ?? "workspace_id"}/orders"`}</pre>
            </CardContent>
          </Card>
        </>
      )}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>إنشاء مفتاح API</DialogTitle>
          </DialogHeader>
          <form onSubmit={createKey} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="key-name">اسم المفتاح</Label>
              <Input
                id="key-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثال: نظام المخزون"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="key-environment">البيئة</Label>
              <select
                id="key-environment"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as "test" | "live")}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="test">اختبار</option>
                <option value="live">مباشر</option>
              </select>
            </div>
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">الصلاحيات</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SCOPES.map((scope) => (
                  <label
                    key={scope}
                    className="flex cursor-pointer items-center gap-2 rounded-md border p-2.5 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={scopes.includes(scope)}
                      onChange={(e) =>
                        setScopes((prev) =>
                          e.target.checked ? [...prev, scope] : prev.filter((x) => x !== scope),
                        )
                      }
                    />{" "}
                    <code dir="ltr">{scope}</code>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <LoaderCircle className="ml-2 h-4 w-4 animate-spin" />}إنشاء المفتاح
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!shownKey}
        onOpenChange={(open) => {
          if (!open) setShownKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              انسخ المفتاح الآن
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            لن يظهر هذا المفتاح مرة أخرى. خزّنه في مكان آمن ولا تشاركه.
          </p>
          <code
            dir="ltr"
            className="block break-all rounded-md border bg-muted p-3 text-left text-sm"
          >
            {shownKey}
          </code>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShownKey(null)}>
              تم
            </Button>
            <Button onClick={() => shownKey && void copy(shownKey)}>
              <Copy className="ml-2 h-4 w-4" />
              نسخ المفتاح
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
