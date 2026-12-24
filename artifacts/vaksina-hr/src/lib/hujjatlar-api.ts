import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type HujjatAccess = {
  visible: boolean;
  fullAccess: boolean;
  canManageGrants: boolean;
  canDelete: boolean;
  user: { id: number; fullName: string | null; role: string | null };
};

export type HujjatCaps = {
  canView: boolean;
  canUpload: boolean;
  canDownload: boolean;
  canDelete: boolean;
  canManageGrants?: boolean;
};

export type HujjatFolderCard = {
  id: number;
  slug: string;
  title: string;
  description: string;
  iconTone: string;
  position: number;
  parentFolderId?: number | null;
  childCount?: number;
  fileCount: number;
  /** Papkadagi barcha fayllar (arxiv bilan) hajmi, bayt */
  sizeBytes?: number;
};

/** Hajmni doim MB da: 0.35 MB, 4.82 MB, 128.4 MB */
export function formatHujjatMb(bytes: number | null | undefined): string {
  const mb = Math.max(0, Number(bytes) || 0) / (1024 * 1024);
  if (mb === 0) return "0 MB";
  if (mb < 0.01) return "0.01 MB";
  return `${mb < 100 ? mb.toFixed(2) : mb.toFixed(1)} MB`;
}

export type HujjatSection = {
  id: number;
  slug: string;
  title: string;
  description: string;
  position: number;
  folders: HujjatFolderCard[];
  rootFolders?: HujjatFolderCard[];
  caps: HujjatCaps;
};

export type HujjatFile = {
  id: number;
  originalName: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
  sizeLabel: string;
  originalSizeBytes?: number | null;
  sha256: string;
  uploadedById: number | null;
  uploadedByName: string | null;
  uploadedAt: string;
  previewable: boolean;
  archivedAt?: string | null;
  archivedByName?: string | null;
  replacedByFileId?: number | null;
  replacedByName?: string | null;
};

export type HujjatGrant = {
  id: number;
  userId: number;
  sectionId: number | null;
  folderId: number | null;
  canView: boolean;
  canUpload: boolean;
  canDownload: boolean;
  validFrom: string | null;
  validUntil: string | null;
  status: string;
  note: string | null;
  grantedByName: string | null;
  grantedAt: string;
  userName: string | null;
  userRole: string | null;
  userLogin: string | null;
  sectionTitle: string | null;
  folderTitle: string | null;
};

export type HujjatAuditLog = {
  id: number;
  fileId: number | null;
  folderId: number | null;
  sectionId: number | null;
  userId: number;
  userName: string | null;
  action: string;
  actionLabel?: string;
  detail: string | null;
  ip?: string | null;
  fileName?: string | null;
  folderTitle?: string | null;
  sectionTitle?: string | null;
  createdAt: string;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Xatolik ${res.status}`);
  }
  return data as T;
}

export function useHujjatAccess(enabled = true) {
  return useQuery({
    queryKey: ["hujjatlar-access"],
    queryFn: () => api<HujjatAccess>("/hujjatlar/access"),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useHujjatSections(enabled = true) {
  return useQuery({
    queryKey: ["hujjatlar-sections"],
    queryFn: () => api<{ sections: HujjatSection[]; fullAccess: boolean }>("/hujjatlar/sections"),
    enabled,
    staleTime: 20_000,
  });
}

export function useHujjatFolder(folderId: number | null, enabled = true) {
  return useQuery({
    queryKey: ["hujjatlar-folder", folderId],
    queryFn: () =>
      api<{
        folder: {
          id: number;
          slug: string;
          title: string;
          description: string;
          iconTone: string;
          sectionId: number;
          parentFolderId?: number | null;
        };
        section: { id: number; slug: string; title: string } | null;
        caps: HujjatCaps;
        childFolders: HujjatFolderCard[];
        files: HujjatFile[];
      }>(`/hujjatlar/folders/${folderId}`),
    enabled: enabled && folderId != null && folderId > 0,
    staleTime: 10_000,
  });
}

function invalidateHujjatCatalog(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ["hujjatlar-sections"] }),
    qc.invalidateQueries({ queryKey: ["hujjatlar-folder"] }),
    qc.invalidateQueries({ queryKey: ["hujjatlar-permissions"] }),
    qc.invalidateQueries({ queryKey: ["hujjatlar-audit"] }),
  ]);
}

export function useCreateHujjatSection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { title: string; description?: string; position?: number }) =>
      api<{ ok: boolean; section: { id: number; slug: string; title: string } }>(
        "/hujjatlar/sections",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      ),
    onSuccess: () => invalidateHujjatCatalog(qc),
  });
}

export function useUpdateHujjatSection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts: {
      id: number;
      title?: string;
      description?: string;
      position?: number;
      slug?: string;
    }) =>
      api<{ ok: boolean }>(`/hujjatlar/sections/${opts.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      }),
    onSuccess: () => invalidateHujjatCatalog(qc),
  });
}

