import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  bigint,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** Katta bo‘limlar: filial/bino, litsenziya, HR */
export const documentSectionsTable = pgTable(
  "document_sections",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("document_sections_slug_uidx").on(t.slug)],
);

/** Bo‘lim ichidagi papkalar (parent_folder_id — ichki papka) */
export const documentFoldersTable = pgTable(
  "document_folders",
  {
    id: serial("id").primaryKey(),
    sectionId: integer("section_id").notNull(),
    parentFolderId: integer("parent_folder_id"),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    iconTone: text("icon_tone").notNull().default("blue"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("document_folders_section_idx").on(t.sectionId),
    index("document_folders_parent_idx").on(t.parentFolderId),
    uniqueIndex("document_folders_section_slug_uidx").on(t.sectionId, t.slug),
  ],
);

/** Yuklangan fayllar — hash bilan, tahrir yo‘q */
export const documentFilesTable = pgTable(
  "document_files",
  {
    id: serial("id").primaryKey(),
    folderId: integer("folder_id").notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull().default("application/octet-stream"),
    ext: text("ext").notNull().default(""),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
    /** Siqishdan oldingi hajm (siqilmagan bo‘lsa null) */
    originalSizeBytes: bigint("original_size_bytes", { mode: "number" }),
    storageKey: text("storage_key").notNull(),
    fileUrl: text("file_url").notNull(),
    sha256: text("sha256").notNull(),
    uploadedById: integer("uploaded_by_id"),
    uploadedByName: text("uploaded_by_name"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedById: integer("deleted_by_id"),
    deletedByName: text("deleted_by_name"),
    /** Yangi versiya yuklanganda eski fayl arxivga tushadi */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedById: integer("archived_by_id"),
    archivedByName: text("archived_by_name"),
    replacedByFileId: integer("replaced_by_file_id"),
  },
  (t) => [
    index("document_files_folder_idx").on(t.folderId),
    index("document_files_sha_idx").on(t.sha256),
    index("document_files_uploaded_at_idx").on(t.uploadedAt),
  ],
);

/** Ruxsatlar: ko‘rish / yuklash / yuklab olish + muddat */
export const documentPermissionsTable = pgTable(
  "document_permissions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull(),
    sectionId: integer("section_id"),
    folderId: integer("folder_id"),
    canView: boolean("can_view").notNull().default(true),
    canUpload: boolean("can_upload").notNull().default(false),
    canDownload: boolean("can_download").notNull().default(false),
    validFrom: timestamp("valid_from", { withTimezone: true }),
    validUntil: timestamp("valid_until", { withTimezone: true }),
    status: text("status").notNull().default("active"),
    note: text("note"),
    grantedById: integer("granted_by_id"),
    grantedByName: text("granted_by_name"),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedById: integer("revoked_by_id"),
    revokedByName: text("revoked_by_name"),
  },
  (t) => [
    index("document_permissions_user_idx").on(t.userId),
    index("document_permissions_status_idx").on(t.status),
    index("document_permissions_section_idx").on(t.sectionId),
    index("document_permissions_folder_idx").on(t.folderId),
  ],
);

/** Kim ko‘rdi / yukladi / o‘chirdi */
export const documentAccessLogsTable = pgTable(
  "document_access_logs",
  {
    id: serial("id").primaryKey(),
    fileId: integer("file_id"),
    folderId: integer("folder_id"),
    sectionId: integer("section_id"),
    userId: integer("user_id").notNull(),
    userName: text("user_name"),
    action: text("action").notNull(),
    detail: text("detail"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("document_access_logs_file_idx").on(t.fileId),
    index("document_access_logs_user_idx").on(t.userId),
    index("document_access_logs_created_idx").on(t.createdAt),
  ],
);
