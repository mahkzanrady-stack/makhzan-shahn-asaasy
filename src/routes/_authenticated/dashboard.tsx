import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { DeliveryStats } from "@/components/delivery-stats";
import { fmtEGP, periodStart, PERIOD_LABELS, type Period } from "@/lib/dafter";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "نظرة عامة | dafter" },
      { name: "description", content: "الخزينة والمخزون وقيمة البضاعة والمبيعات والمشتريات وحساب الناس والربح." },
      { property: "og:title", content: "نظرة عامة | dafter" },
      { property: "og:description", content: "الخزينة والمخزون وقيمة البضاعة والمبيعات والمشتريات وحساب الناس والربح." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OverviewPage,
});

type OperationRow = {
  type:
    | "sale"
    | "purchase"
    | "sale_return"
    | "purchase_return"
    | "customer_payment"
    | "supplier_payment"
    | "expense"
    | "other_income"
    | "stock_adjustment"
    | "damage"
    | "opening_balance";
  status: "active" | "cancelled" | "reversal";
  total_amount: number;
  paid_amount: number;
  remaining_amount: number | null;
  cost_amount: number;
  reference: string | null;
  occurred_at: string;
};

type CashEffect = { amount_delta: number; occurred_at: string };
type PartyEffect = { kind: "customer_receivable" | "supplier_payable"; amount_delta: number };
type StockValueRow = {
  product_id: string;
  name: string;
  total_qty: number;
  stock_value: number;
  is_negative: boolean;
  negative_deviation_value: number;
  purchase_price: number | null;
  warehouse_qty: number | null;
  custody_qty: number | null;
};
type LegacyMoney = { direction: "in" | "out"; amount: number; occurred_at: string };
type LegacyGoods = {
  direction: "in" | "out";
  amount: number;
  paid_amount: number;
  payment_type: "cash" | "credit" | "partial";
  product_id: string | null;
  quantity: number | null;
  occurred_at: string;
};

type Tone = "in" | "out" | undefined;

type DistKey = "grossProfit" | "otherIncome" | "salf" | "otherExpenses" | "damage" | "residual";
type DistRow = { label: string; value: number; tone?: "in" | "out"; note?: string };

