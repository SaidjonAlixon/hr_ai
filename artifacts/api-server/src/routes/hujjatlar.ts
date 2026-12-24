import { createHash } from "node:crypto";
import express, { Router, type IRouter } from "express";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import {
  db,
  documentSectionsTable,
  documentFoldersTable,
  documentFilesTable,
  documentPermissionsTable,
  documentAccessLogsTable,
  usersTable,
} from "@workspace/db";
import type { AuthRequest } from "../middlewares/auth";
import { requireAuth } from "../middlewares/auth";
import {
  deleteStoredUpload,
  HUJJATLAR_MAX_BYTES,
  readBlobUpload,
  readLocalUpload,
  storeUploadBuffer,
} from "../lib/blob-storage";
import { ensureHujjatlarSchema } from "../lib/ensure-schema";
import {
  expireStaleGrants,
  hasFullHujjatAccess,
  isHujjatGrantableRole,
  loadUserBrief,
  logHujjatAccess,
  resolveHujjatCaps,
  userCanSeeHujjatlar,
} from "../lib/hujjatlar-access";
import { HUJJATLAR_ALLOWED_EXTS, mimeForExt } from "../lib/hujjatlar-catalog";
import { HUJJAT_SHEET_EXTS, previewHujjatSheet } from "../lib/hujjatlar-sheet";
import { HUJJAT_DOC_EXTS, previewHujjatDoc } from "../lib/hujjatlar-doc";
import { compressHujjatBuffer } from "../lib/hujjatlar-compress";
import {
  buildHujjatAuditPdf,
  buildHujjatAuditXlsx,
  hujjatAuditActionLabel,
} from "../lib/hujjatlar-audit-export";
import { logger } from "../lib/logger";

const router: IRouter = Router();

function actor(req: AuthRequest) {
  return {
    id: req.userId!,
    role: req.userRole,
    login: (req as AuthRequest & { userLogin?: string }).userLogin || null,
    fullName: null as string | null,
  };
}

async function actorWithName(req: AuthRequest) {
  const a = actor(req);
  const u = await loadUserBrief(a.id);
  return {
    ...a,
    login: u?.login || a.login,
    fullName: u?.fullName || null,
    role: u?.role || a.role,
  };
}

function clientMeta(req: AuthRequest) {
  const ip =
    (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    null;
  const userAgent = (req.headers["user-agent"] as string) || null;
  return { ip, userAgent };
}

function decodeFileName(raw: string | undefined): string {
  if (!raw) return "fayl";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function extOf(name: string): string {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return m?.[1] || "";
}

/** Faqat lotin harf/raqam + bo‘shliq . _ - ( ) */
function isLatinDisplayName(raw: string): boolean {
  const t = raw.trim();
  if (t.length < 2 || t.length > 120) return false;
  return /^[A-Za-z0-9][A-Za-z0-9 ._\-()]*$/.test(t);
}

function sanitizeLatinBaseName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function buildStoredFileName(displayName: string, sourceFileName: string): string {
  const base = sanitizeLatinBaseName(displayName).replace(/\.+$/g, "");
  const withoutExt = base.replace(/\.[A-Za-z0-9]+$/, "");
  const ext = extOf(sourceFileName) || extOf(displayName);
  return ext ? `${withoutExt}.${ext}` : withoutExt;
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const ICON_TONES = new Set(["blue", "rose", "green", "purple", "orange", "teal"]);

function slugifyTitle(input: string): string {
  let s = String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[oʻo‘o`]/g, "o")
    .replace(/[gʻg‘g`]/g, "g")
    .replace(/[ў]/g, "o")
    .replace(/[қ]/g, "q")
    .replace(/[ғ]/g, "g")
    .replace(/[ҳ]/g, "h")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return s || `item-${Date.now()}`;
}

async function uniqueSectionSlug(base: string, excludeId?: number): Promise<string> {
  let slug = base;
  let n = 2;
  for (;;) {
    const [row] = await db
      .select({ id: documentSectionsTable.id })
      .from(documentSectionsTable)
      .where(eq(documentSectionsTable.slug, slug))
      .limit(1);
    if (!row || (excludeId != null && row.id === excludeId)) return slug;
    slug = `${base}-${n++}`;
  }
}

async function uniqueFolderSlug(
  sectionId: number,
  base: string,
  excludeId?: number,
): Promise<string> {
  let slug = base;
  let n = 2;
  for (;;) {
    const [row] = await db
      .select({ id: documentFoldersTable.id })
      .from(documentFoldersTable)
      .where(
        and(
          eq(documentFoldersTable.sectionId, sectionId),
          eq(documentFoldersTable.slug, slug),
        ),
      )
      .limit(1);
    if (!row || (excludeId != null && row.id === excludeId)) return slug;
    slug = `${base}-${n++}`;
  }
}

async function softDeleteFilesInFolders(
  folderIds: number[],
  actor: { id: number; fullName: string | null; login: string | null },
) {
  if (!folderIds.length) return;
  const files = await db
    .select()
    .from(documentFilesTable)
    .where(
      and(
        sql`${documentFilesTable.folderId} IN (${sql.join(
          folderIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
        isNull(documentFilesTable.deletedAt),
      ),
    );
  const now = new Date();
  for (const f of files) {
    await db
      .update(documentFilesTable)
      .set({
        deletedAt: now,
        deletedById: actor.id,
        deletedByName: actor.fullName || actor.login || `user#${actor.id}`,
      })
      .where(eq(documentFilesTable.id, f.id));
    try {
      await deleteStoredUpload(f.storageKey);
    } catch {
      /* ignore */
    }
  }
}

async function collectDescendantFolderIds(rootId: number): Promise<number[]> {
  const all = await db.select({ id: documentFoldersTable.id, parentFolderId: documentFoldersTable.parentFolderId }).from(documentFoldersTable);
  const byParent = new Map<number | null, number[]>();
  for (const f of all) {
    const p = f.parentFolderId ?? null;
    const list = byParent.get(p) || [];
    list.push(f.id);
    byParent.set(p, list);
  }
  const out: number[] = [];
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    out.push(id);
    for (const child of byParent.get(id) || []) stack.push(child);
  }
  return out;
}

/** GET /hujjatlar/access — menyu va sahifa uchun */
router.get("/hujjatlar/access", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    await expireStaleGrants();
    const user = await actorWithName(req);
    const visible = await userCanSeeHujjatlar(user);
    const full = hasFullHujjatAccess(user);
    res.json({
      visible,
      fullAccess: full,
      canManageGrants: full,
      canDelete: full,
      user: { id: user.id, fullName: user.fullName, role: user.role },
    });
  } catch (err) {
    logger.error({ err }, "GET /hujjatlar/access");
    res.status(503).json({ error: "Ruxsat holati olinmadi" });
  }
});

