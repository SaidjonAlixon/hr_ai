import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { CheckCircle2, ClipboardList, Lock, Presentation, Video } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RestrictedVideoPlayer } from "@/components/kirish/RestrictedVideoPlayer";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { canLearnOnlineTaqdimot, canManageOnlineTaqdimot } from "@/lib/roles";
import {
  useCompleteOnlineTaqdimotVideo,
  useFinishOnlineTaqdimot,
  useOnlineTaqdimotMe,
  useOnlineTaqdimotProgress,
  useOnlineTaqdimotSlides,
  useOpenOnlineTaqdimot,
  submitOnlineTaqdimotPreviewTest,
  useSubmitOnlineTaqdimotTest,
  type OnlineTaqdimotLesson,
} from "@/lib/online-taqdimot-api";

function formatBall(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function questionBall(total: number) {
  return total > 0 ? 100 / total : 0;
}

function minCorrectToPass(total: number, passScore: number) {
  if (total <= 0) return 0;
  for (let correct = 0; correct <= total; correct += 1) {
    if (Math.round((correct / total) * 100) >= passScore) return correct;
  }
  return total;
}

function minBallToPass(total: number, passScore: number) {
  if (total <= 0) return passScore;
  return Math.round((minCorrectToPass(total, passScore) / total) * 100);
}

function SlidesViewer({ fileId, kind }: { fileId: string; kind: string }) {
  const src =
    kind === "presentation"
      ? `https://docs.google.com/presentation/d/${fileId}/preview`
      : `https://drive.google.com/file/d/${fileId}/preview`;
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-slate-100">
      <iframe
        title="Taqdimot slaydlari"
        src={src}
        className="h-[min(70vh,680px)] min-h-[280px] w-full border-0 sm:min-h-[420px]"
        allow="fullscreen"
      />
    </div>
  );
}

