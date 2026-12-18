import { useMemo, useState } from "react";
import { Link } from "wouter";
import {
  FolderOpen,
  ShieldCheck,
  KeyRound,
  Activity,
  Lock,
  Layers,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatSections, HUJJAT_TONE } from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CapPills, HujjatEmpty, HujjatKicker, HujjatSearch, HujjatShell } from "./ui";

const SECTION_TONES = ["teal", "blue", "purple"] as const;

export default function HujjatlarPage() {
  const { user } = useAuth();
  const accessQ = useHujjatAccess(!!user);
  const sectionsQ = useHujjatSections(!!user && accessQ.data?.visible !== false);
  const [q, setQ] = useState("");

  const sections = sectionsQ.data?.sections ?? [];
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return sections;
    return sections.filter(
      (x) =>
        x.title.toLowerCase().includes(s) ||
        x.description.toLowerCase().includes(s) ||
        x.folders.some((f) => f.title.toLowerCase().includes(s)),
    );
  }, [sections, q]);

  if (accessQ.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">
        Hujjatlar yuklanmoqda…
      </div>
    );
  }

  if (accessQ.data && !accessQ.data.visible) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-20 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/10 ring-1 ring-rose-500/30">
          <Lock className="h-7 w-7 text-rose-600 dark:text-rose-400" />
        </div>
        <h1 className="text-xl font-semibold text-foreground">Ruxsat yo‘q</h1>
        <p className="text-sm text-muted-foreground">
          Hujjatlar bo‘limi faqat direktor, bosh admin yoki alohida ruxsat berilgan xodimlar uchun ochiq.
        </p>
      </div>
    );
  }

  const full = accessQ.data?.fullAccess;
  const folderTotal = sections.reduce(
    (n, s) => n + (s.rootFolders ?? s.folders.filter((f) => !f.parentFolderId)).length,
    0,
  );
  const fileTotal = sections.reduce(
    (n, s) => n + s.folders.reduce((m, f) => m + (f.fileCount || 0), 0),
    0,
  );

  return (
    <HujjatShell>
      <header className="overflow-hidden rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <HujjatKicker
              extra={
                <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold tracking-normal text-white">
                  YANGI
                </span>
              }
            >
              Hujjatlar
            </HujjatKicker>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Korxona hujjatlar arxivi
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              Filial, litsenziya va HR hujjatlari — yuklash, ko‘rish va asl formatda yuklab olish.
              Fayllar raqamli hash bilan himoyalangan; tahrirlash yo‘q.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                {sections.length} bo‘lim
              </span>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                {folderTotal} papka
              </span>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                {fileTotal} fayl
              </span>
            </div>
          </div>
          {full ? (
            <div className="flex flex-wrap gap-2 xl:flex-nowrap">
              <Button asChild className="gap-2 bg-teal-700 text-white hover:bg-teal-600">
                <Link href="/hujjatlar/boshqaruv">
                  <Layers className="h-4 w-4" />
                  Bo‘lim / papka
                </Link>
              </Button>
              <Button asChild variant="outline" className="gap-2">
                <Link href="/hujjatlar/ruxsatlar">
                  <KeyRound className="h-4 w-4" />
                  Ruxsat berish
                </Link>
              </Button>
              <Button asChild variant="secondary" className="gap-2">
                <Link href="/hujjatlar/audit">
                  <Activity className="h-4 w-4" />
                  Audit
                </Link>
              </Button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-600/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:text-amber-100">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Cheklangan ruxsat — o‘chirish mumkin emas
            </div>
          )}
        </div>
      </header>

      <HujjatSearch
        value={q}
        onChange={setQ}
        placeholder="Bo‘lim yoki papka nomi bo‘yicha qidirish…"
      />

      {sectionsQ.isLoading ? (
        <div className="grid auto-rows-fr gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-3xl bg-muted" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <HujjatEmpty
          title={sections.length === 0 ? "Sizga ochiq bo‘limlar yo‘q" : "Qidiruv bo‘yicha bo‘lim topilmadi"}
          hint={
            sections.length === 0
              ? "Administrator bilan bog‘laning."
              : "Boshqa nom yozib qayta urinib ko‘ring."
          }
        />
      ) : (
        <div className="grid auto-rows-fr gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((s, idx) => {
            const tone = HUJJAT_TONE[SECTION_TONES[idx % SECTION_TONES.length]!] || HUJJAT_TONE.teal;
            const roots = s.rootFolders ?? s.folders.filter((f) => !f.parentFolderId);
            const files = s.folders.reduce((n, f) => n + (f.fileCount || 0), 0);
            return (
              <Link
                key={s.id}
                href={`/hujjatlar/${s.slug}`}
                className="group relative flex h-full min-h-[260px] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:border-teal-500/40 hover:shadow-lg"
              >
                <div className={cn("h-1.5 bg-gradient-to-r", tone.banner)} />
                <div className="flex flex-1 flex-col p-6">
                  <div className="mb-5 flex items-start justify-between gap-3">
                    <div
                      className={cn(
                        "flex h-14 w-14 items-center justify-center rounded-2xl ring-1",
                        tone.bg,
                        tone.ring,
                      )}
                    >
                      <FolderOpen className={cn("h-7 w-7", tone.icon)} />
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                        {roots.length} papka
                      </span>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {files} fayl
                      </span>
                    </div>
                  </div>
                  <h2 className="text-lg font-bold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                    {s.title}
                  </h2>
                  <p className="mt-2 line-clamp-3 min-h-[3.75rem] text-sm leading-relaxed text-muted-foreground">
                    {s.description}
                  </p>
                  <div className="mt-auto pt-5">
                    <CapPills caps={s.caps} size="md" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </HujjatShell>
  );
}
