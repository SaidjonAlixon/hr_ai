import { useMemo, useState } from "react";
import { Link } from "wouter";
import { Cake, Check, Crown, Loader2, Pencil, Search, Send, UserCheck, UserX, Users, Warehouse, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { canViewSkladlar } from "@/lib/roles";
import {
  formatBirthDate,
  useSetStaffBirthDate,
  useSkladlar,
  type Sklad,
  type SkladStaff,
  type SkladTodayStatus,
} from "@/lib/skladlar-api";

const STATUS_STYLE: Record<SkladTodayStatus, { label: string; className: string }> = {
  ishda: { label: "Ishda", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  ketgan: { label: "Ketgan", className: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  kelmagan: { label: "Kelmagan", className: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  sababli: { label: "Sababli", className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
};

function birthdayHint(days: number | null) {
  if (days == null) return null;
  if (days === 0) return { text: "Bugun!", className: "bg-pink-500 text-white" };
  if (days <= 7) return { text: `${days} kun qoldi`, className: "bg-pink-500/15 text-pink-700 dark:text-pink-300" };
  return null;
}

function BirthDateCell({ row, canEdit }: { row: SkladStaff; canEdit: boolean }) {
  const { toast } = useToast();
  const save = useSetStaffBirthDate();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(row.birthDate || "");
  const hint = birthdayHint(row.daysToBirthday);

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <Input type="date" value={value} onChange={(e) => setValue(e.target.value)} className="h-8 w-[150px] rounded-lg text-xs" />
        <Button
          type="button"
          size="icon"
          className="h-8 w-8"
          disabled={save.isPending}
          onClick={() =>
            save.mutate(
              { userId: row.userId, birthDate: value || null },
              {
                onSuccess: () => {
                  setEditing(false);
                  toast({ title: "Tug‘ilgan kun saqlandi", description: row.fullName });
                },
                onError: (e: Error) => toast({ title: "Saqlanmadi", description: e.message, variant: "destructive" }),
              },
            )
          }
        >
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        </Button>
        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditing(false)}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("tabular-nums", !row.birthDate && "text-muted-foreground")}>
        {row.birthDate ? formatBirthDate(row.birthDate) : "Kiritilmagan"}
      </span>
      {hint ? <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", hint.className)}>{hint.text}</span> : null}
      {canEdit ? (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          title="Tug‘ilgan kunni kiritish"
          onClick={() => {
            setValue(row.birthDate || "");
            setEditing(true);
          }}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

function SkladCard({ sklad, active, onClick }: { sklad: Sklad; active: boolean; onClick: () => void }) {
  const s = sklad.summary;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col gap-3 rounded-2xl border p-4 text-left shadow-sm transition",
        active ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "border-border bg-card hover:border-primary/40",
      )}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Warehouse className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{sklad.name}</p>
          <p className="text-xs text-muted-foreground">Jami {s.total} nafar xodim</p>
        </div>
        <span className="text-3xl font-bold tabular-nums">{s.total}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl bg-emerald-500/10 px-2 py-1.5">
          <p className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{s.present}</p>
          <p className="text-muted-foreground">Keldi</p>
        </div>
        <div className="rounded-xl bg-rose-500/10 px-2 py-1.5">
          <p className="text-lg font-bold tabular-nums text-rose-700 dark:text-rose-300">{s.absent}</p>
          <p className="text-muted-foreground">Kelmagan</p>
        </div>
        <div className="rounded-xl bg-amber-500/10 px-2 py-1.5">
          <p className="text-lg font-bold tabular-nums text-amber-700 dark:text-amber-300">{s.excused}</p>
          <p className="text-muted-foreground">Sababli</p>
        </div>
      </div>
    </button>
  );
}

export default function SkladlarPage() {
  const { user } = useAuth();
  const allowed = canViewSkladlar(user?.role);
  const q = useSkladlar(allowed);
  const [activeKey, setActiveKey] = useState<"all" | Sklad["key"]>("all");
  const [search, setSearch] = useState("");

  const sklads = q.data?.sklads || [];
  const totalStaff = sklads.reduce((n, s) => n + s.summary.total, 0);

  const rows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("uz");
    return sklads
      .filter((s) => activeKey === "all" || s.key === activeKey)
      .flatMap((s) => s.staff.map((p) => ({ ...p, skladName: s.name, skladKey: s.key })))
      .filter((p) => !term || p.fullName.toLocaleLowerCase("uz").includes(term) || p.position.toLocaleLowerCase("uz").includes(term));
  }, [sklads, activeKey, search]);

  const upcoming = useMemo(
    () =>
      sklads
        .flatMap((s) => s.staff.map((p) => ({ ...p, skladName: s.name })))
        .filter((p) => p.daysToBirthday != null && p.daysToBirthday <= 7)
        .sort((a, b) => (a.daysToBirthday ?? 99) - (b.daysToBirthday ?? 99)),
    [sklads],
  );

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-rose-600">Skladlar bo‘limiga ruxsat yo‘q.</p>
        <Link href="/dashboard" className="mt-3 inline-block text-sm text-primary underline">
          ← Bosh sahifa
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full space-y-5 px-3 py-5 pb-28 sm:px-5 lg:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Warehouse className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Skladlar</h1>
          <p className="text-sm text-muted-foreground">
            Tamojni sklad va Omborxona — xodimlar, bugungi davomat va tug‘ilgan kunlar ({q.data?.today ? formatBirthDate(q.data.today) : "…"})
          </p>
        </div>
        <Button asChild variant="secondary" className="rounded-xl">
          <Link href="/davomat">To‘liq davomat</Link>
        </Button>
      </header>

      {q.data?.head ? (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-background to-primary/5 p-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-500/20 text-amber-700">
            <Crown className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">{q.data.head.fullName}</p>
            <p className="text-sm text-muted-foreground">{q.data.head.title}</p>
          </div>
          <div className="rounded-xl bg-background/70 px-3 py-2 text-xs text-muted-foreground">
            Javob so‘rash tartibi: <strong className="text-foreground">1) {q.data.head.fullName}</strong> →{" "}
            <strong className="text-foreground">2) Distribyutsiya HR</strong>
          </div>
        </section>
      ) : null}

      {q.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Yuklanmoqda…
        </div>
      ) : q.isError ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-6 text-center text-sm text-rose-700">
          {(q.error as Error).message}
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <button
              type="button"
              onClick={() => setActiveKey("all")}
              className={cn(
                "flex items-center gap-3 rounded-2xl border p-4 text-left shadow-sm transition",
                activeKey === "all" ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "border-border bg-card hover:border-primary/40",
              )}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Users className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Ikkala sklad</p>
                <p className="text-xs text-muted-foreground">Bosh rahbarga bo‘ysunadigan xodimlar</p>
              </div>
              <span className="text-3xl font-bold tabular-nums">{totalStaff}</span>
            </button>
            {sklads.map((s) => (
              <SkladCard key={s.key} sklad={s} active={activeKey === s.key} onClick={() => setActiveKey(s.key)} />
            ))}
          </div>

          {upcoming.length ? (
            <section className="rounded-2xl border border-pink-500/30 bg-pink-500/5 p-4">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-pink-700 dark:text-pink-300">
                <Cake className="h-4 w-4" /> Yaqin 7 kundagi tug‘ilgan kunlar
              </h2>
              <div className="flex flex-wrap gap-2">
                {upcoming.map((p) => (
                  <span key={p.userId} className="rounded-xl border border-pink-500/20 bg-background px-3 py-1.5 text-xs">
                    <strong>{p.fullName}</strong> · {formatBirthDate(p.birthDate)} ·{" "}
                    {p.daysToBirthday === 0 ? "bugun 🎉" : `${p.daysToBirthday} kun qoldi`}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                {activeKey === "all" ? "Barcha sklad xodimlari" : sklads.find((s) => s.key === activeKey)?.name}{" "}
                <span className="ml-1 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">{rows.length} nafar</span>
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Ism yoki lavozim bo‘yicha qidirish"
                  className="h-9 rounded-xl pl-9"
                />
              </div>
            </div>
            <p className="mb-3 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Tug‘ilgan kun kiritilgan xodimga o‘sha kuni soat 09:00 da Telegram bot orqali tabrik boradi, bosh rahbarga
              esa eslatma keladi. Xodim o‘z sanasini profilida ham kiritishi mumkin.
            </p>
            {!rows.length ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                Xodim topilmadi.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">#</th>
                      <th className="px-3 py-2.5 font-semibold">Ism, familiya</th>
                      <th className="px-3 py-2.5 font-semibold">Lavozim</th>
                      {activeKey === "all" ? <th className="px-3 py-2.5 font-semibold">Sklad</th> : null}
                      <th className="px-3 py-2.5 font-semibold">Bugun</th>
                      <th className="px-3 py-2.5 font-semibold">Tug‘ilgan kun</th>
                      <th className="px-3 py-2.5 font-semibold">Telegram</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p, i) => {
                      const st = STATUS_STYLE[p.today.status];
                      return (
                        <tr key={p.userId} className="border-t border-border/70">
                          <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{i + 1}</td>
                          <td className="px-3 py-2.5 font-medium">
                            <span className="flex items-center gap-1.5">
                              {p.fullName}
                              {p.isHead ? (
                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">Boshliq</span>
                              ) : null}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-muted-foreground">{p.position}</td>
                          {activeKey === "all" ? <td className="px-3 py-2.5">{p.skladName}</td> : null}
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", st.className)}>{st.label}</span>
                              {p.today.late ? (
                                <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold text-orange-700">Kechikdi</span>
                              ) : null}
                              {p.today.checkIn ? (
                                <span className="text-xs tabular-nums text-muted-foreground">
                                  {p.today.checkIn}
                                  {p.today.checkOut ? ` – ${p.today.checkOut}` : ""}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <BirthDateCell row={p} canEdit={Boolean(q.data?.canEditBirthDate)} />
                          </td>
                          <td className="px-3 py-2.5">
                            {p.telegramLinked ? (
                              <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                                <Send className="h-3.5 w-3.5" /> Ulangan
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">Ulanmagan</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Keldi = ishda yoki ketgan
              </span>
              <span className="inline-flex items-center gap-1">
                <UserX className="h-3.5 w-3.5 text-rose-600" /> Kelmagan = bugun Keldim belgisi yo‘q
              </span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
