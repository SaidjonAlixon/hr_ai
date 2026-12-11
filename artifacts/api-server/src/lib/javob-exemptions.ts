/**
 * Tasdiqlangan javob olish — davomat jarimasidan ozod qilish.
 */
import { and, eq, gte, inArray, like, lte } from "drizzle-orm";
import { attendanceRecordsTable, db, javobOlishRequestsTable } from "@workspace/db";
import { hmToMinutes } from "./shift-hours";

export type JavobExemption = {
  employeeId: number;
  workDate: string;
  fromHm: string;
  toHm: string;
  shiftStartHm: string;
  shiftEndHm: string;
  fullDay: boolean;
  durationMinutes: number;
};

export async function loadApprovedJavobExemptions(
  employeeIds: number[],
  dates: string[],
): Promise<Map<string, JavobExemption>> {
  const map = new Map<string, JavobExemption>();
  if (!employeeIds.length || !dates.length) return map;
  const rows = await db
    .select()
    .from(javobOlishRequestsTable)
    .where(
      and(
        inArray(javobOlishRequestsTable.employeeId, employeeIds),
        inArray(javobOlishRequestsTable.workDate, dates),
        eq(javobOlishRequestsTable.status, "approved"),
      ),
    );
  for (const r of rows) {
    const fullDay = r.fromHm === r.shiftStartHm && r.toHm === r.shiftEndHm;
    map.set(`${r.employeeId}|${r.workDate}`, {
      employeeId: r.employeeId,
      workDate: r.workDate,
      fromHm: r.fromHm,
      toHm: r.toHm,
      shiftStartHm: r.shiftStartHm,
      shiftEndHm: r.shiftEndHm,
      fullDay,
      durationMinutes: r.durationMinutes || Math.max(0, durationMin(r.fromHm, r.toHm)),
    });
  }
  return map;
}

export type ApprovedJavobExcuse = {
  employeeId: number;
  userId: number | null;
  workDate: string;
  fromHm: string;
  toHm: string;
  shiftStartHm?: string | null;
  shiftEndHm?: string | null;
  note: string;
  decisionNote?: string | null;
  decidedById: number | null;
  decidedAt: Date | null;
};

/**
 * Kunlik javob = tanlangan vaqt smenaning o‘zi (to‘liq kun) → butun kun Sababli.
 * Soatlik javob = smenaning bir qismi → kun Sababli bo‘lmaydi, faqat o‘sha soatga tushgan kechikish/erta ketish kechiriladi.
 * Smena vaqti yo‘q eski yozuvlar — to‘liq kun deb hisoblanadi (oldingi xulq).
 */
export function isFullDayJavobExcuse(
  row: Pick<ApprovedJavobExcuse, "fromHm" | "toHm" | "shiftStartHm" | "shiftEndHm">,
): boolean {
  if (!row.shiftStartHm || !row.shiftEndHm) return true;
  return row.fromHm === row.shiftStartHm && row.toHm === row.shiftEndHm;
}

/** Oldin soatlik javob butun kunni Sababli qilib qo‘ygan bo‘lsa — shu soat oralig‘idagi yozuvni tozalaydi. */
async function clearLegacyPartialExcuses(rows: ApprovedJavobExcuse[]): Promise<void> {
  for (const row of rows) {
    await db
      .update(attendanceRecordsTable)
      .set({
        excused: false,
        excuseNote: null,
        excusedById: null,
        excusedAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(attendanceRecordsTable.employeeId, row.employeeId),
          eq(attendanceRecordsTable.workDate, row.workDate),
          eq(attendanceRecordsTable.excused, true),
          like(attendanceRecordsTable.excuseNote, `Javob olish: %${row.fromHm}–${row.toHm}%`),
        ),
      );
  }
}