/** GET /hujjatlar/sections */
router.get("/hujjatlar/sections", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!(await userCanSeeHujjatlar(user))) {
      res.status(403).json({ error: "Hujjatlar bo‘limiga ruxsat yo‘q" });
      return;
    }
    const sections = await db
      .select()
      .from(documentSectionsTable)
      .orderBy(asc(documentSectionsTable.position), asc(documentSectionsTable.id));
    const folders = await db
      .select()
      .from(documentFoldersTable)
      .orderBy(asc(documentFoldersTable.position), asc(documentFoldersTable.id));

    const fileCounts = await db.execute(sql`
      SELECT folder_id,
             COUNT(*) FILTER (WHERE archived_at IS NULL)::int AS cnt,
             COALESCE(SUM(size_bytes), 0)::bigint AS bytes
      FROM document_files
      WHERE deleted_at IS NULL
      GROUP BY folder_id
    `);
    const countMap = new Map<number, number>();
    const bytesMap = new Map<number, number>();
    for (const row of fileCounts.rows as Array<{ folder_id: number; cnt: number; bytes: string | number }>) {
      countMap.set(Number(row.folder_id), Number(row.cnt));
      bytesMap.set(Number(row.folder_id), Number(row.bytes) || 0);
    }

    const out = [];
    for (const s of sections) {
      const caps = await resolveHujjatCaps({ user, sectionId: s.id });
      if (!caps.canView) continue;
      const secFolders = [];
      for (const f of folders.filter((x) => x.sectionId === s.id)) {
        const fCaps = await resolveHujjatCaps({
          user,
          sectionId: s.id,
          folderId: f.id,
        });
        if (!fCaps.canView) continue;
        secFolders.push({
          id: f.id,
          slug: f.slug,
          title: f.title,
          description: f.description,
          iconTone: f.iconTone,
          position: f.position,
          parentFolderId: f.parentFolderId ?? null,
          fileCount: countMap.get(f.id) || 0,
          sizeBytes: bytesMap.get(f.id) || 0,
          childCount: folders.filter((c) => c.parentFolderId === f.id).length,
        });
      }
      if (!secFolders.length && !hasFullHujjatAccess(user)) continue;
      out.push({
        id: s.id,
        slug: s.slug,
        title: s.title,
        description: s.description,
        position: s.position,
        folders: secFolders,
        // Bo‘lim kartasida faqat ildiz papkalar
        rootFolders: secFolders.filter((f) => f.parentFolderId == null),
        caps: {
          canView: caps.canView,
          canUpload: caps.canUpload,
          canDownload: caps.canDownload,
          canDelete: caps.canDelete,
        },
      });
    }
    res.json({ sections: out, fullAccess: hasFullHujjatAccess(user) });
  } catch (err) {
    logger.error({ err }, "GET /hujjatlar/sections");
    res.status(503).json({ error: "Bo‘limlar yuklanmadi" });
  }
});

/** GET /hujjatlar/folders/:id */
router.get("/hujjatlar/folders/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const folderId = Number(req.params.id);
    if (!Number.isFinite(folderId)) {
      res.status(400).json({ error: "Papka topilmadi" });
      return;
    }
    const user = await actorWithName(req);
    const [folder] = await db
      .select()
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, folderId))
      .limit(1);
    if (!folder) {
      res.status(404).json({ error: "Papka topilmadi" });
      return;
    }
    const [section] = await db
      .select()
      .from(documentSectionsTable)
      .where(eq(documentSectionsTable.id, folder.sectionId))
      .limit(1);
    const caps = await resolveHujjatCaps({
      user,
      sectionId: folder.sectionId,
      folderId,
    });
    if (!caps.canView) {
      res.status(403).json({ error: "Bu papkani ko‘rishga ruxsat yo‘q" });
      return;
    }

    const files = await db
      .select()
      .from(documentFilesTable)
      .where(
        and(eq(documentFilesTable.folderId, folderId), isNull(documentFilesTable.deletedAt)),
      )
      .orderBy(desc(documentFilesTable.uploadedAt));
    const nameById = new Map(files.map((f) => [f.id, f.originalName]));

    const childFolders = await db
      .select()
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.parentFolderId, folderId))
      .orderBy(asc(documentFoldersTable.position), asc(documentFoldersTable.id));

    const childCountMap = new Map<number, number>();
    const childBytesMap = new Map<number, number>();
    if (childFolders.length) {
      const ids = childFolders.map((c) => c.id);
      const childCounts = await db.execute(sql`
        SELECT folder_id,
               COUNT(*) FILTER (WHERE archived_at IS NULL)::int AS cnt,
               COALESCE(SUM(size_bytes), 0)::bigint AS bytes
        FROM document_files
        WHERE deleted_at IS NULL AND folder_id IN (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})
        GROUP BY folder_id
      `);
      for (const row of childCounts.rows as Array<{ folder_id: number; cnt: number; bytes: string | number }>) {
        childCountMap.set(Number(row.folder_id), Number(row.cnt));
        childBytesMap.set(Number(row.folder_id), Number(row.bytes) || 0);
      }
    }

    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "open_folder",
      folderId,
      sectionId: folder.sectionId,
      ...clientMeta(req),
    });

    res.json({
      folder: {
        id: folder.id,
        slug: folder.slug,
        title: folder.title,
        description: folder.description,
        iconTone: folder.iconTone,
        sectionId: folder.sectionId,
        parentFolderId: folder.parentFolderId ?? null,
      },
      section: section
        ? { id: section.id, slug: section.slug, title: section.title }
        : null,
      caps: {
        canView: caps.canView,
        canUpload: caps.canUpload,
        canDownload: caps.canDownload,
        canDelete: caps.canDelete,
        canManageGrants: caps.canManageGrants,
      },
      childFolders: childFolders.map((c) => ({
        id: c.id,
        slug: c.slug,
        title: c.title,
        description: c.description,
        iconTone: c.iconTone,
        position: c.position,
        parentFolderId: c.parentFolderId ?? null,
        fileCount: childCountMap.get(c.id) || 0,
        sizeBytes: childBytesMap.get(c.id) || 0,
      })),
      files: files.map((f) => ({
        id: f.id,
        originalName: f.originalName,
        mimeType: f.mimeType,
        ext: f.ext,
        sizeBytes: f.sizeBytes,
        sizeLabel: formatBytes(Number(f.sizeBytes) || 0),
        originalSizeBytes: f.originalSizeBytes ?? null,
        sha256: f.sha256,
        uploadedById: f.uploadedById,
        uploadedByName: f.uploadedByName,
        uploadedAt: f.uploadedAt?.toISOString?.() || f.uploadedAt,
        archivedAt: f.archivedAt?.toISOString?.() ?? null,
        archivedByName: f.archivedByName ?? null,
        replacedByFileId: f.replacedByFileId ?? null,
        replacedByName: f.replacedByFileId ? nameById.get(f.replacedByFileId) ?? null : null,
        previewable:
          f.mimeType.startsWith("image/") ||
          f.mimeType === "application/pdf" ||
          f.ext === "pdf" ||
          f.ext === "png" ||
          f.ext === "jpg" ||
          f.ext === "jpeg" ||
          f.ext === "webp" ||
          f.ext === "txt" ||
          HUJJAT_SHEET_EXTS.has(f.ext) ||
          HUJJAT_DOC_EXTS.has(f.ext),
      })),
    });
  } catch (err) {
    logger.error({ err }, "GET /hujjatlar/folders/:id");
    res.status(503).json({ error: "Papka yuklanmadi" });
  }
});

