import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  Activity,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  KeyRound,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  downloadHujjatAudit,
  formatHujjatDate,
  hujjatAuditExportUrl,
  useHujjatAccess,
  useHujjatAudit,
  type HujjatAuditLog,
} from "@/lib/hujjatlar-api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { HujjatBack, HujjatEmpty, HujjatKicker, HujjatPanel, HujjatSearch, HujjatShell } from "./ui";

const ACTION_LABEL: Record<string, string> = {
  view: "Ko‘rdi",
  download: "Yuklab oldi",
  upload: "Yukladi",
  delete: "O‘chirdi",
  open_folder: "Papkani ochdi",
  grant: "Ruxsat berdi",
  section_create: "Bo‘lim yaratdi",
  section_update: "Bo‘limni o‘zgartirdi",
  section_delete: "Bo‘limni o‘chirdi",
  folder_create: "Papka yaratdi",
  folder_update: "Papkani o‘zgartirdi",
  folder_delete: "Papkani o‘chirdi",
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

function labelOf(log: HujjatAuditLog) {
  return log.actionLabel || ACTION_LABEL[log.action] || log.action;
}

function placeOf(log: HujjatAuditLog) {
  return [log.sectionTitle, log.folderTitle, log.fileName].filter(Boolean).join(" · ") || "—";
}

export default function HujjatlarAuditPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const accessQ = useHujjatAccess(!!user);
  const auditQ = useHujjatAudit(!!user && !!accessQ.data?.fullAccess);
  const [q, setQ] = useState("");
  const [action, setAction] = useState<(typeof ACTION_FILTERS)[number]["id"]>("all");
  const [busy, setBusy] = useState<"xlsx" | "pdf" | null>(null);
  const [preview, setPreview] = useState<"xlsx" | "pdf" | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const logs = auditQ.data?.logs ?? [];
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return logs.filter((l) => {
      if (action !== "all" && l.action !== action) return false;
      if (!s) return true;
      return [l.userName, l.detail, l.fileName, l.folderTitle, l.sectionTitle, labelOf(l), l.ip]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(s));
    });
  }, [logs, q, action]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of logs) map[l.action] = (map[l.action] || 0) + 1;
    return map;
  }, [logs]);

  useEffect(() => {
    if (preview !== "pdf") {
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    let alive = true;
    let objectUrl: string | null = null;
    void fetch(hujjatAuditExportUrl("pdf"), { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error("PDF ochilmadi");
        return res.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setPdfUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch((err: unknown) => {
        toast({
          title: "PDF ochilmadi",
          description: err instanceof Error ? err.message : "Xatolik",
          variant: "destructive",
        });
        setPreview(null);
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [preview, toast]);

  async function onDownload(format: "xlsx" | "pdf") {
    setBusy(format);
    try {
      await downloadHujjatAudit(format);
    } catch (err) {
      toast({
        title: "Yuklab bo‘lmadi",
        description: err instanceof Error ? err.message : "Xatolik",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  }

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
    <HujjatShell>
      <HujjatPanel className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <HujjatBack href="/hujjatlar" label="Arxiv" />
            <div>
              <HujjatKicker>
                <Activity className="h-3.5 w-3.5" />
                Audit
              </HujjatKicker>
              <h1 className="mt-2 text-2xl font-bold tracking-tight">Kim nima qildi</h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Har bir yozuvda xodim, harakat, bo‘lim, papka va hujjat ko‘rinadi. Jurnalni Excel yoki PDF qilib
                saytda ochish va yuklab olish mumkin.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="gap-1.5" onClick={() => setPreview("xlsx")}>
              <FileSpreadsheet className="h-4 w-4" />
              Excelni ko‘rish
            </Button>
            <Button
              variant="outline"
              className="gap-1.5"
              disabled={busy === "xlsx"}
              onClick={() => void onDownload("xlsx")}
            >
              <Download className="h-4 w-4" />
              Excel yuklab olish
            </Button>
            <Button variant="outline" className="gap-1.5" onClick={() => setPreview("pdf")}>
              <FileText className="h-4 w-4" />
              PDFni ko‘rish
            </Button>
            <Button
              className="gap-1.5 bg-teal-700 text-white hover:bg-teal-600"
              disabled={busy === "pdf"}
              onClick={() => void onDownload("pdf")}
            >
              <Download className="h-4 w-4" />
              PDF yuklab olish
            </Button>
          </div>
        </div>
      </HujjatPanel>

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

      <HujjatSearch
        value={q}
        onChange={setQ}
        placeholder="Xodim, bo‘lim, papka yoki hujjat bo‘yicha qidirish…"
      />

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
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <p className="text-sm font-semibold text-foreground">
            Jurnal · {filtered.length}
            {filtered.length !== logs.length ? (
              <span className="font-normal text-muted-foreground"> / {logs.length}</span>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">Eng yangisi yuqorida</p>
        </div>
        {auditQ.isLoading ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">Yuklanmoqda…</div>
        ) : filtered.length === 0 ? (
          <HujjatEmpty
            title={logs.length === 0 ? "Jurnal bo‘sh" : "Mos yozuv topilmadi"}
            hint={logs.length === 0 ? "Hali hech qanday harakat qayd etilmagan." : "Filtrni o‘zgartiring."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[980px] w-full text-left text-sm">
              <thead className="bg-muted/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Vaqt</th>
                  <th className="px-4 py-2.5">Xodim</th>
                  <th className="px-4 py-2.5">Harakat</th>
                  <th className="px-4 py-2.5">Bo‘lim</th>
                  <th className="px-4 py-2.5">Papka</th>
                  <th className="px-4 py-2.5">Hujjat</th>
                  <th className="px-4 py-2.5">Izoh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((l) => (
                  <tr key={l.id} className="align-top hover:bg-muted/40">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      {formatHujjatDate(l.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{l.userName || `user#${l.userId}`}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase",
                          actionTone(l.action),
                        )}
                      >
                        <ActionIcon action={l.action} />
                        {labelOf(l)}
                      </span>
                    </td>
                    <td className="max-w-[180px] px-4 py-3 text-foreground">{l.sectionTitle || "—"}</td>
                    <td className="max-w-[180px] px-4 py-3 text-foreground">{l.folderTitle || "—"}</td>
                    <td className="max-w-[200px] px-4 py-3 text-foreground">{l.fileName || "—"}</td>
                    <td className="max-w-[240px] px-4 py-3 text-xs text-muted-foreground">{l.detail || placeOf(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {preview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4">
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div>
                <p className="font-semibold text-foreground">
                  {preview === "pdf" ? "Audit PDF" : "Audit Excel"}
                </p>
                <p className="text-xs text-muted-foreground">To‘liq jurnal · {logs.length} ta yozuv</p>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => void onDownload(preview)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Yuklab olish
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setPreview(null)} aria-label="Yopish">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {preview === "pdf" ? (
              pdfUrl ? (
                <iframe title="Audit PDF" src={pdfUrl} className="h-[75vh] w-full border-0 bg-muted" />
              ) : (
                <p className="px-4 py-16 text-center text-sm text-muted-foreground">PDF ochilmoqda…</p>
              )
            ) : (
              <div className="min-h-0 flex-1 overflow-auto">
                <table className="min-w-[900px] w-full text-left text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      {["Vaqt", "Xodim", "Harakat", "Bo‘lim", "Papka", "Hujjat", "Izoh"].map((h) => (
                        <th key={h} className="border-b border-border px-3 py-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id} className="odd:bg-background even:bg-muted/40">
                        <td className="whitespace-nowrap px-3 py-1.5">{formatHujjatDate(l.createdAt)}</td>
                        <td className="px-3 py-1.5">{l.userName || "—"}</td>
                        <td className="px-3 py-1.5">{labelOf(l)}</td>
                        <td className="px-3 py-1.5">{l.sectionTitle || "—"}</td>
                        <td className="px-3 py-1.5">{l.folderTitle || "—"}</td>
                        <td className="px-3 py-1.5">{l.fileName || "—"}</td>
                        <td className="px-3 py-1.5">{l.detail || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </HujjatShell>
  );
}
