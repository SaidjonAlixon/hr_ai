import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Plus,
  Radio,
  Users,
  Video,
} from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { externalApi, guestTokenKey, type ExtMeeting } from "@/lib/external-meeting-api";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function ExternalMeetingTab() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const listQ = useQuery({
    queryKey: ["external-meetings"],
    queryFn: externalApi.list,
    refetchInterval: 15_000,
  });

  const createMut = useMutation({
    mutationFn: () => externalApi.create(title.trim(), description.trim()),
    onSuccess: (res) => {
      try {
        localStorage.setItem(guestTokenKey(res.meeting.code), res.guestToken);
      } catch {
        /* ignore */
      }
      setCreatedLink(res.link);
      setTitle("");
      setDescription("");
      void qc.invalidateQueries({ queryKey: ["external-meetings"] });
      toast({
        title: "Tashqi suhbat yaratildi",
        description: "Havolani yuboring. Siz akkauntingizdan to‘g‘ridan kirishingiz mumkin.",
      });
      void copyText(res.link);
    },
    onError: (e) => toast({ title: "Yaratilmadi", description: (e as Error).message, variant: "destructive" }),
  });

  const endMut = useMutation({
    mutationFn: (code: string) => externalApi.end(code),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["external-meetings"] });
      toast({
        title: "Suhbat yakunlandi",
        description: "Yakunlanganlar ro‘yxatidan PDF hisobotni yuklab olishingiz mumkin.",
      });
    },
    onError: (e) => toast({ title: "Yakunlanmadi", description: (e as Error).message, variant: "destructive" }),
  });

  const live = useMemo(
    () => (listQ.data?.items || []).filter((m) => m.status === "live"),
    [listQ.data],
  );
  const past = useMemo(
    () => (listQ.data?.items || []).filter((m) => m.status !== "live"),
    [listQ.data],
  );

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-indigo-50 p-4 shadow-sm dark:border-sky-900 dark:from-sky-950/40 dark:via-card dark:to-indigo-950/30 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-md shadow-sky-600/25">
            <Video className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold tracking-tight">Tashqi jonli suhbat</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Mehmonlar faqat link orqali kiradi. Suhbat tugagach admin va yordamchi professional PDF hisobot
              yuklab oladi: kim qachon qo‘shilgani, necha daqiqadan keyin, qancha vaqt o‘tirgani (soat/daqiqa).
            </p>
          </div>
        </div>

        {!listQ.data?.serverReady ? (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Media server (LiveKit) hozir tayyor emas. Keyinroq qayta urinib ko‘ring.
          </p>
        ) : null}

        <div className="mt-4 grid gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Yig‘ilish mavzusi
            </label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Masalan: Hamkorlar uchun ochiq brifing"
              className="h-11 rounded-xl"
              maxLength={160}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Izoh
            </label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Qisqa izoh (ixtiyoriy)"
              className="min-h-[80px] rounded-xl"
              maxLength={800}
            />
          </div>
          <Button
            type="button"
            className="h-11 gap-2 rounded-xl bg-sky-600 text-white hover:bg-sky-700"
            disabled={createMut.isPending || title.trim().length < 3 || !listQ.data?.serverReady}
            onClick={() => createMut.mutate()}
          >
            {createMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Link yaratish va suhbatni ochish
          </Button>
        </div>

        {createdLink ? (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
            <p className="text-xs font-medium text-emerald-900 dark:text-emerald-200">Havola tayyor</p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <code className="flex-1 truncate rounded-xl bg-white px-3 py-2 text-xs dark:bg-slate-900">{createdLink}</code>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 gap-1.5 rounded-xl"
                  onClick={async () => {
                    const ok = await copyText(createdLink);
                    if (ok) {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1500);
                    }
                  }}
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  Nusxa
                </Button>
                <Link
                  href={createdLink.replace(/^https?:\/\/[^/]+/, "") || createdLink}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <ExternalLink className="h-4 w-4" /> Kirish
                </Link>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Radio className="h-4 w-4 text-red-500" /> Jonli ({live.length})
        </h3>
        {listQ.isLoading ? (
          <p className="text-sm text-muted-foreground">Yuklanmoqda…</p>
        ) : live.length === 0 ? (
          <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
            Hozircha jonli tashqi suhbat yo‘q
          </p>
        ) : (
          <ul className="space-y-2">
            {live.map((m) => (
              <MeetingRow key={m.code} m={m} onEnd={() => endMut.mutate(m.code)} ending={endMut.isPending} />
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">Yakunlanganlar</h3>
          <ul className="space-y-2">
            {past.slice(0, 20).map((m) => (
              <MeetingRow key={m.code} m={m} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function MeetingRow({ m, onEnd, ending }: { m: ExtMeeting; onEnd?: () => void; ending?: boolean }) {
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);
  const live = m.status === "live";
  return (
    <li className="flex flex-col gap-3 rounded-2xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-semibold">{m.title}</p>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
              live ? "bg-red-500/10 text-red-600" : "bg-muted text-muted-foreground",
            )}
          >
            {live ? "Jonli" : m.status}
          </span>
        </div>
        {m.description ? <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{m.description}</p> : null}
        <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
          <Link2 className="h-3 w-3" /> {m.code}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {m.link ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 rounded-xl"
            onClick={async () => {
              const ok = await copyText(m.link!);
              toast({ title: ok ? "Havola nusxa olindi" : "Nusxa olinmadi" });
            }}
          >
            <Copy className="h-3.5 w-3.5" /> Havola
          </Button>
        ) : null}
        {live ? (
          <Link
            href={`/tashqi/${m.code}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-sm font-semibold text-white hover:bg-sky-700"
          >
            <Users className="h-3.5 w-3.5" /> Kirish
          </Link>
        ) : null}
        {!live ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 rounded-xl border-sky-200 text-sky-700 hover:bg-sky-50"
            disabled={downloading}
            onClick={async () => {
              setDownloading(true);
              try {
                const token = localStorage.getItem(guestTokenKey(m.code));
                await externalApi.downloadReport(m.code, token);
                toast({ title: "Hisobot yuklandi", description: "PDF saqlandi" });
              } catch (e) {
                toast({ title: "Yuklanmadi", description: (e as Error).message, variant: "destructive" });
              } finally {
                setDownloading(false);
              }
            }}
          >
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            <Download className="h-3.5 w-3.5" /> Hisobot PDF
          </Button>
        ) : null}
        {live && onEnd ? (
          <Button type="button" variant="destructive" size="sm" className="h-9 rounded-xl" disabled={ending} onClick={onEnd}>
            Yakunlash
          </Button>
        ) : null}
      </div>
    </li>
  );
}
