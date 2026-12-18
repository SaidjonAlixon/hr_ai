import ExcelJS from "exceljs";

const MAX_ROWS = 400;
const MAX_COLS = 40;

export type HujjatSheetPreview = {
  name: string;
  rows: string[][];
  truncated: boolean;
  totalRows: number;
  totalCols: number;
};

export const HUJJAT_SHEET_EXTS = new Set(["xlsx", "xls", "csv"]);

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value instanceof Date) {
    const iso = value.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.replace("T", " ").slice(0, 19);
  }
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || "").join("");
    }
    if ("text" in value && value.text != null) return String(value.text);
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
    if ("hyperlink" in value) return String(value.hyperlink || "");
    if ("formula" in value) return "";
    if ("error" in value) return String(value.error || "");
  }
  return String(value);
}

function trimGrid(rows: string[][]): { rows: string[][]; totalRows: number; totalCols: number; truncated: boolean } {
  const totalRows = rows.length;
  const totalCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const clipped = rows.slice(0, MAX_ROWS).map((row) => {
    const next = row.slice(0, MAX_COLS);
    while (next.length < Math.min(totalCols, MAX_COLS)) next.push("");
    return next;
  });
  return {
    rows: clipped,
    totalRows,
    totalCols,
    truncated: totalRows > MAX_ROWS || totalCols > MAX_COLS,
  };
}

function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const delimiter = source.split("\n")[0]?.includes(";") && !source.split("\n")[0]?.includes(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((item) => item.some((value) => value.trim()));
}

async function readXlsx(buffer: Buffer): Promise<HujjatSheetPreview[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheets: HujjatSheetPreview[] = [];
  workbook.eachSheet((sheet) => {
    const raw: string[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      const values: string[] = [];
      const width = Math.max(row.cellCount, sheet.columnCount || 0);
      for (let col = 1; col <= width; col += 1) {
        values.push(cellText(row.getCell(col).value));
      }
      raw.push(values);
    });
    const grid = trimGrid(raw);
    sheets.push({ name: sheet.name || `Varaq ${sheets.length + 1}`, ...grid });
  });
  return sheets;
}

export async function previewHujjatSheet(buffer: Buffer, ext: string): Promise<HujjatSheetPreview[]> {
  const kind = ext.toLowerCase();
  if (kind === "csv") {
    const grid = trimGrid(parseCsv(buffer.toString("utf8")));
    return [{ name: "CSV", ...grid }];
  }
  try {
    const sheets = await readXlsx(buffer);
    if (!sheets.length) return [{ name: "Varaq 1", rows: [], truncated: false, totalRows: 0, totalCols: 0 }];
    return sheets;
  } catch {
    if (kind === "xls") {
      throw new Error("Eski .xls faylni sahifada ochib bo‘lmadi. Uni .xlsx qilib saqlang yoki yuklab oling.");
    }
    throw new Error("Excel faylni ochib bo‘lmadi");
  }
}