export function useDeleteHujjatSection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<{ ok: boolean }>(`/hujjatlar/sections/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateHujjatCatalog(qc),
  });
}

export function useCreateHujjatFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      sectionId?: number;
      parentFolderId?: number | null;
      title: string;
      description?: string;
      iconTone?: string;
      position?: number;
    }) =>
      api<{ ok: boolean; folder: HujjatFolderCard }>("/hujjatlar/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateHujjatCatalog(qc),
  });
}

export function useUpdateHujjatFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts: {
      id: number;
      title?: string;
      description?: string;
      iconTone?: string;
      position?: number;
      parentFolderId?: number | null;
    }) =>
      api<{ ok: boolean }>(`/hujjatlar/folders/${opts.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      }),
    onSuccess: () => invalidateHujjatCatalog(qc),
  });
}

export function useDeleteHujjatFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<{ ok: boolean }>(`/hujjatlar/folders/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateHujjatCatalog(qc),
  });
}

export const HUJJAT_ICON_TONES = ["blue", "rose", "green", "purple", "orange", "teal"] as const;

/** Faqat lotin: A–Z a–z 0–9 va . _ - ( ) bo‘shliq */
export function isLatinHujjatName(raw: string): boolean {
  const t = raw.trim();
  if (t.length < 2 || t.length > 120) return false;
  return /^[A-Za-z0-9][A-Za-z0-9 ._\-()]*$/.test(t);
}

export function filterLatinInput(raw: string): string {
  return raw.replace(/[^A-Za-z0-9 ._\-()]/g, "");
}

export type HujjatFileActivity = {
  file: HujjatFile;
  stats: {
    viewCount: number;
    downloadCount: number;
    uniqueViewers: number;
    uniqueDownloaders: number;
  };
  viewers: Array<{
    userId: number;
    userName: string | null;
    count: number;
    lastAt: string | null;
  }>;
  downloaders: Array<{
    userId: number;
    userName: string | null;
    count: number;
    lastAt: string | null;
  }>;
  recent: Array<{
    id: number;
    userId: number;
    userName: string | null;
    action: string;
    detail: string | null;
    createdAt: string;
  }>;
};

export type HujjatSheetPreview = {
  name: string;
  rows: string[][];
  truncated: boolean;
  totalRows: number;
  totalCols: number;
};

export function useHujjatSheetPreview(fileId: number | null, enabled = true) {
  return useQuery({
    queryKey: ["hujjatlar-file-sheet", fileId],
    queryFn: () => api<{ sheets: HujjatSheetPreview[] }>(`/hujjatlar/files/${fileId}/sheet`),
    enabled: enabled && !!fileId,
    staleTime: 30_000,
    retry: false,
  });
}

export function useHujjatDocPreview(fileId: number | null, enabled = true) {
  return useQuery({
    queryKey: ["hujjatlar-file-doc", fileId],
    queryFn: () => api<{ html: string }>(`/hujjatlar/files/${fileId}/doc`),
    enabled: enabled && !!fileId,
    staleTime: 30_000,
    retry: false,
  });
}

export function useHujjatFileActivity(fileId: number | null, enabled = true) {
  return useQuery({
    queryKey: ["hujjatlar-file-activity", fileId],
    queryFn: () => api<HujjatFileActivity>(`/hujjatlar/files/${fileId}/activity`),
    enabled: enabled && !!fileId,
    staleTime: 10_000,
  });
}

export function useUploadHujjatFile(folderId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (opts: { file: File; displayName: string; replacesFileId?: number | null }) => {
      const name = opts.displayName.trim();
      if (!isLatinHujjatName(name)) {
        throw new Error(
          "Nom majburiy va faqat lotincha bo‘lishi kerak (A–Z, a–z, 0–9, . _ - ( )).",
        );
      }
      const res = await fetch(`/api/hujjatlar/folders/${folderId}/files`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": opts.file.type || "application/octet-stream",
          "X-File-Name": encodeURIComponent(opts.file.name),
          "X-Display-Name": encodeURIComponent(name),
          ...(opts.replacesFileId ? { "X-Replaces-File-Id": String(opts.replacesFileId) } : {}),
        },
        body: opts.file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error || "Yuklanmadi");
      return data as { ok: boolean; file: HujjatFile; archivedFileId?: number | null };
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["hujjatlar-folder", folderId] }),
        qc.refetchQueries({ queryKey: ["hujjatlar-folder", folderId] }),
        qc.invalidateQueries({ queryKey: ["hujjatlar-sections"] }),
        qc.invalidateQueries({ queryKey: ["hujjatlar-audit"] }),
      ]);
    },
  });
}

export function useDeleteHujjatFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: number) =>
      api<{ ok: boolean }>(`/hujjatlar/files/${fileId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hujjatlar-folder"] });
      void qc.invalidateQueries({ queryKey: ["hujjatlar-sections"] });
      void qc.invalidateQueries({ queryKey: ["hujjatlar-audit"] });
    },
  });
}

