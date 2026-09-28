import dafterLogo from "@/assets/dafter-logo.png.asset.json";
import dafterSymbol from "@/assets/dafter-symbol.png.asset.json";
import { cn } from "@/lib/utils";

type BrandLogoProps = {
  compact?: boolean;
  className?: string;
  imageClassName?: string;
  lightText?: boolean;
};

export function BrandLogo({ compact = false, className, imageClassName, lightText = false }: BrandLogoProps) {
  if (!compact) {
    return (
      <img
        src={dafterLogo.url}
        alt="Dafter by S2G"
        className={cn("h-auto w-44 object-contain", imageClassName, className)}
      />
    );
  }

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <img
        src={dafterSymbol.url}
        alt=""
        aria-hidden="true"
        className={cn("h-10 w-12 shrink-0 object-contain", imageClassName)}
      />
      <span className={cn("text-xl font-extrabold leading-none", lightText ? "text-sidebar-foreground" : "text-secondary")}>
        Dafter
      </span>
    </div>
  );
}