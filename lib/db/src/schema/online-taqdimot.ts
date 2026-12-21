import {
  pgTable,
  text,
  serial,
  timestamp,
  integer,
  jsonb,
  boolean,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type OnlineTaqdimotQuestion = {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
};

export const onlineTaqdimotlarTable = pgTable(
  "online_taqdimotlar",
  {
    id: serial("id").primaryKey(),
    position: integer("position").notNull().default(0),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    youtubeUrl: text("youtube_url").notNull().default(""),
    youtubeId: text("youtube_id").notNull().default(""),
    slidesUrl: text("slides_url").notNull().default(""),
    driveFileId: text("drive_file_id").notNull().default(""),
    slidesKind: text("slides_kind").notNull().default("file"),
    questionsJson: jsonb("questions_json").$type<OnlineTaqdimotQuestion[]>().notNull().default([]),
    passScore: integer("pass_score").notNull().default(70),
    published: boolean("published").notNull().default(false),
    mandatory: boolean("mandatory").notNull().default(false),
    createdById: integer("created_by_id"),
    updatedById: integer("updated_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("online_taqdimotlar_pos_idx").on(t.position, t.id)],
);

export const onlineTaqdimotProgressTable = pgTable(
  "online_taqdimot_progress",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull(),
    taqdimotId: integer("taqdimot_id").notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    videoPercent: integer("video_percent").notNull().default(0),
    videoDone: boolean("video_done").notNull().default(false),
    videoDoneAt: timestamp("video_done_at", { withTimezone: true }),
    slidesOpened: boolean("slides_opened").notNull().default(false),
    slidesOpenedAt: timestamp("slides_opened_at", { withTimezone: true }),
    testAttempts: integer("test_attempts").notNull().default(0),
    lastScore: integer("last_score"),
    bestScore: integer("best_score"),
    passed: boolean("passed").notNull().default(false),
    passedAt: timestamp("passed_at", { withTimezone: true }),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("online_taqdimot_progress_user_lesson_uidx").on(t.userId, t.taqdimotId),
    index("online_taqdimot_progress_lesson_idx").on(t.taqdimotId),
  ],
);

export const onlineTaqdimotFinishTable = pgTable("online_taqdimot_finish", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
  telegramSent: boolean("telegram_sent").notNull().default(false),
  telegramError: text("telegram_error").notNull().default(""),
  reportText: text("report_text").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}, (t) => [uniqueIndex("online_taqdimot_finish_user_uidx").on(t.userId)]);

export const onlineTaqdimotAnnouncesTable = pgTable("online_taqdimot_announces", {
  id: serial("id").primaryKey(),
  mode: text("mode").notNull(),
  message: text("message").notNull().default(""),
  taqdimotId: integer("taqdimot_id"),
  sentById: integer("sent_by_id"),
  targetCount: integer("target_count").notNull().default(0),
  sentCount: integer("sent_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
