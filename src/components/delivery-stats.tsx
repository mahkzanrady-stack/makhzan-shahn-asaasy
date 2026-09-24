import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fmtEGP } from "@/lib/dafter";

// إحصائيات الطلبات والمناديب — تُقرأ مباشرة من orders و agent_ledger و inventory_effects (مصدر الحقيقة)
const fmtN = (n: number) => new Intl.NumberFormat("ar-EG-u-nu-latn").format(n);

export function DeliveryStats({ since }: { since: Date | null }) {
  const { data, error } = useQuery({
    queryKey: ["delivery-stats", since?.toISOString() ?? "all"],
    queryFn: async () => {
      let oq = supabase.from("orders").select("status, return_state, is_postponed, total_amount, settlement_status").limit(10000);
      let lq = supabase.from("agent_ledger").select("entry_type, amount").limit(20000);
      let cq = supabase.from("agent_closings").select("settled_amount, total_due, remaining_balance").limit(10000);
      if (since) { oq = oq.gte("occurred_at", since.toISOString()); lq = lq.gte("occurred_at", since.toISOString()); cq = cq.gte("occurred_at", since.toISOString()); }
      let rq = supabase.from("order_returns").select("source").limit(20000);
      if (since) rq = rq.gte("occurred_at", since.toISOString());
      const [o, l, all, inv, cl, rt] = await Promise.all([
        oq, lq,
        supabase.from("agent_ledger").select("amount").limit(20000),
        supabase.from("inventory_effects").select("quantity_delta, total_cost, direction").eq("location", "agent_custody").limit(20000),
        cq, rq,
      ]);
      for (const r of [o, l, all, inv, cl, rt]) if (r.error) throw r.error;
      return { orders: o.data ?? [], ledger: l.data ?? [], allLedger: all.data ?? [], custody: inv.data ?? [], closingRows: cl.data ?? [], closings: (cl.data ?? []).length, returns: (rt.data ?? []) as { source: string }[] };
    },
  });
  if (error) return <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">تعذر تحميل إحصائيات الطلبات والمناديب: {(error as Error).message}</div>;
  if (!data) return null;
  const settledSum = data.closingRows.reduce((s, c) => s + Number(c.settled_amount || 0), 0);
  const closingRemain = data.closingRows.reduce((s, c) => s + Number(c.remaining_balance || 0), 0);

  const ord = data.orders;
  const cnt = (f: (x: (typeof ord)[number]) => boolean) => ord.filter(f).length;
  const sumL = (t: string) => data.ledger.filter((e) => e.entry_type === t).reduce((s, e) => s + Number(e.amount || 0), 0);
  const custodyQty = data.custody.reduce((s, e) => s + Number(e.quantity_delta || 0), 0);
  const custodyVal = data.custody.reduce((s, e) => s + Math.sign(Number(e.quantity_delta || 0)) * Math.abs(Number(e.total_cost || 0)), 0);
  const agentsBalance = data.allLedger.reduce((s, e) => s + Number(e.amount || 0), 0);

  const counts: [string, number][] = [
    ["إجمالي الطلبات", ord.filter((x) => x.status !== "cancelled").length],
    ["المسلمة", cnt((x) => x.status === "delivered" || x.status === "partially_delivered")],
    ["المؤجلة", cnt((x) => x.status === "postponed" || x.is_postponed)],
    ["مرتجع كلي", cnt((x) => x.status === "returned_full")],
    ["مرتجع جزئي", cnt((x) => x.status === "returned_partial")],
    ["مرتجع لم يُستلم", cnt((x) => x.return_state === "pending_full" || x.return_state === "pending_partial")],
    ["بعهدة المناديب", cnt((x) => x.status === "received")],
    ["التقفيلات", data.closings],
    ["عمليات مرتجع من العهدة", data.returns.filter((r) => r.source === "custody").length],
    ["عمليات مرتجع بعد التسليم", data.returns.filter((r) => r.source === "delivered").length],
  ];
  const money: [string, number][] = [
    ["قيمة الطلبات المستلمة", sumL("receipt_value")],
    ["قيمة المرتجعات", Math.abs(sumL("return_value"))],
    ["الشحن", Math.abs(sumL("receipt_shipping") + sumL("return_shipping"))],
    ["التحصيلات من المناديب", Math.abs(sumL("payment_in"))],
    ["مدفوع للمناديب", Math.abs(sumL("payment_out"))],
    ["الخصومات", Math.abs(sumL("discount"))],
    ["الغرامات", Math.abs(sumL("penalty"))],
    ["التعديلات", sumL("adjustment")],
    ["صافي الخصومات والغرامات والتعديلات", sumL("discount") + sumL("penalty") + sumL("adjustment")],
    ["المُسوّى في التقفيلات", settledSum],
    ["المتبقي بعد التقفيلات", closingRemain],
  ];

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold">الطلبات والمناديب</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {counts.map(([l, v]) => (
          <div key={l} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{l}</p>
            <p className="mt-1 text-xl font-bold">{fmtN(v)}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border bg-card p-5 space-y-2.5">
          <p className="text-sm font-semibold text-muted-foreground">حركة المناديب المالية</p>
          {money.map(([l, v]) => (
            <div key={l} className="flex justify-between text-sm"><span className="text-muted-foreground">{l}</span><span className="font-semibold">{fmtEGP(v)}</span></div>
          ))}
        </div>
        <div className="rounded-xl border bg-card p-5 space-y-2.5">
          <p className="text-sm font-semibold text-muted-foreground">الوضع الحالي</p>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">كمية بضاعة بعهدة المناديب</span><span className="font-semibold">{fmtN(custodyQty)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">قيمة العهدة (بالتكلفة)</span><span className="font-semibold">{fmtEGP(custodyVal)}</span></div>
          <div className="flex justify-between border-t pt-2.5 text-sm">
            <span className="font-medium">صافي أرصدة المناديب</span>
            <span className="font-bold">{fmtEGP(Math.abs(agentsBalance))} {agentsBalance > 0 ? "على المناديب" : agentsBalance < 0 ? "للمناديب" : ""}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
