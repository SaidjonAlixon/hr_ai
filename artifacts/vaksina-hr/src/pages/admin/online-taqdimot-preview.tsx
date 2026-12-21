import { useMemo, useState } from "react";
import { Link, useRoute } from "wouter";
import { CheckCircle2, ClipboardList, Presentation, Video } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RestrictedVideoPlayer } from "@/components/kirish/RestrictedVideoPlayer";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { canManageOnlineTaqdimot } from "@/lib/roles";
import { submitOnlineTaqdimotPreviewTest, useOnlineTaqdimotPreview } from "@/lib/online-taqdimot-api";

function formatBall(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function SlidesViewer({ fileId, kind }: { fileId: string; kind: string }) {
  const src =
    kind === "presentation"
      ? `https://docs.google.com/presentation/d/${fileId}/preview`
      : `https://drive.google.com/file/d/${fileId}/preview`;
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-slate-100">
      <iframe title="Taqdimot slaydlari" src={src} className="h-[min(70vh,680px)] min-h-[280px] w-full border-0 sm:min-h-[420px]" allow="fullscreen" />
    </div>
  );
}

export default function AdminOnlineTaqdimotPreviewPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const allowed = canManageOnlineTaqdimot(user?.role);
  const [, params] = useRoute("/admin/online-taqdimot/korish/:id");
  const id = Number(params?.id || 0);
  const preview = useOnlineTaqdimotPreview(id, allowed);
  const lesson = preview.data?.lesson;
  const [watchPercent, setWatchPercent] = useState(0);
  const [videoDone, setVideoDone] = useState(false);
  const [slidesDone, setSlidesDone] = useState(false);
  const [page, setPage] = useState<"study" | "test">("study");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; correct: number; total: number; passed: boolean; passScore: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [videoCycle, setVideoCycle] = useState(0);

  const questionCount = lesson?.questions.length || 0;
  const eachBall = questionCount ? 100 / questionCount : 0;
  const videoReady = !lesson?.youtubeId || videoDone;
  const slidesReady = !lesson?.driveFileId || slidesDone;

  const canOpenTest = Boolean(lesson?.hasTest && videoReady && slidesReady);

  const scoreHint = useMemo(() => {
    if (!lesson || !questionCount) return "";
    return `Test 100 ball. Har bir savol ${formatBall(eachBall)} ball. O‘tish uchun kamida ${lesson.passScore} ball kerak.`;
  }, [lesson, questionCount, eachBall]);

  if (!allowed) {
    return <div className="rounded-3xl border bg-card p-8 text-center text-sm text-muted-foreground">Bu bo‘lim faqat admin uchun.</div>;
  }
  if (preview.isLoading) return <Skeleton className="h-72 rounded-3xl" />;
  if (preview.error || !lesson) {
    return (
      <div className="space-y-3">
        <p className="rounded-3xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {preview.error instanceof Error ? preview.error.message : "Dars topilmadi"}
        </p>
        <Button asChild variant="outline" className="rounded-full">
          <Link href="/admin/online-taqdimot">Joylashga qaytish</Link>
        </Button>
      </div>
    );
  }

  const onSubmit = async () => {
    if (lesson.questions.some((q) => answers[q.id] == null)) {
      toast({ title: "Barcha savollarga javob bering", variant: "destructive" });
      return;
    }
    setSending(true);
    try {
      const data = await submitOnlineTaqdimotPreviewTest(lesson.id, answers);
      setResult(data.result);
      toast({
        title: data.result.passed ? "Ko‘rish testi o‘tdi" : "Ko‘rish testida ball yetmadi",
        description: `Ball: ${data.result.score} / 100. Bu natija statistikaga yozilmadi.`,
        variant: data.result.passed ? "default" : "destructive",
      });
      if (!data.result.passed) {
        setPage("study");
        setWatchPercent(0);
        setVideoDone(false);
        setSlidesDone(false);
        setAnswers({});
        setVideoCycle((n) => n + 1);
      }
    } catch (e) {
      toast({ title: "Test tekshirilmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="rounded-3xl border border-[#2AABEE]/30 bg-gradient-to-br from-[#2AABEE]/15 via-card to-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1583bd]">Admin ko‘rinishi</p>
            <h1 className="mt-1 text-2xl font-bold">{lesson.title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Bu yerda joylagan dars, taqdimot va testni xodim ko‘radigan tartibda ko‘rasiz. Sizning ko‘rishingiz va testingiz statistikaga yozilmaydi.
            </p>
          </div>
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/admin/online-taqdimot">Joylashga qaytish</Link>
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          <span className={cn("rounded-full px-2.5 py-1", lesson.published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
            {lesson.published ? "Nashr qilingan" : "Qoralama"}
          </span>
          <span className={cn("rounded-full px-2.5 py-1", lesson.mandatory ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600")}>
            {lesson.mandatory ? "Majburiy" : "Ixtiyoriy"}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">Statistikaga kirmaydi</span>
        </div>
      </div>

      {page === "study" ? (
        <>
          <section className="rounded-3xl border bg-card p-4 sm:p-5">
            {lesson.description ? <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{lesson.description}</p> : null}
            <p className="mt-2 text-sm text-muted-foreground">{scoreHint || "Bu darsda test hali yo‘q."}</p>
            {result && !result.passed ? (
              <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
                Ko‘rish testida ball yetmadi. Xodim kabi videoni qaytadan ko‘ring. Bu urinish saqlanmaydi.
              </p>
            ) : null}
          </section>

          <section className="overflow-hidden rounded-3xl border bg-card shadow-sm">
            <div className="flex items-center gap-2 border-b px-4 py-3">
              <Video className="h-4 w-4 text-[#2AABEE]" />
              <h2 className="text-sm font-semibold">1. Video darslik</h2>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">{videoDone || !lesson.youtubeId ? (lesson.youtubeId ? "100%" : "Video yo‘q") : `${watchPercent}%`}</span>
            </div>
            <div className="p-3 sm:p-5">
              {lesson.youtubeId ? (
                <div className="relative aspect-video overflow-hidden rounded-2xl bg-slate-950">
                  <RestrictedVideoPlayer
                    key={`${lesson.id}-${videoCycle}`}
                    youtubeId={lesson.youtubeId}
                    onProgress={({ percent }) => setWatchPercent(Math.min(100, Math.round(percent)))}
                    onEnded={() => {
                      setWatchPercent(100);
                      setVideoDone(true);
                    }}
                  />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Video hali joylanmagan. Qoralamada keyin qo‘shishingiz mumkin.</p>
              )}
            </div>
          </section>

          <section className="overflow-hidden rounded-3xl border bg-card shadow-sm">
            <div className="flex items-center gap-2 border-b px-4 py-3">
              <Presentation className="h-4 w-4 text-[#2AABEE]" />
              <h2 className="text-sm font-semibold">2. Shu dars taqdimoti</h2>
              {slidesDone ? <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-500" /> : null}
            </div>
            <div className="p-3 sm:p-5">
              {lesson.driveFileId ? <SlidesViewer fileId={lesson.driveFileId} kind={lesson.slidesKind} /> : <p className="text-sm text-muted-foreground">Taqdimot hali joylanmagan.</p>}
              {lesson.driveFileId && !slidesDone ? (
                <Button
                  className="mt-4 h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]"
                  disabled={!videoReady}
                  onClick={() => setSlidesDone(true)}
                >
                  Taqdimotni to‘liq ko‘rdim
                </Button>
              ) : null}
              {lesson.driveFileId && !videoReady ? <p className="mt-2 text-xs text-muted-foreground">Taqdimotni yakunlash uchun avval videoni oxirigacha ko‘ring.</p> : null}
            </div>
          </section>

          {canOpenTest ? (
            <Button className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]" onClick={() => setPage("test")}>
              Testni ko‘rish va ishlash
            </Button>
          ) : lesson.hasTest ? (
            <p className="text-sm text-muted-foreground">Test video va taqdimot tugagach ochiladi. Natija statistikaga yozilmaydi.</p>
          ) : null}
        </>
      ) : (
        <section className="overflow-hidden rounded-3xl border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <ClipboardList className="h-4 w-4 text-[#2AABEE]" />
            <h2 className="text-sm font-semibold">Test</h2>
            <span className="ml-auto text-xs text-muted-foreground">{questionCount} savol · 100 ball</span>
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            <Button variant="outline" className="rounded-full" onClick={() => setPage("study")}>
              Video va taqdimotga qaytish
            </Button>
            <p className="rounded-2xl bg-[#2AABEE]/5 px-3 py-2 text-sm text-muted-foreground">{scoreHint} Admin natijasi hisobotga kirmaydi.</p>
            {result ? (
              <div className={cn("rounded-2xl border p-4 text-center", result.passed ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50")}>
                <p className="text-sm font-semibold">{result.passed ? "Testdan o‘tdingiz" : "Ball yetarli emas"}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  To‘g‘ri javob: {result.correct} / {result.total}. Ball: {result.score} / 100. O‘tish: {result.passScore}.
                </p>
              </div>
            ) : null}
            {lesson.questions.map((q, qi) => (
              <div key={q.id} className="rounded-2xl border p-3 sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold">{qi + 1}. {q.text}</p>
                  <span className="shrink-0 rounded-full bg-[#2AABEE]/10 px-2.5 py-1 text-xs font-semibold text-[#1583bd]">{formatBall(eachBall)} ball</span>
                </div>
                <div className="mt-3 space-y-2">
                  {q.options.map((opt, oi) => (
                    <label key={`${q.id}-${oi}`} className={cn("flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-sm", answers[q.id] === oi ? "border-[#2AABEE] bg-[#2AABEE]/10" : "border-border")}>
                      <input
                        type="radio"
                        className="mt-1"
                        name={q.id}
                        checked={answers[q.id] === oi}
                        disabled={Boolean(result?.passed)}
                        onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {!result?.passed ? (
              <Button className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]" disabled={sending} onClick={() => void onSubmit()}>
                Testni tekshirish
              </Button>
            ) : null}
          </div>
        </section>
      )}
    </div>
  );
}
