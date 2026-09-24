import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { fmtEGP, fmtDate } from "@/lib/dafter";
import { ORDER_STATUS, dafterRpc, newKey, selectCls, useOrders, useProductNames, useProgress, useRefreshAll } from "@/lib/delivery";

type Ret = { id: string; return_no: number; occurred_at: string; orders?: { order_no: number }; source: string; return_value: number; return_shipping: number; agent_shipping_share: number };

export function AgentReturns({ agentId, history }: { agentId: string; history: Ret[] }) {
  const { data: orders } = useOrders();
  const { data: pnames } = useProductNames();
  const refresh = useRefreshAll();
  const [orderId, setOrderId] = useState("");
  const [source, setSource] = useState<"custody" | "delivered">("custody");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [retShip, setRetShip] = useState("0");
  const [agentShare, setAgentShare] = useState("0");
  const [notes, setNotes] = useState("");
  const [manualValue, setManualValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const keyRef = useRef(newKey());

  const agentOrders = (orders ?? []).filter((o) => o.agent_id === agentId && !["new", "postponed", "assigned", "cancelled"].includes(o.status));
  const [benId, setBenId] = useState("");
  const bens = [...new Map(agentOrders.filter((o) => o.beneficiary_id).map((o) => [o.beneficiary_id as string, o.beneficiaries?.name ?? "—"])).entries()];
  const benOrders = agentOrders.filter((o) => o.beneficiary_id === benId);
  const order = benOrders.find((o) => o.id === orderId) ?? null;
  const { data: prog } = useProgress(order ? [order.id] : []);
  const { data: orderShip = 0 } = useQuery({
    queryKey: ["order-ship", order?.id],
    enabled: !!order,
    queryFn: async () => {
      const { data } = await supabase.from("agent_receipt_orders").select("shipping_amount").eq("order_id", order!.id).maybeSingle();
      return Number(data?.shipping_amount ?? 0);
    },
  });
  const rows = (prog ?? []).map((p) => ({
    ...p,
    avail: source === "custody"
      ? Number(p.received_qty) - Number(p.delivered_qty) - Number(p.returned_custody_qty)
      : Number(p.delivered_qty) - Number(p.returned_delivered_qty),
  }));
  const value = rows.reduce((s, r) => s + Number(qty[r.order_item_id] || 0) * Number(r.unit_price), 0);
  const isPartial = rows.some((r) => r.avail > 0 && Number(qty[r.order_item_id] || 0) < r.avail);

  async function submit() {
    if (!order) { toast.error("اختار الطلب"); return; }
    const items = rows.map((r) => ({ order_item_id: r.order_item_id, quantity: Number(qty[r.order_item_id] || 0), avail: r.avail })).filter((i) => i.quantity > 0);
    if (!items.length) { toast.error("حدد كمية مرتجعة واحدة على الأقل"); return; }
    if (items.some((i) => i.quantity > i.avail)) { toast.error("الكمية المرتجعة أكبر من القابلة للإرجاع"); return; }
    const rs = Number(retShip || 0), as = Number(agentShare || 0);
    if (rs < 0 || as < 0) { toast.error("قيم الشحن لا تكون سالبة"); return; }
    if (as > rs) { toast.error("حصة المندوب أكبر من شحن المرتجع"); return; }
    let manual: number | null = null;
    if (isPartial) {
      if (manualValue.trim() === "") { toast.error("اكتب قيمة المرتجع الجزئي يدويًا"); return; }
      manual = Number(manualValue);
      if (!Number.isFinite(manual) || manual < 0) { toast.error("قيمة المرتجع غير صحيحة"); return; }
    }
    setBusy(true);
    try {
      await dafterRpc("dafter_create_return", {
        p_order_id: order.id, p_source: source, p_items: items.map(({ order_item_id, quantity }) => ({ order_item_id, quantity })),
        p_idempotency_key: keyRef.current, p_return_shipping: rs, p_agent_shipping_share: as, p_notes: notes || null, p_return_value: manual,
      });
      toast.success("تم اعتماد المرتجع");
      keyRef.current = newKey(); setOpen(false); setQty({}); setRetShip("0"); setAgentShare("0"); setNotes(""); setManualValue("");
      refresh();
    } catch { /* toast */ } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>مرتجع جديد (كلي أو جزئي)</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div><Label>المستفيد</Label>
            <select className={selectCls} value={benId} onChange={(e) => { setBenId(e.target.value); setOrderId(""); setQty({}); }}>
              <option value="">اختار المستفيد أولًا</option>
              {bens.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          {benId && <div><Label>الطلب</Label>
            <select className={selectCls} value={orderId} onChange={(e) => { setOrderId(e.target.value); setQty({}); }}>
              <option value="">اختار الطلب</option>
              {benOrders.map((o) => <option key={o.id} value={o.id}>#{o.order_no} · {fmtDate(o.occurred_at)} · {fmtEGP(o.total_amount)} · {ORDER_STATUS[o.status]} · {o.beneficiaries?.name}</option>)}
            </select>
            {!agentOrders.length && <p className="mt-1 text-xs text-muted-foreground">لا توجد طلبات مستلمة مع هذا المندوب</p>}
          </div>}
          {order && <Button onClick={() => setOpen(true)}>فتح نافذة المرتجع للطلب #{order.order_no}</Button>}
          {order && (
            <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto" dir="rtl">
              <DialogHeader><DialogTitle>مرتجع طلب #{order.order_no} · {order.beneficiaries?.name}</DialogTitle></DialogHeader>
              <div className="space-y-4">
              <div><Label>مصدر المرتجع</Label>
                <select className={selectCls} value={source} onChange={(e) => { setSource(e.target.value as typeof source); setQty({}); }}>
                  <option value="custody">من عهدة المندوب (لم يُسلَّم للعميل)</option>
                  <option value="delivered">بعد التسليم للعميل</option>
                </select></div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>المنتج</TableHead><TableHead>السعر</TableHead><TableHead>الأصلية</TableHead><TableHead>المُسلَّمة</TableHead>
                    <TableHead>مرتجع سابقًا من العهدة</TableHead><TableHead>مرتجع سابقًا بعد التسليم</TableHead><TableHead>المتاح</TableHead><TableHead>المستلم الآن</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.order_item_id}>
                        <TableCell>{pnames?.get(r.product_id)?.name}</TableCell><TableCell>{fmtEGP(r.unit_price)}</TableCell>
                        <TableCell>{Number(r.quantity ?? 0)}</TableCell><TableCell>{Number(r.delivered_qty)}</TableCell>
                        <TableCell>{Number(r.returned_custody_qty)}</TableCell><TableCell>{Number(r.returned_delivered_qty)}</TableCell>
                        <TableCell>{r.avail}</TableCell>
                        <TableCell><Input type="number" min={0} max={r.avail} disabled={r.avail <= 0} value={qty[r.order_item_id] ?? ""} onChange={(e) => setQty({ ...qty, [r.order_item_id]: e.target.value })} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Button variant="outline" size="sm" onClick={() => setQty(Object.fromEntries(rows.map((r) => [r.order_item_id, String(Math.max(0, r.avail))])))}>مرتجع كلي (كل المتاح)</Button>
              <div className="rounded-md border p-3 space-y-2">
                <Label>شحن على الراسل (تعويض المندوب عن محاولة تسليم لم تتم)</Label>
                <p className="text-xs text-muted-foreground">الأصل: الشحن يُستحق على المسلَّم فقط. لو فيه تقصير من الراسل، حدد تعويض المندوب — يُخصم مما عليه.{orderShip ? ` أجرة شحن الطلب: ${fmtEGP(orderShip)}` : ""}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant={Number(retShip) === 0 ? "default" : "outline"} onClick={() => setRetShip("0")}>بدون</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!orderShip} onClick={() => setRetShip(String(orderShip))}>أجرة كاملة</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!orderShip} onClick={() => setRetShip(String(orderShip / 2))}>نص أجرة</Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div><Label className="text-xs">المبلغ (أو حسب الاتفاق)</Label><Input type="number" min={0} value={retShip} onChange={(e) => setRetShip(e.target.value)} /></div>
                  <div><Label className="text-xs">ما يتحمله المندوب منه</Label><Input type="number" min={0} value={agentShare} onChange={(e) => setAgentShare(e.target.value)} /></div>
                  <div><Label className="text-xs">ملاحظات / سبب التقصير</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
                </div>
              </div>
              {isPartial ? (
                <div className="max-w-xs"><Label>قيمة المرتجع الجزئي (يدوي)</Label>
                  <Input type="number" min={0} value={manualValue} placeholder={String(value)} onChange={(e) => setManualValue(e.target.value)} />
                  <p className="mt-1 text-xs text-muted-foreground">القيمة حسب الأسعار: {fmtEGP(value)}</p></div>
              ) : <p className="text-sm">قيمة المرتجع: <b>{fmtEGP(value)}</b></p>}
              <Button disabled={busy} onClick={submit}>اعتماد المرتجع</Button>
              </div>
            </DialogContent>
            </Dialog>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>سجل المرتجعات</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>رقم</TableHead><TableHead>التاريخ</TableHead><TableHead>الطلب</TableHead><TableHead>المصدر</TableHead><TableHead>القيمة</TableHead><TableHead>شحن المرتجع</TableHead><TableHead>على المندوب</TableHead></TableRow></TableHeader>
            <TableBody>
              {history.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>#{r.return_no}</TableCell><TableCell>{fmtDate(r.occurred_at)}</TableCell><TableCell>#{r.orders?.order_no}</TableCell>
                  <TableCell>{r.source === "custody" ? "من العهدة" : "بعد التسليم"}</TableCell>
                  <TableCell>{fmtEGP(r.return_value)}</TableCell><TableCell>{fmtEGP(r.return_shipping)}</TableCell><TableCell>{fmtEGP(r.agent_shipping_share)}</TableCell>
                </TableRow>
              ))}
              {!history.length && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">لا توجد مرتجعات</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
