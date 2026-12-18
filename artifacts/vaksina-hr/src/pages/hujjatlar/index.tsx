import { Link } from "wouter";
import { FolderOpen, ShieldCheck, KeyRound, Activity, Lock, Layers } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatSections, HUJJAT_TONE } from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export default function HujjatlarPage() {
  const { user } = useAuth();
  const accessQ = useHujjatAccess(!!user);
  const sectionsQ = useHujjatSections(!!user && accessQ.data?.visible !== false);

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

  const sections = sectionsQ.data?.sections ?? [];
  const full = accessQ.data?.fullAccess;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-600/25 bg-teal-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-teal-800 dark:border-teal-400/40 dark:bg-teal-500/15 dark:text-teal-200">
            Hujjatlar
            <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
              YANGI
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Korxona hujjatlar arxivi
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Filial, litsenziya va HR hujjatlari — yuklash, ko‘rish va asl formatda yuklab olish.
            Fayllar raqamli hash bilan himoyalangan; tahrirlash yo‘q.
          </p>
        </div>
        {full ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild className="gap-2 bg-teal-700 text-white hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500">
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
      </header>

      {sectionsQ.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted/50" />
          ))}
        </div>
      ) : sections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center text-sm text-muted-foreground">
          Sizga ochiq bo‘limlar yo‘q. Administrator bilan bog‘laning.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((s) => (
            <Link
              key={s.id}
              href={`/hujjatlar/${s.slug}`}
              className="group relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-teal-500/45 hover:shadow-md"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div
                  className={cn(
                    "flex h-12 w-12 items-center justify-center rounded-xl ring-1",
                    HUJJAT_TONE.teal.bg,
                    HUJJAT_TONE.teal.ring,
                  )}
                >
                  <FolderOpen className={cn("h-6 w-6", HUJJAT_TONE.teal.icon)} />
                </div>
                <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                  {(s.rootFolders ?? s.folders.filter((f) => !f.parentFolderId)).length} papka
                </span>
              </div>
              <h2 className="text-base font-bold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                {s.title}
              </h2>
              <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                {s.description}
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5 text-[10px] font-semibold uppercase tracking-wide">
                {s.caps.canUpload ? (
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                    Yuklash
                  </span>
                ) : null}
                {s.caps.canDownload ? (
                  <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-sky-700 dark:text-sky-300">
                    Yuklab olish
                  </span>
                ) : null}
                <span className="rounded-md bg-muted px-2 py-0.5 text-muted-foreground">Ko‘rish</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
