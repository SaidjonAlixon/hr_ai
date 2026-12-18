import { Link, useParams, Redirect } from "wouter";
import { ArrowLeft, Folder } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHujjatAccess, useHujjatSections, HUJJAT_TONE } from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export default function HujjatlarSectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const accessQ = useHujjatAccess(!!user);
  const sectionsQ = useHujjatSections(!!user && accessQ.data?.visible !== false);

  const section = sectionsQ.data?.sections.find((s) => s.slug === slug);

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

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex items-start gap-3">
        <Button asChild variant="ghost" size="icon" className="mt-0.5 shrink-0">
          <Link href="/hujjatlar">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-teal-700 dark:text-teal-300">
            {section.position}-bo‘lim
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{section.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{section.description}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {(section.rootFolders ?? section.folders.filter((f) => !f.parentFolderId)).map((f) => {
          const tone = HUJJAT_TONE[f.iconTone] || HUJJAT_TONE.blue;
          return (
            <Link
              key={f.id}
              href={`/hujjatlar/papka/${f.id}`}
              className="group overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:border-teal-500/40"
            >
              <div className={cn("flex items-center justify-center px-4 py-5", tone.bg)}>
                <div
                  className={cn(
                    "flex h-14 w-20 items-center justify-center rounded-full ring-1",
                    tone.bg,
                    tone.ring,
                  )}
                >
                  <Folder className={cn("h-7 w-7", tone.icon)} strokeWidth={2.2} />
                </div>
              </div>
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-[15px] font-bold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                    {f.title}
                  </h2>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {f.fileCount} fayl
                    {(f.childCount || 0) > 0 ? ` · ${f.childCount} papka` : ""}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{f.description}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
