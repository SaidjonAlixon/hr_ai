/**
 * Online taqdimot — farmasevt, mudir va stajyor uchun umumiy darslar.
 * Tartib: YouTube video (100%) → Google Drive slayd → test.
 * Joylash, e’lon va hisobot: admin, asoschi, direktor.
 */
import { Router, type IRouter, type Response } from "express";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  employeesTable,
  onlineTaqdimotAnnouncesTable,
  onlineTaqdimotFinishTable,
  onlineTaqdimotProgressTable,
  onlineTaqdimotlarTable,
  usersTable,
  type OnlineTaqdimotQuestion,
} from "@workspace/db";
import type { AuthRequest } from "../middlewares/auth";
import { requireAuth } from "../middlewares/auth";
import { canManageSettings } from "../lib/roles";
import { parseYoutubeId } from "../lib/youtube-id";
import { parseDriveFileId } from "../lib/drive-id";
import { ensureOnlineTaqdimotSchema } from "../lib/online-taqdimot-schema";
import { isTelegramConfigured, publicAppUrl, sendMessage } from "../lib/telegram";
import { logger } from "../lib/logger";
import {
  buildOnlineTaqdimotPdf,
  buildOnlineTaqdimotXlsx,
  filterOnlineTaqdimotReport,
  type OnlineTaqdimotReport,
} from "../lib/online-taqdimot-export";

const router: IRouter = Router();

const LEARNER_ROLES = ["farmasevt", "mudir", "stajyor"] as const;
const ROLE_LABEL: Record<string, string> = {
  farmasevt: "Farmasevt",
  mudir: "Mudir",
  stajyor: "Stajyor",
};

type LessonRow = typeof onlineTaqdimotlarTable.$inferSelect;
type ProgressRow = typeof onlineTaqdimotProgressTable.$inferSelect;

function canLearn(role?: string | null) {
  return role === "farmasevt" || role === "mudir" || role === "stajyor";
}

function canPreview(role?: string | null) {
  return canLearn(role) || canManageSettings(role);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function slidesKindOf(url: string) {
  return /docs\.google\.com\/presentation\//i.test(url) ? "presentation" : "file";
}

function phaseOf(p: ProgressRow | undefined, hasQuestions: boolean): string {
  if (!p?.openedAt) return "Kirmagan";
  if (p.passed) return "O‘tdi";
  if (p.videoDone && p.slidesOpened) {
    if (hasQuestions && p.testAttempts > 0 && !p.passed) return "Test — o‘tmadi";
    return hasQuestions ? "Test" : "Slayd";
  }
  if (p.videoDone) return "Slayd";
  if ((p.videoPercent || 0) > 0 || p.testAttempts > 0) return "Video";
  return "Kirdi";
}

function publicQuestions(questions: OnlineTaqdimotQuestion[]) {
  return questions.map((q) => ({ id: q.id, text: q.text, options: q.options }));
}

function manageLesson(row: LessonRow) {
  return {
    id: row.id,
    position: row.position,
    title: row.title,
    description: row.description,
    youtubeUrl: row.youtubeUrl,
    youtubeId: row.youtubeId,
    slidesUrl: row.slidesUrl,
    driveFileId: row.driveFileId,
    slidesKind: row.slidesKind,
    questions: row.questionsJson || [],
    passScore: row.passScore,
    published: row.published,
    mandatory: row.mandatory,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseDraftQuestions(raw: unknown): OnlineTaqdimotQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, i) => {
    const q = item as Partial<OnlineTaqdimotQuestion>;
    const options = Array.isArray(q.options) ? q.options.map((o) => String(o || "").trim()) : ["", ""];
    const correctIndex = Number(q.correctIndex);
    return {
      id: String(q.id || `q-${i + 1}`),
      text: String(q.text || "").trim(),
      options: options.length ? options : ["", ""],
      correctIndex: Number.isInteger(correctIndex) && correctIndex >= 0 ? correctIndex : 0,
    };
  });
}

function parseQuestions(raw: unknown): OnlineTaqdimotQuestion[] | string {
  if (!Array.isArray(raw)) return "Savollar ro‘yxati noto‘g‘ri";
  const out: OnlineTaqdimotQuestion[] = [];
  for (const [i, item] of raw.entries()) {
    const q = item as Partial<OnlineTaqdimotQuestion>;
    const text = String(q.text || "").trim();
    const options = Array.isArray(q.options) ? q.options.map((o) => String(o || "").trim()).filter(Boolean) : [];
    const correctIndex = Number(q.correctIndex);
    if (!text) return `${i + 1}-savol matnini kiriting`;
    if (options.length < 2) return `${i + 1}-savolda kamida 2 ta variant bo‘lsin`;
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      return `${i + 1}-savolda to‘g‘ri javobni belgilang`;
    }
    out.push({
      id: String(q.id || `q-${i + 1}`),
      text,
      options,
      correctIndex,
    });
  }
  return out;
}

async function loadProgress(userId: number, lessonIds: number[]) {
  if (!lessonIds.length) return [] as ProgressRow[];
  return db
    .select()
    .from(onlineTaqdimotProgressTable)
    .where(
      and(
        eq(onlineTaqdimotProgressTable.userId, userId),
        inArray(onlineTaqdimotProgressTable.taqdimotId, lessonIds),
      ),
    );
}

