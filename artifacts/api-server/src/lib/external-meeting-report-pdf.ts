/**
 * Tashqi jonli suhbat — professional, tushunarli PDF hisobot.
 */
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFont } from "./discipline-pdf";
import type { ExtMeetingReport, ExtReportRow } from "./external-meetings";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 34;
const BOTTOM = 44;
const NAVY = rgb(0.04, 0.12, 0.22);
const TEAL = rgb(0.05, 0.45, 0.62);
const INK = rgb(0.06, 0.09, 0.16);
const MUTED = rgb(0.39, 0.45, 0.55);
const LINE = rgb(0.886, 0.91, 0.941);
const ZEBRA = rgb(0.973, 0.98, 0.988);
const WHITE = rgb(1, 1, 1);
const ACCENT = rgb(0.05, 0.45, 0.72);
const AMBER = rgb(0.72, 0.45, 0.05);
const GREEN = rgb(0.05, 0.45, 0.28);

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

/** Aniq format: 3 soat 16 daqiqa / 9 daqiqa / 1 daqiqa 59 soniya */
export function formatDurationUz(sec: number, opts?: { withSeconds?: boolean }): string {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const withSeconds = opts?.withSeconds ?? s < 3600;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} soat`);
  if (m > 0 || h > 0) parts.push(`${m} daqiqa`);
  if (withSeconds && (r > 0 || parts.length === 0)) parts.push(`${r} soniya`);
  if (!parts.length) return "0 daqiqa";
  return parts.join(" ");
}

function hm(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("uz-UZ", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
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

function roleLabel(role: string): string {
  if (role === "host") return "Admin";
  if (role === "cohost") return "Yordamchi admin";
  return "Ishtirokchi (mehmon)";
}

function accountLabel(g: ExtReportRow): string {
  if (g.accountType === "platform") return "Platforma akkaunti";
  return g.phone !== "—" ? `Mehmon · tel: ${g.phone}` : "Mehmon";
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
    page.drawText(fit(`VAKSINA HR · Tashqi suhbat hisoboti · ${meeting.code} · ${pageNo}-varaq`, font, 8, width), {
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

  // Header
  page.drawRectangle({ x: 0, y: PAGE_H - 82, width: PAGE_W, height: 82, color: NAVY });
  page.drawRectangle({ x: 0, y: PAGE_H - 82, width: 8, height: 82, color: TEAL });
  page.drawText(fit("VAKSINA HR · Tashqi jonli suhbat hisoboti", bold, 15, width), {
    x: M,
    y: PAGE_H - 30,
    size: 15,
    font: bold,
    color: WHITE,
  });
  page.drawText(fit("To‘liq qatnashuv, efir vaqti va kirish–chiqish tarixi", font, 9, width), {
    x: M,
    y: PAGE_H - 48,
    size: 9,
    font,
    color: rgb(0.78, 0.88, 0.94),
  });
  page.drawText(
    fit(
      `Yaratilgan: ${new Date().toLocaleString("uz-UZ", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })} · Kod: ${meeting.code}`,
      font,
      8.5,
      width,
    ),
    { x: M, y: PAGE_H - 66, size: 8.5, font, color: rgb(0.7, 0.82, 0.9) },
  );
  y = PAGE_H - 100;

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
  y -= 4;
  ensure(28);
  page.drawText(fit(`Tashkilotchi (admin): ${hostName}`, font, 10, width), {
    x: M,
    y: y - 11,
    size: 10,
    font,
    color: MUTED,
  });
  y -= 14;
  page.drawText(fit(`Sana: ${dayLabel(meeting.startedAt)}`, font, 10, width), {
    x: M,
    y: y - 11,
    size: 10,
    font,
    color: MUTED,
  });
  y -= 24;

  // Summary cards
  const cards = [
    { lab: "BOSHLANDI", val: hm(meeting.startedAt) },
    { lab: "TUGADI", val: hm(meeting.endedAt) },
    { lab: "EFIR DAVOMI", val: formatDurationUz(durationSeconds, { withSeconds: false }) },
    { lab: "QATNASHDI", val: `${totals.participants} kishi` },
  ];
  ensure(58);
  const gap = 8;
  const cardW = (width - gap * 3) / 4;
  cards.forEach((c, i) => {
    const x = M + i * (cardW + gap);
    page.drawRectangle({
      x,
      y: y - 50,
      width: cardW,
      height: 50,
      color: ZEBRA,
      borderColor: LINE,
      borderWidth: 1,
    });
    page.drawText(fit(c.lab, bold, 7, cardW - 10), { x: x + 7, y: y - 16, size: 7, font: bold, color: MUTED });
    page.drawText(fit(c.val, bold, 10, cardW - 10), { x: x + 7, y: y - 36, size: 10, font: bold, color: INK });
  });
  y -= 64;

  ensure(52);
  page.drawRectangle({
    x: M,
    y: y - 46,
    width: width,
    height: 46,
    color: rgb(0.94, 0.97, 1),
    borderColor: LINE,
    borderWidth: 1,
  });
  page.drawText(fit("Umumiy ko‘rsatkichlar", bold, 9, width - 16), {
    x: M + 8,
    y: y - 14,
    size: 9,
    font: bold,
    color: ACCENT,
  });
  page.drawText(
    fit(
      `Admin/yordamchi: ${totals.admins} · Mehmonlar: ${totals.guests} · Jami kirishlar: ${totals.totalEnters} · Qayta kirishlar: ${totals.totalReentries}`,
      font,
      8.5,
      width - 16,
    ),
    { x: M + 8, y: y - 28, size: 8.5, font, color: INK },
  );
  page.drawText(
    fit(
      `Efirda o‘rtacha: ${formatDurationUz(totals.avgAttendedSeconds)} · Jami efir vaqti (barcha): ${formatDurationUz(totals.totalAttendedSeconds)}`,
      font,
      8.5,
      width - 16,
    ),
    { x: M + 8, y: y - 40, size: 8.5, font, color: INK },
  );
  y -= 60;

  ensure(22);
  page.drawText(fit(`Ishtirokchilar batafsil · ${guests.length}`, bold, 12, width), {
    x: M,
    y: y - 12,
    size: 12,
    font: bold,
    color: ACCENT,
  });
  y -= 20;

  for (let i = 0; i < guests.length; i++) {
    const g = guests[i]!;
    const visitLines = Math.max(1, g.visits.length);
    const blockH = 78 + visitLines * 14;
    ensure(blockH + 8);

    page.drawRectangle({
      x: M,
      y: y - blockH,
      width: width,
      height: blockH,
      color: i % 2 === 0 ? ZEBRA : WHITE,
      borderColor: LINE,
      borderWidth: 1,
    });

    // Title row
    page.drawText(fit(`${i + 1}. ${g.displayName}`, bold, 11, width * 0.55), {
      x: M + 10,
      y: y - 16,
      size: 11,
      font: bold,
      color: INK,
    });
    page.drawText(fit(roleLabel(g.role), bold, 9, width * 0.35), {
      x: M + width * 0.58,
      y: y - 16,
      size: 9,
      font: bold,
      color: g.role === "host" ? AMBER : g.role === "cohost" ? ACCENT : MUTED,
    });

    page.drawText(fit(accountLabel(g), font, 8.5, width - 20), {
      x: M + 10,
      y: y - 30,
      size: 8.5,
      font,
      color: MUTED,
    });

    // Key metrics — clear labels
    const delay = formatDurationUz(g.joinedAfterMeetingSeconds, { withSeconds: g.joinedAfterMeetingSeconds < 3600 });
    const air = formatDurationUz(g.attendedSeconds);
    page.drawText(
      fit(
        `Birinchi kirish: ${hm(g.joinedAt)} · Oxirgi chiqish: ${hm(g.leftAt)} · Suhbat boshidan kechikish: ${delay}`,
        font,
        8.5,
        width - 20,
      ),
      { x: M + 10, y: y - 44, size: 8.5, font, color: INK },
    );
    page.drawText(
      fit(
        `Efirda turgan vaqt: ${air} (${g.airSharePercent}% efirdan) · Kirishlar: ${g.enterCount} marta · Chiqishlar: ${g.leaveCount} marta · Qayta kirish: ${g.reentryCount} marta`,
        font,
        8.5,
        width - 20,
      ),
      { x: M + 10, y: y - 58, size: 8.5, font, color: GREEN },
    );

    page.drawText(fit("Kirish–chiqish tarixi:", bold, 8, width - 20), {
      x: M + 10,
      y: y - 72,
      size: 8,
      font: bold,
      color: MUTED,
    });

    let vy = y - 84;
    if (!g.visits.length) {
      page.drawText(fit("· Ma’lumot saqlanmagan", font, 8, width - 28), {
        x: M + 14,
        y: vy,
        size: 8,
        font,
        color: MUTED,
      });
    } else {
      g.visits.forEach((v, vi) => {
        page.drawText(
          fit(
            `· ${vi + 1}-tashrif: ${hm(v.startedAt)} → ${hm(v.endedAt)} · ${formatDurationUz(v.durationSeconds)}`,
            font,
            8,
            width - 28,
          ),
          { x: M + 14, y: vy, size: 8, font, color: INK },
        );
        vy -= 14;
      });
    }

    y -= blockH + 8;
  }

  // Legend
  ensure(48);
  page.drawText(fit("Izohlar", bold, 10, width), { x: M, y: y - 12, size: 10, font: bold, color: ACCENT });
  y -= 18;
  const notes = [
    "Efir davomi — suhbat ochilganidan yopilgunicha bo‘lgan umumiy vaqt (soat va daqiqa).",
    "Efirda turgan vaqt — shu odam ichkarida bo‘lgan barcha tashriflar yig‘indisi.",
    "Kechikish — suhbat boshidan birinchi kirishgacha o‘tgan vaqt (60 daqiqadan keyin soatga o‘tkaziladi).",
    "Qayta kirish — birinchi kirishdan keyin yana necha marta qaytib kirgani.",
  ];
  for (const n of notes) {
    ensure(14);
    page.drawText(fit(`• ${n}`, font, 8, width), { x: M, y: y - 10, size: 8, font, color: MUTED });
    y -= 13;
  }
  y -= 8;

  if (messages.length) {
    ensure(22);
    page.drawText(fit(`Chat xabarlari · ${messages.length}`, bold, 12, width), {
      x: M,
      y: y - 12,
      size: 12,
      font: bold,
      color: ACCENT,
    });
    y -= 18;
    const chatLimit = messages.slice(0, 100);
    for (const m of chatLimit) {
      const lines = wrap(m.text, font, 9, width - 70, 2);
      ensure(14 + lines.length * 11);
      page.drawText(fit(hm(m.createdAt), bold, 8, 48), { x: M, y: y - 10, size: 8, font: bold, color: MUTED });
      page.drawText(fit(m.name, bold, 9, width - 70), { x: M + 52, y: y - 10, size: 9, font: bold, color: INK });
      y -= 12;
      for (const ln of lines) {
        page.drawText(ln, { x: M + 52, y: y - 10, size: 9, font, color: INK });
        y -= 11;
      }
      y -= 3;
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

  ensure(28);
  page.drawText(fit("Hisobot faqat admin va yordamchi admin uchun. Vaqtlar Toshkent (Asia/Tashkent) zonasi bo‘yicha.", font, 8, width), {
    x: M,
    y: y - 11,
    size: 8,
    font,
    color: MUTED,
  });

  footer();
  return Buffer.from(await doc.save());
}
