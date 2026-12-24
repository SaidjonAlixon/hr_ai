import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type Props = {
  isMobile: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  footer?: ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  children: ReactNode;
};

/**
 * `<Popover>` ichida ishlatiladi: kompyuterda oddiy popover, telefonda pastdan chiquvchi to‘liq panel
 * (katta qatorlar, 16px qidiruv — iOS zoom qilmaydi, ro‘yxat butun balandlikda aylanadi).
 */
export function ResponsivePickerContent({
  isMobile,
  open,
  onOpenChange,
  title,
  subtitle,
  footer,
  className,
  align = "start",
  children,
}: Props) {
  if (!isMobile) {
    return (
      <PopoverContent className={cn("z-[100] w-[var(--radix-popover-trigger-width)] p-0", className)} align={align}>
        {children}
      </PopoverContent>
    );
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[130] bg-slate-950/50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "fixed inset-x-0 bottom-0 z-[131] flex h-[88dvh] flex-col overflow-hidden rounded-t-[26px] border-t border-border bg-background shadow-[0_-20px_60px_-20px_rgba(2,6,23,.45)] outline-none",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom data-[state=open]:duration-300",
            "[&_[cmdk-root]]:min-h-0 [&_[cmdk-root]]:flex-1 [&_[cmdk-root]]:rounded-none [&_[cmdk-root]]:bg-transparent",
            "[&_[cmdk-input-wrapper]]:mx-4 [&_[cmdk-input-wrapper]]:mb-1 [&_[cmdk-input-wrapper]]:rounded-2xl [&_[cmdk-input-wrapper]]:border [&_[cmdk-input-wrapper]]:bg-muted/50 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5",
            "[&_[cmdk-input]]:h-12 [&_[cmdk-input]]:text-base",
            "[&_[cmdk-list]]:!max-h-none [&_[cmdk-list]]:min-h-0 [&_[cmdk-list]]:flex-1 [&_[cmdk-list]]:overscroll-contain [&_[cmdk-list]]:px-2 [&_[cmdk-list]]:pb-4",
            "[&_[cmdk-item]]:min-h-[54px] [&_[cmdk-item]]:rounded-xl [&_[cmdk-item]]:px-3 [&_[cmdk-item]]:py-2.5 [&_[cmdk-item]]:text-[15px]",
            "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide",
            "pb-[env(safe-area-inset-bottom)]",
          )}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-muted-foreground/25" />
          <div className="flex shrink-0 items-start gap-3 px-5 pb-3 pt-3">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-[17px] font-semibold leading-tight tracking-tight">
                {title}
              </DialogPrimitive.Title>
              {subtitle ? (
                <DialogPrimitive.Description className="mt-0.5 text-xs text-muted-foreground">
                  {subtitle}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition active:scale-95"
              aria-label="Yopish"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          {children}
          {footer ? <div className="shrink-0 border-t border-border bg-background/95 px-4 pb-3 pt-3">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Ko‘p tanlashda panel pastidagi «Tayyor» tugmasi */
export function PickerDoneButton({ count, onDone, label }: { count: number; onDone: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onDone}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-[15px] font-semibold text-primary-foreground shadow-sm transition active:scale-[.98]"
    >
      {label}
      {count > 0 ? (
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-bold tabular-nums">{count}</span>
      ) : null}
    </button>
  );
}
