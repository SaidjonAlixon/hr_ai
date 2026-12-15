import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type AuditAnswer = "yes" | "no" | null;

export type AuditChecklistItem = {
  id: string;
  label: string;
  /** Qisqa yo‘riqnoma — savol ostida ko‘rinadi */
  hint?: string | null;
  answer: AuditAnswer;
  note?: string | null;
};

export type AuditCategory = {
  id: string;
  title: string;
  items: AuditChecklistItem[];
};

export type BranchAudit = {
  id: number;
  managerEmployeeId: number;
  branchLocation: string | null;
  managerName: string | null;
  visitDate: string;
  visitName: string;
  monthLabel: string | null;
  coordinatorId: number;
  coordinatorName: string | null;
  generalNote: string | null;
  /** Ketdimda yozilgan: «bugun bu yerda nima qildingiz» — Cheklist holati uchun */
  checkoutNote?: string | null;
  visitCheckOutAt?: string | null;
  visitCheckInAt?: string | null;
  categories: AuditCategory[];
  scorePercent: number;
  answeredCount: number;
  yesCount: number;
  noCount: number;
  totalCount: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  checkLatitude?: number | null;
  checkLongitude?: number | null;
  distanceMeters?: number | null;
};

export type AuditBranchOption = {
  id: number;
  managerName: string;
  branchLocation: string;
  latitude: number | null;
  longitude: number | null;
};

export type BranchAuditInput = {
  managerEmployeeId: number;
  visitDate: string;
  visitName: string;
  monthLabel?: string | null;
  generalNote?: string | null;
  categories: AuditCategory[];
  checkLatitude?: number;
  checkLongitude?: number;
  /** GPS accuracy (m) — server geofence slack uchun */
  accuracy?: number;
  checkAccuracy?: number;
  /** Birinchi javob belgilangan vaqt (ISO) — cheklist davomiyligi uchun */
  startedAt?: string;
};

