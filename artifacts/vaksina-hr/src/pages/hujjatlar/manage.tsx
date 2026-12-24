import { useMemo, useState } from "react";
import { Link } from "wouter";
import {
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
  Folder,
  CheckCircle2,
  ListOrdered,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  useHujjatAccess,
  useHujjatSections,
  useCreateHujjatSection,
  useUpdateHujjatSection,
  useDeleteHujjatSection,
  useCreateHujjatFolder,
  useUpdateHujjatFolder,
  useDeleteHujjatFolder,
  HUJJAT_ICON_TONES,
  HUJJAT_TONE,
  formatHujjatMb,
  type HujjatFolderCard,
  type HujjatSection,
} from "@/lib/hujjatlar-api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { HujjatBack, HujjatEmpty, HujjatKicker, HujjatPanel, HujjatSearch, HujjatShell } from "./ui";

type SectionForm = { title: string; description: string; position: string };
type FolderForm = {
  title: string;
  description: string;
  iconTone: string;
  position: string;
  sectionId: number | "";
  parentFolderId: number | "";
};

const emptySection: SectionForm = { title: "", description: "", position: "" };
const emptyFolder: FolderForm = {
  title: "",
  description: "",
  iconTone: "teal",
  position: "",
  sectionId: "",
  parentFolderId: "",
};

type CreateMode = "idle" | "section" | "folder";