export function javobExcuseNote(row: {
  note: string;
  fromHm: string;
  toHm: string;
  decisionNote?: string | null;
}): string {
  const reason = String(row.note || "").trim();
  const extra = String(row.decisionNote || "").trim();
  const time = `${row.fromHm}–${row.toHm}`;
  const text = extra
    ? `Javob olish: ${reason}. ${time}. Izoh: ${extra}`
    : `Javob olish: ${reason}. ${time}`;
  return text.slice(0, 500);
}

/** HR (yoki yakuniy) tasdiqlagan javob olish — davomatda Sababli. Qo‘lda belgilangan Sababli ustidan yozilmaydi. */
export async function excuseAttendanceFromApprovedJavob(rows: ApprovedJavobExcuse[]): Promise<number> {
  const valid = rows.filter((row) => row.employeeId > 0 && /^\d{4}-\d{2}-\d{2}$/.test(row.workDate));
  const partial = valid.filter((row) => !isFullDayJavobExcuse(row));
  if (partial.length) await clearLegacyPartialExcuses(partial);
  const list = valid.filter((row) => isFullDayJavobExcuse(row));
  if (!list.length) return 0;
  const employeeIds = [...new Set(list.map((row) => row.employeeId))];
  const dates = [...new Set(list.map((row) => row.workDate))].sort();
  const existing = await db
    .select({
      id: attendanceRecordsTable.id,
      employeeId: attendanceRecordsTable.employeeId,
      workDate: attendanceRecordsTable.workDate,
      excused: attendanceRecordsTable.excused,
    })
    .from(attendanceRecordsTable)
    .where(
      and(
        inArray(attendanceRecordsTable.employeeId, employeeIds),
        gte(attendanceRecordsTable.workDate, dates[0]!),
        lte(attendanceRecordsTable.workDate, dates[dates.length - 1]!),
      ),
    );
  const byKey = new Map(existing.map((row) => [`${row.employeeId}|${row.workDate}`, row]));
  let marked = 0;
  for (const row of list) {
    const key = `${row.employeeId}|${row.workDate}`;
    const hit = byKey.get(key);
    if (hit?.excused) continue;
    const now = new Date();
    const payload = {
      excused: true,
      excuseNote: javobExcuseNote(row),
      excusedById: row.decidedById,
      excusedAt: row.decidedAt ?? now,
      updatedAt: now,
    };
    if (hit) {
      await db.update(attendanceRecordsTable).set(payload).where(eq(attendanceRecordsTable.id, hit.id));
      hit.excused = true;
    } else {
      const [inserted] = await db
        .insert(attendanceRecordsTable)
        .values({
          employeeId: row.employeeId,
          userId: row.userId,
          workDate: row.workDate,
          status: "absent",
          source: "manual",
          createdById: row.decidedById,
          ...payload,
        })
        .returning({ id: attendanceRecordsTable.id });
      if (inserted) {
        byKey.set(key, {
          id: inserted.id,
          employeeId: row.employeeId,
          workDate: row.workDate,
          excused: true,
        });
      }
    }
    marked += 1;
  }
  return marked;
}

