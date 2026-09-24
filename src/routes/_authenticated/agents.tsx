import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { Plus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { fmtEGP, fmtDate } from "@/lib/dafter";
import {
  AGENT_KIND, balanceLabel, currentRate, dafterRpc, selectCls, useAgents, useRates, useRefreshAll, useZones, type Agent, type Zone,
} from "@/lib/delivery";

export const Route = createFileRoute("/_authenticated/agents")({
  head: () => ({
    meta: [
      { title: "المناديب وشركات الشحن | dafter" },
      { name: "description", content: "إدارة المناديب وشركات الشحن ومناطق التوصيل وتعريفات الشحن." },
      { property: "og:title", content: "المناديب وشركات الشحن | dafter" },
      { property: "og:description", content: "إدارة المناديب وشركات الشحن ومناطق التوصيل وتعريفات الشحن." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgentsPage,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function AgentsPage() {
  const { data: agents } = useAgents();
  const { data: zones } = useZones();
  const { data: rates } = useRates();
  const refresh = useRefreshAll();
  const [agentDlg, setAgentDlg] = useState<Partial<Agent> | null>(null);
  const [zoneDlg, setZoneDlg] = useState<Partial<Zone> | null>(null);
  const [rateAgent, setRateAgent] = useState("");
  const [rateZone, setRateZone] = useState("");
  const [rateAmount, setRateAmount] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveAgent() {
    const a = agentDlg!;
    if (!a.name?.trim()) { toast.error("اكتب الاسم"); return; }
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const row = { name: a.name.trim(), kind: a.kind ?? "individual", phone: a.phone || null, notes: a.notes || null, is_active: a.is_active ?? true };
    const { error } = a.id
      ? await db.from("agents").update(row).eq("id", a.id)
      : await db.from("agents").insert({ ...row, user_id: u.user!.id });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("تم الحفظ");
    setAgentDlg(null);
    refresh();
  }
  async function saveZone() {
    const z = zoneDlg!;
    if (!z.name?.trim()) { toast.error("اكتب اسم المنطقة"); return; }
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const row = { name: z.name.trim(), notes: z.notes || null, is_active: z.is_active ?? true };
    const { error } = z.id
      ? await db.from("delivery_zones").update(row).eq("id", z.id)
      : await db.from("delivery_zones").insert({ ...row, user_id: u.user!.id });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("تم الحفظ");
    setZoneDlg(null);
    refresh();
  }
  async function saveRate() {
    const amt = Number(rateAmount);
    if (!rateAgent || !rateZone) { toast.error("اختار المندوب والمنطقة"); return; }
    if (!Number.isFinite(amt) || amt < 0 || rateAmount === "") { toast.error("قيمة الشحن غير صحيحة"); return; }
    setBusy(true);
    try {
      await dafterRpc("dafter_set_shipping_rate", { p_agent_id: rateAgent, p_zone_id: rateZone, p_amount: amt });
      toast.success("تم اعتماد التعريفة الجديدة — العمليات السابقة تحتفظ بقيمتها القديمة");
      setRateAmount("");
      refresh();
    } catch { /* toast shown */ } finally { setBusy(false); }
  }

  const activeAgents = (agents ?? []).filter((a) => a.is_active);
  const activeZones = (zones ?? []).filter((z) => z.is_active);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">المناديب وشركات الشحن</h1>
        <Button onClick={() => setAgentDlg({ kind: "individual", is_active: true })}><Plus className="ml-1 h-4 w-4" />إضافة مندوب/شركة</Button>
      </div>

      <Card>
        <CardHeader><CardTitle>الحسابات (الرصيد من دفتر الحركات)</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead>الاسم</TableHead><TableHead>النوع</TableHead><TableHead>الهاتف</TableHead>
              <TableHead>الرصيد</TableHead><TableHead>الحالة</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(agents ?? []).map((a) => (
                <TableRow key={a.id}>
                  <TableCell><Link to="/agent/$agentId" params={{ agentId: a.id }} className="font-medium text-primary underline-offset-4 hover:underline">{a.name}</Link></TableCell>
                  <TableCell>{AGENT_KIND[a.kind]}</TableCell>
                  <TableCell>{a.phone ?? "—"}</TableCell>
                  <TableCell>{fmtEGP(Math.abs(a.balance))} <span className="text-muted-foreground text-xs">{balanceLabel(a.balance)}</span></TableCell>
                  <TableCell>{a.is_active ? "نشط" : "موقوف"}</TableCell>
                  <TableCell><Button size="icon" variant="ghost" onClick={() => setAgentDlg(a)}><Pencil className="h-4 w-4" /></Button></TableCell>
                </TableRow>
              ))}
              {!agents?.length && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">لا يوجد مناديب بعد</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>مناطق التوصيل</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setZoneDlg({ is_active: true })}><Plus className="ml-1 h-4 w-4" />منطقة</Button>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>المنطقة</TableHead><TableHead>الحالة</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {(zones ?? []).map((z) => (
                  <TableRow key={z.id}>
                    <TableCell>{z.name}</TableCell><TableCell>{z.is_active ? "نشطة" : "موقوفة"}</TableCell>
                    <TableCell><Button size="icon" variant="ghost" onClick={() => setZoneDlg(z)}><Pencil className="h-4 w-4" /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>تعريفة شحن جديدة (مندوب + منطقة)</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">التعريفة الجديدة تسري من لحظة اعتمادها، والقديمة تُغلق تلقائيًا ولا يُعاد حساب أي عملية سابقة.</p>
            <select className={selectCls} value={rateAgent} onChange={(e) => setRateAgent(e.target.value)}>
              <option value="">اختار المندوب/الشركة</option>
              {activeAgents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select className={selectCls} value={rateZone} onChange={(e) => setRateZone(e.target.value)}>
              <option value="">اختار المنطقة</option>
              {activeZones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
            {rateAgent && rateZone && (
              <p className="text-sm">السارية حاليًا: {currentRate(rates, rateAgent, rateZone) ? fmtEGP(currentRate(rates, rateAgent, rateZone)!.amount) : "لا يوجد"}</p>
            )}
            <Input type="number" min={0} placeholder="قيمة الشحن" value={rateAmount} onChange={(e) => setRateAmount(e.target.value)} />
            <Button disabled={busy} onClick={saveRate}>اعتماد التعريفة</Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>جدول التعريفات السارية</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>المندوب</TableHead>
              {activeZones.map((z) => <TableHead key={z.id}>{z.name}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {activeAgents.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">{a.name}</TableCell>
                  {activeZones.map((z) => {
                    const r = currentRate(rates, a.id, z.id);
                    return <TableCell key={z.id}>{r ? fmtEGP(r.amount) : "—"}</TableCell>;
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted-foreground">سجل كل التعريفات (التاريخي)</summary>
            <Table>
              <TableHeader><TableRow><TableHead>المندوب</TableHead><TableHead>المنطقة</TableHead><TableHead>القيمة</TableHead><TableHead>من</TableHead><TableHead>إلى</TableHead></TableRow></TableHeader>
              <TableBody>
                {(rates ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{agents?.find((a) => a.id === r.agent_id)?.name}</TableCell>
                    <TableCell>{zones?.find((z) => z.id === r.zone_id)?.name}</TableCell>
                    <TableCell>{fmtEGP(r.amount)}</TableCell>
                    <TableCell>{fmtDate(r.valid_from)}</TableCell>
                    <TableCell>{r.valid_to ? fmtDate(r.valid_to) : "سارية"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        </CardContent>
      </Card>

      <Dialog open={!!agentDlg} onOpenChange={(o) => !o && setAgentDlg(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{agentDlg?.id ? "تعديل" : "إضافة"} مندوب/شركة</DialogTitle></DialogHeader>
          {agentDlg && (
            <div className="space-y-3">
              <div><Label>الاسم</Label><Input value={agentDlg.name ?? ""} onChange={(e) => setAgentDlg({ ...agentDlg, name: e.target.value })} /></div>
              <div><Label>النوع</Label>
                <select className={selectCls} value={agentDlg.kind} onChange={(e) => setAgentDlg({ ...agentDlg, kind: e.target.value })}>
                  <option value="individual">مندوب فردي</option><option value="company">شركة شحن</option>
                </select>
              </div>
              <div><Label>الهاتف</Label><Input value={agentDlg.phone ?? ""} onChange={(e) => setAgentDlg({ ...agentDlg, phone: e.target.value })} /></div>
              <div><Label>ملاحظات</Label><Input value={agentDlg.notes ?? ""} onChange={(e) => setAgentDlg({ ...agentDlg, notes: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={agentDlg.is_active ?? true} onChange={(e) => setAgentDlg({ ...agentDlg, is_active: e.target.checked })} />نشط</label>
              <Button disabled={busy} onClick={saveAgent} className="w-full">حفظ</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!zoneDlg} onOpenChange={(o) => !o && setZoneDlg(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{zoneDlg?.id ? "تعديل" : "إضافة"} منطقة توصيل</DialogTitle></DialogHeader>
          {zoneDlg && (
            <div className="space-y-3">
              <div><Label>اسم المنطقة</Label><Input value={zoneDlg.name ?? ""} onChange={(e) => setZoneDlg({ ...zoneDlg, name: e.target.value })} /></div>
              <div><Label>ملاحظات</Label><Input value={zoneDlg.notes ?? ""} onChange={(e) => setZoneDlg({ ...zoneDlg, notes: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={zoneDlg.is_active ?? true} onChange={(e) => setZoneDlg({ ...zoneDlg, is_active: e.target.checked })} />نشطة</label>
              <Button disabled={busy} onClick={saveZone} className="w-full">حفظ</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
