import { useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowUp, Download, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
    published: true,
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

  const lessons = manage.data?.lessons || [];
  const people = useMemo(() => {
    const rows = stats.data?.people || [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => `${row.fullName} ${row.roleLabel} ${row.branch} ${row.phase}`.toLowerCase().includes(q));
  }, [stats.data?.people, query]);

  if (!allowed) {
    return <div className="rounded-3xl border bg-card p-8 text-center text-sm text-muted-foreground">Bu bo‘lim faqat admin uchun.</div>;
  }

  const onSave = async () => {
    if (!draft) return;
    if (!draft.title.trim()) return toast({ title: "Dars nomini kiriting", variant: "destructive" });
    if (!previewYoutubeId(draft.youtubeUrl)) return toast({ title: "YouTube havolasini kiriting", variant: "destructive" });
    if (!previewDriveId(draft.slidesUrl)) return toast({ title: "Google Drive yoki Slides havolasini kiriting", variant: "destructive" });
    const questions = draft.questions.map((q) => {
      const kept = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
      return {
        id: q.id,
        text: q.text.trim(),
        options: kept.map((x) => x.o),
        correctIndex: Math.max(0, kept.findIndex((x) => x.i === q.correctIndex)),
      };
    });
    if (questions.some((q) => !q.text || q.options.length < 2)) {
      return toast({ title: "Har bir savolda matn va kamida 2 variant bo‘lsin", variant: "destructive" });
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
        published: draft.published,
        mandatory: draft.mandatory,
        questions,
      });
      toast({ title: draft.id ? "Dars yangilandi" : "Dars qo‘shildi" });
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
      await downloadOnlineTaqdimotReport(format);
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
          <p className="mt-1 text-sm text-muted-foreground">Video va taqdimot bir sahifada. Test o‘tish bali keyingi darsni ochadi. Ball yetmasa, video qaytadan ko‘riladi.</p>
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
          {lessons.map((lesson, index) => (
            <div key={lesson.id} className="flex flex-wrap items-center gap-3 rounded-3xl border bg-card p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{lesson.title}</p>
                <p className="text-xs text-muted-foreground">
                  {lesson.published ? "Nashr" : "Qoralama"} · {lesson.mandatory ? "Majburiy" : "Ixtiyoriy"} · {lesson.questions.length} savol
                </p>
              </div>
              <Button variant="outline" size="icon" className="rounded-full" onClick={() => void move(index, -1)}>
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" className="rounded-full" onClick={() => void move(index, 1)}>
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button variant="outline" className="rounded-full" onClick={() => setDraft(fromLesson(lesson))}>
                Tahrirlash
              </Button>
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
              <h2 className="text-lg font-bold">{draft.id ? "Darsni tahrirlash" : "Yangi dars"}</h2>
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
                </div>
                <div>
                  <Label>Google Drive / Slides havola</Label>
                  <Input value={draft.slidesUrl} onChange={(e) => setDraft({ ...draft, slidesUrl: e.target.value })} placeholder="https://drive.google.com/..." />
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
                <div className="flex items-center gap-6 pt-6">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={draft.published} onCheckedChange={(v) => setDraft({ ...draft, published: v })} />
                    Nashr
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={draft.mandatory} onCheckedChange={(v) => setDraft({ ...draft, mandatory: v })} />
                    Majburiy
                  </label>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold">Test savollari</h3>
                    <p className="text-xs text-muted-foreground">
                      Jami 100 ball. {draft.questions.length ? `Har bir savol ${formatBall(100 / draft.questions.length)} ball.` : "Savol qo‘shilgach, ballar teng bo‘linadi."}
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
              <div className="flex gap-2">
                <Button className="rounded-full bg-[#2AABEE] hover:bg-[#229ED9]" disabled={save.isPending} onClick={() => void onSave()}>
                  Saqlash
                </Button>
                <Button variant="outline" className="rounded-full" onClick={() => setDraft(null)}>
                  Bekor
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "elon" ? (
        <div className="space-y-4 rounded-3xl border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-bold">Bot orqali e’lon</h2>
          <p className="text-sm text-muted-foreground">
            Farmasevt, mudir va stajyorlarning Telegram botiga havola bilan xabar boradi.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode("mandatory")}
              className={cn("rounded-full px-4 py-2 text-sm font-semibold", mode === "mandatory" ? "bg-amber-500 text-white" : "bg-muted")}
            >
              Majburiy qilish
            </button>
            <button
              type="button"
              onClick={() => setMode("optional")}
              className={cn("rounded-full px-4 py-2 text-sm font-semibold", mode === "optional" ? "bg-[#2AABEE] text-white" : "bg-muted")}
            >
              Ixtiyoriy e’lon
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
          <div className="flex flex-wrap gap-2">
            <Button className="rounded-full" variant="outline" disabled={exporting !== null} onClick={() => void onExport("xlsx")}>
              <Download className="mr-1 h-4 w-4" /> Excel
            </Button>
            <Button className="rounded-full" variant="outline" disabled={exporting !== null} onClick={() => void onExport("pdf")}>
              <Download className="mr-1 h-4 w-4" /> PDF
            </Button>
          </div>
          {stats.isLoading ? <Skeleton className="h-32 rounded-3xl" /> : null}
          {stats.data ? (
            <>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
                {[
                  ["Jami", stats.data.audience],
                  ["Kirgan", stats.data.entered],
                  ["Kirmagan", stats.data.notEntered],
                  ["Video 100%", stats.data.videoDonePeople],
                  ["Hammasini topshirgan", stats.data.passedPeople],
                  ["Yakunlagan", stats.data.finishedPeople],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-2xl border bg-card px-3 py-3">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="text-xl font-bold tabular-nums">{value}</p>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto rounded-3xl border bg-card">
                <table className="min-w-[720px] w-full text-left text-sm">
                  <thead className="bg-muted/60 text-xs">
                    <tr>
                      <th className="px-3 py-2">Dars</th>
                      <th className="px-3 py-2">Video</th>
                      <th className="px-3 py-2">100%</th>
                      <th className="px-3 py-2">Slayd</th>
                      <th className="px-3 py-2">Test</th>
                      <th className="px-3 py-2">Topdi</th>
                      <th className="px-3 py-2">Topolmadi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.data.lessons.map((lesson) => (
                      <tr key={lesson.id} className="border-t">
                        <td className="px-3 py-2 font-medium">{lesson.title}</td>
                        <td className="px-3 py-2">{lesson.videoWatchers}</td>
                        <td className="px-3 py-2">{lesson.videoDone}</td>
                        <td className="px-3 py-2">{lesson.slidesOpened}</td>
                        <td className="px-3 py-2">{lesson.testTakers}</td>
                        <td className="px-3 py-2">{lesson.passed}</td>
                        <td className="px-3 py-2">{lesson.failed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Xodim, filial yoki bosqich" />
              <div className="overflow-x-auto rounded-3xl border bg-card">
                <table className="min-w-[860px] w-full text-left text-sm">
                  <thead className="bg-muted/60 text-xs">
                    <tr>
                      <th className="px-3 py-2">Xodim</th>
                      <th className="px-3 py-2">Lavozim</th>
                      <th className="px-3 py-2">Filial</th>
                      <th className="px-3 py-2">Kirdi</th>
                      <th className="px-3 py-2">Darslar</th>
                      <th className="px-3 py-2">Video %</th>
                      <th className="px-3 py-2">Test</th>
                      <th className="px-3 py-2">Topdi</th>
                      <th className="px-3 py-2">Topolmadi</th>
                      <th className="px-3 py-2">Bosqich</th>
                      <th className="px-3 py-2">Yakunlagan</th>
                      <th className="px-3 py-2">Telegram</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((row) => (
                      <tr key={row.userId} className="border-t">
                        <td className="px-3 py-2 font-medium">{row.fullName}</td>
                        <td className="px-3 py-2">{row.roleLabel}</td>
                        <td className="px-3 py-2">{row.branch}</td>
                        <td className="px-3 py-2">{row.entered ? "Ha" : "Yo‘q"}</td>
                        <td className="px-3 py-2">{row.lessonsWatched}/{row.lessonsTotal}</td>
                        <td className="px-3 py-2">{row.videoAvgPercent}%</td>
                        <td className="px-3 py-2">{row.testsAttempted}</td>
                        <td className="px-3 py-2">{row.testsPassed}</td>
                        <td className="px-3 py-2">{row.testsFailed}</td>
                        <td className="px-3 py-2">{row.phase}</td>
                        <td className="px-3 py-2">{row.finished ? "Ha" : "Yo‘q"}</td>
                        <td className="px-3 py-2">{row.telegramSent ? "Yuborilgan" : "Yo‘q"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