async function upsertProgress(
  userId: number,
  taqdimotId: number,
  patch: Partial<typeof onlineTaqdimotProgressTable.$inferInsert>,
) {
  const now = new Date();
  const existing = await db
    .select()
    .from(onlineTaqdimotProgressTable)
    .where(
      and(
        eq(onlineTaqdimotProgressTable.userId, userId),
        eq(onlineTaqdimotProgressTable.taqdimotId, taqdimotId),
      ),
    )
    .limit(1);
  const row = existing[0];
  if (!row) {
    const inserted = await db
      .insert(onlineTaqdimotProgressTable)
      .values({
        userId,
        taqdimotId,
        openedAt: now,
        lastSeenAt: now,
        ...patch,
      })
      .returning();
    return inserted[0]!;
  }
  const updated = await db
    .update(onlineTaqdimotProgressTable)
    .set({ ...patch, lastSeenAt: now, openedAt: row.openedAt || now, updatedAt: now })
    .where(eq(onlineTaqdimotProgressTable.id, row.id))
    .returning();
  return updated[0]!;
}

async function buildMe(userId: number, role: string | undefined) {
  const lessons = await db
    .select()
    .from(onlineTaqdimotlarTable)
    .where(eq(onlineTaqdimotlarTable.published, true))
    .orderBy(asc(onlineTaqdimotlarTable.position), asc(onlineTaqdimotlarTable.id));
  const progress = await loadProgress(
    userId,
    lessons.map((l) => l.id),
  );
  const byId = new Map(progress.map((p) => [p.taqdimotId, p]));
  const items = lessons.map((lesson, index) => {
    const p = byId.get(lesson.id);
    const questions = lesson.questionsJson || [];
    const videoDone = Boolean(p?.videoDone);
    const prev = index === 0 ? null : lessons[index - 1];
    const prevProgress = prev ? byId.get(prev.id) : undefined;
    const prevDone = !prev || Boolean(prevProgress?.passed) || (!(prev.questionsJson || []).length && Boolean(prevProgress?.videoDone) && Boolean(prevProgress?.slidesOpened));
    return {
      id: lesson.id,
      number: index + 1,
      title: lesson.title,
      description: lesson.description,
      youtubeId: lesson.youtubeId || null,
      driveFileId: lesson.driveFileId || null,
      slidesKind: lesson.slidesKind || "file",
      slidesUrl: lesson.slidesUrl || "",
      passScore: lesson.passScore,
      mandatory: lesson.mandatory,
      questions: publicQuestions(questions),
      hasTest: questions.length > 0,
      locked: canLearn(role) ? !prevDone : false,
      state: {
        videoPercent: p?.videoPercent || 0,
        videoDone,
        slidesOpened: Boolean(p?.slidesOpened),
        testAttempts: p?.testAttempts || 0,
        lastScore: p?.lastScore ?? null,
        bestScore: p?.bestScore ?? null,
        passed: Boolean(p?.passed),
        testUnlocked: videoDone && Boolean(p?.slidesOpened),
        phase: phaseOf(p, questions.length > 0),
      },
    };
  });
  const passed = items.filter((l) => lessonDone(l)).length;
  const allPassed = items.length > 0 && passed === items.length;
  const finishRows = await db
    .select()
    .from(onlineTaqdimotFinishTable)
    .where(eq(onlineTaqdimotFinishTable.userId, userId))
    .limit(1);
  const finishRow = finishRows[0];
  const completed = Boolean(allPassed && finishRow);
  return {
    preview: !canLearn(role),
    mandatory: items.some((l) => l.mandatory),
    lessons: items,
    summary: {
      total: items.length,
      passed,
      percent: items.length ? Math.round((passed / items.length) * 100) : 0,
    },
    finish: {
      available: allPassed,
      completed,
      completedAt: completed ? finishRow!.completedAt.toISOString() : null,
      telegramSent: completed ? Boolean(finishRow?.telegramSent) : false,
      telegramError: completed ? finishRow?.telegramError || "" : "",
    },
    report: allPassed ? await buildPersonalReport(userId, items, byId) : null,
  };
}

function lessonDone(lesson: { hasTest: boolean; state: { passed: boolean; videoDone: boolean; slidesOpened: boolean } }) {
  return lesson.state.passed || (!lesson.hasTest && lesson.state.videoDone && lesson.state.slidesOpened);
}