export const AUDIT_GEOFENCE_METERS = 200;
/** Coarse GPS uchun qo‘shimcha (accuracy dan, max) */
export const AUDIT_GPS_ACCURACY_SLACK_CAP_M = 200;

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });

  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message || `Xato ${res.status}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Standart filial audit shabloni — barcha javoblar boshida tanlanmagan */
export function createEmptyAuditTemplate(): AuditCategory[] {
  const mk = (
    id: string,
    label: string,
    hint?: string,
  ): AuditChecklistItem => ({
    id,
    label,
    hint: hint ?? null,
    answer: null,
    note: null,
  });

  return [
    {
      id: "tashqi",
      title: "Tashqi hududni tekshirish",
      items: [
        mk("t1", "Jaluzi (pardalar) ochilganligi"),
        mk("t2", "Eshik ochiq/yopiqligi tartibda ekanligi"),
        mk("t3", "Tashqi hudud tozalanganligi"),
        mk("t4", "Reklama peshtoqi (banner/lightbox) yoqilgan/ishlab turganligi"),
        mk("t5", "Kirish oldi toza, reklama materiallari joyida"),
      ],
    },
    {
      id: "ichki",
      title: "Ichki hududni tekshirish",
      items: [
        mk("i1", "Zal toza va tartibli"),
        mk("i2", "Vitrinalar toza, mahsulotlar tartibda joylashgan"),
        mk("i3", "Yoritish yetarli va ishlayotgan"),
        mk("i4", "Konditsioner / harorat normal"),
        mk("i5", "Savdo zonasi toza, axlat qutilari joyida"),
      ],
    },
    {
      id: "xodim",
      title: "Xodimlar va ko‘rinish",
      items: [
        mk("x1", "Xodimlar forma kiygan"),
        mk("x2", "Beyjik / ism yozuvi ko‘rinadi"),
        mk("x3", "Mijozlarga xushmuomalalik"),
        mk("x4", "Ish stoli / kassa zonasi tartibli"),
      ],
    },
    {
      id: "dori",
      title: "Dori va saqlash",
      items: [
        mk(
          "d1",
          "Muddati yaqin / srok o‘tgan dorilar alohida ajratilgan",
          "Vitrina va omborda muddati yaqinlashgan mahsulotlar alohida joyda bo‘lishi kerak.",
        ),
        mk("d2", "Sovuq zanjir (muzlatgich) harorati nazoratda"),
        mk("d3", "Retseptli dorilar tartibda saqlanadi"),
        mk("d4", "Ombor / javonlar tartibli va belgilangan"),
      ],
    },
    {
      id: "muddat_kassa",
      title: "Muddat, qaytarish va kassa nazorati",
      items: [
        mk(
          "n1",
          "Dorilar yaroqlilik muddati tekshirildi",
          "Javon va ombordagi dorilarning yaroqlilik muddati ko‘zdan kechirildi; yaqin muddatlilar belgilangan.",
        ),
        mk(
          "n2",
          "Srok o‘tgan dorilarning qaytarilishi ta’minlangan",
          "Srok o‘tgan mahsulotlar savdodan chiqarilgan, qaytarish (vozvrat) ro‘yxati / akti bor yoki topshirish jarayoni boshlangan.",
        ),
        mk(
          "n3",
          "Kunlik kassa hisoboti (atchyot) har kuni topshirilishi nazorat qilindi",
          "Oldingi kun(lar) kassa atchyoti o‘z vaqtida topshirilganligi tekshirildi; kechikish bo‘lsa izoh yozing.",
        ),
      ],
    },
    {
      id: "hujjat",
      title: "Hujjatlar va nazorat",
      items: [
        mk("h1", "Litsenziya / ruxsatnomalar joyida"),
        mk(
          "h2",
          "Kassa yozuvlari va kunlik hisobotlar tartibda yuritiladi",
          "Kassa daftari / elektron yozuvlar to‘liq; kunlik hisobotlar uzluksiz.",
        ),
        mk("h3", "Nazorat daftarlarida yozuvlar mavjud"),
        mk("h4", "Yong‘in xavfsizligi vositalari joyida"),
      ],
    },
  ];
}

export function scoreFromCategories(categories: AuditCategory[]) {
  const items = categories.flatMap((c) => c.items);
  const total = items.length;
  const yes = items.filter((i) => i.answer === "yes").length;
  const no = items.filter((i) => i.answer === "no").length;
  const answered = yes + no;
  const scorePercent = answered === 0 ? 0 : Math.round((yes / answered) * 100);
  return { total, yes, no, answered, scorePercent };
}

export function useAuditBranches(opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["branch-audits", "branches"],
    queryFn: () => apiFetch<AuditBranchOption[]>("/branch-audits/branches"),
    enabled: opts?.enabled !== false,
  });
}

export function useBranchAudits(managerId?: number | null) {
  const qs = managerId ? `?managerId=${managerId}` : "";
  return useQuery({
    queryKey: ["branch-audits", { managerId: managerId ?? null }],
    queryFn: () => apiFetch<BranchAudit[]>(`/branch-audits${qs}`),
  });
}

export type BranchAuditListParams = {
  managerId?: number | null;
  coordinatorId?: number | null;
  from?: string;
  to?: string;
  q?: string;
};

export function useBranchAuditsList(params: BranchAuditListParams, enabled = true) {
  const sp = new URLSearchParams();
  if (params.managerId) sp.set("managerId", String(params.managerId));
  if (params.coordinatorId) sp.set("coordinatorId", String(params.coordinatorId));
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (params.q) sp.set("q", params.q);
  const qs = sp.toString();
  return useQuery({
    queryKey: ["branch-audits", "list", params],
    queryFn: () => apiFetch<BranchAudit[]>(`/branch-audits${qs ? `?${qs}` : ""}`),
    enabled,
  });
}

export async function downloadBranchAuditsExcel(params: BranchAuditListParams) {
  const sp = new URLSearchParams();
  if (params.managerId) sp.set("managerId", String(params.managerId));
  if (params.coordinatorId) sp.set("coordinatorId", String(params.coordinatorId));
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (params.q) sp.set("q", params.q);
  const qs = sp.toString();
  const res = await fetch(`/api/branch-audits/export${qs ? `?${qs}` : ""}`, {
    credentials: "include",
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message || "Excel yuklanmadi");
  }
  const blob = await res.blob();
  const { deliverFile } = await import("./tg-download");
  await deliverFile(blob, `cheklist-holati-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export type CoverageBranch = {
  managerEmployeeId: number;
  managerName: string;
  branchLocation: string;
  filled: boolean;
  visitCount: number;
  lastVisitDate: string | null;
  lastScore: number | null;
  lastCoordinatorName: string | null;
};

export type CoordinatorCoverage = {
  employeeId: number;
  userId: number | null;
  name: string;
  dismissed: boolean;
  total: number;
  filled: number;
  missing: number;
  percent: number;
  branches: CoverageBranch[];
};

export type CoverageResponse = {
  totals: {
    coordinators: number;
    branches: number;
    filled: number;
    missing: number;
    unassigned: number;
  };
  coordinators: CoordinatorCoverage[];
  unassigned: CoverageBranch[];
};

