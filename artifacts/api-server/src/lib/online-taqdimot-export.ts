import ExcelJS from "exceljs";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFont } from "./discipline-pdf";

export type OnlineTaqdimotLessonStat = {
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
};

export type OnlineTaqdimotPersonRow = {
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

export type OnlineTaqdimotDetailRow = {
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

export type OnlineTaqdimotReport = {
  generatedAt: string;
  filterLabel: string;
  audience: number;
  entered: number;
  notEntered: number;
  videoDonePeople: number;
  passedPeople: number;
  finishedPeople: number;
  lessons: OnlineTaqdimotLessonStat[];
  people: OnlineTaqdimotPersonRow[];
  details: OnlineTaqdimotDetailRow[];
};

export type OnlineTaqdimotReportFilter = {
  q?: string;
  view?: "all" | "seen" | "unseen";
  lessonId?: number;
  role?: string;
  branch?: string;
};

function personViewed(report: OnlineTaqdimotReport, userId: number, lessonId?: number) {
  const rows = report.details.filter((row) => row.userId === userId && (!lessonId || row.lessonId === lessonId));
  if (lessonId) return rows.some((row) => row.viewed);
  return rows.some((row) => row.viewed) || Boolean(report.people.find((person) => person.userId === userId)?.entered);
}

export function filterOnlineTaqdimotReport(report: OnlineTaqdimotReport, filter: OnlineTaqdimotReportFilter): OnlineTaqdimotReport {
  const q = String(filter.q || "").trim().toLowerCase();
  const view = filter.view === "seen" || filter.view === "unseen" ? filter.view : "all";
  const lessonId = filter.lessonId && filter.lessonId > 0 ? filter.lessonId : undefined;
  const role = String(filter.role || "").trim();
  const branch = String(filter.branch || "").trim();
  const people = report.people
    .filter((person) => {
      if (q && !`${person.fullName} ${person.roleLabel} ${person.branch} ${person.phase}`.toLowerCase().includes(q)) return false;
      if (role && person.roleLabel !== role) return false;
      if (branch && person.branch !== branch) return false;
      const seen = personViewed(report, person.userId, lessonId);
      if (view === "seen" && !seen) return false;
      if (view === "unseen" && seen) return false;
      return true;
    })
    .map((person) => ({ ...person, entered: personViewed(report, person.userId, lessonId) }));
  const ids = new Set(people.map((person) => person.userId));
  const details = report.details.filter((row) => ids.has(row.userId) && (!lessonId || row.lessonId === lessonId));
  const lessons = report.lessons
    .filter((lesson) => !lessonId || lesson.id === lessonId)
    .map((lesson) => {
      const rows = details.filter((row) => row.lessonId === lesson.id);
      return {
        ...lesson,
        videoWatchers: rows.filter((row) => row.videoPercent > 0 || row.videoDone === "Ha").length,
        videoDone: rows.filter((row) => row.videoDone === "Ha").length,
        slidesOpened: rows.filter((row) => row.slidesOpened === "Ha").length,
        testTakers: rows.filter((row) => row.testAttempts > 0).length,
        passed: rows.filter((row) => row.testResult === "Topdi").length,
        failed: rows.filter((row) => row.testResult === "Topolmadi").length,
        notStarted: rows.filter((row) => !row.viewed).length,
      };
    });
  const labels = [
    view === "seen" ? "Faqat ko‘rganlar" : view === "unseen" ? "Faqat ko‘rmaganlar" : "Barcha xodimlar",
    lessonId ? report.lessons.find((lesson) => lesson.id === lessonId)?.title || "Tanlangan dars" : "",
    role,
    branch,
    q ? `Qidiruv: ${q}` : "",
  ].filter(Boolean);
  return {
    ...report,
    filterLabel: labels.join(" · "),
    audience: people.length,
    entered: people.filter((person) => personViewed(report, person.userId, lessonId)).length,
    notEntered: people.filter((person) => !personViewed(report, person.userId, lessonId)).length,
    videoDonePeople: people.filter((person) => details.some((row) => row.userId === person.userId && row.videoDone === "Ha")).length,
    passedPeople: people.filter((person) => {
      const rows = details.filter((row) => row.userId === person.userId);
      return rows.length > 0 && rows.every((row) => row.testResult === "Topdi");
    }).length,
    finishedPeople: people.filter((person) => person.finished).length,
    lessons,
    people,
    details,
  };
}

function stamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function header(sheet: ExcelJS.Worksheet, argb = "FF0F766E") {
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
  sheet.getRow(1).alignment = { vertical: "middle", wrapText: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

export async function buildOnlineTaqdimotXlsx(report: OnlineTaqdimotReport) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "VAKSINA HR";
  wb.created = new Date();

  const sum = wb.addWorksheet("Xulosa");
  sum.columns = [
    { header: "Ko‘rsatkich", key: "k", width: 42 },
    { header: "Qiymat", key: "v", width: 28 },
  ];
  header(sum);
  const summaryRows: Array<[string, string | number]> = [
    ["Hisobot vaqti", stamp(report.generatedAt)],
    ["Filter", report.filterLabel || "Barcha xodimlar"],
    ["Jami xodim (farmasevt, mudir, stajyor)", report.audience],
    ["Ko‘rganlar", report.entered],
    ["Ko‘rmaganlar", report.notEntered],
    ["Kamida 1 videoni oxirigacha ko‘rganlar", report.videoDonePeople],
    ["Barcha majburiy/nashr darslarni topshirganlar", report.passedPeople],
    ["Darsliklar soni", report.lessons.length],
  ];
  for (const [k, v] of summaryRows) sum.addRow({ k, v });

  sum.addRow({});
  sum.addRow({ k: "Dars", v: "Ko‘rsatkichlar" }).font = { bold: true };
  for (const lesson of report.lessons) {
    sum.addRow({
      k: lesson.title,
      v: `Video ko‘rgan: ${lesson.videoWatchers} · 100%: ${lesson.videoDone} · slayd: ${lesson.slidesOpened} · test: ${lesson.testTakers} · o‘tdi: ${lesson.passed} · o‘tmadi: ${lesson.failed} · boshlamagan: ${lesson.notStarted}`,
    });
  }

  const people = wb.addWorksheet("Xodimlar");
  people.columns = [
    { header: "F.I.Sh.", key: "fullName", width: 28 },
    { header: "Lavozim", key: "roleLabel", width: 14 },
    { header: "Filial", key: "branch", width: 24 },
    { header: "Kirdi", key: "entered", width: 10 },
    { header: "Ko‘rilgan darslar", key: "lessonsWatched", width: 16 },
    { header: "Jami darslar", key: "lessonsTotal", width: 14 },
    { header: "Video o‘rtacha %", key: "videoAvgPercent", width: 16 },
    { header: "Test ishlagan", key: "testsAttempted", width: 14 },
    { header: "Test topgan", key: "testsPassed", width: 13 },
    { header: "Test topolmagan", key: "testsFailed", width: 16 },
    { header: "Hozirgi bosqich", key: "phase", width: 22 },
    { header: "Yakunlagan", key: "finished", width: 14 },
    { header: "Telegram hisobot", key: "telegramSent", width: 16 },
    { header: "Oxirgi kirish", key: "lastSeen", width: 20 },
  ];
  header(people, "FF1D4ED8");
  for (const row of report.people) {
    people.addRow({
      ...row,
      entered: row.entered ? "Ha" : "Yo‘q",
      finished: row.finished ? "Ha" : "Yo‘q",
      telegramSent: row.telegramSent ? "Yuborilgan" : "Yo‘q",
      lastSeen: row.lastSeen ? stamp(row.lastSeen) : "—",
    });
  }
  people.autoFilter = { from: "A1", to: "N1" };

  const addPeopleSheet = (name: string, rows: OnlineTaqdimotPersonRow[], color: string) => {
    const sheet = wb.addWorksheet(name);
    sheet.columns = people.columns;
    header(sheet, color);
    for (const row of rows) {
      sheet.addRow({
        ...row,
        entered: row.entered ? "Ha" : "Yo‘q",
        finished: row.finished ? "Ha" : "Yo‘q",
        telegramSent: row.telegramSent ? "Yuborilgan" : "Yo‘q",
        lastSeen: row.lastSeen ? stamp(row.lastSeen) : "—",
      });
    }
    sheet.autoFilter = { from: "A1", to: "N1" };
  };
  addPeopleSheet("Ko‘rganlar", report.people.filter((row) => row.entered), "FF047857");
  addPeopleSheet("Ko‘rmaganlar", report.people.filter((row) => !row.entered), "FFB45309");

  const detail = wb.addWorksheet("Har bir dars");
  detail.columns = [
    { header: "F.I.Sh.", key: "fullName", width: 28 },
    { header: "Lavozim", key: "roleLabel", width: 14 },
    { header: "Filial", key: "branch", width: 22 },
    { header: "Dars", key: "lessonTitle", width: 32 },
    { header: "O‘tish bali", key: "passScore", width: 12 },
    { header: "Ko‘rgan", key: "viewed", width: 12 },
    { header: "Bosqich", key: "phase", width: 16 },
    { header: "Video %", key: "videoPercent", width: 12 },
    { header: "Video 100%", key: "videoDone", width: 12 },
    { header: "Slayd ochilgan", key: "slidesOpened", width: 14 },
    { header: "Test urinish", key: "testAttempts", width: 13 },
    { header: "Eng yaxshi ball", key: "bestScore", width: 15 },
    { header: "Test natijasi", key: "testResult", width: 16 },
  ];
  header(detail, "FF7C3AED");
  for (const row of report.details) {
    detail.addRow({ ...row, viewed: row.viewed ? "Ha" : "Yo‘q" });
  }
  detail.autoFilter = { from: "A1", to: "M1" };

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function fit(text: string, font: PDFFont, size: number, max: number) {
  const value = text || "—";
  if (font.widthOfTextAtSize(value, size) <= max) return value;
  let out = value;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}…`, size) > max) out = out.slice(0, -1);
  return `${out}…`;
}

type PdfCol = { title: string; w: number };

async function drawTable(
  doc: PDFDocument,
  font: PDFFont,
  bold: PDFFont,
  title: string,
  subtitle: string,
  cols: PdfCol[],
  rows: string[][],
) {
  const pageW = 841.89;
  const pageH = 595.28;
  const margin = 22;
  const rowH = 15;
  let page: PDFPage = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const drawHead = () => {
    page.drawText(title, { x: margin, y: y - 2, size: 12, font: bold, color: rgb(0.06, 0.3, 0.28) });
    page.drawText(subtitle, {
      x: pageW - margin - bold.widthOfTextAtSize(subtitle, 8),
      y: y,
      size: 8,
      font,
      color: rgb(0.35, 0.4, 0.46),
    });
    y -= 20;
    page.drawRectangle({
      x: margin,
      y: y - 4,
      width: pageW - margin * 2,
      height: 16,
      color: rgb(0.06, 0.46, 0.43),
    });
    let x = margin;
    for (const col of cols) {
      page.drawText(col.title, { x: x + 2, y, size: 7.5, font: bold, color: rgb(1, 1, 1) });
      x += col.w;
    }
    y -= 17;
  };

  drawHead();
  rows.forEach((row, index) => {
    if (y < margin + 8) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
      drawHead();
    }
    if (index % 2 === 0) {
      page.drawRectangle({
        x: margin,
        y: y - 3,
        width: pageW - margin * 2,
        height: rowH,
        color: rgb(0.95, 0.98, 0.97),
      });
    }
    let x = margin;
    row.forEach((cell, i) => {
      const col = cols[i]!;
      page.drawText(fit(cell, font, 7, col.w - 5), {
        x: x + 2,
        y,
        size: 7,
        font,
        color: rgb(0.1, 0.14, 0.2),
      });
      x += col.w;
    });
    y -= rowH;
  });
}

export async function buildOnlineTaqdimotPdf(report: OnlineTaqdimotReport) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFont("DejaVuSans.ttf"), { subset: true });
  const bold = await doc.embedFont(await readFont("DejaVuSans-Bold.ttf"), { subset: true });

  await drawTable(
    doc,
    font,
    bold,
    "VAKSINA HR  ·  Online taqdimot xulosasi",
    stamp(report.generatedAt),
    [
      { title: "Ko‘rsatkich", w: 420 },
      { title: "Qiymat", w: 370 },
    ],
    [
      ["Jami xodim (farmasevt, mudir, stajyor)", String(report.audience)],
      ["Filter", report.filterLabel || "Barcha xodimlar"],
      ["Ko‘rganlar", String(report.entered)],
      ["Ko‘rmaganlar", String(report.notEntered)],
      ["Kamida 1 videoni oxirigacha ko‘rganlar", String(report.videoDonePeople)],
      ["Barcha nashr darslarni topshirganlar", String(report.passedPeople)],
      ["Yakunlab, hisobotini yuborganlar", String(report.finishedPeople)],
      ...report.lessons.map((lesson) => [
        lesson.title,
        `Video: ${lesson.videoWatchers} · 100%: ${lesson.videoDone} · slayd: ${lesson.slidesOpened} · test: ${lesson.testTakers} · o‘tdi: ${lesson.passed} · o‘tmadi: ${lesson.failed}`,
      ]),
    ],
  );

  await drawTable(
    doc,
    font,
    bold,
    "VAKSINA HR  ·  Online taqdimot — xodimlar",
    `${report.people.length} xodim`,
    [
      { title: "F.I.Sh.", w: 130 },
      { title: "Lavozim", w: 62 },
      { title: "Filial", w: 90 },
      { title: "Kirdi", w: 36 },
      { title: "Dars", w: 42 },
      { title: "Video %", w: 48 },
      { title: "Test", w: 36 },
      { title: "O‘tdi", w: 36 },
      { title: "O‘tmadi", w: 48 },
      { title: "Bosqich", w: 90 },
      { title: "Oxirgi kirish", w: 172 },
    ],
    report.people.map((row) => [
      row.fullName,
      row.roleLabel,
      row.branch,
      row.entered ? "Ha" : "Yo‘q",
      `${row.lessonsWatched}/${row.lessonsTotal}`,
      `${row.videoAvgPercent}%`,
      String(row.testsAttempted),
      String(row.testsPassed),
      String(row.testsFailed),
      row.phase,
      row.lastSeen ? stamp(row.lastSeen) : "—",
    ]),
  );

  await drawTable(
    doc,
    font,
    bold,
    "VAKSINA HR  ·  Online taqdimot — har bir dars",
    `${report.details.length} qator`,
    [
      { title: "F.I.Sh.", w: 120 },
      { title: "Lavozim", w: 58 },
      { title: "Filial", w: 80 },
      { title: "Dars", w: 140 },
      { title: "Bosqich", w: 78 },
      { title: "Video %", w: 48 },
      { title: "100%", w: 36 },
      { title: "Slayd", w: 40 },
      { title: "Urinish", w: 46 },
      { title: "Ball", w: 36 },
      { title: "Natija", w: 108 },
    ],
    report.details.map((row) => [
      row.fullName,
      row.roleLabel,
      row.branch,
      row.lessonTitle,
      row.phase,
      `${row.videoPercent}%`,
      row.videoDone,
      row.slidesOpened,
      String(row.testAttempts),
      row.bestScore,
      row.testResult,
    ]),
  );

  return Buffer.from(await doc.save());
}
