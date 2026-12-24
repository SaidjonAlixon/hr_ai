import ExcelJS from "exceljs";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFont } from "./discipline-pdf";

export type HujjatAuditExportRow = {
  createdAt: string;
  userName: string;
  actionLabel: string;
  sectionTitle: string;
  folderTitle: string;
  fileName: string;
  detail: string;
  ip: string;
};

const ACTION_LABEL: Record<string, string> = {
  view: "Ko‘rdi",
  download: "Yuklab oldi",
  upload: "Yukladi",
  delete: "O‘chirdi",
  archive: "Arxivladi",
  unarchive: "Arxivdan qaytardi",
  open_folder: "Papkani ochdi",
  grant: "Ruxsat berdi",
  section_create: "Bo‘lim yaratdi",
  section_update: "Bo‘limni o‘zgartirdi",
  section_delete: "Bo‘limni o‘chirdi",
  folder_create: "Papka yaratdi",
  folder_update: "Papkani o‘zgartirdi",
  folder_delete: "Papkani o‘chirdi",
};

export function hujjatAuditActionLabel(action: string) {
  return ACTION_LABEL[action] || action;
}

function stamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export async function buildHujjatAuditXlsx(rows: HujjatAuditExportRow[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "VAKSINA HR";
  const sheet = wb.addWorksheet("Audit", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Vaqt", key: "createdAt", width: 20 },
    { header: "Xodim", key: "userName", width: 24 },
    { header: "Harakat", key: "actionLabel", width: 22 },
    { header: "Bo‘lim", key: "sectionTitle", width: 32 },
    { header: "Papka", key: "folderTitle", width: 28 },
    { header: "Hujjat", key: "fileName", width: 32 },
    { header: "Izoh", key: "detail", width: 42 },
    { header: "IP", key: "ip", width: 18 },
  ];
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
  for (const row of rows) {
    sheet.addRow({
      createdAt: stamp(row.createdAt),
      userName: row.userName,
      actionLabel: row.actionLabel,
      sectionTitle: row.sectionTitle,
      folderTitle: row.folderTitle,
      fileName: row.fileName,
      detail: row.detail,
      ip: row.ip,
    });
  }
  sheet.autoFilter = { from: "A1", to: "H1" };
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

export async function buildHujjatAuditPdf(rows: HujjatAuditExportRow[]) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFont("DejaVuSans.ttf"), { subset: true });
  const bold = await doc.embedFont(await readFont("DejaVuSans-Bold.ttf"), { subset: true });
  const pageW = 841.89;
  const pageH = 595.28;
  const margin = 24;
  const cols = [
    { key: "createdAt" as const, title: "Vaqt", w: 92 },
    { key: "userName" as const, title: "Xodim", w: 100 },
    { key: "actionLabel" as const, title: "Harakat", w: 88 },
    { key: "sectionTitle" as const, title: "Bo‘lim", w: 130 },
    { key: "folderTitle" as const, title: "Papka", w: 120 },
    { key: "fileName" as const, title: "Hujjat", w: 130 },
    { key: "detail" as const, title: "Izoh", w: 133 },
  ];
  const rowH = 16;
  let page: PDFPage = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const drawHeader = () => {
    page.drawText("VAKSINA HR  ·  Hujjatlar auditi", {
      x: margin,
      y: y - 4,
      size: 12,
      font: bold,
      color: rgb(0.06, 0.3, 0.28),
    });
    page.drawText(`${rows.length} ta yozuv`, {
      x: pageW - margin - 70,
      y: y - 4,
      size: 9,
      font,
      color: rgb(0.35, 0.4, 0.46),
    });
    y -= 22;
    let x = margin;
    page.drawRectangle({
      x: margin,
      y: y - 4,
      width: pageW - margin * 2,
      height: 16,
      color: rgb(0.06, 0.46, 0.43),
    });
    for (const col of cols) {
      page.drawText(col.title, { x: x + 3, y, size: 8, font: bold, color: rgb(1, 1, 1) });
      x += col.w;
    }
    y -= 18;
  };

  drawHeader();
  rows.forEach((row, index) => {
    if (y < margin + 8) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
      drawHeader();
    }
    if (index % 2 === 0) {
      page.drawRectangle({
        x: margin,
        y: y - 4,
        width: pageW - margin * 2,
        height: rowH,
        color: rgb(0.95, 0.98, 0.97),
      });
    }
    let x = margin;
    const values = {
      createdAt: stamp(row.createdAt),
      userName: row.userName,
      actionLabel: row.actionLabel,
      sectionTitle: row.sectionTitle,
      folderTitle: row.folderTitle,
      fileName: row.fileName,
      detail: row.detail,
    };
    for (const col of cols) {
      page.drawText(fit(values[col.key], font, 7.5, col.w - 6), {
        x: x + 3,
        y,
        size: 7.5,
        font,
        color: rgb(0.1, 0.14, 0.2),
      });
      x += col.w;
    }
    y -= rowH;
  });

  return Buffer.from(await doc.save());
}
