import { useDeferredValue, useMemo, useState } from "react";
import { Link } from "wouter";
import { KeyRound, ShieldOff, Search, Check, X, Eye, Upload, Download } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  useHujjatAccess,
  useHujjatPermissions,
  useCreateHujjatGrant,
  useRevokeHujjatGrant,
  formatHujjatDate,
} from "@/lib/hujjatlar-api";
import { userRoleLabel } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { CapPills, HujjatBack, HujjatEmpty, HujjatKicker, HujjatPanel, HujjatSearch, HujjatShell } from "./ui";

function grantStatusMeta(status: string) {
  if (status === "active") {
    return {
      label: "Faol",
      hint: "Ruxsat ishlayapti",
      className:
        "bg-emerald-500/15 text-emerald-800 ring-1 ring-emerald-500/30 dark:text-emerald-200",
    };
  }
  if (status === "revoked") {
    return {
      label: "Bekor qilingan",
      hint: "Ruxsat bekor qilingan",
      className: "bg-rose-500/15 text-rose-800 ring-1 ring-rose-500/30 dark:text-rose-200",
    };
  }
  if (status === "expired") {
    return {
      label: "Muddati tugagan",
      hint: "Ruxsat muddati tugagan",
      className: "bg-amber-500/15 text-amber-900 ring-1 ring-amber-500/30 dark:text-amber-200",
    };
  }
  return {
    label: "Noma’lum holat",
    hint: "Holat aniqlanmadi",
    className: "bg-muted text-muted-foreground ring-1 ring-border",
  };
}

const DAY_PRESETS = [
  { label: "1 kun", days: 1 },
  { label: "7 kun", days: 7 },
  { label: "30 kun", days: 30 },
  { label: "90 kun", days: 90 },
  { label: "Cheksiz", days: null as number | null },
];

function initials(name: string | null | undefined, login: string | null | undefined) {
  const src = (name || login || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0] + parts[1]![0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function StaffAvatar({
  userId,
  name,
  login,
  size = "md",
}: {
  userId: number;
  name?: string | null;
  login?: string | null;
  size?: "sm" | "md";
}) {
  const [broken, setBroken] = useState(false);
  const dim = size === "sm" ? "h-9 w-9 text-[11px]" : "h-11 w-11 text-xs";
  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-full bg-teal-600/15 ring-1 ring-teal-600/20 dark:bg-teal-400/15 dark:ring-teal-300/25",
        dim,
      )}
    >
      {!broken ? (
        <img
          src={`/api/staff/${userId}/avatar`}
          alt=""
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center font-bold text-teal-800 dark:text-teal-200">
          {initials(name, login)}
        </span>
      )}
    </div>
  );
}

