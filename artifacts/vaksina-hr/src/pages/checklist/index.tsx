import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardCheck,
  CalendarDays,
  Store,
  User,
  RotateCcw,
  Check,
  X,
  Save,
  FolderOpen,
  TrendingUp,
  History,
  Trash2,
  Info,
  MapPin,
  Navigation,
  Crosshair,
  Search,
  ChevronDown,
  Clock3,
  ScanFace,
  ShieldCheck,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { hasFullPlatformAccess } from "@/lib/roles";
import { cn } from "@/lib/utils";
import {
  createEmptyAuditTemplate,
  scoreFromCategories,
  useAuditBranches,
  useBranchAudits,
  useCreateBranchAudit,
  useDeleteBranchAudit,
  useMyCoordinatorVisit,
  finishCoordinatorVisit,
  confirmCoordinatorPresence,
  requestPresenceUnlock,
  AUDIT_GEOFENCE_METERS,
  AUDIT_GPS_ACCURACY_SLACK_CAP_M,
  haversineMeters,
  type AuditAnswer,
  type AuditCategory,
  type BranchAudit,
  type AuditBranchOption,
} from "@/lib/branch-audits-api";
import { facePunchDavomat } from "@/lib/davomat-api";
import { FaceScanDialog } from "@/components/FaceScanDialog";
import { isFaceIdSupported, preloadFaceModels } from "@/lib/face-id";
import { useQueryClient } from "@tanstack/react-query";
import { FinishVisitDialog } from "./finish-visit-dialog";
import {
  gpsFromLocationField,
  displayBranchName,
} from "@/lib/pharmacy-staff-api";
import { useI18n } from "@/i18n/I18nProvider";
import { useLocation } from "wouter";

const MONTHS_KEYS = [
  "month.1",
  "month.2",
  "month.3",
  "month.4",
  "month.5",
  "month.6",
  "month.7",
  "month.8",
  "month.9",
  "month.10",
  "month.11",
  "month.12",
] as const;

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function scoreTone(pct: number) {
  if (pct >= 85) return "text-emerald-600";
  if (pct >= 70) return "text-amber-600";
  return "text-rose-600";
}

function scoreBar(pct: number) {
  if (pct >= 85) return "bg-emerald-500";
  if (pct >= 70) return "bg-amber-500";
  return "bg-rose-500";
}

