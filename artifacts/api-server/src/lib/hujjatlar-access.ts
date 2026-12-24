import { and, eq, sql } from "drizzle-orm";
import {
  db,
  documentPermissionsTable,
  documentFoldersTable,
  documentAccessLogsTable,
  usersTable,
} from "@workspace/db";
import { isBoshAdmin, isDirectorRole } from "./roles";

export type HujjatActor = {
  id: number;
  role?: string | null;
  login?: string | null;
  fullName?: string | null;
};

export type HujjatCaps = {
  fullAccess: boolean;
  canView: boolean;
  canUpload: boolean;
  canDownload: boolean;
  canDelete: boolean;
  canManageGrants: boolean;
};

export function hasFullHujjatAccess(user: HujjatActor | null | undefined): boolean {
  if (!user) return false;
  return isBoshAdmin(user) || isDirectorRole(user.role);
}

export async function getActiveGrants(userId: number) {
  const now = new Date();
  const rows = await db
    .select()
    .from(documentPermissionsTable)
    .where(
      and(
        eq(documentPermissionsTable.userId, userId),
        eq(documentPermissionsTable.status, "active"),
      ),
    );
  return rows.filter((g) => {
    if (g.validFrom && g.validFrom > now) return false;
    if (g.validUntil && g.validUntil < now) return false;
    return true;
  });
}

export async function resolveHujjatCaps(opts: {
  user: HujjatActor;
  sectionId?: number | null;
  folderId?: number | null;
}): Promise<HujjatCaps> {
  if (hasFullHujjatAccess(opts.user)) {
    return {
      fullAccess: true,
      canView: true,
      canUpload: true,
      canDownload: true,
      canDelete: true,
      canManageGrants: true,
    };
  }

  const grants = await getActiveGrants(opts.user.id);
  if (!grants.length) {
    return {
      fullAccess: false,
      canView: false,
      canUpload: false,
      canDownload: false,
      canDelete: false,
      canManageGrants: false,
    };
  }

  let sectionId = opts.sectionId ?? null;
  if (!sectionId && opts.folderId) {
    const [folder] = await db
      .select({ sectionId: documentFoldersTable.sectionId })
      .from(documentFoldersTable)
      .where(eq(documentFoldersTable.id, opts.folderId))
      .limit(1);
    sectionId = folder?.sectionId ?? null;
  }

  let canView = false;
  let canUpload = false;
  let canDownload = false;

  for (const g of grants) {
    const matchesAll = g.sectionId == null && g.folderId == null;
    const matchesFolder = opts.folderId != null && g.folderId === opts.folderId;
    // Bo‘lim ro‘yxati: shu bo‘limdagi istalgan papka grant ham yetarli
    const matchesSection =
      sectionId != null &&
      g.sectionId === sectionId &&
      (opts.folderId == null
        ? true
        : g.folderId == null || g.folderId === opts.folderId);
    if (!matchesFolder && !matchesSection && !matchesAll) continue;
    if (g.canView) canView = true;
    if (g.canUpload) canUpload = true;
    if (g.canDownload) canDownload = true;
  }

  return {
    fullAccess: false,
    canView,
    canUpload,
    canDownload,
    canDelete: false,
    canManageGrants: false,
  };
}

export async function userCanSeeHujjatlar(user: HujjatActor): Promise<boolean> {
  if (hasFullHujjatAccess(user)) return true;
  const grants = await getActiveGrants(user.id);
  return grants.some((g) => g.canView);
}

export async function logHujjatAccess(opts: {
  userId: number;
  userName?: string | null;
  action: string;
  fileId?: number | null;
  folderId?: number | null;
  sectionId?: number | null;
  detail?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}) {
  await db.insert(documentAccessLogsTable).values({
    userId: opts.userId,
    userName: opts.userName || null,
    action: opts.action,
    fileId: opts.fileId ?? null,
    folderId: opts.folderId ?? null,
    sectionId: opts.sectionId ?? null,
    detail: opts.detail || null,
    ip: opts.ip || null,
    userAgent: opts.userAgent || null,
  });
}

/** Hujjatlar ruxsati faqat ofis xodimlariga beriladi — dorixona, koordinator, o‘quvchi va Omborxona emas */
const HUJJAT_NON_OFFICE_ROLES = new Set([
  "farmasevt",
  "mudir",
  "stajyor",
  "oquvchi",
  "koordinator",
  "coordinator",
  "ombor",
  "ombor_rahbar",
]);

export function isHujjatGrantableRole(role?: string | null): boolean {
  return !HUJJAT_NON_OFFICE_ROLES.has(String(role || "").trim().toLowerCase());
}

export async function loadUserBrief(userId: number) {
  const [u] = await db
    .select({
      id: usersTable.id,
      fullName: usersTable.fullName,
      role: usersTable.role,
      login: usersTable.login,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  return u ?? null;
}

/** Muddat o‘tgan grantlarni expired qilish */
export async function expireStaleGrants(): Promise<number> {
  const result = await db.execute(sql`
    UPDATE document_permissions
    SET status = 'expired'
    WHERE status = 'active'
      AND valid_until IS NOT NULL
      AND valid_until < NOW()
  `);
  return Number((result as { rowCount?: number }).rowCount || 0);
}