/** Hisobotdan oldin: shu oralikdagi tasdiqlangan javob olishlarni Sababli qiladi. */
export async function syncApprovedJavobExcuses(
  employeeIds: number[],
  from: string,
  to: string,
): Promise<void> {
  const ids = [...new Set(employeeIds.filter((id) => Number.isFinite(id) && id > 0))];
  if (!ids.length || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return;
  const rows = await db
    .select({
      employeeId: javobOlishRequestsTable.employeeId,
      userId: javobOlishRequestsTable.userId,
      workDate: javobOlishRequestsTable.workDate,
      fromHm: javobOlishRequestsTable.fromHm,
      toHm: javobOlishRequestsTable.toHm,
      shiftStartHm: javobOlishRequestsTable.shiftStartHm,
      shiftEndHm: javobOlishRequestsTable.shiftEndHm,
      note: javobOlishRequestsTable.note,
      decisionNote: javobOlishRequestsTable.decisionNote,
      decidedById: javobOlishRequestsTable.decidedById,
      decidedAt: javobOlishRequestsTable.decidedAt,
    })
    .from(javobOlishRequestsTable)
    .where(
      and(
        inArray(javobOlishRequestsTable.employeeId, ids),
        gte(javobOlishRequestsTable.workDate, from),
        lte(javobOlishRequestsTable.workDate, to),
        eq(javobOlishRequestsTable.status, "approved"),
      ),
    );
  await excuseAttendanceFromApprovedJavob(rows);
}

function durationMin(fromHm: string, toHm: string) {
  let a = hmToMinutes(fromHm);
  let b = hmToMinutes(toHm);
  if (b <= a) b += 24 * 60;
  return b - a;
}

function fmtSignedMin(min: number) {
  const sign = min >= 0 ? "+" : "−";
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return h ? `${sign}${h}s ${m}d` : `${sign}${m}d`;
}

/** Kunlik metrikaga jarima imtiyozi qo‘llash */
/** Ikki oraliq kesishgan daqiqalar soni */
function overlapMin(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Smena boshidan berilgan vaqtgacha daqiqa (tungi smena uchun 24 soat bo‘yicha) */
function minutesFromShiftStart(hm: string, startMin: number): number {
  return (((hmToMinutes(hm) - startMin) % 1440) + 1440) % 1440;
}

export function applyJavobExemptionToMetrics<T extends {
  status: string;
  checkIn: string;
  missingCheckout?: boolean;
  lateArrivalMin: number;
  earlyLeaveMin: number;
  lateArrivalLabel: string;
  earlyLeaveLabel: string;
}>(metrics: T, ex: JavobExemption | undefined, graceMinutes = 15): T {
  if (!ex) return metrics;
  if (ex.fullDay) {
    return {
      ...metrics,
      status: "leave",
      lateArrivalMin: 0,
      earlyLeaveMin: 0,
      lateArrivalLabel: "—",
      earlyLeaveLabel: "—",
    };
  }

  // Soatlik javob: faqat tasdiqlangan soat oralig‘iga tushgan kechikish/erta ketish kechiriladi.
  // Qolgan ish vaqti oddiy qoida bo‘yicha hisoblanadi (kun Sababli emas).
  const startMin = hmToMinutes(ex.shiftStartHm);
  const shiftLen = minutesFromShiftStart(ex.shiftEndHm, startMin) || 1440;
  const wStart = minutesFromShiftStart(ex.fromHm, startMin);
  const wLen = (((hmToMinutes(ex.toHm) - hmToMinutes(ex.fromHm)) % 1440) + 1440) % 1440;
  const wEnd = wStart + wLen;
  const lateRaw = metrics.lateArrivalMin;
  const earlyRaw = metrics.earlyLeaveMin;
  // Kechikish: smena boshidan [0, lateRaw]; erta ketish: smena oxiridan [shiftLen - earlyRaw, shiftLen]
  const late = Math.max(0, lateRaw - overlapMin(0, lateRaw, wStart, wEnd));
  const early = Math.max(0, earlyRaw - overlapMin(shiftLen - earlyRaw, shiftLen, wStart, wEnd));
  let status = metrics.status;
  if (status === "late" && late <= graceMinutes) {
    status =
      metrics.checkIn && metrics.checkIn !== "—"
        ? metrics.missingCheckout
          ? "incomplete"
          : "present"
        : status;
  }
  if (status === "absent") {
    // Soatlik ruxsat — to‘liq yo‘qlikni leave qilmaymiz, lekin jarima daqiqalarini kamaytiramiz
  }

  return {
    ...metrics,
    status,
    lateArrivalMin: late,
    earlyLeaveMin: early,
    lateArrivalLabel: late ? fmtSignedMin(late) : "—",
    earlyLeaveLabel: early ? fmtSignedMin(early) : "—",
  };
}