async function learnerProfile(userId: number) {
  const users = await db
    .select({
      id: usersTable.id,
      fullName: usersTable.fullName,
      role: usersTable.role,
      telegramId: usersTable.telegramId,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  const user = users[0];
  const employees = await db
    .select({ location: employeesTable.location })
    .from(employeesTable)
    .where(eq(employeesTable.userId, userId))
    .limit(1);
  const branch = String(employees[0]?.location || "—").split("|")[0]?.trim() || "—";
  return {
    fullName: user?.fullName || "Xodim",
    roleLabel: ROLE_LABEL[user?.role || ""] || user?.role || "—",
    telegramId: String(user?.telegramId || "").trim(),
    branch,
  };
}

async function buildPersonalReport(
  userId: number,
  items: Array<{
    id: number;
    number: number;
    title: string;
    passScore: number;
    hasTest: boolean;
    state: {
      videoPercent: number;
      videoDone: boolean;
      slidesOpened: boolean;
      testAttempts: number;
      bestScore: number | null;
      lastScore: number | null;
      passed: boolean;
    };
  }>,
  byId: Map<number, ProgressRow>,
) {
  const profile = await learnerProfile(userId);
  const lessons = items.map((lesson) => {
    const p = byId.get(lesson.id);
    const bestScore = lesson.state.bestScore;
    return {
      number: lesson.number,
      title: lesson.title,
      passScore: lesson.passScore,
      videoPercent: lesson.state.videoPercent,
      videoDone: lesson.state.videoDone,
      slidesOpened: lesson.state.slidesOpened,
      testAttempts: lesson.state.testAttempts,
      bestScore,
      lastScore: lesson.state.lastScore,
      passed: lessonDone(lesson),
      result: lessonDone(lesson) ? "O‘tdi" : lesson.state.testAttempts > 0 ? "O‘tmadi" : "Topshirilmagan",
      videoDoneAt: p?.videoDoneAt?.toISOString() || null,
      passedAt: p?.passedAt?.toISOString() || null,
    };
  });
  const scores = lessons.map((lesson) => lesson.bestScore).filter((score): score is number => score != null);
  const averageScore = scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0;
  return {
    fullName: profile.fullName,
    roleLabel: profile.roleLabel,
    branch: profile.branch,
    generatedAt: new Date().toISOString(),
    lessonsTotal: lessons.length,
    lessonsPassed: lessons.filter((lesson) => lesson.passed).length,
    averageScore,
    lessons,
  };
}

function formatReportDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function personalReportText(report: Awaited<ReturnType<typeof buildPersonalReport>>) {
  const lines = [
    "<b>VAKSINA HR</b>",
    "Online taqdimot yakunlandi.",
    "",
    `Xodim: ${escapeHtml(report.fullName)}`,
    `Lavozim: ${escapeHtml(report.roleLabel)}`,
    `Filial: ${escapeHtml(report.branch)}`,
    `Sana: ${escapeHtml(formatReportDate(report.generatedAt))}`,
    "",
    `Darslar: ${report.lessonsPassed}/${report.lessonsTotal}`,
    `O‘rtacha ball: ${report.averageScore} / 100`,
    "",
  ];
  for (const lesson of report.lessons) {
    lines.push(
      `<b>${lesson.number}-dars. ${escapeHtml(lesson.title)}</b>`,
      `Video: ${lesson.videoDone ? "100%" : `${lesson.videoPercent}%`}`,
      `Taqdimot: ${lesson.slidesOpened ? "to‘liq ko‘rilgan" : "ko‘rilmagan"}`,
      `Test urinishlari: ${lesson.testAttempts}`,
      `Eng yaxshi ball: ${lesson.bestScore == null ? "—" : `${lesson.bestScore} / 100`}`,
      `O‘tish bali: ${lesson.passScore} ball`,
      `Natija: ${escapeHtml(lesson.result)}`,
      "",
    );
  }
  const text = lines.join("\n").trim();
  return text.length > 3900 ? `${text.slice(0, 3890)}\n…` : text;
}

async function previousLessonPassed(userId: number, lessonId: number) {
  const lessons = await db
    .select()
    .from(onlineTaqdimotlarTable)
    .where(eq(onlineTaqdimotlarTable.published, true))
    .orderBy(asc(onlineTaqdimotlarTable.position), asc(onlineTaqdimotlarTable.id));
  const index = lessons.findIndex((l) => l.id === lessonId);
  if (index <= 0) return true;
  const prev = lessons[index - 1]!;
  const progress = (await loadProgress(userId, [prev.id]))[0];
  if ((prev.questionsJson || []).length) return Boolean(progress?.passed);
  return Boolean(progress?.videoDone && progress?.slidesOpened);
}

async function requireLesson(id: number, res: Response, publishedOnly: boolean) {
  const rows = await db.select().from(onlineTaqdimotlarTable).where(eq(onlineTaqdimotlarTable.id, id)).limit(1);
  const lesson = rows[0];
  if (!lesson || (publishedOnly && !lesson.published)) {
    res.status(404).json({ error: "Taqdimot topilmadi" });
    return null;
  }
  return lesson;
}

router.get("/online-taqdimot/me", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!canPreview(req.userRole)) {
      res.status(403).json({ error: "Online taqdimot farmasevt, mudir va stajyor uchun" });
      return;
    }
    res.json(await buildMe(req.userId!, req.userRole));
  } catch (err) {
    logger.error({ err }, "GET /online-taqdimot/me");
    res.status(503).json({ error: "Taqdimot yuklanmadi" });
  }
});

router.post("/online-taqdimot/me/:id/open", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!canLearn(req.userRole)) {
      res.status(403).json({ error: "Faqat o‘quvchi ochadi" });
      return;
    }
    const lesson = await requireLesson(Number(req.params.id), res, true);
    if (!lesson) return;
    if (!(await previousLessonPassed(req.userId!, lesson.id))) {
      res.status(400).json({ error: "Keyingi bosqich oldingi test o‘tish balidan keyin ochiladi" });
      return;
    }
    await upsertProgress(req.userId!, lesson.id, {});
    res.json(await buildMe(req.userId!, req.userRole));
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/me/open");
    res.status(503).json({ error: "Kirish yozilmadi" });
  }
});

