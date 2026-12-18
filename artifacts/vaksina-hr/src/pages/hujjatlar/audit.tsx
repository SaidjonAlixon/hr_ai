import { Link } from "wouter";
import { ArrowLeft, Activity } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatAudit, formatHujjatDate } from "@/lib/hujjatlar-api";
import { Button } from "@/components/ui/button";

const ACTION_LABEL: Record<string, string> = {
  view: "Ko‘rdi",
  download: "Yuklab oldi",
  upload: "Yukladi",
  delete: "O‘chirdi",
  open_folder: "Papkani ochdi",
  grant: "Ruxsat berdi",
};

export default function HujjatlarAuditPage() {
  const { user } = useAuth();
  const accessQ = useHujjatAccess(!!user);
  const auditQ = useHujjatAudit(!!user && !!accessQ.data?.fullAccess);

  if (accessQ.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Yuklanmoqda…
      </div>
    );
  }

  if (!accessQ.data?.fullAccess) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">Audit faqat direktor va bosh admin uchun.</p>
        <Button asChild className="mt-4" variant="outline">
          <Link href="/hujjatlar">Orqaga</Link>
        </Button>
      </div>
    );
  }

  const logs = auditQ.data?.logs ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex items-start gap-3">
        <Button asChild variant="ghost" size="icon" className="mt-0.5">
          <Link href="/hujjatlar">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <div className="inline-flex items-center gap-2 text-teal-700 dark:text-teal-300">
            <Activity className="h-5 w-5" />
            <span className="text-xs font-bold uppercase tracking-wide">Audit</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Kim nima qildi</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Yuklash, ko‘rish, yuklab olish va o‘chirish jurnali.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
        {auditQ.isLoading ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">Yuklanmoqda…</div>
        ) : logs.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">Jurnal bo‘sh</div>
        ) : (
          <ul className="divide-y divide-border/40">
            {logs.map((l) => (
              <li key={l.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {l.userName || `user#${l.userId}`}
                    <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                      {ACTION_LABEL[l.action] || l.action}
                    </span>
                  </p>
                  {l.detail ? (
                    <p className="truncate text-xs text-muted-foreground">{l.detail}</p>
                  ) : null}
                </div>
                <p className="shrink-0 text-[11px] text-muted-foreground">
                  {formatHujjatDate(l.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