export function useUnarchiveHujjatFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: number) =>
      api<{ ok: boolean }>(`/hujjatlar/files/${fileId}/unarchive`, { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hujjatlar-folder"] });
      void qc.invalidateQueries({ queryKey: ["hujjatlar-sections"] });
      void qc.invalidateQueries({ queryKey: ["hujjatlar-audit"] });
    },
  });
}

export function hujjatAuditExportUrl(format: "xlsx" | "pdf", download = false) {
  const qs = new URLSearchParams({ format });
  if (download) qs.set("download", "1");
  return `/api/hujjatlar/audit/export?${qs.toString()}`;
}

export async function downloadHujjatAudit(format: "xlsx" | "pdf") {
  const res = await fetch(hujjatAuditExportUrl(format, true), { credentials: "include" });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || "Audit yuklab olinmadi");
  }
  const blob = await res.blob();
  const { deliverFile } = await import("./tg-download");
  const stamp = new Date().toISOString().slice(0, 10);
  await deliverFile(blob, `hujjatlar-audit-${stamp}.${format}`);
}

export function hujjatFileViewUrl(fileId: number) {
  return `/api/hujjatlar/files/${fileId}`;
}

export function hujjatFileDownloadUrl(fileId: number, format: "original" | "png" = "original") {
  const qs = new URLSearchParams({ download: "1" });
  if (format !== "original") qs.set("format", format);
  return `/api/hujjatlar/files/${fileId}?${qs.toString()}`;
}