router.post("/online-taqdimot/me/:id/progress", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!canLearn(req.userRole)) {
      res.status(403).json({ error: "Faqat o‘quvchi" });
      return;
    }
    const lesson = await requireLesson(Number(req.params.id), res, true);
    if (!lesson) return;
    if (!(await previousLessonPassed(req.userId!, lesson.id))) {
      res.status(400).json({ error: "Keyingi bosqich oldingi test o‘tish balidan keyin ochiladi" });
      return;
    }
    const percent = Math.max(0, Math.min(100, Math.round(Number(req.body?.percent) || 0)));
    const current = await loadProgress(req.userId!, [lesson.id]);
    const prev = current[0]?.videoPercent || 0;
    await upsertProgress(req.userId!, lesson.id, {
      videoPercent: Math.max(prev, percent),
    });
    res.json({ ok: true, videoPercent: Math.max(prev, percent) });
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/me/progress");
    res.status(503).json({ error: "Progress saqlanmadi" });
  }
});

router.post("/online-taqdimot/me/:id/slides", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!canLearn(req.userRole)) {
      res.status(403).json({ error: "Faqat o‘quvchi" });
      return;
    }
    const lesson = await requireLesson(Number(req.params.id), res, true);
    if (!lesson) return;
    const current = await loadProgress(req.userId!, [lesson.id]);
    if (!(await previousLessonPassed(req.userId!, lesson.id))) {
      res.status(400).json({ error: "Keyingi bosqich oldingi test o‘tish balidan keyin ochiladi" });
      return;
    }
    if (!current[0]?.videoDone) {
      res.status(400).json({ error: "Taqdimotni to‘liq ko‘rish video tugagandan keyin belgilanadi" });
      return;
    }
    const questions = lesson.questionsJson || [];
    const now = new Date();
    const patch: Partial<typeof onlineTaqdimotProgressTable.$inferInsert> = {
      slidesOpened: true,
      slidesOpenedAt: current[0]?.slidesOpenedAt || now,
    };
    if (!questions.length) {
      patch.passed = true;
      patch.passedAt = current[0]?.passedAt || now;
      patch.bestScore = 100;
      patch.lastScore = 100;
    }
    await upsertProgress(req.userId!, lesson.id, patch);
    res.json(await buildMe(req.userId!, req.userRole));
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/me/slides");
    res.status(503).json({ error: "Slayd belgilanmadi" });
  }
});

router.post("/online-taqdimot/me/:id/complete-video", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!canLearn(req.userRole)) {
      res.status(403).json({ error: "Faqat o‘quvchi" });
      return;
    }
    const lesson = await requireLesson(Number(req.params.id), res, true);
    if (!lesson) return;
    if (!(await previousLessonPassed(req.userId!, lesson.id))) {
      res.status(400).json({ error: "Keyingi bosqich oldingi test o‘tish balidan keyin ochiladi" });
      return;
    }
    if (!(lesson.youtubeId || "").trim()) {
      res.status(400).json({ error: "Bu darsda video yo‘q" });
      return;
    }
    const now = new Date();
    const current = await loadProgress(req.userId!, [lesson.id]);
    await upsertProgress(req.userId!, lesson.id, {
      videoPercent: 100,
      videoDone: true,
      videoDoneAt: current[0]?.videoDoneAt || now,
    });
    res.json(await buildMe(req.userId!, req.userRole));
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/me/complete-video");
    res.status(503).json({ error: "Video yakuni saqlanmadi" });
  }
});

router.post("/online-taqdimot/me/:id/test", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!canLearn(req.userRole)) {
      res.status(403).json({ error: "Faqat o‘quvchi" });
      return;
    }
    const lesson = await requireLesson(Number(req.params.id), res, true);
    if (!lesson) return;
    const questions = lesson.questionsJson || [];
    if (!questions.length) {
      res.status(400).json({ error: "Bu darsda test yo‘q" });
      return;
    }
    const current = (await loadProgress(req.userId!, [lesson.id]))[0];
    if (!(await previousLessonPassed(req.userId!, lesson.id))) {
      res.status(400).json({ error: "Keyingi bosqich oldingi test o‘tish balidan keyin ochiladi" });
      return;
    }
    if (!current?.videoDone) {
      res.status(400).json({ error: "Avval video darslikni 100% oxirigacha ko‘ring" });
      return;
    }
    if (!current.slidesOpened) {
      res.status(400).json({ error: "Test faqat taqdimot to‘liq ko‘rilgandan keyin ochiladi" });
      return;
    }
    const answers = (req.body?.answers || {}) as Record<string, number>;
    const unanswered = questions.filter((q) => !Number.isInteger(Number(answers[q.id])));
    if (unanswered.length) {
      res.status(400).json({ error: "Barcha savollarga javob bering" });
      return;
    }
    let correct = 0;
    for (const q of questions) {
      if (Number(answers[q.id]) === q.correctIndex) correct += 1;
    }
    const score = Math.round((correct / questions.length) * 100);
    const passed = score >= (lesson.passScore || 70);
    const now = new Date();
    const patch: Partial<typeof onlineTaqdimotProgressTable.$inferInsert> = {
      testAttempts: (current.testAttempts || 0) + 1,
      lastScore: score,
      bestScore: Math.max(current.bestScore ?? 0, score),
      passed: current.passed || passed,
      passedAt: current.passed ? current.passedAt : passed ? now : null,
      failedAttempts: (current.failedAttempts || 0) + (passed ? 0 : 1),
    };
    if (!passed) {
      patch.videoPercent = 0;
      patch.videoDone = false;
      patch.videoDoneAt = null;
      patch.slidesOpened = false;
      patch.slidesOpenedAt = null;
    }
    await upsertProgress(req.userId!, lesson.id, patch);
    res.json({
      result: { score, correct, total: questions.length, passed, passScore: lesson.passScore || 70 },
      ...(await buildMe(req.userId!, req.userRole)),
    });
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/me/test");
    res.status(503).json({ error: "Test saqlanmadi" });
  }
});