const fmtQty = (n: number) => new Intl.NumberFormat("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }).format(n);

function SummaryCard({
  title,
  hint,
  rows,
}: {
  title: string;
  hint?: string;
  rows: { label: string; value: number; tone?: Tone; emphasize?: boolean; qty?: boolean }[];
}) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-sm font-semibold text-muted-foreground">{title}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      <div className="mt-3 space-y-2.5">
        {rows.map((r) => (
          <div
            key={r.label}
            className={`flex items-center justify-between gap-3 ${r.emphasize ? "border-t pt-2.5" : ""}`}
          >
            <span className={`text-sm ${r.emphasize ? "font-medium text-foreground" : "text-muted-foreground"}`}>
              {r.label}
            </span>
            <span
              className={
                r.emphasize
                  ? "text-base font-bold"
                  : r.tone === "in"
                    ? "text-sm font-semibold text-primary"
                    : r.tone === "out"
                      ? "text-sm font-semibold text-destructive"
                      : "text-sm font-semibold"
              }
            >
              {r.qty ? fmtQty(r.value) : fmtEGP(r.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// رصيد البضاعة الآن — تفصيل لكل منتج من المصدر الموحد product_stock_value (بدون أي إعادة حساب للقيمة)
function StockBreakdown({ rows, totalQty, totalValue }: { rows: StockValueRow[]; totalQty: number; totalValue: number }) {
  const list = rows
    .filter((r) => Number(r.total_qty || 0) !== 0 || Number(r.stock_value || 0) !== 0)
    .sort((a, b) => Number(b.stock_value || 0) - Number(a.stock_value || 0));
  return (
    <section className="rounded-3xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
        <div>
          <h3 className="text-base font-bold">رصيد البضاعة الآن</h3>
          <p className="text-xs text-muted-foreground">مخزن + عهدة المناديب · الكمية × سعر الشراء الحالي</p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">{fmtQty(list.length)} منتج</span>
      </div>
      {list.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">لا توجد بضاعة حاليًا</p>
      ) : (
        <ul className="max-h-[26rem] divide-y divide-border/60 overflow-auto">
          {list.map((r) => {
            const qty = Number(r.total_qty || 0);
            return (
              <li key={r.product_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-secondary">{r.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    سعر القطعة: {fmtEGP(Number(r.purchase_price || 0))} · مخزن {fmtQty(Number(r.warehouse_qty || 0))} · عهدة {fmtQty(Number(r.custody_qty || 0))}
                  </p>
                </div>
                <div className="text-end">
                  <p className={qty < 0 ? "text-sm font-extrabold text-destructive" : "text-sm font-extrabold text-secondary"}>{fmtQty(qty)} قطعة</p>
                  <p className="text-xs font-semibold text-primary">{fmtEGP(Number(r.stock_value || 0))}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-3 rounded-b-3xl border-t border-border/60 bg-accent/60 px-5 py-4">
        <div>
          <p className="text-xs text-muted-foreground">إجمالي عدد القطع</p>
          <p className="text-lg font-extrabold text-secondary">{fmtQty(totalQty)}</p>
        </div>
        <div className="text-end">
          <p className="text-xs text-muted-foreground">إجمالي قيمة البضاعة</p>
          <p className="text-lg font-extrabold text-primary">{fmtEGP(totalValue)}</p>
        </div>
      </div>
    </section>
  );
}

function OverviewPage() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<Period>("all");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [distDetail, setDistDetail] = useState<{ title: string; rows: DistRow[] } | null>(null);

  const { data: settings } = useQuery({
    queryKey: ["user_settings", user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_settings")
        .select("opening_balance")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data ?? { opening_balance: 0 };
    },
  });

  // ===== النظام الموحّد =====
  const { data: operations } = useQuery({
    queryKey: ["operations", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("operations")
        .select("type, status, total_amount, paid_amount, remaining_amount, cost_amount, reference, occurred_at")
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as OperationRow[];
    },
  });

  const { data: cashEffects } = useQuery({
    queryKey: ["cash_effects", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_effects")
        .select("amount_delta, occurred_at")
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as CashEffect[];
    },
  });

  const { data: shippingCosts } = useQuery({
    queryKey: ["shipping_costs", "overview"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).from("shipping_costs").select("normal_shipping, sender_shipping, occurred_at").limit(20000);
      if (error) throw error;
      return (data ?? []) as { normal_shipping: number; sender_shipping: number; occurred_at: string }[];
    },
  });

  const { data: partyEffects } = useQuery({
    queryKey: ["party_effects", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("party_effects")
        .select("kind, amount_delta")
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as PartyEffect[];
    },
  });

  const { data: stockRows } = useQuery({
    queryKey: ["product_stock_value"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("product_stock_value")
        .select("product_id, name, total_qty, stock_value, is_negative, negative_deviation_value, purchase_price, warehouse_qty, custody_qty")
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as StockValueRow[];
    },
  });

  const { data: agentBalances } = useQuery({
    queryKey: ["agent_balances", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase.from("agent_balances").select("agent_id, balance").limit(5000);
      if (error) throw error;
      return (data ?? []) as { agent_id: string; balance: number }[];
    },
  });

  // ===== الحركة القديمة (تاريخية — قراءة فقط) =====
  const { data: legacyMoney } = useQuery({
    queryKey: ["money_transactions", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("money_transactions")
        .select("direction, amount, occurred_at")
        .is("deleted_at", null)
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as LegacyMoney[];
    },
  });

  const { data: legacyGoods } = useQuery({
    queryKey: ["goods_transactions", "overview"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("goods_transactions")
        .select("direction, amount, paid_amount, payment_type, product_id, quantity, occurred_at")
        .is("deleted_at", null)
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as LegacyGoods[];
    },
  });

  const opening = Number(settings?.opening_balance ?? 0);

  const s = useMemo(() => {
    const from = periodStart(period);
    const inRange = (d: string) => !from || new Date(d) >= from;

    const ops = operations ?? [];
    // العمليات الفعّالة فقط: الملغاة والعكسية لا تُحسب كحركة
    const active = ops.filter((o) => o.status === "active");
    const activeInPeriod = active.filter((o) => inRange(o.occurred_at));
    const byType = (t: OperationRow["type"]) => activeInPeriod.filter((o) => o.type === t);
    const sumTotal = (t: OperationRow["type"]) =>
      byType(t).reduce((acc, o) => acc + Number(o.total_amount || 0), 0);

    const sales = sumTotal("sale") - sumTotal("sale_return");
    const purchases = sumTotal("purchase") - sumTotal("purchase_return");
    const collections = sumTotal("customer_payment");
    const supplierPayments = sumTotal("supplier_payment");
    const expenses = sumTotal("expense");
    const otherIncome = sumTotal("other_income");

    // الربح من الأسعار والتكاليف المحفوظة داخل العملية نفسها
    const profitOf = (t: OperationRow["type"], sign: number) =>
      byType(t).reduce(
        (acc, o) => acc + sign * (Number(o.total_amount || 0) - Number(o.cost_amount || 0)),
        0,
      );
    const grossProfit = profitOf("sale", 1) + profitOf("sale_return", -1);
    const damageCost = byType("damage").reduce((acc, o) => acc + Number(o.cost_amount || 0), 0);
    const damageCostAll = active
      .filter((o) => o.type === "damage")
      .reduce((acc, o) => acc + Number(o.cost_amount || 0), 0);

    // كل الوقت — لتوزيع حالة المشروع (الفرق عن رصيد أول المدة)
    const grossProfitAll = active.reduce(
      (acc, o) =>
        acc +
        (o.type === "sale"
          ? Number(o.total_amount || 0) - Number(o.cost_amount || 0)
          : o.type === "sale_return"
            ? -(Number(o.total_amount || 0) - Number(o.cost_amount || 0))
            : 0),
      0,
    );
    const expensesAll = active
      .filter((o) => o.type === "expense")
      .reduce((acc, o) => acc + Number(o.total_amount || 0), 0);
    const otherIncomeAll = active
      .filter((o) => o.type === "other_income")
      .reduce((acc, o) => acc + Number(o.total_amount || 0), 0);
    const salfOut = active
      .filter((o) => o.type === "expense" && (o.reference ?? "").includes("سلف"))
      .reduce((acc, o) => acc + Number(o.total_amount || 0), 0);
    // تكاليف الشحن من دفتر المناديب: العادي وشحن على الراسل منفصلين
    const shipInPeriod = (shippingCosts ?? []).filter((r) => inRange(r.occurred_at));
    const normalShipping = shipInPeriod.reduce((a, r) => a + Number(r.normal_shipping || 0), 0);
    const senderShipping = shipInPeriod.reduce((a, r) => a + Number(r.sender_shipping || 0), 0);
    const netProfit = grossProfit - expenses + otherIncome - damageCost - normalShipping - senderShipping;
    // كل الوقت — لحالة المشروع: الشحن من نفس المصدر الوحيد (القيود الفعّالة فقط، المستبدلة مستبعدة)
    const normalShippingAll = (shippingCosts ?? []).reduce((a, r) => a + Number(r.normal_shipping || 0), 0);
    const senderShippingAll = (shippingCosts ?? []).reduce((a, r) => a + Number(r.sender_shipping || 0), 0);
    const netSalesProfitAll = grossProfitAll - normalShippingAll - senderShippingAll;

    // الخزينة: أثر العمليات الجديدة (سجلات العكس تُصفّر الملغاة تلقائيًا)
    const newCashAll = (cashEffects ?? []).reduce((acc, r) => acc + Number(r.amount_delta || 0), 0);
    const newCashPeriod = (cashEffects ?? [])
      .filter((r) => inRange(r.occurred_at))
      .reduce((acc, r) => acc + Number(r.amount_delta || 0), 0);

    // الخزينة: الحركة القديمة (تاريخ فقط، بلا أي علاقة بالعمليات الجديدة)
    const lm = legacyMoney ?? [];
    const lg = legacyGoods ?? [];
    const legacyMoneyIn = lm.filter((r) => r.direction === "in").reduce((a, r) => a + Number(r.amount || 0), 0);
    const legacyMoneyOut = lm.filter((r) => r.direction === "out").reduce((a, r) => a + Number(r.amount || 0), 0);
    const legacyGoodsCashIn = lg
      .filter((r) => r.direction === "out")
      .reduce((a, r) => a + Number(r.paid_amount || 0), 0);
    const legacyGoodsCashOut = lg
      .filter((r) => r.direction === "in")
      .reduce((a, r) => a + Number(r.paid_amount || 0), 0);
    const legacyCashNet = legacyMoneyIn - legacyMoneyOut + legacyGoodsCashIn - legacyGoodsCashOut;

    // حساب الناس: الجديد من party_effects، والقديم من المتبقي في الحركة القديمة
    const newReceivable = (partyEffects ?? [])
      .filter((r) => r.kind === "customer_receivable")
      .reduce((a, r) => a + Number(r.amount_delta || 0), 0);
    const newPayable = (partyEffects ?? [])
      .filter((r) => r.kind === "supplier_payable")
      .reduce((a, r) => a + Number(r.amount_delta || 0), 0);
    const legacyReceivable = lg
      .filter((r) => r.direction === "out" && r.payment_type !== "cash")
      .reduce((a, r) => a + Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0)), 0);
    const legacyPayable = lg
      .filter((r) => r.direction === "in" && r.payment_type !== "cash")
      .reduce((a, r) => a + Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0)), 0);

    // المخزون: المصدر الموحد product_stock_value (مخزن + عهدة، max(qty,0) × سعر الشراء الحالي)
    let stockQty = 0;
    let stockValue = 0;
    const negativeInventory: StockValueRow[] = [];
    for (const r of stockRows ?? []) {
      stockQty += Number(r.total_qty || 0);
      stockValue += Number(r.stock_value || 0);
      if (r.is_negative) negativeInventory.push(r);
    }
    // مديونية المناديب: الرصيد الموجب أصل (المندوب مدين للمشروع) والسالب التزام (المشروع مدين للمندوب)
    const agentsReceivable = (agentBalances ?? []).reduce(
      (a, r) => a + Math.max(0, Number(r.balance || 0)),
      0,
    );
    const agentsPayable = (agentBalances ?? []).reduce(
      (a, r) => a + Math.max(0, -Number(r.balance || 0)),
      0,
    );

    return {
      sales,
      purchases,
      collections,
      supplierPayments,
      expenses,
      otherIncome,
      grossProfit,
      netProfit,
      normalShipping,
      senderShipping,
      damageCostAll,
      grossProfitAll,
      normalShippingAll,
      senderShippingAll,
      netSalesProfitAll,
      expensesAll,
      otherIncomeAll,
      salfOut,
      newCashAll,
      newCashPeriod,
      legacyCashNet,
      receivable: newReceivable + legacyReceivable,
      payable: newPayable + legacyPayable,
      stockQty,
      stockValue,
      negativeInventory,
      agentsReceivable,
      agentsPayable,
      opsCount: activeInPeriod.length,
      cancelledCount: ops.filter((o) => o.status === "cancelled").length,
    };
  }, [operations, cashEffects, partyEffects, stockRows, agentBalances, legacyMoney, legacyGoods, period, shippingCosts]);

  const currentBalance = opening + s.legacyCashNet + s.newCashAll;
  // قيمة المشروع = الأصول الحالية − الالتزامات الحالية (التالف خارج المخزون أصلًا فلا يُطرح مرة ثانية)
  const projectBalance =
    s.stockValue + currentBalance + s.receivable + s.agentsReceivable - s.payable - s.agentsPayable;

  // حالة المشروع: الفرق بين رصيد أول المدة ورصيد المشروع حالياً
  const projectChange = projectBalance - opening;
  const salf = s.salfOut;
  const otherExpenses = s.expensesAll - s.salfOut;
  const changeResidual =
    projectChange - (s.netSalesProfitAll + s.otherIncomeAll - s.expensesAll - s.damageCostAll);

  async function saveOpening() {
    const value = Number(draft);
    if (Number.isNaN(value)) {
      toast.error("اكتب رقم صحيح");
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("user_settings")
      .upsert({ user_id: user.id, opening_balance: value }, { onConflict: "user_id" });
    setSaving(false);
    if (error) {
      toast.error(`حصلت مشكلة أثناء الحفظ: ${error.message}`);
      return;
    }
    toast.success("اتحدّث رصيد أول المدة");
    setEditing(false);
    await queryClient.invalidateQueries({ queryKey: ["user_settings", user.id] });
  }

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });

  function openDistDetail(key: DistKey) {
    const activeOps = (operations ?? []).filter((o) => o.status === "active");
    if (key === "grossProfit") {
      setDistDetail({
        title: "تفاصيل أرباح البيع (صافي بعد الشحن)",
        rows: [
          ...activeOps
            .filter((o) => o.type === "sale" || o.type === "sale_return")
            .map((o) => {
              const profit = Number(o.total_amount || 0) - Number(o.cost_amount || 0);
              return {
                label: `${o.type === "sale" ? "بيع" : "مرتجع بيع"} — ${fmtDate(o.occurred_at)}`,
                value: o.type === "sale" ? profit : -profit,
                tone: o.type === "sale" ? ("in" as const) : ("out" as const),
                note: `إجمالي ${fmtEGP(Number(o.total_amount || 0))} — تكلفة ${fmtEGP(Number(o.cost_amount || 0))}`,
              };
            }),
          { label: "ربح البيع (قبل الشحن)", value: s.grossProfitAll },
          { label: "الشحن العادي", value: -s.normalShippingAll, tone: "out" as const },
          { label: "شحن على الراسل", value: -s.senderShippingAll, tone: "out" as const },
          { label: "صافي أرباح البيع", value: s.netSalesProfitAll },
        ],
      });
    } else if (key === "otherIncome") {
      setDistDetail({
        title: "تفاصيل الإيرادات الأخرى",
        rows: activeOps
          .filter((o) => o.type === "other_income")
          .map((o) => ({
            label: `إيراد آخر — ${fmtDate(o.occurred_at)}`,
            value: Number(o.total_amount || 0),
            tone: "in" as const,
          })),
      });
    } else if (key === "salf") {
      setDistDetail({
        title: "تفاصيل السلف",
        rows: activeOps
          .filter((o) => o.type === "expense" && (o.reference ?? "").includes("سلف"))
          .map((o) => ({
            label: `${o.reference || "سلفة"} — ${fmtDate(o.occurred_at)}`,
            value: -Number(o.total_amount || 0),
            tone: "out" as const,
          })),
      });
    } else if (key === "otherExpenses") {
      setDistDetail({
        title: "تفاصيل اموال خارجه أخرى",
        rows: activeOps
          .filter((o) => o.type === "expense" && !(o.reference ?? "").includes("سلف"))
          .map((o) => ({
            label: `${o.reference || "اموال خارجه"} — ${fmtDate(o.occurred_at)}`,
            value: -Number(o.total_amount || 0),
            tone: "out" as const,
          })),
      });
    } else if (key === "damage") {
      setDistDetail({
        title: "تفاصيل بضاعة التالف",
        rows: activeOps
          .filter((o) => o.type === "damage")
          .map((o) => ({
            label: `تالف — ${fmtDate(o.occurred_at)}`,
            value: -Number(o.cost_amount || 0),
            tone: "out" as const,
          })),
      });
    } else {
      setDistDetail({
        title: "تفاصيل الفروق الأخرى",
        rows: [
          {
            label: "قيمة البضاعة الموجودة حاليًا (مخزن + مناديب)",
            value: s.stockValue,
            note: "max(الكمية, 0) × سعر الشراء الحالي",
          },
          {
            label: "اللي على المناديب",
            value: s.agentsReceivable,
            note: "الرصيد الموجب في دفتر المناديب (صافي بعد الشحن)",
          },
          {
            label: "حركة النظام القديم (نقدية)",
            value: s.legacyCashNet,
            note: "الداخل − الخارج في الحركة القديمة",
          },
          {
            label: "اللي لينا (آجل العملاء)",
            value: s.receivable,
            note: "مش داخلة الخزينة لحد التحصيل",
          },
          {
            label: "اللي علينا (آجل الموردين)",
            value: -s.payable,
            tone: "out",
            note: "مش خارجة من الخزينة لحد الدفع",
          },
          {
            label: "الإجمالي (فروق أخرى)",
            value: changeResidual,
            note: "الفرق المتبقي بعد البطاقات الخمسة",
          },
        ],
      });
    }
  }

  const distCards: { key: DistKey; label: string; text: string; tone?: Tone }[] = [
    {
      key: "grossProfit",
      label: "أرباح البيع (صافي بعد الشحن)",
      text: `${s.netSalesProfitAll < 0 ? "−" : ""}${fmtEGP(Math.abs(s.netSalesProfitAll))}`,
      tone: s.netSalesProfitAll < 0 ? "out" : "in",
    },
    { key: "otherIncome", label: "إيرادات أخرى", text: fmtEGP(s.otherIncomeAll), tone: "in" },
    { key: "salf", label: "سلف", text: salf === 0 ? fmtEGP(0) : `−${fmtEGP(salf)}`, tone: "out" },
    {
      key: "otherExpenses",
      label: "اموال خارجه أخرى",
      text: otherExpenses === 0 ? fmtEGP(0) : `−${fmtEGP(otherExpenses)}`,
      tone: "out",
    },
    {
      key: "damage",
      label: "بضاعة التالف",
      text: s.damageCostAll === 0 ? fmtEGP(0) : `−${fmtEGP(s.damageCostAll)}`,
      tone: "out",
    },
    {
      key: "residual",
      label: "فروق أخرى (بضاعة وحركة قديمة)",
      text: changeResidual === 0 ? fmtEGP(0) : `${changeResidual < 0 ? "−" : "+"}${fmtEGP(Math.abs(changeResidual))}`,
      tone: changeResidual < 0 ? "out" : "in",
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">نظرة عامة</h2>
        <div className="w-40">
          <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["all", "today", "week", "month", "year"] as Period[]).map((p) => (
                <SelectItem key={p} value={p}>
                  {PERIOD_LABELS[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* حالة المشروع */}
      <div className="rounded-2xl border bg-card p-6 sm:p-8">
        <p className="text-sm text-muted-foreground">حالة المشروع</p>
        <p
          className={`mt-2 text-4xl font-bold tracking-tight sm:text-5xl ${
            projectChange > 0 ? "text-primary" : projectChange < 0 ? "text-destructive" : ""
          }`}
        >
          {projectChange > 0 ? "+" : ""}
          {fmtEGP(projectChange)}
        </p>
        <p className="mt-3 text-lg font-bold sm:text-xl">
          {fmtEGP(opening)} − {fmtEGP(projectBalance)}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {projectChange > 0
            ? "السبب أرباح"
            : projectChange < 0
              ? "في الغالب سلف أو اموال خارجه"
              : "مفيش تغيير"}
        </p>

        <p className="mt-5 text-sm font-medium">توزيع الفرق</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {distCards.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => openDistDetail(c.key)}
              className="cursor-pointer rounded-lg border p-3 text-start transition-colors hover:border-primary/60 hover:bg-accent/40"
            >
              <p className="text-xs text-muted-foreground">{c.label}</p>
              <p
                className={`mt-1 text-sm font-semibold ${
                  c.tone === "in" ? "text-primary" : c.tone === "out" ? "text-destructive" : ""
                }`}
              >
                {c.text}
              </p>
            </button>
          ))}
        </div>

        {projectChange !== 0 ? (
          <div className="mt-4 flex items-center justify-between border-t pt-3">
            <span className="text-sm font-medium text-foreground">
              {projectChange > 0 ? "إجمالي الزيادة" : "إجمالي النقص"}
            </span>
            <span
              className={`text-base font-bold ${
                projectChange > 0 ? "text-primary" : "text-destructive"
              }`}
            >
              {fmtEGP(projectChange)}
            </span>
          </div>
        ) : null}
      </div>

      <Dialog open={distDetail !== null} onOpenChange={(open) => !open && setDistDetail(null)}>
        <DialogContent dir="rtl" className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{distDetail?.title}</DialogTitle>
            <DialogDescription>كل العمليات اللي جابت الرقم ده (كل الفترات).</DialogDescription>
          </DialogHeader>
          {distDetail && distDetail.rows.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">مفيش عمليات.</p>
          ) : (
            <div className="space-y-2.5">
              {distDetail?.rows.map((r, i) => (
                <div key={i}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground">{r.label}</span>
                    <span
                      className={`text-sm font-semibold ${
                        r.tone === "in" ? "text-primary" : r.tone === "out" ? "text-destructive" : ""
                      }`}
                    >
                      {r.value < 0 ? `−${fmtEGP(Math.abs(r.value))}` : fmtEGP(r.value)}
                    </span>
                  </div>
                  {r.note ? <p className="text-xs text-muted-foreground">{r.note}</p> : null}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* رصيد المشروع */}
      <div className="rounded-2xl border bg-card p-6 sm:p-8">
        <p className="text-sm text-muted-foreground">رصيد المشروع</p>
        <p className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">{fmtEGP(projectBalance)}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          الأصول (البضاعة في المخزن ومع المناديب + الفلوس + اللي لينا + اللي على المناديب) − الالتزامات (اللي علينا + اللي لصالح المناديب)
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">البضاعة (مخزن + مناديب)</p>
            <p className="mt-1 text-sm font-semibold">{fmtEGP(s.stockValue)}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">الفلوس</p>
            <p className="mt-1 text-sm font-semibold">{fmtEGP(currentBalance)}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">اللي لينا</p>
            <p className="mt-1 text-sm font-semibold">{fmtEGP(s.receivable)}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">اللي على المناديب</p>
            <p className="mt-1 text-sm font-semibold">{fmtEGP(s.agentsReceivable)}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">اللي علينا</p>
            <p className="mt-1 text-sm font-semibold">{fmtEGP(s.payable)}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">اللي لصالح المناديب</p>
            <p className="mt-1 text-sm font-semibold">{fmtEGP(s.agentsPayable)}</p>
          </div>
        </div>

        {s.negativeInventory.length > 0 && (
          <div className="mt-4 rounded-lg border border-destructive/50 p-3 text-sm">
            <p className="font-semibold text-destructive">NEGATIVE_INVENTORY — رصيد سالب (قيمته محسوبة صفر)</p>
            <ul className="mt-2 space-y-1">
              {s.negativeInventory.map((r) => (
                <li key={r.product_id}>
                  {r.name}: الكمية {fmtQty(r.total_qty)} — الانحراف {fmtEGP(r.negative_deviation_value)}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t pt-4">
          <span className="text-sm text-muted-foreground">رصيد أول المدة:</span>
          {editing ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-32">
                <Input
                  inputMode="decimal"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  autoFocus
                />
              </div>
              <Button size="sm" onClick={saveOpening} disabled={saving}>
                حفظ
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                إلغاء
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraft(String(opening));
                setEditing(true);
              }}
              className="group inline-flex items-center gap-1.5 text-sm font-semibold hover:text-primary"
            >
              <span>{fmtEGP(opening)}</span>
              <span className="text-xs font-normal text-muted-foreground underline-offset-2 group-hover:underline">
                تعديل
              </span>
            </button>
          )}
        </div>
      </div>


      <StockBreakdown rows={stockRows ?? []} totalQty={s.stockQty} totalValue={s.stockValue} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SummaryCard
          title="البيع والشراء"
          hint="من العمليات الفعّالة في الفترة المختارة"
          rows={[
            { label: "المبيعات", value: s.sales, tone: "in" },
            { label: "المشتريات", value: s.purchases, tone: "out" },
            { label: "الفرق", value: s.sales - s.purchases, emphasize: true },
          ]}
        />

        <SummaryCard
          title="حساب الناس"
          hint="من عمليات البيع والشراء ناقص التحصيلات والمدفوعات"
          rows={[
            { label: "ليك عند العملاء", value: s.receivable, tone: "in" },
            { label: "عليك للموردين", value: s.payable, tone: "out" },
            { label: "الصافي", value: s.receivable - s.payable, emphasize: true },
          ]}
        />

        <SummaryCard
          title="التحصيل والدفع"
          hint="حركة نقدية وتسوية أرصدة — مش بيع ولا شراء"
          rows={[
            { label: "تحصيل من العملاء", value: s.collections, tone: "in" },
            { label: "دفع للموردين", value: s.supplierPayments, tone: "out" },
            { label: "الصافي", value: s.collections - s.supplierPayments, emphasize: true },
          ]}
        />

        <SummaryCard
          title="المصروفات والإيرادات"
          rows={[
            { label: "إيرادات أخرى", value: s.otherIncome, tone: "in" },
            { label: "مصروفات", value: s.expenses, tone: "out" },
            { label: "الصافي", value: s.otherIncome - s.expenses, emphasize: true },
          ]}
        />

        <SummaryCard
          title="الربح"
          hint="ربح البيع = المبيعات الإجمالية − تكلفة البضاعة. الصافي يخصم المصروفات والشحن العادي وشحن على الراسل"
          rows={[
            { label: "ربح البيع (قبل الشحن)", value: s.grossProfit, tone: "in" },
            { label: "الشحن العادي", value: s.normalShipping, tone: "out" },
            { label: "شحن على الراسل", value: s.senderShipping, tone: "out" },
            { label: "مصروفات وتالف", value: s.expenses, tone: "out" },
            { label: "الربح الصافي", value: s.netProfit, emphasize: true },
          ]}
        />
      </div>

      <DeliveryStats since={periodStart(period)} />

      <p className="text-xs text-muted-foreground">
        حركة الفترة المختارة من العمليات الجديدة: {fmtEGP(s.newCashPeriod)} — عدد العمليات الفعّالة:{" "}
        {fmtQty(s.opsCount)} — العمليات الملغاة (غير محسوبة): {fmtQty(s.cancelledCount)}
      </p>
    </div>
  );
}
