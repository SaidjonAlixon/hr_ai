import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type OnlineTaqdimotQuestion = {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
};

export type OnlineTaqdimotLesson = {
  id: number;
  number: number;
  title: string;
  description: string;
  youtubeId: string | null;
  driveFileId: string | null;
  slidesKind: string;
  slidesUrl: string;
  passScore: number;
  mandatory: boolean;
  questions: Array<{ id: string; text: string; options: string[] }>;
  hasTest: boolean;
  locked: boolean;
  state: {
    videoPercent: number;
    videoDone: boolean;
    slidesOpened: boolean;
    testAttempts: number;
    lastScore: number | null;
    bestScore: number | null;
    passed: boolean;
    testUnlocked: boolean;
    phase: string;
  };
};

export type OnlineTaqdimotPersonalReport = {
  fullName: string;
  roleLabel: string;
  branch: string;
  generatedAt: string;
  lessonsTotal: number;
  lessonsPassed: number;
  averageScore: number;
  lessons: Array<{
    number: number;
    title: string;
    passScore: number;
    videoPercent: number;
    videoDone: boolean;
    slidesOpened: boolean;
    testAttempts: number;
    bestScore: number | null;
    lastScore: number | null;
    passed: boolean;
    result: string;
    videoDoneAt: string | null;
    passedAt: string | null;
  }>;
};

export type OnlineTaqdimotMe = {
  preview: boolean;
  mandatory: boolean;
  lessons: OnlineTaqdimotLesson[];
  summary: { total: number; passed: number; percent: number };
  finish: {
    available: boolean;
    completed: boolean;
    completedAt: string | null;
    telegramSent: boolean;
    telegramError: string;
  };
  report: OnlineTaqdimotPersonalReport | null;
};

export type OnlineTaqdimotManageLesson = {
  id: number;
  position: number;
  title: string;
  description: string;
  youtubeUrl: string;
  youtubeId: string;
  slidesUrl: string;
  driveFileId: string;
  slidesKind: string;
  questions: OnlineTaqdimotQuestion[];
  passScore: number;
  published: boolean;
  mandatory: boolean;
  updatedAt: string;
};

export type OnlineTaqdimotManage = {
  lessons: OnlineTaqdimotManageLesson[];
  announces: Array<{
    id: number;
    mode: string;
    message: string;
    taqdimotId: number | null;
    targetCount: number;
    sentCount: number;
    failedCount: number;
    createdAt: string;
  }>;
};

export type OnlineTaqdimotStatsPerson = {
  userId: number;
  fullName: string;
  roleLabel: string;
  branch: string;
  entered: boolean;
  lessonsWatched: number;
  lessonsTotal: number;
  videoAvgPercent: number;
  testsAttempted: number;
  testsPassed: number;
  testsFailed: number;
  phase: string;
  lastSeen: string;
  finished: boolean;
  telegramSent: boolean;
};

export type OnlineTaqdimotStatsDetail = {
  userId: number;
  lessonId: number;
  fullName: string;
  roleLabel: string;
  branch: string;
  lessonTitle: string;
  passScore: number;
  phase: string;
  viewed: boolean;
  videoPercent: number;
  videoDone: string;
  slidesOpened: string;
  testAttempts: number;
  bestScore: string;
  testResult: string;
};

export type OnlineTaqdimotStats = {
  generatedAt: string;
  filterLabel: string;
  audience: number;
  entered: number;
  notEntered: number;
  videoDonePeople: number;
  passedPeople: number;
  finishedPeople: number;
  lessons: Array<{
    id: number;
    title: string;
    mandatory: boolean;
    videoWatchers: number;
    videoDone: number;
    slidesOpened: number;
    testTakers: number;
    passed: number;
    failed: number;
    notStarted: number;
  }>;
  people: OnlineTaqdimotStatsPerson[];
  details: OnlineTaqdimotStatsDetail[];
};

export type OnlineTaqdimotPreviewLesson = {
  id: number;
  title: string;
  description: string;
  youtubeId: string | null;
  driveFileId: string | null;
  slidesKind: string;
  slidesUrl: string;
  passScore: number;
  published: boolean;
  mandatory: boolean;
  questions: Array<{ id: string; text: string; options: string[] }>;
  hasTest: boolean;
};

export type OnlineTaqdimotReportFilter = {
  q?: string;
  view?: "all" | "seen" | "unseen";
  lessonId?: string;
  role?: string;
  branch?: string;
};

export type OnlineTaqdimotLessonInput = {
  title: string;
  description: string;
  youtubeUrl: string;
  slidesUrl: string;
  questions: OnlineTaqdimotQuestion[];
  passScore: number;
  published: boolean;
  mandatory: boolean;
};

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
  return res.json() as Promise<T>;
}

const ME_KEY = ["online-taqdimot", "me"] as const;
const MANAGE_KEY = ["online-taqdimot", "manage"] as const;
const STATS_KEY = ["online-taqdimot", "stats"] as const;

export function useOnlineTaqdimotMe(enabled: boolean) {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: () => apiFetch<OnlineTaqdimotMe>("/online-taqdimot/me"),
    enabled,
  });
}

export function useOpenOnlineTaqdimot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => apiFetch<OnlineTaqdimotMe>(`/online-taqdimot/me/${id}/open`, { method: "POST" }),
    onSuccess: (data) => qc.setQueryData(ME_KEY, data),
  });
}

export function useOnlineTaqdimotProgress() {
  return useMutation({
    mutationFn: ({ id, percent }: { id: number; percent: number }) =>
      apiFetch<{ ok: true; videoPercent: number }>(`/online-taqdimot/me/${id}/progress`, {
        method: "POST",
        body: JSON.stringify({ percent }),
      }),
  });
}