router.post("/online-taqdimot/me/finish", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!canLearn(req.userRole)) {
      res.status(403).json({ error: "Yakunlash faqat o‘quvchi uchun" });
      return;
    }
    const me = await buildMe(req.userId!, req.userRole);
    if (!me.finish.available || !me.report) {
      res.status(400).json({ error: "Yakunlash uchun barcha darslarni va testlarni o‘ting" });
      return;
    }
    const existing = await db
      .select()
      .from(onlineTaqdimotFinishTable)
      .where(eq(onlineTaqdimotFinishTable.userId, req.userId!))
      .limit(1);
    if (existing[0]?.telegramSent && me.finish.completed) {
      res.json(await buildMe(req.userId!, req.userRole));
      return;
    }

    const reportText = personalReportText(me.report);
    const profile = await learnerProfile(req.userId!);
    let telegramSent = false;
    let telegramError = "";
    if (!isTelegramConfigured()) {
      telegramError = "Telegram bot sozlanmagan";
    } else if (!profile.telegramId) {
      telegramError = "Telegram akkaunt ulanmagan";
    } else {
      try {
        await sendMessage(profile.telegramId, reportText, {
          parse_mode: "HTML",
          disable_web_page_preview: true,
        });
        telegramSent = true;
      } catch (err) {
        telegramError = err instanceof Error ? err.message : "Telegramga yuborilmadi";
        logger.error({ err }, "online-taqdimot finish telegram");
      }
    }

    const now = new Date();
    if (existing[0]) {
      await db
        .update(onlineTaqdimotFinishTable)
        .set({
          completedAt: now,
          telegramSent,
          telegramError,
          reportText,
          updatedAt: now,
        })
        .where(eq(onlineTaqdimotFinishTable.id, existing[0].id));
    } else {
      await db.insert(onlineTaqdimotFinishTable).values({
        userId: req.userId!,
        completedAt: now,
        telegramSent,
        telegramError,
        reportText,
      });
    }

    res.json({
      ...(await buildMe(req.userId!, req.userRole)),
      telegramSent,
      telegramError,
    });
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/me/finish");
    res.status(503).json({ error: "Yakunlash saqlanmadi" });
  }
});

function requireManager(req: AuthRequest, res: Response) {
  if (!canManageSettings(req.userRole)) {
    res.status(403).json({ error: "Online taqdimotni faqat admin boshqaradi" });
    return false;
  }
  return true;
}

router.get("/online-taqdimot/manage/:id/preview", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const lesson = await requireLesson(Number(req.params.id), res, false);
    if (!lesson) return;
    const questions = lesson.questionsJson || [];
    res.json({
      preview: true,
      counted: false,
      lesson: {
        id: lesson.id,
        title: lesson.title,
        description: lesson.description,
        youtubeId: lesson.youtubeId || null,
        driveFileId: lesson.driveFileId || null,
        slidesKind: lesson.slidesKind || "file",
        slidesUrl: lesson.slidesUrl || "",
        passScore: lesson.passScore,
        published: lesson.published,
        mandatory: lesson.mandatory,
        questions: publicQuestions(questions),
        hasTest: questions.length > 0,
      },
    });
  } catch (err) {
    logger.error({ err }, "GET /online-taqdimot/manage/preview");
    res.status(503).json({ error: "Dars ko‘rinishi yuklanmadi" });
  }
});

router.post("/online-taqdimot/manage/:id/preview-test", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const lesson = await requireLesson(Number(req.params.id), res, false);
    if (!lesson) return;
    const questions = lesson.questionsJson || [];
    if (!questions.length) {
      res.status(400).json({ error: "Bu darsda test yo‘q" });
      return;
    }
    const answers = (req.body?.answers || {}) as Record<string, number>;
    const unanswered = questions.filter((q) => !Number.isInteger(Number(answers[q.id])));
    if (unanswered.length) {
      res.status(400).json({ error: "Barcha savollarga javob bering" });
      return;
    }
    let correct = 0;
    for (const q of questions) {
      if (Number(answers[q.id]) === q.correctIndex) correct += 1;
    }
    const score = Math.round((correct / questions.length) * 100);
    const passScore = lesson.passScore || 70;
    res.json({
      counted: false,
      result: { score, correct, total: questions.length, passed: score >= passScore, passScore },
    });
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/manage/preview-test");
    res.status(503).json({ error: "Test tekshirilmadi" });
  }
});