/** POST /hujjatlar/folders/:id/files — raw body */
router.post(
  "/hujjatlar/folders/:id/files",
  requireAuth,
  express.raw({ type: () => true, limit: HUJJATLAR_MAX_BYTES }),
  async (req: AuthRequest, res): Promise<void> => {
    try {
      await ensureHujjatlarSchema();
      const folderId = Number(req.params.id);
      const user = await actorWithName(req);
      const [folder] = await db
        .select()
        .from(documentFoldersTable)
        .where(eq(documentFoldersTable.id, folderId))
        .limit(1);
      if (!folder) {
        res.status(404).json({ error: "Papka topilmadi" });
        return;
      }
      const caps = await resolveHujjatCaps({
        user,
        sectionId: folder.sectionId,
        folderId,
      });
      if (!caps.canUpload) {
        res.status(403).json({ error: "Yuklashga ruxsat yo‘q" });
        return;
      }

      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body ?? []);
      if (!buffer.length) {
        res.status(400).json({ error: "Fayl bo‘sh" });
        return;
      }

      const sourceName = decodeFileName(
        (req.headers["x-file-name"] as string | undefined) || "fayl",
      );
      let displayRaw = decodeFileName(
        (req.headers["x-display-name"] as string | undefined) || "",
      ).trim();
      if (!displayRaw) {
        const fallback = sourceName.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9 ._\-()]/g, " ").trim();
        displayRaw = fallback.length >= 2 ? fallback : "Document";
      }
      if (!isLatinDisplayName(displayRaw)) {
        res.status(400).json({
          error:
            "Nom faqat lotincha bo‘lishi kerak (A–Z, a–z, 0–9, bo‘shliq . _ - ( )).",
        });
        return;
      }

      const replacesRaw = Number(req.headers["x-replaces-file-id"]);
      const replacesId = Number.isFinite(replacesRaw) && replacesRaw > 0 ? replacesRaw : null;
      let replaced: typeof documentFilesTable.$inferSelect | null = null;
      if (replacesId) {
        const [old] = await db
          .select()
          .from(documentFilesTable)
          .where(
            and(
              eq(documentFilesTable.id, replacesId),
              eq(documentFilesTable.folderId, folderId),
              isNull(documentFilesTable.deletedAt),
            ),
          )
          .limit(1);
        if (!old) {
          res.status(404).json({ error: "Almashtiriladigan eski fayl topilmadi" });
          return;
        }
        if (old.archivedAt) {
          res.status(409).json({ error: "Bu fayl allaqachon arxivda" });
          return;
        }
        replaced = old;
      }

      const fileName = buildStoredFileName(displayRaw, sourceName);
      const ext = extOf(fileName) || extOf(sourceName);
      if (!HUJJATLAR_ALLOWED_EXTS.has(ext)) {
        res.status(400).json({
          error: "Ruxsat etilgan formatlar: PDF, PNG, JPG, DOC, DOCX, XLS, XLSX",
        });
        return;
      }

      const packed = await compressHujjatBuffer(buffer, ext);
      const body = packed.buffer;
      const sha256 = createHash("sha256").update(body).digest("hex");
      const [dup] = await db
        .select({ id: documentFilesTable.id })
        .from(documentFilesTable)
        .where(
          and(
            eq(documentFilesTable.folderId, folderId),
            eq(documentFilesTable.sha256, sha256),
            isNull(documentFilesTable.deletedAt),
          ),
        )
        .limit(1);
      if (dup) {
        res.status(409).json({
          error: "Bu fayl allaqachon yuklangan (bir xil raqamli hash)",
          fileId: dup.id,
          sha256,
        });
        return;
      }

      const mime =
        (req.headers["content-type"] as string)?.split(";")[0]?.trim() || mimeForExt(ext);
      const stored = await storeUploadBuffer({
        buffer: body,
        fileName,
        mimeType: mime,
        folder: "hujjatlar",
        maxBytes: HUJJATLAR_MAX_BYTES,
      });

      const [row] = await db
        .insert(documentFilesTable)
        .values({
          folderId,
          originalName: fileName,
          mimeType: mime,
          ext,
          sizeBytes: body.length,
          originalSizeBytes: packed.compressed ? packed.originalBytes : null,
          storageKey: stored.key,
          fileUrl: stored.url,
          sha256,
          uploadedById: user.id,
          uploadedByName: user.fullName || user.login || `user#${user.id}`,
        })
        .returning();

      await logHujjatAccess({
        userId: user.id,
        userName: user.fullName,
        action: "upload",
        fileId: row!.id,
        folderId,
        sectionId: folder.sectionId,
        detail: packed.compressed
          ? `${fileName} · ${formatBytes(packed.originalBytes)} → ${formatBytes(body.length)} · ${sha256.slice(0, 12)}…`
          : `${fileName} · ${sha256.slice(0, 12)}…`,
        ...clientMeta(req),
      });

      if (replaced) {
        await db
          .update(documentFilesTable)
          .set({
            archivedAt: new Date(),
            archivedById: user.id,
            archivedByName: user.fullName || user.login || `user#${user.id}`,
            replacedByFileId: row!.id,
          })
          .where(and(eq(documentFilesTable.id, replaced.id), isNull(documentFilesTable.archivedAt)));
        await logHujjatAccess({
          userId: user.id,
          userName: user.fullName,
          action: "archive",
          fileId: replaced.id,
          folderId,
          sectionId: folder.sectionId,
          detail: `${replaced.originalName} → ${fileName}`,
          ...clientMeta(req),
        });
      }

      res.status(201).json({
        ok: true,
        archivedFileId: replaced?.id ?? null,
        file: {
          id: row!.id,
          originalName: row!.originalName,
          mimeType: row!.mimeType,
          ext: row!.ext,
          sizeBytes: row!.sizeBytes,
          sizeLabel: formatBytes(body.length),
          originalSizeBytes: row!.originalSizeBytes ?? null,
          sha256: row!.sha256,
          uploadedByName: row!.uploadedByName,
          uploadedAt: row!.uploadedAt,
        },
      });
    } catch (err) {
      logger.error({ err }, "POST /hujjatlar/folders/:id/files");
      res.status(503).json({ error: (err as Error)?.message || "Yuklanmadi" });
    }
  },
);

