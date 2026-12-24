import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useLocation } from "wouter";
import { ChevronDown, Loader2, X } from "lucide-react";
import { Balloon, CakeArt, GiftBox, Sparkle } from "./BirthdayArt";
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
const GOLD = "linear-gradient(135deg,#fff4c2,#f5c04a 50%,#b7791f)";
const ROSE_GOLD = "linear-gradient(135deg,#ffe4e6,#f4a3b4 50%,#b4536a)";
const CHAMPAGNE = "linear-gradient(135deg,#ffffff,#f1e4c8 55%,#c9a86a)";
const FOIL = Array.from({ length: 12 }, (_, i) => ({
  x: (i * 29 + 7) % 96,
  w: 4 + (i % 3),
  c: [GOLD, ROSE_GOLD, CHAMPAGNE][i % 3]!,
  d: 5.5 + (i % 4) * 0.9,
  delay: -((i * 0.83) % 6),
}));
const SPARKS = [
  { x: 33, y: 14, size: 12, delay: 0 },
  { x: 62, y: 10, size: 9, delay: 0.9 },
  { x: 74, y: 30, size: 14, delay: 1.6 },
  { x: 46, y: 26, size: 7, delay: 0.4 },
  { x: 6, y: 12, size: 8, delay: 2.1 },
  { x: 88, y: 16, size: 7, delay: 1.2 },
];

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
      className="fixed inset-0 z-[90] flex items-end justify-center bg-[#0b0718]/60 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bday-title"
    >
      <style>{`
        @keyframes bday-rise { from { transform: translateY(48px); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
        @keyframes bday-pop { 0% { transform: translateY(16px) scale(.94); opacity: 0 } 100% { transform: none; opacity: 1 } }
        @keyframes bday-float { 0%,100% { transform: translateY(0) rotate(var(--r, 0deg)) } 50% { transform: translateY(-10px) rotate(calc(var(--r, 0deg) * -1)) } }
        @keyframes bday-twinkle { 0%,100% { transform: scale(.4) rotate(0); opacity: .15 } 50% { transform: scale(1) rotate(45deg); opacity: 1 } }
        @keyframes bday-foil { 0% { transform: translate3d(0,-24px,0) rotateX(0) rotateZ(0); opacity: 0 } 12% { opacity: .95 } 100% { transform: translate3d(14px,250px,0) rotateX(720deg) rotateZ(220deg); opacity: 0 } }
        @keyframes bday-spin { to { transform: rotate(360deg) } }
        @keyframes bday-flame { 0%,100% { transform: scale(1,1) } 50% { transform: scale(.88,1.12) } }
        @keyframes bday-shine { 0% { transform: translateX(-120%) skewX(-20deg) } 60%,100% { transform: translateX(260%) skewX(-20deg) } }
        @keyframes bday-aurora { 0%,100% { transform: translate(0,0) scale(1) } 50% { transform: translate(18px,-10px) scale(1.15) } }
        .bday-sheet { animation: bday-rise .55s cubic-bezier(.16,1,.3,1) both }
        @media (min-width: 640px) { .bday-sheet { animation: bday-pop .5s cubic-bezier(.16,1,.3,1) both } }
        .bday-float { animation: bday-float 4.5s ease-in-out infinite }
        .bday-twinkle { animation: bday-twinkle 2.6s ease-in-out infinite }
        .bday-foil { animation: bday-foil linear infinite; transform-style: preserve-3d }
        .bday-ring { animation: bday-spin 6s linear infinite }
        .bday-flame { transform-box: fill-box; transform-origin: 50% 100%; animation: bday-flame .9s ease-in-out infinite }
        .bday-shine { animation: bday-shine 3.2s ease-in-out infinite }
        .bday-aurora { animation: bday-aurora 9s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .bday-sheet,.bday-float,.bday-twinkle,.bday-foil,.bday-ring,.bday-flame,.bday-shine,.bday-aurora { animation: none !important } }
      `}</style>

      <div className="bday-sheet relative w-full max-w-[440px] overflow-hidden rounded-t-[32px] bg-card shadow-[0_30px_80px_-20px_rgba(30,10,60,.6)] ring-1 ring-white/10 sm:rounded-[32px]">
        <div className="relative h-[184px] overflow-hidden bg-[radial-gradient(130%_90%_at_50%_0%,#3d1f78_0%,#1c1040_55%,#0e0a24_100%)] sm:h-[196px]">
          <div className="bday-aurora pointer-events-none absolute -left-10 top-6 h-36 w-36 rounded-full bg-fuchsia-500/35 blur-3xl" />
          <div className="bday-aurora pointer-events-none absolute -right-8 -top-6 h-40 w-40 rounded-full bg-amber-400/25 blur-3xl" style={{ animationDelay: "-4s" }} />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/60 to-transparent" />

          <div className="pointer-events-none absolute inset-0">
            {FOIL.map((f, i) => (
              <span
                key={i}
                className="bday-foil absolute top-0 block rounded-[1px]"
                style={{
                  left: `${f.x}%`,
                  width: f.w,
                  height: f.w * 1.8,
                  background: f.c,
                  animationDuration: `${f.d}s`,
                  animationDelay: `${f.delay}s`,
                }}
              />
            ))}
            {SPARKS.map((s, i) => (
              <Sparkle
                key={i}
                className="bday-twinkle absolute"
                style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, animationDelay: `${s.delay}s` }}
              />
            ))}
          </div>

          <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-white/30 sm:hidden" />
          {open ? (
            <button
              type="button"
              onClick={snooze}
              className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/80 backdrop-blur-md transition hover:bg-white/20 hover:text-white"
              aria-label="Keyinroq"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}

          <Balloon
            light="#ffd1e8"
            mid="#ec4899"
            dark="#831843"
            className="bday-float absolute left-[8%] top-[22%] h-[92px] w-[54px] drop-shadow-[0_10px_18px_rgba(236,72,153,.35)]"
            style={{ "--r": "-6deg" } as CSSProperties}
          />
          <Balloon
            light="#fff6cc"
            mid="#f5c04a"
            dark="#92590f"
            className="bday-float absolute left-[19%] top-[34%] h-[74px] w-[44px] drop-shadow-[0_10px_18px_rgba(245,192,74,.3)]"
            style={{ "--r": "5deg", animationDelay: "-1.6s" } as CSSProperties}
          />
          <GiftBox
            className="bday-float absolute right-[9%] top-[38%] h-[78px] w-[78px] drop-shadow-[0_12px_20px_rgba(91,33,182,.45)]"
            style={{ "--r": "4deg", animationDelay: "-2.4s" } as CSSProperties}
          />
        </div>

        <div className="relative -mt-12 px-6 pb-6 sm:px-8 sm:pb-7">
          <div className="relative mx-auto mb-4 h-[88px] w-[88px]">
            <div className="bday-ring absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,#fff4c2,#f5c04a,#b7791f,#fde68a,#f5c04a,#fff4c2)] shadow-[0_10px_30px_-6px_rgba(183,121,31,.55)]" />
            <div className="absolute inset-[3px] flex items-center justify-center rounded-full bg-gradient-to-b from-white to-rose-50 dark:from-zinc-900 dark:to-zinc-800">
              {celebrate ? <GiftBox className="h-12 w-12" /> : <CakeArt className="h-14 w-14" />}
            </div>
          </div>

          {celebrate ? (
            <div className="space-y-2 pb-2 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-amber-600">Saqlandi</p>
              <h2 id="bday-title" className="text-2xl font-semibold tracking-tight">
                Rahmat
                {firstName ? (
                  <>
                    ,{" "}
                    <span className="bg-gradient-to-r from-fuchsia-600 via-rose-500 to-amber-500 bg-clip-text text-transparent">
                      {firstName}
                    </span>
                  </>
                ) : null}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                <strong className="font-semibold text-foreground">{formatBirthDateLong(celebrate)}</strong> — bu kunni biz
                ham intiqlik bilan kutamiz. O‘sha kuni sizni butun jamoa nomidan tabriklaymiz.
              </p>
            </div>
          ) : (
            <>
              <p className="text-center text-[11px] font-semibold uppercase tracking-[0.28em] text-amber-600">
                VAKSINA MED oilasi
              </p>
              <h2 id="bday-title" className="mt-2 text-center text-[22px] font-semibold leading-tight tracking-tight sm:text-2xl">
                Tug‘ilgan kuningizni kiriting —
                <span className="block bg-gradient-to-r from-fuchsia-600 via-rose-500 to-amber-500 bg-clip-text text-transparent">
                  birga nishonlaymiz
                </span>
              </h2>
              <p className="mx-auto mt-2.5 max-w-[340px] text-center text-sm leading-relaxed text-muted-foreground">
                Siz uchun muhim kun — biz uchun ham bayram. Sanani bir marta kiriting, o‘sha kuni eng samimiy
                tabriklarimizni yo‘llaymiz.
              </p>

              <div className="mt-5 grid grid-cols-[1fr_1.4fr_1.2fr] gap-2">
                <label className="relative block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Kun</span>
                  <select
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className="h-12 w-full cursor-pointer appearance-none rounded-xl border border-border/80 bg-muted/40 pl-3 pr-7 text-[15px] font-semibold outline-none transition hover:border-violet-400/60 focus:border-violet-500 focus:bg-background focus:ring-4 focus:ring-violet-500/15"
                  >
                    <option value="">—</option>
                    {Array.from({ length: maxDay }, (_, i) => String(i + 1)).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute bottom-4 right-2.5 h-4 w-4 text-muted-foreground" />
                </label>
                <label className="relative block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Oy</span>
                  <select
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className="h-12 w-full cursor-pointer appearance-none rounded-xl border border-border/80 bg-muted/40 pl-3 pr-7 text-[15px] font-semibold outline-none transition hover:border-violet-400/60 focus:border-violet-500 focus:bg-background focus:ring-4 focus:ring-violet-500/15"
                  >
                    <option value="">—</option>
                    {MONTHS.map((m, i) => (
                      <option key={m} value={String(i + 1)}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute bottom-4 right-2.5 h-4 w-4 text-muted-foreground" />
                </label>
                <label className="relative block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Yil</span>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="h-12 w-full cursor-pointer appearance-none rounded-xl border border-border/80 bg-muted/40 pl-3 pr-7 text-[15px] font-semibold outline-none transition hover:border-violet-400/60 focus:border-violet-500 focus:bg-background focus:ring-4 focus:ring-violet-500/15"
                  >
                    <option value="">—</option>
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute bottom-4 right-2.5 h-4 w-4 text-muted-foreground" />
                </label>
              </div>

              <button
                type="button"
                disabled={!valid || save.isPending}
                onClick={submit}
                className={cn(
                  "relative mt-5 flex h-[52px] w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-[#2a1458] via-[#6d28d9] to-[#be185d] text-[15px] font-semibold tracking-wide text-white shadow-[0_14px_30px_-10px_rgba(109,40,217,.7)] ring-1 ring-inset ring-white/15 transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45",
                )}
              >
                {valid && !save.isPending ? (
                  <span className="bday-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
                ) : null}
                {save.isPending ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Sparkle className="h-4 w-4" />
                )}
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