router.get("/online-taqdimot/manage", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const lessons = await db
      .select()
      .from(onlineTaqdimotlarTable)
      .orderBy(asc(onlineTaqdimotlarTable.position), asc(onlineTaqdimotlarTable.id));
    const announces = await db
      .select()
      .from(onlineTaqdimotAnnouncesTable)
      .orderBy(sql`${onlineTaqdimotAnnouncesTable.id} DESC`)
      .limit(8);
    res.json({
      lessons: lessons.map(manageLesson),
      announces: announces.map((a) => ({
        id: a.id,
        mode: a.mode,
        message: a.message,
        taqdimotId: a.taqdimotId,
        targetCount: a.targetCount,
        sentCount: a.sentCount,
        failedCount: a.failedCount,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    logger.error({ err }, "GET /online-taqdimot/manage");
    res.status(503).json({ error: "Boshqaruv yuklanmadi" });
  }
});

function readLessonBody(body: Record<string, unknown>, res: Response) {
  const title = String(body.title || "").trim();
  const youtubeUrl = String(body.youtubeUrl || "").trim();
  const slidesUrl = String(body.slidesUrl || "").trim();
  const youtubeId = youtubeUrl ? parseYoutubeId(youtubeUrl) : "";
  const driveFileId = slidesUrl ? parseDriveFileId(slidesUrl) : "";
  const passScore = Math.round(Number(body.passScore) || 70);
  if (!title) {
    res.status(400).json({ error: "Dars nomini kiriting" });
    return null;
  }
  const published = Boolean(body.published);
  if (youtubeUrl && !youtubeId) {
    res.status(400).json({ error: "Video uchun to‘g‘ri YouTube havolasini kiriting" });
    return null;
  }
  if (slidesUrl && !driveFileId) {
    res.status(400).json({ error: "Slayd uchun Google Drive yoki Google Slides havolasini kiriting" });
    return null;
  }
  if (published && (!youtubeUrl || !youtubeId)) {
    res.status(400).json({ error: "Nashr qilish uchun YouTube havolasini kiriting" });
    return null;
  }
  if (published && (!slidesUrl || !driveFileId)) {
    res.status(400).json({ error: "Nashr qilish uchun Google Drive yoki Slides havolasini kiriting" });
    return null;
  }
  if (passScore < 1 || passScore > 100) {
    res.status(400).json({ error: "O‘tish bali 1–100 oralig‘ida bo‘lsin" });
    return null;
  }
  const questions = published ? parseQuestions(body.questions ?? []) : parseDraftQuestions(body.questions ?? []);
  if (typeof questions === "string") {
    res.status(400).json({ error: questions });
    return null;
  }
  if (published && !questions.length) {
    res.status(400).json({ error: "Nashr qilish uchun kamida 1 ta test savoli qo‘shing" });
    return null;
  }
  return {
    title,
    description: String(body.description || "").trim(),
    youtubeUrl,
    youtubeId,
    slidesUrl,
    driveFileId,
    slidesKind: slidesUrl ? slidesKindOf(slidesUrl) : "file",
    questionsJson: questions,
    passScore,
    published,
    mandatory: Boolean(body.mandatory),
  };
}

router.post("/online-taqdimot/manage", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const data = readLessonBody(req.body || {}, res);
    if (!data) return;
    const maxPos = await db
      .select({ n: sql<number>`coalesce(max(${onlineTaqdimotlarTable.position}), 0)` })
      .from(onlineTaqdimotlarTable);
    const inserted = await db
      .insert(onlineTaqdimotlarTable)
      .values({
        ...data,
        position: Number(maxPos[0]?.n || 0) + 1,
        createdById: req.userId,
        updatedById: req.userId,
      })
      .returning();
    res.json({ lesson: manageLesson(inserted[0]!) });
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/manage");
    res.status(503).json({ error: "Dars saqlanmadi" });
  }
});

router.patch("/online-taqdimot/manage/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const lesson = await requireLesson(Number(req.params.id), res, false);
    if (!lesson) return;
    const data = readLessonBody({ ...manageLesson(lesson), ...(req.body || {}) }, res);
    if (!data) return;
    const updated = await db
      .update(onlineTaqdimotlarTable)
      .set({ ...data, updatedById: req.userId, updatedAt: new Date() })
      .where(eq(onlineTaqdimotlarTable.id, lesson.id))
      .returning();
    res.json({ lesson: manageLesson(updated[0]!) });
  } catch (err) {
    logger.error({ err }, "PATCH /online-taqdimot/manage");
    res.status(503).json({ error: "Dars yangilanmadi" });
  }
});

router.delete("/online-taqdimot/manage/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const id = Number(req.params.id);
    await db.delete(onlineTaqdimotProgressTable).where(eq(onlineTaqdimotProgressTable.taqdimotId, id));
    await db.delete(onlineTaqdimotlarTable).where(eq(onlineTaqdimotlarTable.id, id));
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "DELETE /online-taqdimot/manage");
    res.status(503).json({ error: "Dars o‘chirilmadi" });
  }
});

router.post("/online-taqdimot/manage/reorder", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((n: unknown) => Number(n)).filter((n: number) => n > 0) : [];
    for (const [i, id] of ids.entries()) {
      await db.update(onlineTaqdimotlarTable).set({ position: i + 1 }).where(eq(onlineTaqdimotlarTable.id, id));
    }
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/manage/reorder");
    res.status(503).json({ error: "Tartib saqlanmadi" });
  }
});

async function announceTargets() {
  return db
    .select({
      id: usersTable.id,
      fullName: usersTable.fullName,
      role: usersTable.role,
      telegramId: usersTable.telegramId,
    })
    .from(usersTable)
    .where(and(inArray(usersTable.role, [...LEARNER_ROLES]), eq(usersTable.status, "active")));
}