async function readFileBuffer(
  storageKey: string,
): Promise<{ buffer: Buffer; contentType: string; downloadName: string } | null> {
  const remotePath = storageKey.startsWith("hujjatlar/")
    ? storageKey
    : storageKey.includes("/")
      ? storageKey
      : null;
  if (remotePath) {
    const remote = await readBlobUpload(remotePath);
    if (remote) return remote;
  }
  const local = await readLocalUpload(storageKey.includes("/") ? storageKey.split("/").pop()! : storageKey);
  if (local) {
    return {
      buffer: local,
      contentType: "application/octet-stream",
      downloadName: storageKey.split("__").pop() || storageKey,
    };
  }
  const remote2 = await readBlobUpload(
    storageKey.startsWith("hujjatlar/") ? storageKey : `hujjatlar/${storageKey}`,
  );
  return remote2;
}

/** GET /hujjatlar/files/:id/activity — kim yuklagan / kim ko‘rgan / kim yuklab olgan */
router.get(
  "/hujjatlar/files/:id/activity",
  requireAuth,
  async (req: AuthRequest, res): Promise<void> => {
    try {
      await ensureHujjatlarSchema();
      const fileId = Number(req.params.id);
      const user = await actorWithName(req);

      const [file] = await db
        .select()
        .from(documentFilesTable)
        .where(and(eq(documentFilesTable.id, fileId), isNull(documentFilesTable.deletedAt)))
        .limit(1);
      if (!file) {
        res.status(404).json({ error: "Fayl topilmadi" });
        return;
      }
      const [folder] = await db
        .select()
        .from(documentFoldersTable)
        .where(eq(documentFoldersTable.id, file.folderId))
        .limit(1);
      if (!folder) {
        res.status(404).json({ error: "Papka topilmadi" });
        return;
      }
      const caps = await resolveHujjatCaps({
        user,
        sectionId: folder.sectionId,
        folderId: folder.id,
      });
      if (!caps.canView) {
        res.status(403).json({ error: "Ko‘rishga ruxsat yo‘q" });
        return;
      }

      const logs = await db
        .select({
          id: documentAccessLogsTable.id,
          userId: documentAccessLogsTable.userId,
          userName: documentAccessLogsTable.userName,
          action: documentAccessLogsTable.action,
          detail: documentAccessLogsTable.detail,
          createdAt: documentAccessLogsTable.createdAt,
        })
        .from(documentAccessLogsTable)
        .where(eq(documentAccessLogsTable.fileId, fileId))
        .orderBy(desc(documentAccessLogsTable.createdAt))
        .limit(400);

      type ActorAgg = {
        userId: number;
        userName: string | null;
        count: number;
        lastAt: string | Date | null;
      };
      const viewMap = new Map<number, ActorAgg>();
      const downloadMap = new Map<number, ActorAgg>();
      let viewCount = 0;
      let downloadCount = 0;

      for (const row of logs) {
        if (row.action === "view") {
          viewCount += 1;
          const prev = viewMap.get(row.userId);
          if (prev) {
            prev.count += 1;
            if (!prev.lastAt || new Date(row.createdAt!) > new Date(prev.lastAt)) {
              prev.lastAt = row.createdAt;
              prev.userName = row.userName || prev.userName;
            }
          } else {
            viewMap.set(row.userId, {
              userId: row.userId,
              userName: row.userName,
              count: 1,
              lastAt: row.createdAt,
            });
          }
        } else if (row.action === "download") {
          downloadCount += 1;
          const prev = downloadMap.get(row.userId);
          if (prev) {
            prev.count += 1;
            if (!prev.lastAt || new Date(row.createdAt!) > new Date(prev.lastAt)) {
              prev.lastAt = row.createdAt;
              prev.userName = row.userName || prev.userName;
            }
          } else {
            downloadMap.set(row.userId, {
              userId: row.userId,
              userName: row.userName,
              count: 1,
              lastAt: row.createdAt,
            });
          }
        }
      }

      const sortActors = (a: ActorAgg, b: ActorAgg) =>
        b.count - a.count ||
        new Date(b.lastAt || 0).getTime() - new Date(a.lastAt || 0).getTime();

      res.json({
        file: {
          id: file.id,
          originalName: file.originalName,
          mimeType: file.mimeType,
          ext: file.ext,
          sizeBytes: file.sizeBytes,
          sizeLabel: formatBytes(file.sizeBytes),
          sha256: file.sha256,
          uploadedById: file.uploadedById,
          uploadedByName: file.uploadedByName,
          uploadedAt: file.uploadedAt,
        },
        stats: {
          viewCount,
          downloadCount,
          uniqueViewers: viewMap.size,
          uniqueDownloaders: downloadMap.size,
        },
        viewers: [...viewMap.values()].sort(sortActors),
        downloaders: [...downloadMap.values()].sort(sortActors),
        recent: logs.slice(0, 40).map((r) => ({
          id: r.id,
          userId: r.userId,
          userName: r.userName,
          action: r.action,
          detail: r.detail,
          createdAt: r.createdAt,
        })),
      });
    } catch (err) {
      logger.error({ err }, "GET /hujjatlar/files/:id/activity");
      res.status(503).json({ error: "Faoliyat yuklanmadi" });
    }
  },
);

/** GET /hujjatlar/files/:id/sheet — Excel/CSV ni jadval qilib ko‘rish */
router.get("/hujjatlar/files/:id/sheet", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const fileId = Number(req.params.id);
    const user = await actorWithName(req);

    const [file] = await db
      .select()
      .from(documentFilesTable)
      .where(and(eq(documentFilesTable.id, fileId), isNull(documentFilesTable.deletedAt)))
      .limit(1);
    if (!file) {
      res.status(404).json({ error: "Fayl topilmadi" });
      return;
    }
    if (!HUJJAT_SHEET_EXTS.has(file.ext)) {
      res.status(400).json({ error: "Bu fayl jadval emas" });
      return;
    }
    const [folder] = await db
      .select()
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, file.folderId))
      .limit(1);
    if (!folder) {
      res.status(404).json({ error: "Papka topilmadi" });
      return;
    }
    const caps = await resolveHujjatCaps({
      user,
      sectionId: folder.sectionId,
      folderId: folder.id,
    });
    if (!caps.canView) {
      res.status(403).json({ error: "Ko‘rishga ruxsat yo‘q" });
      return;
    }

    const stored = await readFileBuffer(file.storageKey);
    if (!stored) {
      res.status(404).json({ error: "Fayl saqlovda topilmadi" });
      return;
    }

    const sheets = await previewHujjatSheet(stored.buffer, file.ext);
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "view",
      fileId: file.id,
      folderId: folder.id,
      sectionId: folder.sectionId,
      detail: "sheet",
      ...clientMeta(req),
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ sheets });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("ochib bo‘lmadi")) {
      res.status(422).json({ error: message });
      return;
    }
    logger.error({ err }, "GET /hujjatlar/files/:id/sheet");
    res.status(503).json({ error: "Jadval ochilmadi" });
  }
});

