import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { fmtEGP, fmtDate } from "@/lib/dafter";
import { ORDER_STATUS, currentRate, dafterRpc, newKey, selectCls, useAgents, useOrders, useRates, useRefreshAll } from "@/lib/delivery";

export const Route = createFileRoute("/_authenticated/receipts")({
  head: () => ({
    meta: [
      { title: "الاستلام | dafter" },
      { name: "description", content: "تسليم الطلبات للمندوب: حساب الشحن حسب التعريفة السارية، الصافي، المدفوع والمتبقي." },
      { property: "og:title", content: "الاستلام | dafter" },
      { property: "og:description", content: "تسليم الطلبات للمندوب وحساب الشحن والصافي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReceiptsPage,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function ReceiptsPage() {
  const { data: agents } = useAgents();
  const { data: orders } = useOrders();
  const { data: rates } = useRates();
  const refresh = useRefreshAll();
  const [agent, setAgent] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<"full" | "partial" | "credit">("credit");
  const [paid, setPaid] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(newKey());

  const { data: receipts } = useQuery({
    queryKey: ["agent_receipts"],
    queryFn: async () => {
      const { data, error } = await db.from("agent_receipts").select("*, agents(name)").order("occurred_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const eligible = (orders ?? []).filter((o) => ["new", "postponed", "assigned"].includes(o.status) && (!o.agent_id || o.agent_id === agent));
  const chosen = eligible.filter((o) => sel.has(o.id));
  const lines = chosen.map((o) => ({ o, rate: currentRate(rates, agent, o.zone_id) }));
  const value = chosen.reduce((s, o) => s + Number(o.total_amount), 0);
  const ship = lines.reduce((s, l) => s + Number(l.rate?.amount ?? 0), 0);
  const net = value - ship;
  const paidNum = mode === "full" ? net : mode === "credit" ? 0 : Number(paid || 0);
  const missing = lines.filter((l) => !l.rate);

  async function submit() {
    if (!agent) { toast.error("اختار المندوب/الشركة"); return; }
    if (!chosen.length) { toast.error("اختار طلبًا واحدًا على الأقل"); return; }
    if (missing.length) { toast.error("يوجد طلبات بدون تعريفة شحن سارية لهذا المندوب"); return; }
    if (mode === "partial" && (!(paidNum > 0) || paidNum >= net)) { toast.error("المدفوع الجزئي لازم يكون أكبر من صفر وأقل من الصافي"); return; }
    setBusy(true);
    try {
      await dafterRpc("dafter_create_receipt", { p_agent_id: agent, p_order_ids: chosen.map((o) => o.id), p_paid_amount: Math.max(0, paidNum), p_idempotency_key: keyRef.current, p_notes: notes || null });
      toast.success("تم اعتماد الاستلام — البضاعة الآن بعهدة المندوب");
      keyRef.current = newKey(); setSel(new Set()); setPaid(""); setNotes("");
      refresh();
    } catch { /* toast */ } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">الاستلام (تسليم الطلبات للمندوب)</h1>
      <Card>
        <CardHeader><CardTitle>استلام جديد</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <select className={selectCls} value={agent} onChange={(e) => { setAgent(e.target.value); setSel(new Set()); }}>
            <option value="">اختار المندوب/الشركة</option>
            {(agents ?? []).filter((a) => a.is_active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {agent && (
            <>
              <Table>
                <TableHeader><TableRow><TableHead></TableHead><TableHead>رقم</TableHead><TableHead>المستفيد</TableHead><TableHead>المنطقة</TableHead><TableHead>الحالة</TableHead><TableHead>القيمة</TableHead><TableHead>الشحن (السارية)</TableHead></TableRow></TableHeader>
                <TableBody>
                  {eligible.map((o) => {
                    const r = currentRate(rates, agent, o.zone_id);
                    return (
                      <TableRow key={o.id}>
                        <TableCell><input type="checkbox" checked={sel.has(o.id)} onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(o.id); else s.delete(o.id); setSel(s); }} /></TableCell>
                        <TableCell>#{o.order_no}</TableCell><TableCell>{o.beneficiaries?.name}</TableCell><TableCell>{o.delivery_zones?.name}</TableCell>
                        <TableCell>{ORDER_STATUS[o.status]}</TableCell><TableCell>{fmtEGP(o.total_amount)}</TableCell>
                        <TableCell className={r ? "" : "text-destructive"}>{r ? fmtEGP(r.amount) : "لا توجد تعريفة"}</TableCell>
                      </TableRow>
                    );
                  })}
                  {!eligible.length && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">لا توجد طلبات متاحة للاستلام</TableCell></TableRow>}
                </TableBody>
              </Table>
              <div className="grid gap-2 rounded-md border p-4 text-sm sm:grid-cols-4">
                <div>عدد الطلبات: <b>{chosen.length}</b></div>
                <div>قيمة الطلبات: <b>{fmtEGP(value)}</b></div>
                <div>إجمالي الشحن: <b>{fmtEGP(ship)}</b></div>
                <div>الصافي المستحق: <b>{fmtEGP(net)}</b></div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><Label>التسوية</Label>
                  <select className={selectCls} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                    <option value="full">دفع كامل</option><option value="partial">دفع جزئي</option><option value="credit">آجل</option>
                  </select></div>
                {mode === "partial" && <div><Label>المدفوع</Label><Input type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value)} /></div>}
                <div><Label>ملاحظات</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
              </div>
              <p className="text-sm">المدفوع: <b>{fmtEGP(paidNum)}</b> · المتبقي: <b>{fmtEGP(net - paidNum)}</b></p>
              <Button disabled={busy} onClick={submit}>اعتماد الاستلام</Button>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>سجل الاستلامات</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>رقم</TableHead><TableHead>التاريخ</TableHead><TableHead>المندوب</TableHead><TableHead>القطع</TableHead><TableHead>القيمة</TableHead><TableHead>الشحن</TableHead><TableHead>الصافي</TableHead><TableHead>المدفوع</TableHead><TableHead>المتبقي</TableHead></TableRow></TableHeader>
            <TableBody>
              {(receipts ?? []).map((r: { id: string; receipt_no: number; occurred_at: string; agents?: { name: string }; total_pieces: number; total_value: number; total_shipping: number; net_due: number; paid_amount: number; remaining_amount: number }) => (
                <TableRow key={r.id}>
                  <TableCell>#{r.receipt_no}</TableCell><TableCell>{fmtDate(r.occurred_at)}</TableCell><TableCell>{r.agents?.name}</TableCell><TableCell>{r.total_pieces}</TableCell>
                  <TableCell>{fmtEGP(r.total_value)}</TableCell><TableCell>{fmtEGP(r.total_shipping)}</TableCell><TableCell>{fmtEGP(r.net_due)}</TableCell>
                  <TableCell>{fmtEGP(r.paid_amount)}</TableCell><TableCell>{fmtEGP(r.remaining_amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
