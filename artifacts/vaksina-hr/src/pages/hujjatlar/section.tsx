import { useMemo, useState } from "react";
import { Link, useParams, Redirect } from "wouter";
import { Folder } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatSections, HUJJAT_TONE } from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CapPills, HujjatBack, HujjatEmpty, HujjatSearch, HujjatShell } from "./ui";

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

  return (
    <HujjatShell>
      <div className="overflow-hidden rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <HujjatBack href="/hujjatlar" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-teal-700 dark:text-teal-300">
              {section.position}-bo‘lim · {roots.length} papka · {fileTotal} fayl
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">{section.title}</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{section.description}</p>
            <div className="mt-3">
              <CapPills caps={section.caps} size="md" />
            </div>
          </div>
        </div>
      </div>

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
        <div className="grid auto-rows-fr gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((f) => {
            const tone = HUJJAT_TONE[f.iconTone] || HUJJAT_TONE.blue;
            return (
              <Link
                key={f.id}
                href={`/hujjatlar/papka/${f.id}`}
                className="group flex h-full min-h-[220px] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:border-teal-500/40 hover:shadow-lg"
              >
                <div
                  className={cn(
                    "flex items-center justify-center bg-gradient-to-br px-4 py-8",
                    tone.banner,
                    tone.bg,
                  )}
                >
                  <div
                    className={cn(
                      "flex h-16 w-16 items-center justify-center rounded-2xl ring-1 shadow-sm",
                      tone.bg,
                      tone.ring,
                    )}
                  >
                    <Folder className={cn("h-8 w-8", tone.icon)} strokeWidth={2.2} />
                  </div>
                </div>
                <div className="flex flex-1 flex-col space-y-2 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-bold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                      {f.title}
                    </h2>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {f.fileCount} fayl
                      {(f.childCount || 0) > 0 ? ` · ${f.childCount} papka` : ""}
                    </span>
                  </div>
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm leading-relaxed text-muted-foreground">
                    {f.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </HujjatShell>
  );
}
