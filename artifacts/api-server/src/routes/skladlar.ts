/**
 * Skladlar — Tamojni sklad va Omborxona: xodimlar soni, ism-familiya, bugungi davomat, tug‘ilgan kun.
 * Ko‘radi: Skladlar bosh rahbari, Distribyutsiya HR, HR oilasi, admin/direktor/asoschi.
 */
import { Router, type IRouter } from "express";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { attendanceRecordsTable, db, employeesTable, usersTable } from "@workspace/db";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { isDirectorRole, isHrRole } from "../lib/roles";
import { ensureDepartmentByName } from "../lib/role-departments";
import { ensureTamojniSkladDepartmentId, TAMOJNI_SKLAD_DEPARTMENT_NAME } from "../lib/tamojni-sklad";
import { tashkentYmd } from "../lib/employment-span";
import { ROLE_LABEL_UZ } from "../lib/dept-staff";
import { logger } from "../lib/logger";
import { BIRTH_DATE_INVALID_MESSAGE, daysUntilBirthday, normalizeBirthDate } from "../lib/birth-date";
import {
  OMBOR_ROLES,
  OMBORXONA_DEPARTMENT_NAME,
  SKLADLAR_HEAD_TITLE,
  TAMOJNI_ROLES,
  isSkladlarHead,
} from "../lib/skladlar";

const router: IRouter = Router();

function canViewSkladlar(role?: string | null): boolean {
  const r = String(role || "").trim();
  return r === "admin" || isDirectorRole(r) || isHrRole(r) || r === "distrib_hr" || isSkladlarHead(r);
}

/** Tug‘ilgan kunni xodim kartasida kiritadi: bosh rahbar, Distribyutsiya HR, HR, admin */
function canEditStaffBirthDate(role?: string | null): boolean {
  return canViewSkladlar(role);
}

