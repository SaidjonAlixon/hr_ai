import { useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowUp, Download, Eye, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { canManageOnlineTaqdimot } from "@/lib/roles";
import {
  downloadOnlineTaqdimotReport,
  previewDriveId,
  previewYoutubeId,
  useAnnounceOnlineTaqdimot,
  useDeleteOnlineTaqdimot,
  useOnlineTaqdimotManage,
  useOnlineTaqdimotStats,
  useReorderOnlineTaqdimot,
  useSaveOnlineTaqdimot,
  type OnlineTaqdimotManageLesson,
  type OnlineTaqdimotQuestion,
} from "@/lib/online-taqdimot-api";

type Draft = {
  id: number | null;
  title: string;
  description: string;
  youtubeUrl: string;
  slidesUrl: string;
  passScore: number;
  published: boolean;
  mandatory: boolean;
  questions: OnlineTaqdimotQuestion[];
};

function formatBall(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function emptyQuestion(): OnlineTaqdimotQuestion {
  return { id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: "", options: ["", "", "", ""], correctIndex: 0 };
}

function emptyDraft(): Draft {
  return {
    id: null,
    title: "",
    description: "",
    youtubeUrl: "",
    slidesUrl: "",
    passScore: 70,
    published: false,
    mandatory: false,
    questions: [emptyQuestion()],
  };
}

function fromLesson(lesson: OnlineTaqdimotManageLesson): Draft {
  return {
    id: lesson.id,
    title: lesson.title,
    description: lesson.description,
    youtubeUrl: lesson.youtubeUrl,
    slidesUrl: lesson.slidesUrl,
    passScore: lesson.passScore,
    published: lesson.published,
    mandatory: lesson.mandatory,
    questions: lesson.questions.map((q) => ({ ...q, options: [...q.options] })),
  };
}

export default function AdminOnlineTaqdimotPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const allowed = canManageOnlineTaqdimot(user?.role);
  const manage = useOnlineTaqdimotManage(allowed);
  const stats = useOnlineTaqdimotStats(allowed);
  const save = useSaveOnlineTaqdimot();
  const remove = useDeleteOnlineTaqdimot();
  const reorder = useReorderOnlineTaqdimot();
  const announce = useAnnounceOnlineTaqdimot();
  const [tab, setTab] = useState<"joylash" | "elon" | "stat">("joylash");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mode, setMode] = useState<"mandatory" | "optional">("mandatory");
  const [message, setMessage] = useState("");
  const [scope, setScope] = useState("all");
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "seen" | "unseen">("all");
  const [lessonFilter, setLessonFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [openPersonId, setOpenPersonId] = useState<number | null>(null);

  const lessons = manage.data?.lessons || [];
  const publishedLessons = lessons.filter((lesson) => lesson.published);
  const details = stats.data?.details || [];
  const lessonId = Number(lessonFilter) || 0;

  const viewedPerson = (userId: number) => {
    const rows = details.filter((row) => row.userId === userId && (!lessonId || row.lessonId === lessonId));
    if (lessonId) return rows.some((row) => row.viewed);
    const person = stats.data?.people.find((row) => row.userId === userId);
    return rows.some((row) => row.viewed) || Boolean(person?.entered);
  };

  const matchedPeople = useMemo(() => {
    const rows = stats.data?.people || [];
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (q && !`${row.fullName} ${row.roleLabel} ${row.branch} ${row.phase}`.toLowerCase().includes(q)) return false;
      if (roleFilter && row.roleLabel !== roleFilter) return false;
      if (branchFilter && row.branch !== branchFilter) return false;
      return true;
    });
  }, [stats.data?.people, query, roleFilter, branchFilter]);

  const seenPeople = matchedPeople.filter((row) => viewedPerson(row.userId));
  const unseenPeople = matchedPeople.filter((row) => !viewedPerson(row.userId));
  const people = view === "seen" ? seenPeople : view === "unseen" ? unseenPeople : matchedPeople;
  const branches = useMemo(() => [...new Set((stats.data?.people || []).map((row) => row.branch).filter(Boolean))].sort((a, b) => a.localeCompare(b, "uz")), [stats.data?.people]);
  const roles = useMemo(() => [...new Set((stats.data?.people || []).map((row) => row.roleLabel).filter(Boolean))], [stats.data?.people]);
  const openPerson = people.find((row) => row.userId === openPersonId) || matchedPeople.find((row) => row.userId === openPersonId) || null;
  const openDetails = details.filter((row) => row.userId === openPersonId && (!lessonId || row.lessonId === lessonId));

  if (!allowed) {
    return <div className="rounded-3xl border bg-card p-8 text-center text-sm text-muted-foreground">Bu bo‘lim faqat admin uchun.</div>;
  }

  const onSave = async (publish: boolean) => {
    if (!draft) return;
    if (!draft.title.trim()) return toast({ title: "Dars nomini kiriting", variant: "destructive" });
    if (draft.youtubeUrl.trim() && !previewYoutubeId(draft.youtubeUrl)) {
      return toast({ title: "YouTube havolasi noto‘g‘ri", variant: "destructive" });
    }
    if (draft.slidesUrl.trim() && !previewDriveId(draft.slidesUrl)) {
      return toast({ title: "Google Drive yoki Slides havolasi noto‘g‘ri", variant: "destructive" });
    }
    if (publish && !previewYoutubeId(draft.youtubeUrl)) return toast({ title: "Nashr uchun YouTube havolasini kiriting", variant: "destructive" });
    if (publish && !previewDriveId(draft.slidesUrl)) return toast({ title: "Nashr uchun taqdimot havolasini kiriting", variant: "destructive" });
    const questions = draft.questions.map((q) => {
      const kept = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
      return {
        id: q.id,
        text: q.text.trim(),
        options: publish ? kept.map((x) => x.o) : q.options.map((o) => o.trim()),
        correctIndex: publish ? Math.max(0, kept.findIndex((x) => x.i === q.correctIndex)) : q.correctIndex,
      };
    });
    if (publish && (!questions.length || questions.some((q) => !q.text || q.options.filter(Boolean).length < 2))) {
      return toast({ title: "Nashr uchun har bir savolda matn va kamida 2 variant bo‘lsin", variant: "destructive" });
    }
    if (publish && draft.questions.some((q) => !q.options[q.correctIndex]?.trim())) {
      return toast({ title: "Nashr uchun har bir savolda to‘g‘ri javobni belgilang", variant: "destructive" });
    }
    if (draft.passScore < 1 || draft.passScore > 100) {
      return toast({ title: "Keyingi bosqichga o‘tish bali 1–100 oralig‘ida bo‘lsin", variant: "destructive" });
    }
    try {
      await save.mutateAsync({
        id: draft.id,
        title: draft.title.trim(),
        description: draft.description.trim(),
        youtubeUrl: draft.youtubeUrl.trim(),
        slidesUrl: draft.slidesUrl.trim(),
        passScore: draft.passScore,
        published: publish,
        mandatory: draft.mandatory,
        questions,
      });
      toast({
        title: publish ? "Dars nashr qilindi" : "Qoralama saqlandi",
        description: publish
          ? draft.mandatory
            ? "Dars xodimlarga ochildi va majburiy qilindi."
            : "Dars xodimlarga ochildi. Hozircha ixtiyoriy."
          : "Qoralama faqat sizga ko‘rinadi. Tayyor bo‘lgach nashr qiling.",
      });
      setDraft(null);
    } catch (e) {
      toast({ title: "Saqlanmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  const move = async (index: number, dir: -1 | 1) => {
    const ids = lessons.map((l) => l.id);
    const next = index + dir;
    if (next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next]!, ids[index]!];
    await reorder.mutateAsync(ids);
  };

  const onAnnounce = async () => {
    try {
      const res = await announce.mutateAsync({
        mode,
        message,
        taqdimotId: scope === "all" ? null : Number(scope),
      });
      toast({
        title: mode === "mandatory" ? "Majburiy e’lon yuborildi" : "Ixtiyoriy e’lon yuborildi",
        description: `Nishon: ${res.targetCount}. Botga yetdi: ${res.sentCount}. Yetmadi: ${res.failedCount}.`,
      });
    } catch (e) {
      toast({ title: "E’lon yuborilmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  const onExport = async (format: "xlsx" | "pdf") => {
    setExporting(format);
    try {
      await downloadOnlineTaqdimotReport(format, {
        q: query.trim(),
        view,
        lessonId: lessonFilter,
        role: roleFilter,
        branch: branchFilter,
      });
    } catch (e) {
      toast({ title: "Hisobot olinmadi", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1583bd]">Tizim</p>
          <h1 className="text-2xl font-bold">Online taqdimot</h1>
          <p className="mt-1 text-sm text-muted-foreground">Avval dars va taqdimotni qoralama qilib saqlang. Tayyor bo‘lgach nashr qiling. Nashrdan keyin dars ixtiyoriy yoki majburiy bo‘lishini belgilang.</p>
        </div>
        <Button asChild variant="outline" className="rounded-full">
          <Link href="/online-taqdimot">O‘quvchi ko‘rinishi</Link>
        </Button>
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {[
          ["joylash", "Joylash"],
          ["elon", "E’lon"],
          ["stat", "Statistika"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as typeof tab)}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-semibold",
              tab === id ? "bg-[#2AABEE] text-white" : "bg-muted text-muted-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "joylash" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button className="rounded-full bg-[#2AABEE] hover:bg-[#229ED9]" onClick={() => setDraft(emptyDraft())}>
              <Plus className="mr-1 h-4 w-4" /> Yangi dars
            </Button>
          </div>
          {manage.isLoading ? <Skeleton className="h-40 rounded-3xl" /> : null}
          {!manage.isLoading && !lessons.length && !draft ? (
            <div className="rounded-3xl border border-dashed bg-card p-6 text-center sm:p-8">
              <p className="text-lg font-bold">Hali dars joylanmagan</p>
              <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                Yangi dars bosing. Avval qoralama saqlang, keyin Ko‘rish orqali video, taqdimot va testni tekshiring. Tayyor bo‘lgach nashr qiling. Admin ko‘rishi statistikaga yozilmaydi.
              </p>
              <div className="mt-4 grid gap-2 text-left sm:grid-cols-3">
                <div className="rounded-2xl bg-muted/60 px-3 py-3">
                  <p className="text-sm font-semibold">1. Qoralama</p>
                  <p className="mt-1 text-xs text-muted-foreground">Nomini yozib saqlang. Video va testni keyin to‘ldirasiz.</p>
                </div>
                <div className="rounded-2xl bg-muted/60 px-3 py-3">
                  <p className="text-sm font-semibold">2. Ko‘rish</p>
                  <p className="mt-1 text-xs text-muted-foreground">Darsni ochib tekshiring. Bu hisobga olinmaydi.</p>
                </div>
                <div className="rounded-2xl bg-muted/60 px-3 py-3">
                  <p className="text-sm font-semibold">3. Nashr</p>
                  <p className="mt-1 text-xs text-muted-foreground">Xodimlarga oching va ixtiyoriy yoki majburiy qiling.</p>
                </div>
              </div>
            </div>
          ) : null}
          {lessons.map((lesson, index) => (
            <div key={lesson.id} className="flex flex-wrap items-center gap-3 rounded-3xl border bg-card p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{lesson.title}</p>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", lesson.published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
                    {lesson.published ? "Nashr qilingan" : "Qoralama"}
                  </span>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", lesson.mandatory ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600")}>
                    {lesson.mandatory ? "Majburiy" : "Ixtiyoriy"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {lesson.published
                    ? lesson.mandatory
                      ? "Xodimlar ko‘radi va bu darsni o‘tishi shart."
                      : "Xodimlar ko‘radi, lekin o‘tishi shart emas."
                    : "Faqat siz ko‘rasiz. Xodimlarga hali ochilmagan."}
                  {" · "}
                  {lesson.questions.length} savol
                </p>
              </div>
              <Button variant="outline" size="icon" className="rounded-full" onClick={() => void move(index, -1)}>
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" className="rounded-full" onClick={() => void move(index, 1)}>
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button asChild variant="outline" className="rounded-full">
                <Link href={`/admin/online-taqdimot/korish/${lesson.id}`}>
                  <Eye className="mr-1 h-4 w-4" /> Ko‘rish
                </Link>
              </Button>
              <Button variant="outline" className="rounded-full" onClick={() => setDraft(fromLesson(lesson))}>
                Tahrirlash
              </Button>
              {!lesson.published ? (
                <Button className="rounded-full bg-[#2AABEE] hover:bg-[#229ED9]" onClick={() => setDraft(fromLesson(lesson))}>
                  Nashrga tayyorlash
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="icon"
                className="rounded-full text-red-600"
                onClick={() => {
                  if (window.confirm("Dars o‘chirilsinmi?")) void remove.mutateAsync(lesson.id);
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}

          {draft ? (
            <div className="space-y-4 rounded-3xl border border-[#2AABEE]/40 bg-card p-4 sm:p-6">
              <div>
                <h2 className="text-lg font-bold">{draft.id ? "Darsni tahrirlash" : "Yangi dars"}</h2>
                <p className="mt-1 text-sm text-muted-foreground">Dars va taqdimotni avval qoralama qilib saqlang. To‘liq tayyor bo‘lgach nashr qiling.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label>Nomi</Label>
                  <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label>Izoh</Label>
                  <Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
                </div>
                <div>
                  <Label>YouTube havola</Label>
                  <Input value={draft.youtubeUrl} onChange={(e) => setDraft({ ...draft, youtubeUrl: e.target.value })} placeholder="https://youtu.be/..." />
                  <p className="mt-1 text-xs text-muted-foreground">Qoralamada keyin qo‘shish mumkin. Nashr uchun video shart.</p>
                </div>
                <div>
                  <Label>Google Drive / Slides havola</Label>
                  <Input value={draft.slidesUrl} onChange={(e) => setDraft({ ...draft, slidesUrl: e.target.value })} placeholder="https://drive.google.com/..." />
                  <p className="mt-1 text-xs text-muted-foreground">Qoralamada keyin qo‘shish mumkin. Nashr uchun taqdimot shart.</p>
                </div>
                <div>
                  <Label>Keyingi bosqichga o‘tish bali (100 balldan)</Label>
                  <Input
                    type="number"
                    value={draft.passScore}
                    onChange={(e) => setDraft({ ...draft, passScore: Math.round(Number(e.target.value) || 0) })}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">Test jami 100 ball. Savollar teng ballga bo‘linadi. Shu ball yoki undan yuqori olinsa, keyingi dars ochiladi.</p>
                </div>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-2xl border bg-muted/40 p-4">
                  <p className="text-sm font-semibold">Nashr holati</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Saqlangan holat. Qoralama faqat adminga ko‘rinadi. Nashr qilinganda dars farmasevt, mudir va stajyorlarga ochiladi. Holatni pastdagi tugmalar o‘zgartiradi.
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className={cn("rounded-2xl border px-3 py-3 text-left", !draft.published ? "border-amber-400 bg-amber-50" : "border-border bg-card")}>
                      <p className="text-sm font-semibold">Qoralama</p>
                      <p className="mt-1 text-xs text-muted-foreground">Xodimlar ko‘rmaydi. Keyin davom ettirasiz.</p>
                    </div>
                    <div className={cn("rounded-2xl border px-3 py-3 text-left", draft.published ? "border-emerald-400 bg-emerald-50" : "border-border bg-card")}>
                      <p className="text-sm font-semibold">Nashr</p>
                      <p className="mt-1 text-xs text-muted-foreground">Dars farmasevt, mudir va stajyorlarga ochiladi.</p>
                    </div>
                  </div>
                </div>
                <div className="rounded-2xl border bg-muted/40 p-4">
                  <p className="text-sm font-semibold">Majburiylik</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Bu belgi faqat nashr qilingan darsga ta’sir qiladi. Qoralama paytida xodimga hech narsa chiqmaydi.
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, mandatory: false })}
                      className={cn("rounded-2xl border px-3 py-3 text-left", !draft.mandatory ? "border-[#2AABEE] bg-[#2AABEE]/10" : "border-border bg-card")}
                    >
                      <p className="text-sm font-semibold">Ixtiyoriy</p>
                      <p className="mt-1 text-xs text-muted-foreground">Xodim xohlasa ko‘radi. O‘tishi shart emas.</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, mandatory: true })}
                      className={cn("rounded-2xl border px-3 py-3 text-left", draft.mandatory ? "border-amber-400 bg-amber-50" : "border-border bg-card")}
                    >
                      <p className="text-sm font-semibold">Majburiy</p>
                      <p className="mt-1 text-xs text-muted-foreground">Xodim bu darsni ko‘rib, testdan o‘tishi shart.</p>
                    </button>
                  </div>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold">Test savollari</h3>
                    <p className="text-xs text-muted-foreground">
                      Jami 100 ball. {draft.questions.length ? `Har bir savol ${formatBall(100 / draft.questions.length)} ball.` : "Savol qo‘shilgach, ballar teng bo‘linadi."} Qoralamada savol chala bo‘lsa ham saqlanadi. Nashr uchun kamida 1 ta to‘liq savol kerak.
                    </p>
                  </div>
                  <Button variant="outline" className="rounded-full" onClick={() => setDraft({ ...draft, questions: [...draft.questions, emptyQuestion()] })}>
                    Savol qo‘shish
                  </Button>
                </div>
                {draft.questions.map((q, qi) => (
                  <div key={q.id} className="space-y-2 rounded-2xl border p-3">
                    <Input
                      value={q.text}
                      placeholder={`${qi + 1}-savol`}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          questions: draft.questions.map((item, i) => (i === qi ? { ...item, text: e.target.value } : item)),
                        })
                      }
                    />
                    {q.options.map((opt, oi) => (
                      <label key={oi} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${q.id}`}
                          checked={q.correctIndex === oi}
                          onChange={() =>
                            setDraft({
                              ...draft,
                              questions: draft.questions.map((item, i) => (i === qi ? { ...item, correctIndex: oi } : item)),
                            })
                          }
                        />
                        <Input
                          value={opt}
                          placeholder={`${oi + 1}-variant`}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              questions: draft.questions.map((item, i) =>
                                i === qi
                                  ? { ...item, options: item.options.map((o, j) => (j === oi ? e.target.value : o)) }
                                  : item,
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Qoralamani saqlash darsni yashirin qoldiradi. Nashr qilish uchun video, taqdimot va test to‘liq bo‘lishi kerak. Nashrdan keyin Majburiy belgilangan bo‘lsa, xodim shu darsni o‘tishi shart.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className="rounded-full" disabled={save.isPending} onClick={() => void onSave(false)}>
                    Qoralamani saqlash
                  </Button>
                  <Button className="rounded-full bg-[#2AABEE] hover:bg-[#229ED9]" disabled={save.isPending} onClick={() => void onSave(true)}>
                    Nashr qilish
                  </Button>
                  {draft.id && draft.published ? (
                    <Button variant="outline" className="rounded-full" disabled={save.isPending} onClick={() => void onSave(false)}>
                      Qoralamaga qaytarish
                    </Button>
                  ) : null}
                  <Button variant="outline" className="rounded-full" onClick={() => setDraft(null)}>
                    Bekor
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "elon" ? (
        <div className="space-y-4 rounded-3xl border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-bold">Bot orqali e’lon</h2>
          <p className="text-sm text-muted-foreground">
            Faqat nashr qilingan darslar e’lon qilinadi. Qoralama xodimga yuborilmaydi.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode("mandatory")}
              className={cn("rounded-2xl border px-4 py-3 text-left", mode === "mandatory" ? "border-amber-400 bg-amber-50" : "border-border bg-background")}
            >
              <p className="text-sm font-semibold">Majburiy</p>
              <p className="mt-1 text-xs text-muted-foreground">Xodimga bu darsni ko‘rib, testdan o‘tishi shartligi aytiladi.</p>
            </button>
            <button
              type="button"
              onClick={() => setMode("optional")}
              className={cn("rounded-2xl border px-4 py-3 text-left", mode === "optional" ? "border-[#2AABEE] bg-[#2AABEE]/10" : "border-border bg-background")}
            >
              <p className="text-sm font-semibold">Ixtiyoriy</p>
              <p className="mt-1 text-xs text-muted-foreground">Xodimga dars ochilgani aytiladi. O‘tishi shart emas.</p>
            </button>
          </div>
          <div>
            <Label>Qamrov</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="all">Barcha nashr darslar</option>
              {lessons.filter((l) => l.published).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Qo‘shimcha xabar</Label>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Xodimlarga qo‘shimcha matn" />
          </div>
          <Button className="rounded-full bg-[#2AABEE] hover:bg-[#229ED9]" disabled={announce.isPending} onClick={() => void onAnnounce()}>
            E’lonni yuborish
          </Button>
          <div className="space-y-2">
            {(manage.data?.announces || []).map((row) => (
              <div key={row.id} className="rounded-2xl bg-muted/60 px-3 py-2 text-sm">
                {row.mode === "mandatory" ? "Majburiy" : "Ixtiyoriy"} · yuborildi {row.sentCount}/{row.targetCount} · yetmadi {row.failedCount}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "stat" ? (
        <div className="space-y-4">
          <div className="rounded-3xl border bg-card p-4 sm:p-5">
            <h2 className="text-lg font-bold">Statistika</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Avval filterlang. Keyin shu filterdagi barcha xodimlarni Excel yoki PDF qilib yuklab oling. Adminning o‘zi ko‘rgani hisobga kirmaydi.
            </p>
            {!publishedLessons.length ? (
              <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Nashr qilingan dars yo‘q. Statistika dars nashr qilingandan keyin chiqadi.
              </p>
            ) : null}
          </div>

          <div className="grid gap-2 rounded-3xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Xodim, filial yoki bosqich" />
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={lessonFilter} onChange={(e) => setLessonFilter(e.target.value)}>
              <option value="">Barcha darslar</option>
              {publishedLessons.map((lesson) => (
                <option key={lesson.id} value={lesson.id}>{lesson.title}</option>
              ))}
            </select>
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">Barcha lavozimlar</option>
              {roles.map((role) => <option key={role} value={role}>{role}</option>)}
            </select>
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
              <option value="">Barcha filiallar</option>
              {branches.map((branch) => <option key={branch} value={branch}>{branch}</option>)}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {([
              ["all", `Barchasi (${matchedPeople.length})`],
              ["seen", `Ko‘rganlar (${seenPeople.length})`],
              ["unseen", `Ko‘rmaganlar (${unseenPeople.length})`],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={cn("rounded-full px-4 py-2 text-sm font-semibold", view === id ? "bg-[#2AABEE] text-white" : "bg-muted text-muted-foreground")}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button className="rounded-full" variant="outline" disabled={exporting !== null} onClick={() => void onExport("xlsx")}>
              <Download className="mr-1 h-4 w-4" /> Filterdagilarni Excel
            </Button>
            <Button className="rounded-full" variant="outline" disabled={exporting !== null} onClick={() => void onExport("pdf")}>
              <Download className="mr-1 h-4 w-4" /> Filterdagilarni PDF
            </Button>
            <p className="text-xs text-muted-foreground">Yuklanadigan hisobotda har bir dars va har bir xodim alohida bo‘ladi.</p>
          </div>

          {stats.isLoading ? <Skeleton className="h-32 rounded-3xl" /> : null}
          {stats.data ? (
            <>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {[
                  ["Shu filterdagi xodim", people.length],
                  ["Ko‘rganlar", people.filter((row) => viewedPerson(row.userId)).length],
                  ["Ko‘rmaganlar", people.filter((row) => !viewedPerson(row.userId)).length],
                  ["Yakunlagan", people.filter((row) => row.finished).length],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-2xl border bg-card px-3 py-3">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-2xl font-bold tabular-nums">{value}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Har bir dars bo‘yicha</h3>
                {!publishedLessons.length ? (
                  <p className="rounded-3xl border border-dashed bg-card p-5 text-sm text-muted-foreground">Dars nashr qilinmaguncha dars kesimi chiqmaydi.</p>
                ) : (
                  <div className="grid gap-2 lg:grid-cols-2">
                    {stats.data.lessons.filter((lesson) => !lessonId || lesson.id === lessonId).map((lesson) => {
                      const rows = details.filter((row) => row.lessonId === lesson.id && people.some((person) => person.userId === row.userId));
                      return (
                        <div key={lesson.id} className="rounded-3xl border bg-card p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold">{lesson.title}</p>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{lesson.mandatory ? "Majburiy" : "Ixtiyoriy"}</span>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                            <p><span className="block text-xs text-muted-foreground">Ko‘rgan</span>{rows.filter((row) => row.viewed).length}</p>
                            <p><span className="block text-xs text-muted-foreground">Ko‘rmagan</span>{rows.filter((row) => !row.viewed).length}</p>
                            <p><span className="block text-xs text-muted-foreground">Video 100%</span>{rows.filter((row) => row.videoDone === "Ha").length}</p>
                            <p><span className="block text-xs text-muted-foreground">Taqdimot</span>{rows.filter((row) => row.slidesOpened === "Ha").length}</p>
                            <p><span className="block text-xs text-muted-foreground">Test ishlagan</span>{rows.filter((row) => row.testAttempts > 0).length}</p>
                            <p><span className="block text-xs text-muted-foreground">Topdi</span>{rows.filter((row) => row.testResult === "Topdi").length}</p>
                            <p><span className="block text-xs text-muted-foreground">Topolmadi</span>{rows.filter((row) => row.testResult === "Topolmadi").length}</p>
                            <p><span className="block text-xs text-muted-foreground">O‘tish bali</span>{rows[0]?.passScore ?? "—"}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">{view === "seen" ? "Ko‘rgan xodimlar" : view === "unseen" ? "Ko‘rmagan xodimlar" : "Xodimlar"}</h3>
                {!people.length ? <p className="rounded-3xl border border-dashed bg-card p-5 text-sm text-muted-foreground">Bu filterga mos xodim yo‘q.</p> : null}
                {people.map((row) => (
                  <button
                    key={row.userId}
                    type="button"
                    onClick={() => setOpenPersonId(openPersonId === row.userId ? null : row.userId)}
                    className={cn("w-full rounded-3xl border bg-card p-4 text-left", openPersonId === row.userId && "border-[#2AABEE]")}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{row.fullName}</p>
                        <p className="text-xs text-muted-foreground">{row.roleLabel} · {row.branch}</p>
                      </div>
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", viewedPerson(row.userId) ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
                        {viewedPerson(row.userId) ? "Ko‘rgan" : "Ko‘rmagan"}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {row.lessonsTotal ? `O‘tilgan darslar: ${row.testsPassed}/${row.lessonsTotal}` : "Nashr dars yo‘q"} · {row.phase}
                      {row.finished ? " · Yakunlagan" : ""}
                    </p>
                  </button>
                ))}
              </div>

              {openPerson ? (
                <div className="rounded-3xl border border-[#2AABEE]/40 bg-card p-4 sm:p-5">
                  <h3 className="text-lg font-bold">{openPerson.fullName}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{openPerson.roleLabel} · {openPerson.branch} · {openPerson.phase}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-2xl bg-muted/60 px-3 py-2"><p className="text-xs text-muted-foreground">Video o‘rtacha</p><p className="font-bold">{openPerson.lessonsTotal ? `${openPerson.videoAvgPercent}%` : "—"}</p></div>
                    <div className="rounded-2xl bg-muted/60 px-3 py-2"><p className="text-xs text-muted-foreground">Test topgan</p><p className="font-bold">{openPerson.testsPassed}</p></div>
                    <div className="rounded-2xl bg-muted/60 px-3 py-2"><p className="text-xs text-muted-foreground">Yakunlagan</p><p className="font-bold">{openPerson.finished ? "Ha" : "Yo‘q"}</p></div>
                    <div className="rounded-2xl bg-muted/60 px-3 py-2"><p className="text-xs text-muted-foreground">Telegram</p><p className="font-bold">{openPerson.telegramSent ? "Yuborilgan" : "Yo‘q"}</p></div>
                  </div>
                  <div className="mt-4 space-y-2">
                    {!openDetails.length ? <p className="text-sm text-muted-foreground">Bu xodim uchun dars ma’lumoti yo‘q. Dars nashr qilinmagan bo‘lishi mumkin.</p> : null}
                    {openDetails.map((item) => (
                      <div key={`${item.userId}-${item.lessonId}`} className="rounded-2xl border px-3 py-3 text-sm">
                        <p className="font-semibold">{item.lessonTitle}</p>
                        <p className="mt-1 text-muted-foreground">Holat: {item.viewed ? "Ko‘rgan" : "Ko‘rmagan"} · {item.phase}</p>
                        <p className="text-muted-foreground">Video: {item.videoDone === "Ha" ? "100% ko‘rilgan" : `${item.videoPercent}%`}</p>
                        <p className="text-muted-foreground">Taqdimot: {item.slidesOpened === "Ha" ? "to‘liq ko‘rilgan" : "ko‘rilmagan"}</p>
                        <p className="text-muted-foreground">Test urinishlari: {item.testAttempts}. Eng yaxshi ball: {item.bestScore}. O‘tish bali: {item.passScore}.</p>
                        <p className={item.testResult === "Topdi" ? "font-medium text-emerald-700" : "font-medium text-amber-700"}>{item.testResult}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