/** GET /hujjatlar/files/:id/doc — Word hujjatini sahifada ko‘rish */
router.get("/hujjatlar/files/:id/doc", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const fileId = Number(req.params.id);
    const user = await actorWithName(req);

    const [file] = await db
      .select()
      .from(documentFilesTable)
      .where(and(eq(documentFilesTable.id, fileId), isNull(documentFilesTable.deletedAt)))
      .limit(1);
    if (!file) {
      res.status(404).json({ error: "Fayl topilmadi" });
      return;
    }
    if (!HUJJAT_DOC_EXTS.has(file.ext)) {
      res.status(400).json({ error: "Bu fayl Word hujjati emas" });
      return;
    }
    const [folder] = await db
      .select()
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, file.folderId))
      .limit(1);
    if (!folder) {
      res.status(404).json({ error: "Papka topilmadi" });
      return;
    }
    const caps = await resolveHujjatCaps({
      user,
      sectionId: folder.sectionId,
      folderId: folder.id,
    });
    if (!caps.canView) {
      res.status(403).json({ error: "Ko‘rishga ruxsat yo‘q" });
      return;
    }

    const stored = await readFileBuffer(file.storageKey);
    if (!stored) {
      res.status(404).json({ error: "Fayl saqlovda topilmadi" });
      return;
    }

    const preview = await previewHujjatDoc(stored.buffer, file.ext);
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "view",
      fileId: file.id,
      folderId: folder.id,
      sectionId: folder.sectionId,
      detail: "doc",
      ...clientMeta(req),
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.json(preview);
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("ochib bo‘lmadi")) {
      res.status(422).json({ error: message });
      return;
    }
    logger.error({ err }, "GET /hujjatlar/files/:id/doc");
    res.status(503).json({ error: "Word hujjati ochilmadi" });
  }
});

/** GET /hujjatlar/files/:id — ko‘rish (inline) yoki ?download=1 */
router.get("/hujjatlar/files/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const fileId = Number(req.params.id);
    const download = String(req.query.download || "") === "1";
    const format = String(req.query.format || "original").toLowerCase();
    const user = await actorWithName(req);

    const [file] = await db
      .select()
      .from(documentFilesTable)
      .where(and(eq(documentFilesTable.id, fileId), isNull(documentFilesTable.deletedAt)))
      .limit(1);
    if (!file) {
      res.status(404).json({ error: "Fayl topilmadi" });
      return;
    }
    const [folder] = await db
      .select()
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, file.folderId))
      .limit(1);
    if (!folder) {
      res.status(404).json({ error: "Papka topilmadi" });
      return;
    }
    const caps = await resolveHujjatCaps({
      user,
      sectionId: folder.sectionId,
      folderId: folder.id,
    });
    if (!caps.canView) {
      res.status(403).json({ error: "Ko‘rishga ruxsat yo‘q" });
      return;
    }
    if (download && !caps.canDownload) {
      res.status(403).json({ error: "Yuklab olishga ruxsat yo‘q" });
      return;
    }

    const stored = await readFileBuffer(file.storageKey);
    if (!stored) {
      res.status(404).json({ error: "Fayl saqlovda topilmadi" });
      return;
    }

    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: download ? "download" : "view",
      fileId: file.id,
      folderId: folder.id,
      sectionId: folder.sectionId,
      detail: format,
      ...clientMeta(req),
    });

    let outBuf = stored.buffer;
    let contentType = file.mimeType || stored.contentType;
    let downloadName = file.originalName;

    // Rasmlarni PNG sifatida yuklab olish (boshqa format)
    if (
      download &&
      format === "png" &&
      (file.mimeType.startsWith("image/") || ["png", "jpg", "jpeg", "webp"].includes(file.ext))
    ) {
      // Asli PNG bo‘lmasa ham bufferni shu holatda beramiz; brauzer/konvertor uchun content-type
      contentType = "image/png";
      downloadName = file.originalName.replace(/\.[^.]+$/, "") + ".png";
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-SHA256", file.sha256);
    res.setHeader(
      "Content-Disposition",
      download
        ? `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`
        : `inline; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.send(outBuf);
  } catch (err) {
    logger.error({ err }, "GET /hujjatlar/files/:id");
    res.status(503).json({ error: "Fayl ochilmadi" });
  }
});

/** DELETE /hujjatlar/files/:id — faqat bosh admin / direktor */
router.delete("/hujjatlar/files/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "O‘chirish faqat direktor va bosh admin uchun" });
      return;
    }
    const fileId = Number(req.params.id);
    const [file] = await db
      .select()
      .from(documentFilesTable)
      .where(eq(documentFilesTable.id, fileId))
      .limit(1);
    if (!file || file.deletedAt) {
      res.status(404).json({ error: "Fayl topilmadi" });
      return;
    }
    await db
      .update(documentFilesTable)
      .set({
        deletedAt: new Date(),
        deletedById: user.id,
        deletedByName: user.fullName || user.login || `user#${user.id}`,
      })
      .where(eq(documentFilesTable.id, fileId));

    try {
      await deleteStoredUpload(file.storageKey);
    } catch (err) {
      logger.warn({ err, fileId }, "Hujjatlar blob delete");
    }

    const [folder] = await db
      .select({ sectionId: documentFoldersTable.sectionId })
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, file.folderId))
      .limit(1);

    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "delete",
      fileId,
      folderId: file.folderId,
      sectionId: folder?.sectionId,
      detail: file.originalName,
      ...clientMeta(req),
    });

    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "DELETE /hujjatlar/files/:id");
    res.status(503).json({ error: "O‘chirilmadi" });
  }
});

/** POST /hujjatlar/files/:id/unarchive — arxivdan qaytarish (direktor / bosh admin) */
router.post("/hujjatlar/files/:id/unarchive", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Arxivdan qaytarish faqat direktor va bosh admin uchun" });
      return;
    }
    const fileId = Number(req.params.id);
    const [file] = await db
      .select()
      .from(documentFilesTable)
      .where(and(eq(documentFilesTable.id, fileId), isNull(documentFilesTable.deletedAt)))
      .limit(1);
    if (!file) {
      res.status(404).json({ error: "Fayl topilmadi" });
      return;
    }
    if (!file.archivedAt) {
      res.status(409).json({ error: "Fayl arxivda emas" });
      return;
    }
    await db
      .update(documentFilesTable)
      .set({ archivedAt: null, archivedById: null, archivedByName: null, replacedByFileId: null })
      .where(eq(documentFilesTable.id, fileId));
    const [folder] = await db
      .select({ sectionId: documentFoldersTable.sectionId })
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, file.folderId))
      .limit(1);
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "unarchive",
      fileId,
      folderId: file.folderId,
      sectionId: folder?.sectionId,
      detail: file.originalName,
      ...clientMeta(req),
    });
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "POST /hujjatlar/files/:id/unarchive");
    res.status(503).json({ error: "Arxivdan qaytarilmadi" });
  }
});

