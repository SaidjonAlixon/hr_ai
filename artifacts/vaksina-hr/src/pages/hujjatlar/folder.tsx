import { useDeferredValue, useMemo, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import {
  Upload,
  Eye,
  Download,
  Trash2,
  FileText,
  FileSpreadsheet,
  Hash,
  X,
  Image as ImageIcon,
  Folder,
  Search,
  Info,
  Users,
  Archive,
  ArchiveRestore,
  ArrowRight,
  HardDrive,
  Minimize2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  useHujjatFolder,
  useUploadHujjatFile,
  useDeleteHujjatFile,
  useUnarchiveHujjatFile,
  useHujjatFileActivity,
  downloadHujjatFile,
  hujjatFileViewUrl,
  formatHujjatDate,
  formatHujjatMb,
  shortHash,
  HUJJAT_TONE,
  isLatinHujjatName,
  filterLatinInput,
  type HujjatFile,
} from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { CapPills, HujjatBack, HujjatEmpty, HujjatPanel, HujjatShell } from "./ui";
import { HujjatSheetPreview } from "./sheet-preview";
import { HujjatDocPreview } from "./doc-preview";

const ACCEPT =
  ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt,application/pdf,image/*,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function suggestLatinName(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, "");
  const cleaned = filterLatinInput(base).replace(/\s+/g, " ").trim();
  if (cleaned.length >= 2) return cleaned.slice(0, 120);
  return "Document";
}

const UPLOAD_FORMATS = [
  { label: "PDF", Icon: FileText, className: "bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-300" },
  { label: "PNG", Icon: ImageIcon, className: "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300" },
  { label: "JPG", Icon: ImageIcon, className: "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300" },
  { label: "DOC", Icon: FileText, className: "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300" },
  { label: "XLS", Icon: FileSpreadsheet, className: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300" },
] as const;

function extTone(ext: string) {
  if (ext === "pdf") return "bg-rose-500/15 text-rose-700 dark:text-rose-300";
  if (["png", "jpg", "jpeg", "webp"].includes(ext)) return "bg-sky-500/15 text-sky-700 dark:text-sky-300";
  if (["xls", "xlsx", "csv"].includes(ext)) return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
  if (["doc", "docx"].includes(ext)) return "bg-violet-500/15 text-violet-700 dark:text-violet-300";
  return "bg-muted text-muted-foreground";
}

function FileActivityPanel({
  file,
  onClose,
}: {
  file: HujjatFile;
  onClose: () => void;
}) {
  const q = useHujjatFileActivity(file.id, true);
  const data = q.data;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
              Hujjat ma’lumoti
            </p>
            <h2 className="truncate text-base font-bold text-foreground">{file.originalName}</h2>
          </div>
          <Button size="icon" variant="ghost" onClick={onClose} aria-label="Yopish">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
          {q.isLoading ? (
            <p className="py-8 text-center text-muted-foreground">Yuklanmoqda…</p>
          ) : q.isError ? (
            <p className="py-8 text-center text-rose-600">
              {(q.error as Error)?.message || "Ma’lumot yuklanmadi"}
            </p>
          ) : data ? (
            <>
              <section className="rounded-2xl border border-border bg-muted p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Yuklagan</p>
                <p className="mt-1 font-semibold text-foreground">
                  {data.file.uploadedByName || "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatHujjatDate(data.file.uploadedAt)} · {data.file.sizeLabel}
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground" title={data.file.sha256}>
                  SHA-256: {shortHash(data.file.sha256)}
                </p>
              </section>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl border border-border bg-background p-3">
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase text-muted-foreground">
                    <Eye className="h-3.5 w-3.5" />
                    Ko‘rishlar
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                    {data.stats.viewCount}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {data.stats.uniqueViewers} kishi
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-background p-3">
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase text-muted-foreground">
                    <Download className="h-3.5 w-3.5" />
                    Yuklab olishlar
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                    {data.stats.downloadCount}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {data.stats.uniqueDownloaders} kishi
                  </p>
                </div>
              </div>

              <section>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
                  <Eye className="h-3.5 w-3.5" />
                  Kimlar ko‘rgan
                </div>
                {data.viewers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Hali hech kim ko‘rmagan</p>
                ) : (
                  <ul className="divide-y divide-border rounded-2xl border border-border">
                    {data.viewers.map((v) => (
                      <li key={`v-${v.userId}`} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {v.userName || `user#${v.userId}`}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            oxirgi: {formatHujjatDate(v.lastAt)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-teal-500/15 px-2 py-0.5 text-xs font-bold text-teal-800 dark:text-teal-200">
                          {v.count}×
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
                  <Download className="h-3.5 w-3.5" />
                  Kimlar yuklab olgan
                </div>
                {data.downloaders.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Hali yuklab olinmagan</p>
                ) : (
                  <ul className="divide-y divide-border rounded-2xl border border-border">
                    {data.downloaders.map((v) => (
                      <li key={`d-${v.userId}`} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {v.userName || `user#${v.userId}`}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            oxirgi: {formatHujjatDate(v.lastAt)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-orange-500/15 px-2 py-0.5 text-xs font-bold text-orange-800 dark:text-orange-200">
                          {v.count}×
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  So‘nggi harakatlar
                </div>
                {data.recent.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Harakat yo‘q</p>
                ) : (
                  <ul className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-border p-2">
                    {data.recent.map((r) => (
                      <li
                        key={r.id}
                        className="flex items-start justify-between gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-foreground">
                            {r.userName || `user#${r.userId}`}
                          </span>
                          <span className="text-muted-foreground">
                            {" · "}
                            {r.action === "view"
                              ? "ko‘rdi"
                              : r.action === "download"
                                ? "yuklab oldi"
                                : r.action === "upload"
                                  ? "yukladi"
                                  : r.action === "archive"
                                    ? "arxivladi"
                                    : r.action === "unarchive"
                                      ? "arxivdan qaytardi"
                                      : r.action}
                          </span>
                        </div>
                        <span className="shrink-0 text-muted-foreground">
                          {formatHujjatDate(r.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function HujjatlarFolderPage() {
  const { id } = useParams<{ id: string }>();
  const folderId = Number(id);
  const { user } = useAuth();
  const { toast } = useToast();
  const folderQ = useHujjatFolder(folderId, !!user && Number.isFinite(folderId));
  const uploadM = useUploadHujjatFile(folderId);
  const deleteM = useDeleteHujjatFile();
  const unarchiveM = useUnarchiveHujjatFile();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [infoFile, setInfoFile] = useState<HujjatFile | null>(null);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [tab, setTab] = useState<"active" | "archive">("active");
  const [replaceTarget, setReplaceTarget] = useState<HujjatFile | null>(null);

  const data = folderQ.data;
  const caps = data?.caps;
  const previewFile = useMemo(
    () => data?.files.find((f) => f.id === previewId) ?? null,
    [data?.files, previewId],
  );

  const activeFiles = useMemo(() => (data?.files ?? []).filter((f) => !f.archivedAt), [data?.files]);
  const archivedFiles = useMemo(
    () =>
      (data?.files ?? [])
        .filter((f) => f.archivedAt)
        .sort((a, b) => String(b.archivedAt).localeCompare(String(a.archivedAt))),
    [data?.files],
  );
  const tabFiles = tab === "archive" ? archivedFiles : activeFiles;
  const folderBytes = useMemo(
    () => (data?.files ?? []).reduce((n, f) => n + (Number(f.sizeBytes) || 0), 0),
    [data?.files],
  );
  const savedBytes = useMemo(
    () =>
      (data?.files ?? []).reduce(
        (n, f) => n + (f.originalSizeBytes ? Math.max(0, f.originalSizeBytes - Number(f.sizeBytes)) : 0),
        0,
      ),
    [data?.files],
  );

  const filteredFiles = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return tabFiles;
    return tabFiles.filter((f) => f.originalName.toLowerCase().includes(q));
  }, [tabFiles, deferredSearch]);

  function openNameDialog(file: File) {
    setPendingFile(file);
    setDisplayName(
      replaceTarget ? suggestLatinName(replaceTarget.originalName) : suggestLatinName(file.name),
    );
  }

  function closeNameDialog() {
    setPendingFile(null);
    setDisplayName("");
    setReplaceTarget(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function startReplace(file: HujjatFile) {
    setPreviewId(null);
    setReplaceTarget(file);
  }

  async function onUnarchive(file: HujjatFile) {
    if (!window.confirm(`«${file.originalName}» arxivdan amaldagi fayllarga qaytarilsinmi?`)) return;
    try {
      await unarchiveM.mutateAsync(file.id);
      toast({ title: "Arxivdan qaytarildi", description: file.originalName });
    } catch (err) {
      toast({
        title: "Qaytarilmadi",
        description: (err as Error).message,
        variant: "destructive",
      });
    }
  }

  function onPickFiles(list: FileList | File[] | null) {
    if (!list?.length || !caps?.canUpload) return;
    const first = Array.from(list)[0];
    if (!first) return;
    if (list.length > 1) {
      toast({
        title: "Birmartalik yuklash",
        description: "Har safar bitta fayl. Nom majburiy.",
      });
    }
    openNameDialog(first);
  }

  async function confirmUpload() {
    if (!pendingFile) return;
    const name = displayName.trim();
    if (!isLatinHujjatName(name)) {
      toast({
        title: "Noto‘g‘ri nom",
        description: "Faqat lotincha yozing (kamida 2 belgi).",
        variant: "destructive",
      });
      return;
    }
    try {
      const res = await uploadM.mutateAsync({
        file: pendingFile,
        displayName: name,
        replacesFileId: replaceTarget?.id ?? null,
      });
      await folderQ.refetch();
      toast({
        title: res.archivedFileId ? "Yangi shartnoma yuklandi" : "Yuklandi",
        description: res.archivedFileId
          ? `«${replaceTarget?.originalName}» arxivga o‘tkazildi`
          : res.file?.originalName || name,
      });
      closeNameDialog();
    } catch (err) {
      toast({
        title: "Yuklanmadi",
        description: (err as Error).message,
        variant: "destructive",
      });
    }
  }

  async function onDownload(fileId: number, name: string, format: "original" | "png" = "original") {
    try {
      await downloadHujjatFile(fileId, name, format);
      toast({ title: "Yuklab olindi", description: name });
    } catch (err) {
      toast({
        title: "Yuklab bo‘lmadi",
        description: (err as Error).message,
        variant: "destructive",
      });
    }
  }

  async function onDelete(fileId: number, name: string) {
    if (!caps?.canDelete) return;
    if (!window.confirm(`«${name}» o‘chirilsinmi? Bu amalni faqat direktor/bosh admin qila oladi.`)) {
      return;
    }
    try {
      await deleteM.mutateAsync(fileId);
      toast({ title: "O‘chirildi", description: name });
      if (previewId === fileId) setPreviewId(null);
      if (infoFile?.id === fileId) setInfoFile(null);
    } catch (err) {
      toast({
        title: "O‘chirilmadi",
        description: (err as Error).message,
        variant: "destructive",
      });
    }
  }

  if (folderQ.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Papka yuklanmoqda…
      </div>
    );
  }

  if (folderQ.isError || !data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">
          {(folderQ.error as Error)?.message || "Papka ochilmadi"}
        </p>
        <Button asChild className="mt-4" variant="outline">
          <Link href="/hujjatlar">Orqaga</Link>
        </Button>
      </div>
    );
  }

  const tone = HUJJAT_TONE[data.folder.iconTone] || HUJJAT_TONE.blue;
  const backHref = data.folder.parentFolderId
    ? `/hujjatlar/papka/${data.folder.parentFolderId}`
    : data.section
      ? `/hujjatlar/${data.section.slug}`
      : "/hujjatlar";
  const nameOk = isLatinHujjatName(displayName);

  return (
    <HujjatShell>
      <HujjatPanel className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <HujjatBack href={backHref} label="Orqaga" />
            <div
              className={cn(
                "hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl ring-1 sm:flex",
                tone.bg,
                tone.ring,
              )}
            >
              <Folder className={cn("h-6 w-6", tone.icon)} />
            </div>
            <div>
              <nav className="mb-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                <Link href="/hujjatlar" className="hover:text-foreground">
                  Hujjatlar
                </Link>
                {data.section ? (
                  <>
                    <span>/</span>
                    <Link href={`/hujjatlar/${data.section.slug}`} className="hover:text-foreground">
                      {data.section.title}
                    </Link>
                  </>
                ) : null}
                {data.folder.parentFolderId ? (
                  <>
                    <span>/</span>
                    <Link
                      href={`/hujjatlar/papka/${data.folder.parentFolderId}`}
                      className="hover:text-foreground"
                    >
                      Ichki papka
                    </Link>
                  </>
                ) : null}
              </nav>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">{data.folder.title}</h1>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{data.folder.description}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-xs font-bold tabular-nums text-foreground ring-1 ring-border">
                  <HardDrive className="h-3.5 w-3.5 text-muted-foreground" />
                  {activeFiles.length} fayl · {formatHujjatMb(folderBytes)}
                </span>
                {savedBytes > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-bold tabular-nums text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300">
                    <Minimize2 className="h-3.5 w-3.5" />
                    Siqish {formatHujjatMb(savedBytes)} tejadi
                  </span>
                ) : null}
                <CapPills caps={caps} size="md" />
              </div>
            </div>
          </div>
          {caps?.canUpload ? (
            <div>
              <input
                ref={inputRef}
                type="file"
                className="hidden"
                accept={ACCEPT}
                onChange={(e) => onPickFiles(e.target.files)}
              />
              <Button
                className="gap-2 bg-teal-700 text-white hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500"
                disabled={uploadM.isPending}
                onClick={() => inputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {uploadM.isPending ? "Yuklanmoqda…" : "Fayl yuklash"}
              </Button>
            </div>
          ) : null}
        </div>
      </HujjatPanel>

      {(data.childFolders?.length ?? 0) > 0 ? (
        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.childFolders.map((c) => {
            const cTone = HUJJAT_TONE[c.iconTone] || HUJJAT_TONE.blue;
            return (
              <Link
                key={c.id}
                href={`/hujjatlar/papka/${c.id}`}
                className="group flex min-h-[104px] items-start gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:border-teal-500/50 hover:shadow-md"
              >
                <div
                  className={cn(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1",
                    cTone.bg,
                    cTone.ring,
                  )}
                >
                  <Folder className={cn("h-5 w-5", cTone.icon)} />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                    {c.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {c.description || "Ichki papka"}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold tabular-nums text-muted-foreground">
                    {c.fileCount} fayl
                    {(c.childCount || 0) > 0 ? ` · ${c.childCount} ichki` : ""}
                    {` · ${formatHujjatMb(c.sizeBytes)}`}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      ) : null}

      {caps?.canUpload ? (
        <button
          type="button"
          disabled={uploadM.isPending}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onPickFiles(e.dataTransfer.files);
          }}
          className={cn(
            "relative flex w-full flex-col items-center overflow-hidden rounded-[28px] border px-5 py-8 text-center shadow-[0_10px_30px_-18px_rgba(15,39,68,0.35)] transition sm:px-8",
            dragging
              ? "border-teal-500 bg-teal-500/10 ring-2 ring-teal-500/30"
              : "border-teal-700/15 bg-card ring-1 ring-black/[0.04] hover:border-teal-600/40 hover:shadow-md dark:border-teal-400/20 dark:ring-white/5",
          )}
        >
          <span className="pointer-events-none absolute inset-x-8 top-0 h-1 rounded-b-full bg-gradient-to-r from-transparent via-teal-600 to-transparent opacity-80" />
          <span
            className={cn(
              "flex h-14 w-14 items-center justify-center rounded-2xl ring-1",
              tone.bg,
              tone.ring,
            )}
          >
            <Upload className={cn("h-6 w-6", tone.icon)} />
          </span>
          <span className="mt-4 max-w-xl text-sm font-medium text-foreground">
            {uploadM.isPending
              ? "Fayl yuklanmoqda…"
              : "Shu kartani bosing — fayl tanlash oynasi ochiladi. Yoki faylni shu yerga tashlang."}
          </span>
          <span className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {UPLOAD_FORMATS.map(({ label, Icon, className }) => (
              <span
                key={label}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1",
                  className,
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </span>
            ))}
          </span>
          <span className="mt-3 max-w-xl text-xs text-muted-foreground">
            Nom majburiy va faqat lotincha · 1 ta fayl · ko‘pi bilan 25 MB · PDF va rasmlar sifatini saqlab avtomatik siqiladi
          </span>
          <span className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white shadow-sm">
            <Upload className="h-4 w-4" />
            {uploadM.isPending ? "Yuklanmoqda…" : "Fayl tanlash"}
          </span>
        </button>
      ) : null}

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-full rounded-xl bg-muted p-1 sm:w-auto" role="tablist">
            {(
              [
                { id: "active", label: "Amaldagi", Icon: FileText, count: activeFiles.length },
                { id: "archive", label: "Arxiv", Icon: Archive, count: archivedFiles.length },
              ] as const
            ).map(({ id: tabId, label, Icon, count }) => (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={tab === tabId}
                onClick={() => setTab(tabId)}
                className={cn(
                  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition sm:flex-none",
                  tab === tabId
                    ? tabId === "archive"
                      ? "bg-amber-500 text-white shadow-sm"
                      : "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
                <span
                  className={cn(
                    "rounded-md px-1.5 text-[11px] tabular-nums",
                    tab === tabId && tabId === "archive" ? "bg-white/25" : "bg-background/70",
                  )}
                >
                  {deferredSearch.trim() && tab === tabId ? `${filteredFiles.length}/${count}` : count}
                </span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-teal-500/30"
              placeholder="Nom bo‘yicha qidirish (lotincha)…"
              value={search}
              onChange={(e) => setSearch(filterLatinInput(e.target.value))}
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>
        {filteredFiles.length === 0 ? (
          <HujjatEmpty
            title={
              tabFiles.length > 0
                ? "Qidiruv bo‘yicha fayl topilmadi"
                : tab === "archive"
                  ? "Arxiv bo‘sh"
                  : "Hozircha fayl yo‘q"
            }
            hint={
              tabFiles.length > 0
                ? "Lotincha nom bilan qayta qidiring."
                : tab === "archive"
                  ? "Faylning «Arxiv» tugmasi orqali yangi versiya yuklansa, eskisi shu yerga tushadi."
                  : caps?.canUpload
                    ? "Yuqoridagi tugma yoki yuklash kartasi orqali yuklang."
                    : "Bu papkada hali hujjat saqlanmagan."
            }
            action={
              tab === "active" && tabFiles.length === 0 && caps?.canUpload ? (
                <Button
                  className="gap-2 bg-teal-700 text-white hover:bg-teal-600"
                  onClick={() => inputRef.current?.click()}
                >
                  <Upload className="h-4 w-4" />
                  Fayl yuklash
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {filteredFiles.map((f) => (
              <li
                key={f.id}
                className={cn(
                  "flex flex-col gap-3 px-4 py-3.5 xl:flex-row xl:items-center xl:justify-between",
                  f.archivedAt && "bg-amber-500/[0.04]",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                        extTone(f.ext),
                      )}
                    >
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-semibold text-foreground">{f.originalName}</p>
                        <span
                          className={cn(
                            "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase",
                            extTone(f.ext),
                          )}
                        >
                          {f.ext || "file"}
                        </span>
                        {f.archivedAt ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                            <Archive className="h-3 w-3" />
                            Arxiv
                          </span>
                        ) : null}
                      </div>
                      {f.archivedAt ? (
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          <span>
                            Arxivlandi: {formatHujjatDate(f.archivedAt)}
                            {f.archivedByName ? ` · ${f.archivedByName}` : ""}
                          </span>
                          {f.replacedByName ? (
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <ArrowRight className="h-3 w-3 shrink-0" />
                              <span className="truncate">o‘rniga: {f.replacedByName}</span>
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatHujjatMb(f.sizeBytes)}
                        </span>
                        {f.originalSizeBytes ? (
                          <span
                            className="inline-flex items-center gap-1 font-semibold tabular-nums text-emerald-700 dark:text-emerald-300"
                            title="Sifat saqlangan holda siqildi"
                          >
                            <Minimize2 className="h-3 w-3" />
                            {formatHujjatMb(f.originalSizeBytes)} dan siqildi
                          </span>
                        ) : null}
                        <span>{f.uploadedByName || "—"}</span>
                        <span>{formatHujjatDate(f.uploadedAt)}</span>
                        <span className="inline-flex items-center gap-1 font-mono" title={f.sha256}>
                          <Hash className="h-3 w-3" />
                          {shortHash(f.sha256)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 xl:shrink-0 xl:justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => setInfoFile(f)}
                    title="Kim yuklagan, kim ko‘rgan / yuklab olgan"
                  >
                    <Info className="h-3.5 w-3.5" />
                    Info
                  </Button>
                  {f.previewable ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => setPreviewId(f.id)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Ko‘rish
                    </Button>
                  ) : null}
                  {caps?.canDownload ? (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="gap-1.5"
                        onClick={() => void onDownload(f.id, f.originalName)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Yuklab olish
                      </Button>
                      {["png", "jpg", "jpeg", "webp"].includes(f.ext) ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="gap-1.5"
                          onClick={() => void onDownload(f.id, f.originalName, "png")}
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          PNG
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  {caps?.canUpload && !f.archivedAt ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-amber-500/40 text-amber-700 hover:bg-amber-500/10 hover:text-amber-800 dark:text-amber-300"
                      onClick={() => startReplace(f)}
                      title="Yangi shartnoma yuklang — bu fayl avtomatik arxivga tushadi"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Arxiv
                    </Button>
                  ) : null}
                  {caps?.canDelete && f.archivedAt ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      disabled={unarchiveM.isPending}
                      onClick={() => void onUnarchive(f)}
                    >
                      <ArchiveRestore className="h-3.5 w-3.5" />
                      Qaytarish
                    </Button>
                  ) : null}
                  {caps?.canDelete ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-1.5"
                      disabled={deleteM.isPending}
                      onClick={() => void onDelete(f.id, f.originalName)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      O‘chirish
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pendingFile ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-2xl">
            <h3 className="text-base font-bold text-foreground">
              {replaceTarget ? "Yangi shartnoma nomi" : "Fayl nomini kiriting"}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Nom majburiy. Faqat lotin harflari (A–Z). Shu nom bilan saqlanadi.
            </p>
            {replaceTarget ? (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <Archive className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Saqlangach <b className="break-all">«{replaceTarget.originalName}»</b> avtomatik arxivga tushadi.
                </span>
              </div>
            ) : null}
            <p className="mt-3 truncate rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
              Tanlangan: {pendingFile.name}
            </p>
            <label className="mt-3 block space-y-1.5 text-sm">
              <span className="text-muted-foreground">Saqlash nomi (lotincha)</span>
              <input
                autoFocus
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-teal-500/30"
                value={displayName}
                onChange={(e) => setDisplayName(filterLatinInput(e.target.value))}
                placeholder="Masalan: Arendator shartnoma"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            {!nameOk && displayName.trim() ? (
              <p className="mt-1.5 text-xs text-rose-600">Kamida 2 lotin belgi kerak</p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeNameDialog} disabled={uploadM.isPending}>
                Bekor
              </Button>
              <Button
                type="button"
                className="gap-2 bg-teal-700 text-white hover:bg-teal-600"
                disabled={!nameOk || uploadM.isPending}
                onClick={() => void confirmUpload()}
              >
                <Upload className="h-4 w-4" />
                {uploadM.isPending ? "Yuklanmoqda…" : "Saqlash"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {replaceTarget && !pendingFile ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center sm:p-4">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
            <div className="flex items-start gap-3 border-b border-amber-500/20 bg-amber-500/10 px-5 py-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-sm">
                <Archive className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-foreground">Arxivga o‘tkazish</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Shartnoma muddati tugaganda yangisini yuklang — eskisi avtomatik arxivga tushadi.
                </p>
              </div>
            </div>
            <div className="space-y-3 px-5 py-4 text-sm">
              <div className="rounded-xl border border-border bg-muted px-3 py-2.5">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Eski shartnoma</p>
                <p className="mt-0.5 break-all font-semibold text-foreground">{replaceTarget.originalName}</p>
                <p className="text-[11px] text-muted-foreground">
                  Yuklangan: {formatHujjatDate(replaceTarget.uploadedAt)}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                Arxivdagi fayl o‘chirilmaydi: «Arxiv» bo‘limida ko‘rish va yuklab olish mumkin.
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
              <Button type="button" variant="outline" onClick={() => setReplaceTarget(null)}>
                Bekor
              </Button>
              <Button
                type="button"
                className="gap-2 bg-teal-700 text-white hover:bg-teal-600"
                onClick={() => inputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                Yangi shartnoma tanlash
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {infoFile ? <FileActivityPanel file={infoFile} onClose={() => setInfoFile(null)} /> : null}

      {previewFile ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className={cn(
              "flex max-h-[90vh] w-full flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl",
              ["xlsx", "xls", "csv", "docx", "doc"].includes(previewFile.ext) ? "max-w-6xl" : "max-w-4xl",
            )}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{previewFile.originalName}</p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  SHA-256: {previewFile.sha256}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {previewFile.archivedAt ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <Archive className="h-3.5 w-3.5" />
                    Arxivda
                  </span>
                ) : caps?.canUpload ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 border-amber-500/40 text-amber-700 hover:bg-amber-500/10 hover:text-amber-800 dark:text-amber-300"
                    onClick={() => startReplace(previewFile)}
                    title="Yangi shartnoma yuklang — bu fayl avtomatik arxivga tushadi"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Arxiv
                  </Button>
                ) : null}
                {caps?.canDownload ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => void onDownload(previewFile.id, previewFile.originalName)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Yuklab olish
                  </Button>
                ) : null}
                <Button size="icon" variant="ghost" onClick={() => setPreviewId(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex min-h-[50vh] flex-1 flex-col bg-muted">
              {["xlsx", "xls", "csv"].includes(previewFile.ext) ? (
                <HujjatSheetPreview fileId={previewFile.id} />
              ) : ["docx", "doc"].includes(previewFile.ext) ? (
                <HujjatDocPreview fileId={previewFile.id} />
              ) : previewFile.mimeType.startsWith("image/") ||
                ["png", "jpg", "jpeg", "webp"].includes(previewFile.ext) ? (
                <img
                  src={hujjatFileViewUrl(previewFile.id)}
                  alt={previewFile.originalName}
                  className="mx-auto max-h-[75vh] object-contain"
                />
              ) : (
                <iframe
                  title={previewFile.originalName}
                  src={hujjatFileViewUrl(previewFile.id)}
                  className="h-[75vh] w-full border-0"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </HujjatShell>
  );
}
