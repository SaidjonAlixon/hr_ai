import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Gift, RefreshCw, Search, Ticket, Users, UserX } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { canManageUsers, userRoleLabel } from '@/lib/roles';
import {
  fetchSovgaAdminReport,
  resetSovgaAdminOpens,
  type SovgaAdminOpen,
  type SovgaAdminUser,
} from '@/lib/sovga-api';
import { useToast } from '@/hooks/use-toast';
import { formatPersonName } from '@/lib/person-name';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Tab = 'opened' | 'never' | 'history';

function fmtWhen(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

function matchQ(q: string, ...parts: Array<string | null | undefined>) {
  if (!q) return true;
  const hay = parts.filter(Boolean).join(' ').toLowerCase();
  return hay.includes(q);
}

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone: 'sky' | 'emerald' | 'amber' | 'rose' | 'violet';
}) {
  const tones = {
    sky: 'from-sky-500/15 to-sky-500/5 text-sky-900 dark:text-sky-100',
    emerald: 'from-emerald-500/15 to-emerald-500/5 text-emerald-900 dark:text-emerald-100',
    amber: 'from-amber-500/15 to-amber-500/5 text-amber-950 dark:text-amber-100',
    rose: 'from-rose-500/15 to-rose-500/5 text-rose-900 dark:text-rose-100',
    violet: 'from-violet-500/15 to-violet-500/5 text-violet-900 dark:text-violet-100',
  };
  return (
    <div className={cn('rounded-2xl border border-white/60 bg-gradient-to-br p-4 shadow-sm dark:border-white/10', tones[tone])}>
      <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs opacity-70">{hint}</p> : null}
    </div>
  );
}

function PromoCell({
  brand,
  title,
  code,
}: {
  brand?: string | null;
  title?: string | null;
  code?: string | null;
}) {
  if (!brand && !title) {
    return <span className="text-muted-foreground/70">Faqat tilak</span>;
  }
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-semibold text-foreground">
        {brand || 'Promo'}
        {title ? <span className="font-medium text-muted-foreground"> · {title}</span> : null}
      </p>
      {code ? (
        <p className="mt-0.5 font-mono text-[11px] text-violet-700 dark:text-violet-300">{code}</p>
      ) : null}
    </div>
  );
}

export default function AdminSovgaPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const allowed = canManageUsers(user?.role);
  const [tab, setTab] = useState<Tab>('opened');
  const [q, setQ] = useState('');
  const [resetting, setResetting] = useState(false);

  const query = useQuery({
    queryKey: ['sovga-admin'],
    queryFn: fetchSovgaAdminReport,
    enabled: allowed,
    staleTime: 20_000,
  });

  async function handleReset() {
    if (resetting) return;
    const ok = window.confirm(
      "Barcha ochilgan sovg‘alar 0 bo‘ladi. Xodimlar qayta ochadi — yangi ochilishlar shu yerda ko‘rinadi. Davom etasizmi?",
    );
    if (!ok) return;
    setResetting(true);
    try {
      const res = await resetSovgaAdminOpens();
      await query.refetch();
      toast({
        title: "Nolga tashlandi",
        description: `${res.deleted} ta yozuv o‘chirildi. Xodimlar sahifani yangilab qayta ochadi.`,
      });
    } catch (e) {
      toast({
        title: "Xato",
        description: (e as Error)?.message || "Nolga tashlanmadi",
        variant: "destructive",
      });
    } finally {
      setResetting(false);
    }
  }

  const qn = q.trim().toLowerCase();
  const byUser = useMemo(() => {
    const rows = query.data?.byUser ?? [];
    return rows.filter((r) =>
      matchQ(qn, r.fullName, r.login, r.role, r.departmentName, r.lastWish, r.lastPromoBrand, r.lastPromoTitle),
    );
  }, [query.data?.byUser, qn]);

  const neverOpened = useMemo(() => {
    const rows = query.data?.neverOpened ?? [];
    return rows.filter((r) => matchQ(qn, r.fullName, r.login, r.role, r.departmentName));
  }, [query.data?.neverOpened, qn]);

  const opens = useMemo(() => {
    const rows = query.data?.opens ?? [];
    return rows.filter((r) =>
      matchQ(qn, r.fullName, r.login, r.role, r.departmentName, r.wish, r.promoBrand, r.promoTitle, r.promoCode),
    );
  }, [query.data?.opens, qn]);

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">Bu bo‘lim faqat admin uchun.</p>
      </div>
    );
  }

  const s = query.data?.summary;

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-3 py-4 sm:px-5 sm:py-6">
      <header className="flex flex-wrap items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm shadow-emerald-900/30">
          <Gift className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl dark:text-white">
            Sovg‘a hisobot
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kim ochdi, nima tushdi, qachon — va hali ochmaganlar
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 gap-1.5 rounded-xl"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw className={cn('h-4 w-4', query.isFetching && 'animate-spin')} />
            Yangilash
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-10 gap-1.5 rounded-xl"
            disabled={resetting}
            onClick={() => void handleReset()}
          >
            Ochilishlarni 0 qilish
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Xodimlar" value={s?.usersTotal ?? '—'} tone="sky" />
        <StatCard label="Ochganlar" value={s?.openedUsers ?? '—'} hint="Kamida 1 marta" tone="emerald" />
        <StatCard label="Ochmaganlar" value={s?.neverOpened ?? '—'} tone="rose" />
        <StatCard label="Jami ochilish" value={s?.totalOpens ?? '—'} tone="amber" />
        <StatCard label="Promokod" value={s?.withPromo ?? '—'} hint="Omadli tushganlar" tone="violet" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'opened' as const, label: 'Ochganlar', icon: Users },
            { id: 'never' as const, label: 'Ochmaganlar', icon: UserX },
            { id: 'history' as const, label: 'Barcha ochilishlar', icon: Ticket },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition',
              tab === t.id
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200',
            )}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
        <div className="relative ml-auto w-full min-w-[12rem] sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Qidirish…"
            className="h-9 rounded-xl pl-9"
          />
        </div>
      </div>

      {query.isLoading ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Yuklanmoqda…</p>
      ) : query.isError ? (
        <p className="py-12 text-center text-sm text-rose-600">
          {(query.error as Error)?.message || 'Yuklanmadi'}
        </p>
      ) : tab === 'opened' ? (
        <OpenedTable rows={byUser} />
      ) : tab === 'never' ? (
        <NeverTable rows={neverOpened} />
      ) : (
        <HistoryTable rows={opens} />
      )}
    </div>
  );
}