export default function HujjatlarPermissionsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const accessQ = useHujjatAccess(!!user);
  const permQ = useHujjatPermissions(!!user && !!accessQ.data?.canManageGrants);
  const createM = useCreateHujjatGrant();
  const revokeM = useRevokeHujjatGrant();

  const [userId, setUserId] = useState<number | "">("");
  const [sectionId, setSectionId] = useState<number | "all">("all");
  const [folderId, setFolderId] = useState<number | "all">("all");
  const [canView, setCanView] = useState(true);
  const [canUpload, setCanUpload] = useState(false);
  const [canDownload, setCanDownload] = useState(false);
  const [days, setDays] = useState<number | null>(7);
  const [note, setNote] = useState("");
  const [userQ, setUserQ] = useState("");
  const deferredQ = useDeferredValue(userQ);
  const [grantQ, setGrantQ] = useState("");
  const [grantStatus, setGrantStatus] = useState<"all" | "active" | "revoked" | "expired">("all");

  const folders = useMemo(() => {
    if (sectionId === "all") return [];
    return permQ.data?.sections.find((s) => s.id === sectionId)?.folders ?? [];
  }, [permQ.data?.sections, sectionId]);

  const filteredUsers = useMemo(() => {
    const q = deferredQ.trim().toLowerCase();
    const list = permQ.data?.users ?? [];
    if (!q) return list.slice(0, 40);
    return list
      .filter((u) => {
        const roleLabel = userRoleLabel(u.role).toLowerCase();
        return (
          (u.fullName || "").toLowerCase().includes(q) ||
          (u.login || "").toLowerCase().includes(q) ||
          (u.role || "").toLowerCase().includes(q) ||
          roleLabel.includes(q)
        );
      })
      .slice(0, 40);
  }, [permQ.data?.users, deferredQ]);

  const selectedUser = useMemo(
    () => (permQ.data?.users ?? []).find((u) => u.id === userId) ?? null,
    [permQ.data?.users, userId],
  );

  const grants = permQ.data?.grants ?? [];
  const filteredGrants = useMemo(() => {
    const q = grantQ.trim().toLowerCase();
    return grants.filter((g) => {
      if (grantStatus !== "all" && g.status !== grantStatus) return false;
      if (!q) return true;
      return (
        (g.userName || "").toLowerCase().includes(q) ||
        (g.userLogin || "").toLowerCase().includes(q) ||
        (g.sectionTitle || "").toLowerCase().includes(q) ||
        (g.folderTitle || "").toLowerCase().includes(q) ||
        (userRoleLabel(g.userRole) || "").toLowerCase().includes(q) ||
        grantStatusMeta(g.status).label.toLowerCase().includes(q)
      );
    });
  }, [grants, grantQ, grantStatus]);

  if (accessQ.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Yuklanmoqda…
      </div>
    );
  }

  if (!accessQ.data?.canManageGrants) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">
          Ruxsat berish faqat direktor va bosh admin uchun.
        </p>
        <Button asChild className="mt-4" variant="outline">
          <Link href="/hujjatlar">Orqaga</Link>
        </Button>
      </div>
    );
  }

  async function submit() {
    if (!userId) {
      toast({ title: "Xodimni tanlang", variant: "destructive" });
      return;
    }
    if (!canView && !canUpload && !canDownload) {
      toast({ title: "Kamida bitta huquqni belgilang", variant: "destructive" });
      return;
    }
    try {
      await createM.mutateAsync({
        userId: Number(userId),
        sectionId: sectionId === "all" ? null : Number(sectionId),
        folderId: folderId === "all" ? null : Number(folderId),
        canView: canView || canUpload || canDownload,
        canUpload,
        canDownload,
        days,
        note: note.trim() || null,
      });
      toast({
        title: "Ruxsat berildi",
        description: selectedUser?.fullName || selectedUser?.login || undefined,
      });
      setNote("");
    } catch (err) {
      toast({
        title: "Xato",
        description: (err as Error).message,
        variant: "destructive",
      });
    }
  }

  const activeCount = grants.filter((g) => g.status === "active").length;

  return (
    <HujjatShell>
      <HujjatPanel className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <HujjatBack href="/hujjatlar" label="Arxiv" />
          <div>
            <HujjatKicker>
              <KeyRound className="h-3.5 w-3.5" />
              Ruxsat berish
            </HujjatKicker>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">Hujjatlar ruxsatlari</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Bo‘lim yoki papka bo‘yicha ko‘rish / yuklash / yuklab olish. Muddatli yoki cheksiz.
              Ruxsat olgan xodim hech narsani o‘chira olmaydi.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                {activeCount} faol
              </span>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                {grants.length} jami
              </span>
            </div>
          </div>
        </div>
      </HujjatPanel>

      <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold text-foreground">Yangi ruxsat</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3 sm:col-span-2">
            <label className="block text-sm text-muted-foreground">
              Xodim qidirish <span className="text-xs">(faqat ofis xodimlari)</span>
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                className="w-full rounded-xl border border-border bg-background py-2.5 pl-10 pr-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-teal-500/35"
                placeholder="Ism, familiya, login yoki lavozim…"
                value={userQ}
                onChange={(e) => setUserQ(e.target.value)}
              />
            </div>

            {selectedUser ? (
              <div className="flex items-center gap-3 rounded-2xl border border-teal-600/30 bg-teal-500/10 px-3 py-2.5 dark:border-teal-400/30">
                <StaffAvatar
                  userId={selectedUser.id}
                  name={selectedUser.fullName}
                  login={selectedUser.login}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-foreground">
                    {selectedUser.fullName || selectedUser.login || `user#${selectedUser.id}`}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {userRoleLabel(selectedUser.role) || selectedUser.role || "—"}
                    {selectedUser.login ? ` · @${selectedUser.login}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
                  onClick={() => setUserId("")}
                  aria-label="Tanlovni tozalash"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : null}

            <div className="max-h-64 overflow-y-auto rounded-2xl border border-border/70 bg-background/80 dark:bg-background/40">
              {permQ.isLoading ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">Xodimlar yuklanmoqda…</p>
              ) : filteredUsers.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  Mos xodim topilmadi
                </p>
              ) : (
                <ul className="divide-y divide-border/50">
                  {filteredUsers.map((u) => {
                    const active = userId === u.id;
                    return (
                      <li key={u.id}>
                        <button
                          type="button"
                          onClick={() => setUserId(u.id)}
                          className={cn(
                            "flex w-full items-center gap-3 px-3 py-2.5 text-left transition",
                            active ? "bg-teal-500/15" : "hover:bg-muted/60",
                          )}
                        >
                          <StaffAvatar userId={u.id} name={u.fullName} login={u.login} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {u.fullName || u.login || `user#${u.id}`}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {userRoleLabel(u.role) || u.role || "Lavozim yo‘q"}
                              {u.login ? ` · @${u.login}` : ""}
                            </p>
                          </div>
                          {active ? (
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-white">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <label className="space-y-1.5 text-sm">
            <span className="text-muted-foreground">Bo‘lim</span>
            <select
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              value={sectionId === "all" ? "all" : sectionId}
              onChange={(e) => {
                const v = e.target.value;
                setSectionId(v === "all" ? "all" : Number(v));
                setFolderId("all");
              }}
            >
              <option value="all">Barcha hujjatlar</option>
              {(permQ.data?.sections ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="text-muted-foreground">Papka</span>
            <select
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground disabled:opacity-50"
              value={folderId === "all" ? "all" : folderId}
              disabled={sectionId === "all"}
              onChange={(e) =>
                setFolderId(e.target.value === "all" ? "all" : Number(e.target.value))
              }
            >
              <option value="all">Bo‘limdagi barcha papkalar</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm text-muted-foreground">Huquqlar</p>
            <div className="flex flex-wrap gap-3">
              {(
                [
                  ["canView", canView, setCanView, "Ko‘rish", Eye],
                  ["canUpload", canUpload, setCanUpload, "Yuklash", Upload],
                  ["canDownload", canDownload, setCanDownload, "Yuklab olish", Download],
                ] as const
              ).map(([key, val, set, label, Icon]) => (
                <label
                  key={key}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition",
                    val
                      ? "border-teal-600/40 bg-teal-500/10 text-teal-900 dark:text-teal-100"
                      : "border-border bg-background text-foreground hover:border-teal-500/30",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={val}
                    onChange={(e) => {
                      const next = e.target.checked;
                      set(next);
                      if (key !== "canView" && next) setCanView(true);
                    }}
                    className="accent-teal-700"
                  />
                  <Icon className="h-4 w-4" />
                  {label}
                </label>
              ))}
            </div>
            <div className="pt-1">
              <CapPills
                caps={{ canView: true, canUpload, canDownload }}
                size="md"
              />
            </div>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm text-muted-foreground">Muddat</p>
            <div className="flex flex-wrap gap-2">
              {DAY_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setDays(p.days)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                    days === p.days
                      ? "border-orange-500 bg-orange-500 text-white shadow-sm"
                      : "border-border bg-background text-foreground hover:border-orange-400/50",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <label className="space-y-1.5 text-sm sm:col-span-2">
            <span className="text-muted-foreground">Izoh (ixtiyoriy)</span>
            <input
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Masalan: vaqtinchalik tekshiruv"
            />
          </label>
        </div>

        <div className="mt-5">
          <Button
            className="gap-2 bg-teal-700 text-white hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500"
            disabled={createM.isPending || !userId}
            onClick={() => void submit()}
          >
            <KeyRound className="h-4 w-4" />
            {createM.isPending ? "Saqlanmoqda…" : "Ruxsat berish"}
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <HujjatSearch
          value={grantQ}
          onChange={setGrantQ}
          placeholder="Ruxsatlar: xodim, bo‘lim yoki papka…"
        />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "Barchasi"],
              ["active", "Faol"],
              ["revoked", "Bekor qilingan"],
              ["expired", "Muddati tugagan"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setGrantStatus(id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition",
                grantStatus === id
                  ? "border-teal-600 bg-teal-700 text-white"
                  : "border-border bg-card text-foreground hover:border-teal-500/40",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="border-b border-border/50 px-4 py-3 text-sm font-semibold text-foreground">
          Berilgan ruxsatlar · {filteredGrants.length}
          {filteredGrants.length !== grants.length ? (
            <span className="font-normal text-muted-foreground"> / {grants.length}</span>
          ) : null}
        </div>
        {permQ.isLoading ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">Yuklanmoqda…</div>
        ) : filteredGrants.length === 0 ? (
          <HujjatEmpty
            title={grants.length === 0 ? "Hali ruxsat yo‘q" : "Mos ruxsat topilmadi"}
            hint={grants.length === 0 ? "Yuqoridan yangi ruxsat bering." : "Qidiruv yoki filtrni o‘zgartiring."}
          />
        ) : (
          <ul className="divide-y divide-border/40">
            {filteredGrants.map((g) => {
              const status = grantStatusMeta(g.status);
              return (
              <li
                key={g.id}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <StaffAvatar
                    userId={g.userId}
                    name={g.userName}
                    login={g.userLogin}
                    size="sm"
                  />
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-foreground">
                      {g.userName || g.userLogin || `user#${g.userId}`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {userRoleLabel(g.userRole) || g.userRole || "—"}
                      {g.userLogin ? ` · @${g.userLogin}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {g.folderTitle || g.sectionTitle || "Barcha hujjatlar"}
                    </p>
                    <CapPills
                      caps={{
                        canView: g.canView,
                        canUpload: g.canUpload,
                        canDownload: g.canDownload,
                      }}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {g.validUntil ? `${formatHujjatDate(g.validUntil)} gacha` : "Muddatsiz"}
                      {" · "}
                      bergan: {g.grantedByName || "—"} · {formatHujjatDate(g.grantedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full px-3 py-1 text-xs font-bold",
                      status.className,
                    )}
                    title={status.hint}
                  >
                    {status.label}
                  </span>
                  {g.status === "active" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-rose-600 dark:text-rose-400"
                      disabled={revokeM.isPending}
                      onClick={async () => {
                        if (!window.confirm("Bu ruxsat bekor qilinsinmi?")) return;
                        try {
                          await revokeM.mutateAsync(g.id);
                          toast({ title: "Ruxsat bekor qilindi" });
                        } catch (err) {
                          toast({
                            title: "Xato",
                            description: (err as Error).message,
                            variant: "destructive",
                          });
                        }
                      }}
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      Bekor qilish
                    </Button>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">{status.hint}</span>
                  )}
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </div>
    </HujjatShell>
  );
}
