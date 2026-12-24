import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Cake, Loader2, PartyPopper, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { formatBirthDateLong, useMyBirthDate, useSaveMyBirthDate } from "@/lib/birthdays-api";

const SNOOZE_MS = 6 * 60 * 60_000;
const FIRST_DELAY_MS = 2_500;
const MONTHS = [
  "Yanvar",
  "Fevral",
  "Mart",
  "Aprel",
  "May",
  "Iyun",
  "Iyul",
  "Avgust",
  "Sentabr",
  "Oktabr",
  "Noyabr",
  "Dekabr",
];
const CONFETTI = ["#f472b6", "#facc15", "#38bdf8", "#a78bfa", "#34d399", "#fb7185"];

function snoozeKey(userId: number) {
  return `vaksina-bday-snooze:${userId}`;
}

function snoozedUntil(userId: number) {
  return Number(localStorage.getItem(snoozeKey(userId)) || 0);
}

function daysIn(year: number, month: number) {
  return new Date(year || 2000, month, 0).getDate();
}

/** Tug‘ilgan kun kiritilmagan xodimga — har 6 soatda chiroyli taklif oynasi */
export function BirthdayPrompt() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [location] = useLocation();
  const my = useMyBirthDate(Boolean(user));
  const save = useSaveMyBirthDate();
  const [now, setNow] = useState(() => Date.now());
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");

  const userId = user?.id != null ? Number(user.id) : null;
  const { refetch } = my;

  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), FIRST_DELAY_MS);
    const tick = window.setInterval(() => setNow(Date.now()), 5 * 60_000);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      void refetch();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refetch]);

  const quietPage =
    location.startsWith("/login") ||
    location.startsWith("/davomat-face") ||
    location.startsWith("/tx/") ||
    location.startsWith("/admin/tugilgan-kunlar");

  useEffect(() => {
    if (!ready || open || celebrate || userId == null || quietPage) return;
    if (!my.data?.shouldAsk) return;
    if (snoozedUntil(userId) > now) return;
    setOpen(true);
  }, [ready, open, celebrate, userId, quietPage, my.data?.shouldAsk, now]);

  const years = useMemo(() => {
    const max = new Date().getFullYear() - 14;
    return Array.from({ length: max - 1940 + 1 }, (_, i) => String(max - i));
  }, []);
  const maxDay = month ? daysIn(Number(year), Number(month)) : 31;
  const valid = Boolean(day && month && year) && Number(day) <= maxDay;

  if (userId == null || (!open && !celebrate)) return null;

  const snooze = () => {
    localStorage.setItem(snoozeKey(userId), String(Date.now() + SNOOZE_MS));
    setOpen(false);
  };

  const submit = () => {
    if (!valid) return;
    const ymd = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    save.mutate(ymd, {
      onSuccess: () => {
        localStorage.removeItem(snoozeKey(userId));
        setOpen(false);
        setCelebrate(ymd);
        window.setTimeout(() => setCelebrate(null), 3_800);
      },
      onError: (e: Error) => toast({ title: "Saqlanmadi", description: e.message, variant: "destructive" }),
    });
  };

  const firstName = String(user?.fullName || "").trim().split(/\s+/)[1] || String(user?.fullName || "").split(/\s+/)[0] || "";

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/55 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bday-title"
    >
      <style>{`
        @keyframes bday-rise { from { transform: translateY(40px); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
        @keyframes bday-pop { 0% { transform: scale(.85); opacity: 0 } 60% { transform: scale(1.03); opacity: 1 } 100% { transform: scale(1) } }
        @keyframes bday-float { 0%,100% { transform: translateY(0) rotate(-4deg) } 50% { transform: translateY(-14px) rotate(4deg) } }
        @keyframes bday-fall { 0% { transform: translateY(-20px) rotate(0); opacity: 0 } 10% { opacity: 1 } 100% { transform: translateY(420px) rotate(540deg); opacity: 0 } }
        @keyframes bday-glow { 0%,100% { box-shadow: 0 0 0 0 rgba(236,72,153,.45) } 50% { box-shadow: 0 0 0 14px rgba(236,72,153,0) } }
        .bday-sheet { animation: bday-rise .45s cubic-bezier(.2,.9,.3,1.2) both }
        @media (min-width: 640px) { .bday-sheet { animation: bday-pop .45s cubic-bezier(.2,.9,.3,1.2) both } }
        .bday-float { animation: bday-float 3.2s ease-in-out infinite }
        .bday-confetti { animation: bday-fall linear infinite }
        .bday-cta { animation: bday-glow 2.2s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .bday-sheet,.bday-float,.bday-confetti,.bday-cta { animation: none !important } }
      `}</style>

      <div className="bday-sheet relative w-full max-w-md overflow-hidden rounded-t-[28px] bg-card shadow-2xl sm:rounded-[28px]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {Array.from({ length: 18 }).map((_, i) => (
            <span
              key={i}
              className="bday-confetti absolute top-0 block h-2.5 w-1.5 rounded-sm"
              style={{
                left: `${(i * 37) % 100}%`,
                background: CONFETTI[i % CONFETTI.length],
                animationDuration: `${3.5 + (i % 5) * 0.7}s`,
                animationDelay: `${(i % 7) * 0.45}s`,
              }}
            />
          ))}
        </div>

        <div className="relative bg-gradient-to-br from-pink-500 via-fuchsia-500 to-amber-400 px-6 pb-14 pt-6 text-white">
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-white/50 sm:hidden" />
          {open ? (
            <button
              type="button"
              onClick={snooze}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 transition hover:bg-white/30"
              aria-label="Keyinroq"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
          <div className="flex justify-center gap-4 text-4xl sm:text-5xl">
            <span className="bday-float" style={{ animationDelay: "0s" }}>🎈</span>
            <span className="bday-float" style={{ animationDelay: ".4s" }}>🎂</span>
            <span className="bday-float" style={{ animationDelay: ".8s" }}>🎉</span>
          </div>
        </div>

        <div className="relative -mt-9 px-5 pb-6 sm:px-7">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-card shadow-lg ring-4 ring-pink-500/20">
            {celebrate ? <PartyPopper className="h-8 w-8 text-pink-500" /> : <Cake className="h-8 w-8 text-pink-500" />}
          </div>

          {celebrate ? (
            <div className="space-y-2 pb-2 text-center">
              <h2 id="bday-title" className="text-xl font-bold">Rahmat{firstName ? `, ${firstName}` : ""}! 🎉</h2>
              <p className="text-sm text-muted-foreground">
                <strong className="text-foreground">{formatBirthDateLong(celebrate)}</strong> — bu kunni biz ham kutib
                qolamiz. O‘sha kuni sizni butun jamoa bilan tabriklaymiz!
              </p>
            </div>
          ) : (
            <>
              <h2 id="bday-title" className="text-center text-xl font-bold leading-tight sm:text-2xl">
                Tug‘ilgan kuningizni kiriting — birga nishonlaymiz!
              </h2>
              <p className="mt-2 text-center text-sm leading-relaxed text-muted-foreground">
                VAKSINA MED — bu katta oila. Sizning kuningiz biz uchun ham bayram. Sanani bir marta kiriting, o‘sha kuni
                Telegram orqali eng iliq tabriklarni yuboramiz. 💐
              </p>

              <div className="mt-5 grid grid-cols-[1fr_1.4fr_1.2fr] gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Kun</span>
                  <select
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className="h-12 w-full rounded-xl border border-border bg-background px-2 text-base font-semibold outline-none focus:ring-2 focus:ring-pink-500/40"
                  >
                    <option value="">—</option>
                    {Array.from({ length: maxDay }, (_, i) => String(i + 1)).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Oy</span>
                  <select
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className="h-12 w-full rounded-xl border border-border bg-background px-2 text-base font-semibold outline-none focus:ring-2 focus:ring-pink-500/40"
                  >
                    <option value="">—</option>
                    {MONTHS.map((m, i) => (
                      <option key={m} value={String(i + 1)}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Yil</span>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="h-12 w-full rounded-xl border border-border bg-background px-2 text-base font-semibold outline-none focus:ring-2 focus:ring-pink-500/40"
                  >
                    <option value="">—</option>
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="button"
                disabled={!valid || save.isPending}
                onClick={submit}
                className={cn(
                  "mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 to-fuchsia-500 text-base font-semibold text-white shadow-lg transition active:scale-[.98] disabled:opacity-50",
                  valid && "bday-cta",
                )}
              >
                {save.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Cake className="h-5 w-5" />}
                Saqlash va nishonlash
              </button>
              <button
                type="button"
                onClick={snooze}
                className="mt-2 w-full py-2 text-center text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Keyinroq eslatish
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
