import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowLeft, Download, Eye, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { HujjatCaps } from "@/lib/hujjatlar-api";

export function HujjatShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full min-w-0 max-w-[1600px] space-y-5 px-3 py-4 sm:px-5 sm:py-6", className)}>
      {children}
    </div>
  );
}

export function HujjatPanel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[28px] border border-border bg-card shadow-[0_10px_30px_-18px_rgba(15,39,68,0.35)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function HujjatBack({ href, label = "Orqaga" }: { href: string; label?: string }) {
  return (
    <Button asChild variant="outline" size="sm" className="h-9 shrink-0 gap-1.5 rounded-xl px-3">
      <Link href={href}>
        <ArrowLeft className="h-4 w-4" />
        <span className="hidden sm:inline">{label}</span>
      </Link>
    </Button>
  );
}

export function HujjatKicker({
  children,
  extra,
}: {
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-teal-600/20 bg-teal-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-teal-800 dark:border-teal-400/30 dark:text-teal-200">
      {children}
      {extra}
    </div>
  );
}

export function CapPills({
  caps,
  size = "sm",
}: {
  caps?: Pick<HujjatCaps, "canUpload" | "canDownload" | "canView"> | null;
  size?: "sm" | "md";
}) {
  const pad = size === "md" ? "px-2.5 py-1 text-[11px]" : "px-2 py-0.5 text-[10px]";
  const icon = size === "md" ? "h-3.5 w-3.5" : "h-3 w-3";
  return (
    <div className="flex flex-wrap items-center gap-1.5 font-semibold uppercase tracking-wide">
      {caps?.canUpload ? (
        <span
          className={cn(
            "inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/12 text-emerald-800 ring-1 ring-emerald-500/20 dark:text-emerald-200",
            pad,
          )}
        >
          <Upload className={icon} />
          Yuklash
        </span>
      ) : null}
      {caps?.canDownload ? (
        <span
          className={cn(
            "inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-500/12 text-sky-800 ring-1 ring-sky-500/20 dark:text-sky-200",
            pad,
          )}
        >
          <Download className={icon} />
          Yuklab olish
        </span>
      ) : null}
      <span
        className={cn(
          "inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-500/10 text-slate-700 ring-1 ring-slate-500/15 dark:text-slate-200",
          pad,
        )}
      >
        <Eye className={icon} />
        Ko‘rish
      </span>
    </div>
  );
}

export function HujjatSearch({
  value,
  onChange,
  placeholder,
  latinOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  latinOnly?: boolean;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        className="h-12 w-full rounded-2xl border border-border bg-card pl-11 pr-4 text-sm text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-teal-500/30"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        inputMode={latinOnly ? "text" : undefined}
        spellCheck={latinOnly ? false : undefined}
      />
    </div>
  );
}

export function HujjatEmpty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-[28px] border border-dashed border-border bg-card px-6 py-16 text-center">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {hint ? <p className="mt-1.5 text-sm text-muted-foreground">{hint}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}