export function useOnlineTaqdimotSlides() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => apiFetch<OnlineTaqdimotMe>(`/online-taqdimot/me/${id}/slides`, { method: "POST" }),
    onSuccess: (data) => qc.setQueryData(ME_KEY, data),
  });
}

export function useCompleteOnlineTaqdimotVideo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<OnlineTaqdimotMe>(`/online-taqdimot/me/${id}/complete-video`, { method: "POST" }),
    onSuccess: (data) => qc.setQueryData(ME_KEY, data),
  });
}

export function useFinishOnlineTaqdimot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<OnlineTaqdimotMe & { telegramSent?: boolean; telegramError?: string }>("/online-taqdimot/me/finish", {
        method: "POST",
      }),
    onSuccess: (data) => {
      const { telegramSent: _sent, telegramError: _error, ...me } = data;
      qc.setQueryData(ME_KEY, me);
    },
  });
}

export function useSubmitOnlineTaqdimotTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answers }: { id: number; answers: Record<string, number> }) =>
      apiFetch<OnlineTaqdimotMe & { result: { score: number; correct: number; total: number; passed: boolean; passScore: number } }>(
        `/online-taqdimot/me/${id}/test`,
        { method: "POST", body: JSON.stringify({ answers }) },
      ),
    onSuccess: (data) => {
      const { result: _result, ...me } = data;
      qc.setQueryData(ME_KEY, me);
    },
  });
}

export function useOnlineTaqdimotManage(enabled: boolean) {
  return useQuery({
    queryKey: MANAGE_KEY,
    queryFn: () => apiFetch<OnlineTaqdimotManage>("/online-taqdimot/manage"),
    enabled,
  });
}

export function useOnlineTaqdimotStats(enabled: boolean) {
  return useQuery({
    queryKey: STATS_KEY,
    queryFn: () => apiFetch<OnlineTaqdimotStats>("/online-taqdimot/manage/stats"),
    enabled,
  });
}

export function useOnlineTaqdimotPreview(id: number, enabled: boolean) {
  return useQuery({
    queryKey: ["online-taqdimot", "preview", id],
    queryFn: () => apiFetch<{ preview: true; counted: false; lesson: OnlineTaqdimotPreviewLesson }>(`/online-taqdimot/manage/${id}/preview`),
    enabled: enabled && id > 0,
  });
}

export function submitOnlineTaqdimotPreviewTest(id: number, answers: Record<string, number>) {
  return apiFetch<{ counted: false; result: { score: number; correct: number; total: number; passed: boolean; passScore: number } }>(
    `/online-taqdimot/manage/${id}/preview-test`,
    { method: "POST", body: JSON.stringify({ answers }) },
  );
}

function useManageMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MANAGE_KEY });
      void qc.invalidateQueries({ queryKey: STATS_KEY });
      void qc.invalidateQueries({ queryKey: ME_KEY });
    },
  });
}

export function useSaveOnlineTaqdimot() {
  return useManageMutation(({ id, ...input }: OnlineTaqdimotLessonInput & { id?: number | null }) =>
    apiFetch<{ lesson: OnlineTaqdimotManageLesson }>(id ? `/online-taqdimot/manage/${id}` : "/online-taqdimot/manage", {
      method: id ? "PATCH" : "POST",
      body: JSON.stringify(input),
    }),
  );
}

export function useDeleteOnlineTaqdimot() {
  return useManageMutation((id: number) => apiFetch<{ ok: true }>(`/online-taqdimot/manage/${id}`, { method: "DELETE" }));
}

export function useReorderOnlineTaqdimot() {
  return useManageMutation((ids: number[]) =>
    apiFetch<{ ok: true }>("/online-taqdimot/manage/reorder", { method: "POST", body: JSON.stringify({ ids }) }),
  );
}

export function useAnnounceOnlineTaqdimot() {
  return useManageMutation((input: { mode: "mandatory" | "optional"; message: string; taqdimotId?: number | null }) =>
    apiFetch<{
      ok: true;
      mode: string;
      targetCount: number;
      sentCount: number;
      failedCount: number;
      link: string;
      telegramConfigured: boolean;
    }>("/online-taqdimot/manage/announce", { method: "POST", body: JSON.stringify(input) }),
  );
}

export async function downloadOnlineTaqdimotReport(format: "xlsx" | "pdf", filter: OnlineTaqdimotReportFilter = {}) {
  const params = new URLSearchParams({ format });
  if (filter.q) params.set("q", filter.q);
  if (filter.view && filter.view !== "all") params.set("view", filter.view);
  if (filter.lessonId) params.set("lessonId", filter.lessonId);
  if (filter.role) params.set("role", filter.role);
  if (filter.branch) params.set("branch", filter.branch);
  const res = await fetch(`/api/online-taqdimot/manage/stats/export?${params.toString()}`, { credentials: "include" });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || "Hisobot yuklab olinmadi");
  }
  const blob = await res.blob();
  const { deliverFile } = await import("./tg-download");
  const stamp = new Date().toISOString().slice(0, 10);
  await deliverFile(blob, `online-taqdimot-${stamp}.${format}`);
}

export function previewYoutubeId(raw: string) {
  const s = raw.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return u.pathname.split("/").filter(Boolean)[0] || null;
    const v = u.searchParams.get("v");
    if (v) return v;
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] === "embed" || parts[0] === "shorts") return parts[1] || null;
  } catch {
    return null;
  }
  return null;
}

export function previewDriveId(raw: string) {
  const s = raw.trim();
  const m = s.match(/\/(?:file|document|presentation|spreadsheets)\/d\/([a-zA-Z0-9_-]{20,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  return m?.[1] || (/^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : null);
}