export default function OnlineTaqdimotPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const learner = canLearnOnlineTaqdimot(user?.role);
  const manager = canManageOnlineTaqdimot(user?.role);
  const allowed = learner || manager;
  const me = useOnlineTaqdimotMe(allowed);
  const openLesson = useOpenOnlineTaqdimot();
  const saveProgress = useOnlineTaqdimotProgress();
  const markSlides = useOnlineTaqdimotSlides();
  const completeVideo = useCompleteOnlineTaqdimotVideo();
  const submitTest = useSubmitOnlineTaqdimotTest();
  const finishCourse = useFinishOnlineTaqdimot();

  const lessons = me.data?.lessons || [];
  const preview = Boolean(me.data?.preview);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [page, setPage] = useState<"study" | "test" | "finish">("study");
  const [watchPercent, setWatchPercent] = useState(0);
  const [previewVideoDone, setPreviewVideoDone] = useState(false);
  const [previewSlidesDone, setPreviewSlidesDone] = useState(false);
  const [askReady, setAskReady] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; passed: boolean; passScore: number; correct: number; total: number } | null>(null);
  const lastSent = useRef(0);
  const readyRef = useRef<HTMLDivElement | null>(null);
  const [videoCycle, setVideoCycle] = useState(0);

  const lesson = useMemo(
    () => lessons.find((l) => l.id === selectedId) || lessons.find((l) => !l.locked) || lessons[0] || null,
    [lessons, selectedId],
  );

  const videoDone = preview ? previewVideoDone || Boolean(lesson?.state.videoDone) : Boolean(lesson?.state.videoDone);
  const slidesDone = preview ? previewSlidesDone || Boolean(lesson?.state.slidesOpened) : Boolean(lesson?.state.slidesOpened);
  const passed = Boolean(lesson?.state.passed);
  const nextLesson = lesson ? lessons.find((item) => item.number === lesson.number + 1) : undefined;
  const questionCount = lesson?.questions.length || 0;
  const eachBall = questionBall(questionCount);
  const needCorrect = lesson ? minCorrectToPass(questionCount, lesson.passScore) : 0;
  const needBall = lesson ? minBallToPass(questionCount, lesson.passScore) : 0;
  const allPassed = lessons.length > 0 && lessons.every((item) => item.state.passed || (!item.hasTest && item.state.videoDone && item.state.slidesOpened));
  const finish = me.data?.finish;
  const report = me.data?.report;

  useEffect(() => {
    if (!lesson) return;
    setSelectedId(lesson.id);
    setWatchPercent(lesson.state.videoPercent);
    setAnswers({});
    setResult(null);
    setAskReady(false);
    setPreviewVideoDone(false);
    setPreviewSlidesDone(false);
    setVideoCycle(0);
    setPage(lesson.state.passed && lesson.hasTest ? "test" : "study");
    lastSent.current = lesson.state.videoPercent;
    if (learner && !preview && !lesson.locked) {
      void openLesson.mutateAsync(lesson.id).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.id, learner, preview]);

  useEffect(() => {
    if (videoDone && slidesDone && page === "study" && !passed) {
      setAskReady(true);
      window.setTimeout(() => readyRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 200);
    }
  }, [videoDone, slidesDone, page, passed, lesson?.id]);

  if (!allowed) {
    return (
      <div className="rounded-3xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Online taqdimot farmasevt, mudir va stajyorlar uchun.
      </div>
    );
  }

  if (me.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 rounded-3xl" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    );
  }

  if (me.error) {
    return (
      <div className="rounded-3xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {me.error instanceof Error ? me.error.message : "Taqdimot yuklanmadi"}
      </div>
    );
  }

  const onPick = (item: OnlineTaqdimotLesson) => {
    if (item.locked) {
      toast({
        title: "Keyingi bosqich yopiq",
        description: "Oldingi testdan admin belgilagan o‘tish balini oling.",
        variant: "destructive",
      });
      return;
    }
    setSelectedId(item.id);
    setPage(item.state.passed && item.hasTest ? "test" : "study");
  };

  const onProgress = (percent: number) => {
    const next = Math.min(100, Math.round(percent));
    setWatchPercent(next);
    if (!lesson || !learner || preview) return;
    if (next < lastSent.current + 5 && next < 100) return;
    lastSent.current = next;
    void saveProgress.mutateAsync({ id: lesson.id, percent: next }).catch(() => undefined);
  };

  const onVideoEnded = async () => {
    if (!lesson) return;
    if (preview) {
      setWatchPercent(100);
      setPreviewVideoDone(true);
      return;
    }
    if (!learner) return;
    try {
      await completeVideo.mutateAsync(lesson.id);
      setWatchPercent(100);
      toast({ title: "Video tugadi", description: "Endi pastdagi taqdimotni to‘liq ko‘ring." });
    } catch (e) {
      toast({ title: "Video yakuni saqlanmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  const finishSlides = async () => {
    if (!lesson) return;
    if (!videoDone) {
      toast({ title: "Avval videoni tugating", description: "Taqdimot video oxirigacha ko‘rilgach yakunlanadi.", variant: "destructive" });
      return;
    }
    if (preview) {
      setPreviewSlidesDone(true);
      return;
    }
    try {
      await markSlides.mutateAsync(lesson.id);
    } catch (e) {
      toast({ title: "Taqdimot yakunlanmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  const onFinish = async () => {
    if (preview) {
      toast({ title: "Ko‘rish rejimi", description: "Yakunlash va Telegram hisoboti faqat xodim uchun." });
      return;
    }
    try {
      const data = await finishCourse.mutateAsync();
      toast({
        title: "Online taqdimot yakunlandi",
        description: data.telegramSent
          ? "To‘liq hisobot Telegram botga yuborildi."
          : data.telegramError || data.finish.telegramError || "Hisobot saqlandi, lekin Telegramga yuborilmadi.",
        variant: data.telegramSent ? "default" : "destructive",
      });
    } catch (e) {
      toast({ title: "Yakunlanmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  const onSubmit = async () => {
    if (!lesson) return;
    if (preview) {
      if (lesson.questions.some((q) => answers[q.id] == null)) {
        toast({ title: "Barcha savollarga javob bering", variant: "destructive" });
        return;
      }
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
          setPreviewVideoDone(false);
          setPreviewSlidesDone(false);
          setAskReady(false);
          setAnswers({});
          setVideoCycle((n) => n + 1);
        }
      } catch (e) {
        toast({ title: "Test tekshirilmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
      }
      return;
    }
    try {
      const data = await submitTest.mutateAsync({ id: lesson.id, answers });
      setResult(data.result);
      toast({
        title: data.result.passed ? "Testdan o‘tdingiz" : "Testdan o‘tmadingiz",
        description: data.result.passed
          ? `To‘plangan ball: ${data.result.score} / 100. O‘tish uchun ${data.result.passScore} ball kerak edi.`
          : `To‘plangan ball: ${data.result.score} / 100. O‘tish uchun ${data.result.passScore} ball kerak. Videoni qaytadan 100% ko‘ring.`,
        variant: data.result.passed ? "default" : "destructive",
      });
      if (!data.result.passed) {
        setPage("study");
        setWatchPercent(0);
        setAskReady(false);
        setAnswers({});
        setVideoCycle((n) => n + 1);
        lastSent.current = 0;
        window.setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 100);
      }
    } catch (e) {
      toast({ title: "Test yuborilmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="rounded-3xl border border-border bg-gradient-to-br from-[#2AABEE]/15 via-card to-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1583bd]">Asosiy</p>
            <h1 className="mt-1 text-2xl font-bold text-foreground">Online taqdimot</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Darslar ketma-ket ochiladi. Har bir testdan aytilgan o‘tish balini olgach keyingi dars ochiladi. Barcha darslar tugagach, to‘liq hisobot chiqadi va Yakunlash bosilganda hisobot Telegram botga yuboriladi.
            </p>
          </div>
          {manager ? (
            <Button asChild variant="outline" className="rounded-full">
              <Link href="/admin/online-taqdimot">Boshqaruv</Link>
            </Button>
          ) : null}
        </div>
        {preview ? (
          <p className="mt-3 rounded-2xl bg-sky-50 px-3 py-2 text-sm font-medium text-sky-800">
            Siz admin sifatida ko‘ryapsiz. Video, taqdimot va testni ishlashingiz mumkin. Bu statistikaga yozilmaydi.
          </p>
        ) : null}
        {me.data?.mandatory ? (
          <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
            Bu taqdimot hozir majburiy. Video, slayd va testni yakunlang.
          </p>
        ) : null}
      </div>

      {!lessons.length ? (
        <div className="rounded-3xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Hozircha nashr qilingan taqdimot yo‘q.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            {lessons.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onPick(item)}
                className={cn(
                  "min-w-[14rem] rounded-2xl border px-3 py-3 text-left lg:min-w-0",
                  lesson?.id === item.id ? "border-[#2AABEE] bg-[#2AABEE]/10" : "border-border bg-card",
                  item.locked && "opacity-70",
                )}
              >
                <p className="text-[11px] font-semibold text-[#1583bd]">{item.number}-dars</p>
                <p className="mt-0.5 text-sm font-semibold text-foreground">{item.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.locked ? "Yopiq" : item.state.passed ? "O‘tdi" : item.state.phase} · o‘tish {item.passScore} ball
                </p>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (!allPassed) {
                  toast({
                    title: "Yakunlash hali ochilmagan",
                    description: "Avval barcha darslarni ketma-ket ko‘rib, har bir testdan o‘tish balini oling.",
                    variant: "destructive",
                  });
                  return;
                }
                setPage("finish");
              }}
              className={cn(
                "min-w-[14rem] rounded-2xl border px-3 py-3 text-left lg:min-w-0",
                page === "finish" ? "border-[#2AABEE] bg-[#2AABEE]/10" : "border-border bg-card",
                !allPassed && "opacity-70",
              )}
            >
              <p className="text-[11px] font-semibold text-[#1583bd]">Oxiri</p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">Yakunlash</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {finish?.completed ? "Yakunlandi" : allPassed ? "Hisobot tayyor" : "Barcha darslardan keyin"}
              </p>
            </button>
          </aside>

          {page === "finish" && allPassed && report ? (
            <div className="min-w-0 space-y-4">
              <section className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1583bd]">To‘liq hisobot</p>
                <h2 className="mt-1 text-xl font-bold">{report.fullName}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {report.roleLabel} · {report.branch}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="rounded-2xl bg-muted/60 px-3 py-3">
                    <p className="text-[11px] text-muted-foreground">O‘tilgan darslar</p>
                    <p className="text-lg font-bold tabular-nums">{report.lessonsPassed}/{report.lessonsTotal}</p>
                  </div>
                  <div className="rounded-2xl bg-muted/60 px-3 py-3">
                    <p className="text-[11px] text-muted-foreground">O‘rtacha ball</p>
                    <p className="text-lg font-bold tabular-nums">{report.averageScore} / 100</p>
                  </div>
                  <div className="rounded-2xl bg-muted/60 px-3 py-3">
                    <p className="text-[11px] text-muted-foreground">Holat</p>
                    <p className="text-lg font-bold">{finish?.completed ? "Yakunlandi" : "Yakunlash kutilmoqda"}</p>
                  </div>
                </div>
              </section>

              <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                <div className="border-b border-border/60 px-4 py-3 sm:px-5">
                  <h3 className="text-sm font-semibold">Har bir dars bo‘yicha</h3>
                </div>
                <div className="divide-y divide-border">
                  {report.lessons.map((item) => (
                    <div key={item.number} className="space-y-1 px-4 py-3 text-sm sm:px-5">
                      <p className="font-semibold">{item.number}-dars. {item.title}</p>
                      <p className="text-muted-foreground">Video: {item.videoDone ? "100% ko‘rilgan" : `${item.videoPercent}%`}</p>
                      <p className="text-muted-foreground">Taqdimot: {item.slidesOpened ? "to‘liq ko‘rilgan" : "ko‘rilmagan"}</p>
                      <p className="text-muted-foreground">Test urinishlari: {item.testAttempts}</p>
                      <p className="text-muted-foreground">
                        Eng yaxshi ball: {item.bestScore == null ? "—" : `${item.bestScore} / 100`}. O‘tish uchun kerak: {item.passScore} ball.
                      </p>
                      <p className={item.passed ? "font-medium text-emerald-700" : "font-medium text-amber-700"}>{item.result}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-3xl border border-[#2AABEE]/30 bg-card p-5 shadow-sm">
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Yakunlashni bosganingizda shu to‘liq hisobot sizning Telegram botingizga yuboriladi.
                </p>
                {finish?.completed ? (
                  <p className="mt-3 rounded-2xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
                    {finish.telegramSent
                      ? "Hisobot Telegram botga yuborildi."
                      : finish.telegramError || "Yakunlandi, lekin Telegramga yuborilmadi."}
                  </p>
                ) : null}
                {!finish?.completed || !finish.telegramSent ? (
                  <Button
                    className="mt-4 h-11 rounded-full bg-[#2AABEE] px-8 hover:bg-[#229ED9]"
                    disabled={finishCourse.isPending || preview}
                    onClick={() => void onFinish()}
                  >
                    {finish?.completed ? "Hisobotni qayta yuborish" : "Yakunlash"}
                  </Button>
                ) : null}
                {preview ? <p className="mt-2 text-xs text-muted-foreground">Ko‘rish rejimi: yakunlash va Telegram yuborilmaydi.</p> : null}
              </section>
            </div>
          ) : lesson ? (
            <div className="min-w-0 space-y-4">
              {lesson.locked ? (
                <div className="flex items-start gap-3 rounded-3xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">
                  <Lock className="mt-0.5 h-5 w-5 shrink-0" />
                  <p>Bu dars yopiq. Oldingi testdan kamida {lessons.find((item) => item.number === lesson.number - 1)?.passScore ?? 70} ball oling.</p>
                </div>
              ) : page !== "test" ? (
                <>
                  <section className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#1583bd]">{lesson.number}-dars</p>
                    <h2 className="mt-1 text-xl font-bold">{lesson.title}</h2>
                    {lesson.description ? (
                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{lesson.description}</p>
                    ) : null}
                    <p className="mt-3 text-sm text-muted-foreground">
                      Test 100 balldan iborat. Har bir savol {formatBall(eachBall)} ball.
                      Keyingi bosqichga o‘tish uchun kamida {lesson.passScore} ball to‘plash kerak
                      {questionCount ? ` — ${questionCount} ta savoldan ${needCorrect} tasiga to‘g‘ri javob, bu ${needBall} ball.` : "."}
                    </p>
                    {!passed && (lesson.state.testAttempts > 0 || (result && !result.passed)) ? (
                      <p className="mt-2 rounded-2xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
                        Oxirgi ball yetarli emas. Videoni qaytadan oxirigacha ko‘ring, keyin taqdimotni yakunlang.
                      </p>
                    ) : null}
                  </section>

                  <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                    <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3 sm:px-5">
                      <Video className="h-4 w-4 text-[#2AABEE]" />
                      <h3 className="text-sm font-semibold">1. Video darslik</h3>
                      <span className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">
                        {videoDone ? "100%" : `${watchPercent}%`}
                      </span>
                    </div>
                    <div className="p-3 sm:p-5">
                      {lesson.youtubeId ? (
                        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-950">
                          <RestrictedVideoPlayer
                            key={`${lesson.id}-${videoCycle}`}
                            youtubeId={lesson.youtubeId}
                            onProgress={({ percent }) => onProgress(percent)}
                            onEnded={() => void onVideoEnded()}
                          />
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Video hali joylanmagan.</p>
                      )}
                      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                        Videoni oldinga o‘tkazib bo‘lmaydi. Oxirigacha ko‘ring.
                      </p>
                    </div>
                  </section>

                  <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                    <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3 sm:px-5">
                      <Presentation className="h-4 w-4 text-[#2AABEE]" />
                      <h3 className="text-sm font-semibold">2. Shu dars taqdimoti</h3>
                      {slidesDone ? <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-500" /> : null}
                    </div>
                    <div className="p-3 sm:p-5">
                      {lesson.driveFileId ? (
                        <SlidesViewer fileId={lesson.driveFileId} kind={lesson.slidesKind} />
                      ) : (
                        <p className="text-sm text-muted-foreground">Slayd hali joylanmagan.</p>
                      )}
                      {!slidesDone ? (
                        <Button
                          className="mt-4 h-11 w-full rounded-full bg-[#2AABEE] hover:bg-[#229ED9] sm:w-auto sm:px-8"
                          disabled={markSlides.isPending || !videoDone}
                          onClick={() => void finishSlides()}
                        >
                          Taqdimotni to‘liq ko‘rdim
                        </Button>
                      ) : null}
                      {!videoDone ? (
                        <p className="mt-2 text-xs text-muted-foreground">Taqdimotni yakunlash uchun avval videoni oxirigacha ko‘ring.</p>
                      ) : null}
                    </div>
                  </section>

                  {askReady ? (
                    <div ref={readyRef} className="rounded-3xl border border-[#2AABEE]/30 bg-card p-5 text-center shadow-sm">
                      <p className="text-lg font-bold">Test tayyormisiz?</p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        Ha desangiz, keyingi sahifada test ochiladi. Test 100 ball, har bir savol {formatBall(eachBall)} ball. O‘tish uchun kamida {lesson.passScore} ball kerak.
                      </p>
                      <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
                        <Button className="h-11 rounded-full bg-[#2AABEE] px-8 hover:bg-[#229ED9]" onClick={() => setPage("test")}>
                          Ha
                        </Button>
                        <Button variant="outline" className="h-11 rounded-full px-8" onClick={() => setAskReady(false)}>
                          Yo‘q
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {!askReady && videoDone && slidesDone && lesson.hasTest && !passed ? (
                    <Button className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]" onClick={() => setAskReady(true)}>
                      Test tayyormisiz?
                    </Button>
                  ) : null}

                  {passed && lesson.hasTest ? (
                    <Button className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]" onClick={() => setPage("test")}>
                      Test natijasini ko‘rish
                    </Button>
                  ) : null}

                  {passed && !lesson.hasTest && nextLesson ? (
                    <Button className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]" onClick={() => onPick(nextLesson)}>
                      Keyingi bosqich
                    </Button>
                  ) : null}

                  {passed && !nextLesson && allPassed ? (
                    <Button className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]" onClick={() => setPage("finish")}>
                      Hisobot va yakunlash
                    </Button>
                  ) : null}
                </>
              ) : (
                <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                  <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3 sm:px-5">
                    <ClipboardList className="h-4 w-4 text-[#2AABEE]" />
                    <h3 className="text-sm font-semibold">Test</h3>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {questionCount} savol · jami 100 ball
                    </span>
                  </div>
                  <div className="space-y-4 p-4 sm:p-5">
                    <Button variant="outline" className="rounded-full" onClick={() => setPage("study")}>
                      Video va taqdimotga qaytish
                    </Button>
                    <div className="rounded-2xl border border-[#2AABEE]/25 bg-[#2AABEE]/5 p-4 text-sm leading-relaxed">
                      <p className="font-semibold text-foreground">Ballar qanday hisoblanadi</p>
                      <p className="mt-1 text-muted-foreground">Test jami 100 ball.</p>
                      <p className="mt-1 font-medium text-foreground">Har bir savol {formatBall(eachBall)} ball.</p>
                      <p className="mt-1 font-medium text-foreground">
                        Keyingi bosqichga o‘tish uchun kamida {lesson.passScore} ball to‘plash kerak.
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        Buning uchun {questionCount} ta savoldan kamida {needCorrect} tasiga to‘g‘ri javob bering. To‘g‘ri javoblar uchun {needBall} ball yig‘iladi.
                        {" "}Ball yetmasa, video qaytadan 100% ko‘riladi.
                      </p>
                    </div>
                    {result || lesson.state.bestScore != null ? (
                      <div
                        className={cn(
                          "rounded-2xl border p-4 text-center",
                          (result?.passed ?? passed) ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50",
                        )}
                      >
                        <p className="text-sm font-semibold">
                          {(result?.passed ?? passed) ? "Testdan o‘tdingiz" : "Ball yetarli emas"}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {result ? `To‘g‘ri javob: ${result.correct} / ${result.total}. ` : ""}
                          To‘plangan ball: {result?.score ?? lesson.state.bestScore ?? "—"} / 100.
                          O‘tish uchun kerak: {lesson.passScore} ball.
                        </p>
                      </div>
                    ) : null}
                    {lesson.questions.map((q, qi) => (
                      <div key={q.id} className="rounded-2xl border border-border p-3 sm:p-4">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-semibold">
                            {qi + 1}. {q.text}
                          </p>
                          <span className="shrink-0 rounded-full bg-[#2AABEE]/10 px-2.5 py-1 text-xs font-semibold text-[#1583bd]">
                            {formatBall(eachBall)} ball
                          </span>
                        </div>
                        <div className="mt-3 space-y-2">
                          {q.options.map((opt, oi) => (
                            <label
                              key={`${q.id}-${oi}`}
                              className={cn(
                                "flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-sm",
                                answers[q.id] === oi ? "border-[#2AABEE] bg-[#2AABEE]/10" : "border-border",
                              )}
                            >
                              <input
                                type="radio"
                                className="mt-1"
                                name={q.id}
                                checked={answers[q.id] === oi}
                                disabled={(!learner && !preview) || passed || Boolean(preview && result?.passed)}
                                onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                    {(learner || preview) && !passed && !(preview && result?.passed) ? (
                      <Button
                        className="h-11 w-full rounded-full bg-[#2AABEE] hover:bg-[#229ED9] sm:w-auto sm:px-8"
                        disabled={submitTest.isPending}
                        onClick={() => void onSubmit()}
                      >
                        {preview ? "Testni tekshirish" : "Testni topshirish"}
                      </Button>
                    ) : null}
                    {passed && nextLesson ? (
                      <Button
                        className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]"
                        onClick={() => onPick(nextLesson)}
                      >
                        Keyingi bosqich
                      </Button>
                    ) : null}
                    {passed && !nextLesson && allPassed ? (
                      <Button
                        className="h-11 rounded-full bg-[#2AABEE] px-6 hover:bg-[#229ED9]"
                        onClick={() => setPage("finish")}
                      >
                        Hisobot va yakunlash
                      </Button>
                    ) : null}
                    {preview ? <p className="text-xs text-muted-foreground">Ko‘rish rejimi: test ishlanadi, lekin statistikaga yozilmaydi.</p> : null}
                  </div>
                </section>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