export default function HujjatlarManagePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const accessQ = useHujjatAccess(!!user);
  const sectionsQ = useHujjatSections(!!user && !!accessQ.data?.fullAccess);
  const createSec = useCreateHujjatSection();
  const updateSec = useUpdateHujjatSection();
  const deleteSec = useDeleteHujjatSection();
  const createFolder = useCreateHujjatFolder();
  const updateFolder = useUpdateHujjatFolder();
  const deleteFolder = useDeleteHujjatFolder();

  const [mode, setMode] = useState<CreateMode>("idle");
  const [sectionForm, setSectionForm] = useState<SectionForm>(emptySection);
  const [editingSectionId, setEditingSectionId] = useState<number | null>(null);
  const [folderForm, setFolderForm] = useState<FolderForm>(emptyFolder);
  const [editingFolderId, setEditingFolderId] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [q, setQ] = useState("");

  const sections = sectionsQ.data?.sections ?? [];
  const filteredSections = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return sections;
    return sections.filter(
      (x) =>
        x.title.toLowerCase().includes(s) ||
        x.folders.some(
          (f) =>
            f.title.toLowerCase().includes(s) || (f.description || "").toLowerCase().includes(s),
        ),
    );
  }, [sections, q]);

  const folderOptions = useMemo(() => {
    const list: Array<{ id: number; label: string; sectionId: number }> = [];
    for (const s of sections) {
      for (const f of s.folders) {
        list.push({
          id: f.id,
          sectionId: s.id,
          label: `${s.title} → ${f.title}`,
        });
      }
    }
    return list;
  }, [sections]);

  function resetForms() {
    setMode("idle");
    setSectionForm(emptySection);
    setFolderForm(emptyFolder);
    setEditingSectionId(null);
    setEditingFolderId(null);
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
        <p className="text-sm text-muted-foreground">
          Bo‘lim va papkalarni boshqarish faqat direktor va bosh admin uchun.
        </p>
        <Button asChild className="mt-4" variant="outline">
          <Link href="/hujjatlar">Orqaga</Link>
        </Button>
      </div>
    );
  }

  function startEditSection(s: HujjatSection) {
    setMode("section");
    setEditingSectionId(s.id);
    setEditingFolderId(null);
    setSectionForm({
      title: s.title,
      description: s.description,
      position: String(s.position),
    });
  }

  function startEditFolder(s: HujjatSection, f: HujjatFolderCard) {
    setMode("folder");
    setEditingFolderId(f.id);
    setEditingSectionId(null);
    setFolderForm({
      title: f.title,
      description: f.description,
      iconTone: f.iconTone || "teal",
      position: String(f.position),
      sectionId: s.id,
      parentFolderId: f.parentFolderId ?? "",
    });
  }

  function startNewFolder(sectionId?: number, parentFolderId?: number) {
    setMode("folder");
    setEditingFolderId(null);
    setEditingSectionId(null);
    setFolderForm({
      ...emptyFolder,
      sectionId: sectionId ?? "",
      parentFolderId: parentFolderId ?? "",
    });
  }

  async function saveSection() {
    if (!sectionForm.title.trim()) {
      toast({ title: "Bo‘lim nomini yozing", variant: "destructive" });
      return;
    }
    try {
      const payload = {
        title: sectionForm.title.trim(),
        description: sectionForm.description.trim(),
        position: sectionForm.position ? Number(sectionForm.position) : undefined,
      };
      if (editingSectionId) {
        await updateSec.mutateAsync({ id: editingSectionId, ...payload });
        toast({ title: "Bo‘lim yangilandi" });
      } else {
        await createSec.mutateAsync(payload);
        toast({ title: "Bo‘lim qo‘shildi" });
      }
      resetForms();
    } catch (err) {
      toast({ title: "Xato", description: (err as Error).message, variant: "destructive" });
    }
  }

  async function saveFolder() {
    if (!folderForm.title.trim()) {
      toast({ title: "Papka nomini yozing", variant: "destructive" });
      return;
    }
    if (!editingFolderId && !folderForm.sectionId && !folderForm.parentFolderId) {
      toast({ title: "Avval bo‘limni tanlang", variant: "destructive" });
      return;
    }
    try {
      const payload = {
        title: folderForm.title.trim(),
        description: folderForm.description.trim(),
        iconTone: folderForm.iconTone,
        position: folderForm.position ? Number(folderForm.position) : undefined,
        sectionId: folderForm.sectionId ? Number(folderForm.sectionId) : undefined,
        parentFolderId: folderForm.parentFolderId
          ? Number(folderForm.parentFolderId)
          : null,
      };
      if (editingFolderId) {
        await updateFolder.mutateAsync({ id: editingFolderId, ...payload });
        toast({ title: "Papka yangilandi" });
      } else {
        await createFolder.mutateAsync(payload);
        toast({ title: "Papka qo‘shildi" });
      }
      resetForms();
    } catch (err) {
      toast({ title: "Xato", description: (err as Error).message, variant: "destructive" });
    }
  }

  function folderMatches(section: HujjatSection, folder: HujjatFolderCard, needle: string): boolean {
    if (!needle) return true;
    if (section.title.toLowerCase().includes(needle)) return true;
    if (folder.title.toLowerCase().includes(needle)) return true;
    if ((folder.description || "").toLowerCase().includes(needle)) return true;
    return section.folders.some(
      (child) =>
        child.parentFolderId === folder.id && folderMatches(section, child, needle),
    );
  }

  function treeFolders(section: HujjatSection, parentId: number | null = null, depth = 0) {
    const needle = q.trim().toLowerCase();
    return section.folders
      .filter((f) => (f.parentFolderId ?? null) === parentId)
      .filter((f) => folderMatches(section, f, needle))
      .sort((a, b) => a.position - b.position || a.id - b.id)
      .map((f) => {
        const tone = HUJJAT_TONE[f.iconTone] || HUJJAT_TONE.teal;
        return (
          <div key={f.id} className="space-y-1.5">
            <div
              className="flex flex-col gap-2 rounded-2xl border border-border bg-muted px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              style={{ marginLeft: Math.min(depth, 4) * 14 }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", tone.bg)}>
                    <Folder className={cn("h-4 w-4 shrink-0", tone.icon)} />
                  </span>
                  <p className="truncate font-medium text-foreground">{f.title}</p>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {f.fileCount} fayl
                    {(f.childCount || 0) > 0 ? ` · ${f.childCount} ichki` : ""}
                    {` · ${formatHujjatMb(f.sizeBytes)}`}
                  </span>
                </div>
                {f.description ? (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{f.description}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1">
                <Button asChild size="sm" variant="ghost" className="gap-1">
                  <Link href={`/hujjatlar/papka/${f.id}`}>
                    <Folder className="h-3.5 w-3.5" />
                    Ochish
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1"
                  onClick={() => startNewFolder(section.id, f.id)}
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Ichki papka
                </Button>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => startEditFolder(section, f)}>
                  <Pencil className="h-3.5 w-3.5" />
                  Tahrir
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="gap-1"
                  disabled={deleteFolder.isPending}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        `«${f.title}» va uning ichidagi barcha papka/fayllar o‘chirilsinmi?`,
                      )
                    ) {
                      return;
                    }
                    try {
                      await deleteFolder.mutateAsync(f.id);
                      await sectionsQ.refetch();
                      toast({ title: "Papka o‘chirildi" });
                    } catch (err) {
                      toast({
                        title: "Xato",
                        description: (err as Error).message,
                        variant: "destructive",
                      });
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            {treeFolders(section, f.id, depth + 1)}
          </div>
        );
      });
  }

  const showSectionForm = mode === "section" || editingSectionId != null;
  const showFolderForm = mode === "folder" || editingFolderId != null;

  return (
    <HujjatShell>
      <HujjatPanel className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <HujjatBack href="/hujjatlar" label="Arxiv" />
          <div>
            <HujjatKicker>
              <Layers className="h-3.5 w-3.5" />
              Boshqaruv
            </HujjatKicker>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">Bo‘lim va papkalar</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Avval bo‘lim oching, keyin ichiga papka qo‘shing. Ichki papka kerak bo‘lsa — mavjud
              papkadan «Ichki papka» ni bosing.
            </p>
          </div>
        </div>
      </HujjatPanel>

      <ol className="grid gap-3 sm:grid-cols-3">
        {[
          { n: "1", title: "Bo‘lim", text: "Katta bo‘lim: Filiallar, Litsenziya, HR…" },
          { n: "2", title: "Papka", text: "Bo‘lim ichida: Arendatorlar, Shartnomalar…" },
          { n: "3", title: "Ichki papka", text: "Papka ichida yana papka (ixtiyoriy)" },
        ].map((s) => (
          <li
            key={s.n}
            className="flex gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-sm"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-600 text-sm font-bold text-white">
              {s.n}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">{s.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>

      {mode === "idle" && !editingSectionId && !editingFolderId ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setMode("section");
              setEditingSectionId(null);
              setSectionForm(emptySection);
            }}
            className="flex items-start gap-3 rounded-3xl border border-border bg-card p-4 text-left shadow-sm transition hover:border-teal-500/50 hover:shadow-md"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-600/15 text-teal-700 dark:text-teal-300">
              <Plus className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold text-foreground">Yangi bo‘lim</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Katta bo‘lim ochish. Keyin ichiga papkalar qo‘shasiz.
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => startNewFolder(sections[0]?.id)}
            disabled={sections.length === 0}
            className="flex items-start gap-3 rounded-3xl border border-border bg-card p-4 text-left shadow-sm transition hover:border-teal-500/50 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-600/15 text-sky-700 dark:text-sky-300">
              <FolderPlus className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold text-foreground">Yangi papka</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {sections.length === 0
                  ? "Avval bo‘lim oching — keyin papka qo‘shish mumkin"
                  : "Mavjud bo‘lim ichiga papka qo‘shish"}
              </span>
            </span>
          </button>
        </div>
      ) : null}

      {showSectionForm ? (
        <div className="rounded-3xl border border-teal-600/25 bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-start gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white">
              <Plus className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                {editingSectionId ? "Bo‘limni tahrirlash" : "1-qadam: yangi bo‘lim"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Bo‘lim — eng yuqori daraja. Masalan: «Filiallar va bino hujjatlari».
              </p>
            </div>
          </div>
          <div className="space-y-3">
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">
                Bo‘lim nomi <span className="text-rose-600">*</span>
              </span>
              <input
                autoFocus
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-teal-500/30"
                placeholder="Masalan: Filiallar va bino hujjatlari"
                value={sectionForm.title}
                onChange={(e) => setSectionForm((p) => ({ ...p, title: e.target.value }))}
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Qisqa tavsif (ixtiyoriy)</span>
              <textarea
                className="min-h-[64px] w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-teal-500/30"
                placeholder="Bu bo‘limda nima saqlanadi?"
                value={sectionForm.description}
                onChange={(e) => setSectionForm((p) => ({ ...p, description: e.target.value }))}
              />
            </label>
            <label className="block max-w-[12rem] space-y-1 text-sm">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <ListOrdered className="h-3.5 w-3.5" />
                Tartib raqami
              </span>
              <input
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-teal-500/30"
                placeholder="1"
                inputMode="numeric"
                value={sectionForm.position}
                onChange={(e) => setSectionForm((p) => ({ ...p, position: e.target.value }))}
              />
            </label>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                className="gap-1.5 bg-teal-700 text-white hover:bg-teal-600"
                disabled={createSec.isPending || updateSec.isPending}
                onClick={() => void saveSection()}
              >
                <CheckCircle2 className="h-4 w-4" />
                {editingSectionId ? "Saqlash" : "Bo‘limni yaratish"}
              </Button>
              <Button variant="outline" onClick={resetForms}>
                Bekor
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {showFolderForm ? (
        <div className="rounded-3xl border border-sky-600/25 bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-start gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white">
              <FolderPlus className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                {editingFolderId
                  ? "Papkani tahrirlash"
                  : folderForm.parentFolderId
                    ? "Ichki papka ochish"
                    : "2-qadam: yangi papka"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {folderForm.parentFolderId
                  ? "Bu papka boshqa papka ichida ochiladi."
                  : "Papka tanlangan bo‘lim ichida ochiladi. Keyin unga fayl yuklash mumkin."}
              </p>
            </div>
          </div>
          <div className="space-y-3">
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">
                Qaysi bo‘limga? <span className="text-rose-600">*</span>
              </span>
              <select
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-sky-500/30"
                value={folderForm.sectionId}
                onChange={(e) =>
                  setFolderForm((p) => ({
                    ...p,
                    sectionId: e.target.value ? Number(e.target.value) : "",
                    parentFolderId: "",
                  }))
                }
              >
                <option value="">— Bo‘limni tanlang —</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Ichki papkami? (ixtiyoriy)</span>
              <select
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-sky-500/30"
                value={folderForm.parentFolderId}
                onChange={(e) => {
                  const pid = e.target.value ? Number(e.target.value) : "";
                  const parent = folderOptions.find((x) => x.id === pid);
                  setFolderForm((p) => ({
                    ...p,
                    parentFolderId: pid,
                    sectionId: parent ? parent.sectionId : p.sectionId,
                  }));
                }}
              >
                <option value="">Yo‘q — to‘g‘ridan-to‘g‘ri bo‘lim ichida</option>
                {folderOptions
                  .filter((f) => !folderForm.sectionId || f.sectionId === folderForm.sectionId)
                  .filter((f) => f.id !== editingFolderId)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">
                Papka nomi <span className="text-rose-600">*</span>
              </span>
              <input
                autoFocus
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-sky-500/30"
                placeholder="Masalan: 1. Arendatorlar"
                value={folderForm.title}
                onChange={(e) => setFolderForm((p) => ({ ...p, title: e.target.value }))}
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Tavsif (ixtiyoriy)</span>
              <textarea
                className="min-h-[64px] w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-sky-500/30"
                placeholder="Bu papkada nima saqlanadi?"
                value={folderForm.description}
                onChange={(e) => setFolderForm((p) => ({ ...p, description: e.target.value }))}
              />
            </label>
            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Rang belgisi</span>
              <div className="flex flex-wrap gap-2">
                {HUJJAT_ICON_TONES.map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setFolderForm((p) => ({ ...p, iconTone: tone }))}
                    className={cn(
                      "h-8 w-8 rounded-full ring-2 transition",
                      HUJJAT_TONE[tone]?.bg,
                      folderForm.iconTone === tone
                        ? "ring-foreground/40 scale-110"
                        : "ring-transparent",
                    )}
                    title={tone}
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                className="gap-1.5 bg-sky-700 text-white hover:bg-sky-600"
                disabled={createFolder.isPending || updateFolder.isPending}
                onClick={() => void saveFolder()}
              >
                <CheckCircle2 className="h-4 w-4" />
                {editingFolderId ? "Saqlash" : "Papkani yaratish"}
              </Button>
              <Button variant="outline" onClick={resetForms}>
                Bekor
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <HujjatSearch value={q} onChange={setQ} placeholder="Bo‘lim yoki papka qidirish…" />
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={() =>
              setExpanded(Object.fromEntries(sections.map((s) => [s.id, true])))
            }
          >
            <ChevronsUpDown className="h-4 w-4" />
            Ochish
          </Button>
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={() =>
              setExpanded(Object.fromEntries(sections.map((s) => [s.id, false])))
            }
          >
            <ChevronsDownUp className="h-4 w-4" />
            Yopish
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Mavjud struktura</h2>
          <span className="text-xs text-muted-foreground">
            {filteredSections.length} / {sections.length} bo‘lim
          </span>
        </div>
        {sectionsQ.isLoading ? (
          <p className="text-sm text-muted-foreground">Yuklanmoqda…</p>
        ) : filteredSections.length === 0 ? (
          <HujjatEmpty
            title={sections.length === 0 ? "Hali bo‘lim yo‘q" : "Qidiruv bo‘yicha topilmadi"}
            hint={
              sections.length === 0
                ? "Yuqoridan «Yangi bo‘lim» ni bosing."
                : "Boshqa nom yozib qayta urinib ko‘ring."
            }
          />
        ) : (
          filteredSections.map((s) => {
            const open = expanded[s.id] ?? true;
            return (
              <div key={s.id} className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                <div className="flex flex-col gap-3 border-b border-border bg-muted px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    className="min-w-0 text-left"
                    onClick={() => setExpanded((p) => ({ ...p, [s.id]: !open }))}
                  >
                    <p className="font-semibold text-foreground">
                      {s.position}. {s.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {s.folders.length} papka · {open ? "yopish" : "ochish"}
                    </p>
                  </button>
                  <div className="flex flex-wrap gap-1">
                    <Button asChild size="sm" variant="ghost" className="gap-1">
                      <Link href={`/hujjatlar/${s.slug}`}>
                        <Folder className="h-3.5 w-3.5" />
                        Ko‘rish
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="gap-1"
                      onClick={() => startNewFolder(s.id)}
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      Papka qo‘shish
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => startEditSection(s)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Tahrir
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-1"
                      disabled={deleteSec.isPending}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            `«${s.title}» bo‘limi va ichidagi barcha papka/fayllar o‘chirilsinmi?`,
                          )
                        ) {
                          return;
                        }
                        try {
                          await deleteSec.mutateAsync(s.id);
                          await sectionsQ.refetch();
                          toast({ title: "Bo‘lim o‘chirildi" });
                        } catch (err) {
                          toast({
                            title: "Xato",
                            description: (err as Error).message,
                            variant: "destructive",
                          });
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                {open ? (
                  <div className="space-y-2 p-3">
                    {s.folders.length === 0 ? (
                      <p className="px-1 py-3 text-xs text-muted-foreground">
                        Papka yo‘q — «Papka qo‘shish» ni bosing.
                      </p>
                    ) : (
                      treeFolders(s)
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </HujjatShell>
  );
}
