import { useMemo, useState } from "react";
import { Link } from "wouter";
import { Activity, Download, Eye, FolderOpen, KeyRound, Trash2, Upload } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatAudit, formatHujjatDate } from "@/lib/hujjatlar-api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HujjatBack, HujjatEmpty, HujjatKicker, HujjatSearch, HujjatShell } from "./ui";

const ACTION_LABEL: Record<string, string> = {
  view: "Ko‘rdi",
  download: "Yuklab oldi",
  upload: "Yukladi",
  delete: "O‘chirdi",
  open_folder: "Papkani ochdi",
  grant: "Ruxsat berdi",
};

const ACTION_FILTERS = [
  { id: "all", label: "Barchasi" },
  { id: "view", label: "Ko‘rish" },
  { id: "download", label: "Yuklab olish" },
  { id: "upload", label: "Yuklash" },
  { id: "delete", label: "O‘chirish" },
  { id: "open_folder", label: "Papka" },
  { id: "grant", label: "Ruxsat" },
] as const;

function ActionIcon({ action }: { action: string }) {
  const cls = "h-3.5 w-3.5";
  if (action === "view") return <Eye className={cls} />;
  if (action === "download") return <Download className={cls} />;
  if (action === "upload") return <Upload className={cls} />;
  if (action === "delete") return <Trash2 className={cls} />;
  if (action === "open_folder") return <FolderOpen className={cls} />;
  if (action === "grant") return <KeyRound className={cls} />;
  return <Activity className={cls} />;
}

function actionTone(action: string) {
  if (action === "view") return "bg-slate-500/10 text-slate-700 dark:text-slate-200";
  if (action === "download") return "bg-sky-500/15 text-sky-800 dark:text-sky-200";
  if (action === "upload") return "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200";
  if (action === "delete") return "bg-rose-500/15 text-rose-800 dark:text-rose-200";
  if (action === "grant") return "bg-orange-500/15 text-orange-800 dark:text-orange-200";
  return "bg-muted text-muted-foreground";
}

export default function HujjatlarAuditPage() {
  const { user } = useAuth();
  const accessQ = useHujjatAccess(!!user);
  const auditQ = useHujjatAudit(!!user && !!accessQ.data?.fullAccess);
  const [q, setQ] = useState("");
  const [action, setAction] = useState<(typeof ACTION_FILTERS)[number]["id"]>("all");

  const logs = auditQ.data?.logs ?? [];
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return logs.filter((l) => {
      if (action !== "all" && l.action !== action) return false;
      if (!s) return true;
      return (
        (l.userName || "").toLowerCase().includes(s) ||
        (l.detail || "").toLowerCase().includes(s) ||
        (ACTION_LABEL[l.action] || l.action).toLowerCase().includes(s)
      );
    });
  }, [logs, q, action]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of logs) map[l.action] = (map[l.action] || 0) + 1;
    return map;
  }, [logs]);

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

  return (
    <HujjatShell className="max-w-5xl">
      <div className="overflow-hidden rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <HujjatBack href="/hujjatlar" />
          <div>
            <HujjatKicker>
              <Activity className="h-3.5 w-3.5" />
              Audit
            </HujjatKicker>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Kim nima qildi</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Yuklash, ko‘rish, yuklab olish va o‘chirish jurnali.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { key: "view", label: "Ko‘rish", icon: Eye },
          { key: "download", label: "Yuklab olish", icon: Download },
          { key: "upload", label: "Yuklash", icon: Upload },
          { key: "delete", label: "O‘chirish", icon: Trash2 },
          { key: "open_folder", label: "Papka", icon: FolderOpen },
          { key: "grant", label: "Ruxsat", icon: KeyRound },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setAction(action === item.key ? "all" : (item.key as typeof action))}
            className={cn(
              "rounded-2xl border border-border bg-card px-3 py-3 text-left shadow-sm transition hover:border-teal-500/40",
              action === item.key && "border-teal-500/50 ring-1 ring-teal-500/20",
            )}
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase text-muted-foreground">
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{counts[item.key] || 0}</p>
          </button>
        ))}
      </div>

      <HujjatSearch value={q} onChange={setQ} placeholder="Ism yoki hujjat nomi bo‘yicha qidirish…" />

      <div className="flex flex-wrap gap-1.5">
        {ACTION_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setAction(f.id)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold transition",
              action === f.id
                ? "border-teal-600 bg-teal-700 text-white"
                : "border-border bg-card text-foreground hover:border-teal-500/40",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-4 py-3 text-sm font-semibold text-foreground">
          Jurnal · {filtered.length}
          {filtered.length !== logs.length ? (
            <span className="font-normal text-muted-foreground"> / {logs.length}</span>
          ) : null}
        </div>
        {auditQ.isLoading ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">Yuklanmoqda…</div>
        ) : filtered.length === 0 ? (
          <HujjatEmpty
            title={logs.length === 0 ? "Jurnal bo‘sh" : "Mos yozuv topilmadi"}
            hint={logs.length === 0 ? "Hali hech qanday harakat qayd etilmagan." : "Filtrni o‘zgartiring."}
          />
        ) : (
          <ul className="divide-y divide-border">
            {filtered.map((l) => (
              <li
                key={l.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {l.userName || `user#${l.userId}`}
                    <span
                      className={cn(
                        "ml-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase",
                        actionTone(l.action),
                      )}
                    >
                      <ActionIcon action={l.action} />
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
    </HujjatShell>
  );
}
