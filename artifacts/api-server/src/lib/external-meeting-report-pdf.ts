/**
 * Tashqi jonli suhbat — professional PDF hisobot.
 */
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFont } from "./discipline-pdf";
import type { ExtMeetingReport } from "./external-meetings";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 36;
const BOTTOM = 42;
const NAVY = rgb(0.04, 0.12, 0.22);
const TEAL = rgb(0.05, 0.45, 0.62);
const INK = rgb(0.06, 0.09, 0.16);
const MUTED = rgb(0.39, 0.45, 0.55);
const LINE = rgb(0.886, 0.91, 0.941);
const ZEBRA = rgb(0.973, 0.98, 0.988);
const WHITE = rgb(1, 1, 1);
const ACCENT = rgb(0.05, 0.45, 0.72);
const AMBER = rgb(0.72, 0.45, 0.05);

function clean(s: string): string {
  return String(s || "")
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function fit(text: string, font: PDFFont, size: number, max: number): string {
  const t = clean(text) || "—";
  if (font.widthOfTextAtSize(t, size) <= max) return t;
  let s = t;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}…`, size) > max) s = s.slice(0, -1);
  return `${s}…`;
}

function wrap(text: string, font: PDFFont, size: number, max: number, lines = 3): string[] {
  const words = clean(text).split(" ").filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= max) cur = next;
    else {
      if (cur) out.push(cur);
      cur = w;
      if (out.length >= lines) break;
    }
  }
  if (cur && out.length < lines) out.push(cur);
  if (out.length > lines) {
    const rest = out.slice(lines - 1).join(" ");
    return [...out.slice(0, lines - 1), fit(rest, font, size, max)];
  }
  return out.length ? out.map((l) => fit(l, font, size, max)) : ["—"];
}

function hm(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("uz-UZ", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dayLabel(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("uz-UZ", {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "long",
    year: "numeric",
    weekday: "long",
  });
}

function spanLabel(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h} soat ${m} daq`;
  if (m > 0) return `${m} daqiqa${r > 0 ? ` ${r} son` : ""}`;
  return `${s} soniya`;
}

function roleLabel(role: string): string {
  if (role === "host") return "Admin";
  if (role === "cohost") return "Yordamchi";
  return "Ishtirokchi";
}