export async function downloadHujjatFile(
  fileId: number,
  filename: string,
  format: "original" | "png" = "original",
) {
  const res = await fetch(hujjatFileDownloadUrl(fileId, format), { credentials: "include" });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || "Yuklab bo‘lmadi");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    format === "png" ? filename.replace(/\.[^.]+$/, "") + ".png" : filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function useHujjatPermissions(enabled = true) {
  return useQuery({
    queryKey: ["hujjatlar-permissions"],
    queryFn: () =>
      api<{
        grants: HujjatGrant[];
        users: Array<{
          id: number;
          fullName: string | null;
          role: string | null;
          login: string | null;
          status: string | null;
        }>;
        sections: Array<{
          id: number;
          title: string;
          folders: Array<{ id: number; title: string }>;
        }>;
      }>("/hujjatlar/permissions"),
    enabled,
    staleTime: 15_000,
  });
}

export function useCreateHujjatGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      userId: number;
      sectionId?: number | null;
      folderId?: number | null;
      canView?: boolean;
      canUpload?: boolean;
      canDownload?: boolean;
      days?: number | null;
      validUntil?: string | null;
      note?: string | null;
    }) =>
      api<{ ok: boolean }>("/hujjatlar/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hujjatlar-permissions"] });
      void qc.invalidateQueries({ queryKey: ["hujjatlar-access"] });
      void qc.invalidateQueries({ queryKey: ["hujjatlar-audit"] });
    },
  });
}

export function useRevokeHujjatGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<{ ok: boolean }>(`/hujjatlar/permissions/${id}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hujjatlar-permissions"] });
      void qc.invalidateQueries({ queryKey: ["hujjatlar-access"] });
    },
  });
}

export function useHujjatAudit(enabled = true, fileId?: number | null) {
  return useQuery({
    queryKey: ["hujjatlar-audit", fileId ?? "all"],
    queryFn: () => {
      const qs = fileId ? `?fileId=${fileId}&limit=2000` : "?limit=2000";
      return api<{ logs: HujjatAuditLog[]; total?: number }>(`/hujjatlar/audit${qs}`);
    },
    enabled,
    staleTime: 15_000,
  });
}

export const HUJJAT_TONE: Record<
  string,
  { bg: string; icon: string; ring: string; banner: string }
> = {
  blue: {
    bg: "bg-sky-500/15 dark:bg-sky-500/20",
    icon: "text-sky-600 dark:text-sky-300",
    ring: "ring-sky-500/30",
    banner: "from-sky-500/20 via-sky-400/10 to-transparent",
  },
  rose: {
    bg: "bg-rose-500/15 dark:bg-rose-500/20",
    icon: "text-rose-600 dark:text-rose-300",
    ring: "ring-rose-500/30",
    banner: "from-rose-500/20 via-rose-400/10 to-transparent",
  },
  green: {
    bg: "bg-emerald-500/15 dark:bg-emerald-500/20",
    icon: "text-emerald-600 dark:text-emerald-300",
    ring: "ring-emerald-500/30",
    banner: "from-emerald-500/20 via-emerald-400/10 to-transparent",
  },
  purple: {
    bg: "bg-violet-500/15 dark:bg-violet-500/20",
    icon: "text-violet-600 dark:text-violet-300",
    ring: "ring-violet-500/30",
    banner: "from-violet-500/20 via-violet-400/10 to-transparent",
  },
  orange: {
    bg: "bg-orange-500/15 dark:bg-orange-500/20",
    icon: "text-orange-600 dark:text-orange-300",
    ring: "ring-orange-500/30",
    banner: "from-orange-500/20 via-orange-400/10 to-transparent",
  },
  teal: {
    bg: "bg-teal-500/15 dark:bg-teal-500/20",
    icon: "text-teal-700 dark:text-teal-300",
    ring: "ring-teal-500/30",
    banner: "from-teal-500/20 via-teal-400/10 to-transparent",
  },
};

export function formatHujjatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("uz-UZ", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso);
  }
}

export function shortHash(sha: string) {
  if (!sha) return "—";
  return `${sha.slice(0, 10)}…${sha.slice(-6)}`;
}
