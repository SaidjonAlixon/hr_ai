import { useDeferredValue, useMemo, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import {
  ArrowLeft,
  Upload,
  Eye,
  Download,
  Trash2,
  FileText,
  Hash,
  X,
  Image as ImageIcon,
  Folder,
  Search,
  Info,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  useHujjatFolder,
  useUploadHujjatFile,
  useDeleteHujjatFile,
  useHujjatFileActivity,
  downloadHujjatFile,
  hujjatFileViewUrl,
  formatHujjatDate,
  shortHash,
  HUJJAT_TONE,
  isLatinHujjatName,
  filterLatinInput,
  type HujjatFile,
} from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

const ACCEPT =
  ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt,application/pdf,image/*,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function suggestLatinName(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, "");
  const cleaned = filterLatinInput(base).trim();
  return cleaned || "";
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
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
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
              <section className="rounded-xl border border-border bg-muted/40 p-3">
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
                <div className="rounded-xl border border-border bg-background p-3">
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">Ko‘rishlar</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                    {data.stats.viewCount}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {data.stats.uniqueViewers} kishi
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background p-3">
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">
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
                  <ul className="divide-y divide-border rounded-xl border border-border">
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
                  <ul className="divide-y divide-border rounded-xl border border-border">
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
                  <ul className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-border p-2">
                    {data.recent.map((r) => (
                      <li
                        key={r.id}
                        className="flex items-start justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs"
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
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [infoFile, setInfoFile] = useState<HujjatFile | null>(null);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [displayName, setDisplayName] = useState("");

  const data = folderQ.data;
  const caps = data?.caps;
  const previewFile = useMemo(
    () => data?.files.find((f) => f.id === previewId) ?? null,
    [data?.files, previewId],
  );

  const filteredFiles = useMemo(() => {
    const list = data?.files ?? [];
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((f) => f.originalName.toLowerCase().includes(q));
  }, [data?.files, deferredSearch]);

  function openNameDialog(file: File) {
    setPendingFile(file);
    setDisplayName(suggestLatinName(file.name));
  }

  function queuePending() {
    setPendingFile(null);
    setDisplayName("");
    if (inputRef.current) inputRef.current.value = "";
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
      const res = await uploadM.mutateAsync({ file: pendingFile, displayName: name });
      toast({
        title: "Yuklandi",
        description: res.file?.originalName || name,
      });
      voidPending();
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
  const backHref = data.section ? `/hujjatlar/${data.section.slug}` : "/hujjatlar";
  const nameOk = isLatinHujjatName(displayName);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <Button asChild variant="ghost" size="icon" className="mt-0.5 shrink-0">
            <Link href={backHref}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            {data.section ? (
              <p className="text-xs font-medium text-muted-foreground">{data.section.title}</p>
            ) : null}
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{data.folder.title}</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{data.folder.description}</p>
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

      {(data.childFolders?.length ?? 0) > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {data.childFolders.map((c) => {
            const cTone = HUJJAT_TONE[c.iconTone] || HUJJAT_TONE.blue;
            return (
              <Link
                key={c.id}
                href={`/hujjatlar/papka/${c.id}`}
                className="group flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:border-teal-500/50"
              >
                <div
                  className={cn(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
                    cTone.bg,
                  )}
                >
                  <Folder className={cn("h-5 w-5", cTone.icon)} />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                    {c.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {c.description || `${c.fileCount} fayl`}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      ) : null}

      {caps?.canUpload ? (
        <div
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
            "rounded-2xl border border-dashed px-4 py-8 text-center transition",
            dragging
              ? "border-teal-500 bg-teal-500/10"
              : "border-border bg-card hover:border-teal-500/50",
          )}
        >
          <div className={cn("mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl", tone.bg)}>
            <Upload className={cn("h-5 w-5", tone.icon)} />
          </div>
          <p className="text-sm font-medium text-foreground">
            PDF, PNG, JPG, DOC, XLS — shu yerga tashlang
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Nom majburiy · faqat lotincha · maks. 25 MB · tahrirlash mumkin emas
          </p>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-foreground">
            Fayllar · {filteredFiles.length}
            {deferredSearch.trim() ? (
              <span className="font-normal text-muted-foreground">
                {" "}
                / {data.files.length}
              </span>
            ) : null}
          </p>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-teal-500/30"
              placeholder="Nom bo‘yicha qidirish (lotincha)…"
              value={search}
              onChange={(e) => setSearch(filterLatinInput(e.target.value))}
              inputMode="latin"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>
        {filteredFiles.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-muted-foreground">
            {data.files.length === 0 ? "Hozircha fayl yo‘q" : "Qidiruv bo‘yicha fayl topilmadi"}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {filteredFiles.map((f) => (
              <li
                key={f.id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
                    <p className="truncate font-medium text-foreground">{f.originalName}</p>
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                      {f.ext || "file"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span>{f.sizeLabel}</span>
                    <span>{f.uploadedByName || "—"}</span>
                    <span>{formatHujjatDate(f.uploadedAt)}</span>
                    <span className="inline-flex items-center gap-1 font-mono" title={f.sha256}>
                      <Hash className="h-3 w-3" />
                      {shortHash(f.sha256)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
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
                        Asl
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
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl">
            <h3 className="text-base font-bold text-foreground">Fayl nomini kiriting</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Nom majburiy. Faqat lotin harflari (A–Z). Shu nom bilan saqlanadi.
            </p>
            <p className="mt-3 truncate rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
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
                inputMode="latin"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            {!nameOk && displayName.trim() ? (
              <p className="mt-1.5 text-xs text-rose-600">Kamida 2 lotin belgi kerak</p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={voidPending} disabled={uploadM.isPending}>
                Bekor
              </Button>
              <Button
                type="button"
                className="bg-teal-700 text-white hover:bg-teal-600"
                disabled={!nameOk || uploadM.isPending}
                onClick={() => void confirmUpload()}
              >
                {uploadM.isPending ? "Yuklanmoqda…" : "Saqlash"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {infoFile ? <FileActivityPanel file={infoFile} onClose={() => setInfoFile(null)} /> : null}

      {previewFile ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{previewFile.originalName}</p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  SHA-256: {previewFile.sha256}
                </p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setPreviewId(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="min-h-[50vh] flex-1 bg-muted/30">
              {previewFile.mimeType.startsWith("image/") ||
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
    </div>
  );
}
