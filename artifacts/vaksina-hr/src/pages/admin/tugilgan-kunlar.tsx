import { useMemo, useState } from "react";
import { Link } from "wouter";
import { Cake, Check, Download, Loader2, Pencil, Search, Send, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { canManageBirthdays } from "@/lib/roles";
import {
  formatBirthDate,
  useBirthdaysAdmin,
  useSetBirthDateAdmin,
  type BirthdayPerson,
} from "@/lib/birthdays-api";

const NOTIFY_SCOPE_SHORT: Record<BirthdayPerson["notifyScope"], string> = {
  office: "O‘ziga + barcha ofisga",
  pharmacy: "O‘ziga + mudir, farmasevt, stajyor",
  self: "Faqat o‘ziga",
};

const NOTIFY_SCOPE_EXPORT: Record<BirthdayPerson["notifyScope"], string> = {
  office: "O‘ziga tabrik + barcha ofis xodimlariga e’lon",
  pharmacy: "O‘ziga tabrik + barcha mudir, farmasevt va stajyorlarga e’lon",
  self: "Faqat o‘ziga",
};

type Filter = "all" | "filled" | "missing" | "week";
type Place = "all" | "ofis" | "dorixona";

function BirthCell({ row }: { row: BirthdayPerson }) {
  const { toast } = useToast();
  const save = useSetBirthDateAdmin();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(row.birthDate || "");

  const submit = (next: string | null) =>
    save.mutate(
      { userId: row.userId, birthDate: next },
      {
        onSuccess: () => {
          setEditing(false);
          toast({ title: next ? "Saqlandi" : "Tozalandi", description: row.fullName });
        },
        onError: (e: Error) => toast({ title: "Saqlanmadi", description: e.message, variant: "destructive" }),
      },
    );

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <Input type="date" value={value} onChange={(e) => setValue(e.target.value)} className="h-8 w-[150px] rounded-lg text-xs" />
        <Button type="button" size="icon" className="h-8 w-8" disabled={save.isPending || !value} onClick={() => submit(value)}>
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        </Button>
        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditing(false)}>
          <X className="h-3.5 w-3.5" />
        </Button>
        {row.birthDate ? (
          <Button type="button" size="sm" variant="ghost" className="h-8 text-xs text-rose-600" onClick={() => submit(null)}>
            Tozalash
          </Button>
        ) : null}
      </div>
    );
  }

  const days = row.daysToBirthday;
  return (
    <div className="flex items-center gap-1.5">
      {row.birthDate ? (
        <span className="tabular-nums">{formatBirthDate(row.birthDate)}</span>
      ) : (
        <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Kiritilmagan</span>
      )}
      {days === 0 ? (
        <span className="rounded-full bg-pink-500 px-2 py-0.5 text-[10px] font-bold text-white">Bugun 🎉</span>
      ) : days != null && days <= 7 ? (
        <span className="rounded-full bg-pink-500/15 px-2 py-0.5 text-[10px] font-bold text-pink-700">{days} kun qoldi</span>
      ) : null}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        title={row.birthDate ? "Tahrirlash" : "Kiritish"}
        onClick={() => {
          setValue(row.birthDate || "");
          setEditing(true);
        }}
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function downloadCsv(rows: BirthdayPerson[]) {
  const head = ["F.I.Sh.", "Lavozim", "Bo‘lim", "Joy", "Tug‘ilgan kun", "Xabar kimga", "Telegram"];
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      r.fullName,
      r.position || r.roleLabel,
      r.department,
      r.workplace === "ofis" ? "Ofis" : "Dorixona",
      r.birthDate ? formatBirthDate(r.birthDate) : "",
      NOTIFY_SCOPE_EXPORT[r.notifyScope],
      r.telegramLinked ? "Ulangan" : "Ulanmagan",
    ]
      .map(esc)
      .join(";"),
  );
  const blob = new Blob([`\uFEFF${head.map(esc).join(";")}\n${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tugilgan-kunlar-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export default function AdminTugilganKunlarPage() {
  const { user } = useAuth();
  const allowed = canManageBirthdays(user?.role);
  const q = useBirthdaysAdmin(allowed);
  const [filter, setFilter] = useState<Filter>("all");
  const [place, setPlace] = useState<Place>("all");
  const [search, setSearch] = useState("");

  const people = q.data?.people || [];
  const rows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("uz");
    return people
      .filter((p) => place === "all" || p.workplace === place)
      .filter((p) =>
        filter === "filled"
          ? Boolean(p.birthDate)
          : filter === "missing"
            ? !p.birthDate
            : filter === "week"
              ? p.daysToBirthday != null && p.daysToBirthday <= 7
              : true,
      )
      .filter(
        (p) =>
          !term ||
          p.fullName.toLocaleLowerCase("uz").includes(term) ||
          p.position.toLocaleLowerCase("uz").includes(term) ||
          p.department.toLocaleLowerCase("uz").includes(term) ||
          p.location.toLocaleLowerCase("uz").includes(term),
      )
      .sort((a, b) =>
        filter === "week" ? (a.daysToBirthday ?? 999) - (b.daysToBirthday ?? 999) : a.fullName.localeCompare(b.fullName, "uz"),
      );
  }, [people, filter, place, search]);

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-rose-600">Bu sahifaga ruxsat yo‘q.</p>
        <Link href="/dashboard" className="mt-3 inline-block text-sm text-primary underline">
          ← Bosh sahifa
        </Link>
      </div>
    );
  }

  const s = q.data?.summary;
  const percent = s && s.total ? Math.round((s.filled / s.total) * 100) : 0;
  const filterTabs: Array<{ key: Filter; label: string; count?: number }> = [
    { key: "all", label: "Barchasi", count: s?.total },
    { key: "filled", label: "Kiritganlar", count: s?.filled },
    { key: "missing", label: "Kiritmaganlar", count: s?.missing },
    { key: "week", label: "Yaqin 7 kun", count: s?.weekCount },
  ];

  return (
    <div className="w-full space-y-5 px-3 py-5 pb-28 sm:px-5 lg:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-500/10 text-pink-600">
          <Cake className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Tug‘ilgan kunlar</h1>
          <p className="text-sm text-muted-foreground">
            Kim kiritgan, kim kiritmagan. Har bir xodimning sanasini kiritish yoki tahrirlash mumkin.
          </p>
        </div>
        <Button type="button" variant="secondary" className="gap-1.5 rounded-xl" disabled={!rows.length} onClick={() => downloadCsv(rows)}>
          <Download className="h-4 w-4" /> Yuklab olish
        </Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Jami xodim</p>
          <p className="mt-1 flex items-center gap-2 text-3xl font-bold tabular-nums">
            <Users className="h-5 w-5 text-primary" /> {s?.total ?? "…"}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Kiritganlar</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-emerald-700">{s?.filled ?? "…"}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-emerald-500/15">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">{percent}% to‘ldirilgan</p>
        </div>
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Kiritmaganlar</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-rose-700">{s?.missing ?? "…"}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Ularga har 6 soatda taklif oynasi chiqadi</p>
        </div>
        <div className="rounded-2xl border border-pink-500/30 bg-pink-500/5 p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Bugun / yaqin 7 kun</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-pink-700">
            {s?.todayCount ?? "…"} <span className="text-lg text-muted-foreground">/ {s?.weekCount ?? "…"}</span>
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
        <strong className="text-foreground">Xabar tartibi (har kuni 09:00):</strong> dorixona xodimlari (mudir, farmasevt,
        stajyor) — o‘ziga tabrik va barcha mudir, farmasevt, stajyorlarga filiali ko‘rsatilgan «Bugun hamkasbimiz
        tug‘ilgan kuni» xabari. Ofis xodimlari (koordinatorlar va skladlar ham) — o‘ziga tabrik va barcha ofis
        xodimlariga «Bugun hamkasbimiz tug‘ilgan kuni» xabari. Sklad xodimlari haqida Skladlar bosh rahbariga alohida eslatma.
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-muted/30 p-1">
            {filterTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setFilter(t.key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  filter === t.key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {t.label}
                {t.count != null ? <span className="ml-1 opacity-80">({t.count})</span> : null}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-xl border border-border bg-muted/30 p-1">
            {(["all", "ofis", "dorixona"] as Place[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPlace(p)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  place === p ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {p === "all" ? "Hammasi" : p === "ofis" ? "Ofis" : "Dorixona"}
              </button>
            ))}
          </div>
          <div className="relative ml-auto w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ism, lavozim, bo‘lim yoki filial" className="h-9 rounded-xl pl-9" />
          </div>
        </div>

        {q.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Yuklanmoqda…
          </div>
        ) : q.isError ? (
          <p className="py-10 text-center text-sm text-rose-600">{(q.error as Error).message}</p>
        ) : !rows.length ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">Xodim topilmadi.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">#</th>
                  <th className="px-3 py-2.5 font-semibold">Ism, familiya</th>
                  <th className="px-3 py-2.5 font-semibold">Lavozim / bo‘lim</th>
                  <th className="px-3 py-2.5 font-semibold">Joy</th>
                  <th className="px-3 py-2.5 font-semibold">Tug‘ilgan kun</th>
                  <th className="px-3 py-2.5 font-semibold">Xabar kimga</th>
                  <th className="px-3 py-2.5 font-semibold">Telegram</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p, i) => (
                  <tr key={p.userId} className="border-t border-border/70">
                    <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{i + 1}</td>
                    <td className="px-3 py-2.5 font-medium">{p.fullName}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <p>{p.position || p.roleLabel}</p>
                      {p.department || p.location ? <p className="text-[11px]">{p.location || p.department}</p> : null}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          p.workplace === "ofis" ? "bg-sky-500/15 text-sky-700" : "bg-emerald-500/15 text-emerald-700",
                        )}
                      >
                        {p.workplace === "ofis" ? "Ofis" : "Dorixona"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <BirthCell row={p} />
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-xs",
                        p.notifyScope === "pharmacy" ? "font-medium text-teal-700 dark:text-teal-300" : "text-muted-foreground",
                      )}
                      title={NOTIFY_SCOPE_EXPORT[p.notifyScope]}
                    >
                      {NOTIFY_SCOPE_SHORT[p.notifyScope]}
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
