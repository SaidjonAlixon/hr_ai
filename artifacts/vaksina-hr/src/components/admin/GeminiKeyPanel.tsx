import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type AiFeatureFlags = {
  faceIdAiEnabled: boolean;
  davomatAiEnabled: boolean;
  platformChatEnabled: boolean;
  telegramChatEnabled: boolean;
};

type GeminiCheckResult = {
  ok: boolean;
  status: "ok" | "invalid_key" | "quota" | "network" | "missing" | "error";
  message: string;
  latencyMs: number;
  model: string;
  modelsCount?: number;
  checkedAt: string;
};

type GeminiSettingsPublic = {
  configured: boolean;
  source: "db" | "env" | "none";
  maskedKey: string | null;
  model: string;
  updatedBy: string | null;
  updatedAt: string | null;
  lastCheck: GeminiCheckResult | null;
  features?: AiFeatureFlags;
};

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `Xato (${res.status})`);
  return body as T;
}

const MODEL_PRESETS = [
  "gemini-flash-latest",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

function fmtTime(iso?: string | null) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("uz-UZ", {
      timeZone: "Asia/Tashkent",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function GeminiKeyPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [modelInput, setModelInput] = useState("");
  const [showKey, setShowKey] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ["admin", "gemini"],
    queryFn: () => apiJson<GeminiSettingsPublic>("/admin/gemini"),
    staleTime: 30_000,
  });

  const testMut = useMutation({
    mutationFn: (overrideKey?: string) =>
      apiJson<{ check: GeminiCheckResult }>("/admin/gemini/test", {
        method: "POST",
        body: JSON.stringify({
          ...(overrideKey ? { apiKey: overrideKey } : {}),
          ...(modelInput.trim() ? { model: modelInput.trim() } : {}),
        }),
      }),
    onSuccess: ({ check }) => {
      void qc.invalidateQueries({ queryKey: ["admin", "gemini"] });
      toast({
        title: check.ok ? "Gemini kalit ishlayapti" : "Gemini kalitda muammo",
        description: `${check.message}${check.latencyMs ? ` (${check.latencyMs} ms)` : ""}`,
        variant: check.ok ? "default" : "destructive",
      });
    },
    onError: (err) => {
      toast({
        title: "Tekshirish xatosi",
        description: (err as Error).message,
        variant: "destructive",
      });
    },
  });

  const saveMut = useMutation({
    mutationFn: () =>
      apiJson<{ settings: GeminiSettingsPublic; check: GeminiCheckResult }>("/admin/gemini", {
        method: "PUT",
        body: JSON.stringify({
          ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
          ...(modelInput.trim() ? { model: modelInput.trim() } : {}),
        }),
      }),
    onSuccess: ({ check }) => {
      setApiKeyInput("");
      void qc.invalidateQueries({ queryKey: ["admin", "gemini"] });
      toast({
        title: check.ok ? "Gemini kalit saqlandi va faol" : "Saqlandi, lekin tekshiruvda xato",
        description: check.message,
        variant: check.ok ? "default" : "destructive",
      });
    },
    onError: (err) => {
      toast({
        title: "Saqlanmadi",
        description: (err as Error).message,
        variant: "destructive",
      });
    },
  });

  const data = settingsQuery.data;
  const check = testMut.data?.check ?? data?.lastCheck ?? null;
  const toggleFeatureMut = useMutation({
    mutationFn: (patch: Partial<AiFeatureFlags>) =>
      apiJson<{ settings: GeminiSettingsPublic }>("/admin/gemini/features", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (res) => {
      qc.setQueryData(["admin-gemini-settings"], res.settings);
      toast({ title: "AI xizmat holati yangilandi" });
    },
    onError: (e) => {
      toast({ title: "Saqlanmadi", description: (e as Error).message, variant: "destructive" });
    },
  });

  const features: AiFeatureFlags = data?.features ?? {
    faceIdAiEnabled: true,
    davomatAiEnabled: true,
    platformChatEnabled: true,
    telegramChatEnabled: true,
  };

  const featureItems: { key: keyof AiFeatureFlags; title: string; desc: string }[] = [
    {
      key: "faceIdAiEnabled",
      title: "Face ID AI tekshiruvi",
      desc: "Yuzni tanish va anti-spoof tekshiruvida Gemini AI",
    },
    {
      key: "davomatAiEnabled",
      title: "Davomat AI tahlili",
      desc: "Davomat yopilishi va izohlar bo‘yicha AI tahlil",
    },
    {
      key: "platformChatEnabled",
      title: "Platforma AI chat-boti",
      desc: "Platforma ichidagi Yordamchi AI chat-bot",
    },
    {
      key: "telegramChatEnabled",
      title: "Telegram AI chat-boti",
      desc: "Telegram bot va guruhlardagi AI yordamchi",
    },
  ];

  const activeModel = modelInput || data?.model || "gemini-flash-latest";

  return (
    <Card className="overflow-hidden border-indigo-200/70 bg-gradient-to-br from-white via-indigo-50/30 to-sky-50/30 shadow-sm dark:border-indigo-500/20 dark:from-slate-950 dark:via-indigo-950/20 dark:to-slate-900">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-900/20">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <div>
              <CardTitle className="text-base font-bold">Gemini AI API Kaliti</CardTitle>
              <p className="text-xs text-muted-foreground">
                Face ID AI tasdiq, Davomat izoh va Yordamchi AI uchun yagona kalit
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {check ? (
              <Badge
                className={cn(
                  "gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                  check.ok
                    ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:text-emerald-200"
                    : "bg-rose-100 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/70 dark:text-rose-200",
                )}
              >
                {check.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                {check.ok ? "Faol" : check.status === "quota" ? "Limit tugagan" : "Xato"}
                {check.latencyMs ? ` · ${check.latencyMs}ms` : ""}
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-1 rounded-full px-2.5 py-1 text-xs">
                <Activity className="h-3.5 w-3.5" />
                {data?.configured ? "Tekshirilmagan" : "Kiritilmagan"}
              </Badge>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 rounded-xl"
              disabled={testMut.isPending || !data?.configured}
              onClick={() => testMut.mutate(undefined)}
            >
              {testMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Tekshirish
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/70 bg-white/80 p-3 text-xs sm:grid-cols-3 dark:border-white/10 dark:bg-slate-900/60">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Joriy kalit</p>
            <p className="mt-0.5 font-mono font-semibold text-foreground">
              {data?.maskedKey || "Kiritilmagan"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Manba: {data?.source === "db" ? "Admin panel (DB)" : data?.source === "env" ? "Server (.env)" : "Yo‘q"}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Faol model</p>
            <p className="mt-0.5 font-mono font-semibold text-foreground">{data?.model || "gemini-flash-latest"}</p>
            {data?.updatedBy ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Yangilagan: {data.updatedBy} · {fmtTime(data.updatedAt)}
              </p>
            ) : null}
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Oxirgi tekshiruv</p>
            <p className={cn("mt-0.5 font-medium", check?.ok ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>
              {check ? check.message : "Hali tekshirilmagan"}
            </p>
            {check?.checkedAt ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">{fmtTime(check.checkedAt)}</p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type={showKey ? "text" : "password"}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Yangi Gemini API kalitini kiriting (AQ.… / AIza…)"
              className="h-10 rounded-xl pl-9 pr-10 font-mono text-xs"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label={showKey ? "Yashirish" : "Ko‘rsatish"}
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <div className="sm:col-span-3">
            <select
              value={activeModel}
              onChange={(e) => setModelInput(e.target.value)}
              className="h-10 w-full rounded-xl border border-input bg-background px-3 text-xs font-medium"
            >
              {MODEL_PRESETS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2 sm:col-span-3">
            <Button
              type="button"
              className="h-10 flex-1 gap-1.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
              disabled={saveMut.isPending || (!apiKeyInput.trim() && !modelInput.trim())}
              onClick={() => saveMut.mutate()}
            >
              {saveMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Saqlash
            </Button>
          </div>
        </div>

        <div className="border-t border-border/60 pt-4">
          <p className="mb-2.5 text-xs font-semibold text-foreground">
            AI xizmatlarini alohida yoqish / o‘chirish
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {featureItems.map((item) => {
              const enabled = features[item.key];
              return (
                <div
                  key={item.key}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
                    enabled
                      ? "border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                      : "border-border/70 bg-muted/30",
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-foreground">{item.title}</span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "px-1.5 py-0 text-[10px]",
                          enabled
                            ? "border-emerald-300 text-emerald-700 dark:text-emerald-300"
                            : "text-muted-foreground",
                        )}
                      >
                        {enabled ? "Yoqilgan" : "O‘chiq"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch
                    checked={enabled}
                    disabled={toggleFeatureMut.isPending}
                    onCheckedChange={(checked) => toggleFeatureMut.mutate({ [item.key]: checked })}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