router.post("/online-taqdimot/manage/announce", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const mode = String(req.body?.mode || "") === "mandatory" ? "mandatory" : "optional";
    const message = String(req.body?.message || "").trim();
    const taqdimotId = Number(req.body?.taqdimotId) || null;
    const published = await db
      .select()
      .from(onlineTaqdimotlarTable)
      .where(eq(onlineTaqdimotlarTable.published, true));
    if (!published.length) {
      res.status(400).json({ error: "Avval kamida bitta darsni nashr qiling" });
      return;
    }
    if (taqdimotId && !published.some((l) => l.id === taqdimotId)) {
      res.status(400).json({ error: "E’lon uchun nashr qilingan darsni tanlang" });
      return;
    }
    const mandatory = mode === "mandatory";
    if (taqdimotId) {
      await db
        .update(onlineTaqdimotlarTable)
        .set({ mandatory, updatedAt: new Date() })
        .where(eq(onlineTaqdimotlarTable.id, taqdimotId));
    } else {
      await db
        .update(onlineTaqdimotlarTable)
        .set({ mandatory, updatedAt: new Date() })
        .where(eq(onlineTaqdimotlarTable.published, true));
    }

    const targets = await announceTargets();
    const link = `${publicAppUrl() || "https://vaksinahr.uz"}/online-taqdimot`;
    const lessonTitle = taqdimotId ? published.find((l) => l.id === taqdimotId)?.title : "";
    const head = mandatory
      ? "Online taqdimot barcha uchun majburiy qilindi."
      : "Online taqdimot ixtiyoriy e’lon qilindi.";
    const text = [
      `<b>VAKSINA HR</b>`,
      escapeHtml(head),
      lessonTitle ? `Dars: ${escapeHtml(lessonTitle)}` : "Farmasevt, mudir va stajyorlar uchun.",
      message ? escapeHtml(message) : "",
      `Havola: ${escapeHtml(link)}`,
      mandatory ? "Iltimos, video, slayd va testni yakunlang." : "Imkoningiz bo‘lsa, taqdimotni ko‘rib chiqing.",
    ]
      .filter(Boolean)
      .join("\n");

    let sent = 0;
    let failed = 0;
    if (!isTelegramConfigured()) {
      failed = targets.length;
    } else {
      const withTg = targets.filter((u) => String(u.telegramId || "").trim());
      failed += targets.length - withTg.length;
      for (let i = 0; i < withTg.length; i += 8) {
        const batch = withTg.slice(i, i + 8);
        const results = await Promise.allSettled(
          batch.map((u) =>
            sendMessage(String(u.telegramId), text, {
              parse_mode: "HTML",
              disable_web_page_preview: false,
              reply_markup: { inline_keyboard: [[{ text: "Online taqdimotni ochish", url: link }]] },
            }),
          ),
        );
        for (const result of results) {
          if (result.status === "fulfilled") sent += 1;
          else failed += 1;
        }
      }
    }

    await db.insert(onlineTaqdimotAnnouncesTable).values({
      mode,
      message,
      taqdimotId,
      sentById: req.userId,
      targetCount: targets.length,
      sentCount: sent,
      failedCount: failed,
    });

    res.json({
      ok: true,
      mode,
      mandatory,
      targetCount: targets.length,
      sentCount: sent,
      failedCount: failed,
      link,
      telegramConfigured: isTelegramConfigured(),
    });
  } catch (err) {
    logger.error({ err }, "POST /online-taqdimot/manage/announce");
    res.status(503).json({ error: "E’lon yuborilmadi" });
  }
});

