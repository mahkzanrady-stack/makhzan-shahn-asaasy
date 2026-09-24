import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MobileCards, CardItem, CardHead, CardField, CardValues, CardValue } from "@/components/data-cards";
import { Label } from "@/components/ui/label";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { fmtEGP } from "@/lib/dafter";

export const Route = createFileRoute("/_authenticated/products")({
  head: () => ({
    meta: [
      { title: "المنتجات | dafter" },
      { name: "description", content: "إدارة أصناف المخزن: الاسم والوحدة ورصيد أول المدة." },
      { property: "og:title", content: "المنتجات | dafter" },
      { property: "og:description", content: "إدارة أصناف المخزن: الاسم والوحدة ورصيد أول المدة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProductsPage,
});

type ProductRow = {
  id: string;
  name: string;
  unit: string;
  opening_stock: number;
  sale_price: number;
  purchase_price: number;
  notes: string | null;
  is_active: boolean;
};

const fmtQty = (n: number) => new Intl.NumberFormat("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }).format(n);

function ProductsPage() {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("قطعة");
  const [openingStock, setOpeningStock] = useState("0");
  const [purchasePrice, setPurchasePrice] = useState("0");
  const [salePrice, setSalePrice] = useState("0");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  const { data: rows } = useQuery({
    queryKey: ["products", "all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, unit, opening_stock, sale_price, purchase_price, notes, is_active")
        .order("name");
      if (error) throw error;
      return (data ?? []) as ProductRow[];
    },
  });

  // ملخص المخزون محسوب في قاعدة البيانات (inventory_product_summary)
  // الحركة القديمة goods_transactions تُعرض منفصلة ولا تُضاف للرصيد لتجنب تكرار الكميات
  const { data: summary } = useQuery({
    queryKey: ["inventory_effects", "summary"],
    queryFn: async () => {
      const { data, error } = await supabase.from("inventory_product_summary").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });

  const stock = useMemo(() => {
    const m = new Map<string, NonNullable<typeof summary>[number]>();
    for (const r of summary ?? []) if (r.product_id) m.set(r.product_id, r);
    return m;
  }, [summary]);

  const filtered = (rows ?? []).filter((p) =>
    !search.trim() ? true : `${p.name} ${p.unit} ${p.notes ?? ""}`.includes(search.trim()),
  );

  function openAdd() {
    setEditing(null);
    setName("");
    setUnit("قطعة");
    setOpeningStock("0");
    setPurchasePrice("0");
    setSalePrice("0");
    setNotes("");
    setOpen(true);
  }

  function openEdit(p: ProductRow) {
    setEditing(p);
    setName(p.name);
    setUnit(p.unit);
    setOpeningStock(String(p.opening_stock));
    setPurchasePrice(String(p.purchase_price ?? 0));
    setSalePrice(String(p.sale_price ?? 0));
    setNotes(p.notes ?? "");
    setOpen(true);
  }

  async function save() {
    if (!name.trim()) {
      toast.error("اكتب اسم المنتج");
      return;
    }
    if (!unit.trim()) {
      toast.error("اكتب وحدة القياس (قطعة، كرتونة، كيلو...)");
      return;
    }
    const stockValue = Number(openingStock);
    if (!Number.isFinite(stockValue) || stockValue < 0) {
      toast.error("رصيد أول المدة لازم يكون رقم صحيح مش بالسالب");
      return;
    }
    const buy = Number(purchasePrice);
    const sell = Number(salePrice);
    if (!Number.isFinite(buy) || buy < 0 || !Number.isFinite(sell) || sell < 0) {
      toast.error("سعر الشراء وسعر البيع لازم يكونوا أرقام مش بالسالب");
      return;
    }

    setSaving(true);
    if (editing) {
      const { error } = await supabase
        .from("products")
        .update({
          name: name.trim(),
          unit: unit.trim(),
          opening_stock: stockValue,
          purchase_price: buy,
          sale_price: sell,
          notes: notes.trim() || null,
        })
        .eq("id", editing.id);
      setSaving(false);
      if (error) {
        toast.error(error.code === "23505" ? "المنتج ده موجود قبل كده" : "حصلت مشكلة أثناء التعديل");
        return;
      }
      toast.success("اتعدل المنتج — الأسعار الجديدة هتتطبق على العمليات الجديدة فقط");
    } else {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        setSaving(false);
        return;
      }
      const { error } = await supabase.from("products").insert({
        user_id: userData.user.id,
        name: name.trim(),
        unit: unit.trim(),
        opening_stock: stockValue,
        purchase_price: buy,
        sale_price: sell,
        notes: notes.trim() || null,
      });
      setSaving(false);
      if (error) {
        toast.error(error.code === "23505" ? "المنتج ده موجود قبل كده" : "حصلت مشكلة أثناء الإضافة");
        return;
      }
      toast.success("اتضاف المنتج");
    }
    setOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["products"] });
  }

  async function remove(p: ProductRow) {
    const { error } = await supabase.from("products").delete().eq("id", p.id);
    if (error) {
      toast.error(
        error.code === "23503"
          ? "مينفعش يتحذف لأن ليه عمليات مسجلة. تقدر توقفه بدل الحذف."
          : "حصلت مشكلة أثناء الحذف",
      );
      return;
    }
    toast.success("اتحذف المنتج");
    await queryClient.invalidateQueries({ queryKey: ["products"] });
  }

  async function toggleActive(p: ProductRow) {
    const { error } = await supabase
      .from("products")
      .update({ is_active: !p.is_active })
      .eq("id", p.id);
    if (error) {
      toast.error("حصلت مشكلة");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["products"] });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">المنتجات</h2>
        <Button onClick={openAdd}>
          <Plus className="ml-2 h-4 w-4" />
          منتج جديد
        </Button>
      </div>

      <div className="relative">
        <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pr-9"
          placeholder="ابحث باسم المنتج أو الوحدة..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              لا يوجد منتجات — اضغط «منتج جديد» للبدء
            </p>
          ) : (
            <MobileCards>
              {filtered.map((p) => {
                const s = stock.get(p.id);
                const n = (v: unknown) => Number(v ?? 0);
                const balance = n(s?.total_qty ?? p.opening_stock);
                return (
                  <CardItem key={p.id}>
                    <CardHead
                      title={p.name}
                      subtitle={<span dir="ltr">{p.id.slice(0, 8)}</span>}
                      trailing={
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" onClick={() => openEdit(p)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => remove(p)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      }
                    />
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      <span><span className="text-xs text-muted-foreground">شراء: </span>{fmtEGP(Number(p.purchase_price ?? 0))}</span>
                      <span><span className="text-xs text-muted-foreground">بيع: </span>{fmtEGP(Number(p.sale_price ?? 0))}</span>
                      <span className="text-xs text-muted-foreground">وحدة: {p.unit}</span>
                    </div>
                    <CardValues>
                      <CardValue label="رصيد أول المدة">{fmtQty(Number(p.opening_stock))}</CardValue>
                      <CardValue label="داخل"><span className="text-chart-2">{fmtQty(n(s?.in_qty))}</span></CardValue>
                      <CardValue label="خارج"><span className="text-destructive">{fmtQty(n(s?.out_qty))}</span></CardValue>
                      <CardValue label="مرتجع">{fmtQty(n(s?.returned_qty))}</CardValue>
                      <CardValue label="تالف">{fmtQty(n(s?.damaged_qty))}</CardValue>
                      <CardValue label="تسويات">{fmtQty(n(s?.adjustment_qty))}</CardValue>
                      <CardValue label="المخزن">{fmtQty(n(s?.warehouse_qty ?? p.opening_stock))}</CardValue>
                      <CardValue label="عهدة المناديب">{fmtQty(n(s?.custody_qty))}</CardValue>
                      <CardValue label="إجمالي المخزون">
                        <span className={balance <= 0 ? "text-destructive" : ""}>
                          {fmtQty(balance)}{balance <= 0 ? " — خلص" : ""}
                        </span>
                      </CardValue>
                      <CardValue label="قيمة البضاعة الآن">{fmtEGP(Math.max(balance, 0) * Number(p.purchase_price ?? 0))}</CardValue>
                    </CardValues>
                    <CardField label="الحالة">
                      <button
                        onClick={() => toggleActive(p)}
                        className={p.is_active ? "text-sm text-chart-2" : "text-sm text-muted-foreground"}
                      >
                        {p.is_active ? "فعّال" : "موقوف"}
                      </button>
                    </CardField>
                  </CardItem>
                );
              })}
            </MobileCards>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "تعديل منتج" : "منتج جديد"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>اسم المنتج</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label>وحدة القياس</Label>
              <Input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="قطعة، كرتونة، كيلو..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>رصيد أول المدة</Label>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={openingStock}
                onChange={(e) => setOpeningStock(e.target.value)}
                dir="ltr"
                className="text-right"
              />
              {editing && (
                <p className="text-xs text-muted-foreground">
                  أي تعديل على رصيد أول المدة بيتسجل تلقائيًا في سجل التعديلات.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>سعر الشراء</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  dir="ltr"
                  className="text-right"
                />
              </div>
              <div className="space-y-1.5">
                <Label>سعر البيع</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  dir="ltr"
                  className="text-right"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>ملاحظات (اختياري)</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </div>
            <Button className="w-full" onClick={save} disabled={saving}>
              {saving ? "بيحفظ..." : editing ? "احفظ التعديل" : "إضافة"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