/** POST /hujjatlar/sections — yangi bo‘lim */
router.post("/hujjatlar/sections", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Bo‘lim qo‘shish faqat direktor/bosh admin uchun" });
      return;
    }
    const body = (req.body ?? {}) as {
      title?: string;
      description?: string;
      position?: number;
      slug?: string;
    };
    const title = String(body.title || "").trim();
    if (!title) {
      res.status(400).json({ error: "Bo‘lim nomi kerak" });
      return;
    }
    const slug = await uniqueSectionSlug(slugifyTitle(body.slug || title));
    let position = Number(body.position);
    if (!Number.isFinite(position)) {
      const [max] = await db
        .select({ p: sql<number>`coalesce(max(${documentSectionsTable.position}), 0)` })
        .from(documentSectionsTable);
      position = Number(max?.p || 0) + 1;
    }
    const [row] = await db
      .insert(documentSectionsTable)
      .values({
        slug,
        title,
        description: String(body.description || "").trim(),
        position,
      })
      .returning();
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "section_create",
      sectionId: row!.id,
      detail: title,
      ...clientMeta(req),
    });
    res.status(201).json({ ok: true, section: row });
  } catch (err) {
    logger.error({ err }, "POST /hujjatlar/sections");
    res.status(503).json({ error: "Bo‘lim qo‘shilmadi" });
  }
});

/** PATCH /hujjatlar/sections/:id */
router.patch("/hujjatlar/sections/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Tahrirlash mumkin emas" });
      return;
    }
    const id = Number(req.params.id);
    const [existing] = await db
      .select()
      .from(documentSectionsTable)
      .where(eq(documentSectionsTable.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Bo‘lim topilmadi" });
      return;
    }
    const body = (req.body ?? {}) as {
      title?: string;
      description?: string;
      position?: number;
      slug?: string;
    };
    const title = body.title != null ? String(body.title).trim() : existing.title;
    if (!title) {
      res.status(400).json({ error: "Bo‘lim nomi bo‘sh bo‘lmasin" });
      return;
    }
    const slug =
      body.slug != null
        ? await uniqueSectionSlug(slugifyTitle(body.slug), id)
        : existing.slug;
    const [row] = await db
      .update(documentSectionsTable)
      .set({
        title,
        description:
          body.description != null ? String(body.description).trim() : existing.description,
        position:
          body.position != null && Number.isFinite(Number(body.position))
            ? Number(body.position)
            : existing.position,
        slug,
        updatedAt: new Date(),
      })
      .where(eq(documentSectionsTable.id, id))
      .returning();
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "section_update",
      sectionId: id,
      detail: title,
      ...clientMeta(req),
    });
    res.json({ ok: true, section: row });
  } catch (err) {
    logger.error({ err }, "PATCH /hujjatlar/sections/:id");
    res.status(503).json({ error: "Bo‘lim yangilanmadi" });
  }
});

/** DELETE /hujjatlar/sections/:id */
router.delete("/hujjatlar/sections/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "O‘chirish mumkin emas" });
      return;
    }
    const id = Number(req.params.id);
    const [existing] = await db
      .select()
      .from(documentSectionsTable)
      .where(eq(documentSectionsTable.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Bo‘lim topilmadi" });
      return;
    }
    const folders = await db
      .select({ id: documentFoldersTable.id })
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.sectionId, id));
    await softDeleteFilesInFolders(
      folders.map((f) => f.id),
      user,
    );
    await db.delete(documentFoldersTable).where(eq(documentFoldersTable.sectionId, id));
    await db.delete(documentSectionsTable).where(eq(documentSectionsTable.id, id));
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "section_delete",
      sectionId: id,
      detail: existing.title,
      ...clientMeta(req),
    });
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "DELETE /hujjatlar/sections/:id");
    res.status(503).json({ error: "Bo‘lim o‘chirilmadi" });
  }
});

/** POST /hujjatlar/folders — papka / ichki papka */
router.post("/hujjatlar/folders", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Papka qo‘shish faqat direktor/bosh admin uchun" });
      return;
    }
    const body = (req.body ?? {}) as {
      sectionId?: number;
      parentFolderId?: number | null;
      title?: string;
      description?: string;
      iconTone?: string;
      position?: number;
      slug?: string;
    };
    const title = String(body.title || "").trim();
    if (!title) {
      res.status(400).json({ error: "Papka nomi kerak" });
      return;
    }
    let sectionId = Number(body.sectionId);
    let parentFolderId =
      body.parentFolderId != null && Number(body.parentFolderId) > 0
        ? Number(body.parentFolderId)
        : null;
    if (parentFolderId != null && Number.isFinite(parentFolderId)) {
      const [parent] = await db
        .select()
        .from(documentFoldersTable)
        .where(eq(documentFoldersTable.id, parentFolderId))
        .limit(1);
      if (!parent) {
        res.status(404).json({ error: "Ota papka topilmadi" });
        return;
      }
      sectionId = parent.sectionId;
    }
    if (!Number.isFinite(sectionId) || sectionId <= 0) {
      res.status(400).json({ error: "Bo‘limni tanlang" });
      return;
    }
    const [section] = await db
      .select({ id: documentSectionsTable.id })
      .from(documentSectionsTable)
      .where(eq(documentSectionsTable.id, sectionId))
      .limit(1);
    if (!section) {
      res.status(404).json({ error: "Bo‘lim topilmadi" });
      return;
    }
    const iconTone = ICON_TONES.has(String(body.iconTone || ""))
      ? String(body.iconTone)
      : "blue";
    const slug = await uniqueFolderSlug(sectionId, slugifyTitle(body.slug || title));
    let position = Number(body.position);
    if (!Number.isFinite(position)) {
      const [max] = await db
        .select({ p: sql<number>`coalesce(max(${documentFoldersTable.position}), 0)` })
        .from(documentFoldersTable)
        .where(
          and(
            eq(documentFoldersTable.sectionId, sectionId),
            parentFolderId == null
              ? isNull(documentFoldersTable.parentFolderId)
              : eq(documentFoldersTable.parentFolderId, parentFolderId),
          ),
        );
      position = Number(max?.p || 0) + 1;
    }
    const [row] = await db
      .insert(documentFoldersTable)
      .values({
        sectionId,
        parentFolderId,
        slug,
        title,
        description: String(body.description || "").trim(),
        iconTone,
        position,
      })
      .returning();
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "folder_create",
      sectionId,
      folderId: row!.id,
      detail: title,
      ...clientMeta(req),
    });
    res.status(201).json({ ok: true, folder: row });
  } catch (err) {
    logger.error({ err }, "POST /hujjatlar/folders");
    res.status(503).json({ error: "Papka qo‘shilmadi" });
  }
});