function formatDistance(meters: number) {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${meters} m`;
}

function tf(
  t: (key: string, fallback?: string) => string,
  key: string,
  vars: Record<string, string | number>,
) {
  return Object.entries(vars).reduce(
    (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
    t(key),
  );
}

function visitLabelKey(n: number) {
  if (n === 1) return "checklist.visit1";
  if (n === 2) return "checklist.visit2";
  if (n === 3) return "checklist.visit3";
  return "checklist.visit4";
}

const MAX_VISITS_PER_MONTH = 4;

type PickerBranch = AuditBranchOption & { hasGps: boolean; label: string };

function normalizeAuditBranches(list: AuditBranchOption[]): PickerBranch[] {
  const counts = new Map<string, number>();
  const cleaned = list.map((b) => {
    const fromField = gpsFromLocationField(b.branchLocation);
    const loc = displayBranchName(b.branchLocation);
    const generic = !loc || loc === "Filial" || loc === b.managerName;
    const label = generic ? b.managerName : loc;
    const lat = b.latitude ?? fromField?.lat ?? null;
    const lng = b.longitude ?? fromField?.lng ?? null;
    counts.set(label, (counts.get(label) || 0) + 1);
    return {
      ...b,
      branchLocation: label,
      latitude: lat,
      longitude: lng,
      hasGps: lat != null && lng != null,
      label,
    };
  });
  return cleaned.sort((a, b) => {
    if (a.hasGps !== b.hasGps) return a.hasGps ? -1 : 1;
    return a.label.localeCompare(b.label, "uz");
  });
}

function BranchPicker({
  branches,
  value,
  onChange,
  disabled,
  visitedTodayIds,
}: {
  branches: PickerBranch[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  visitedTodayIds?: Set<string>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = branches.find((b) => String(b.id) === value) || null;
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return branches;
    return branches.filter(
      (b) =>
        b.label.toLowerCase().includes(s) ||
        b.managerName.toLowerCase().includes(s),
    );
  }, [branches, q]);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cn(
          "flex h-auto min-h-11 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm shadow-sm disabled:opacity-50",
          selected?.hasGps
            ? "border-emerald-300 bg-emerald-50"
            : selected
              ? "border-rose-300 bg-rose-50"
              : "border-input bg-background",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 font-semibold leading-snug",
            selected?.hasGps
              ? "text-emerald-800"
              : selected
                ? "text-rose-800"
                : "text-muted-foreground font-normal",
          )}
        >
          {selected ? selected.label : `— ${t("checklist.pickBranch")} —`}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-3 overflow-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>{t("checklist.pickBranch")}</DialogTitle>
          </DialogHeader>
          <p className="text-[11px] text-muted-foreground">
            <span className="font-semibold text-emerald-700">{t("checklist.gpsGreen")}</span> — {t("checklist.gpsHas")} ·{" "}
            <span className="font-semibold text-rose-700">{t("checklist.gpsRed")}</span> — {t("checklist.gpsNone")}
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("checklist.searchBranch")}
              className="h-11 pl-9"
              autoFocus
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("checklist.notFound")}</p>
            ) : (
              <ul className="divide-y">
                {filtered.map((b) => {
                  const active = String(b.id) === value;
                  const dups = branches.filter((x) => x.label === b.label).length > 1;
                  const doneToday = visitedTodayIds?.has(String(b.id));
                  return (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onChange(String(b.id));
                          setOpen(false);
                          setQ("");
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 px-3 py-3 text-left active:opacity-90",
                          doneToday
                            ? "bg-amber-50/90"
                            : b.hasGps
                              ? "bg-emerald-50/80"
                              : "bg-rose-50/80",
                          active && "ring-inset ring-2 ring-slate-900/10",
                        )}
                      >
                        <MapPin
                          className={cn(
                            "h-4 w-4 shrink-0",
                            doneToday
                              ? "text-amber-600"
                              : b.hasGps
                                ? "text-emerald-600"
                                : "text-rose-500",
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              "block text-sm font-semibold leading-snug",
                              doneToday
                                ? "text-amber-900"
                                : b.hasGps
                                  ? "text-emerald-800"
                                  : "text-rose-800",
                            )}
                          >
                            {b.label}
                          </span>
                          {doneToday ? (
                            <span className="mt-0.5 block text-[11px] font-medium text-amber-700">
                              {t("checklist.todayVisitedTitle")}
                            </span>
                          ) : dups ? (
                            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                              {b.managerName}
                            </span>
                          ) : null}
                        </span>
                        {active ? <Check className="h-4 w-4 shrink-0 text-foreground" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function ChecklistPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data: rawBranches = [], isLoading: branchesLoading } = useAuditBranches();
  const branches = useMemo(() => normalizeAuditBranches(rawBranches), [rawBranches]);
  const { data: history = [], isLoading: historyLoading } = useBranchAudits();
  const createAudit = useCreateBranchAudit();
  const deleteAudit = useDeleteBranchAudit();
  const isCoord = user?.role === "koordinator";
  const isAdmin = user?.role === "admin";
  const { data: myVisitData, refetch: refetchMyVisit } = useMyCoordinatorVisit(isCoord);
  const openVisit = myVisitData?.visit ?? null;
  const officeOpen =
    Boolean(openVisit) &&
    (openVisit?.isOffice === true ||
      openVisit?.visitKind === "office" ||
      Number(openVisit?.branchId) === 0);
  const qc = useQueryClient();
  const [keldimBusy, setKeldimBusy] = useState(false);
  const keldimBusyRef = useRef(false);
  keldimBusyRef.current = keldimBusy;
  const [faceOpen, setFaceOpen] = useState(false);
  const onFaceOpenChange = useCallback((o: boolean) => {
    if (!keldimBusyRef.current) setFaceOpen(o);
  }, []);
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const checklistFormRef = useRef<HTMLDivElement>(null);
  const checklistStartedAtRef = useRef<string | null>(null);

  const [managerId, setManagerId] = useState<string>("");
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [visitDate, setVisitDate] = useState(todayIso());
  const [generalNote, setGeneralNote] = useState("");
  const [categories, setCategories] = useState<AuditCategory[]>(() =>
    createEmptyAuditTemplate(),
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewing, setViewing] = useState<BranchAudit | null>(null);
  const [gps, setGps] = useState<{
    lat: number;
    lng: number;
    accuracy: number | null;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsWatching, setGpsWatching] = useState(false);
  const [gpsAsking, setGpsAsking] = useState(false);
  const watchRef = useRef<number | null>(null);
  const saveLockRef = useRef(false);

  const canWrite = user?.role === "koordinator" || hasFullPlatformAccess(user?.role);

  // Ochiq tashrif bo‘lsa — faqat shu filial
  useEffect(() => {
    if (!openVisit?.branchId || Number(openVisit.branchId) <= 0) return;
    if (openVisit.isOffice || openVisit.visitKind === "office") return;
    setManagerId(String(openVisit.branchId));
  }, [openVisit?.branchId, openVisit?.isOffice, openVisit?.visitKind]);

  // Sahifa fokusga kelganda tashrif holatini yangilash
  useEffect(() => {
    if (!isCoord) return;
    const onFocus = () => {
      void refetchMyVisit();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    void refetchMyVisit();
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [isCoord, refetchMyVisit]);

  const selectedBranch = useMemo(
    () => branches.find((b) => String(b.id) === managerId) || null,
    [branches, managerId],
  );

  const monthKey = visitDate.slice(0, 7);
  const monthLabel = useMemo(() => {
    const m = Number(visitDate.slice(5, 7));
    if (!m || m < 1 || m > 12) return t(MONTHS_KEYS[new Date().getMonth()]);
    return t(MONTHS_KEYS[m - 1]);
  }, [visitDate, t]);

  const visitsThisMonth = useMemo(() => {
    if (!managerId) return [] as BranchAudit[];
    return history.filter(
      (a) =>
        String(a.managerEmployeeId) === managerId &&
        String(a.visitDate || "").startsWith(monthKey),
    );
  }, [history, managerId, monthKey]);

  const doneVisits = visitsThisMonth.length;
  const monthFull = doneVisits >= MAX_VISITS_PER_MONTH;
  const nextVisitNum = doneVisits + 1;
  const visitName =
    nextVisitNum > MAX_VISITS_PER_MONTH
      ? `${nextVisitNum}-tashrif (qo‘shimcha)`
      : `${nextVisitNum}-tashrif`;

  const visitedToday = useMemo(() => {
    if (!managerId || !visitDate) return false;
    return history.some(
      (a) =>
        String(a.managerEmployeeId) === managerId &&
        String(a.visitDate || "") === visitDate,
    );
  }, [history, managerId, visitDate]);

  const visitedTodayIds = useMemo(() => {
    const day = visitDate || todayIso();
    return new Set(
      history
        .filter((a) => String(a.visitDate || "") === day)
        .map((a) => String(a.managerEmployeeId)),
    );
  }, [history, visitDate]);

  useEffect(() => {
    setGpsError(null);
  }, [managerId]);

  const branchHasCoords =
    selectedBranch?.latitude != null && selectedBranch?.longitude != null;

  const distanceMeters =
    gps && branchHasCoords
      ? haversineMeters(
          gps.lat,
          gps.lng,
          selectedBranch!.latitude!,
          selectedBranch!.longitude!,
        )
      : null;

  const gpsAccuracySlack =
    gps?.accuracy != null && Number.isFinite(gps.accuracy) && gps.accuracy > 0
      ? Math.min(gps.accuracy, AUDIT_GPS_ACCURACY_SLACK_CAP_M)
      : 0;
  const effectiveGeofenceMeters = AUDIT_GEOFENCE_METERS + gpsAccuracySlack;
  const withinGeofence =
    distanceMeters != null && distanceMeters <= effectiveGeofenceMeters;

  /** Joyda ochiq Keldim, cheklist hali yo‘q — limit to‘lsa ham saqlash mumkin */
  const openNeedsChecklist =
    isCoord &&
    openVisit != null &&
    String(openVisit.branchId) === managerId &&
    !openVisit.checklistAt;

  /**
   * Admin: istalgan joydan istalgan filialni cheklist qiladi (GPS/tashrif/limit shart emas).
   * Koordinator: ochiq «Keldim» bo‘lsa (joyda) — bino ichida GPS tebransa ham cheklist ochiq va saqlanadi.
   */
  const coordHasOpenHere =
    isCoord && openVisit != null && String(openVisit.branchId) === managerId;

  const canFillChecklist = isAdmin
    ? Boolean(selectedBranch)
    : (openNeedsChecklist || (!monthFull && !visitedToday)) &&
      (coordHasOpenHere ||
        (!isCoord &&
          (hasFullPlatformAccess(user?.role) || (Boolean(selectedBranch) && withinGeofence))));

  const goKeldim = async () => {
    if (!managerId) return;
    if (officeOpen) {
      toast({
        title: "Avval ofisdan Ketdim",
        description:
          "Asosiy ofisda ochiq «Keldim» bor. «Asosiy ofisda qolish» bo‘limida Ketdim qiling — keyin filialga o‘ting.",
        variant: "destructive",
      });
      setLocation("/davomat/ofisda");
      return;
    }
    if (!withinGeofence || !gps) {
      toast({
        title: "Yashil hudud kerak",
        description: `Filialga ${effectiveGeofenceMeters} m ichida kiring, keyin Face ID bilan Keldim qiling.`,
        variant: "destructive",
      });
      return;
    }
    if (!isFaceIdSupported()) {
      toast({
        title: "Face ID qo‘llab-quvvatlanmaydi",
        description: "Kamerasi bor brauzer/telefonda oching",
        variant: "destructive",
      });
      return;
    }
    preloadFaceModels();
    setFaceOpen(true);
  };

  const onKeldimFaceCaptured = async (
    descriptor: number[] | number[][],
    snapshot?: string,
    liveness?: { blinked?: boolean; poses?: string[]; motion?: number; score?: number },
  ) => {
    if (!managerId) {
      throw new Error("GPS va filial kerak");
    }
    setKeldimBusy(true);
    try {
      const live = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!navigator.geolocation) {
          reject(new Error("GPS yo‘q"));
          return;
        }
        navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error("GPS o‘chiq. Yashil hududda joylashuvni yoqing.")), {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 10_000,
        });
      });
      const age = Date.now() - live.timestamp;
      if (!Number.isFinite(live.timestamp) || age > 20_000) {
        throw new Error("Joylashuv eskirgan. Yashil hududda, GPS yoqilgan holda qayta urinib ko‘ring.");
      }
      const lat = live.coords.latitude;
      const lng = live.coords.longitude;
      const liveAccSlack =
        Number.isFinite(live.coords.accuracy) && live.coords.accuracy > 0
          ? Math.min(live.coords.accuracy, AUDIT_GPS_ACCURACY_SLACK_CAP_M)
          : 0;
      const liveLimit = AUDIT_GEOFENCE_METERS + liveAccSlack;
      if (
        selectedBranch?.latitude != null &&
        selectedBranch.longitude != null &&
        (haversineMeters(lat, lng, selectedBranch.latitude, selectedBranch.longitude) ?? 1e9) > liveLimit
      ) {
        throw new Error(`Yashil hududdan tashqaridasiz — ${liveLimit} m ichiga kiring`);
      }
      const list = (Array.isArray(descriptor[0]) ? descriptor : [descriptor]) as number[][];
      const vec = list[0]!;
      const result = await facePunchDavomat({
        descriptor: vec,
        latitude: lat,
        longitude: lng,
        accuracy: live.coords.accuracy ?? undefined,
        gpsCapturedAt: live.timestamp,
        action: "in",
        branchId: Number(managerId),
        snapshot,
        liveness,
      });
      setFaceOpen(false);
      await refetchMyVisit();
      void qc.invalidateQueries({ queryKey: ["branch-audits", "my-visit"] });
      toast({
        title: result.attendanceAlreadyMarked ? "Tashrif ochiq" : "Keldim — Face ID tasdiqlandi",
        description:
          result.checklistHint ||
          result.message ||
          "Endi cheklistni to‘ldiring. Har 1 soatda hududni tasdiqlang yoki ish tugasa Ketdim qiling.",
      });
      // Cheklist formasiga o‘tish
      window.setTimeout(() => {
        checklistFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 200);
    } catch (err) {
      // Face ID muvaffaqiyatsiz — faqat GPS bilan ochishga urinma (talab: Face majburiy)
      throw err;
    } finally {
      setKeldimBusy(false);
    }
  };

  const confirmPresence = async () => {
    if (!openVisit) return;
    if (openVisit.presenceBlocked) {
      toast({
        title: "Bloklangansiz",
        description: "Avval «Ruxsat olish» orqali adminga so‘rov yuboring.",
        variant: "destructive",
      });
      return;
    }
    setPresenceBusy(true);
    try {
      const pos = await readFreshGps();
      const dist =
        selectedBranch?.latitude != null && selectedBranch?.longitude != null
          ? haversineMeters(pos.lat, pos.lng, selectedBranch.latitude, selectedBranch.longitude)
          : null;
      const presenceLimit =
        AUDIT_GEOFENCE_METERS +
        (Number.isFinite(pos.accuracy) && pos.accuracy > 0
          ? Math.min(pos.accuracy, AUDIT_GPS_ACCURACY_SLACK_CAP_M)
          : 0);
      if (dist != null && dist > presenceLimit) {
        toast({
          title: "Yashil hududdan tashqarida",
          description: `Hozir ${dist} m uzoqdasiz. ${presenceLimit} m ichida tasdiqlang.`,
          variant: "destructive",
        });
        return;
      }
      const res = await confirmCoordinatorPresence({
        latitude: pos.lat,
        longitude: pos.lng,
        accuracy: pos.accuracy,
      });
      await refetchMyVisit();
      toast({
        title: "Hudud tasdiqlandi",
        description: res.message || "Ishingizni davom ettiring",
      });
    } catch (err) {
      toast({
        title: "Tasdiqlanmadi",
        description: (err as Error)?.message || "Yashil hududga kiring va qayta urinib ko‘ring",
        variant: "destructive",
      });
    } finally {
      setPresenceBusy(false);
    }
  };

  const requestUnlock = async () => {
    if (!openVisit?.presenceBlocked) return;
    setUnlockBusy(true);
    try {
      const res = await requestPresenceUnlock();
      await refetchMyVisit();
      toast({
        title: "So‘rov yuborildi",
        description: res.message || "Admin javobini kuting",
      });
    } catch (err) {
      toast({
        title: "Yuborilmadi",
        description: (err as Error)?.message || "Qayta urinib ko‘ring",
        variant: "destructive",
      });
    } finally {
      setUnlockBusy(false);
    }
  };

  const remainMeters =
    distanceMeters != null
      ? Math.max(0, distanceMeters - effectiveGeofenceMeters)
      : null;

  const applyGps = useCallback((pos: GeolocationPosition) => {
    setGps({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
    });
    setGpsError(null);
  }, []);

  const stopWatch = useCallback(() => {
    if (watchRef.current != null) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    setGpsWatching(false);
  }, []);

  const startWatch = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError("Brauzer GPS ni qo‘llab-quvvatlamaydi");
      return;
    }
    stopWatch();
    setGpsWatching(true);
    watchRef.current = navigator.geolocation.watchPosition(
      applyGps,
      (err) => {
        setGpsError(
          err.code === 1
            ? "Joylashuv ruxsati berilmadi — «Lokatsiyani yoqish» ni bosing"
            : "GPS olinmadi — ochiq joyda qayta urinib ko‘ring",
        );
        setGpsWatching(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 },
    );
  }, [applyGps, stopWatch]);

  const requestLiveGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError("Brauzer GPS ni qo‘llab-quvvatlamaydi");
      return;
    }
    setGpsAsking(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyGps(pos);
        setGpsAsking(false);
        startWatch();
      },
      (err) => {
        setGpsAsking(false);
        setGpsError(
          err.code === 1
            ? "Lokatsiyaga ruxsat berilmadi — brauzerda «Ruxsat» ni tanlang"
            : "GPS olinmadi — ochiq joyda qayta urinib ko‘ring",
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }, [applyGps, startWatch]);

  useEffect(() => {
    if (!selectedBranch || !branchHasCoords || !canWrite) {
      stopWatch();
      return;
    }
    requestLiveGps();
    return () => stopWatch();
  }, [selectedBranch?.id, branchHasCoords, canWrite, requestLiveGps, stopWatch]);

  const live = useMemo(() => scoreFromCategories(categories), [categories]);

  function setAnswer(catId: string, itemId: string, answer: AuditAnswer) {
    if (!checklistStartedAtRef.current) checklistStartedAtRef.current = new Date().toISOString();
    setCategories((prev) =>
      prev.map((cat) =>
        cat.id !== catId
          ? cat
          : {
              ...cat,
              items: cat.items.map((it) =>
                it.id !== itemId
                  ? it
                  : {
                      ...it,
                      // Qayta bosilsa — tanlov bekor (null)
                      answer: it.answer === answer ? null : answer,
                      note: answer === "yes" ? null : it.note,
                    },
              ),
            },
      ),
    );
  }

  function setItemNote(catId: string, itemId: string, note: string) {
    setCategories((prev) =>
      prev.map((cat) =>
        cat.id !== catId
          ? cat
          : {
              ...cat,
              items: cat.items.map((it) =>
                it.id !== itemId ? it : { ...it, note },
              ),
            },
      ),
    );
  }

  function clearAnswers() {
    checklistStartedAtRef.current = null;
    setCategories(createEmptyAuditTemplate());
    setGeneralNote("");
  }

  function resetForm() {
    checklistStartedAtRef.current = null;
    setManagerId("");
    setVisitDate(todayIso());
    setGeneralNote("");
    setCategories(createEmptyAuditTemplate());
    setGps(null);
    setGpsError(null);
  }

  function pickBranch(id: string) {
    const day = visitDate || todayIso();
    // Ochiq tashrifdagi filial — qayta tanlash mumkin (Ketdim kutilyapti)
    if (openVisit && String(openVisit.branchId) === id) {
      setManagerId(id);
      return;
    }
    const alreadyToday = history.some(
      (a) => String(a.managerEmployeeId) === id && String(a.visitDate || "") === day,
    );
    if (alreadyToday) {
      toast({
        title: t("checklist.todayVisitedTitle"),
        description: t("checklist.todayVisitedHint"),
      });
      setManagerId("");
      return;
    }
    setManagerId(id);
  }

  async function handleFinishVisit(note: string) {
    if (!openVisit) return;
    if (!withinGeofence || !gps) {
      toast({
        title: "Yashil hudud kerak",
        description: `«Ketdim» faqat filial hududida (${AUDIT_GEOFENCE_METERS} m). GPS yoqing va yashil hududga kiring.`,
        variant: "destructive",
      });
      return;
    }
    setFinishing(true);
    try {
      const started = openVisit.checkInAt ? new Date(openVisit.checkInAt).getTime() : NaN;
      const result = await finishCoordinatorVisit({
        note,
        latitude: gps.lat,
        longitude: gps.lng,
        accuracy: gps.accuracy,
      });
      setFinishOpen(false);
      setManagerId("");
      clearAnswers();
      await qc.invalidateQueries({ queryKey: ["branch-audits", "my-visit"] });
      void refetchMyVisit();
      const elapsed =
        result.visit?.durationMinutes ??
        (Number.isFinite(started) ? Math.round((Date.now() - started) / 60_000) : null);
      const elapsedLabel =
        elapsed == null
          ? null
          : elapsed < 60
            ? `${elapsed} daqiqa`
            : `${Math.floor(elapsed / 60)} soat ${elapsed % 60} daq`;
      toast({
        title: "Filial yopildi",
        description:
          (elapsedLabel ? `Tashrif: ${elapsedLabel}. ` : "") +
          (result.message ||
            "Tashrif yakunlandi. Keyingi filialni tanlab Face ID bilan «Keldim» qilishingiz mumkin."),
      });
    } catch (err) {
      toast({
        title: "Yopilmadi",
        description: (err as Error)?.message || "Yashil hududda qayta urinib ko‘ring",
        variant: "destructive",
      });
    } finally {
      setFinishing(false);
    }
  }

  function readFreshGps(): Promise<{ lat: number; lng: number; accuracy: number | null }> {
    return new Promise((resolve, reject) => {
      // Mavjud GPS yangi bo‘lsa — qayta so‘ramaymiz (mobil qotishni oldini oladi)
      if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)) {
        resolve(gps);
        return;
      }
      if (!navigator.geolocation) {
        reject(new Error(t("checklist.needLoc")));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? null,
          };
          setGps(next);
          resolve(next);
        },
        () => reject(new Error(t("checklist.needLoc"))),
        { enableHighAccuracy: true, maximumAge: 60_000, timeout: 8000 },
      );
    });
  }

  async function handleSave() {
    if (saveLockRef.current || createAudit.isPending) return;
    if (!canWrite) {
      toast({ title: t("checklist.noPermission"), variant: "destructive" });
      return;
    }
    if (!managerId) {
      toast({ title: t("checklist.pickBranch"), variant: "destructive" });
      return;
    }
    if (!visitDate) {
      toast({ title: t("checklist.pickDate"), variant: "destructive" });
      return;
    }
    const unanswered = categories.flatMap((c) =>
      c.items.filter((it) => it.answer !== "yes" && it.answer !== "no"),
    );
    if (unanswered.length > 0) {
      const firstLabel = unanswered[0]?.label || "";
      toast({
        title: `Barcha savollarga Ha yoki Yo‘q belgilang (${live.answered}/${live.total})`,
        description: `Hali ${unanswered.length} ta talab belgilanmagan. Birinchisi: «${firstLabel}»`,
        variant: "destructive",
      });
      return;
    }
    if (!isAdmin && monthFull && !openNeedsChecklist) {
      toast({
        title: t("checklist.visitFull"),
        description:
          "Qo‘shimcha tashrif uchun avval Face ID bilan «Keldim» qiling — keyin cheklist ochiladi.",
        variant: "destructive",
      });
      return;
    }
    if (!isAdmin && visitedToday && !openNeedsChecklist) {
      if (
        isCoord &&
        openVisit &&
        String(openVisit.branchId) === managerId &&
        openVisit.checklistAt
      ) {
        toast({
          title: "Cheklist allaqachon saqlangan",
          description: "Endi qizil «Ketdim» tugmasini bosing.",
        });
        return;
      }
      toast({
        title: t("checklist.todayVisitedTitle"),
        description: t("checklist.todayVisitedHint"),
        variant: "destructive",
      });
      return;
    }
    if (live.answered === 0) {
      toast({
        title: t("checklist.pickAnswer"),
        description: t("checklist.checklistHint"),
        variant: "destructive",
      });
      return;
    }
    if (isCoord && (!openVisit || String(openVisit.branchId) !== managerId)) {
      toast({
        title: "Avval «Keldim» qiling",
        description: "Cheklist faqat ochiq tashrifda saqlanadi.",
        variant: "destructive",
      });
      return;
    }

    saveLockRef.current = true;
    let saveGps = gps;
    try {
      // Koordinator ochiq «Keldim»da — GPS ni eng yaxshi urinish bilan olamiz, bino ichida uzilsa ham saqlash to‘xtamaydi
      if (isCoord && !saveGps) {
        try {
          saveGps = await readFreshGps();
        } catch {
          saveGps = null;
        }
      }

      const saved = await createAudit.mutateAsync({
        managerEmployeeId: parseInt(managerId, 10),
        visitDate,
        visitName,
        monthLabel,
        generalNote: generalNote.trim() || null,
        categories,
        ...(saveGps
          ? {
              checkLatitude: saveGps.lat,
              checkLongitude: saveGps.lng,
              ...(saveGps.accuracy != null && Number.isFinite(saveGps.accuracy)
                ? { accuracy: saveGps.accuracy }
                : {}),
            }
          : {}),
        ...(checklistStartedAtRef.current ? { startedAt: checklistStartedAtRef.current } : {}),
      });

      // Koordinator: tashrif ochiq qoladi — faqat javoblarni tozalaymiz, Ketdim ochiladi
      if (isCoord && openVisit && String(openVisit.branchId) === managerId) {
        clearAnswers();
        await refetchMyVisit();
        void qc.invalidateQueries({ queryKey: ["branch-audits", "my-visit"] });
        const linkedMsg =
          saved && typeof saved === "object" && "message" in saved
            ? String((saved as { message?: string }).message || "")
            : "";
        toast({
          title: "Cheklist saqlandi",
          description:
            linkedMsg ||
            "Endi yashil hududda «Ketdim» qiling — aks holda boshqa filialga tashrif qila olmaysiz. Telegram/platformadan eslatma keladi.",
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      toast({
        title: t("checklist.savedOk"),
        description: t("checklist.todayVisitedAfterSave"),
      });
      resetForm();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e: any) {
      toast({
        title: t("checklist.saveFail"),
        description: e?.message || t("ui.error"),
        variant: "destructive",
      });
    } finally {
      saveLockRef.current = false;
    }
  }

  if (user?.role !== "koordinator" && !hasFullPlatformAccess(user?.role)) {
    return (
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
        <Info className="mx-auto h-10 w-10 text-muted-foreground" />
        <h2 className="mt-3 text-lg font-semibold">{t("checklist.coordOnly")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("checklist.coordOnlyHint")}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-28 sm:space-y-6 sm:pb-10">
      {officeOpen ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300/80 bg-amber-50 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-950/40 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-950 dark:text-amber-100">
              <Building2 className="h-4 w-4 shrink-0" />
              Asosiy ofisda ochiq «Keldim» bor
            </p>
            <p className="mt-1 text-xs text-amber-900/80 dark:text-amber-200/80">
              Filial cheklistiga o‘tish uchun avval ofisdan «Ketdim» qiling. Vaqt va tarix —
              «Asosiy ofisda qolish» bo‘limida.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            className="shrink-0"
            onClick={() => setLocation("/davomat/ofisda")}
          >
            Ofisda qolish
          </Button>
        </div>
      ) : null}
      {/* Hero */}
      <div className="hero-dark relative overflow-hidden rounded-2xl bg-[#0b1a2e] px-4 py-5 shadow-lg sm:px-6 sm:py-7">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-400/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 left-10 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-cyan-100 sm:px-3 sm:text-xs">
              <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t("checklist.subtitle")}</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight sm:text-3xl">
              {t("checklist.title")}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:mt-2 sm:max-w-xl sm:text-sm">
              {t("checklist.heroHint")}
            </p>
          </div>
          <Button
            variant="secondary"
            className="w-full shrink-0 bg-white/10 text-white hover:bg-white/20 sm:w-auto"
            onClick={() => setHistoryOpen(true)}
          >
            <History className="mr-1.5 h-4 w-4" />
            {t("checklist.history")} ({history.length})
          </Button>
        </div>
      </div>

      {/* Live score strip — 2x2 on mobile */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <ScoreCard
          icon={<TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          label={t("checklist.overallPct")}
          value={`${live.scorePercent}%`}
          valueClass={scoreTone(live.scorePercent)}
        />
        <ScoreCard
          icon={<Check className="h-3.5 w-3.5 text-emerald-600 sm:h-4 sm:w-4" />}
          label={t("ui.yes")}
          value={String(live.yes)}
        />
        <ScoreCard
          icon={<X className="h-3.5 w-3.5 text-rose-600 sm:h-4 sm:w-4" />}
          label={t("ui.no")}
          value={String(live.no)}
        />
        <ScoreCard
          icon={<ClipboardCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          label={t("checklist.answers")}
          value={`${live.answered}/${live.total}`}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="h-1.5 w-full bg-slate-100">
          <div
            className={cn("h-full transition-all duration-500", scoreBar(live.scorePercent))}
            style={{
              width: `${live.answered === 0 ? 0 : live.scorePercent}%`,
            }}
          />
        </div>

        {/* Meta form */}
        <div className="border-b bg-gradient-to-b from-slate-50/80 to-transparent px-3 py-5 sm:px-6 sm:py-6 dark:from-slate-900/40">
          <div className="mb-5 flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-md shadow-slate-900/20">
                <Store className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight sm:text-lg">{t("checklist.visitInfo")}</h2>
                <p className="text-[11px] text-muted-foreground sm:text-xs">
                  {t("checklist.monthQuota")} · {AUDIT_GEOFENCE_METERS} m
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 rounded-full"
              onClick={resetForm}
            >
              <RotateCcw className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">{t("checklist.reset")}</span>
            </Button>
          </div>

          {!branchesLoading && branches.length === 0 && (
            <p className="mb-4 rounded-2xl border border-dashed border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-800">
              {t("checklist.gatePick")}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("checklist.pickBranch")}
              </Label>
              <BranchPicker
                branches={branches}
                value={managerId}
                onChange={pickBranch}
                visitedTodayIds={visitedTodayIds}
                disabled={
                  branchesLoading ||
                  branches.length === 0 ||
                  (isCoord && Boolean(openVisit))
                }
              />
              {isCoord && !managerId ? (
                <p className="rounded-xl border border-sky-300 bg-sky-50 px-2.5 py-2 text-[11px] font-medium text-sky-900 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-200">
                  Avval filialni tanlang — keyin «Keldim» / «Ketdim» chiqadi.
                </p>
              ) : null}
              {isCoord && openVisit && managerId && String(openVisit.branchId) === managerId ? (
                <p className="rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200">
                  Filial Keldim bo‘yicha qulflangan. Boshqa filial uchun avval «Ketdim» qiling.
                </p>
              ) : null}
              {isCoord && openVisit && managerId && String(openVisit.branchId) !== managerId ? (
                <p className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                  {officeOpen
                    ? "Asosiy ofisda ochiq «Keldim» bor — avval «Asosiy ofisda qolish»da Ketdim qiling."
                    : `Ochiq tashrif boshqa filialda: «${openVisit.branchLabel || "Filial"}». Avval u yerda «Ketdim» qiling.`}
                </p>
              ) : null}
              {visitedToday ? (
                <p className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                  {t("checklist.todayVisitedHint")}
                </p>
              ) : null}
              <p className="text-[10px] text-muted-foreground">
                <span className="font-medium text-emerald-700">{t("checklist.gpsGreen")}</span> — {t("checklist.gpsHas")} ·{" "}
                <span className="font-medium text-rose-700">{t("checklist.gpsRed")}</span> — {t("checklist.gpsNone")}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("checklist.branchManager")}
              </Label>
              <div className="flex h-11 items-center gap-2 rounded-xl border bg-muted/60 px-3 text-sm">
                <User className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className={cn("truncate", !selectedBranch && "text-muted-foreground")}>
                  {selectedBranch?.managerName || t("checklist.autoFill")}
                </span>
              </div>
            </div>

            {isCoord && managerId ? (
              <div
                className={cn(
                  "sm:col-span-2 rounded-2xl border px-3 py-3 sm:px-4",
                  openVisit && String(openVisit.branchId) === managerId
                    ? openVisit.checklistAt
                      ? "border-rose-300/80 bg-rose-50/90 dark:border-rose-500/30 dark:bg-rose-950/40"
                      : "border-emerald-300/80 bg-emerald-50/90 dark:border-emerald-500/30 dark:bg-emerald-950/40"
                    : "border-amber-300/80 bg-amber-50/90 dark:border-amber-500/30 dark:bg-amber-950/40",
                )}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Clock3 className="h-4 w-4 shrink-0" />
                      {openVisit && String(openVisit.branchId) === managerId
                        ? openVisit.checklistAt
                          ? "Cheklist saqlandi — endi Ketdim (yashil hudud)"
                          : "Ochiq tashrif — cheklist yoki Ketdim"
                        : "Filial tanlandi — Face ID bilan Keldim"}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {openVisit && String(openVisit.branchId) === managerId
                        ? openVisit.checklistAt
                          ? `«${openVisit.branchLabel || selectedBranch?.location || "Filial"}». Ketdim qilmasangiz boshqa filialga o‘ta olmaysiz. Faqat yashil hududda (${AUDIT_GEOFENCE_METERS} m).`
                          : `«${openVisit.branchLabel || selectedBranch?.location || "Filial"}». Cheklistni saqlashingiz mumkin. Yoki izoh yozib «Ketdim» qiling — keyin boshqa filialga o‘tasiz. Har 1 soatda hududni tasdiqlang.`
                        : `«${selectedBranch?.location || selectedBranch?.managerName || "Filial"}». Yashil hududda Face ID (old kamera) bilan Keldim qiling — keyin cheklist ochiladi.`}
                    </p>
                    {openVisit && String(openVisit.branchId) === managerId ? (
                      <p className="mt-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                        Keldim:{" "}
                        {new Date(openVisit.checkInAt).toLocaleTimeString("uz-UZ", {
                          timeZone: "Asia/Tashkent",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {openVisit.checklistAt
                          ? ` · Cheklist: ${new Date(openVisit.checklistAt).toLocaleTimeString("uz-UZ", {
                              timeZone: "Asia/Tashkent",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}`
                          : " · Cheklist hali saqlanmagan"}
                        {openVisit.lastPresenceAt
                          ? ` · Hudud: ${new Date(openVisit.lastPresenceAt).toLocaleTimeString("uz-UZ", {
                              timeZone: "Asia/Tashkent",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}`
                          : null}
                      </p>
                    ) : null}
                  </div>
                  {openVisit && String(openVisit.branchId) === managerId ? (
                    <Button
                      type="button"
                      size="sm"
                      className="shrink-0 bg-rose-600 text-white hover:bg-rose-700"
                      disabled={!withinGeofence}
                      title={
                        withinGeofence
                          ? openVisit.checklistAt
                            ? "Ketdim"
                            : "Cheklist ixtiyoriy — izoh yozib Ketdim qilishingiz mumkin"
                          : `Faqat yashil hududda (${AUDIT_GEOFENCE_METERS} m)`
                      }
                      onClick={() => setFinishOpen(true)}
                    >
                      Ketdim
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      className="shrink-0 gap-1.5"
                      disabled={keldimBusy || !withinGeofence}
                      onClick={() => void goKeldim()}
                    >
                      <ScanFace className="h-4 w-4" />
                      {keldimBusy ? "Tekshirilmoqda…" : "Face ID · Keldim"}
                    </Button>
                  )}
                </div>

                {openVisit && String(openVisit.branchId) === managerId ? (
                  openVisit.presenceBlocked ? (
                    <div className="mt-3 space-y-2 rounded-xl border border-rose-400 bg-rose-50 px-3 py-3 dark:border-rose-600 dark:bg-rose-950/50">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-rose-900 dark:text-rose-100">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        Siz bugun hududda emas — cheklist bloklangan
                      </p>
                      <p className="text-[11px] leading-relaxed text-rose-900/80 dark:text-rose-200/80">
                        Sabab: 1 soat ichida hududingizni tasdiqlamadingiz. Cheklistni ochish uchun adminga ruxsat so‘rovi yuboring.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full gap-1.5 bg-rose-700 text-white hover:bg-rose-800 sm:w-auto"
                        disabled={unlockBusy || openVisit.unlockPending}
                        onClick={() => void requestUnlock()}
                      >
                        {unlockBusy
                          ? "Yuborilmoqda…"
                          : openVisit.unlockPending
                            ? "So‘rov kutilmoqda…"
                            : "Ruxsat olish"}
                      </Button>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "mt-3 flex flex-col gap-2 rounded-xl border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between",
                        openVisit.presenceOverdue
                          ? "border-amber-400 bg-amber-100/80 dark:border-amber-600 dark:bg-amber-950/50"
                          : "border-sky-200 bg-sky-50/90 dark:border-sky-800 dark:bg-sky-950/40",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          {openVisit.presenceOverdue
                            ? "1 soatlik muddat tugayapti — hozir tasdiqlang, aks holda blok"
                            : "Har 1 soatda hududni tasdiqlang"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Faqat yashil hududda. Tasdiqlab turing yoki ish tugasa «Ketdim» — vaqt yoziladi.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={openVisit.presenceOverdue ? "default" : "outline"}
                        className="shrink-0 gap-1.5"
                        disabled={presenceBusy || !withinGeofence}
                        onClick={() => void confirmPresence()}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {presenceBusy ? "…" : "Hududni tasdiqlash"}
                      </Button>
                    </div>
                  )
                ) : null}
              </div>
            ) : null}

            {selectedBranch ? (
              <div className="space-y-3 rounded-2xl border border-border/80 bg-card p-3 shadow-sm sm:col-span-2 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t("checklist.visitAuto")}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-foreground">
                      {tf(t, "checklist.visitProgress", { done: doneVisits })}
                    </p>
                  </div>
                  {!monthFull ? (
                    <Badge className="rounded-full bg-slate-900 px-3 py-1 text-white hover:bg-slate-900">
                      {tf(t, "checklist.visitNext", { name: t(visitLabelKey(nextVisitNum)) })}
                    </Badge>
                  ) : openNeedsChecklist ? (
                    <Badge className="rounded-full bg-sky-700 px-3 py-1 text-white hover:bg-sky-700">
                      Qo‘shimcha tashrif
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="rounded-full">
                      {t("checklist.visitFull")}
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((n) => {
                    const done = n <= doneVisits;
                    const next = !monthFull && n === nextVisitNum;
                    return (
                      <div
                        key={n}
                        className={cn(
                          "flex flex-col items-center rounded-xl border px-2 py-2.5 text-center transition",
                          done && "border-emerald-300 bg-emerald-50 text-emerald-900",
                          next && "border-slate-900 bg-slate-900 text-white shadow-md",
                          !done && !next && "border-dashed border-border bg-muted/40 text-muted-foreground",
                        )}
                      >
                        <span className="text-lg font-bold tabular-nums leading-none">{n}</span>
                        <span className="mt-1 text-[10px] font-medium opacity-80">
                          {done ? t("ui.yes") : next ? t("checklist.visitName") : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {selectedBranch && (
              <div className="space-y-2 sm:col-span-2">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("checklist.liveLoc")} · {AUDIT_GEOFENCE_METERS} m
                </Label>

                {!branchHasCoords ? (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900">
                    {t("checklist.gateNoGps")}
                  </div>
                ) : withinGeofence ? (
                  <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
                    <Check className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">{t("checklist.inZone")}</p>
                      <p className="mt-0.5 text-xs text-emerald-800/80">
                        {selectedBranch.branchLocation} ·{" "}
                        <strong className="tabular-nums">{formatDistance(distanceMeters!)}</strong>
                        {gps?.accuracy != null ? ` · ±${Math.round(gps.accuracy)} m` : ""}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-rose-300 bg-rose-50 px-3 py-3 text-sm text-rose-900">
                    <div className="flex items-start gap-2">
                      <Navigation className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">
                          {gps
                            ? t("checklist.notYet")
                            : gpsAsking || gpsWatching
                              ? t("checklist.gettingGps")
                              : t("checklist.needLocHint")}
                        </p>
                        {gpsError ? (
                          <p className="mt-1 text-xs text-rose-700">{gpsError}</p>
                        ) : distanceMeters != null ? (
                          <p className="mt-1 text-sm">
                            <strong className="text-base tabular-nums">
                              {formatDistance(distanceMeters)}
                            </strong>
                            {remainMeters != null && remainMeters > 0 ? (
                              <span className="ml-1 text-xs">
                                · {formatDistance(remainMeters)}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[11px] text-rose-700/80">
                          {tf(t, "checklist.gateGo", { m: AUDIT_GEOFENCE_METERS })}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 border-rose-300 bg-card text-rose-900"
                            onClick={requestLiveGps}
                            disabled={gpsAsking}
                          >
                            <Crosshair className="mr-1.5 h-3.5 w-3.5" />
                            {gpsAsking ? t("checklist.askingGps") : t("checklist.enableLoc")}
                          </Button>
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${selectedBranch.latitude},${selectedBranch.longitude}&travelmode=driving`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-300 bg-card px-2.5 text-xs font-semibold text-rose-900"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            {t("checklist.openMaps")}
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("checklist.visitDate")}
              </Label>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="date"
                  className="h-11 rounded-xl pl-9"
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("checklist.visitName")}
              </Label>
              <div className="flex h-11 items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-900/50">
                <span className="font-semibold text-foreground">
                  {managerId ? t(visitLabelKey(nextVisitNum)) : "—"}
                </span>
                <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  {t("checklist.visitAuto")}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("checklist.coordName")}
              </Label>
              <div className="flex h-11 items-center rounded-xl border bg-muted/60 px-3 text-sm font-medium">
                <span className="truncate">{user?.fullName || "—"}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("checklist.month")}
              </Label>
              <div className="flex h-11 items-center rounded-xl border bg-muted/60 px-3 text-sm font-medium">
                {monthLabel}
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("checklist.note")}
              </Label>
              <Textarea
                rows={2}
                value={generalNote}
                onChange={(e) => setGeneralNote(e.target.value)}
                placeholder={t("checklist.notePh")}
                className="min-h-[64px] rounded-xl text-base sm:text-sm"
                disabled={!canFillChecklist && user?.role === "koordinator"}
              />
            </div>
          </div>
        </div>

        {/* Checklist */}
        <div className="px-3 py-4 sm:px-6 sm:py-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-600 text-foreground dark:text-white sm:h-9 sm:w-9">
                <ClipboardCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold sm:text-base">{t("checklist.title")}</h2>
                <p className="text-[11px] text-muted-foreground sm:text-xs">
                  {t("checklist.checklistHint")}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10"
              onClick={clearAnswers}
              disabled={!canFillChecklist}
            >
              {t("checklist.reset")}
            </Button>
          </div>

          {isAdmin && selectedBranch ? (
            <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              Admin rejimi — istalgan joydan istalgan filialni GPS va tashrifsiz cheklist qilib saqlashingiz mumkin.
            </div>
          ) : null}
          {openNeedsChecklist && (monthFull || visitedToday) ? (
            <div className="mb-4 rounded-2xl border border-sky-200 bg-sky-50 px-3 py-3 text-sm text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
              Siz filialdasiz (ochiq «Keldim»). Limit to‘lgan bo‘lsa ham{" "}
              <span className="font-semibold">qo‘shimcha cheklist</span> saqlashingiz mumkin — keyin
              «Ketdim» qiling.
            </div>
          ) : null}
          {!canFillChecklist && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              {monthFull && !openNeedsChecklist
                ? `${t("checklist.visitFull")} Qo‘shimcha uchun Face ID «Keldim» qiling.`
                : !selectedBranch
                  ? t("checklist.gatePick")
                  : isCoord && (!openVisit || String(openVisit.branchId) !== managerId)
                    ? "Avval shu filialda Face ID bilan «Keldim» qiling — keyin cheklist ochiladi."
                    : !branchHasCoords
                      ? t("checklist.gateNoGps")
                      : gpsError
                        ? t("checklist.gateNeedPerm")
                        : distanceMeters != null
                          ? tf(t, "checklist.gateFar", {
                              dist: formatDistance(distanceMeters),
                              m: effectiveGeofenceMeters,
                            })
                          : tf(t, "checklist.gateGo", { m: effectiveGeofenceMeters })}
            </div>
          )}

          <div
            ref={checklistFormRef}
            className={cn(
              !canFillChecklist && "pointer-events-none select-none opacity-45",
            )}
          >
          <Accordion
            type="multiple"
            defaultValue={categories.map((c) => c.id)}
            className="space-y-2.5 sm:space-y-3"
          >
            {categories.map((cat) => {
              const catScore = scoreFromCategories([cat]);
              return (
                <AccordionItem
                  key={cat.id}
                  value={cat.id}
                  className="overflow-hidden rounded-xl border bg-muted/50 px-0"
                >
                  <AccordionTrigger className="px-3 py-3 hover:no-underline sm:px-4">
                    <div className="flex w-full items-center gap-2 pr-1 text-left sm:gap-3 sm:pr-2">
                      <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 text-sm font-semibold leading-snug text-foreground sm:text-base">
                        {cat.title}
                      </span>
                      <Badge
                        variant="secondary"
                        className={cn(
                          "shrink-0 font-semibold",
                          catScore.answered === 0
                            ? "bg-slate-200 text-muted-foreground"
                            : scoreTone(catScore.scorePercent),
                        )}
                      >
                        {catScore.answered === 0
                          ? `${cat.items.length}`
                          : `${catScore.scorePercent}%`}
                      </Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-2 pb-3 pt-0 sm:px-3">
                    <ul className="space-y-2">
                      {cat.items.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-xl border bg-card p-3 shadow-sm"
                        >
                          <p className="text-sm font-medium leading-snug text-foreground">
                            {item.label}
                          </p>
                          {item.hint ? (
                            <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                              {item.hint}
                            </p>
                          ) : null}
                          <div className="mt-3 grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setAnswer(cat.id, item.id, "yes")}
                              className={cn(
                                "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition-all active:scale-[0.98]",
                                item.answer === "yes"
                                  ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                                  : "border-border bg-card text-muted-foreground hover:border-emerald-300 hover:bg-emerald-50",
                              )}
                            >
                              <Check className="h-4 w-4" />
                              {t("ui.yes")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAnswer(cat.id, item.id, "no")}
                              className={cn(
                                "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition-all active:scale-[0.98]",
                                item.answer === "no"
                                  ? "border-rose-600 bg-rose-600 text-white shadow-sm"
                                  : "border-border bg-card text-muted-foreground hover:border-rose-300 hover:bg-rose-50",
                              )}
                            >
                              <X className="h-4 w-4" />
                              {t("ui.no")}
                            </button>
                          </div>
                          {item.answer === "no" && (
                            <Input
                              className="mt-2 h-11 text-base sm:text-sm"
                              placeholder="Kamchilik izohi (ixtiyoriy)…"
                              value={item.note || ""}
                              onChange={(e) =>
                                setItemNote(cat.id, item.id, e.target.value)
                              }
                            />
                          )}
                          {item.answer === null && (
                            <p className="mt-2 text-[11px] text-muted-foreground">
                              Hali tanlanmagan
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
          </div>
        </div>

        {/* Desktop footer */}
        <div className="hidden border-t bg-muted/80 px-6 py-4 sm:flex sm:items-center sm:justify-between">
          <div className="text-sm text-muted-foreground">
            Joriy natija:{" "}
            <span className={cn("text-lg font-bold", scoreTone(live.scorePercent))}>
              {live.scorePercent}%
            </span>
            <span className="ml-2 text-xs text-muted-foreground">
              ({live.yes} {t("ui.yes")} · {live.no} {t("ui.no")} · {live.total - live.answered})
            </span>
          </div>
          <Button
            size="lg"
            onClick={() => void handleSave()}
            disabled={
              createAudit.isPending ||
              !canWrite ||
              !selectedBranch ||
              (!isAdmin && !openNeedsChecklist && (monthFull || visitedToday)) ||
              (isCoord && !canFillChecklist)
            }
            className="min-w-[160px] rounded-full"
          >
            <Save className="mr-1.5 h-4 w-4" />
            {createAudit.isPending ? t("checklist.saving") : t("checklist.save")}
          </Button>
        </div>
      </div>

      {/* Mobile sticky save bar — sits above the bottom navigation bar */}
      <div className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[60] rounded-2xl border border-border bg-background/95 px-3.5 py-2.5 shadow-xl backdrop-blur supports-[backdrop-filter]:bg-background/90 sm:hidden dark:border-slate-700/60 dark:bg-slate-950/95">
        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>
            <span className={cn("text-base font-bold", scoreTone(live.scorePercent))}>
              {live.scorePercent}%
            </span>
          </span>
          {user?.role === "koordinator" && selectedBranch ? (
            <span
              className={cn(
                "font-medium",
                canFillChecklist
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400",
              )}
            >
              {monthFull && !openNeedsChecklist
                ? t("checklist.visitFull")
                : canFillChecklist
                  ? openNeedsChecklist && monthFull
                    ? "Qo‘shimcha · hududda"
                    : t("checklist.inZoneShort")
                  : distanceMeters != null
                    ? formatDistance(distanceMeters)
                    : t("checklist.waitingGps")}
            </span>
          ) : (
            <span>
              {live.yes} {t("ui.yes")} · {live.no} {t("ui.no")}
            </span>
          )}
        </div>
        <Button
          size="lg"
          className="h-12 w-full rounded-full text-base"
          onClick={() => void handleSave()}
          disabled={
            createAudit.isPending ||
            !canWrite ||
            !selectedBranch ||
            (!isAdmin && !openNeedsChecklist && (monthFull || visitedToday)) ||
            (isCoord && !canFillChecklist)
          }
        >
          <Save className="mr-1.5 h-4 w-4" />
          {createAudit.isPending ? t("checklist.saving") : t("checklist.save")}
        </Button>
      </div>

      {/* History dialog */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[85vh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>{t("checklist.savedAudits")}</DialogTitle>
          </DialogHeader>
          {historyLoading ? (
            <p className="text-sm text-muted-foreground">{t("ui.loading")}</p>
          ) : history.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground sm:p-8">
              Hali saqlangan cheklist yo‘q
            </p>
          ) : (
            <ul className="space-y-2">
              {history.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {a.branchLocation || t("ui.branch")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {a.visitDate} · {a.visitName} · {a.managerName} ·{" "}
                      {a.monthLabel || "—"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      className={cn(
                        "font-bold",
                        a.scorePercent >= 85
                          ? "bg-emerald-100 text-emerald-700"
                          : a.scorePercent >= 70
                            ? "bg-amber-100 text-amber-700"
                            : "bg-rose-100 text-rose-700",
                      )}
                    >
                      {a.scorePercent}%
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setViewing(a)}
                    >
                      Ko‘rish
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-600"
                      onClick={() => {
                        void deleteAudit.mutateAsync(a.id).then(() => {
                          toast({ title: "O‘chirildi" });
                        });
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setHistoryOpen(false)}>
              Yopish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View saved */}
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[85vh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="pr-6 text-base leading-snug sm:text-lg">
              {viewing?.branchLocation} — {viewing?.scorePercent}%
            </DialogTitle>
          </DialogHeader>
          {viewing && (
            <div className="space-y-4 text-sm">
              <Progress value={viewing.scorePercent} className="h-2" />
              <p className="text-muted-foreground">
                {viewing.visitDate} · {viewing.visitName} · Mudir:{" "}
                {viewing.managerName}
              </p>
              {viewing.generalNote && (
                <p className="rounded-lg bg-muted p-3">{viewing.generalNote}</p>
              )}
              {viewing.categories?.map((cat) => (
                <div key={cat.id}>
                  <p className="mb-1 font-semibold">{cat.title}</p>
                  <ul className="space-y-1">
                    {cat.items.map((it) => (
                      <li
                        key={it.id}
                        className="flex items-start justify-between gap-2 rounded-md border px-2 py-1.5"
                      >
                        <span className="min-w-0 leading-snug">{it.label}</span>
                        <Badge
                          variant="secondary"
                          className={
                            it.answer === "yes"
                              ? "shrink-0 bg-emerald-100 text-emerald-700"
                              : it.answer === "no"
                                ? "shrink-0 bg-rose-100 text-rose-700"
                                : "shrink-0"
                          }
                        >
                          {it.answer === "yes"
                            ? "Ha"
                            : it.answer === "no"
                              ? "Yo‘q"
                              : "—"}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <FinishVisitDialog
        open={finishOpen}
        onOpenChange={setFinishOpen}
        branchLabel={
          openVisit?.branchLabel ||
          selectedBranch?.location ||
          selectedBranch?.managerName ||
          "Filial"
        }
        checkInAt={openVisit?.checkInAt}
        checklistAt={openVisit?.checklistAt}
        frozenAt={openVisit?.stayFrozenAt}
        submitting={finishing}
        withinGeofence={withinGeofence}
        geofenceMeters={AUDIT_GEOFENCE_METERS}
        onFinish={handleFinishVisit}
      />

      <FaceScanDialog
        open={faceOpen}
        onOpenChange={onFaceOpenChange}
        mode="login"
        title="Keldim — Face ID"
        description="Yuzingizni tasdiqlang. QR ishlamaydi. Tasdiqlangach cheklist ochiladi."
        onCaptured={onKeldimFaceCaptured}
      />
    </div>
  );
}

function ScoreCard({
  icon,
  label,
  value,
  valueClass,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5 shadow-sm sm:rounded-2xl sm:px-4 sm:py-3">
      <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:gap-2 sm:text-xs">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <p className={cn("mt-0.5 text-xl font-bold tabular-nums text-foreground sm:mt-1 sm:text-2xl", valueClass)}>
        {value}
      </p>
    </div>
  );
}
