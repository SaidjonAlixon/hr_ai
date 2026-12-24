import { useMemo, useState } from "react";
import { Link, useParams, Redirect } from "wouter";
import { Folder, ArrowRight, HardDrive } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatSections, HUJJAT_TONE, formatHujjatMb } from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  CapPills,
  HujjatBack,
  HujjatEmpty,
  HujjatPanel,
  HujjatSearch,
  HujjatShell,
} from "./ui";

export default function HujjatlarSectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const accessQ = useHujjatAccess(!!user);
  const sectionsQ = useHujjatSections(!!user && accessQ.data?.visible !== false);
  const [q, setQ] = useState("");

  const section = sectionsQ.data?.sections.find((s) => s.slug === slug);
  const roots = section
    ? section.rootFolders ?? section.folders.filter((f) => !f.parentFolderId)
    : [];
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return roots;
    return roots.filter(
      (f) =>
        f.title.toLowerCase().includes(s) || (f.description || "").toLowerCase().includes(s),
    );
  }, [roots, q]);

  if (accessQ.isLoading || sectionsQ.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Yuklanmoqda…
      </div>
    );
  }

  if (accessQ.data && !accessQ.data.visible) {
    return <Redirect to="/dashboard" />;
  }

  if (!section) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">Bo‘lim topilmadi yoki ruxsat yo‘q.</p>
        <Button asChild className="mt-4" variant="outline">
          <Link href="/hujjatlar">Orqaga</Link>
        </Button>
      </div>
    );
  }

  const fileTotal = section.folders.reduce((n, f) => n + (f.fileCount || 0), 0);
  const bytesTotal = section.folders.reduce((n, f) => n + (f.sizeBytes || 0), 0);

  return (
    <HujjatShell>
      <HujjatPanel>
        <div className="h-1.5 bg-gradient-to-r from-teal-600 via-teal-400 to-sky-400" />
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:p-6">
          <HujjatBack href="/hujjatlar" label="Arxiv" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
              {section.position}-bo‘lim · {roots.length} papka · {fileTotal} fayl · {formatHujjatMb(bytesTotal)}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {section.title}
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              {section.description}
            </p>
            <div className="mt-3">
              <CapPills caps={section.caps} size="md" />
            </div>
          </div>
        </div>
      </HujjatPanel>

      <HujjatSearch
        value={q}
        onChange={setQ}
        placeholder="Papka nomi bo‘yicha qidirish…"
      />

      {filtered.length === 0 ? (
        <HujjatEmpty
          title={roots.length === 0 ? "Bu bo‘limda hali papka yo‘q" : "Qidiruv bo‘yicha papka topilmadi"}
          hint={
            roots.length === 0
              ? "Direktor yoki bosh admin papka qo‘shishi mumkin."
              : "Boshqa nom yozib qayta urinib ko‘ring."
          }
        />
      ) : (
        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((f) => {
            const tone = HUJJAT_TONE[f.iconTone] || HUJJAT_TONE.blue;
            return (
              <Link
                key={f.id}
                href={`/hujjatlar/papka/${f.id}`}
                className="group flex h-full min-h-[210px] flex-col overflow-hidden rounded-[28px] border border-border bg-card shadow-[0_10px_28px_-20px_rgba(15,39,68,0.45)] transition hover:-translate-y-0.5 hover:border-teal-500/40 hover:shadow-lg"
              >
                <div className={cn("flex items-center gap-3 px-5 py-4", tone.bg)}>
                  <div
                    className={cn(
                      "flex h-12 w-12 items-center justify-center rounded-2xl bg-card/80 ring-1",
                      tone.ring,
                    )}
                  >
                    <Folder className={cn("h-6 w-6", tone.icon)} strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-bold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                      {f.title}
                    </h2>
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-semibold text-muted-foreground">
                      <span>
                        {f.fileCount} fayl
                        {(f.childCount || 0) > 0 ? ` · ${f.childCount} papka` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-card/80 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-foreground ring-1 ring-black/5 dark:ring-white/10">
                        <HardDrive className="h-3 w-3 text-muted-foreground" />
                        {formatHujjatMb(f.sizeBytes)}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                    {f.description || "Papka hujjatlari"}
                  </p>
                  <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-teal-700 dark:text-teal-300">
                    Papkani ochish
                    <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </HujjatShell>
  );
}