export async function renderExternalMeetingReportPdf(report: ExtMeetingReport): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFont("DejaVuSans.ttf"), { subset: true });
  const bold = await doc.embedFont(await readFont("DejaVuSans-Bold.ttf"), { subset: true });

  const width = PAGE_W - M * 2;
  const { meeting, hostName, durationSeconds, guests, messages, totals } = report;

  let page: PDFPage = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - M;
  let pageNo = 1;

  const footer = () => {
    page.drawText(fit(`VAKSINA HR · Tashqi suhbat · ${meeting.code} · ${pageNo}-varaq`, font, 8, width), {
      x: M,
      y: 18,
      size: 8,
      font,
      color: MUTED,
    });
  };

  const ensure = (need: number) => {
    if (y - need >= BOTTOM) return;
    footer();
    page = doc.addPage([PAGE_W, PAGE_H]);
    pageNo += 1;
    y = PAGE_H - M;
  };

  // Header band
  page.drawRectangle({ x: 0, y: PAGE_H - 78, width: PAGE_W, height: 78, color: NAVY });
  page.drawRectangle({ x: 0, y: PAGE_H - 78, width: 8, height: 78, color: TEAL });
  page.drawText(fit("VAKSINA HR · Tashqi jonli suhbat hisoboti", bold, 15, width), {
    x: M,
    y: PAGE_H - 32,
    size: 15,
    font: bold,
    color: WHITE,
  });
  page.drawText(
    fit(
      new Date().toLocaleString("uz-UZ", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      font,
      9,
      width,
    ),
    { x: M, y: PAGE_H - 52, size: 9, font, color: rgb(0.78, 0.88, 0.94) },
  );
  page.drawText(fit(`Kod: ${meeting.code}`, font, 9, width), {
    x: M,
    y: PAGE_H - 66,
    size: 9,
    font,
    color: rgb(0.7, 0.82, 0.9),
  });
  y = PAGE_H - 98;

  for (const ln of wrap(meeting.title, bold, 16, width, 3)) {
    ensure(20);
    page.drawText(ln, { x: M, y: y - 14, size: 16, font: bold, color: INK });
    y -= 18;
  }
  if (meeting.description) {
    for (const ln of wrap(meeting.description, font, 10, width, 3)) {
      ensure(14);
      page.drawText(ln, { x: M, y: y - 11, size: 10, font, color: MUTED });
      y -= 13;
    }
  }
  y -= 6;
  ensure(16);
  page.drawText(fit(`Tashkilotchi: ${hostName}`, font, 10, width), { x: M, y: y - 11, size: 10, font, color: MUTED });
  y -= 14;
  page.drawText(fit(`Sana: ${dayLabel(meeting.startedAt)}`, font, 10, width), {
    x: M,
    y: y - 11,
    size: 10,
    font,
    color: MUTED,
  });
  y -= 26;

  const cards = [
    { lab: "BOSHLANDI", val: hm(meeting.startedAt) },
    { lab: "TUGADI", val: hm(meeting.endedAt) },
    { lab: "DAVOMIYLIGI", val: spanLabel(durationSeconds) },
    { lab: "QATNASHDI", val: `${totals.participants}` },
  ];
  ensure(56);
  const gap = 8;
  const cardW = (width - gap * 3) / 4;
  cards.forEach((c, i) => {
    const x = M + i * (cardW + gap);
    page.drawRectangle({
      x,
      y: y - 48,
      width: cardW,
      height: 48,
      color: ZEBRA,
      borderColor: LINE,
      borderWidth: 1,
    });
    page.drawText(fit(c.lab, bold, 7, cardW - 12), { x: x + 8, y: y - 18, size: 7, font: bold, color: MUTED });
    page.drawText(fit(c.val, bold, 11, cardW - 12), { x: x + 8, y: y - 36, size: 11, font: bold, color: INK });
  });
  y -= 62;

  ensure(40);
  page.drawRectangle({
    x: M,
    y: y - 34,
    width: width,
    height: 34,
    color: rgb(0.94, 0.97, 1),
    borderColor: LINE,
    borderWidth: 1,
  });
  page.drawText(
    fit(
      `Admin/yordamchi: ${totals.admins} · Mehmonlar: ${totals.guests} · O‘rtacha qatnashuv: ${spanLabel(totals.avgAttendedSeconds)} · Jami qatnashuv vaqti: ${spanLabel(totals.totalAttendedSeconds)}`,
      font,
      8.5,
      width - 16,
    ),
    { x: M + 8, y: y - 21, size: 8.5, font, color: INK },
  );
  y -= 48;

  ensure(22);
  page.drawText(fit(`Ishtirokchilar · ${guests.length}`, bold, 12, width), {
    x: M,
    y: y - 12,
    size: 12,
    font: bold,
    color: ACCENT,
  });
  y -= 18;

  // Table header
  ensure(22);
  page.drawRectangle({ x: M, y: y - 18, width: width, height: 18, color: NAVY });
  const cols = [
    { t: "#", x: M + 4, w: 18 },
    { t: "Ism", x: M + 24, w: 130 },
    { t: "Telefon / akkaunt", x: M + 158, w: 110 },
    { t: "Rol", x: M + 272, w: 55 },
    { t: "Kirish", x: M + 330, w: 40 },
    { t: "+daq", x: M + 372, w: 36 },
    { t: "Chiqish", x: M + 410, w: 40 },
    { t: "Davomiylik", x: M + 452, w: 70 },
  ];
  for (const c of cols) {
    page.drawText(fit(c.t, bold, 7.5, c.w), { x: c.x, y: y - 12, size: 7.5, font: bold, color: WHITE });
  }
  y -= 22;

  for (let i = 0; i < guests.length; i++) {
    const g = guests[i]!;
    ensure(36);
    if (i % 2 === 0) {
      page.drawRectangle({ x: M, y: y - 32, width: width, height: 32, color: ZEBRA });
    }
    const share = durationSeconds > 0 ? Math.min(100, Math.round((g.attendedSeconds / durationSeconds) * 100)) : 0;
    page.drawText(fit(String(i + 1), font, 8, 16), { x: M + 4, y: y - 12, size: 8, font, color: MUTED });
    page.drawText(fit(g.displayName, bold, 9, 128), { x: M + 24, y: y - 12, size: 9, font: bold, color: INK });
    page.drawText(
      fit(g.phone !== "—" ? g.phone : g.accountType === "platform" ? "Platforma" : "Mehmon", font, 8, 108),
      { x: M + 158, y: y - 12, size: 8, font, color: MUTED },
    );
    page.drawText(fit(roleLabel(g.role), bold, 8, 52), {
      x: M + 272,
      y: y - 12,
      size: 8,
      font: bold,
      color: g.role === "host" ? AMBER : g.role === "cohost" ? ACCENT : INK,
    });
    page.drawText(fit(hm(g.joinedAt), font, 8, 38), { x: M + 330, y: y - 12, size: 8, font, color: INK });
    page.drawText(fit(`+${g.joinedAfterMeetingMinutes}d`, font, 8, 34), {
      x: M + 372,
      y: y - 12,
      size: 8,
      font,
      color: MUTED,
    });
    page.drawText(fit(hm(g.leftAt), font, 8, 38), { x: M + 410, y: y - 12, size: 8, font, color: INK });
    page.drawText(fit(`${spanLabel(g.attendedSeconds)} (${share}%)`, font, 8, 68), {
      x: M + 452,
      y: y - 12,
      size: 8,
      font,
      color: INK,
    });
    page.drawText(
      fit(
        `${g.accountType === "platform" ? "Platforma akkaunti" : "Mehmon"} · suhbat boshidan ${g.joinedAfterMeetingMinutes} daqiqadan keyin qo‘shilgan`,
        font,
        7.5,
        width - 28,
      ),
      { x: M + 24, y: y - 26, size: 7.5, font, color: MUTED },
    );
    y -= 36;
  }

  if (messages.length) {
    ensure(24);
    page.drawText(fit(`Chat · ${messages.length}`, bold, 12, width), {
      x: M,
      y: y - 12,
      size: 12,
      font: bold,
      color: ACCENT,
    });
    y -= 20;
    const chatLimit = messages.slice(0, 120);
    for (const m of chatLimit) {
      const lines = wrap(m.text, font, 9, width - 70, 3);
      ensure(16 + lines.length * 12);
      page.drawText(fit(hm(m.createdAt), bold, 8, 40), { x: M, y: y - 11, size: 8, font: bold, color: MUTED });
      page.drawText(fit(m.name, bold, 9, width - 70), { x: M + 48, y: y - 11, size: 9, font: bold, color: INK });
      y -= 14;
      for (const ln of lines) {
        page.drawText(ln, { x: M + 48, y: y - 10, size: 9, font, color: INK });
        y -= 12;
      }
      y -= 4;
    }
    if (messages.length > chatLimit.length) {
      ensure(14);
      page.drawText(fit(`… yana ${messages.length - chatLimit.length} xabar`, font, 8.5, width), {
        x: M,
        y: y - 10,
        size: 8.5,
        font,
        color: MUTED,
      });
      y -= 14;
    }
  }

  ensure(36);
  page.drawText(
    fit(
      "Hisobot avtomatik hisoblangan: qo‘shilish vaqti, suhbat boshidan kechikish (daqiqa), ichkarida o‘tirgan vaqt (soat/daqiqa) va ulushi.",
      font,
      8,
      width,
    ),
    { x: M, y: y - 11, size: 8, font, color: MUTED },
  );
  y -= 14;
  page.drawText(fit("Faqat admin va yordamchi admin yuklab olishi mumkin.", font, 8, width), {
    x: M,
    y: y - 11,
    size: 8,
    font,
    color: MUTED,
  });

  footer();
  return Buffer.from(await doc.save());
}