function hm(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toLocaleTimeString("uz-UZ", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit", hour12: false });
}

type SkladKey = "tamojni" | "omborxona";

router.get("/skladlar", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canViewSkladlar(req.userRole)) {
    res.status(403).json({ error: "Ruxsat yo‘q" });
    return;
  }
  try {
    const tamojniDeptId = await ensureTamojniSkladDepartmentId();
    const omborDeptId = await ensureDepartmentByName(OMBORXONA_DEPARTMENT_NAME);
    const today = tashkentYmd(new Date())!;

    const users = await db
      .select({
        id: usersTable.id,
        fullName: usersTable.fullName,
        role: usersTable.role,
        phone: usersTable.phone,
        status: usersTable.status,
        departmentId: usersTable.departmentId,
        telegramId: usersTable.telegramId,
      })
      .from(usersTable)
      .where(
        and(
          ne(usersTable.status, "terminated"),
          or(
            inArray(usersTable.role, [...TAMOJNI_ROLES, ...OMBOR_ROLES]),
            inArray(usersTable.departmentId, [tamojniDeptId, omborDeptId]),
          ),
        ),
      );

    const userIds = users.map((u) => u.id);
    const emps = userIds.length
      ? await db
          .select({
            id: employeesTable.id,
            userId: employeesTable.userId,
            position: employeesTable.position,
            birthDate: employeesTable.birthDate,
            employmentStatus: employeesTable.employmentStatus,
          })
          .from(employeesTable)
          .where(inArray(employeesTable.userId, userIds))
      : [];
    const empByUser = new Map(emps.map((e) => [e.userId!, e]));
    const empIds = emps.map((e) => e.id);
    const att = empIds.length
      ? await db
          .select({
            employeeId: attendanceRecordsTable.employeeId,
            checkInAt: attendanceRecordsTable.checkInAt,
            checkOutAt: attendanceRecordsTable.checkOutAt,
            status: attendanceRecordsTable.status,
            excused: attendanceRecordsTable.excused,
          })
          .from(attendanceRecordsTable)
          .where(and(eq(attendanceRecordsTable.workDate, today), inArray(attendanceRecordsTable.employeeId, empIds)))
      : [];
    const attByEmp = new Map(att.map((a) => [a.employeeId, a]));

    const groups: Record<SkladKey, Array<Record<string, unknown>>> = { tamojni: [], omborxona: [] };
    for (const u of users) {
      const role = String(u.role || "");
      if (isSkladlarHead(role)) continue;
      const key: SkladKey | null =
        (OMBOR_ROLES as readonly string[]).includes(role) || u.departmentId === omborDeptId
          ? "omborxona"
          : (TAMOJNI_ROLES as readonly string[]).includes(role) || u.departmentId === tamojniDeptId
            ? "tamojni"
            : null;
      if (!key) continue;
      const emp = empByUser.get(u.id);
      const a = emp ? attByEmp.get(emp.id) : undefined;
      const today_status = !a
        ? "kelmagan"
        : a.excused
          ? "sababli"
          : a.checkOutAt
            ? "ketgan"
            : a.checkInAt
              ? "ishda"
              : "kelmagan";
      groups[key].push({
        userId: u.id,
        employeeId: emp?.id ?? null,
        fullName: u.fullName,
        role,
        roleLabel: ROLE_LABEL_UZ[role] || role,
        position: emp?.position || ROLE_LABEL_UZ[role] || role,
        phone: u.phone,
        status: u.status,
        isHead: role === "ombor_rahbar",
        telegramLinked: Boolean(u.telegramId),
        birthDate: emp?.birthDate ?? null,
        daysToBirthday: daysUntilBirthday(emp?.birthDate ?? null, today),
        today: {
          status: today_status,
          late: a?.status === "late",
          checkIn: hm(a?.checkInAt),
          checkOut: hm(a?.checkOutAt),
        },
      });
    }
    for (const list of Object.values(groups)) {
      list.sort((x, y) => {
        if (x.isHead !== y.isHead) return x.isHead ? -1 : 1;
        return String(x.fullName).localeCompare(String(y.fullName), "uz");
      });
    }

    const [head] = await db
      .select({ id: usersTable.id, fullName: usersTable.fullName })
      .from(usersTable)
      .where(and(eq(usersTable.role, "tamojni_rahbar"), eq(usersTable.status, "active")))
      .limit(1);

    const summarize = (list: Array<Record<string, unknown>>) => {
      const statusOf = (p: Record<string, unknown>) => (p.today as { status: string }).status;
      return {
        total: list.length,
        present: list.filter((p) => statusOf(p) === "ishda" || statusOf(p) === "ketgan").length,
        absent: list.filter((p) => statusOf(p) === "kelmagan").length,
        excused: list.filter((p) => statusOf(p) === "sababli").length,
      };
    };

    res.json({
      today,
      head: head ? { userId: head.id, fullName: head.fullName, title: SKLADLAR_HEAD_TITLE } : null,
      canEditBirthDate: canEditStaffBirthDate(req.userRole),
      sklads: [
        {
          key: "tamojni",
          name: TAMOJNI_SKLAD_DEPARTMENT_NAME,
          departmentId: tamojniDeptId,
          summary: summarize(groups.tamojni),
          staff: groups.tamojni,
        },
        {
          key: "omborxona",
          name: `${OMBORXONA_DEPARTMENT_NAME} (o‘zimizning sklad)`,
          departmentId: omborDeptId,
          summary: summarize(groups.omborxona),
          staff: groups.omborxona,
        },
      ],
    });
  } catch (err) {
    logger.error({ err }, "GET /skladlar");
    res.status(503).json({ error: "Skladlar ma’lumoti yuklanmadi" });
  }
});

router.patch("/skladlar/staff/:userId/birth-date", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canEditStaffBirthDate(req.userRole)) {
    res.status(403).json({ error: "Ruxsat yo‘q" });
    return;
  }
  const userId = Number(req.params.userId);
  const birthDate = normalizeBirthDate(req.body?.birthDate);
  if (!Number.isFinite(userId) || userId <= 0) {
    res.status(400).json({ error: "Xodim noto‘g‘ri" });
    return;
  }
  if (birthDate === "invalid") {
    res.status(400).json({ error: BIRTH_DATE_INVALID_MESSAGE });
    return;
  }
  const updated = await db
    .update(employeesTable)
    .set({ birthDate, updatedAt: new Date() })
    .where(eq(employeesTable.userId, userId))
    .returning({ id: employeesTable.id });
  if (!updated.length) {
    res.status(404).json({ error: "Xodim kartochkasi topilmadi" });
    return;
  }
  res.json({ ok: true, birthDate });
});

export default router;