/** PATCH /hujjatlar/folders/:id */
router.patch("/hujjatlar/folders/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Tahrirlash mumkin emas" });
      return;
    }
    const id = Number(req.params.id);
    const [existing] = await db
      .select()
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Papka topilmadi" });
      return;
    }
    const body = (req.body ?? {}) as {
      title?: string;
      description?: string;
      iconTone?: string;
      position?: number;
      slug?: string;
      parentFolderId?: number | null;
    };
    const title = body.title != null ? String(body.title).trim() : existing.title;
    if (!title) {
      res.status(400).json({ error: "Papka nomi bo‘sh bo‘lmasin" });
      return;
    }
    let parentFolderId = existing.parentFolderId ?? null;
    if (body.parentFolderId !== undefined) {
      if (body.parentFolderId == null || !(Number(body.parentFolderId) > 0)) {
        parentFolderId = null;
      } else {
        const pid = Number(body.parentFolderId);
        if (pid === id) {
          res.status(400).json({ error: "Papka o‘ziga bog‘lanmasin" });
          return;
        }
        const descendants = await collectDescendantFolderIds(id);
        if (descendants.includes(pid)) {
          res.status(400).json({ error: "Ichki papkaga ko‘chirib bo‘lmaydi" });
          return;
        }
        const [parent] = await db
          .select()
          .from(documentFoldersTable)
          .where(eq(documentFoldersTable.id, pid))
          .limit(1);
        if (!parent || parent.sectionId !== existing.sectionId) {
          res.status(400).json({ error: "Ota papka noto‘g‘ri" });
          return;
        }
        parentFolderId = pid;
      }
    }
    const iconTone =
      body.iconTone != null && ICON_TONES.has(String(body.iconTone))
        ? String(body.iconTone)
        : existing.iconTone;
    const slug =
      body.slug != null
        ? await uniqueFolderSlug(existing.sectionId, slugifyTitle(body.slug), id)
        : existing.slug;
    const [row] = await db
      .update(documentFoldersTable)
      .set({
        title,
        description:
          body.description != null ? String(body.description).trim() : existing.description,
        iconTone,
        position:
          body.position != null && Number.isFinite(Number(body.position))
            ? Number(body.position)
            : existing.position,
        slug,
        parentFolderId,
        updatedAt: new Date(),
      })
      .where(eq(documentFoldersTable.id, id))
      .returning();
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "folder_update",
      sectionId: existing.sectionId,
      folderId: id,
      detail: title,
      ...clientMeta(req),
    });
    res.json({ ok: true, folder: row });
  } catch (err) {
    logger.error({ err }, "PATCH /hujjatlar/folders/:id");
    res.status(503).json({ error: "Papka yangilanmadi" });
  }
});

/** DELETE /hujjatlar/folders/:id */
router.delete("/hujjatlar/folders/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "O‘chirish mumkin emas" });
      return;
    }
    const id = Number(req.params.id);
    const [existing] = await db
      .select()
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Papka topilmadi" });
      return;
    }
    const ids = await collectDescendantFolderIds(id);
    await softDeleteFilesInFolders(ids, user);
    // Avval ichki papkalar, keyin o‘zi — FK xatosiz
    for (const fid of [...ids].reverse()) {
      await db.delete(documentFoldersTable).where(eq(documentFoldersTable.id, fid));
    }
    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "folder_delete",
      sectionId: existing.sectionId,
      folderId: id,
      detail: existing.title,
      ...clientMeta(req),
    });
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "DELETE /hujjatlar/folders/:id");
    res.status(503).json({ error: "Papka o‘chirilmadi" });
  }
});

/** GET /hujjatlar/permissions */
router.get("/hujjatlar/permissions", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    await expireStaleGrants();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Ruxsatlarni boshqarish faqat direktor/bosh admin uchun" });
      return;
    }
    const rows = await db
      .select({
        id: documentPermissionsTable.id,
        userId: documentPermissionsTable.userId,
        sectionId: documentPermissionsTable.sectionId,
        folderId: documentPermissionsTable.folderId,
        canView: documentPermissionsTable.canView,
        canUpload: documentPermissionsTable.canUpload,
        canDownload: documentPermissionsTable.canDownload,
        validFrom: documentPermissionsTable.validFrom,
        validUntil: documentPermissionsTable.validUntil,
        status: documentPermissionsTable.status,
        note: documentPermissionsTable.note,
        grantedByName: documentPermissionsTable.grantedByName,
        grantedAt: documentPermissionsTable.grantedAt,
        userName: usersTable.fullName,
        userRole: usersTable.role,
        userLogin: usersTable.login,
        sectionTitle: documentSectionsTable.title,
        folderTitle: documentFoldersTable.title,
      })
      .from(documentPermissionsTable)
      .leftJoin(usersTable, eq(usersTable.id, documentPermissionsTable.userId))
      .leftJoin(
        documentSectionsTable,
        eq(documentSectionsTable.id, documentPermissionsTable.sectionId),
      )
      .leftJoin(
        documentFoldersTable,
        eq(documentFoldersTable.id, documentPermissionsTable.folderId),
      )
      .orderBy(desc(documentPermissionsTable.grantedAt));

    const users = (
      await db
        .select({
          id: usersTable.id,
          fullName: usersTable.fullName,
          role: usersTable.role,
          login: usersTable.login,
          status: usersTable.status,
        })
        .from(usersTable)
        .where(eq(usersTable.status, "active"))
        .orderBy(asc(usersTable.fullName))
    ).filter((u) => isHujjatGrantableRole(u.role));

    const sections = await db
      .select()
      .from(documentSectionsTable)
      .orderBy(asc(documentSectionsTable.position));
    const folders = await db
      .select()
      .from(documentFoldersTable)
      .orderBy(asc(documentFoldersTable.position));

    res.json({
      grants: rows,
      users,
      sections: sections.map((s) => ({
        id: s.id,
        title: s.title,
        folders: folders
          .filter((f) => f.sectionId === s.id)
          .map((f) => ({ id: f.id, title: f.title })),
      })),
    });
  } catch (err) {
    logger.error({ err }, "GET /hujjatlar/permissions");
    res.status(503).json({ error: "Ruxsatlar yuklanmadi" });
  }
});

