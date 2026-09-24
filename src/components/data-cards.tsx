import { Children, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

// بطاقات مخصصة للقوائم التي تحتاج ترتيبًا أكثر اختصارًا على الشاشات الصغيرة.

export function MobileCards({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid items-start gap-2.5 sm:grid-cols-2 xl:grid-cols-3", className)}>{children}</div>;
}

export function CardItem({ children, className }: { children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const items = Children.toArray(children);
  const summary = items.slice(0, 3);
  const details = items.slice(3);
  return (
    <article className={cn("overflow-hidden rounded-xl border border-s-4 border-border/80 border-s-primary bg-card shadow-sm transition-all hover:border-primary/30", open && "border-primary/50 shadow-md", className)}>
      <div className={cn("border-b border-border/50 p-3", open && "bg-accent/35")}>
        <div className="grid grid-cols-2 items-start gap-x-3 gap-y-2 [&>*:first-child]:col-span-2">{summary}</div>
      </div>
      {open && details.length > 0 ? <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-b border-dashed bg-muted/35 p-3 [&>*:has(button)]:col-span-2">{details}</div> : null}
      {details.length > 0 ? (
        <Button type="button" variant="ghost" className="h-9 w-full rounded-none text-xs text-primary hover:bg-muted" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "إغلاق التفاصيل" : "عرض التفاصيل"}
          <ChevronDown className={cn("transition-transform duration-200", open && "rotate-180")} />
        </Button>
      ) : null}
    </article>
  );
}

export function CardHead({ title, subtitle, trailing }: { title: ReactNode; subtitle?: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <div className="min-w-0">
        <div className="truncate font-bold text-secondary">{title}</div>
        {subtitle != null && <div className="truncate text-xs text-muted-foreground">{subtitle}</div>}
      </div>
      {trailing != null && <div className="shrink-0">{trailing}</div>}
    </div>
  );
}

export function CardField({ label, children, className }: { label: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 text-sm", className)}>
      <span className="mb-0.5 block truncate text-[11px] text-muted-foreground">{label}</span>
      <span className="block min-w-0 truncate font-semibold text-secondary">{children}</span>
    </div>
  );
}

export function CardValues({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-3 gap-y-2">{children}</div>;
}

export function CardValue({ label, children }: { label: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0 border-e border-border/60 pe-2.5 last:border-0">
      <div className="truncate text-[11px] text-muted-foreground">{label}</div>
      <div className="truncate text-sm font-bold text-secondary">{children}</div>
    </div>
  );
}