export type RankingPeriod = "day" | "week" | "month";

export type CoordinatorRankRow = {
  coordinatorId: number;
  employeeId: number;
  name: string;
  rank: number;
  rating: number;
  visits: number;
  uniqueBranches: number;
  assignedBranches: number;
  coveredBranches: number;
  coveragePct: number;
  avgScore: number;
  gpsPct: number;
  excellentPct: number;
  yesCount: number;
  noCount: number;
  lastVisit: string | null;
};

export type CoordinatorRankingResponse = {
  period: RankingPeriod;
  from: string;
  to: string;
  maxVisits: number;
  rankings: CoordinatorRankRow[];
};

export function useCoordinatorRanking(period: RankingPeriod, enabled = true) {
  return useQuery({
    queryKey: ["branch-audits", "ranking", period],
    queryFn: () => apiFetch<CoordinatorRankingResponse>(`/branch-audits/ranking?period=${period}`),
    enabled,
  });
}

export type CoordinatorVisitSession = {
  id: number;
  coordinatorUserId: number;
  coordinatorEmployeeId: number | null;
  coordinatorName: string | null;
  branchId: number;
  branchLabel: string | null;
  visitKind?: "office" | "branch";
  isOffice?: boolean;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  checklistAuditId: number | null;
  checklistAt: string | null;
  /** Birinchi javob belgilangan vaqt — yangi cheklistlarda bor */
  checklistStartedAt?: string | null;
  checklistFillMinutes?: number | null;
  checklistFillLabel?: string;
  checkoutNote?: string | null;
  lastPresenceAt?: string | null;
  lastPresenceReminderAt?: string | null;
  presenceConfirmCount?: number;
  presenceBlockedAt?: string | null;
  presenceUnlockRequestAt?: string | null;
  presenceUnlockedAt?: string | null;
  presenceUnlockedById?: number | null;
  presenceDueAt?: string | null;
  presenceGraceEndsAt?: string | null;
  presenceOverdue?: boolean;
  presenceBlocked?: boolean;
  unlockPending?: boolean;
  presenceIntervalMinutes?: number;
  presenceGraceMinutes?: number;
  geofenceMeters?: number;
  status: string;
  durationMinutes: number | null;
  durationLabel: string;
  /** Hudud bloki sabab qolish vaqti to‘xtatilgan */
  stayFrozen?: boolean;
  stayFrozenAt?: string | null;
  checklistAfterCheckInMinutes: number | null;
  checklistAfterCheckInLabel: string;
  checklistToCheckoutMinutes?: number | null;
  checklistToCheckoutLabel?: string;
  phase?: VisitPhase;
  stillOpen: boolean;
};

export type VisitPhase =
  | "office_open"
  | "office_closed"
  | "unlock_requested"
  | "blocked"
  | "presence_due"
  | "need_checklist"
  | "need_checkout"
  | "closed_ok"
  | "closed_no_checklist"
  | "auto_closed";

export type VisitMonitorSummary = {
  total: number;
  openCount: number;
  withChecklist: number;
  noChecklist?: number;
  blockedCount?: number;
  unlockPendingCount?: number;
  frozenCount?: number;
  avgStayMinutes: number | null;
  avgStayLabel: string;
  avgChecklistLagMinutes?: number | null;
  avgChecklistLagLabel?: string;
  avgChecklistFillMinutes?: number | null;
  avgChecklistFillLabel?: string;
  avgAfterChecklistMinutes?: number | null;
  avgAfterChecklistLabel?: string;
  officeCount?: number;
  officeOpenCount?: number;
  officeTotalMinutes?: number;
  officeTotalLabel?: string;
  officeAvgMinutes?: number | null;
  officeAvgLabel?: string;
};