/** POST /hujjatlar/permissions — yangi ruxsat */
router.post("/hujjatlar/permissions", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Ruxsat berish mumkin emas" });
      return;
    }
    const body = (req.body ?? {}) as {
      userId?: number;
      sectionId?: number | null;
      folderId?: number | null;
      canView?: boolean;
      canUpload?: boolean;
      canDownload?: boolean;
      validFrom?: string | null;
      validUntil?: string | null;
      days?: number | null;
      note?: string | null;
    };
    const targetUserId = Number(body.userId);
    if (!Number.isFinite(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: "Xodimni tanlang" });
      return;
    }
    const target = await loadUserBrief(targetUserId);
    if (!target) {
      res.status(404).json({ error: "Xodim topilmadi" });
      return;
    }
    if (!isHujjatGrantableRole(target.role)) {
      res.status(400).json({ error: "Hujjatlar ruxsati faqat ofis xodimlariga beriladi" });
      return;
    }

    let validUntil: Date | null = null;
    let validFrom: Date | null = body.validFrom ? new Date(body.validFrom) : new Date();
    if (body.validUntil) validUntil = new Date(body.validUntil);
    else if (body.days != null && Number(body.days) > 0) {
      validUntil = new Date(Date.now() + Number(body.days) * 86400_000);
    }

    const [row] = await db
      .insert(documentPermissionsTable)
      .values({
        userId: targetUserId,
        sectionId: body.sectionId != null ? Number(body.sectionId) : null,
        folderId: body.folderId != null ? Number(body.folderId) : null,
        canView: body.canView !== false,
        canUpload: Boolean(body.canUpload),
        canDownload: Boolean(body.canDownload),
        validFrom,
        validUntil,
        status: "active",
        note: body.note || null,
        grantedById: user.id,
        grantedByName: user.fullName || user.login || `user#${user.id}`,
      })
      .returning();

    await logHujjatAccess({
      userId: user.id,
      userName: user.fullName,
      action: "grant",
      sectionId: row!.sectionId,
      folderId: row!.folderId,
      detail: `${target.fullName} · view=${row!.canView} upload=${row!.canUpload} download=${row!.canDownload}`,
      ...clientMeta(req),
    });

    res.status(201).json({ ok: true, grant: row });
  } catch (err) {
    logger.error({ err }, "POST /hujjatlar/permissions");
    res.status(503).json({ error: "Ruxsat berilmadi" });
  }
});

/** POST /hujjatlar/permissions/:id/revoke */
router.post(
  "/hujjatlar/permissions/:id/revoke",
  requireAuth,
  async (req: AuthRequest, res): Promise<void> => {
    try {
      await ensureHujjatlarSchema();
      const user = await actorWithName(req);
      if (!hasFullHujjatAccess(user)) {
        res.status(403).json({ error: "Ruxsatni bekor qilish mumkin emas" });
        return;
      }
      const id = Number(req.params.id);
      await db
        .update(documentPermissionsTable)
        .set({
          status: "revoked",
          revokedAt: new Date(),
          revokedById: user.id,
          revokedByName: user.fullName || user.login || `user#${user.id}`,
        })
        .where(eq(documentPermissionsTable.id, id));
      res.json({ ok: true });
    } catch (err) {
      logger.error({ err }, "POST /hujjatlar/permissions/:id/revoke");
      res.status(503).json({ error: "Bekor qilinmadi" });
    }
  },
);

async function loadHujjatAuditLogs(limit: number, fileId: number | null) {
  const rows = await db
    .select({
      id: documentAccessLogsTable.id,
      fileId: documentAccessLogsTable.fileId,
      folderId: documentAccessLogsTable.folderId,
      sectionId: documentAccessLogsTable.sectionId,
      userId: documentAccessLogsTable.userId,
      userName: documentAccessLogsTable.userName,
      action: documentAccessLogsTable.action,
      detail: documentAccessLogsTable.detail,
      ip: documentAccessLogsTable.ip,
      createdAt: documentAccessLogsTable.createdAt,
      fileName: documentFilesTable.originalName,
      folderTitle: documentFoldersTable.title,
      sectionTitle: documentSectionsTable.title,
    })
    .from(documentAccessLogsTable)
    .leftJoin(documentFilesTable, eq(documentFilesTable.id, documentAccessLogsTable.fileId))
    .leftJoin(documentFoldersTable, eq(documentFoldersTable.id, documentAccessLogsTable.folderId))
    .leftJoin(documentSectionsTable, eq(documentSectionsTable.id, documentAccessLogsTable.sectionId))
    .where(fileId ? eq(documentAccessLogsTable.fileId, fileId) : sql`true`)
    .orderBy(desc(documentAccessLogsTable.createdAt))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    fileId: r.fileId,
    folderId: r.folderId,
    sectionId: r.sectionId,
    userId: r.userId,
    userName: r.userName,
    action: r.action,
    actionLabel: hujjatAuditActionLabel(r.action),
    detail: r.detail,
    ip: r.ip,
    fileName: r.fileName,
    folderTitle: r.folderTitle,
    sectionTitle: r.sectionTitle,
    createdAt: r.createdAt?.toISOString?.() || r.createdAt,
  }));
}

/** GET /hujjatlar/audit — kim ko‘rdi / yukladi */
router.get("/hujjatlar/audit", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Audit faqat direktor/bosh admin uchun" });
      return;
    }
    const limit = Math.min(5000, Math.max(20, Number(req.query.limit) || 500));
    const fileId = Number(req.query.fileId) || null;
    const logs = await loadHujjatAuditLogs(limit, fileId);
    res.json({ logs, total: logs.length });
  } catch (err) {
    logger.error({ err }, "GET /hujjatlar/audit");
    res.status(503).json({ error: "Audit yuklanmadi" });
  }
});

/** GET /hujjatlar/audit/export?format=xlsx|pdf — to‘liq jurnal */
router.get("/hujjatlar/audit/export", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureHujjatlarSchema();
    const user = await actorWithName(req);
    if (!hasFullHujjatAccess(user)) {
      res.status(403).json({ error: "Audit faqat direktor/bosh admin uchun" });
      return;
    }
    const format = String(req.query.format || "xlsx").toLowerCase();
    const download = String(req.query.download || "") === "1";
    const logs = await loadHujjatAuditLogs(5000, null);
    const rows = logs.map((r) => ({
      createdAt: String(r.createdAt || ""),
      userName: r.userName || `user#${r.userId}`,
      actionLabel: r.actionLabel,
      sectionTitle: r.sectionTitle || "—",
      folderTitle: r.folderTitle || "—",
      fileName: r.fileName || "—",
      detail: r.detail || "—",
      ip: r.ip || "—",
    }));
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "pdf") {
      const buf = await buildHujjatAuditPdf(rows);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(`hujjatlar-audit-${stamp}.pdf`)}`,
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.send(buf);
      return;
    }
    const buf = await buildHujjatAuditXlsx(rows);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(`hujjatlar-audit-${stamp}.xlsx`)}`,
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.send(buf);
  } catch (err) {
    logger.error({ err }, "GET /hujjatlar/audit/export");
    res.status(503).json({ error: "Audit eksport qilinmadi" });
  }
});

export default router;