async function buildReport(): Promise<OnlineTaqdimotReport> {
  const lessons = await db
    .select()
    .from(onlineTaqdimotlarTable)
    .where(eq(onlineTaqdimotlarTable.published, true))
    .orderBy(asc(onlineTaqdimotlarTable.position), asc(onlineTaqdimotlarTable.id));
  const learners = await announceTargets();
  const learnerIds = learners.map((u) => u.id);
  const branches = learnerIds.length
    ? await db
        .select({ userId: employeesTable.userId, location: employeesTable.location })
        .from(employeesTable)
        .where(inArray(employeesTable.userId, learnerIds))
    : [];
  const branchByUser = new Map<number, string>();
  for (const row of branches) {
    if (row.userId && !branchByUser.has(row.userId)) {
      const branch = String(row.location || "—").split("|")[0]?.trim() || "—";
      branchByUser.set(row.userId, branch);
    }
  }
  const progress = learnerIds.length && lessons.length
    ? await db
        .select()
        .from(onlineTaqdimotProgressTable)
        .where(
          and(
            inArray(onlineTaqdimotProgressTable.userId, learnerIds),
            inArray(
              onlineTaqdimotProgressTable.taqdimotId,
              lessons.map((l) => l.id),
            ),
          ),
        )
    : [];
  const finishes = learnerIds.length
    ? await db
        .select()
        .from(onlineTaqdimotFinishTable)
        .where(inArray(onlineTaqdimotFinishTable.userId, learnerIds))
    : [];
  const finishByUser = new Map(finishes.map((row) => [row.userId, row]));
  const key = (userId: number, lessonId: number) => `${userId}:${lessonId}`;
  const progressMap = new Map(progress.map((p) => [key(p.userId, p.taqdimotId), p]));

  const people = learners.map((user) => {
    const rows = lessons.map((lesson) => progressMap.get(key(user.id, lesson.id)));
    const entered = rows.some((p) => Boolean(p?.openedAt));
    const lessonsWatched = rows.filter((p) => p?.videoDone).length;
    const percents = rows.map((p) => p?.videoPercent || 0);
    const videoAvgPercent = lessons.length
      ? Math.round(percents.reduce((a, b) => a + b, 0) / lessons.length)
      : 0;
    const testsAttempted = rows.reduce((sum, p) => sum + (p?.testAttempts || 0), 0);
    const testsPassed = rows.filter((p) => p?.passed).length;
    const testsFailed = rows.filter((p) => (p?.testAttempts || 0) > 0 && !p?.passed).length;
    const lastSeen = rows
      .map((p) => p?.lastSeenAt?.toISOString() || "")
      .filter(Boolean)
      .sort()
      .at(-1) || "";
    let phase = "Kirmagan";
    if (entered) {
      const current = lessons.find((lesson, i) => {
        const p = rows[i];
        const done = p?.passed || (!(lesson.questionsJson || []).length && p?.videoDone && p?.slidesOpened);
        return !done;
      });
      if (!current) phase = finishByUser.has(user.id) ? "Yakunlandi" : "Yakunlash kutilmoqda";
      else {
        const idx = lessons.findIndex((l) => l.id === current.id);
        phase = phaseOf(rows[idx], (current.questionsJson || []).length > 0);
      }
    }
    return {
      userId: user.id,
      fullName: user.fullName,
      roleLabel: ROLE_LABEL[user.role] || user.role,
      branch: branchByUser.get(user.id) || "—",
      entered,
      lessonsWatched,
      lessonsTotal: lessons.length,
      videoAvgPercent,
      testsAttempted,
      testsPassed,
      testsFailed,
      phase,
      lastSeen,
      finished: lessons.length > 0 && testsPassed === lessons.length && finishByUser.has(user.id),
      telegramSent: Boolean(finishByUser.get(user.id)?.telegramSent),
    };
  });

  const details = learners.flatMap((user) =>
    lessons.map((lesson) => {
      const p = progressMap.get(key(user.id, lesson.id));
      const attempts = p?.testAttempts || 0;
      return {
        userId: user.id,
        lessonId: lesson.id,
        fullName: user.fullName,
        roleLabel: ROLE_LABEL[user.role] || user.role,
        branch: branchByUser.get(user.id) || "—",
        lessonTitle: lesson.title,
        passScore: lesson.passScore,
        phase: phaseOf(p, (lesson.questionsJson || []).length > 0),
        viewed: Boolean(p?.openedAt || (p?.videoPercent || 0) > 0 || p?.videoDone || p?.slidesOpened || (p?.testAttempts || 0) > 0),
        videoPercent: p?.videoPercent || 0,
        videoDone: p?.videoDone ? "Ha" : "Yo‘q",
        slidesOpened: p?.slidesOpened ? "Ha" : "Yo‘q",
        testAttempts: attempts,
        bestScore: p?.bestScore == null ? "—" : String(p.bestScore),
        testResult: p?.passed ? "Topdi" : attempts > 0 ? "Topolmadi" : "Ishlamagan",
      };
    }),
  );

  const lessonStats = lessons.map((lesson) => {
    const rows = learners.map((user) => progressMap.get(key(user.id, lesson.id)));
    return {
      id: lesson.id,
      title: lesson.title,
      mandatory: lesson.mandatory,
      videoWatchers: rows.filter((p) => (p?.videoPercent || 0) > 0 || p?.videoDone).length,
      videoDone: rows.filter((p) => p?.videoDone).length,
      slidesOpened: rows.filter((p) => p?.slidesOpened).length,
      testTakers: rows.filter((p) => (p?.testAttempts || 0) > 0).length,
      passed: rows.filter((p) => p?.passed).length,
      failed: rows.filter((p) => (p?.testAttempts || 0) > 0 && !p?.passed).length,
      notStarted: rows.filter((p) => !p?.openedAt).length,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    filterLabel: "Barcha xodimlar",
    audience: learners.length,
    entered: people.filter((p) => p.entered).length,
    notEntered: people.filter((p) => !p.entered).length,
    videoDonePeople: people.filter((p) => p.lessonsWatched > 0).length,
    passedPeople: people.filter((p) => lessons.length > 0 && p.testsPassed === lessons.length).length,
    finishedPeople: people.filter((p) => p.finished).length,
    lessons: lessonStats,
    people: people.sort((a, b) => a.fullName.localeCompare(b.fullName, "uz")),
    details,
  };
}

router.get("/online-taqdimot/manage/stats", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    res.json(await buildReport());
  } catch (err) {
    logger.error({ err }, "GET /online-taqdimot/manage/stats");
    res.status(503).json({ error: "Statistika yuklanmadi" });
  }
});

router.get("/online-taqdimot/manage/stats/export", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await ensureOnlineTaqdimotSchema();
    if (!requireManager(req, res)) return;
    const format = String(req.query.format || "xlsx").toLowerCase();
    const viewRaw = String(req.query.view || "all");
    const report = filterOnlineTaqdimotReport(await buildReport(), {
      q: String(req.query.q || ""),
      view: viewRaw === "seen" || viewRaw === "unseen" ? viewRaw : "all",
      lessonId: Number(req.query.lessonId) || undefined,
      role: String(req.query.role || ""),
      branch: String(req.query.branch || ""),
    });
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "pdf") {
      const buf = await buildOnlineTaqdimotPdf(report);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename*=UTF-8''${encodeURIComponent(`online-taqdimot-${stamp}.pdf`)}`,
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.send(buf);
      return;
    }
    const buf = await buildOnlineTaqdimotXlsx(report);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(`online-taqdimot-${stamp}.xlsx`)}`,
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.send(buf);
  } catch (err) {
    logger.error({ err }, "GET /online-taqdimot/manage/stats/export");
    res.status(503).json({ error: "Hisobot yuklanmadi" });
  }
});

export default router;
