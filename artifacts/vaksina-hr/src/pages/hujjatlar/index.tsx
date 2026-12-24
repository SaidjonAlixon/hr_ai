import { useMemo, useState } from "react";
import { Link } from "wouter";
import {
  FolderOpen,
  ShieldCheck,
  KeyRound,
  Activity,
  Lock,
  Layers,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatSections, HUJJAT_TONE, formatHujjatMb } from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  CapPills,
  HujjatEmpty,
  HujjatKicker,
  HujjatPanel,
  HujjatSearch,
  HujjatShell,
} from "./ui";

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
  const bytesTotal = sections.reduce(
    (n, s) => n + s.folders.reduce((m, f) => m + (f.sizeBytes || 0), 0),
    0,
  );

  return (
    <HujjatShell>
      <HujjatPanel>
        <div className="h-1.5 bg-gradient-to-r from-teal-600 via-teal-400 to-sky-400" />
        <div className="space-y-5 p-5 sm:p-7">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0 space-y-3">
              <HujjatKicker
                extra={
                  <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold tracking-normal text-white">
                    YANGI
                  </span>
                }
              >
                Hujjatlar
              </HujjatKicker>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[2rem]">
                Korxona hujjatlar arxivi
              </h1>
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                Filial, litsenziya va HR hujjatlari — yuklash, ko‘rish va asl formatda yuklab olish.
                Fayllar raqamli hash bilan himoyalangan; tahrirlash yo‘q.
              </p>
            </div>
            {full ? (
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button asChild className="h-10 gap-2 rounded-xl bg-teal-700 text-white hover:bg-teal-600">
                  <Link href="/hujjatlar/boshqaruv">
                    <Layers className="h-4 w-4" />
                    Bo‘lim / papka
                  </Link>
                </Button>
                <Button asChild variant="outline" className="h-10 gap-2 rounded-xl">
                  <Link href="/hujjatlar/ruxsatlar">
                    <KeyRound className="h-4 w-4" />
                    Ruxsat berish
                  </Link>
                </Button>
                <Button asChild variant="secondary" className="h-10 gap-2 rounded-xl">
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

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Bo‘lim", value: sections.length },
              { label: "Papka", value: folderTotal },
              { label: "Fayl", value: fileTotal },
              { label: "Hajm", value: formatHujjatMb(bytesTotal) },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-border bg-muted/70 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {item.label}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{item.value}</p>
              </div>
            ))}
          </div>
        </div>
      </HujjatPanel>

      <HujjatSearch
        value={q}
        onChange={setQ}
        placeholder="Bo‘lim yoki papka nomi bo‘yicha qidirish…"
      />

      {sectionsQ.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-72 animate-pulse rounded-[28px] bg-muted" />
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
        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((s, idx) => {
            const tone = HUJJAT_TONE[SECTION_TONES[idx % SECTION_TONES.length]!] || HUJJAT_TONE.teal;
            const roots = s.rootFolders ?? s.folders.filter((f) => !f.parentFolderId);
            const files = s.folders.reduce((n, f) => n + (f.fileCount || 0), 0);
            const bytes = s.folders.reduce((n, f) => n + (f.sizeBytes || 0), 0);
            return (
              <Link
                key={s.id}
                href={`/hujjatlar/${s.slug}`}
                className="group flex h-full min-h-[280px] flex-col overflow-hidden rounded-[28px] border border-border bg-card shadow-[0_10px_28px_-20px_rgba(15,39,68,0.45)] transition hover:-translate-y-0.5 hover:border-teal-500/40 hover:shadow-lg"
              >
                <div className={cn("bg-gradient-to-br px-5 pb-4 pt-5", tone.banner, tone.bg)}>
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={cn(
                        "flex h-14 w-14 items-center justify-center rounded-2xl bg-card/80 ring-1 shadow-sm",
                        tone.ring,
                      )}
                    >
                      <FolderOpen className={cn("h-7 w-7", tone.icon)} />
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-foreground">{roots.length} papka</p>
                      <p className="text-xs text-muted-foreground">{files} fayl</p>
                      <p className="text-xs font-semibold tabular-nums text-muted-foreground">
                        {formatHujjatMb(bytes)}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h2 className="text-lg font-bold leading-snug text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                    {s.title}
                  </h2>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                    {s.description}
                  </p>
                  <div className="mt-auto space-y-3 pt-5">
                    <CapPills caps={s.caps} size="md" />
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 dark:text-teal-300">
                      Bo‘limni ochish
                      <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                    </span>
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