function OpenedTable({ rows }: { rows: SovgaAdminUser[] }) {
  if (!rows.length) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Ochganlar topilmadi</p>;
  }
  return (
    <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-950">
      <table className="w-full min-w-[980px] text-sm">
        <thead>
          <tr className="bg-[#0b3a5c] text-left text-[11px] font-bold uppercase tracking-wide text-white">
            <th className="px-3 py-3">№</th>
            <th className="px-3 py-3">F.I.Sh.</th>
            <th className="px-3 py-3">Lavozim / bo‘lim</th>
            <th className="px-3 py-3 text-center">Necha marta</th>
            <th className="px-3 py-3">Oxirgi ochilish</th>
            <th className="px-3 py-3">Oxirgi tilak</th>
            <th className="px-3 py-3">Oxirgi promo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.userId} className="border-b border-slate-100 dark:border-white/5">
              <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{i + 1}</td>
              <td className="px-3 py-2.5">
                <p className="font-semibold text-foreground">{formatPersonName(r.fullName)}</p>
                <p className="text-[11px] text-muted-foreground">{r.login}</p>
              </td>
              <td className="px-3 py-2.5 text-muted-foreground">
                <p>{userRoleLabel(r.role) || r.role}</p>
                <p className="text-[11px]">{r.departmentName || '—'}</p>
              </td>
              <td className="px-3 py-2.5 text-center">
                <span className="inline-flex min-w-[2rem] justify-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                  {r.openCount}
                </span>
              </td>
              <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{fmtWhen(r.lastOpenedAt)}</td>
              <td className="max-w-[16rem] px-3 py-2.5">
                <p className="line-clamp-2 text-foreground">{r.lastWish || '—'}</p>
              </td>
              <td className="px-3 py-2.5">
                <PromoCell brand={r.lastPromoBrand} title={r.lastPromoTitle} code={r.lastPromoCode} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NeverTable({
  rows,
}: {
  rows: Array<{
    userId: number;
    fullName: string;
    login: string;
    role: string;
    departmentName: string | null;
  }>;
}) {
  if (!rows.length) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Ochmaganlar yo‘q — hammasi ochgan</p>;
  }
  return (
    <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-950">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="bg-[#0b3a5c] text-left text-[11px] font-bold uppercase tracking-wide text-white">
            <th className="px-3 py-3">№</th>
            <th className="px-3 py-3">F.I.Sh.</th>
            <th className="px-3 py-3">Login</th>
            <th className="px-3 py-3">Lavozim</th>
            <th className="px-3 py-3">Bo‘lim</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.userId} className="border-b border-slate-100 dark:border-white/5">
              <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{i + 1}</td>
              <td className="px-3 py-2.5 font-semibold">{formatPersonName(r.fullName)}</td>
              <td className="px-3 py-2.5 text-muted-foreground">{r.login}</td>
              <td className="px-3 py-2.5 text-muted-foreground">{userRoleLabel(r.role) || r.role}</td>
              <td className="px-3 py-2.5 text-muted-foreground">{r.departmentName || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HistoryTable({ rows }: { rows: SovgaAdminOpen[] }) {
  if (!rows.length) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Ochilishlar yo‘q</p>;
  }
  return (
    <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-950">
      <table className="w-full min-w-[1100px] text-sm">
        <thead>
          <tr className="bg-[#0b3a5c] text-left text-[11px] font-bold uppercase tracking-wide text-white">
            <th className="px-3 py-3">№</th>
            <th className="px-3 py-3">F.I.Sh.</th>
            <th className="px-3 py-3">Qachon</th>
            <th className="px-3 py-3">Tilak</th>
            <th className="px-3 py-3">Promo / kod</th>
            <th className="px-3 py-3">Bo‘lim</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} className="border-b border-slate-100 dark:border-white/5">
              <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{i + 1}</td>
              <td className="px-3 py-2.5">
                <p className="font-semibold">{formatPersonName(r.fullName)}</p>
                <p className="text-[11px] text-muted-foreground">
                  {userRoleLabel(r.role) || r.role} · {r.login}
                </p>
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">
                {fmtWhen(r.openedAt)}
              </td>
              <td className="max-w-[18rem] px-3 py-2.5">
                <p className="line-clamp-3 text-foreground">{r.wish || '—'}</p>
              </td>
              <td className="px-3 py-2.5">
                <PromoCell brand={r.promoBrand} title={r.promoTitle} code={r.promoCode} />
                {r.promoBenefit ? (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{r.promoBenefit}</p>
                ) : null}
              </td>
              <td className="px-3 py-2.5 text-muted-foreground">{r.departmentName || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