export function useMyCoordinatorVisit(enabled = true) {
  return useQuery({
    queryKey: ["branch-audits", "my-visit"],
    queryFn: () =>
      apiFetch<{ visit: CoordinatorVisitSession | null; message: string }>(
        `/branch-audits/my-visit`,
      ),
    enabled,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}

export type MyOfficeStaysResponse = {
  officeLabel: string;
  open: CoordinatorVisitSession | null;
  items: CoordinatorVisitSession[];
  summary: {
    total: number;
    openCount: number;
    closedCount: number;
    avgStayMinutes: number | null;
    avgStayLabel: string | null;
  };
};

export function useMyOfficeStays(opts?: { from?: string; to?: string; enabled?: boolean }) {
  const from = opts?.from;
  const to = opts?.to;
  return useQuery({
    queryKey: ["branch-audits", "my-office-stays", from, to],
    queryFn: () => {
      const q = new URLSearchParams();
      if (from) q.set("from", from);
      if (to) q.set("to", to);
      const suffix = q.toString() ? `?${q.toString()}` : "";
      return apiFetch<MyOfficeStaysResponse>(`/branch-audits/my-office-stays${suffix}`);
    },
    enabled: opts?.enabled !== false,
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}

export async function startCoordinatorVisit(payload: {
  branchId: number;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
}) {
  return apiFetch<{
    ok: boolean;
    visit: CoordinatorVisitSession;
    message: string;
  }>(`/branch-audits/my-visit/start`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function finishCoordinatorVisit(payload: {
  note: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
}) {
  return apiFetch<{
    ok: boolean;
    visit: CoordinatorVisitSession;
    message: string;
  }>(`/branch-audits/my-visit/finish`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function confirmCoordinatorPresence(payload: {
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
}) {
  return apiFetch<{
    ok: boolean;
    visit: CoordinatorVisitSession;
    message: string;
    distanceMeters?: number;
  }>(`/branch-audits/my-visit/confirm-presence`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function requestPresenceUnlock() {
  return apiFetch<{
    ok: boolean;
    visit: CoordinatorVisitSession;
    message: string;
  }>(`/branch-audits/my-visit/request-unlock`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function approvePresenceUnlock(visitId: number) {
  return apiFetch<{
    ok: boolean;
    visit: CoordinatorVisitSession;
    message: string;
  }>(`/branch-audits/visits/${visitId}/approve-unlock`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

/** Admin: ochiq tashrifni Ketdim bilan majburiy yopish */
export async function approveAllPresenceUnlocks() {
  return apiFetch<{ ok: boolean; approved: number; names: string[]; message: string }>(
    `/branch-audits/visits/approve-unlock-all`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function forceCheckoutVisit(visitId: number, note?: string) {
  return apiFetch<{
    ok: boolean;
    visit: CoordinatorVisitSession;
    message: string;
  }>(`/branch-audits/visits/${visitId}/force-checkout`, {
    method: "POST",
    body: JSON.stringify(note ? { note } : {}),
  });
}

export function useVisitMonitor(
  params: { from?: string; to?: string; coordinatorId?: string; branchId?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: ["branch-audits", "visit-monitor", params],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (params.from) sp.set("from", params.from);
      if (params.to) sp.set("to", params.to);
      if (params.coordinatorId && params.coordinatorId !== "all") {
        sp.set("coordinatorId", params.coordinatorId);
      }
      if (params.branchId && params.branchId !== "all") {
        sp.set("branchId", params.branchId);
      }
      const qs = sp.toString();
      return apiFetch<{
        items: CoordinatorVisitSession[];
        epoch?: string;
        summary: VisitMonitorSummary;
      }>(`/branch-audits/visit-monitor${qs ? `?${qs}` : ""}`);
    },
    enabled,
    refetchInterval: 60_000,
  });
}

export function useAuditCoverage(
  params: { from?: string; to?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: ["branch-audits", "coverage", params],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (params.from) sp.set("from", params.from);
      if (params.to) sp.set("to", params.to);
      const qs = sp.toString();
      return apiFetch<CoverageResponse>(`/branch-audits/coverage${qs ? `?${qs}` : ""}`);
    },
    enabled,
  });
}

export async function downloadCoverageExcel(params: { from?: string; to?: string }) {
  const sp = new URLSearchParams();
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  const qs = sp.toString();
  const res = await fetch(`/api/branch-audits/coverage/export${qs ? `?${qs}` : ""}`, {
    credentials: "include",
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message || "Excel yuklanmadi");
  }
  const blob = await res.blob();
  const { deliverFile } = await import("./tg-download");
  await deliverFile(blob, `cheklist-qamrov-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function useCreateBranchAudit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: BranchAuditInput) =>
      apiFetch<BranchAudit>("/branch-audits", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      // Faqat faol so‘rovlarni yangilash — to‘liq ro‘yxatni kutib UI qotmasin
      void qc.invalidateQueries({
        queryKey: ["branch-audits"],
        refetchType: "active",
      });
      void qc.invalidateQueries({
        queryKey: ["branch-audits", "my-visit"],
        refetchType: "active",
      });
    },
  });
}

export function useDeleteBranchAudit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<void>(`/branch-audits/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["branch-audits"] });
      qc.invalidateQueries({ queryKey: ["branch-audits", "visit-monitor"] });
    },
  });
}
